pub mod api;
pub mod opencode;

use anyhow::Result;
use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use roxy_core::config::{RoxyConfig, default_cache_dir, default_data_dir};
use roxy_core::model::{FocusContext, SseEvent};
use roxy_core::store::Store;
use roxy_core::workspace;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tokio::sync::broadcast;

pub struct DaemonState {
    pub config: RoxyConfig,
    pub workspace: PathBuf,
    pub data_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub store: Mutex<Store>,
    pub context: Mutex<FocusContext>,
    pub events_tx: broadcast::Sender<SseEvent>,
}

impl DaemonState {
    pub fn new(config: RoxyConfig) -> Result<Arc<Self>> {
        let workspace = config.workspace_path();
        let data_dir = default_data_dir();
        let cache_dir = default_cache_dir();
        Self::new_with_dirs(config, workspace, data_dir, cache_dir)
    }

    pub fn new_with_dirs(
        config: RoxyConfig,
        workspace: PathBuf,
        data_dir: PathBuf,
        cache_dir: PathBuf,
    ) -> Result<Arc<Self>> {
        std::fs::create_dir_all(&workspace)?;
        std::fs::create_dir_all(&data_dir)?;
        std::fs::create_dir_all(&cache_dir)?;

        let store = Store::open(&data_dir.join("index.db"))?;
        let (_graph, pairs) = workspace::scan_workspace(&workspace, Some(&store))?;
        store.reindex_units(&pairs)?;

        let (events_tx, _) = broadcast::channel(256);
        Ok(Arc::new(Self {
            config,
            workspace,
            data_dir,
            cache_dir,
            store: Mutex::new(store),
            context: Mutex::new(FocusContext::default()),
            events_tx,
        }))
    }

    pub fn reindex(&self) -> Result<()> {
        let store = self.store.lock().unwrap();
        let (_graph, pairs) = workspace::scan_workspace(&self.workspace, Some(&store))?;
        store.reindex_units(&pairs)?;
        Ok(())
    }

    pub fn emit(&self, ev: SseEvent) {
        let _ = self.events_tx.send(ev);
    }
}

/// Watch workspace files (`units/`, `frontier.toml`, `lib/`) and notify connected studio clients via SSE.
pub fn spawn_watcher(state: Arc<DaemonState>) -> Result<RecommendedWatcher> {
    let tx = state.events_tx.clone();
    let ws = state.workspace.clone();
    let st = state.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(ev) = res else { return };
        if !matches!(
            ev.kind,
            EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_)
        ) {
            return;
        }
        // Ignore .git and .roxy_out writes to avoid feedback loops during lab runs.
        let relevant = ev.paths.iter().any(|p| {
            let s = p.to_string_lossy();
            !s.contains("/.git/") && !s.contains("/.roxy_out/") && !s.ends_with(".swp")
        });
        if !relevant {
            return;
        }
        let unit_id = ev.paths.iter().find_map(|p| {
            let rel = p.strip_prefix(ws.join("units")).ok()?;
            let mut comps = rel.components();
            let t = comps.next()?.as_os_str().to_str()?;
            let s = comps.next()?.as_os_str().to_str()?;
            Some(format!("{t}/{s}"))
        });
        let _ = st.reindex();
        let _ = tx.send(SseEvent::WorkspaceChanged { unit_id });
    })?;
    watcher.watch(&state.workspace, RecursiveMode::Recursive)?;
    Ok(watcher)
}
