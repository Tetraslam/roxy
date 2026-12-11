use roxy_core::config::RoxyConfig;
use roxy_core::model::{
    FocusContext, FrontierGraph, HandoffResponse, LabRunResult, RenderHtml, RenderResult,
};
use roxy_core::workspace::DEFAULT_ROXY_TYP;
use roxy_daemon::{DaemonState, api};

#[tokio::test]
async fn end_to_end_frontier_typst_lab_widgets_context_and_handoff() {
    let tmp = tempfile::tempdir().unwrap();
    let ws = tmp.path().join("study");
    std::fs::create_dir_all(ws.join("lib")).unwrap();
    std::fs::write(ws.join("lib/roxy.typ"), DEFAULT_ROXY_TYP).unwrap();
    std::fs::create_dir_all(ws.join("units/math/spectral/widgets")).unwrap();
    std::fs::write(
        ws.join("frontier.toml"),
        "[[tracks]]\nid = \"math\"\ntitle = \"Linear Algebra\"\norder = 1\n",
    )
    .unwrap();
    std::fs::write(
        ws.join("units/math/spectral/unit.toml"),
        "title = \"Spectral Theorem\"\nsubtitle = \"Self-adjoint operators\"\ntrack = \"math\"\nstatus = \"reading\"\ntags = [\"eigen\"]\n",
    )
    .unwrap();
    std::fs::write(
        ws.join("units/math/spectral/notes.typ"),
        "#import \"/lib/roxy.typ\": *\n#roxy-doc(title: \"Spectral Theorem\", track: \"math\")[\n  $ A = Q Lambda Q^top $\n  #hint(1, title: \"Invariant complement\")[Show $W^perp$ is $A$-invariant.]\n]\n",
    )
    .unwrap();
    std::fs::write(
        ws.join("units/math/spectral/lab.py"),
        "import json\nprint('ROXY_CHECK::' + json.dumps({'name': 'symmetry', 'passed': True, 'detail': 'ok'}))\n",
    )
    .unwrap();
    std::fs::write(
        ws.join("units/math/spectral/widgets/demo.html"),
        "<!doctype html><title>Eigen Viz</title><body>hi</body>",
    )
    .unwrap();

    let cfg = RoxyConfig {
        workspace: ws.to_string_lossy().to_string(),
        ..Default::default()
    };
    let state = DaemonState::new_with_dirs(
        cfg,
        ws.clone(),
        tmp.path().join("data"),
        tmp.path().join("cache"),
    )
    .unwrap();

    let app = api::build_router(state, false);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    let base = format!("http://{addr}");
    let client = reqwest::Client::new();

    // 1. Frontier
    let frontier: FrontierGraph = client
        .get(format!("{base}/api/frontier"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(frontier.units.len(), 1);
    assert_eq!(frontier.units[0].id, "math/spectral");

    // 2. Typst render
    let render: RenderResult = client
        .get(format!(
            "{base}/api/units/math/spectral/render?theme=dark&reveal=1"
        ))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert!(render.ok, "typst render error: {:?}", render.error);
    assert!(render.pages[0].contains("<svg"));

    // 2b. Typst HTML render: live document with native MathML and hydratable folds
    let doc: RenderHtml = client
        .get(format!("{base}/api/units/math/spectral/render?format=html"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert!(doc.ok, "typst html error: {:?}", doc.error);
    assert!(doc.html.contains("<h1>Spectral Theorem</h1>"));
    assert!(doc.html.contains("<math"));
    assert!(
        doc.html
            .contains("<roxy-fold data-kind=\"hint\" data-idx=\"1\"")
    );
    assert!(!doc.html.contains("<body"));

    // 3. Python lab execution
    let run: LabRunResult = client
        .post(format!("{base}/api/units/math/spectral/run"))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert!(run.ok);
    assert_eq!(run.checks.len(), 1);

    // 4. Widget serving
    let w_html = client
        .get(format!("{base}/api/units/math/spectral/widget/demo.html"))
        .send()
        .await
        .unwrap()
        .text()
        .await
        .unwrap();
    assert!(w_html.contains("Eigen Viz"));

    // 5. Focus context + cache-safe handoff
    let ctx: FocusContext = client
        .post(format!("{base}/api/context"))
        .json(&serde_json::json!({
            "unit_id": "math/spectral",
            "active_pane": "notes",
            "active_file": "notes.typ",
            "cursor_line": 3,
            "selection": "Show W^perp is A-invariant",
            "revealed_folds": [1]
        }))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(ctx.unit_id.as_deref(), Some("math/spectral"));

    let handoff: HandoffResponse = client
        .post(format!("{base}/api/handoff"))
        .json(&serde_json::json!({
            "mode": "challenge",
            "unit_id": "math/spectral",
            "selection": "A^T = A implies real eigenvalues",
            "emit_event": false
        }))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    assert!(handoff.prompt.contains("counterexample"));
}
