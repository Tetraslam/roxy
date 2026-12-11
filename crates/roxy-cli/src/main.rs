use anyhow::{Context, Result, bail};
use clap::{Parser, Subcommand};
use roxy_core::config::{RoxyConfig, default_config_path, ensure_parent};
use roxy_core::model::{
    FocusContext, FrontierGraph, HandoffResponse, LabRunResult, MasteryStatus, RenderResult,
    UnitDetail,
};
use roxy_core::workspace::DEFAULT_ROXY_TYP;
use std::process::Command;

#[derive(Parser, Debug)]
#[command(
    name = "roxy",
    version,
    about = "Local-first mathematical & scientific learning studio (Typst + Python labs + generative UI widgets)"
)]
struct Cli {
    /// Emit machine-readable JSON
    #[arg(long, global = true)]
    json: bool,

    /// Daemon URL (default: http://127.0.0.1:4732)
    #[arg(long, env = "ROXY_DAEMON", default_value = "http://127.0.0.1:4732")]
    daemon: String,

    #[command(subcommand)]
    cmd: Cmd,
}

#[derive(Subcommand, Debug)]
enum Cmd {
    /// Initialize starter ~/.config/roxy/config.toml and workspace lib/roxy.typ
    Init {
        /// Workspace directory (default: ~/study)
        #[arg(long)]
        workspace: Option<String>,
    },
    /// Show personal knowledge frontier (tracks, units, mastery counts, missing prereqs)
    Frontier,
    /// List or search units across the workspace
    Ls {
        #[arg(long)]
        track: Option<String>,
        #[arg(long)]
        status: Option<String>,
        #[arg(short, long)]
        query: Option<String>,
    },
    /// Show full details of one unit (`<track>/<slug>`)
    Show { unit: String },
    /// Update a unit's mastery status (`unseen`, `reading`, `exercised`, `proven`)
    Status { unit: String, status: String },
    /// Compile a unit's Typst notes and report timing / diagnostics
    Render {
        unit: String,
        #[arg(long, default_value = "light")]
        theme: String,
    },
    /// Run a unit's Python verification lab (`lab.py`)
    Run { unit: String },
    /// Fetch an arXiv paper (PDF + TeX source) into a unit's `sources/` folder
    Arxiv { unit: String, arxiv_id: String },
    /// Read the active studio focus context (cache-safe on-demand agent pull)
    Context,
    /// Generate a cache-safe advisor prompt for OpenCode (`advisor`, `challenge`, `zoom`, `widget`)
    Handoff {
        unit: String,
        #[arg(long, default_value = "advisor")]
        mode: String,
        #[arg(long)]
        note: Option<String>,
        #[arg(long)]
        emit: bool,
    },
    /// Launch Roxy Studio in chromeless hyperfocus desktop window (`chromium --app=...`)
    App {
        /// Optional unit (`<track>/<slug>`) to open directly
        unit: Option<String>,
    },
    /// Open Roxy Studio in the default browser
    Open {
        /// Optional unit (`<track>/<slug>`) to open directly
        unit: Option<String>,
    },
}

fn split_unit(u: &str) -> Result<(&str, &str)> {
    u.split_once('/')
        .ok_or_else(|| anyhow::anyhow!("expected unit id in `<track>/<slug>` form, got `{u}`"))
}

fn url_for(base: &str, path: &str) -> String {
    format!("{}{}", base.trim_end_matches('/'), path)
}

#[tokio::main]
async fn main() -> Result<()> {
    let cli = Cli::parse();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(130))
        .build()?;

    match cli.cmd {
        Cmd::Init { workspace } => {
            let mut cfg = RoxyConfig::load().unwrap_or_default();
            if let Some(ws) = workspace {
                cfg.workspace = ws;
            }
            let cfg_path = default_config_path();
            ensure_parent(&cfg_path)?;
            if !cfg_path.exists() {
                std::fs::write(&cfg_path, toml::to_string_pretty(&cfg)?)?;
            }
            let ws_path = cfg.workspace_path();
            std::fs::create_dir_all(ws_path.join("lib"))?;
            std::fs::create_dir_all(ws_path.join("units"))?;
            let lib_path = ws_path.join("lib/roxy.typ");
            if !lib_path.exists() {
                std::fs::write(&lib_path, DEFAULT_ROXY_TYP)?;
            }
            if cli.json {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&serde_json::json!({
                        "config": cfg_path,
                        "workspace": ws_path,
                    }))?
                );
            } else {
                println!("config:    {}", cfg_path.display());
                println!("workspace: {}", ws_path.display());
            }
        }

        Cmd::Frontier => {
            let graph: FrontierGraph = client
                .get(url_for(&cli.daemon, "/api/frontier"))
                .send()
                .await
                .context("talking to roxyd (is `roxyd` running?)")?
                .error_for_status()?
                .json()
                .await?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&graph)?);
            } else {
                println!("workspace: {}", graph.workspace);
                for tr in &graph.tracks {
                    println!("\n[{}] {}", tr.id, tr.title);
                    for u in graph.units.iter().filter(|u| u.track == tr.id) {
                        let chk = if u.checks_total > 0 {
                            format!(" {}/{} checks", u.checks_passed, u.checks_total)
                        } else {
                            String::new()
                        };
                        let miss = if u.missing_prereqs.is_empty() {
                            String::new()
                        } else {
                            format!(" (missing prereqs: {})", u.missing_prereqs.join(", "))
                        };
                        println!(
                            "  {:<10} {:<34} {}{chk}{miss}",
                            format!("[{}]", u.status.as_str()),
                            u.id,
                            u.title
                        );
                    }
                }
            }
        }

        Cmd::Ls {
            track,
            status,
            query,
        } => {
            let mut qs = Vec::new();
            if let Some(t) = track {
                qs.push(format!("track={}", urlencoding::encode(&t)));
            }
            if let Some(s) = status {
                qs.push(format!("status={}", urlencoding::encode(&s)));
            }
            if let Some(q) = query {
                qs.push(format!("q={}", urlencoding::encode(&q)));
            }
            let suffix = if qs.is_empty() {
                String::new()
            } else {
                format!("?{}", qs.join("&"))
            };
            let v: serde_json::Value = client
                .get(url_for(&cli.daemon, &format!("/api/units{suffix}")))
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&v)?);
            } else if let Some(arr) = v.get("units").and_then(|x| x.as_array()) {
                for u in arr {
                    println!(
                        "{:<11} {:<32} {}",
                        format!("[{}]", u["status"].as_str().unwrap_or("?")),
                        u["id"].as_str().unwrap_or(""),
                        u["title"].as_str().unwrap_or("")
                    );
                }
            }
        }

        Cmd::Show { unit } => {
            let (t, s) = split_unit(&unit)?;
            let detail: UnitDetail = client
                .get(url_for(&cli.daemon, &format!("/api/units/{t}/{s}")))
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&detail)?);
            } else {
                println!(
                    "{}  [{}]  {}",
                    detail.summary.id,
                    detail.summary.status.as_str(),
                    detail.summary.title
                );
                if !detail.summary.subtitle.is_empty() {
                    println!("  {}", detail.summary.subtitle);
                }
                if !detail.summary.prereqs.is_empty() {
                    println!("  prereqs: {}", detail.summary.prereqs.join(", "));
                }
                if !detail.widgets.is_empty() {
                    let w: Vec<_> = detail.widgets.iter().map(|x| x.name.as_str()).collect();
                    println!("  widgets: {}", w.join(", "));
                }
                if !detail.folds.is_empty() {
                    println!("  folds: {} locked hints/derivations", detail.folds.len());
                }
                if let Some(run) = &detail.last_run {
                    let p = run.checks.iter().filter(|c| c.passed).count();
                    println!(
                        "  last lab: ok={} ({p}/{} checks, {} ms)",
                        run.ok,
                        run.checks.len(),
                        run.duration_ms
                    );
                }
            }
        }

        Cmd::Status { unit, status } => {
            let (t, s) = split_unit(&unit)?;
            let parsed = MasteryStatus::parse(&status)
                .ok_or_else(|| anyhow::anyhow!("status must be unseen|reading|exercised|proven"))?;
            let v: serde_json::Value = client
                .patch(url_for(&cli.daemon, &format!("/api/units/{t}/{s}/status")))
                .json(&serde_json::json!({ "status": parsed }))
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&v)?);
            } else {
                println!("{unit} -> {}", parsed.as_str());
            }
        }

        Cmd::Render { unit, theme } => {
            let (t, s) = split_unit(&unit)?;
            let res: RenderResult = client
                .get(url_for(
                    &cli.daemon,
                    &format!("/api/units/{t}/{s}/render?theme={theme}"),
                ))
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&res)?);
            } else if res.ok {
                println!(
                    "compiled {unit} ({} page(s), {} ms, hash {})",
                    res.pages.len(),
                    res.compile_ms,
                    &res.hash[..10]
                );
            } else {
                bail!("typst compile failed:\n{}", res.error.unwrap_or_default());
            }
        }

        Cmd::Run { unit } => {
            let (t, s) = split_unit(&unit)?;
            let run: LabRunResult = client
                .post(url_for(&cli.daemon, &format!("/api/units/{t}/{s}/run")))
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&run)?);
            } else {
                println!(
                    "lab {unit}: {} (exit {}, {} ms)",
                    if run.ok { "PASS" } else { "FAIL" },
                    run.exit_code,
                    run.duration_ms
                );
                for c in &run.checks {
                    println!(
                        "  [{}] {}  {}",
                        if c.passed { "PASS" } else { "FAIL" },
                        c.name,
                        c.detail
                    );
                }
                if !run.stdout.trim().is_empty() {
                    println!("\n{}", run.stdout.trim());
                }
                if !run.stderr.trim().is_empty() {
                    eprintln!("\nstderr:\n{}", run.stderr.trim());
                }
            }
            if !run.ok {
                std::process::exit(1);
            }
        }

        Cmd::Arxiv { unit, arxiv_id } => {
            let (t, s) = split_unit(&unit)?;
            let v: serde_json::Value = client
                .post(url_for(&cli.daemon, &format!("/api/units/{t}/{s}/arxiv")))
                .json(&serde_json::json!({ "arxiv_id": arxiv_id }))
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&v)?);
            } else {
                println!("saved: {}", v["saved"]);
            }
        }

        Cmd::Context => {
            let ctx: FocusContext = client
                .get(url_for(&cli.daemon, "/api/context"))
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&ctx)?);
            } else {
                println!(
                    "unit: {}  pane: {}  file: {}",
                    ctx.unit_id.as_deref().unwrap_or("-"),
                    ctx.active_pane.as_deref().unwrap_or("-"),
                    ctx.active_file.as_deref().unwrap_or("-")
                );
                if let Some(sel) = &ctx.selection {
                    println!("selection:\n{sel}");
                }
            }
        }

        Cmd::Handoff {
            unit,
            mode,
            note,
            emit,
        } => {
            let res: HandoffResponse = client
                .post(url_for(&cli.daemon, "/api/handoff"))
                .json(&serde_json::json!({
                    "unit_id": unit,
                    "mode": mode,
                    "note": note,
                    "emit_event": emit,
                }))
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;
            if cli.json {
                println!("{}", serde_json::to_string_pretty(&res)?);
            } else {
                println!("{}", res.prompt);
            }
        }

        Cmd::App { unit } => {
            let target = match unit {
                Some(u) => format!(
                    "{}/?unit={}",
                    cli.daemon.trim_end_matches('/'),
                    urlencoding::encode(&u)
                ),
                None => format!("{}/", cli.daemon.trim_end_matches('/')),
            };
            let launched = Command::new("chromium")
                .arg(format!("--app={target}"))
                .arg("--class=roxy-studio")
                .spawn();
            if launched.is_err() {
                let opener = if cfg!(target_os = "macos") {
                    "open"
                } else {
                    "xdg-open"
                };
                let _ = Command::new(opener).arg(&target).spawn();
            }
            println!("{target}");
        }

        Cmd::Open { unit } => {
            let target = match unit {
                Some(u) => format!(
                    "{}/?unit={}",
                    cli.daemon.trim_end_matches('/'),
                    urlencoding::encode(&u)
                ),
                None => format!("{}/", cli.daemon.trim_end_matches('/')),
            };
            let opener = if cfg!(target_os = "macos") {
                "open"
            } else {
                "xdg-open"
            };
            let _ = Command::new(opener).arg(&target).spawn();
            println!("{target}");
        }
    }
    Ok(())
}
