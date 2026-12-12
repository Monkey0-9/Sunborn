use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use http_body_util::BodyExt;
use serde_json::Value;
use sunborn_core::AppConfig;
use sunborn_gateway::{create_router, AppState};
use tower::ServiceExt;

static LOCAL_TEST_MUTEX: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[tokio::test]
async fn deployment_cache_flags_override_saved_desktop_preferences() {
    let _guard = LOCAL_TEST_MUTEX.lock().await;
    let file = std::env::temp_dir().join(format!("sunborn-settings-{}.json", uuid::Uuid::new_v4()));
    std::fs::write(&file, r#"{"default_spend_ceiling_usd":10,"exact_cache_enabled":true,"semantic_cache_enabled":true}"#).unwrap();
    std::env::set_var("SUNBORN_LOCAL_SETTINGS_PATH", &file);
    std::env::set_var("SUNBORN_DISABLE_EXACT_CACHE", "true");
    std::env::set_var("SUNBORN_DISABLE_SEMANTIC_CACHE", "true");
    let mut config = AppConfig::default();
    config.cache.exact_cache_enabled = false;
    config.cache.semantic_cache_enabled = false;
    let state = AppState::new(config);
    sunborn_gateway::handlers::apply_local_settings_from_disk(&state);
    let exact = state.is_exact_cache_enabled();
    let semantic = state.is_semantic_cache_enabled();
    std::env::remove_var("SUNBORN_LOCAL_SETTINGS_PATH");
    std::env::remove_var("SUNBORN_DISABLE_EXACT_CACHE");
    std::env::remove_var("SUNBORN_DISABLE_SEMANTIC_CACHE");
    std::fs::remove_file(file).unwrap();
    assert!(
        !exact && !semantic,
        "saved preferences must not re-enable disabled caches"
    );
}

#[tokio::test]
async fn test_local_byok_control_endpoints_lifecycle() {
    let _guard = LOCAL_TEST_MUTEX.lock().await;
    // In local non-production mode, local endpoints can be accessed directly
    let state = AppState::new(AppConfig::default());
    let app = create_router(state);

    // 1. Check initial status
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/v1/local/status")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(res.status(), StatusCode::OK);
    let body = res.into_body().collect().await.unwrap().to_bytes();
    let json: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(json["status"], "ready");
    assert_eq!(json["mode"], "local_byok");
    assert_eq!(json["localhost_only"], true);

    // 2. Save a local provider (OpenAI)
    let save_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/local/providers")
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::to_vec(&serde_json::json!({
                        "provider": "openai",
                        "api_key": "sk-proj-test1234567890abcdef1234",
                        "default_model": "gpt-4o"
                    }))
                    .unwrap(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(save_res.status(), StatusCode::OK);
    let save_body = save_res.into_body().collect().await.unwrap().to_bytes();
    let save_json: Value = serde_json::from_slice(&save_body).unwrap();
    assert_eq!(save_json["status"], "saved");
    assert_eq!(save_json["provider"], "openai");
    // Verify secret key is masked!
    let preview = save_json["key_preview"].as_str().unwrap();
    assert!(preview.starts_with("sk-"));
    assert!(preview.contains("..."));
    assert!(!preview.contains("test1234567890abcdef"));

    // 3. Configure local settings (spend ceiling)
    let config_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/local/config")
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::to_vec(&serde_json::json!({
                        "default_spend_ceiling_usd": 25.0,
                        "exact_cache_enabled": true,
                        "semantic_cache_enabled": true
                    }))
                    .unwrap(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(config_res.status(), StatusCode::OK);
    let config_body = config_res.into_body().collect().await.unwrap().to_bytes();
    let config_json: Value = serde_json::from_slice(&config_body).unwrap();
    assert_eq!(config_json["status"], "updated");
    assert_eq!(config_json["settings"]["default_spend_ceiling_usd"], 25.0);

    // 4. Delete the local provider
    let del_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("DELETE")
                .uri("/v1/local/providers/openai")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(del_res.status(), StatusCode::OK);
    let del_body = del_res.into_body().collect().await.unwrap().to_bytes();
    let del_json: Value = serde_json::from_slice(&del_body).unwrap();
    assert_eq!(del_json["status"], "removed");
    assert_eq!(del_json["provider"], "openai");
}

#[tokio::test]
async fn test_local_settings_persistence_and_validation() {
    let _guard = LOCAL_TEST_MUTEX.lock().await;
    let temp_dir = std::env::temp_dir().join(format!(
        "sunborn_local_settings_test_{}",
        uuid::Uuid::new_v4()
    ));
    std::fs::create_dir_all(&temp_dir).unwrap();
    let settings_file = temp_dir.join("local_settings.json");
    std::env::set_var("SUNBORN_LOCAL_SETTINGS_PATH", &settings_file);

    let state = AppState::new(AppConfig::default());
    let app = create_router(state.clone());

    // 1. Negative spend ceiling is rejected with 400
    let bad_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/local/config")
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::to_vec(&serde_json::json!({
                        "default_spend_ceiling_usd": -5.0
                    }))
                    .unwrap(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad_res.status(), StatusCode::BAD_REQUEST);

    // 2. Empty API key is rejected with 400
    let bad_prov = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/local/providers")
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::to_vec(&serde_json::json!({
                        "provider": "openai",
                        "api_key": "   "
                    }))
                    .unwrap(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(bad_prov.status(), StatusCode::BAD_REQUEST);

    // 3. Toggling cache flags updates live AppState and persists to disk
    let upd_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/local/config")
                .header("content-type", "application/json")
                .body(Body::from(
                    serde_json::to_vec(&serde_json::json!({
                        "default_spend_ceiling_usd": 42.5,
                        "exact_cache_enabled": false,
                        "semantic_cache_enabled": false
                    }))
                    .unwrap(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(upd_res.status(), StatusCode::OK);
    assert!(!state.is_exact_cache_enabled());
    assert!(!state.is_semantic_cache_enabled());
    assert!(settings_file.exists());

    // 4. Fresh AppState restores persisted local settings
    let fresh_state = AppState::new(AppConfig::default());
    assert!(fresh_state.is_exact_cache_enabled());
    sunborn_gateway::handlers::apply_local_settings_from_disk(&fresh_state);
    assert!(!fresh_state.is_exact_cache_enabled());
    assert!(!fresh_state.is_semantic_cache_enabled());
    assert_eq!(
        fresh_state
            .spend_velocity_controller
            .ceiling_for_tenant("local-user"),
        42.5
    );

    // 5. GET /v1/local/status exposes real settings and vault_path
    let fresh_app = create_router(fresh_state);
    let status_res = fresh_app
        .clone()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/v1/local/status")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(status_res.status(), StatusCode::OK);
    let status_body = status_res.into_body().collect().await.unwrap().to_bytes();
    let status_json: Value = serde_json::from_slice(&status_body).unwrap();
    assert_eq!(status_json["settings"]["exact_cache_enabled"], false);
    assert_eq!(status_json["settings"]["semantic_cache_enabled"], false);
    assert_eq!(status_json["settings"]["default_spend_ceiling_usd"], 42.5);
    assert!(status_json["vault_path"].as_str().is_some());

    // 6. GET /cockpit serves hardened HTML without hardcoded fake metrics
    let cockpit_res = fresh_app
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/cockpit")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(cockpit_res.status(), StatusCode::OK);
    let html = String::from_utf8(
        cockpit_res
            .into_body()
            .collect()
            .await
            .unwrap()
            .to_bytes()
            .to_vec(),
    )
    .unwrap();
    assert!(html.contains("semanticCacheEnabled"));
    assert!(html.contains("vaultPath"));
    assert!(!html.contains("'48 tokens'"));

    std::env::remove_var("SUNBORN_LOCAL_SETTINGS_PATH");
    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[tokio::test]
async fn test_local_vault_hot_reload_and_snapshot_persistence() {
    let temp_dir =
        std::env::temp_dir().join(format!("sunborn_local_e2e_test_{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir).unwrap();
    let vault_path = temp_dir.join("vault.enc");
    let cache_dir = temp_dir.join("cache");

    // 1. Vault hot-reload wires LocalCredentialVault into origin_provider
    let state = AppState::new(AppConfig::default());
    assert!(state.origin_provider.is_mock());

    let vault = sunborn_identity::LocalCredentialVault::new_at_path(&vault_path);
    vault
        .store_provider(
            "openai",
            "sk-test-vault-hotreload-123456",
            Some("https://api.openai.com/v1".to_string()),
            Some("gpt-4o".to_string()),
        )
        .unwrap();
    state.reload_local_vault_providers(&vault);
    assert!(
        !state.origin_provider.is_mock(),
        "origin_provider should switch off mock when vault has a provider"
    );

    vault.remove_provider("openai").unwrap();
    state.reload_local_vault_providers(&vault);
    assert!(
        state.origin_provider.is_mock(),
        "origin_provider should fall back to mock when vault is empty"
    );

    // 2. Exact cache and vector store snapshots survive restarts
    use sunborn_cache::ExactCacheStore;
    use sunborn_semantic::VectorStore;

    state
        .memory_cache
        .set(sunborn_cache::CacheEntry::new(
            "local-persist-key",
            "persisted-answer",
            Some(3600),
        ))
        .await
        .unwrap();
    state
        .memory_vector_store
        .insert(sunborn_semantic::VectorEntry {
            id: "vec-1".to_string(),
            tenant_id: sunborn_core::TenantId::new("local-user"),
            application_id: sunborn_core::ApplicationId::new("default"),
            prompt: "hello".to_string(),
            content: "world".to_string(),
            vector: vec![0.1, 0.2, 0.3],
            metadata: serde_json::json!({}),
            created_at: chrono::Utc::now(),
        })
        .await
        .unwrap();

    let (saved_exact, saved_vec) = state
        .persist_local_cache_snapshots_to(&cache_dir)
        .await
        .unwrap();
    assert_eq!(saved_exact, 1);
    assert_eq!(saved_vec, 1);

    let fresh_state = AppState::new(AppConfig::default());
    let (restored_exact, restored_vec) = fresh_state
        .restore_local_cache_snapshots_from(&cache_dir)
        .await;
    assert_eq!(restored_exact, 1);
    assert_eq!(restored_vec, 1);
    let restored_entry = fresh_state
        .memory_cache
        .get("local-persist-key")
        .await
        .unwrap()
        .expect("exact cache entry should be restored");
    assert_eq!(restored_entry.content, "persisted-answer");

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[tokio::test]
async fn test_local_endpoints_reject_dns_rebinding_and_cross_site_mutations() {
    let _guard = LOCAL_TEST_MUTEX.lock().await;
    let state = AppState::new(AppConfig::default());
    let app = create_router(state);

    // 1. DNS rebinding: non-loopback Host header rejected on /v1/local/status
    let rebind_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/v1/local/status")
                .header("host", "evil.attacker.com:8080")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(rebind_res.status(), StatusCode::FORBIDDEN);

    // 2. Cross-site Origin header rejected on /v1/local/config
    let csrf_origin_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/local/config")
                .header("host", "127.0.0.1:8080")
                .header("origin", "https://evil.attacker.com")
                .header("content-type", "application/json")
                .body(Body::from(r#"{"default_spend_ceiling_usd":10.0}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(csrf_origin_res.status(), StatusCode::FORBIDDEN);

    // 3. Cross-site Sec-Fetch-Site rejected on /v1/local/config
    let csrf_fetch_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/local/config")
                .header("host", "127.0.0.1:8080")
                .header("sec-fetch-site", "cross-site")
                .header("content-type", "application/json")
                .body(Body::from(r#"{"default_spend_ceiling_usd":10.0}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(csrf_fetch_res.status(), StatusCode::FORBIDDEN);

    // 4. Same-origin loopback request succeeds
    let ok_res = app
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/local/config")
                .header("host", "127.0.0.1:8080")
                .header("origin", "http://127.0.0.1:8080")
                .header("sec-fetch-site", "same-origin")
                .header("content-type", "application/json")
                .body(Body::from(r#"{"default_spend_ceiling_usd":10.0}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ok_res.status(), StatusCode::OK);
}

#[tokio::test]
async fn test_concurrent_vault_reload_and_cache_toggle_stress() {
    let temp_dir =
        std::env::temp_dir().join(format!("sunborn_stress_test_{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir).unwrap();
    let vault_path = temp_dir.join("vault.enc");
    let state = AppState::new(AppConfig::default());
    let vault = std::sync::Arc::new(sunborn_identity::LocalCredentialVault::new_at_path(
        &vault_path,
    ));

    let mut handles = Vec::new();
    for _ in 0..8 {
        let s = state.clone();
        handles.push(tokio::spawn(async move {
            for _ in 0..100 {
                let _ = s.origin_provider.is_mock();
                let _ = s.is_exact_cache_enabled();
                let _ = s.is_semantic_cache_enabled();
                tokio::task::yield_now().await;
            }
        }));
    }

    let writer_state = state.clone();
    let writer_vault = vault.clone();
    handles.push(tokio::spawn(async move {
        for i in 0..25 {
            if i % 2 == 0 {
                let _ = writer_vault.store_provider("openai", "sk-stress-12345678", None, None);
            } else {
                let _ = writer_vault.remove_provider("openai");
            }
            writer_state.reload_local_vault_providers(&writer_vault);
            writer_state.set_exact_cache_enabled(i % 2 == 0);
            writer_state.set_semantic_cache_enabled(i % 2 == 1);
            tokio::task::yield_now().await;
        }
    }));

    for h in handles {
        h.await
            .expect("concurrent task should not panic or deadlock");
    }

    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[tokio::test]
async fn test_corrupt_and_truncated_local_files_recover_cleanly() {
    let _guard = LOCAL_TEST_MUTEX.lock().await;
    let temp_dir =
        std::env::temp_dir().join(format!("sunborn_corrupt_test_{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&temp_dir).unwrap();
    let settings_file = temp_dir.join("local_settings.json");
    std::env::set_var("SUNBORN_LOCAL_SETTINGS_PATH", &settings_file);

    for bad_payload in [
        b"".as_slice(),
        b"{truncated",
        b"{\"exact_cache_enabled\": 123}",
    ] {
        std::fs::write(&settings_file, bad_payload).unwrap();
        let state = AppState::new(AppConfig::default());
        sunborn_gateway::handlers::apply_local_settings_from_disk(&state);
        assert!(state.is_exact_cache_enabled());
        assert!(state.is_semantic_cache_enabled());
    }

    let cache_dir = temp_dir.join("cache");
    std::fs::create_dir_all(&cache_dir).unwrap();
    std::fs::write(cache_dir.join("exact_cache.snapshot.json"), b"{corrupt").unwrap();
    std::fs::write(cache_dir.join("vector_store.snapshot.json"), b"").unwrap();

    let state = AppState::new(AppConfig::default());
    let (restored_exact, restored_vec) = state.restore_local_cache_snapshots_from(&cache_dir).await;
    assert_eq!(restored_exact, 0);
    assert_eq!(restored_vec, 0);

    std::env::remove_var("SUNBORN_LOCAL_SETTINGS_PATH");
    let _ = std::fs::remove_dir_all(&temp_dir);
}

#[tokio::test]
async fn test_local_endpoints_reject_null_origin_and_spoofed_forwarded_host() {
    let state = AppState::new(AppConfig::default());
    let app = create_router(state);

    let null_origin_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/local/config")
                .header("host", "127.0.0.1:8080")
                .header("origin", "null")
                .header("content-type", "application/json")
                .body(Body::from(r#"{"default_spend_ceiling_usd":10.0}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(null_origin_res.status(), StatusCode::FORBIDDEN);

    let fwd_host_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/v1/local/status")
                .header("host", "127.0.0.1:8080")
                .header("x-forwarded-host", "evil.attacker.com")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(fwd_host_res.status(), StatusCode::FORBIDDEN);

    let ipv6_ok = app
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/v1/local/status")
                .header("host", "[::1]:8080")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ipv6_ok.status(), StatusCode::OK);
}
