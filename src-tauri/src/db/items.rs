use azalea::registry::{Registry, builtin::ItemKind, item::MaxStackSizeExt};
use rusqlite::{Connection, params};
use serde::{Deserialize, Serialize};

use super::DbState;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MinecraftItemRecord {
    pub id: i64,
    pub registry_id: String,
    pub display_name: String,
    pub max_stack_size: i32,
}

pub fn format_display_name(registry_id: &str) -> String {
    let raw = registry_id.strip_prefix("minecraft:").unwrap_or(registry_id);
    raw.split('_')
        .filter(|part| !part.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn sync_minecraft_items(conn: &mut Connection) -> Result<(), String> {
    let expected = (ItemKind::MAX_ID as i64) + 1;
    let existing: i64 = conn
        .query_row("SELECT COUNT(*) FROM minecraft_items", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;

    if existing == expected {
        return Ok(());
    }

    let tx = conn.transaction().map_err(|e| e.to_string())?;
    {
        let mut stmt = tx
            .prepare(
                "INSERT INTO minecraft_items (id, registry_id, display_name, max_stack_size)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(id) DO UPDATE SET
                   registry_id = excluded.registry_id,
                   display_name = excluded.display_name,
                   max_stack_size = excluded.max_stack_size",
            )
            .map_err(|e| e.to_string())?;

        for id in 0..=ItemKind::MAX_ID {
            if let Ok(item) = ItemKind::from_id(Default::default(), id) {
                let registry_id = item.to_string();
                let display_name = format_display_name(&registry_id);
                let max_stack_size = item.max_stack_size();
                stmt.execute(params![id as i64, registry_id, display_name, max_stack_size])
                    .map_err(|e| e.to_string())?;
            }
        }
    }
    tx.commit().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn db_search_minecraft_items(
    db: tauri::State<'_, DbState>,
    query: Option<String>,
    limit: Option<u32>,
) -> Result<Vec<MinecraftItemRecord>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let lim = limit.unwrap_or(50) as i64;
    let q = query.unwrap_or_default().trim().to_lowercase();

    let map_row = |row: &rusqlite::Row| -> rusqlite::Result<MinecraftItemRecord> {
        Ok(MinecraftItemRecord {
            id: row.get(0)?,
            registry_id: row.get(1)?,
            display_name: row.get(2)?,
            max_stack_size: row.get(3)?,
        })
    };

    if q.is_empty() {
        let mut stmt = conn
            .prepare(
                "SELECT id, registry_id, display_name, max_stack_size
                 FROM minecraft_items ORDER BY id ASC LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt.query_map(params![lim], map_row).map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    } else {
        let pattern = format!("%{q}%");
        let mut stmt = conn
            .prepare(
                "SELECT id, registry_id, display_name, max_stack_size
                 FROM minecraft_items
                 WHERE lower(registry_id) LIKE ?1 OR lower(display_name) LIKE ?1
                 ORDER BY id ASC LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![pattern, lim], map_row)
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<Vec<_>, _>>().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn db_count_minecraft_items(db: tauri::State<'_, DbState>) -> Result<i64, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.query_row("SELECT COUNT(*) FROM minecraft_items", [], |r| r.get(0))
        .map_err(|e| e.to_string())
}
