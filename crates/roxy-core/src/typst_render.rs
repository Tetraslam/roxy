use crate::model::RenderResult;
use crate::workspace::unit_dir;
use anyhow::{Context, Result};
use sha2::{Digest, Sha256};
use std::path::Path;
use std::time::Instant;
use tokio::process::Command;

pub async fn compile_unit_typst(
    workspace: &Path,
    cache_dir: &Path,
    typst_bin: &str,
    unit_id: &str,
    theme: &str,
    reveal: &[usize],
) -> Result<RenderResult> {
    let t0 = Instant::now();
    let dir = unit_dir(workspace, unit_id)?;
    let notes_path = dir.join("notes.typ");
    let notes_raw = std::fs::read_to_string(&notes_path)
        .with_context(|| format!("reading {}", notes_path.display()))?;
    let lib_raw = std::fs::read_to_string(workspace.join("lib/roxy.typ")).unwrap_or_default();

    let mut reveal_sorted = reveal.to_vec();
    reveal_sorted.sort_unstable();
    reveal_sorted.dedup();
    let reveal_csv = reveal_sorted
        .iter()
        .map(|n| n.to_string())
        .collect::<Vec<_>>()
        .join(",");

    let mut hasher = Sha256::new();
    hasher.update(notes_raw.as_bytes());
    hasher.update(b"\0");
    hasher.update(lib_raw.as_bytes());
    hasher.update(b"\0");
    hasher.update(theme.as_bytes());
    hasher.update(b"\0");
    hasher.update(reveal_csv.as_bytes());
    let hash = format!("{:x}", hasher.finalize());

    let svg_dir = cache_dir.join("svg").join(&hash);
    if svg_dir.exists() {
        let pages = read_sorted_svgs(&svg_dir)?;
        if !pages.is_empty() {
            return Ok(RenderResult {
                unit_id: unit_id.to_string(),
                ok: true,
                hash,
                theme: theme.to_string(),
                pages,
                error: None,
                compile_ms: t0.elapsed().as_millis() as u64,
            });
        }
    }

    std::fs::create_dir_all(&svg_dir)?;
    let out_pattern = svg_dir.join("page-{p}.svg");

    let output = Command::new(typst_bin)
        .arg("compile")
        .arg("--root")
        .arg(workspace)
        .arg("--format")
        .arg("svg")
        .arg("--input")
        .arg(format!("theme={theme}"))
        .arg("--input")
        .arg(format!("reveal={reveal_csv}"))
        .arg(&notes_path)
        .arg(&out_pattern)
        .output()
        .await
        .with_context(|| format!("spawning {typst_bin}"))?;

    let compile_ms = t0.elapsed().as_millis() as u64;
    if !output.status.success() {
        let _ = std::fs::remove_dir_all(&svg_dir);
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Ok(RenderResult {
            unit_id: unit_id.to_string(),
            ok: false,
            hash,
            theme: theme.to_string(),
            pages: Vec::new(),
            error: Some(if err.is_empty() {
                format!("typst exited with {}", output.status)
            } else {
                err
            }),
            compile_ms,
        });
    }

    let pages = read_sorted_svgs(&svg_dir)?;
    Ok(RenderResult {
        unit_id: unit_id.to_string(),
        ok: true,
        hash,
        theme: theme.to_string(),
        pages,
        error: None,
        compile_ms,
    })
}

fn read_sorted_svgs(dir: &Path) -> Result<Vec<String>> {
    let mut entries: Vec<(usize, std::path::PathBuf)> = Vec::new();
    for e in std::fs::read_dir(dir)?.flatten() {
        let p = e.path();
        if p.extension().and_then(|s| s.to_str()) != Some("svg") {
            continue;
        }
        let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        let num = stem
            .strip_prefix("page-")
            .and_then(|s| s.parse::<usize>().ok())
            .unwrap_or(0);
        entries.push((num, p));
    }
    entries.sort_by_key(|(n, _)| *n);
    let mut pages = Vec::with_capacity(entries.len());
    for (_, p) in entries {
        pages.push(std::fs::read_to_string(p)?);
    }
    Ok(pages)
}
