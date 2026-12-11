use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoxyConfig {
    #[serde(default = "default_workspace")]
    pub workspace: String,
    #[serde(default = "default_bind")]
    pub bind: String,
    #[serde(default = "default_typst_bin")]
    pub typst_bin: String,
    #[serde(default = "default_uv_bin")]
    pub uv_bin: String,
    #[serde(default = "default_eventsd_url")]
    pub eventsd_url: String,
}

fn default_workspace() -> String {
    "~/study".to_string()
}

fn default_bind() -> String {
    "127.0.0.1:4732".to_string()
}

fn default_typst_bin() -> String {
    "typst".to_string()
}

fn default_uv_bin() -> String {
    "uv".to_string()
}

fn default_eventsd_url() -> String {
    "http://127.0.0.1:4731/emit".to_string()
}

impl Default for RoxyConfig {
    fn default() -> Self {
        Self {
            workspace: default_workspace(),
            bind: default_bind(),
            typst_bin: default_typst_bin(),
            uv_bin: default_uv_bin(),
            eventsd_url: default_eventsd_url(),
        }
    }
}

impl RoxyConfig {
    pub fn load() -> Result<Self> {
        let mut cfg = Self::default();
        let path = default_config_path();
        if path.exists() {
            let raw = std::fs::read_to_string(&path)
                .with_context(|| format!("reading {}", path.display()))?;
            cfg = toml::from_str(&raw).with_context(|| format!("parsing {}", path.display()))?;
        }
        if let Ok(ws) = std::env::var("ROXY_HOME")
            && !ws.trim().is_empty()
        {
            cfg.workspace = ws;
        }
        if let Ok(bind) = std::env::var("ROXY_BIND")
            && !bind.trim().is_empty()
        {
            cfg.bind = bind;
        }
        Ok(cfg)
    }

    pub fn workspace_path(&self) -> PathBuf {
        expand_tilde(&self.workspace)
    }
}

pub fn expand_tilde(s: &str) -> PathBuf {
    if s == "~" {
        return dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
    }
    if let Some(rest) = s.strip_prefix("~/")
        && let Some(home) = dirs::home_dir()
    {
        return home.join(rest);
    }
    PathBuf::from(s)
}

pub fn default_config_path() -> PathBuf {
    dirs::config_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("roxy")
        .join("config.toml")
}

pub fn default_data_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("roxy")
}

pub fn default_cache_dir() -> PathBuf {
    dirs::cache_dir()
        .unwrap_or_else(|| PathBuf::from("/tmp"))
        .join("roxy")
}

pub fn ensure_parent(path: &Path) -> Result<()> {
    if let Some(p) = path.parent() {
        std::fs::create_dir_all(p)?;
    }
    Ok(())
}
