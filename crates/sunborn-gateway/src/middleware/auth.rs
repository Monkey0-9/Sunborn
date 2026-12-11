use axum::{
    extract::Request,
    http::{HeaderMap, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::sync::{Arc, RwLock};
use sunborn_core::sync::{read_lock, write_lock};
use sunborn_core::{ApplicationId, TenantId};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ApiCredential {
    pub tenant_id: TenantId,
    pub application_id: ApplicationId,
    pub key_hash: String,
    pub rate_limit_rps: u32,
    pub allowed_models: Vec<String>,
    pub is_admin: bool,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Clone, Debug)]
pub struct SecurityContext {
    pub tenant_id: TenantId,
    pub application_id: ApplicationId,
    pub api_key_hash: String,
    pub allowed_models: Vec<String>,
    pub is_authenticated: bool,
    pub is_admin: bool,
}

impl SecurityContext {
    pub fn allows_model(&self, model: &str) -> bool {
        self.allowed_models.iter().any(|allowed| {
            allowed == "*"
                || allowed == model
                || allowed
                    .strip_suffix('*')
                    .map(|prefix| model.starts_with(prefix))
                    .unwrap_or(false)
        })
    }

    pub fn require_admin(&self) -> Result<(), &'static str> {
        if !self.is_authenticated || !self.is_admin {
            return Err("Administrative privileges required for this operation");
        }
        Ok(())
    }

    /// Enforces m-of-n administrative quorum for high-consequence operations
    /// (e.g., cryptographic shredding, tenant deletion, chaos fault injection).
    /// When `SUNBORN_ADMIN_QUORUM_REQUIRED=true`, a distinct secondary administrator key
    /// must be supplied via the `x-quorum-admin-key` header.
    pub fn require_admin_quorum(
        &self,
        quorum_key: Option<&str>,
        registry: &ApiKeyRegistry,
    ) -> Result<(), &'static str> {
        self.require_admin()?;
        // Fail-closed administrative quorum enforcement across all deployed environments (production, staging, preview).
        // Bypassing quorum requires the explicit unsafe flag SUNBORN_DISABLE_ADMIN_QUORUM_UNSAFE=true
        let explicitly_disabled = std::env::var("SUNBORN_DISABLE_ADMIN_QUORUM_UNSAFE")
            .map(|v| v.to_lowercase() == "true" || v == "1")
            .unwrap_or(false);

        if explicitly_disabled {
            tracing::warn!(
                tenant_id = %self.tenant_id.0,
                caller_key_prefix = &self.api_key_hash[..8.min(self.api_key_hash.len())],
                "SECURITY WARNING: Administrative quorum enforcement is explicitly disabled via SUNBORN_DISABLE_ADMIN_QUORUM_UNSAFE=true"
            );
            return Ok(());
        }

        let is_prod = sunborn_core::is_production_mode();
        let is_deployed = std::env::var("SUNBORN_ENV")
            .map(|e| {
                let e = e.to_lowercase();
                e == "staging" || e == "pre-prod" || e == "preproduction" || e == "preview"
            })
            .unwrap_or(false);

        let quorum_enforced = std::env::var("SUNBORN_ADMIN_QUORUM_REQUIRED")
            .map(|v| v.to_lowercase() == "true" || v == "1")
            .unwrap_or(is_prod || is_deployed);

        if !quorum_enforced {
            return Ok(());
        }

        match quorum_key {
            Some(raw_key) => {
                let quorum_hash = ApiKeyRegistry::hash_key(raw_key);
                if quorum_hash == self.api_key_hash {
                    return Err("Quorum authorization violation: Second administrator key must be distinct from the primary caller");
                }
                match registry.validate_key(raw_key) {
                    Some(cred) if cred.is_admin => Ok(()),
                    _ => Err("Quorum authorization failed: Invalid or unauthorized secondary administrator credentials"),
                }
            }
            None => Err("Quorum authorization required: High-consequence operation requires 'x-quorum-admin-key' header from secondary administrator"),
        }
    }
}

#[derive(Clone)]
pub struct ApiKeyRegistry {
    credentials: Arc<RwLock<HashMap<String, ApiCredential>>>,
}

fn env_allowed_models(models: Option<Vec<String>>) -> Vec<String> {
    models.unwrap_or_else(|| vec!["*".to_string()])
}

impl Default for ApiKeyRegistry {
    fn default() -> Self {
        Self::new()
    }
}

impl ApiKeyRegistry {
    pub fn new() -> Self {
        let registry = Self {
            credentials: Arc::new(RwLock::new(HashMap::new())),
        };
        registry.load_from_env();
        registry
    }

    pub fn hash_key(raw_key: &str) -> String {
        let mut hasher = Sha256::new();
        hasher.update(raw_key.trim().as_bytes());
        hex::encode(hasher.finalize())
    }

    pub fn register_key(
        &self,
        raw_key: &str,
        tenant_id: TenantId,
        application_id: ApplicationId,
        allowed_models: Vec<String>,
        is_admin: bool,
    ) {
        self.register_key_with_expiration(
            raw_key,
            tenant_id,
            application_id,
            allowed_models,
            is_admin,
            None,
        );
    }

    fn register_key_with_expiration(
        &self,
        raw_key: &str,
        tenant_id: TenantId,
        application_id: ApplicationId,
        allowed_models: Vec<String>,
        is_admin: bool,
        expires_at: Option<DateTime<Utc>>,
    ) {
        let hash = Self::hash_key(raw_key);
        let cred = ApiCredential {
            tenant_id,
            application_id,
            key_hash: hash.clone(),
            rate_limit_rps: 100,
            allowed_models,
            is_admin,
            expires_at,
        };
        write_lock(&self.credentials).insert(hash, cred);
    }

    /// Registers a pre-constructed ApiCredential directly into memory.
    pub fn register_credential(&self, cred: ApiCredential) {
        write_lock(&self.credentials).insert(cred.key_hash.clone(), cred);
    }

    /// Revokes an API credential by its raw key string.
    pub fn revoke_key(&self, raw_key: &str) -> bool {
        let hash = Self::hash_key(raw_key);
        self.revoke_key_hash(&hash)
    }

    /// Revokes an API credential by its SHA256 key hash.
    pub fn revoke_key_hash(&self, key_hash: &str) -> bool {
        let mut guard = write_lock(&self.credentials);
        guard.remove(key_hash).is_some()
    }

    /// Revokes all API credentials belonging to a specified tenant.
    pub fn revoke_tenant_keys(&self, tenant_id: &TenantId) -> usize {
        let mut guard = write_lock(&self.credentials);
        let before = guard.len();
        guard.retain(|_, cred| cred.tenant_id != *tenant_id);
        before - guard.len()
    }

    /// Returns true if the registry contains an active credential with the given hash.
    pub fn contains_key_hash(&self, key_hash: &str) -> bool {
        let guard = read_lock(&self.credentials);
        guard.contains_key(key_hash)
    }

    /// Returns the total number of registered credentials currently in memory.
    pub fn key_count(&self) -> usize {
        let guard = read_lock(&self.credentials);
        guard.len()
    }

    pub fn validate_key(&self, raw_key: &str) -> Option<ApiCredential> {
        let hash = Self::hash_key(raw_key);
        let credential = read_lock(&self.credentials).get(&hash).cloned()?;
        if credential
            .expires_at
            .as_ref()
            .is_some_and(|expires_at| expires_at <= &Utc::now())
        {
            return None;
        }
        Some(credential)
    }

    /// Hydrates durable API credentials from PostgreSQL into the in-memory lookup cache.
    pub async fn hydrate_from_db(
        &self,
        db: &sunborn_db::PostgresDatabaseStore,
    ) -> Result<usize, sunborn_core::SunbornError> {
        let records = db.fetch_all_api_credentials().await?;
        let count = records.len();
        let mut guard = write_lock(&self.credentials);
        for r in records {
            guard.insert(
                r.key_hash.clone(),
                ApiCredential {
                    tenant_id: TenantId::new(r.tenant_id),
                    application_id: ApplicationId::new(r.application_id),
                    key_hash: r.key_hash,
                    rate_limit_rps: r.rate_limit_rps,
                    allowed_models: r.allowed_models,
                    is_admin: r.is_admin,
                    expires_at: r.expires_at,
                },
            );
        }
        tracing::info!(
            hydrated_credentials = count,
            "Hydrated durable API credentials from PostgreSQL"
        );
        Ok(count)
    }

    pub fn load_from_env(&self) {
        if let Ok(admin_key) = std::env::var("SUNBORN_ADMIN_KEY") {
            let trimmed = admin_key.trim();
            if !trimmed.is_empty() {
                self.register_key(
                    trimmed,
                    TenantId::new("system-admin"),
                    ApplicationId::new("admin-ops"),
                    vec!["*".to_string()],
                    true,
                );
            }
        }

        if let Ok(keys_str) = std::env::var("SUNBORN_API_KEYS") {
            let trimmed = keys_str.trim();
            if trimmed.starts_with('[') {
                #[derive(Deserialize)]
                struct KeyEntry {
                    key: String,
                    tenant: String,
                    app: String,
                    #[serde(default)]
                    is_admin: bool,
                    allowed_models: Option<Vec<String>>,
                }
                if let Ok(entries) = serde_json::from_str::<Vec<KeyEntry>>(trimmed) {
                    for entry in entries {
                        let models = env_allowed_models(entry.allowed_models);
                        self.register_key(
                            &entry.key,
                            TenantId::new(entry.tenant),
                            ApplicationId::new(entry.app),
                            models,
                            entry.is_admin,
                        );
                    }
                }
            } else {
                for item in trimmed.split(',') {
                    let parts: Vec<&str> = item.split(':').map(|s| s.trim()).collect();
                    if parts.len() >= 3 {
                        let is_admin = parts
                            .get(3)
                            .map(|v| *v == "true" || *v == "1")
                            .unwrap_or(false);
                        self.register_key(
                            parts[0],
                            TenantId::new(parts[1]),
                            ApplicationId::new(parts[2]),
                            vec!["*".to_string()],
                            is_admin,
                        );
                    }
                }
            }
        }
    }

    pub fn seed_test_fixtures(&self) {
        self.register_key(
            "sunborn-admin-key",
            TenantId::new("system-admin"),
            ApplicationId::new("admin-ops"),
            vec!["*".to_string()],
            true,
        );
        self.register_key(
            "key-enterprise-fintech",
            TenantId::new("enterprise-fintech"),
            ApplicationId::new("app-fintech"),
            vec!["*".to_string()],
            true,
        );
        self.register_key(
            "sunborn-dev-key",
            TenantId::new("default-tenant"),
            ApplicationId::new("default-app"),
            vec!["*".to_string()],
            true,
        );
        self.register_key(
            "test-key-tenant-corp-1",
            TenantId::new("tenant-corp-1"),
            ApplicationId::new("app-rag"),
            vec!["*".to_string()],
            false,
        );
        self.register_key(
            "test-key-tenant-a",
            TenantId::new("tenant-a"),
            ApplicationId::new("app-1"),
            vec!["*".to_string()],
            false,
        );
        self.register_key(
            "test-key-tenant-b",
            TenantId::new("tenant-b"),
            ApplicationId::new("app-1"),
            vec!["*".to_string()],
            false,
        );
        self.register_key(
            "test-key-alpha",
            TenantId::new("tenant-alpha"),
            ApplicationId::new("app-default"),
            vec!["*".to_string()],
            false,
        );
        self.register_key(
            "test-key-beta",
            TenantId::new("tenant-beta"),
            ApplicationId::new("app-default"),
            vec!["*".to_string()],
            false,
        );
        self.register_key(
            "key-acme-corp",
            TenantId::new("acme-corp"),
            ApplicationId::new("app-crm"),
            vec!["*".to_string()],
            false,
        );
        self.register_key(
            "key-healthcare-systems",
            TenantId::new("healthcare-systems"),
            ApplicationId::new("app-ehr"),
            vec!["*".to_string()],
            false,
        );
    }
}

static GLOBAL_REGISTRY: std::sync::OnceLock<ApiKeyRegistry> = std::sync::OnceLock::new();

pub fn get_global_registry() -> &'static ApiKeyRegistry {
    GLOBAL_REGISTRY.get_or_init(|| {
        let registry = ApiKeyRegistry::new();
        let is_prod = sunborn_core::is_production_mode();
        let allow_fixtures = sunborn_core::allow_test_fixtures();

        // Fail-closed security rule: Never seed test credentials in production.
        // In release builds, require explicit SUNBORN_ALLOW_TEST_FIXTURES=true.
        if !is_prod && (allow_fixtures || cfg!(test) || cfg!(debug_assertions)) {
            registry.seed_test_fixtures();
        }
        registry
    })
}

pub async fn auth_middleware(headers: HeaderMap, req: Request, next: Next) -> Response {
    auth_inner(None, headers, req, next).await
}

pub async fn auth_middleware_with_state(
    axum::extract::State(state): axum::extract::State<crate::state::AppState>,
    headers: HeaderMap,
    req: Request,
    next: Next,
) -> Response {
    auth_inner(Some(&state), headers, req, next).await
}

async fn auth_inner(
    state: Option<&crate::state::AppState>,
    headers: HeaderMap,
    mut req: Request,
    next: Next,
) -> Response {
    let path = req.uri().path();
    let is_prod = sunborn_core::is_production_mode();

    // Allow public monitoring/probes, login ceremony, and non-prod local management endpoints without credentials
    if path == "/health"
        || path == "/ready"
        || path == "/metrics"
        || path == "/version"
        || path == "/v1/auth/login"
        || path == "/v1/ceremony/public-keys"
        || path == "/.well-known/agent.json"
    {
        return next.run(req).await;
    }

    if !is_prod && (path == "/" || path == "/cockpit" || path.starts_with("/v1/local/")) {
        if let Err(err_msg) = validate_local_loopback_request(&headers, req.method()) {
            return (
                StatusCode::FORBIDDEN,
                Json(json!({
                    "error": {
                        "code": "LOCAL_ORIGIN_FORBIDDEN",
                        "message": err_msg
                    }
                })),
            )
                .into_response();
        }
        return next.run(req).await;
    }

    let api_key = headers
        .get("x-api-key")
        .and_then(|v| v.to_str().ok())
        .or_else(|| {
            headers
                .get("authorization")
                .and_then(|v| v.to_str().ok())
                .and_then(|h| h.strip_prefix("Bearer "))
        });

    let registry = state
        .map(|s| s.api_key_registry.as_ref())
        .unwrap_or_else(|| get_global_registry());

    match api_key {
        Some(key) => {
            if let Some(cred) = registry.validate_key(key) {
                req.extensions_mut().insert(SecurityContext {
                    tenant_id: cred.tenant_id,
                    application_id: cred.application_id,
                    api_key_hash: cred.key_hash,
                    allowed_models: cred.allowed_models,
                    is_authenticated: true,
                    is_admin: cred.is_admin,
                });
                return next.run(req).await;
            }
            if key.starts_with("sb-vk-") {
                if let Some(st) = state {
                    if let Ok(vk) = st.virtual_keys.validate_credential(key) {
                        req.extensions_mut().insert(SecurityContext {
                            tenant_id: TenantId::new(vk.tenant_id),
                            application_id: ApplicationId::new(vk.application_id),
                            api_key_hash: vk.key_hash,
                            allowed_models: vk.allowed_models,
                            is_authenticated: true,
                            is_admin: false,
                        });
                        return next.run(req).await;
                    }
                }
            }
            (
                StatusCode::UNAUTHORIZED,
                Json(json!({
                    "type": "https://sunborn.ai/errors/unauthorized",
                    "title": "Unauthorized",
                    "status": 401,
                    "detail": "Invalid or unregistered API key"
                })),
            )
                .into_response()
        }
        None => (
            StatusCode::UNAUTHORIZED,
            Json(json!({
                "type": "https://sunborn.ai/errors/unauthorized",
                "title": "Unauthorized",
                "status": 401,
                "detail": "Missing x-api-key or Authorization Bearer header"
            })),
        )
            .into_response(),
    }
}

/// Extracts the hostname from an authority (`host` or `host:port`, including IPv6 `[::1]:8080`)
/// and returns true only for strict loopback authorities.
fn is_loopback_authority(authority: &str) -> bool {
    let trimmed = authority.trim();
    if trimmed.is_empty() {
        return false;
    }
    let host = if trimmed.starts_with('[') {
        match trimmed.find(']') {
            Some(end) => &trimmed[..=end],
            None => return false,
        }
    } else if let Some((h, _port)) = trimmed.rsplit_once(':') {
        h
    } else {
        trimmed
    };
    host.eq_ignore_ascii_case("127.0.0.1")
        || host.eq_ignore_ascii_case("localhost")
        || host.eq_ignore_ascii_case("[::1]")
}

/// Defends `/cockpit` and `/v1/local/*` against DNS rebinding (`Host`) and
/// cross-site browser mutations (`Origin` / `Sec-Fetch-Site`).
fn validate_local_loopback_request(
    headers: &HeaderMap,
    method: &axum::http::Method,
) -> Result<(), &'static str> {
    if let Some(host_val) = headers.get(axum::http::header::HOST) {
        let host_str = host_val
            .to_str()
            .map_err(|_| "Invalid Host header on local endpoint")?;
        if !is_loopback_authority(host_str) {
            return Err("Non-loopback Host header rejected on local endpoint");
        }
    }
    if let Some(fwd_host) = headers.get("x-forwarded-host") {
        let fwd_str = fwd_host
            .to_str()
            .map_err(|_| "Invalid X-Forwarded-Host header on local endpoint")?;
        if !is_loopback_authority(fwd_str) {
            return Err("Non-loopback X-Forwarded-Host header rejected on local endpoint");
        }
    }

    let is_mutation = !matches!(
        *method,
        axum::http::Method::GET | axum::http::Method::HEAD | axum::http::Method::OPTIONS
    );
    if is_mutation {
        if let Some(fetch_site) = headers.get("sec-fetch-site") {
            let site = fetch_site
                .to_str()
                .map_err(|_| "Invalid Sec-Fetch-Site header")?
                .trim();
            if site.eq_ignore_ascii_case("cross-site") {
                return Err("Cross-site mutation to local endpoint is forbidden");
            }
        }
        if let Some(origin_val) = headers.get(axum::http::header::ORIGIN) {
            let origin = origin_val
                .to_str()
                .map_err(|_| "Invalid Origin header on local endpoint")?
                .trim();
            let authority = origin
                .strip_prefix("http://")
                .or_else(|| origin.strip_prefix("https://"))
                .and_then(|rest| rest.split('/').next())
                .unwrap_or("");
            if !is_loopback_authority(authority) {
                return Err("Non-loopback Origin header rejected on local mutation");
            }
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Duration;

    fn security_context(allowed_models: Vec<&str>) -> SecurityContext {
        SecurityContext {
            tenant_id: TenantId::new("tenant-test"),
            application_id: ApplicationId::new("app-test"),
            api_key_hash: String::new(),
            allowed_models: allowed_models.into_iter().map(str::to_owned).collect(),
            is_authenticated: true,
            is_admin: false,
        }
    }

    #[test]
    fn empty_model_permissions_deny_all_models() {
        assert!(!security_context(vec![]).allows_model("model-a"));
    }

    #[test]
    fn model_permissions_allow_only_matching_models_or_wildcard() {
        let scoped = security_context(vec!["model-a"]);
        assert!(scoped.allows_model("model-a"));
        assert!(!scoped.allows_model("model-b"));

        assert!(security_context(vec!["*"]).allows_model("model-b"));
    }

    #[test]
    fn explicit_empty_env_permissions_do_not_expand_to_wildcard() {
        assert_eq!(env_allowed_models(None), vec!["*"]);
        assert!(env_allowed_models(Some(Vec::new())).is_empty());
    }

    #[test]
    fn expired_api_credentials_are_rejected() {
        let registry = ApiKeyRegistry::new();
        registry.register_key_with_expiration(
            "expired-test-key",
            TenantId::new("tenant-expired"),
            ApplicationId::new("app-expired"),
            vec!["*".to_string()],
            false,
            Some(Utc::now() - Duration::seconds(1)),
        );

        assert!(registry.validate_key("expired-test-key").is_none());
    }

    #[test]
    fn unexpired_api_credentials_remain_valid() {
        let registry = ApiKeyRegistry::new();
        registry.register_key_with_expiration(
            "valid-test-key",
            TenantId::new("tenant-valid"),
            ApplicationId::new("app-valid"),
            vec!["*".to_string()],
            false,
            Some(Utc::now() + Duration::seconds(60)),
        );

        assert!(registry.validate_key("valid-test-key").is_some());
    }
}
