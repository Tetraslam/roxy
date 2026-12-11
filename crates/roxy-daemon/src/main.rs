use anyhow::Result;
use clap::Parser;
use roxy_core::config::RoxyConfig;
use roxy_daemon::{DaemonState, api, spawn_watcher};
use tracing_subscriber::EnvFilter;

#[derive(Parser, Debug)]
#[command(name = "roxyd", version, about = "Local daemon for Roxy study studio")]
struct Args {
    /// Override bind address (default: 127.0.0.1:4732)
    #[arg(long)]
    bind: Option<String>,
    /// Override workspace path (default: ~/study)
    #[arg(long)]
    workspace: Option<String>,
    /// Disable embedded Web Studio UI
    #[arg(long)]
    no_ui: bool,
}

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let args = Args::parse();
    let mut cfg = RoxyConfig::load()?;
    if let Some(b) = args.bind {
        cfg.bind = b;
    }
    if let Some(w) = args.workspace {
        cfg.workspace = w;
    }

    let bind = cfg.bind.clone();
    let state = DaemonState::new(cfg)?;
    let _watcher = spawn_watcher(state.clone())?;
    let router = api::build_router(state.clone(), !args.no_ui);

    let listener = tokio::net::TcpListener::bind(&bind).await?;
    tracing::info!(
        "roxyd listening on http://{} (workspace: {})",
        bind,
        state.workspace.display()
    );
    axum::serve(listener, router).await?;
    Ok(())
}
