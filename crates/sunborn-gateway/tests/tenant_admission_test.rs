use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use http_body_util::BodyExt;
use std::sync::Arc;
use sunborn_core::{AppConfig, ApplicationId, TenantId};
use sunborn_gateway::{create_router, AppState};
use tower::ServiceExt;

#[tokio::test]
async fn durable_requests_reject_unprovisioned_tenants_before_origin() {
    let mut state = AppState::new(AppConfig::default());
    // An unavailable non-strict adapter exposes an empty fallback tenant table.
    state.postgres_db = Arc::new(sunborn_db::PostgresDatabaseStore::new(
        "postgres://localhost:1/absent",
    ));
    state.db = state.postgres_db.clone();
    state.api_key_registry.register_key(
        "admission-test-key",
        TenantId::new("missing-tenant"),
        ApplicationId::new("test-app"),
        vec!["*".into()],
        true,
    );
    let response = create_router(state)
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/chat/completions")
                .header("content-type", "application/json")
                .header("x-api-key", "admission-test-key")
                .body(Body::from(
                    r#"{"model":"gpt-4o","messages":[{"role":"user","content":"hello"}]}"#,
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let body = response.into_body().collect().await.unwrap().to_bytes();
    assert!(String::from_utf8_lossy(&body).contains("not provisioned"));
}
