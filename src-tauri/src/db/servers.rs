use rusqlite::params;
use serde::{Deserialize, Serialize};

use super::DbState;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedServerRecord {
    pub id: String,
    pub name: String,
    pub address: String,
    pub notes: String,
    pub created_at: String,
}

fn map_server_row(row: &rusqlite::Row) -> rusqlite::Result<SavedServerRecord> {
    Ok(SavedServerRecord {
        id: row.get(0)?,
        name: row.get(1)?,
        address: row.get(2)?,
        notes: row.get(3)?,
        created_at: row.get(4)?,
    })
}

#[tauri::command]
pub fn db_list_servers(db: tauri::State<'_, DbState>) -> Result<Vec<SavedServerRecord>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, name, address, notes, created_at
             FROM saved_servers ORDER BY rowid DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], map_server_row)
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_add_server(
    db: tauri::State<'_, DbState>,
    name: String,
    address: String,
    notes: String,
) -> Result<SavedServerRecord, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let trimmed_addr = address.trim().to_string();
    if trimmed_addr.is_empty() {
        return Err("Server address cannot be empty".to_string());
    }
    let trimmed_name = if name.trim().is_empty() {
        trimmed_addr.clone()
    } else {
        name.trim().to_string()
    };
    let id = format!(
        "srv-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    );

    conn.execute(
        "INSERT INTO saved_servers (id, name, address, notes) VALUES (?1, ?2, ?3, ?4)",
        params![id, trimmed_name, trimmed_addr, notes.trim()],
    )
    .map_err(|e| format!("Failed to add server (address may already exist): {e}"))?;

    conn.query_row(
        "SELECT id, name, address, notes, created_at FROM saved_servers WHERE id = ?1",
        params![id],
        map_server_row,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_delete_server(db: tauri::State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM saved_servers WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}
