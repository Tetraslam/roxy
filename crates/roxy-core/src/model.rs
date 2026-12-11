use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum MasteryStatus {
    #[default]
    Unseen,
    Reading,
    Exercised,
    Proven,
}

impl MasteryStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Unseen => "unseen",
            Self::Reading => "reading",
            Self::Exercised => "exercised",
            Self::Proven => "proven",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "unseen" => Some(Self::Unseen),
            "reading" => Some(Self::Reading),
            "exercised" => Some(Self::Exercised),
            "proven" => Some(Self::Proven),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackMeta {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub group: Option<String>,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct FrontierFile {
    #[serde(default)]
    pub tracks: Vec<TrackMeta>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnitToml {
    pub title: String,
    #[serde(default)]
    pub subtitle: String,
    #[serde(default)]
    pub track: String,
    #[serde(default)]
    pub status: MasteryStatus,
    #[serde(default)]
    pub order: i32,
    #[serde(default)]
    pub prereqs: Vec<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub arxiv: Vec<String>,
    #[serde(default)]
    pub lab: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub updated_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum WidgetKind {
    Structured,
    Freeform,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WidgetRef {
    pub name: String,
    pub title: String,
    pub kind: WidgetKind,
    pub relpath: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SourceRef {
    pub name: String,
    pub kind: String,
    pub relpath: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FoldItem {
    pub index: usize,
    pub kind: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckResult {
    pub name: String,
    pub passed: bool,
    #[serde(default)]
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LabRunResult {
    pub unit_id: String,
    pub ok: bool,
    pub exit_code: i32,
    pub duration_ms: u64,
    pub stdout: String,
    pub stderr: String,
    pub checks: Vec<CheckResult>,
    pub artifacts: Vec<String>,
    pub data: BTreeMap<String, serde_json::Value>,
    pub ran_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnitSummary {
    pub id: String,
    pub track: String,
    pub slug: String,
    pub title: String,
    pub subtitle: String,
    pub status: MasteryStatus,
    pub order: i32,
    pub prereqs: Vec<String>,
    pub missing_prereqs: Vec<String>,
    pub tags: Vec<String>,
    pub has_lab: bool,
    pub widget_count: usize,
    pub source_count: usize,
    pub checks_passed: usize,
    pub checks_total: usize,
    pub updated_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UnitDetail {
    pub summary: UnitSummary,
    pub notes_typ: String,
    pub lab_py: Option<String>,
    pub unit_toml_raw: String,
    pub folds: Vec<FoldItem>,
    pub widgets: Vec<WidgetRef>,
    pub sources: Vec<SourceRef>,
    pub arxiv: Vec<String>,
    #[serde(default)]
    pub attempts: BTreeMap<String, String>,
    pub last_run: Option<LabRunResult>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FrontierEdge {
    pub from: String,
    pub to: String,
    pub satisfied: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FrontierGraph {
    pub workspace: String,
    pub tracks: Vec<TrackMeta>,
    pub units: Vec<UnitSummary>,
    pub edges: Vec<FrontierEdge>,
    pub counts: BTreeMap<String, usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenderResult {
    pub unit_id: String,
    pub ok: bool,
    pub hash: String,
    pub theme: String,
    pub pages: Vec<String>,
    pub error: Option<String>,
    pub compile_ms: u64,
}

/// `notes.typ` compiled through Typst's HTML target: a live, reflowing document
/// (native MathML, `<roxy-fold>` / `<roxy-widget>` elements the studio hydrates).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RenderHtml {
    pub unit_id: String,
    pub ok: bool,
    pub hash: String,
    /// Inner HTML of `<body>`.
    pub html: String,
    /// Typst's own stylesheet for the document (MathML layout rules).
    pub css: String,
    pub error: Option<String>,
    pub compile_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct FocusContext {
    pub unit_id: Option<String>,
    pub active_pane: Option<String>,
    pub active_file: Option<String>,
    pub cursor_line: Option<usize>,
    pub selection: Option<String>,
    pub revealed_folds: Vec<usize>,
    pub updated_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HandoffRequest {
    pub mode: String, // "advisor" | "challenge" | "zoom" | "widget" | "ask"
    pub unit_id: String,
    #[serde(default)]
    pub selection: Option<String>,
    #[serde(default)]
    pub problem_title: Option<String>,
    #[serde(default)]
    pub attempt: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub send_to_opencode: Option<bool>,
    #[serde(default)]
    pub emit_event: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HandoffResponse {
    pub prompt: String,
    pub emitted: bool,
    #[serde(default)]
    pub sent: bool,
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub session_title: Option<String>,
    #[serde(default)]
    pub send_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenCodeSessionInfo {
    pub id: String,
    pub title: String,
    pub updated_ms: u64,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenCodeConfig {
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub session_title: Option<String>,
    #[serde(default = "default_context_mode")]
    pub context_mode: String, // "auto" | "lean"
}

fn default_context_mode() -> String {
    "auto".to_string()
}

impl Default for OpenCodeConfig {
    fn default() -> Self {
        Self {
            session_id: None,
            session_title: None,
            context_mode: default_context_mode(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenCodeStatusResponse {
    pub available: bool,
    pub attached: OpenCodeConfig,
    pub attached_active: bool,
    pub sessions: Vec<OpenCodeSessionInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum SseEvent {
    WorkspaceChanged { unit_id: Option<String> },
    LabFinished { unit_id: String, ok: bool },
    ContextUpdated { unit_id: Option<String> },
}
