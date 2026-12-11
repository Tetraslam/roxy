use crate::model::{CheckResult, LabRunResult};
use crate::workspace::unit_dir;
use anyhow::{Context, Result, bail};
use chrono::Utc;
use std::collections::BTreeMap;
use std::path::Path;
use std::time::{Duration, Instant};
use tokio::process::Command;

pub async fn run_unit_lab(workspace: &Path, uv_bin: &str, unit_id: &str) -> Result<LabRunResult> {
    let dir = unit_dir(workspace, unit_id)?;
    let lab_path = dir.join("lab.py");
    if !lab_path.exists() {
        bail!("no lab.py found in unit {unit_id}");
    }

    let out_dir = dir.join(".roxy_out");
    if out_dir.exists() {
        let _ = std::fs::remove_dir_all(&out_dir);
    }
    std::fs::create_dir_all(&out_dir)?;

    let t0 = Instant::now();
    // Prefer `uv run --quiet --no-project` (supports inline PEP 723 dependencies seamlessly); fall back to python3.
    let mut cmd = if which_exists(uv_bin) {
        let mut c = Command::new(uv_bin);
        c.arg("run")
            .arg("--quiet")
            .arg("--no-project")
            .arg(&lab_path);
        c
    } else {
        let mut c = Command::new("python3");
        c.arg(&lab_path);
        c
    };

    cmd.current_dir(&dir)
        .env("ROXY_UNIT_ID", unit_id)
        .env("ROXY_OUT_DIR", &out_dir)
        .env("PYTHONUNBUFFERED", "1");

    let output = tokio::time::timeout(Duration::from_secs(120), cmd.output())
        .await
        .map_err(|_| anyhow::anyhow!("lab.py timed out after 120s"))?
        .with_context(|| format!("running {}", lab_path.display()))?;

    let duration_ms = t0.elapsed().as_millis() as u64;
    let exit_code = output.status.code().unwrap_or(-1);
    let raw_stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();

    let mut clean_lines = Vec::new();
    let mut checks = Vec::new();
    let mut data: BTreeMap<String, serde_json::Value> = BTreeMap::new();

    for line in raw_stdout.lines() {
        if let Some(rest) = line.strip_prefix("ROXY_CHECK::")
            && let Ok(chk) = serde_json::from_str::<CheckResult>(rest.trim())
        {
            checks.push(chk);
            continue;
        }
        if let Some(rest) = line.strip_prefix("ROXY_DATA::")
            && let Ok(obj) =
                serde_json::from_str::<BTreeMap<String, serde_json::Value>>(rest.trim())
        {
            for (k, v) in obj {
                data.insert(k, v);
            }
            continue;
        }
        clean_lines.push(line);
    }

    let mut artifacts = Vec::new();
    if let Ok(entries) = std::fs::read_dir(&out_dir) {
        for e in entries.flatten() {
            let p = e.path();
            if p.is_file()
                && let Some(name) = p.file_name().and_then(|s| s.to_str())
            {
                artifacts.push(format!(".roxy_out/{name}"));
            }
        }
    }
    artifacts.sort();

    let all_checks_ok = checks.iter().all(|c| c.passed);
    let ok = output.status.success() && all_checks_ok;

    Ok(LabRunResult {
        unit_id: unit_id.to_string(),
        ok,
        exit_code,
        duration_ms,
        stdout: clean_lines.join("\n"),
        stderr,
        checks,
        artifacts,
        data,
        ran_at: Utc::now(),
    })
}

fn which_exists(bin: &str) -> bool {
    if Path::new(bin).is_file() {
        return true;
    }
    std::env::var_os("PATH")
        .map(|paths| std::env::split_paths(&paths).any(|dir| dir.join(bin).is_file()))
        .unwrap_or(false)
}
