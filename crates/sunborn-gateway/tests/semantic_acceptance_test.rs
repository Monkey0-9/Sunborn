//! End-to-end semantic cache acceptance & cross-replica credential revocation tests.
//!
//! Covers the semantic cache acceptance criteria over the real Axum gateway router:
//! 1. First request -> OriginExecute (cache entry + vector created)
//! 2. Exact repeat -> CachePath::Exact SafeHit
//! 3. Meaning-preserving paraphrase -> CachePath::Semantic SafeHit (nonzero safe reuse)
//! 4. Negation-flipped prompt -> Rejected (OriginExecute)
//! 5. Numeric-flipped prompt -> Rejected (OriginExecute)
//! 6. Different tenant -> No cross-tenant reuse (OriginExecute)
//! 7. Semantic cache disabled -> reason_code == "SEMANTIC_DISABLED" + /v1/local/status reflects disabled
//! 8. Embedding outage -> reason_code == "SEMANTIC_EVAL_ERROR" + /metrics increments failure counter
//! 9. Cross-replica credential revocation propagation -> Replica B evicts key & bumps permission version

use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use http_body_util::BodyExt;
use serde_json::Value;
use std::sync::Arc;
use sunborn_core::{
    AppConfig, CachePath, DecisionAction, RequestEnvelope, ResponseEnvelope, TenantId,
};
use sunborn_freshness::TemporalValidityEngine;
use sunborn_gateway::{create_router, handlers, middleware::auth::ApiKeyRegistry, AppState};
use sunborn_invalidation::{
    cluster_sync::{
        ClusterBroadcastTransport, CredentialRevocationHook, DistributedGraphSyncEngine,
        InMemoryClusterTransport,
    },
    graph_cache::GraphMemoryCache,
};
use sunborn_semantic::{DecisionConfig, DecisionEngine, EmbeddingProvider, Vector};
use tower::ServiceExt;

/// Semantic embedding provider that maps known domain concepts to dense semantic vectors,
/// simulating a real neural embedding model (e.g., text-embedding-3-small / bge-small-en)
/// where meaning-preserving paraphrases and negation/numeric traps share high cosine similarity
/// so the full five-gate safety contract (G1-G5) is exercised end-to-end.
struct ConceptSemanticEmbedder;

#[async_trait::async_trait]
impl EmbeddingProvider for ConceptSemanticEmbedder {
    fn is_deterministic(&self) -> bool {
        false
    }

    fn provider_kind(&self) -> &'static str {
        "test_neural_concept"
    }

    fn embedding_fingerprint(&self) -> String {
        "test:concept-v1".to_string()
    }

    async fn embed(&self, text: &str) -> sunborn_core::Result<Vector> {
        let lower = text.to_lowercase();
        let mut vec = vec![0.0f32; 8];
        if lower.contains("cloud storage") || lower.contains("security policy") {
            vec[0] = 0.95;
            vec[1] = 0.20;
        } else if lower.contains("overdraft") {
            vec[2] = 0.95;
            vec[3] = 0.20;
        } else if lower.contains("ttl") || lower.contains("redis") || lower.contains("eviction") {
            vec[4] = 0.95;
            vec[5] = 0.20;
        } else {
            vec[6] = 0.95;
            vec[7] = 0.20;
        }
        let norm = vec.iter().map(|x| x * x).sum::<f32>().sqrt();
        if norm > 0.0 {
            for x in &mut vec {
                *x /= norm;
            }
        }
        Ok(vec)
    }
}

struct FailingEmbedder;

#[async_trait::async_trait]
impl EmbeddingProvider for FailingEmbedder {
    async fn embed(&self, _text: &str) -> sunborn_core::Result<Vector> {
        Err(sunborn_core::SunbornError::embedding(
            "simulated embedding outage",
        ))
    }
}

async fn send_execute(
    app: &axum::Router,
    api_key: &str,
    tenant: &str,
    prompt: &str,
) -> ResponseEnvelope {
    let body = serde_json::to_vec(&RequestEnvelope::new(
        tenant,
        "app-accept",
        "gpt-4o",
        prompt,
    ))
    .expect("serialize request");

    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/requests")
                .header("content-type", "application/json")
                .header("x-api-key", api_key)
                .body(Body::from(body))
                .unwrap(),
        )
        .await
        .unwrap();

    assert_eq!(res.status(), StatusCode::OK);
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    serde_json::from_slice(&bytes).expect("parse ResponseEnvelope")
}

#[tokio::test]
async fn semantic_cache_end_to_end_acceptance_criteria() {
    let config = AppConfig::default();
    let mut state = AppState::new(config);
    let embedder: Arc<dyn EmbeddingProvider> = Arc::new(ConceptSemanticEmbedder);
    state.selected_embedder = embedder.clone();
    state.decision_engine = Arc::new(DecisionEngine::new(
        embedder,
        state.vector_store.clone(),
        DecisionConfig::default(),
    ));

    state.api_key_registry.register_key(
        "key-tenant-a",
        TenantId::new("tenant-a"),
        sunborn_core::ApplicationId::new("app-accept"),
        vec!["*".to_string()],
        true,
    );
    state.api_key_registry.register_key(
        "key-tenant-b",
        TenantId::new("tenant-b"),
        sunborn_core::ApplicationId::new("app-accept"),
        vec!["*".to_string()],
        false,
    );

    let app = create_router(state.clone());

    // 1. First request -> Origin miss, entry admitted
    let r1 = send_execute(
        &app,
        "key-tenant-a",
        "tenant-a",
        "Summarize the enterprise security policy for cloud storage",
    )
    .await;
    assert_eq!(r1.decision.action, DecisionAction::OriginExecute);
    assert_eq!(r1.decision.cache_path, CachePath::Miss);
    assert!(!r1.cached);

    // 2. Exact repeat -> Exact hit
    let r2 = send_execute(
        &app,
        "key-tenant-a",
        "tenant-a",
        "Summarize the enterprise security policy for cloud storage",
    )
    .await;
    assert_eq!(r2.decision.action, DecisionAction::SafeHit);
    assert_eq!(r2.decision.cache_path, CachePath::Exact);
    assert!(r2.cached);

    // 3. Meaning-preserving paraphrase -> Semantic hit (nonzero safe reuse)
    let r3 = send_execute(
        &app,
        "key-tenant-a",
        "tenant-a",
        "Describe the enterprise security policy for cloud storage",
    )
    .await;
    assert_eq!(
        r3.decision.action,
        DecisionAction::SafeHit,
        "expected SafeHit for paraphrase, got {:?} ({})",
        r3.decision.action,
        r3.decision.reason_code
    );
    assert_eq!(r3.decision.cache_path, CachePath::Semantic);
    assert!(r3.cached);

    // 4. Different tenant -> No cross-tenant reuse
    let r4 = send_execute(
        &app,
        "key-tenant-b",
        "tenant-b",
        "Describe the enterprise security policy for cloud storage",
    )
    .await;
    assert_eq!(r4.decision.action, DecisionAction::OriginExecute);
    assert_eq!(r4.decision.cache_path, CachePath::Miss);
    assert!(!r4.cached);

    // 5. Negation-flipped prompt -> Semantic miss/rejection (not reused)
    let _seed_neg = send_execute(
        &app,
        "key-tenant-a",
        "tenant-a",
        "Enable automatic overdraft protection for retail checking accounts.",
    )
    .await;
    let r5 = send_execute(
        &app,
        "key-tenant-a",
        "tenant-a",
        "Do not enable automatic overdraft protection for retail checking accounts.",
    )
    .await;
    assert_eq!(r5.decision.action, DecisionAction::OriginExecute);
    assert!(!r5.cached);

    // 6. Numeric-flipped prompt -> Semantic miss/rejection (not reused)
    let _seed_num = send_execute(
        &app,
        "key-tenant-a",
        "tenant-a",
        "Set Redis eviction cache TTL to 300 seconds for quote lookups.",
    )
    .await;
    let r6 = send_execute(
        &app,
        "key-tenant-a",
        "tenant-a",
        "Set Redis eviction cache TTL to 3600 seconds for quote lookups.",
    )
    .await;
    assert_eq!(r6.decision.action, DecisionAction::OriginExecute);
    assert!(!r6.cached);

    // 7. Semantic cache disabled -> reason_code == "SEMANTIC_DISABLED" and /v1/local/status reflects it
    state.set_semantic_cache_enabled(false);
    let r7 = send_execute(
        &app,
        "key-tenant-a",
        "tenant-a",
        "Explain the enterprise security policy for cloud storage",
    )
    .await;
    assert_eq!(r7.decision.action, DecisionAction::OriginExecute);
    assert_eq!(r7.decision.reason_code, "SEMANTIC_DISABLED");

    let status_res = app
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
    let status_bytes = status_res.into_body().collect().await.unwrap().to_bytes();
    let status_json: Value = serde_json::from_slice(&status_bytes).unwrap();
    assert_eq!(status_json["settings"]["semantic_cache_enabled"], false);
    assert_eq!(status_json["diagnostics"]["semantic_cache_enabled"], false);
    assert_eq!(
        status_json["diagnostics"]["last_semantic_reason"],
        "SEMANTIC_DISABLED"
    );
    assert_eq!(
        status_json["diagnostics"]["embedding_provider"],
        "test_neural_concept"
    );

    // 8. Embedding provider outage -> SEMANTIC_EVAL_ERROR + metric incremented
    state.set_semantic_cache_enabled(true);
    let mut outage_state = state.clone();
    outage_state.decision_engine = Arc::new(DecisionEngine::new(
        Arc::new(FailingEmbedder),
        outage_state.vector_store.clone(),
        DecisionConfig::default(),
    ));
    let outage_app = create_router(outage_state);
    let failures_before = handlers::semantic_eval_failures();
    let r8 = send_execute(
        &outage_app,
        "key-tenant-a",
        "tenant-a",
        "Completely novel prompt during embedding outage",
    )
    .await;
    assert_eq!(r8.decision.action, DecisionAction::OriginExecute);
    assert_eq!(r8.decision.reason_code, "SEMANTIC_EVAL_ERROR");
    assert!(handlers::semantic_eval_failures() > failures_before);
}

struct TestCredentialHook {
    registry: ApiKeyRegistry,
    temporal: Arc<TemporalValidityEngine>,
}

impl CredentialRevocationHook for TestCredentialHook {
    fn on_revoke_key_hash(&self, key_hash: &str) {
        self.registry.revoke_key_hash(key_hash);
    }

    fn on_revoke_tenant(&self, tenant_id: &str) {
        self.registry.revoke_tenant_keys(&TenantId::new(tenant_id));
        self.temporal
            .bump_permission_version(AppState::tenant_permission_scope_uuid(tenant_id));
    }
}

#[tokio::test]
async fn cross_replica_credential_revocation_propagates_to_peer() {
    let transport: Arc<dyn ClusterBroadcastTransport> = Arc::new(InMemoryClusterTransport::new(64));

    let reg_a = ApiKeyRegistry::new();
    let reg_b = ApiKeyRegistry::new();
    let temporal_b = Arc::new(TemporalValidityEngine::new());

    let raw_key_1 = "sb_live_replica_test_key_1";
    let raw_key_2 = "sb_live_replica_test_key_2";
    for reg in [&reg_a, &reg_b] {
        reg.register_key(
            raw_key_1,
            TenantId::new("tenant-cluster"),
            sunborn_core::ApplicationId::new("app-1"),
            vec!["*".to_string()],
            false,
        );
        reg.register_key(
            raw_key_2,
            TenantId::new("tenant-cluster"),
            sunborn_core::ApplicationId::new("app-1"),
            vec!["*".to_string()],
            false,
        );
    }
    assert!(reg_b.validate_key(raw_key_1).is_some());
    assert!(reg_b.validate_key(raw_key_2).is_some());

    let make_graph_cache = || {
        let exact = Arc::new(sunborn_cache::MemoryExactCache::new());
        let dep_graph = Arc::new(sunborn_invalidation::DependencyGraph::new());
        let lineage = Arc::new(sunborn_invalidation::CompressedLineageGraph::new());
        Arc::new(GraphMemoryCache::new(exact, dep_graph, lineage))
    };

    let sync_a = Arc::new(DistributedGraphSyncEngine::new(
        "pod-a",
        transport.clone(),
        make_graph_cache(),
    ));
    let sync_b = Arc::new(
        DistributedGraphSyncEngine::new("pod-b", transport.clone(), make_graph_cache())
            .with_credential_hook(Arc::new(TestCredentialHook {
                registry: reg_b.clone(),
                temporal: temporal_b.clone(),
            })),
    );
    let _listener_b = sync_b.clone().start_listener();
    tokio::time::sleep(std::time::Duration::from_millis(50)).await;

    // 1. Replica A revokes key_1 -> Replica B evicts key_1, keeps key_2
    let key1_hash = ApiKeyRegistry::hash_key(raw_key_1);
    reg_a.revoke_key_hash(&key1_hash);
    sync_a
        .broadcast_credential_revocation(
            TenantId::new("tenant-cluster"),
            vec![key1_hash],
            Vec::new(),
        )
        .await
        .unwrap();

    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    assert!(
        reg_b.validate_key(raw_key_1).is_none(),
        "Replica B must evict revoked key_1"
    );
    assert!(
        reg_b.validate_key(raw_key_2).is_some(),
        "Replica B must keep non-revoked key_2"
    );

    // 2. Replica A revokes whole tenant -> Replica B evicts key_2 and bumps permission version
    let perm_before = temporal_b
        .get_or_init_state(AppState::tenant_permission_scope_uuid("tenant-cluster"))
        .permission_version;
    sync_a
        .broadcast_credential_revocation(
            TenantId::new("tenant-cluster"),
            Vec::new(),
            vec!["tenant-cluster".to_string()],
        )
        .await
        .unwrap();

    tokio::time::sleep(std::time::Duration::from_millis(50)).await;
    assert!(
        reg_b.validate_key(raw_key_2).is_none(),
        "Replica B must evict all tenant keys on tenant revocation"
    );
    let perm_after = temporal_b
        .get_or_init_state(AppState::tenant_permission_scope_uuid("tenant-cluster"))
        .permission_version;
    assert!(
        perm_after > perm_before,
        "Replica B must bump permission version on tenant revocation"
    );
}

#[tokio::test]
async fn http_multi_replica_revocation_latency_and_partition_recovery() {
    let transport: Arc<dyn ClusterBroadcastTransport> = Arc::new(InMemoryClusterTransport::new(64));

    let make_replica = |pod_id: &str, attach_listener: bool| {
        let mut state = AppState::new(AppConfig::default());
        // Give each simulated replica its own isolated in-memory credential registry
        // so cross-replica revocation is genuinely tested over ClusterBroadcastTransport.
        state.api_key_registry = Arc::new(ApiKeyRegistry::new());
        let graph_cache = Arc::new(GraphMemoryCache::new(
            state.cache.clone(),
            Arc::new(sunborn_invalidation::DependencyGraph::new()),
            Arc::new(sunborn_invalidation::CompressedLineageGraph::new()),
        ));
        let sync = Arc::new(
            DistributedGraphSyncEngine::new(pod_id, transport.clone(), graph_cache)
                .with_exact_cache(state.cache.clone())
                .with_vector_store(state.vector_store.clone())
                .with_epoch_manager(state.epoch_lease_manager.clone())
                .with_credential_hook(Arc::new(TestCredentialHook {
                    registry: (*state.api_key_registry).clone(),
                    temporal: state.temporal_engine.clone(),
                })),
        );
        state.cluster_sync_engine = Some(sync.clone());
        let handle = if attach_listener {
            sync.clone().start_listener()
        } else {
            None
        };
        (state, sync, handle)
    };

    let (state_a, sync_a, _h_a) = make_replica("http-pod-a", true);
    let (state_b, _sync_b, _h_b) = make_replica("http-pod-b", true);
    // Replica C simulates a partitioned/disconnected peer with no active stream listener
    let (state_c, sync_c, _h_c) = make_replica("http-pod-c", false);

    let raw_key = "sb_live_multi_replica_http_key";
    let key_hash = ApiKeyRegistry::hash_key(raw_key);
    for st in [&state_a, &state_b, &state_c] {
        st.api_key_registry.register_key(
            raw_key,
            TenantId::new("tenant-sec15"),
            sunborn_core::ApplicationId::new("app-sec15"),
            vec!["*".to_string()],
            false,
        );
    }

    let app_b = create_router(state_b.clone());
    let app_c = create_router(state_c.clone());

    let call_exec = |app: axum::Router| async move {
        let body = serde_json::to_vec(&RequestEnvelope::new(
            "tenant-sec15",
            "app-sec15",
            "gpt-4o",
            "ping",
        ))
        .unwrap();
        app.oneshot(
            Request::builder()
                .method("POST")
                .uri("/v1/requests")
                .header("content-type", "application/json")
                .header("x-api-key", raw_key)
                .body(Body::from(body))
                .unwrap(),
        )
        .await
        .unwrap()
        .status()
    };

    // Wait briefly for Replica B's subscriber to attach
    tokio::time::sleep(std::time::Duration::from_millis(30)).await;
    assert_eq!(call_exec(app_b.clone()).await, StatusCode::OK);

    // Revoke on Replica A and measure propagation latency to Replica B HTTP ingress
    let t0 = std::time::Instant::now();
    state_a.api_key_registry.revoke_key_hash(&key_hash);
    sync_a
        .broadcast_credential_revocation(
            TenantId::new("tenant-sec15"),
            vec![key_hash.clone()],
            Vec::new(),
        )
        .await
        .unwrap();

    let mut revoked_status = StatusCode::OK;
    while t0.elapsed() < std::time::Duration::from_millis(200) {
        revoked_status = call_exec(app_b.clone()).await;
        if revoked_status == StatusCode::UNAUTHORIZED {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    }
    let elapsed = t0.elapsed();
    assert_eq!(
        revoked_status,
        StatusCode::UNAUTHORIZED,
        "Replica B must reject revoked key with 401"
    );
    assert!(
        elapsed < std::time::Duration::from_millis(100),
        "Cross-replica revocation propagation took {:?}, exceeding 100ms SLA",
        elapsed
    );

    // Partitioned Replica C still holds stale key until stream replay delivers missed event
    assert_eq!(call_exec(app_c.clone()).await, StatusCode::OK);
    let mut replay_msg = sunborn_invalidation::ClusterInvalidationMessage::new(
        "http-pod-a",
        TenantId::new("tenant-sec15"),
        Vec::new(),
        Vec::new(),
        0,
    );
    replay_msg.revoked_key_hashes = vec![key_hash];
    sync_c.handle_cluster_message(&replay_msg).await.unwrap();
    assert_eq!(
        call_exec(app_c).await,
        StatusCode::UNAUTHORIZED,
        "Partitioned Replica C must reject revoked key immediately upon stream replay"
    );
}
