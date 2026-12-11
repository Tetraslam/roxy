use crate::DaemonState;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, patch, post, put};
use axum::{Json, Router};
use chrono::Utc;
use futures_util::stream::Stream;
use roxy_core::arxiv::fetch_arxiv_into_unit;
use roxy_core::lab::run_unit_lab;
use roxy_core::model::{FocusContext, HandoffRequest, HandoffResponse, MasteryStatus, SseEvent};
use roxy_core::typst_render::{compile_unit_html, compile_unit_typst};
use roxy_core::workspace::{self, safe_rel_path, unit_dir};
use serde::Deserialize;
use std::convert::Infallible;
use std::sync::Arc;
use std::time::Duration;
use tokio_stream::wrappers::BroadcastStream;
use tower_http::cors::CorsLayer;

#[cfg(feature = "web")]
#[derive(rust_embed::RustEmbed)]
#[folder = "../../web/dist"]
struct WebAssets;

pub fn build_router(state: Arc<DaemonState>, serve_ui: bool) -> Router {
    let api = Router::new()
        .route("/api/health", get(health))
        .route("/api/frontier", get(get_frontier))
        .route("/api/units", get(list_units))
        .route("/api/units/{track}/{slug}", get(get_unit))
        .route("/api/units/{track}/{slug}/status", patch(patch_status))
        .route("/api/units/{track}/{slug}/file", put(put_file))
        .route("/api/units/{track}/{slug}/render", get(render_typst))
        .route("/api/units/{track}/{slug}/run", post(run_lab))
        .route("/api/units/{track}/{slug}/widget/{name}", get(get_widget))
        .route("/api/units/{track}/{slug}/asset/{*path}", get(get_asset))
        .route("/api/units/{track}/{slug}/arxiv", post(post_arxiv))
        .route("/api/context", get(get_context).post(post_context))
        .route("/api/handoff", post(post_handoff))
        .route("/api/opencode/sessions", get(get_opencode_sessions))
        .route("/api/opencode/attach", post(post_opencode_attach))
        .route("/api/opencode/new", post(post_opencode_new))
        .route("/api/events", get(sse_events))
        .with_state(state);

    // CORS covers the embedded UI too: sandboxed widget frames have an opaque
    // origin and still need to load the studio's fonts.
    if serve_ui {
        #[cfg(feature = "web")]
        {
            return api
                .fallback(serve_embedded_web)
                .layer(CorsLayer::permissive());
        }
    }
    api.layer(CorsLayer::permissive())
}

#[cfg(feature = "web")]
async fn serve_embedded_web(uri: axum::http::Uri) -> Response {
    let raw = uri.path().trim_start_matches('/');
    let path = if raw.is_empty() { "index.html" } else { raw };
    if let Some(file) = WebAssets::get(path) {
        let mime = mime_guess::from_path(path).first_or_octet_stream();
        // Vite content-hashes everything under assets/.
        let cache = if path.starts_with("assets/") {
            "public, max-age=31536000, immutable"
        } else {
            "no-cache"
        };
        return (
            [
                (header::CONTENT_TYPE, mime.as_ref().to_string()),
                (header::CACHE_CONTROL, cache.to_string()),
            ],
            file.data.into_owned(),
        )
            .into_response();
    }
    // Client-side routes (`/u/<track>/<slug>`) fall through to the app shell.
    if let Some(index) = WebAssets::get("index.html") {
        return (
            [
                (header::CONTENT_TYPE, "text/html; charset=utf-8"),
                (header::CACHE_CONTROL, "no-cache"),
            ],
            index.data.into_owned(),
        )
            .into_response();
    }
    (
        StatusCode::NOT_FOUND,
        "roxy web UI not built yet (run `cd web && pnpm run build`)",
    )
        .into_response()
}

fn api_err(status: StatusCode, msg: impl Into<String>) -> Response {
    (status, Json(serde_json::json!({ "error": msg.into() }))).into_response()
}

async fn health(State(state): State<Arc<DaemonState>>) -> impl IntoResponse {
    let store = state.store.lock().unwrap();
    let count = workspace::scan_workspace(&state.workspace, Some(&store))
        .map(|(g, _)| g.units.len())
        .unwrap_or(0);
    Json(serde_json::json!({
        "ok": true,
        "version": env!("CARGO_PKG_VERSION"),
        "workspace": state.workspace.to_string_lossy(),
        "units": count,
    }))
}

async fn get_frontier(State(state): State<Arc<DaemonState>>) -> Response {
    let store = state.store.lock().unwrap();
    match workspace::scan_workspace(&state.workspace, Some(&store)) {
        Ok((graph, _)) => Json(graph).into_response(),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}")),
    }
}

#[derive(Deserialize)]
struct UnitsQuery {
    track: Option<String>,
    status: Option<String>,
    q: Option<String>,
}

async fn list_units(
    State(state): State<Arc<DaemonState>>,
    Query(q): Query<UnitsQuery>,
) -> Response {
    let store = state.store.lock().unwrap();
    let (graph, _) = match workspace::scan_workspace(&state.workspace, Some(&store)) {
        Ok(v) => v,
        Err(e) => return api_err(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}")),
    };
    let search_hits: Option<std::collections::HashSet<String>> =
        q.q.as_deref()
            .filter(|s| !s.trim().is_empty())
            .and_then(|s| store.search_unit_ids(s).ok())
            .map(|v| v.into_iter().collect());

    let units: Vec<_> = graph
        .units
        .into_iter()
        .filter(|u| {
            if let Some(tr) = &q.track
                && !tr.is_empty()
                && &u.track != tr
            {
                return false;
            }
            if let Some(st) = &q.status
                && !st.is_empty()
                && u.status.as_str() != st
            {
                return false;
            }
            if let Some(hits) = &search_hits
                && !hits.contains(&u.id)
            {
                return false;
            }
            true
        })
        .collect();
    Json(serde_json::json!({ "units": units })).into_response()
}

async fn get_unit(
    State(state): State<Arc<DaemonState>>,
    Path((track, slug)): Path<(String, String)>,
) -> Response {
    let id = format!("{track}/{slug}");
    let store = state.store.lock().unwrap();
    match workspace::load_unit_detail(&state.workspace, &id, Some(&store)) {
        Ok(detail) => Json(detail).into_response(),
        Err(e) => api_err(StatusCode::NOT_FOUND, format!("{e:#}")),
    }
}

#[derive(Deserialize)]
struct StatusBody {
    status: MasteryStatus,
}

async fn patch_status(
    State(state): State<Arc<DaemonState>>,
    Path((track, slug)): Path<(String, String)>,
    Json(body): Json<StatusBody>,
) -> Response {
    let id = format!("{track}/{slug}");
    if let Err(e) = workspace::update_unit_status(&state.workspace, &id, body.status) {
        return api_err(StatusCode::BAD_REQUEST, format!("{e:#}"));
    }
    let _ = state.reindex();
    state.emit(SseEvent::WorkspaceChanged {
        unit_id: Some(id.clone()),
    });
    Json(serde_json::json!({ "ok": true, "id": id, "status": body.status })).into_response()
}

#[derive(Deserialize)]
struct SaveFileBody {
    path: String,
    content: String,
}

async fn put_file(
    State(state): State<Arc<DaemonState>>,
    Path((track, slug)): Path<(String, String)>,
    Json(body): Json<SaveFileBody>,
) -> Response {
    let id = format!("{track}/{slug}");
    if let Err(e) = workspace::write_unit_file(&state.workspace, &id, &body.path, &body.content) {
        return api_err(StatusCode::BAD_REQUEST, format!("{e:#}"));
    }
    let _ = state.reindex();
    state.emit(SseEvent::WorkspaceChanged {
        unit_id: Some(id.clone()),
    });
    Json(serde_json::json!({ "ok": true, "id": id, "path": body.path })).into_response()
}

#[derive(Deserialize)]
struct RenderQuery {
    format: Option<String>,
    theme: Option<String>,
    reveal: Option<String>,
}

async fn render_typst(
    State(state): State<Arc<DaemonState>>,
    Path((track, slug)): Path<(String, String)>,
    Query(q): Query<RenderQuery>,
) -> Response {
    let id = format!("{track}/{slug}");
    if q.format.as_deref() == Some("html") {
        return match compile_unit_html(
            &state.workspace,
            &state.cache_dir,
            &state.config.typst_bin,
            &id,
        )
        .await
        {
            Ok(res) => Json(res).into_response(),
            Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}")),
        };
    }
    let theme = match q.theme.as_deref() {
        Some("dark") => "dark",
        _ => "light",
    };
    let reveal: Vec<usize> = q
        .reveal
        .as_deref()
        .unwrap_or("")
        .split(',')
        .filter_map(|s| s.trim().parse::<usize>().ok())
        .collect();
    match compile_unit_typst(
        &state.workspace,
        &state.cache_dir,
        &state.config.typst_bin,
        &id,
        theme,
        &reveal,
    )
    .await
    {
        Ok(res) => Json(res).into_response(),
        Err(e) => api_err(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}")),
    }
}

async fn run_lab(
    State(state): State<Arc<DaemonState>>,
    Path((track, slug)): Path<(String, String)>,
) -> Response {
    let id = format!("{track}/{slug}");
    match run_unit_lab(&state.workspace, &state.config.uv_bin, &id).await {
        Ok(run) => {
            {
                let store = state.store.lock().unwrap();
                let _ = store.record_lab_run(&run);
            }
            state.emit(SseEvent::LabFinished {
                unit_id: id,
                ok: run.ok,
            });
            Json(run).into_response()
        }
        Err(e) => api_err(StatusCode::BAD_REQUEST, format!("{e:#}")),
    }
}

async fn get_widget(
    State(state): State<Arc<DaemonState>>,
    Path((track, slug, name)): Path<(String, String, String)>,
) -> Response {
    let id = format!("{track}/{slug}");
    let Ok(dir) = unit_dir(&state.workspace, &id) else {
        return api_err(StatusCode::BAD_REQUEST, "invalid unit id");
    };
    let Ok(rel) = safe_rel_path(&name) else {
        return api_err(StatusCode::BAD_REQUEST, "invalid widget name");
    };
    let file = dir.join("widgets").join(rel);
    let Ok(raw) = std::fs::read_to_string(&file) else {
        return api_err(StatusCode::NOT_FOUND, "widget not found");
    };
    if name.ends_with(".json") {
        return (
            [(
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/json"),
            )],
            raw,
        )
            .into_response();
    }
    (
        [(
            header::CONTENT_TYPE,
            HeaderValue::from_static("text/html; charset=utf-8"),
        )],
        raw,
    )
        .into_response()
}

async fn get_asset(
    State(state): State<Arc<DaemonState>>,
    Path((track, slug, path)): Path<(String, String, String)>,
) -> Response {
    let id = format!("{track}/{slug}");
    let Ok(dir) = unit_dir(&state.workspace, &id) else {
        return api_err(StatusCode::BAD_REQUEST, "invalid unit id");
    };
    let Ok(rel) = safe_rel_path(&path) else {
        return api_err(StatusCode::BAD_REQUEST, "invalid asset path");
    };
    let target = dir.join(rel);
    let Ok(bytes) = std::fs::read(&target) else {
        return api_err(StatusCode::NOT_FOUND, "asset not found");
    };
    let mime = mime_guess::from_path(&target).first_or_octet_stream();
    ([(header::CONTENT_TYPE, mime.as_ref().to_string())], bytes).into_response()
}

#[derive(Deserialize)]
struct ArxivBody {
    arxiv_id: String,
}

async fn post_arxiv(
    State(state): State<Arc<DaemonState>>,
    Path((track, slug)): Path<(String, String)>,
    Json(body): Json<ArxivBody>,
) -> Response {
    let id = format!("{track}/{slug}");
    match fetch_arxiv_into_unit(&state.workspace, &id, &body.arxiv_id).await {
        Ok(saved) => {
            let _ = state.reindex();
            state.emit(SseEvent::WorkspaceChanged {
                unit_id: Some(id.clone()),
            });
            Json(serde_json::json!({ "ok": true, "saved": saved })).into_response()
        }
        Err(e) => api_err(StatusCode::BAD_REQUEST, format!("{e:#}")),
    }
}

async fn get_context(State(state): State<Arc<DaemonState>>) -> impl IntoResponse {
    let ctx = state.context.lock().unwrap().clone();
    Json(ctx)
}

async fn post_context(
    State(state): State<Arc<DaemonState>>,
    Json(mut ctx): Json<FocusContext>,
) -> impl IntoResponse {
    ctx.updated_at = Some(Utc::now());
    let uid = ctx.unit_id.clone();
    *state.context.lock().unwrap() = ctx.clone();
    state.emit(SseEvent::ContextUpdated { unit_id: uid });
    Json(ctx)
}

async fn get_opencode_sessions(State(state): State<Arc<DaemonState>>) -> impl IntoResponse {
    let status = crate::opencode::status(&state.data_dir).await;
    Json(status)
}

#[derive(Deserialize)]
struct AttachBody {
    session_id: Option<String>,
    session_title: Option<String>,
    context_mode: Option<String>,
}

async fn post_opencode_attach(
    State(state): State<Arc<DaemonState>>,
    Json(body): Json<AttachBody>,
) -> Response {
    let mut cfg = crate::opencode::load_config(&state.data_dir);
    if let Some(id) = body.session_id {
        if id.trim().is_empty() {
            cfg.session_id = None;
            cfg.session_title = None;
        } else {
            cfg.session_id = Some(id);
            cfg.session_title = body.session_title;
        }
    }
    if let Some(mode) = body.context_mode
        && matches!(mode.as_str(), "auto" | "lean")
    {
        cfg.context_mode = mode;
    }
    if let Err(e) = crate::opencode::save_config(&state.data_dir, &cfg) {
        return api_err(StatusCode::INTERNAL_SERVER_ERROR, format!("{e:#}"));
    }
    Json(cfg).into_response()
}

#[derive(Deserialize)]
struct NewSessionBody {
    title: Option<String>,
}

async fn post_opencode_new(
    State(state): State<Arc<DaemonState>>,
    Json(body): Json<NewSessionBody>,
) -> Response {
    let title = body
        .title
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Roxy study session".to_string());
    match crate::opencode::create_session(&title, &state.workspace).await {
        Ok((id, returned_title)) => {
            let mut cfg = crate::opencode::load_config(&state.data_dir);
            cfg.session_id = Some(id.clone());
            cfg.session_title = Some(returned_title.clone());
            let _ = crate::opencode::save_config(&state.data_dir, &cfg);
            Json(cfg).into_response()
        }
        Err(e) => api_err(StatusCode::BAD_GATEWAY, format!("{e:#}")),
    }
}

async fn post_handoff(
    State(state): State<Arc<DaemonState>>,
    Json(req): Json<HandoffRequest>,
) -> Response {
    let detail = {
        let store = state.store.lock().unwrap();
        workspace::load_unit_detail(&state.workspace, &req.unit_id, Some(&store)).ok()
    };
    let oc_cfg = crate::opencode::load_config(&state.data_dir);

    let title = detail
        .as_ref()
        .map(|d| d.summary.title.as_str())
        .unwrap_or(&req.unit_id);
    let status = detail
        .as_ref()
        .map(|d| d.summary.status.as_str())
        .unwrap_or("unknown");
    let lab_summary = detail
        .as_ref()
        .and_then(|d| d.last_run.as_ref())
        .map(|r| {
            let passed = r.checks.iter().filter(|c| c.passed).count();
            let failing: Vec<_> = r
                .checks
                .iter()
                .filter(|c| !c.passed)
                .map(|c| c.name.as_str())
                .collect();
            if failing.is_empty() {
                format!("lab: {passed}/{} checks pass", r.checks.len())
            } else {
                format!(
                    "lab: {passed}/{} checks pass (failing: {})",
                    r.checks.len(),
                    failing.join(", ")
                )
            }
        })
        .unwrap_or_else(|| "lab not run yet".to_string());

    let mode_instruction = match req.mode.as_str() {
        "challenge" => {
            "Try to break my derivation or understanding with a concrete counterexample or edge case. Do NOT hand me the full solution."
        }
        "zoom" => {
            "Zoom into the exact hinge / missing prerequisite here — explain only what's relevant without over-explaining basics below my frontier."
        }
        "widget" => {
            "Build or improve an interactive widget (structured JSON or bespoke HTML) inside this unit's `widgets/` folder to make this concept click visually."
        }
        "ask" => {
            "Respond concisely in Roxy advisor mode (respecting my knowledge frontier; no unsolicited proof spoilers)."
        }
        _ => {
            "Act in Roxy advisor mode (Type 2 fun, anti-spoiler): check my current frontier via `roxy frontier --json` and give a surgical 1-level nudge or counterexample without spoiling the full proof."
        }
    };

    let mut prompt = if oc_cfg.context_mode == "lean" {
        format!(
            "[roxy/{}] unit `{}` — {mode_instruction} (pull `roxy context --json` if you need focus details)",
            req.mode, req.unit_id
        )
    } else {
        format!(
            "[roxy/{}] unit `{}` ({title}, status={status}, {lab_summary})\n{mode_instruction}",
            req.mode, req.unit_id
        )
    };
    if let Some(prob) = req
        .problem_title
        .as_deref()
        .filter(|s| !s.trim().is_empty())
    {
        prompt.push_str(&format!("\n\nProblem: {}", prob.trim()));
    }
    if let Some(sel) = req.selection.as_deref().filter(|s| !s.trim().is_empty()) {
        prompt.push_str(&format!("\n\nFocused excerpt:\n```\n{}\n```", sel.trim()));
    }
    if let Some(att) = req.attempt.as_deref().filter(|s| !s.trim().is_empty()) {
        prompt.push_str(&format!(
            "\n\nMy current attempt:\n```\n{}\n```",
            att.trim()
        ));
    }
    if let Some(note) = req.note.as_deref().filter(|s| !s.trim().is_empty()) {
        prompt.push_str(&format!("\n\nMy note / question:\n{}", note.trim()));
    }

    // Direct send to attached live OpenCode session (zero copy-paste, prefix-cache safe).
    let target_session = req.session_id.clone().or_else(|| oc_cfg.session_id.clone());
    let should_send = req.send_to_opencode.unwrap_or(true);
    let mut sent = false;
    let mut send_error = None;
    if should_send && let Some(sid) = &target_session {
        match crate::opencode::send_prompt(sid, &prompt).await {
            Ok(()) => sent = true,
            Err(e) => send_error = Some(format!("{e:#}")),
        }
    }

    let mut emitted = false;
    if req.emit_event && !state.config.eventsd_url.is_empty() {
        let client = reqwest::Client::new();
        let payload = serde_json::json!({
            "topic": format!("roxy.{}", req.mode),
            "data": {
                "unit_id": req.unit_id,
                "mode": req.mode,
                "prompt": prompt,
            }
        });
        if let Ok(resp) = client
            .post(&state.config.eventsd_url)
            .timeout(Duration::from_secs(2))
            .json(&payload)
            .send()
            .await
        {
            emitted = resp.status().is_success();
        }
    }

    Json(HandoffResponse {
        prompt,
        emitted,
        sent,
        session_id: target_session,
        session_title: oc_cfg.session_title,
        send_error,
    })
    .into_response()
}

async fn sse_events(
    State(state): State<Arc<DaemonState>>,
) -> Sse<impl Stream<Item = Result<Event, Infallible>>> {
    let rx = state.events_tx.subscribe();
    let stream = async_stream::stream! {
        let mut bs = BroadcastStream::new(rx);
        use futures_util::StreamExt;
        while let Some(item) = bs.next().await {
            if let Ok(ev) = item
                && let Ok(data) = serde_json::to_string(&ev)
            {
                yield Ok(Event::default().data(data));
            }
        }
    };
    Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(15)))
}
