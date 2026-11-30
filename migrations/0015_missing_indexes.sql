-- 0015: Missing tenant/pagination indexes for knowledge_sources, outboxes, and cache scans
CREATE INDEX IF NOT EXISTS idx_knowledge_sources_tenant
    ON knowledge_sources (tenant_id);

CREATE INDEX IF NOT EXISTS idx_invalidation_outbox_tenant
    ON invalidation_outbox (tenant_id);

CREATE INDEX IF NOT EXISTS idx_outbox_events_tenant
    ON outbox_events (tenant_id);

CREATE INDEX IF NOT EXISTS idx_durable_cache_entries_created_key_desc
    ON durable_cache_entries (created_at DESC, key DESC);
