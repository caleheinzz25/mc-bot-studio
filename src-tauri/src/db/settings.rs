use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use super::DbState;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionDefaults {
    pub address: String,
    pub username: String,
    pub auto_reconnect: bool,
}

pub fn seed_defaults(conn: &Connection) -> Result<(), String> {
    conn.execute(
        "INSERT OR IGNORE INTO settings (key, value) VALUES ('default_address', 'localhost:25565')",
        [],
    )
    .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT OR IGNORE INTO settings (key, value) VALUES ('default_username', 'AzaleaBot')",
        [],
    )
    .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_reconnect', 'false')",
        [],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn db_get_settings(db: tauri::State<'_, DbState>) -> Result<ConnectionDefaults, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let address: String = conn
        .query_row(
            "SELECT value FROM settings WHERE key = 'default_address'",
            [],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "localhost:25565".to_string());
    let username: String = conn
        .query_row(
            "SELECT value FROM settings WHERE key = 'default_username'",
            [],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "AzaleaBot".to_string());
    let auto_reconnect: bool = conn
        .query_row(
            "SELECT value FROM settings WHERE key = 'auto_reconnect'",
            [],
            |r| r.get::<_, String>(0),
        )
        .map(|v| v == "true")
        .unwrap_or(false);

    Ok(ConnectionDefaults {
        address,
        username,
        auto_reconnect,
    })
}

#[tauri::command]
pub fn db_save_settings(
    db: tauri::State<'_, DbState>,
    address: String,
    username: String,
    auto_reconnect: Option<bool>,
) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO settings (key, value, updated_at) VALUES ('default_address', ?1, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
        params![address],
    )
    .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO settings (key, value, updated_at) VALUES ('default_username', ?1, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
        params![username],
    )
    .map_err(|e| e.to_string())?;
    if let Some(enabled) = auto_reconnect {
        conn.execute(
            "INSERT INTO settings (key, value, updated_at) VALUES ('auto_reconnect', ?1, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
            params![if enabled { "true" } else { "false" }],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}
