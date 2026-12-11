use anyhow::{Context, Result, bail};
use roxy_core::model::{OpenCodeConfig, OpenCodeSessionInfo, OpenCodeStatusResponse};
use serde_json::Value;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::process::Command;

fn config_file(data_dir: &Path) -> PathBuf {
    data_dir.join("opencode.json")
}

pub fn load_config(data_dir: &Path) -> OpenCodeConfig {
    let p = config_file(data_dir);
    std::fs::read_to_string(&p)
        .ok()
        .and_then(|s| serde_json::from_str::<OpenCodeConfig>(&s).ok())
        .unwrap_or_default()
}

pub fn save_config(data_dir: &Path, cfg: &OpenCodeConfig) -> Result<()> {
    let p = config_file(data_dir);
    if let Some(parent) = p.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&p, serde_json::to_string_pretty(cfg)?)?;
    Ok(())
}

fn find_opencode_bin() -> Option<PathBuf> {
    if let Ok(explicit) = std::env::var("ROXY_OPENCODE_BIN")
        && Path::new(&explicit).is_file()
    {
        return Some(PathBuf::from(explicit));
    }
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            let cand = dir.join("opencode");
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    // Common mise shim location under systemd user units where PATH may be minimal.
    if let Some(home) = dirs::home_dir() {
        for rel in [
            ".local/share/mise/shims/opencode",
            ".local/bin/opencode",
            ".opencode/bin/opencode",
        ] {
            let cand = home.join(rel);
            if cand.is_file() {
                return Some(cand);
            }
        }
    }
    None
}

async fn run_opencode_api(args: &[&str]) -> Result<Value> {
    let Some(bin) = find_opencode_bin() else {
        bail!("opencode binary not found on PATH");
    };
    let mut cmd = Command::new(&bin);
    cmd.arg("api").args(args);
    let out = tokio::time::timeout(Duration::from_secs(8), cmd.output())
        .await
        .map_err(|_| anyhow::anyhow!("opencode api timed out"))?
        .with_context(|| format!("spawning {}", bin.display()))?;
    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
    if !out.status.success() {
        let msg = if !stderr.is_empty() { stderr } else { stdout };
        bail!("opencode api failed: {msg}");
    }
    if stdout.is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_str::<Value>(&stdout)
        .with_context(|| format!("parsing opencode api json: {stdout}"))
}

pub async fn status(data_dir: &Path) -> OpenCodeStatusResponse {
    let attached = load_config(data_dir);
    let active_res = run_opencode_api(&["get", "/api/session/active"]).await;
    let list_res = run_opencode_api(&["get", "/api/session?limit=35&order=desc"]).await;

    let Ok(list_val) = list_res else {
        return OpenCodeStatusResponse {
            available: false,
            attached,
            attached_active: false,
            sessions: Vec::new(),
        };
    };

    let mut active_ids: HashSet<String> = HashSet::new();
    if let Ok(act) = active_res
        && let Some(obj) = act.get("data").and_then(|d| d.as_object())
    {
        for (k, v) in obj {
            if v.get("type").and_then(|t| t.as_str()) == Some("running") {
                active_ids.insert(k.clone());
            }
        }
    }

    let items = list_val
        .as_array()
        .or_else(|| list_val.get("data").and_then(|d| d.as_array()))
        .cloned()
        .unwrap_or_default();

    let mut sessions = Vec::new();
    for item in items {
        // Skip child subagent sessions (those with a non-null parentID) so the picker stays clean.
        if item
            .get("parentID")
            .and_then(|p| p.as_str())
            .is_some_and(|s| !s.is_empty())
        {
            continue;
        }
        let Some(id) = item.get("id").and_then(|x| x.as_str()) else {
            continue;
        };
        let title = item
            .get("title")
            .and_then(|x| x.as_str())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or("(untitled session)")
            .to_string();
        let updated_ms = item
            .get("time")
            .and_then(|t| t.get("updated"))
            .and_then(|u| u.as_u64())
            .unwrap_or(0);
        let active = active_ids.contains(id);
        sessions.push(OpenCodeSessionInfo {
            id: id.to_string(),
            title,
            updated_ms,
            active,
        });
    }

    let attached_active = attached
        .session_id
        .as_deref()
        .is_some_and(|id| active_ids.contains(id));

    OpenCodeStatusResponse {
        available: true,
        attached,
        attached_active,
        sessions,
    }
}

pub async fn send_prompt(session_id: &str, text: &str) -> Result<()> {
    let body = serde_json::json!({ "text": text }).to_string();
    let path = format!("/api/session/{session_id}/prompt");
    run_opencode_api(&["post", &path, "--data", &body]).await?;
    Ok(())
}

pub async fn create_session(title: &str, workspace: &Path) -> Result<(String, String)> {
    let body = serde_json::json!({
        "title": title,
        "directory": workspace.to_string_lossy(),
    })
    .to_string();
    let val = run_opencode_api(&["post", "/api/session", "--data", &body]).await?;
    let id = val
        .get("id")
        .or_else(|| val.get("data").and_then(|d| d.get("id")))
        .and_then(|x| x.as_str())
        .ok_or_else(|| anyhow::anyhow!("opencode did not return a session id: {val}"))?
        .to_string();
    let returned_title = val
        .get("title")
        .or_else(|| val.get("data").and_then(|d| d.get("title")))
        .and_then(|x| x.as_str())
        .unwrap_or(title)
        .to_string();
    Ok((id, returned_title))
}
