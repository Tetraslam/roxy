use crate::model::{
    FoldItem, FrontierEdge, FrontierFile, FrontierGraph, MasteryStatus, SourceRef, TrackMeta,
    UnitDetail, UnitSummary, UnitToml, WidgetKind, WidgetRef,
};
use crate::store::Store;
use anyhow::{Context, Result, bail};
use chrono::Utc;
use std::collections::{BTreeMap, HashMap};
use std::path::{Component, Path, PathBuf};

/// Ensure a relative path contains no `..`, root, or prefix components.
pub fn safe_rel_path(rel: &str) -> Result<PathBuf> {
    let p = Path::new(rel);
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            Component::Normal(seg) => out.push(seg),
            Component::CurDir => {}
            _ => bail!("invalid relative path: {rel}"),
        }
    }
    if out.as_os_str().is_empty() {
        bail!("empty path");
    }
    Ok(out)
}

pub fn unit_dir(workspace: &Path, unit_id: &str) -> Result<PathBuf> {
    let rel = safe_rel_path(unit_id)?;
    Ok(workspace.join("units").join(rel))
}

/// Parse `#hint(1, ...)` and `#derivation(2, ...)` fold markers out of `notes.typ`
/// so the UI can show clean spoiler-reveal buttons without spoiling the body.
pub fn parse_folds(notes_typ: &str) -> Vec<FoldItem> {
    let mut out = Vec::new();
    for line in notes_typ.lines() {
        let trimmed = line.trim();
        for kind in ["hint", "derivation"] {
            let prefix = format!("#{kind}(");
            if let Some(rest) = trimmed.strip_prefix(&prefix) {
                let head = rest.split(')').next().unwrap_or(rest);
                let mut parts = head.splitn(2, ',');
                if let Some(idx_s) = parts.next()
                    && let Ok(index) = idx_s.trim().parse::<usize>()
                {
                    let label = parts
                        .next()
                        .map(|p| {
                            let s = p.trim();
                            let after_colon = s.split_once(':').map(|(_, v)| v.trim()).unwrap_or(s);
                            after_colon.trim_matches('"').to_string()
                        })
                        .filter(|s| !s.is_empty())
                        .unwrap_or_else(|| format!("{kind} {index}"));
                    out.push(FoldItem {
                        index,
                        kind: kind.to_string(),
                        label,
                    });
                }
            }
        }
    }
    out.sort_by_key(|f| f.index);
    out
}

pub fn load_frontier_file(workspace: &Path) -> Result<FrontierFile> {
    let p = workspace.join("frontier.toml");
    if !p.exists() {
        return Ok(FrontierFile::default());
    }
    let raw = std::fs::read_to_string(&p).with_context(|| format!("reading {}", p.display()))?;
    let ff: FrontierFile =
        toml::from_str(&raw).with_context(|| format!("parsing {}", p.display()))?;
    Ok(ff)
}

pub fn list_widgets(unit_path: &Path) -> Vec<WidgetRef> {
    let dir = unit_path.join("widgets");
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut widgets = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("");
        let (kind, title) = match ext {
            "json" => {
                let t = std::fs::read_to_string(&path)
                    .ok()
                    .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
                    .and_then(|v| v.get("title").and_then(|x| x.as_str()).map(String::from))
                    .unwrap_or_else(|| name.trim_end_matches(".json").replace('_', " "));
                (WidgetKind::Structured, t)
            }
            "html" => {
                let t = std::fs::read_to_string(&path)
                    .ok()
                    .and_then(|s| extract_html_title(&s))
                    .unwrap_or_else(|| name.trim_end_matches(".html").replace('_', " "));
                (WidgetKind::Freeform, t)
            }
            _ => continue,
        };
        widgets.push(WidgetRef {
            name: name.to_string(),
            title,
            kind,
            relpath: format!("widgets/{name}"),
        });
    }
    widgets.sort_by(|a, b| a.name.cmp(&b.name));
    widgets
}

fn extract_html_title(html: &str) -> Option<String> {
    let lower = html.to_ascii_lowercase();
    let start = lower.find("<title>")? + 7;
    let end = lower[start..].find("</title>")? + start;
    let title = html[start..end]
        .trim()
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">");
    if title.is_empty() { None } else { Some(title) }
}

pub fn list_sources(unit_path: &Path) -> Vec<SourceRef> {
    let dir = unit_path.join("sources");
    let mut out = Vec::new();
    collect_sources(&dir, &dir, &mut out);
    out.sort_by(|a, b| a.relpath.cmp(&b.relpath));
    out
}

fn collect_sources(root: &Path, cur: &Path, out: &mut Vec<SourceRef>) {
    let Ok(entries) = std::fs::read_dir(cur) else {
        return;
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            collect_sources(root, &p, out);
            continue;
        }
        if !p.is_file() {
            continue;
        }
        let Ok(rel) = p.strip_prefix(root) else {
            continue;
        };
        let rel_s = rel.to_string_lossy().replace('\\', "/");
        let ext = p
            .extension()
            .and_then(|s| s.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !matches!(
            ext.as_str(),
            "pdf" | "tex" | "md" | "txt" | "typ" | "png" | "svg"
        ) {
            continue;
        }
        let size = p.metadata().map(|m| m.len()).unwrap_or(0);
        let name = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or(&rel_s)
            .to_string();
        out.push(SourceRef {
            name,
            kind: ext,
            relpath: format!("sources/{rel_s}"),
            size,
        });
    }
}

pub fn scan_workspace(
    workspace: &Path,
    store: Option<&Store>,
) -> Result<(FrontierGraph, Vec<(UnitSummary, String)>)> {
    let ff = load_frontier_file(workspace)?;
    let mut tracks_by_id: BTreeMap<String, TrackMeta> = BTreeMap::new();
    for t in ff.tracks {
        tracks_by_id.insert(t.id.clone(), t);
    }

    let units_root = workspace.join("units");
    let mut raw_units: Vec<(UnitSummary, String)> = Vec::new();
    let mut status_map: HashMap<String, MasteryStatus> = HashMap::new();

    if units_root.exists() {
        for track_entry in std::fs::read_dir(&units_root)?.flatten() {
            let track_path = track_entry.path();
            if !track_path.is_dir() {
                continue;
            }
            let Some(track_id) = track_path
                .file_name()
                .and_then(|s| s.to_str())
                .map(String::from)
            else {
                continue;
            };
            tracks_by_id
                .entry(track_id.clone())
                .or_insert_with(|| TrackMeta {
                    id: track_id.clone(),
                    title: track_id.replace('-', " "),
                    description: String::new(),
                    color: None,
                    order: 99,
                });
            for unit_entry in std::fs::read_dir(&track_path)?.flatten() {
                let u_path = unit_entry.path();
                if !u_path.is_dir() {
                    continue;
                }
                let toml_path = u_path.join("unit.toml");
                if !toml_path.exists() {
                    continue;
                }
                let Some(slug) = u_path
                    .file_name()
                    .and_then(|s| s.to_str())
                    .map(String::from)
                else {
                    continue;
                };
                let raw_toml = std::fs::read_to_string(&toml_path)
                    .with_context(|| format!("reading {}", toml_path.display()))?;
                let meta: UnitToml = toml::from_str(&raw_toml)
                    .with_context(|| format!("parsing {}", toml_path.display()))?;
                let id = format!("{track_id}/{slug}");
                let notes_name = meta.notes.as_deref().unwrap_or("notes.typ");
                let notes_text =
                    std::fs::read_to_string(u_path.join(notes_name)).unwrap_or_default();
                let lab_name = meta.lab.as_deref().unwrap_or("lab.py");
                let has_lab = u_path.join(lab_name).exists();
                let widgets = list_widgets(&u_path);
                let sources = list_sources(&u_path);
                let last_run = store.and_then(|s| s.latest_lab_run(&id).ok().flatten());
                let (checks_passed, checks_total) = last_run
                    .as_ref()
                    .map(|r| (r.checks.iter().filter(|c| c.passed).count(), r.checks.len()))
                    .unwrap_or((0, 0));

                status_map.insert(id.clone(), meta.status);
                let summary = UnitSummary {
                    id,
                    track: if meta.track.is_empty() {
                        track_id.clone()
                    } else {
                        meta.track.clone()
                    },
                    slug,
                    title: meta.title,
                    subtitle: meta.subtitle,
                    status: meta.status,
                    order: meta.order,
                    prereqs: meta.prereqs,
                    missing_prereqs: Vec::new(),
                    tags: meta.tags,
                    has_lab,
                    widget_count: widgets.len(),
                    source_count: sources.len(),
                    checks_passed,
                    checks_total,
                    updated_at: meta.updated_at,
                };
                raw_units.push((summary, notes_text));
            }
        }
    }

    // Resolve missing prerequisites & edges
    let mut edges = Vec::new();
    let mut counts: BTreeMap<String, usize> = BTreeMap::new();
    for (u, _) in &mut raw_units {
        *counts.entry(u.status.as_str().to_string()).or_default() += 1;
        for p in &u.prereqs {
            let st = status_map.get(p).copied().unwrap_or(MasteryStatus::Unseen);
            let satisfied = matches!(st, MasteryStatus::Exercised | MasteryStatus::Proven);
            if !satisfied {
                u.missing_prereqs.push(p.clone());
            }
            edges.push(FrontierEdge {
                from: p.clone(),
                to: u.id.clone(),
                satisfied,
            });
        }
    }

    raw_units.sort_by(|(a, _), (b, _)| {
        let ta = tracks_by_id.get(&a.track).map(|t| t.order).unwrap_or(99);
        let tb = tracks_by_id.get(&b.track).map(|t| t.order).unwrap_or(99);
        (ta, &a.track, a.order, &a.id).cmp(&(tb, &b.track, b.order, &b.id))
    });

    let mut tracks: Vec<TrackMeta> = tracks_by_id.into_values().collect();
    tracks.sort_by(|a, b| (a.order, &a.id).cmp(&(b.order, &b.id)));

    let graph = FrontierGraph {
        workspace: workspace.to_string_lossy().to_string(),
        tracks,
        units: raw_units.iter().map(|(u, _)| u.clone()).collect(),
        edges,
        counts,
    };
    Ok((graph, raw_units))
}

pub fn load_unit_detail(
    workspace: &Path,
    unit_id: &str,
    store: Option<&Store>,
) -> Result<UnitDetail> {
    let dir = unit_dir(workspace, unit_id)?;
    let toml_path = dir.join("unit.toml");
    if !toml_path.exists() {
        bail!("unit not found: {unit_id}");
    }
    let unit_toml_raw = std::fs::read_to_string(&toml_path)?;
    let meta: UnitToml = toml::from_str(&unit_toml_raw)?;
    let notes_name = meta.notes.as_deref().unwrap_or("notes.typ");
    let notes_typ = std::fs::read_to_string(dir.join(notes_name)).unwrap_or_default();
    let lab_name = meta.lab.as_deref().unwrap_or("lab.py");
    let lab_path = dir.join(lab_name);
    let lab_py = if lab_path.exists() {
        Some(std::fs::read_to_string(lab_path)?)
    } else {
        None
    };
    let folds = parse_folds(&notes_typ);
    let widgets = list_widgets(&dir);
    let sources = list_sources(&dir);
    let last_run = store.and_then(|s| s.latest_lab_run(unit_id).ok().flatten());

    let (graph, _) = scan_workspace(workspace, store)?;
    let summary = graph
        .units
        .into_iter()
        .find(|u| u.id == unit_id)
        .ok_or_else(|| anyhow::anyhow!("unit missing from scan: {unit_id}"))?;

    Ok(UnitDetail {
        summary,
        notes_typ,
        lab_py,
        unit_toml_raw,
        folds,
        widgets,
        sources,
        arxiv: meta.arxiv,
        last_run,
    })
}

pub fn update_unit_status(workspace: &Path, unit_id: &str, status: MasteryStatus) -> Result<()> {
    let dir = unit_dir(workspace, unit_id)?;
    let toml_path = dir.join("unit.toml");
    if !toml_path.exists() {
        bail!("unit not found: {unit_id}");
    }
    let raw = std::fs::read_to_string(&toml_path)?;
    let mut meta: UnitToml = toml::from_str(&raw)?;
    meta.status = status;
    meta.updated_at = Some(Utc::now());
    let updated = toml::to_string_pretty(&meta)?;
    std::fs::write(&toml_path, updated)?;
    Ok(())
}

pub fn write_unit_file(
    workspace: &Path,
    unit_id: &str,
    relpath: &str,
    content: &str,
) -> Result<PathBuf> {
    let dir = unit_dir(workspace, unit_id)?;
    if !dir.exists() {
        bail!("unit not found: {unit_id}");
    }
    let rel = safe_rel_path(relpath)?;
    let target = dir.join(rel);
    if let Some(p) = target.parent() {
        std::fs::create_dir_all(p)?;
    }
    std::fs::write(&target, content)?;
    Ok(target)
}

/// Default shared Typst monograph library (`lib/roxy.typ`).
pub const DEFAULT_ROXY_TYP: &str = r##"// Shared Roxy monograph styling & spoiler-protected proof macros.
// Compiles cleanly both standalone (`typst compile notes.typ`) and inside Roxy Studio.

#let _theme = sys.inputs.at("theme", default: "light")
#let _reveal = sys.inputs.at("reveal", default: "").split(",").filter(x => x != "")

#let palette = if _theme == "dark" {
  (
    bg: rgb("#111317"),
    surface: rgb("#181b21"),
    ink: rgb("#e6e4de"),
    muted: rgb("#9398a6"),
    rule: rgb("#2a2f3a"),
    accent: rgb("#e86a42"),
    blue: rgb("#6ea4e8"),
    ok: rgb("#5fb882"),
    hint_bg: rgb("#1c1917"),
  )
} else {
  (
    bg: rgb("#f8f6f1"),
    surface: rgb("#f1eee6"),
    ink: rgb("#1b1a17"),
    muted: rgb("#68645a"),
    rule: rgb("#dcd6c8"),
    accent: rgb("#c84b28"),
    blue: rgb("#234b7a"),
    ok: rgb("#256f46"),
    hint_bg: rgb("#f4efe4"),
  )
}

#let roxy-doc(title: "", subtitle: "", track: "", body) = {
  set page(
    width: 680pt,
    height: auto,
    margin: (x: 34pt, y: 28pt),
    fill: palette.bg,
  )
  set text(
    font: ("Source Serif 4", "Libertinus Serif", "New Computer Modern", "DejaVu Serif"),
    size: 11.2pt,
    fill: palette.ink,
  )
  set par(leading: 0.72em, justify: false)
  set math.equation(numbering: "(1)")
  show raw: set text(font: ("Commit Mono", "JetBrains Mono", "DejaVu Sans Mono"), size: 9.4pt)
  show raw.where(block: true): block.with(
    fill: palette.surface,
    stroke: 0.6pt + palette.rule,
    inset: 9pt,
    radius: 3pt,
    width: 100%,
  )
  show heading.where(level: 1): it => {
    v(1.1em, weak: true)
    text(size: 15.5pt, weight: "semibold", fill: palette.ink, it.body)
    v(0.25em, weak: true)
    line(length: 100%, stroke: 0.6pt + palette.rule)
    v(0.45em, weak: true)
  }
  show heading.where(level: 2): it => {
    v(0.95em, weak: true)
    text(size: 12.6pt, weight: "semibold", fill: palette.ink, it.body)
    v(0.3em, weak: true)
  }

  if track != "" {
    text(
      font: ("Commit Mono", "DejaVu Sans Mono"),
      size: 8.5pt,
      fill: palette.accent,
      tracking: 0.08em,
      upper(track),
    )
    v(0.25em, weak: true)
  }
  if title != "" {
    text(size: 22pt, weight: "bold", fill: palette.ink, title)
    v(0.2em, weak: true)
  }
  if subtitle != "" {
    text(size: 11pt, style: "italic", fill: palette.muted, subtitle)
    v(0.8em, weak: true)
  }
  line(length: 100%, stroke: 0.8pt + palette.rule)
  v(0.8em, weak: true)
  body
}

#let _callout(kind, title, border_color, bg_color, body) = {
  v(0.55em, weak: true)
  block(
    width: 100%,
    fill: bg_color,
    stroke: (left: 2.2pt + border_color, rest: 0.5pt + palette.rule),
    inset: (x: 12pt, y: 9pt),
    radius: (right: 3pt),
  )[
    #text(
      font: ("Commit Mono", "DejaVu Sans Mono"),
      size: 8.8pt,
      weight: "bold",
      fill: border_color,
    )[#upper(kind)#if title != "" [ — #title]]
    #v(0.35em, weak: true)
    #body
  ]
  v(0.55em, weak: true)
}

#let definition(title: "", body) = _callout("Definition", title, palette.blue, palette.surface, body)
#let theorem(title: "", body) = _callout("Theorem", title, palette.accent, palette.surface, body)
#let remark(title: "", body) = _callout("Remark", title, palette.muted, palette.bg, body)
#let problem(title: "", body) = _callout("Problem (Type 2 Fun)", title, palette.accent, palette.hint_bg, body)

#let hint(idx, title: "", body) = {
  let shown = _reveal.contains(str(idx))
  let lbl = if title != "" { "Hint " + str(idx) + " — " + title } else { "Hint " + str(idx) }
  if shown {
    _callout(lbl, "", palette.ok, palette.hint_bg, body)
  } else {
    v(0.35em, weak: true)
    block(
      width: 100%,
      fill: palette.surface,
      stroke: (dash: "dashed", paint: palette.rule, thickness: 0.8pt),
      inset: (x: 11pt, y: 7pt),
      radius: 3pt,
    )[
      #text(font: ("Commit Mono", "DejaVu Sans Mono"), size: 8.8pt, fill: palette.muted)[
        ▸ #lbl (locked — bash your head first, or unlock Fold \##str(idx) in the toolbar)
      ]
    ]
    v(0.35em, weak: true)
  }
}

#let derivation(idx, title: "", body) = {
  let shown = _reveal.contains(str(idx))
  let lbl = if title != "" { "Derivation " + str(idx) + " — " + title } else { "Derivation " + str(idx) }
  if shown {
    _callout(lbl, "", palette.blue, palette.surface, body)
  } else {
    v(0.35em, weak: true)
    block(
      width: 100%,
      fill: palette.surface,
      stroke: (dash: "dashed", paint: palette.rule, thickness: 0.8pt),
      inset: (x: 11pt, y: 7pt),
      radius: 3pt,
    )[
      #text(font: ("Commit Mono", "DejaVu Sans Mono"), size: 8.8pt, fill: palette.muted)[
        ▸ #lbl (folded — unlock Fold \##str(idx) to inspect full steps)
      ]
    ]
    v(0.35em, weak: true)
  }
}
"##;
