use crate::model::{RenderHtml, RenderResult};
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

/// Compile `notes.typ` to HTML. Theme and fold state are not inputs: the studio
/// applies both in the browser, so one compile serves every view of the document.
pub async fn compile_unit_html(
    workspace: &Path,
    cache_dir: &Path,
    typst_bin: &str,
    unit_id: &str,
) -> Result<RenderHtml> {
    let t0 = Instant::now();
    let dir = unit_dir(workspace, unit_id)?;
    let notes_path = dir.join("notes.typ");
    let notes_raw = std::fs::read_to_string(&notes_path)
        .with_context(|| format!("reading {}", notes_path.display()))?;
    let lib_raw = std::fs::read_to_string(workspace.join("lib/roxy.typ")).unwrap_or_default();

    let mut hasher = Sha256::new();
    hasher.update(b"html\0");
    hasher.update(notes_raw.as_bytes());
    hasher.update(b"\0");
    hasher.update(lib_raw.as_bytes());
    let hash = format!("{:x}", hasher.finalize());

    let html_dir = cache_dir.join("html");
    std::fs::create_dir_all(&html_dir)?;
    let out_path = html_dir.join(format!("{hash}.html"));

    let done = |raw: &str, compile_ms: u64| {
        let (css, html) = split_html_document(raw);
        RenderHtml {
            unit_id: unit_id.to_string(),
            ok: true,
            hash: hash.clone(),
            html,
            css,
            error: None,
            compile_ms,
        }
    };

    if let Ok(raw) = std::fs::read_to_string(&out_path)
        && !raw.is_empty()
    {
        return Ok(done(&raw, t0.elapsed().as_millis() as u64));
    }

    // Write to a temp name so a concurrent reader never sees a partial file.
    let tmp_path = html_dir.join(format!("{hash}.{}.tmp", std::process::id()));
    let output = Command::new(typst_bin)
        .arg("compile")
        .arg("--root")
        .arg(workspace)
        .arg("--features")
        .arg("html")
        .arg("--format")
        .arg("html")
        .arg("--diagnostic-format")
        .arg("short")
        .arg(&notes_path)
        .arg(&tmp_path)
        .output()
        .await
        .with_context(|| format!("spawning {typst_bin}"))?;

    let compile_ms = t0.elapsed().as_millis() as u64;
    if !output.status.success() {
        let _ = std::fs::remove_file(&tmp_path);
        let stderr = String::from_utf8_lossy(&output.stderr);
        let err = clean_diagnostics(&stderr, workspace);
        return Ok(RenderHtml {
            unit_id: unit_id.to_string(),
            ok: false,
            hash,
            html: String::new(),
            css: String::new(),
            error: Some(if err.is_empty() {
                format!("typst exited with {}", output.status)
            } else {
                err
            }),
            compile_ms,
        });
    }

    let raw = std::fs::read_to_string(&tmp_path)?;
    let _ = std::fs::rename(&tmp_path, &out_path);
    Ok(done(&raw, compile_ms))
}

/// Keep errors only (the HTML target always warns that it is experimental) and
/// make paths workspace-relative.
fn clean_diagnostics(stderr: &str, workspace: &Path) -> String {
    let root = format!("{}/", workspace.to_string_lossy().trim_end_matches('/'));
    stderr
        .lines()
        .filter(|l| l.contains("error:"))
        .map(|l| l.replace(&root, ""))
        .collect::<Vec<_>>()
        .join("\n")
}

/// Split a Typst HTML document into (stylesheet, body inner HTML).
fn split_html_document(raw: &str) -> (String, String) {
    let css = match (raw.find("<style>"), raw.find("</style>")) {
        (Some(a), Some(b)) if b > a => raw[a + 7..b].to_string(),
        _ => String::new(),
    };
    let body = match (raw.find("<body>"), raw.rfind("</body>")) {
        (Some(a), Some(b)) if b > a => raw[a + 6..b].to_string(),
        _ => raw.to_string(),
    };
    (css, body)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_style_and_body() {
        let (css, body) = split_html_document(
            "<!DOCTYPE html><html><head><style>mtd{a:b}</style></head><body><p>x</p></body></html>",
        );
        assert_eq!(css, "mtd{a:b}");
        assert_eq!(body, "<p>x</p>");
    }

    #[test]
    fn diagnostics_drop_warnings_and_absolute_paths() {
        let out = clean_diagnostics(
            "warning: html export is under active development\n/ws/units/a/b/notes.typ:3:2: error: unknown variable: foo\n",
            Path::new("/ws"),
        );
        assert_eq!(out, "units/a/b/notes.typ:3:2: error: unknown variable: foo");
    }
}
