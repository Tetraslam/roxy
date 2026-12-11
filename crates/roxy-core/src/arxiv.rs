use crate::model::UnitToml;
use crate::workspace::unit_dir;
use anyhow::{Context, Result, bail};
use flate2::read::GzDecoder;
use std::io::Cursor;
use std::path::Path;
use tar::Archive;

/// Normalize an arXiv identifier (accepts `2501.12345`, `https://arxiv.org/abs/2501.12345`, etc.)
pub fn normalize_arxiv_id(input: &str) -> Result<String> {
    let s = input
        .trim()
        .trim_start_matches("https://arxiv.org/abs/")
        .trim_start_matches("http://arxiv.org/abs/")
        .trim_start_matches("https://arxiv.org/pdf/")
        .trim_start_matches("arxiv:")
        .trim_end_matches(".pdf")
        .trim();
    if s.is_empty()
        || !s
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '/'))
    {
        bail!("invalid arXiv identifier: {input}");
    }
    Ok(s.to_string())
}

pub async fn fetch_arxiv_into_unit(
    workspace: &Path,
    unit_id: &str,
    raw_id: &str,
) -> Result<Vec<String>> {
    let arxiv_id = normalize_arxiv_id(raw_id)?;
    let dir = unit_dir(workspace, unit_id)?;
    if !dir.exists() {
        bail!("unit not found: {unit_id}");
    }
    let sources_dir = dir.join("sources");
    std::fs::create_dir_all(&sources_dir)?;

    let client = reqwest::Client::builder()
        .user_agent("roxy/0.1 (local study studio)")
        .timeout(std::time::Duration::from_secs(45))
        .build()?;

    let safe_id = arxiv_id.replace('/', "_");
    let mut saved = Vec::new();

    // 1. Fetch PDF
    let pdf_url = format!("https://arxiv.org/pdf/{arxiv_id}.pdf");
    let pdf_resp = client
        .get(&pdf_url)
        .send()
        .await
        .context("fetching arXiv pdf")?;
    if !pdf_resp.status().is_success() {
        bail!("arXiv PDF fetch failed ({}): {pdf_url}", pdf_resp.status());
    }
    let pdf_bytes = pdf_resp.bytes().await?;
    let pdf_rel = format!("sources/arxiv-{safe_id}.pdf");
    std::fs::write(dir.join(&pdf_rel), &pdf_bytes)?;
    saved.push(pdf_rel);

    // 2. Best-effort fetch & extract `.tex` source from e-print tarball
    let src_url = format!("https://arxiv.org/e-print/{arxiv_id}");
    if let Ok(resp) = client.get(&src_url).send().await
        && resp.status().is_success()
        && let Ok(bytes) = resp.bytes().await
    {
        let tex_dir = sources_dir.join(format!("arxiv-{safe_id}-tex"));
        let _ = std::fs::create_dir_all(&tex_dir);
        if extract_tex_tarball(&bytes, &tex_dir).is_ok() {
            saved.push(format!("sources/arxiv-{safe_id}-tex"));
        }
    }

    // 3. Record arXiv id in unit.toml if not already listed
    let toml_path = dir.join("unit.toml");
    if let Ok(raw) = std::fs::read_to_string(&toml_path)
        && let Ok(mut meta) = toml::from_str::<UnitToml>(&raw)
        && !meta.arxiv.contains(&arxiv_id)
    {
        meta.arxiv.push(arxiv_id);
        if let Ok(s) = toml::to_string_pretty(&meta) {
            let _ = std::fs::write(&toml_path, s);
        }
    }

    Ok(saved)
}

fn extract_tex_tarball(bytes: &[u8], dest: &Path) -> Result<()> {
    let gz = GzDecoder::new(Cursor::new(bytes));
    let mut archive = Archive::new(gz);
    for entry in archive.entries()? {
        let mut entry = entry?;
        let path = entry.path()?.into_owned();
        if path.components().any(|c| {
            matches!(
                c,
                std::path::Component::ParentDir | std::path::Component::RootDir
            )
        }) {
            continue;
        }
        let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("");
        if !matches!(ext, "tex" | "bib" | "sty") {
            continue;
        }
        let target = dest.join(path);
        if let Some(p) = target.parent() {
            std::fs::create_dir_all(p)?;
        }
        entry.unpack(target)?;
    }
    Ok(())
}
