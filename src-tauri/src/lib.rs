mod bot;
mod db;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let db_state = db::init_db(app.handle())?;
            app.manage(db_state);

            let app_handle = app.handle().clone();
            std::thread::spawn(move || {
                loop {
                    std::thread::sleep(std::time::Duration::from_secs(6 * 3600));
                    if let Ok(conn) = app_handle.state::<db::DbState>().0.lock() {
                        let _ = db::logs::purge_old_logs(&conn);
                    }
                }
            });

            Ok(())
        })
        .manage(bot::BotManager::default())
        .invoke_handler(tauri::generate_handler![
            bot::lifecycle::get_bot_status,
            bot::lifecycle::get_all_bot_statuses,
            bot::lifecycle::set_nearby_player_monitor,
            bot::lifecycle::connect_bot,
            bot::lifecycle::disconnect_bot,
            bot::commands::send_chat,
            bot::commands::get_bot_inventory,
            bot::commands::get_bot_inventory_grid,
            bot::commands::move_bot_inventory_slot,
            bot::commands::get_bot_vitals,
            bot::auth::microsoft_login,
            bot::auth::get_microsoft_auth_status,
            db::settings::db_get_settings,
            db::settings::db_save_settings,
            db::automation::db_get_sequence_steps,
            db::automation::db_replace_sequence_steps,
            db::automation::db_get_triggers,
            db::automation::db_replace_triggers,
            db::automation::db_get_manual_macros,
            db::automation::db_replace_manual_macros,
            db::automation::db_list_saved_configs,
            db::automation::db_save_config,
            db::automation::db_delete_config,
            db::automation::db_list_session_presets,
            db::automation::db_save_session_preset,
            db::automation::db_delete_session_preset,
            db::logs::db_append_log,
            db::logs::db_append_logs_batch,
            db::logs::db_get_logs,
            db::logs::db_clear_logs,
            db::items::db_search_minecraft_items,
            db::items::db_count_minecraft_items,
            db::villager_trades::db_get_villager_trades,
            db::villager_trades::db_add_villager_trade,
            db::villager_trades::db_delete_villager_trade,
            db::accounts::db_list_accounts,
            db::accounts::db_add_account,
            db::accounts::db_set_active_account,
            db::accounts::db_update_account_server,
            db::accounts::db_delete_account,
            db::servers::db_list_servers,
            db::servers::db_add_server,
            db::servers::db_delete_server,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
