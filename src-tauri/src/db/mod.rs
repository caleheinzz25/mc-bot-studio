pub mod accounts;
pub mod automation;
pub mod catalog;
pub mod items;
pub mod logs;
pub mod servers;
pub mod settings;
pub mod villager_trades;

use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::Connection;
use tauri::{AppHandle, Manager};

pub struct DbState(pub Mutex<Connection>);

fn resolve_db_path(app: &AppHandle) -> PathBuf {
    let base_dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."));
    let _ = std::fs::create_dir_all(&base_dir);
    base_dir.join("bot.db")
}

pub fn init_db(app: &AppHandle) -> Result<DbState, String> {
    let db_path = resolve_db_path(app);
    let mut conn =
        Connection::open(&db_path).map_err(|e| format!("failed to open sqlite: {e}"))?;

    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS sequence_steps (
            id TEXT PRIMARY KEY,
            position INTEGER NOT NULL,
            command TEXT NOT NULL,
            delay_ms INTEGER NOT NULL DEFAULT 1000,
            enabled INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS trigger_rules (
            id TEXT PRIMARY KEY,
            position INTEGER NOT NULL,
            name TEXT NOT NULL,
            condition_type TEXT NOT NULL,
            condition_value TEXT NOT NULL DEFAULT '',
            action_command TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS manual_macros (
            command TEXT PRIMARY KEY,
            position INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS saved_configs (
            id TEXT PRIMARY KEY,
            category TEXT NOT NULL CHECK (category IN ('sequence', 'triggers', 'manual')),
            name TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(category, name)
        );

        CREATE TABLE IF NOT EXISTS saved_session_presets (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            payload_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS bot_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            account_id TEXT NOT NULL DEFAULT 'default',
            kind TEXT NOT NULL,
            message TEXT NOT NULL,
            timestamp TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS minecraft_items (
            id INTEGER PRIMARY KEY,
            registry_id TEXT NOT NULL UNIQUE,
            display_name TEXT NOT NULL,
            max_stack_size INTEGER NOT NULL DEFAULT 64
        );

        CREATE INDEX IF NOT EXISTS idx_minecraft_items_registry_id ON minecraft_items(registry_id);
        CREATE INDEX IF NOT EXISTS idx_minecraft_items_display_name ON minecraft_items(display_name);

        CREATE TABLE IF NOT EXISTS villager_trades (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            profession TEXT NOT NULL,
            level INTEGER NOT NULL DEFAULT 1,
            slot INTEGER NOT NULL DEFAULT 0,
            input_item TEXT NOT NULL,
            input_count INTEGER NOT NULL DEFAULT 1,
            output_item TEXT NOT NULL,
            output_count INTEGER NOT NULL DEFAULT 1,
            label TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_villager_trades_profession ON villager_trades(profession);

        CREATE TABLE IF NOT EXISTS bot_accounts (
            id TEXT PRIMARY KEY,
            username TEXT NOT NULL,
            auth_type TEXT NOT NULL CHECK (auth_type IN ('offline', 'microsoft')),
            label TEXT NOT NULL DEFAULT '',
            server_address TEXT NOT NULL DEFAULT '',
            is_active INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS saved_servers (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            address TEXT NOT NULL UNIQUE,
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        ",
    )
    .map_err(|e| format!("failed to initialize sqlite schema: {e}"))?;

    // Migrate existing bot_logs table if account_id column does not exist yet.
    let has_account_col: bool = conn
        .prepare("PRAGMA table_info(bot_logs)")
        .and_then(|mut s| {
            let names: Vec<String> = s
                .query_map([], |r| r.get::<_, String>(1))?
                .filter_map(Result::ok)
                .collect();
            Ok(names.iter().any(|n| n == "account_id"))
        })
        .unwrap_or(false);
    if !has_account_col {
        let _ = conn.execute(
            "ALTER TABLE bot_logs ADD COLUMN account_id TEXT NOT NULL DEFAULT 'default'",
            [],
        );
    }

    let has_log_created_at_col: bool = conn
        .prepare("PRAGMA table_info(bot_logs)")
        .and_then(|mut s| {
            let names: Vec<String> = s
                .query_map([], |r| r.get::<_, String>(1))?
                .filter_map(Result::ok)
                .collect();
            Ok(names.iter().any(|n| n == "created_at"))
        })
        .unwrap_or(false);
    if !has_log_created_at_col {
        let _ = conn.execute(
            "ALTER TABLE bot_logs ADD COLUMN created_at TEXT NOT NULL DEFAULT ''",
            [],
        );
        let _ = conn.execute(
            "UPDATE bot_logs SET created_at = datetime('now') WHERE created_at = ''",
            [],
        );
    }

    let has_server_col: bool = conn
        .prepare("PRAGMA table_info(bot_accounts)")
        .and_then(|mut s| {
            let names: Vec<String> = s
                .query_map([], |r| r.get::<_, String>(1))?
                .filter_map(Result::ok)
                .collect();
            Ok(names.iter().any(|n| n == "server_address"))
        })
        .unwrap_or(false);
    if !has_server_col {
        let _ = conn.execute(
            "ALTER TABLE bot_accounts ADD COLUMN server_address TEXT NOT NULL DEFAULT ''",
            [],
        );
    }

    settings::seed_defaults(&conn)?;
    catalog::sync_minecraft_items(&mut conn)?;
    catalog::seed_villager_trades(&mut conn)?;
    let _ = logs::purge_old_logs(&conn);

    Ok(DbState(Mutex::new(conn)))
}
