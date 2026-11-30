DROP INDEX IF EXISTS idx_spend_ledger_entries_tenant_micro;
DROP INDEX IF EXISTS idx_spend_reservations_tenant_micro;
ALTER TABLE spend_tenant_ceilings DROP COLUMN IF EXISTS ceiling_micro_units;
ALTER TABLE spend_ledger_entries DROP COLUMN IF EXISTS amount_micro_units;
ALTER TABLE spend_reservations DROP COLUMN IF EXISTS amount_micro_units;
