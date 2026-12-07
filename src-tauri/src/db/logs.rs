use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use super::DbState;

pub fn purge_old_logs(conn: &Connection) -> usize {
    let deleted = conn
        .execute(
            "DELETE FROM bot_logs WHERE created_at != '' AND created_at < datetime('now', '-7 days')",
            [],
        )
        .unwrap_or(0);
    if deleted > 0 {
        let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
    }
    deleted
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BotLogRecord {
    pub id: i64,
    pub account_id: String,
    pub kind: String,
    pub message: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchLogInput {
    pub account_id: Option<String>,
    pub kind: String,
    pub message: String,
    pub timestamp: String,
}

#[tauri::command]
pub fn db_append_log(
    db: tauri::State<'_, DbState>,
    account_id: Option<String>,
    kind: String,
    message: String,
    timestamp: String,
) -> Result<i64, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let acc = account_id.unwrap_or_else(|| "default".to_string());
    conn.execute(
        "INSERT INTO bot_logs (account_id, kind, message, timestamp) VALUES (?1, ?2, ?3, ?4)",
        params![acc, kind, message, timestamp],
    )
    .map_err(|e| e.to_string())?;
    Ok(conn.last_insert_rowid())
}

#[tauri::command]
pub fn db_append_logs_batch(
    db: tauri::State<'_, DbState>,
    entries: Vec<BatchLogInput>,
) -> Result<(), String> {
    if entries.is_empty() {
        return Ok(());
    }
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    {
        let mut stmt = tx
            .prepare_cached(
                "INSERT INTO bot_logs (account_id, kind, message, timestamp) VALUES (?1, ?2, ?3, ?4)",
            )
            .map_err(|e| e.to_string())?;
        for entry in entries {
            let acc = entry.account_id.unwrap_or_else(|| "default".to_string());
            stmt.execute(params![acc, entry.kind, entry.message, entry.timestamp])
                .map_err(|e| e.to_string())?;
        }
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn db_get_logs(
    db: tauri::State<'_, DbState>,
    account_id: Option<String>,
    limit: Option<u32>,
) -> Result<Vec<BotLogRecord>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let lim = limit.unwrap_or(200) as i64;
    let map_row = |row: &rusqlite::Row| -> rusqlite::Result<BotLogRecord> {
        Ok(BotLogRecord {
            id: row.get(0)?,
            account_id: row.get(1)?,
            kind: row.get(2)?,
            message: row.get(3)?,
            timestamp: row.get(4)?,
        })
    };

    if let Some(acc) = account_id.filter(|s| !s.trim().is_empty()) {
        let mut stmt = conn
            .prepare(
                "SELECT id, account_id, kind, message, timestamp FROM (
                    SELECT id, account_id, kind, message, timestamp
                    FROM bot_logs WHERE account_id = ?1 ORDER BY id DESC LIMIT ?2
                 ) ORDER BY id ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![acc, lim], map_row).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT id, account_id, kind, message, timestamp FROM (
                    SELECT id, account_id, kind, message, timestamp
                    FROM bot_logs ORDER BY id DESC LIMIT ?1
                 ) ORDER BY id ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![lim], map_row).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn db_clear_logs(
    db: tauri::State<'_, DbState>,
    account_id: Option<String>,
) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    if let Some(acc) = account_id.filter(|s| !s.trim().is_empty()) {
        conn.execute("DELETE FROM bot_logs WHERE account_id = ?1", params![acc])
            .map_err(|e| e.to_string())?;
    } else {
        conn.execute("DELETE FROM bot_logs", [])
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
