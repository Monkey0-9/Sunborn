//! Handlers grouped by domain; see `super` for shared imports.

use super::*;
use std::path::PathBuf;
use std::sync::atomic::Ordering;

#[derive(Deserialize)]
pub struct SaveLocalProviderPayload {
    pub provider: String,
    pub api_key: String,
    pub base_url: Option<String>,
    pub default_model: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalSettings {
    pub default_spend_ceiling_usd: f64,
    pub exact_cache_enabled: bool,
    pub semantic_cache_enabled: bool,
}

/// Resolves the path where local desktop settings are persisted.
/// Honors `SUNBORN_LOCAL_SETTINGS_PATH` when set (used by isolated tests and custom setups).
pub fn local_settings_path() -> PathBuf {
    if let Ok(explicit) = std::env::var("SUNBORN_LOCAL_SETTINGS_PATH") {
        let trimmed = explicit.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    let vault_path = sunborn_identity::LocalCredentialVault::default_vault_path();
    vault_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."))
        .join("local_settings.json")
}

/// Resolves the directory where local cache & vector snapshots are persisted.
pub fn local_cache_dir() -> PathBuf {
    if let Ok(explicit) = std::env::var("SUNBORN_LOCAL_CACHE_DIR") {
        let trimmed = explicit.trim();
        if !trimmed.is_empty() {
            return PathBuf::from(trimmed);
        }
    }
    let vault_path = sunborn_identity::LocalCredentialVault::default_vault_path();
    vault_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."))
        .join("cache")
}

/// Loads persisted local settings from disk if present and valid.
pub fn load_local_settings() -> Option<LocalSettings> {
    let path = local_settings_path();
    let bytes = std::fs::read(&path).ok()?;
    serde_json::from_slice::<LocalSettings>(&bytes).ok()
}

/// Atomically persists local settings to disk (temp file + rename).
pub fn save_local_settings(settings: &LocalSettings) -> std::io::Result<()> {
    let path = local_settings_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp_path = path.with_extension("json.tmp");
    let json_bytes = serde_json::to_vec_pretty(settings)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))?;
    std::fs::write(&tmp_path, json_bytes)?;
    std::fs::rename(&tmp_path, &path)?;
    Ok(())
}

/// Applies persisted local settings to `AppState` on local startup.
pub fn apply_local_settings_from_disk(state: &AppState) {
    if sunborn_core::is_production_mode() {
        return;
    }
    if let Some(settings) = load_local_settings() {
        if settings.default_spend_ceiling_usd >= 0.0
            && settings.default_spend_ceiling_usd.is_finite()
        {
            state
                .spend_velocity_controller
                .set_tenant_ceiling("local-user", settings.default_spend_ceiling_usd);
        }
        // Explicit deployment settings take precedence over desktop preferences.
        if std::env::var_os("SUNBORN_DISABLE_EXACT_CACHE").is_none() {
            state
                .exact_cache_enabled
                .store(settings.exact_cache_enabled, Ordering::SeqCst);
        }
        if std::env::var_os("SUNBORN_DISABLE_SEMANTIC_CACHE").is_none() {
            state
                .semantic_cache_enabled
                .store(settings.semantic_cache_enabled, Ordering::SeqCst);
        }
        tracing::info!(
            path = %local_settings_path().display(),
            exact_cache = state.is_exact_cache_enabled(),
            semantic_cache = state.is_semantic_cache_enabled(),
            spend_ceiling_usd = settings.default_spend_ceiling_usd,
            "Loaded persisted local desktop settings"
        );
    }
}

pub async fn get_local_cockpit_html() -> axum::response::Html<&'static str> {
    axum::response::Html(include_str!("../templates/local_cockpit.html"))
}

pub async fn get_local_status(
    State(state): State<AppState>,
) -> Result<Json<serde_json::Value>, AppError> {
    let vault = sunborn_identity::LocalCredentialVault::new_default();
    let providers = vault.list_providers();
    let is_prod = sunborn_core::is_production_mode();
    let vault_path = sunborn_identity::LocalCredentialVault::default_vault_path();
    let settings = LocalSettings {
        default_spend_ceiling_usd: state
            .spend_velocity_controller
            .ceiling_for_tenant("local-user"),
        exact_cache_enabled: state.is_exact_cache_enabled(),
        semantic_cache_enabled: state.is_semantic_cache_enabled(),
    };

    let diagnostics = state.local_diagnostics_snapshot().await;

    Ok(Json(json!({
        "status": "ready",
        "version": env!("CARGO_PKG_VERSION"),
        "mode": if is_prod { "production_cluster" } else { "local_byok" },
        "vault_path": vault_path.display().to_string(),
        "settings": settings,
        "diagnostics": diagnostics,
        "storage_tier": {
            "execution": state.execution_store.storage_tier(),
            "learning": state.learning_store.storage_tier(),
            "exact_cache": if state.is_dragonfly_cache_active() { "dragonfly_l2" } else { "memory_l1" },
            "vector_store": if state.is_qdrant_vector_active() { "qdrant_dense" } else { "memory_l1" },
        },
        "configured_providers": providers,
        "origin_active": !state.origin_provider.is_mock(),
        "localhost_only": !is_prod,
    })))
}

pub async fn save_local_provider(
    State(state): State<AppState>,
    Json(payload): Json<SaveLocalProviderPayload>,
) -> Result<Json<serde_json::Value>, AppError> {
    if payload.provider.trim().is_empty() {
        return Err(AppError::from(
            sunborn_core::SunbornError::validation_error("Provider name must not be empty"),
        ));
    }
    if payload.api_key.trim().is_empty() {
        return Err(AppError::from(
            sunborn_core::SunbornError::validation_error("API key must not be empty"),
        ));
    }

    let vault = sunborn_identity::LocalCredentialVault::new_default();
    vault
        .store_provider(
            &payload.provider,
            &payload.api_key,
            payload.base_url.clone(),
            payload.default_model.clone(),
        )
        .map_err(AppError::from)?;
    state.reload_local_vault_providers(&vault);

    let preview = sunborn_identity::LocalCredentialVault::mask_key(&payload.api_key);

    Ok(Json(json!({
        "status": "saved",
        "provider": payload.provider.to_lowercase(),
        "key_preview": preview,
        "base_url": payload.base_url,
        "default_model": payload.default_model,
        "origin_active": !state.origin_provider.is_mock(),
    })))
}

pub async fn delete_local_provider(
    State(state): State<AppState>,
    Path(provider_name): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let vault = sunborn_identity::LocalCredentialVault::new_default();
    let removed = vault
        .remove_provider(&provider_name)
        .map_err(AppError::from)?;
    if removed {
        state.reload_local_vault_providers(&vault);
    }

    Ok(Json(json!({
        "status": if removed { "removed" } else { "not_found" },
        "provider": provider_name,
        "origin_active": !state.origin_provider.is_mock(),
    })))
}

#[derive(Deserialize)]
pub struct ConfigureLocalSettingsPayload {
    pub default_spend_ceiling_usd: Option<f64>,
    pub exact_cache_enabled: Option<bool>,
    pub semantic_cache_enabled: Option<bool>,
}

pub async fn configure_local_settings(
    State(state): State<AppState>,
    Json(payload): Json<ConfigureLocalSettingsPayload>,
) -> Result<Json<serde_json::Value>, AppError> {
    if let Some(ceiling) = payload.default_spend_ceiling_usd {
        if !ceiling.is_finite() || ceiling < 0.0 {
            return Err(AppError::from(
                sunborn_core::SunbornError::validation_error(
                    "default_spend_ceiling_usd must be a finite non-negative number",
                ),
            ));
        }
        state
            .spend_velocity_controller
            .set_tenant_ceiling("local-user", ceiling);
    }

    if let Some(exact) = payload.exact_cache_enabled {
        state.set_exact_cache_enabled(exact);
    }
    if let Some(semantic) = payload.semantic_cache_enabled {
        state.set_semantic_cache_enabled(semantic);
    }

    let effective = LocalSettings {
        default_spend_ceiling_usd: state
            .spend_velocity_controller
            .ceiling_for_tenant("local-user"),
        exact_cache_enabled: state.is_exact_cache_enabled(),
        semantic_cache_enabled: state.is_semantic_cache_enabled(),
    };

    if let Err(err) = save_local_settings(&effective) {
        tracing::warn!(error = %err, "Failed to persist local settings to disk");
    }

    Ok(Json(json!({
        "status": "updated",
        "settings": effective
    })))
}
