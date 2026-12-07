use rusqlite::params;
use serde::{Deserialize, Serialize};

use super::DbState;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BotAccountRecord {
    pub id: String,
    pub username: String,
    pub auth_type: String,
    pub label: String,
    pub server_address: String,
    pub is_active: bool,
    pub created_at: String,
}

fn map_account_row(row: &rusqlite::Row) -> rusqlite::Result<BotAccountRecord> {
    Ok(BotAccountRecord {
        id: row.get(0)?,
        username: row.get(1)?,
        auth_type: row.get(2)?,
        label: row.get(3)?,
        server_address: row.get(4)?,
        is_active: row.get::<_, i64>(5)? != 0,
        created_at: row.get(6)?,
    })
}

#[tauri::command]
pub fn db_list_accounts(db: tauri::State<'_, DbState>) -> Result<Vec<BotAccountRecord>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, username, auth_type, label, server_address, is_active, created_at
             FROM bot_accounts ORDER BY is_active DESC, rowid DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], map_account_row)
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_add_account(
    db: tauri::State<'_, DbState>,
    username: String,
    auth_type: String,
    label: String,
) -> Result<BotAccountRecord, String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    let trimmed_user = username.trim().to_string();
    if trimmed_user.is_empty() {
        return Err("Username or email cannot be empty".to_string());
    }
    let kind = if auth_type == "microsoft" {
        "microsoft".to_string()
    } else {
        "offline".to_string()
    };
    let id = format!(
        "acc-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    );

    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM bot_accounts", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    let is_active = count == 0;

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "INSERT INTO bot_accounts (id, username, auth_type, label, is_active)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, trimmed_user, kind, label.trim(), if is_active { 1 } else { 0 }],
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;

    conn.query_row(
        "SELECT id, username, auth_type, label, server_address, is_active, created_at
         FROM bot_accounts WHERE id = ?1",
        params![id],
        map_account_row,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_update_account_server(
    db: tauri::State<'_, DbState>,
    id: String,
    server_address: String,
) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE bot_accounts SET server_address = ?1 WHERE id = ?2",
        params![server_address.trim(), id],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn db_set_active_account(db: tauri::State<'_, DbState>, id: String) -> Result<(), String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("UPDATE bot_accounts SET is_active = 0", [])
        .map_err(|e| e.to_string())?;
    tx.execute(
        "UPDATE bot_accounts SET is_active = 1 WHERE id = ?1",
        params![id],
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_delete_account(db: tauri::State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM bot_accounts WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}
