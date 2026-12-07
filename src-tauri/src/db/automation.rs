use rusqlite::params;
use serde::{Deserialize, Serialize};

use super::DbState;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SequenceStepRecord {
    pub id: String,
    pub command: String,
    pub delay_ms: u64,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TriggerRuleRecord {
    pub id: String,
    pub name: String,
    pub condition_type: String,
    pub condition_value: String,
    pub action_command: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedConfigRecord {
    pub id: String,
    pub category: String,
    pub name: String,
    pub updated_at: String,
    pub payload_json: String,
}

#[tauri::command]
pub fn db_get_sequence_steps(db: tauri::State<'_, DbState>) -> Result<Vec<SequenceStepRecord>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id, command, delay_ms, enabled FROM sequence_steps ORDER BY position ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(SequenceStepRecord {
                id: row.get(0)?,
                command: row.get(1)?,
                delay_ms: row.get::<_, i64>(2)? as u64,
                enabled: row.get::<_, i64>(3)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;

    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_replace_sequence_steps(
    db: tauri::State<'_, DbState>,
    steps: Vec<SequenceStepRecord>,
) -> Result<(), String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM sequence_steps", [])
        .map_err(|e| e.to_string())?;
    for (idx, step) in steps.iter().enumerate() {
        tx.execute(
            "INSERT INTO sequence_steps (id, position, command, delay_ms, enabled) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![step.id, idx as i64, step.command, step.delay_ms as i64, if step.enabled { 1 } else { 0 }],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_get_triggers(db: tauri::State<'_, DbState>) -> Result<Vec<TriggerRuleRecord>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, name, condition_type, condition_value, action_command, enabled
             FROM trigger_rules ORDER BY position ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(TriggerRuleRecord {
                id: row.get(0)?,
                name: row.get(1)?,
                condition_type: row.get(2)?,
                condition_value: row.get(3)?,
                action_command: row.get(4)?,
                enabled: row.get::<_, i64>(5)? != 0,
            })
        })
        .map_err(|e| e.to_string())?;

    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_replace_triggers(
    db: tauri::State<'_, DbState>,
    rules: Vec<TriggerRuleRecord>,
) -> Result<(), String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM trigger_rules", [])
        .map_err(|e| e.to_string())?;
    for (idx, rule) in rules.iter().enumerate() {
        tx.execute(
            "INSERT INTO trigger_rules (id, position, name, condition_type, condition_value, action_command, enabled)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                rule.id,
                idx as i64,
                rule.name,
                rule.condition_type,
                rule.condition_value,
                rule.action_command,
                if rule.enabled { 1 } else { 0 }
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_get_manual_macros(db: tauri::State<'_, DbState>) -> Result<Vec<String>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT command FROM manual_macros ORDER BY position ASC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_replace_manual_macros(
    db: tauri::State<'_, DbState>,
    commands: Vec<String>,
) -> Result<(), String> {
    let mut conn = db.0.lock().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM manual_macros", [])
        .map_err(|e| e.to_string())?;
    for (idx, cmd) in commands.iter().enumerate() {
        tx.execute(
            "INSERT OR IGNORE INTO manual_macros (command, position) VALUES (?1, ?2)",
            params![cmd, idx as i64],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_list_saved_configs(
    db: tauri::State<'_, DbState>,
    category: Option<String>,
) -> Result<Vec<SavedConfigRecord>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let map_row = |row: &rusqlite::Row| -> rusqlite::Result<SavedConfigRecord> {
        Ok(SavedConfigRecord {
            id: row.get(0)?,
            category: row.get(1)?,
            name: row.get(2)?,
            updated_at: row.get(3)?,
            payload_json: row.get(4)?,
        })
    };

    if let Some(cat) = category {
        let mut stmt = conn
            .prepare(
                "SELECT id, category, name, updated_at, payload_json
                 FROM saved_configs WHERE category = ?1 ORDER BY rowid DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![cat], map_row).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    } else {
        let mut stmt = conn
            .prepare(
                "SELECT id, category, name, updated_at, payload_json
                 FROM saved_configs ORDER BY rowid DESC",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt.query_map([], map_row).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn db_save_config(
    db: tauri::State<'_, DbState>,
    config: SavedConfigRecord,
) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO saved_configs (id, category, name, updated_at, payload_json)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(category, name) DO UPDATE SET
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json",
        params![
            config.id,
            config.category,
            config.name,
            config.updated_at,
            config.payload_json
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn db_delete_config(db: tauri::State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM saved_configs WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionPresetRecord {
    pub id: String,
    pub name: String,
    pub updated_at: String,
    pub payload_json: String,
}

#[tauri::command]
pub fn db_list_session_presets(
    db: tauri::State<'_, DbState>,
) -> Result<Vec<SessionPresetRecord>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, name, updated_at, payload_json
             FROM saved_session_presets ORDER BY rowid DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(SessionPresetRecord {
                id: row.get(0)?,
                name: row.get(1)?,
                updated_at: row.get(2)?,
                payload_json: row.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_save_session_preset(
    db: tauri::State<'_, DbState>,
    preset: SessionPresetRecord,
) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO saved_session_presets (id, name, updated_at, payload_json)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(name) DO UPDATE SET
           updated_at = excluded.updated_at,
           payload_json = excluded.payload_json",
        params![preset.id, preset.name, preset.updated_at, preset.payload_json],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn db_delete_session_preset(db: tauri::State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM saved_session_presets WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}
