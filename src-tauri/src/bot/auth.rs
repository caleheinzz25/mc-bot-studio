use std::collections::HashMap;
use std::path::PathBuf;

use azalea::account::microsoft::MicrosoftAccountOpts;
use azalea::auth;
use azalea::prelude::*;
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MsAuthCodeEvent {
    pub account: String,
    pub user_code: String,
    pub verification_uri: String,
}

fn auth_cache_path(app: &AppHandle) -> PathBuf {
    let base_dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."));
    let _ = std::fs::create_dir_all(&base_dir);
    base_dir.join("azalea-auth.json")
}

pub async fn authenticate_microsoft(app: &AppHandle, cache_key: &str) -> Result<Account, String> {
    let cache_file = auth_cache_path(app);
    let opts = MicrosoftAccountOpts {
        check_ownership: false,
        cache_file: Some(cache_file.clone()),
        client_id: None,
        scope: None,
    };

    let cached = auth::cache::get_account_in_cache(&cache_file, cache_key).await;
    if let Some(acc) = &cached
        && !acc.mca.is_expired()
    {
        return Account::microsoft_with_opts(cache_key, opts)
            .await
            .map_err(|e| format!("Microsoft auth failed: {e}"));
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());
    let mut msa = if let Some(acc) = cached {
        if acc.msa.is_expired() {
            match auth::refresh_ms_auth_token(&client, &acc.msa.data.refresh_token, None, None).await
            {
                Ok(refreshed) => Some(refreshed),
                Err(_) => None,
            }
        } else {
            Some(acc.msa)
        }
    } else {
        None
    };

    if msa.is_none() {
        let link = auth::get_ms_link_code(&client, None, None)
            .await
            .map_err(|e| format!("Failed to get Microsoft login code: {e}"))?;

        let _ = app.emit(
            "ms-auth-code",
            MsAuthCodeEvent {
                account: cache_key.to_string(),
                user_code: link.user_code.clone(),
                verification_uri: link.verification_uri.clone(),
            },
        );

        let token = auth::get_ms_auth_token(&client, link, None)
            .await
            .map_err(|e| {
                let _ = app.emit("ms-auth-done", ());
                format!("Microsoft login failed or timed out: {e}")
            })?;

        msa = Some(token);
    }

    let msa = msa.expect("msa token is present");
    let mc_res = auth::get_minecraft_token(&client, &msa.data.access_token)
        .await
        .map_err(|e| {
            let _ = app.emit("ms-auth-done", ());
            format!("Failed to get Minecraft token: {e}")
        })?;

    let profile = auth::get_profile(&client, &mc_res.minecraft_access_token)
        .await
        .map_err(|e| {
            let _ = app.emit("ms-auth-done", ());
            format!("Failed to fetch Minecraft profile: {e}")
        })?;

    let _ = auth::cache::set_account_in_cache(
        &cache_file,
        cache_key,
        auth::cache::CachedAccount {
            cache_key: cache_key.to_string(),
            mca: mc_res.mca,
            msa,
            xbl: mc_res.xbl,
            profile,
        },
    )
    .await;

    let _ = app.emit("ms-auth-done", ());

    Account::microsoft_with_opts(cache_key, opts)
        .await
        .map_err(|e| format!("Microsoft auth failed: {e}"))
}

#[tauri::command]
pub async fn microsoft_login(app: AppHandle, cache_key: String) -> Result<String, String> {
    let acc = authenticate_microsoft(&app, cache_key.trim()).await?;
    Ok(acc.username().to_string())
}

#[tauri::command]
pub async fn get_microsoft_auth_status(
    app: AppHandle,
    cache_keys: Vec<String>,
) -> Result<HashMap<String, String>, String> {
    let cache_file = auth_cache_path(&app);
    let mut result = HashMap::new();

    for key in cache_keys {
        if let Some(acc) = auth::cache::get_account_in_cache(&cache_file, &key).await {
            if !acc.mca.is_expired() || !acc.msa.is_expired() {
                result.insert(key, acc.profile.name);
            }
        }
    }

    Ok(result)
}
