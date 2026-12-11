use crate::model::{LabRunResult, UnitSummary};
use anyhow::{Context, Result};
use rusqlite::{Connection, OptionalExtension, params};
use std::path::Path;

pub struct Store {
    conn: Connection,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)
            .with_context(|| format!("opening sqlite db {}", path.display()))?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS units_fts_meta (
                id TEXT PRIMARY KEY,
                track TEXT NOT NULL,
                title TEXT NOT NULL,
                subtitle TEXT NOT NULL,
                status TEXT NOT NULL,
                tags TEXT NOT NULL,
                notes TEXT NOT NULL
            );

            CREATE VIRTUAL TABLE IF NOT EXISTS units_fts USING fts5(
                id,
                title,
                subtitle,
                tags,
                notes,
                tokenize='porter unicode61'
            );

            CREATE TABLE IF NOT EXISTS lab_runs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                unit_id TEXT NOT NULL,
                ok INTEGER NOT NULL,
                exit_code INTEGER NOT NULL,
                duration_ms INTEGER NOT NULL,
                checks_passed INTEGER NOT NULL,
                checks_total INTEGER NOT NULL,
                payload_json TEXT NOT NULL,
                ran_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_lab_runs_unit_time ON lab_runs(unit_id, id DESC);
            "#,
        )?;
        Ok(Self { conn })
    }

    pub fn reindex_units(&self, items: &[(UnitSummary, String)]) -> Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute("DELETE FROM units_fts_meta", [])?;
        tx.execute("DELETE FROM units_fts", [])?;
        for (u, notes) in items {
            let tags = u.tags.join(" ");
            tx.execute(
                "INSERT INTO units_fts_meta (id, track, title, subtitle, status, tags, notes) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![u.id, u.track, u.title, u.subtitle, u.status.as_str(), tags, notes],
            )?;
            tx.execute(
                "INSERT INTO units_fts (id, title, subtitle, tags, notes) VALUES (?1, ?2, ?3, ?4, ?5)",
                params![u.id, u.title, u.subtitle, tags, notes],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    pub fn search_unit_ids(&self, query: &str) -> Result<Vec<String>> {
        let q = query.trim();
        if q.is_empty() {
            return Ok(Vec::new());
        }
        // Build safe prefix FTS5 query from whitespace tokens.
        let tokens: Vec<String> = q
            .split_whitespace()
            .filter_map(|t| {
                let clean: String = t
                    .chars()
                    .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
                    .collect();
                if clean.is_empty() {
                    None
                } else {
                    Some(format!("\"{clean}\"*"))
                }
            })
            .collect();
        if tokens.is_empty() {
            return Ok(Vec::new());
        }
        let match_expr = tokens.join(" AND ");
        let mut stmt = self.conn.prepare(
            "SELECT id FROM units_fts WHERE units_fts MATCH ?1 ORDER BY bm25(units_fts) LIMIT 50",
        )?;
        let rows = stmt
            .query_map(params![match_expr], |r| r.get::<_, String>(0))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn record_lab_run(&self, run: &LabRunResult) -> Result<()> {
        let passed = run.checks.iter().filter(|c| c.passed).count() as i64;
        let total = run.checks.len() as i64;
        let payload = serde_json::to_string(run)?;
        self.conn.execute(
            "INSERT INTO lab_runs (unit_id, ok, exit_code, duration_ms, checks_passed, checks_total, payload_json, ran_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                run.unit_id,
                if run.ok { 1 } else { 0 },
                run.exit_code,
                run.duration_ms as i64,
                passed,
                total,
                payload,
                run.ran_at.to_rfc3339()
            ],
        )?;
        Ok(())
    }

    pub fn latest_lab_run(&self, unit_id: &str) -> Result<Option<LabRunResult>> {
        let raw: Option<String> = self
            .conn
            .query_row(
                "SELECT payload_json FROM lab_runs WHERE unit_id = ?1 ORDER BY id DESC LIMIT 1",
                params![unit_id],
                |r| r.get(0),
            )
            .optional()?;
        match raw {
            Some(s) => Ok(Some(serde_json::from_str(&s)?)),
            None => Ok(None),
        }
    }
}
