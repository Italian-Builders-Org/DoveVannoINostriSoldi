-- DVNS Appalti Pilota 2025 - Post-load Indexes, RLS & Read-Only Grants

-- Authorities indexes
CREATE INDEX IF NOT EXISTS idx_auth_name_trgm ON dvns_appalti_2025.authorities USING gin (name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_auth_ipa ON dvns_appalti_2025.authorities (codice_ipa) WHERE codice_ipa IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_auth_region_award ON dvns_appalti_2025.authorities (region, total_award_clean DESC);
CREATE INDEX IF NOT EXISTS idx_auth_hhi ON dvns_appalti_2025.authorities (hhi DESC NULLS LAST) WHERE awarded_cigs_count >= 10;

-- Suppliers indexes
CREATE INDEX IF NOT EXISTS idx_sup_name_trgm ON dvns_appalti_2025.suppliers USING gin (name extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_sup_award_clean ON dvns_appalti_2025.suppliers (total_attributed_clean DESC);
CREATE INDEX IF NOT EXISTS idx_sup_cpv_award ON dvns_appalti_2025.suppliers (top_cpv_division, total_attributed_clean DESC);

-- Contracts indexes (compact & selective)
CREATE INDEX IF NOT EXISTS idx_contracts_auth_amt ON dvns_appalti_2025.contracts (authority_id, award_amount_clean DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_contracts_sup_amt ON dvns_appalti_2025.contracts (primary_supplier_ref, award_amount_clean DESC NULLS LAST) WHERE primary_supplier_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contracts_reg_cpv_amt ON dvns_appalti_2025.contracts (region, cpv_division, award_amount_clean DESC NULLS LAST) WHERE award_amount_clean IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contracts_cpv_month ON dvns_appalti_2025.contracts (cpv_division, pub_month);
CREATE INDEX IF NOT EXISTS idx_contracts_reg_sec_proc ON dvns_appalti_2025.contracts (region, sector, procedure_class);
CREATE INDEX IF NOT EXISTS idx_contracts_amt_clean ON dvns_appalti_2025.contracts (award_amount_clean DESC NULLS LAST) WHERE award_amount_clean IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contracts_anomaly ON dvns_appalti_2025.contracts (amount_anomaly_flag) WHERE amount_anomaly_flag IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contracts_object_fts ON dvns_appalti_2025.contracts USING gin (to_tsvector('italian', coalesce(object_text, '')));

-- Contract winners reverse lookup index
CREATE INDEX IF NOT EXISTS idx_winners_supplier ON dvns_appalti_2025.contract_winners (supplier_ref);

-- Repeated direct awards lookup
CREATE INDEX IF NOT EXISTS idx_rep_direct_total ON dvns_appalti_2025.agg_repeated_direct_awards (total_clean DESC);
CREATE INDEX IF NOT EXISTS idx_rep_direct_region ON dvns_appalti_2025.agg_repeated_direct_awards (region, total_clean DESC);

-- Enable RLS on all tables & grant read-only SELECT to Vercel reader roles
GRANT USAGE ON SCHEMA dvns_appalti_2025 TO dvns_vercel_preview, dvns_vercel_prod, dvns_vercel_build, dvns_vercel_canary;
GRANT SELECT ON ALL TABLES IN SCHEMA dvns_appalti_2025 TO dvns_vercel_preview, dvns_vercel_prod, dvns_vercel_build, dvns_vercel_canary;
ALTER DEFAULT PRIVILEGES IN SCHEMA dvns_appalti_2025 GRANT SELECT ON TABLES TO dvns_vercel_preview, dvns_vercel_prod, dvns_vercel_build, dvns_vercel_canary;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'cpv_catalog',
    'authorities',
    'suppliers',
    'contracts',
    'contract_winners',
    'agg_national_kpis',
    'agg_breakdowns',
    'agg_repeated_direct_awards',
    'agg_anomalies_summary',
    'agg_single_bid_2025',
    'metadata'
  ]
  LOOP
    EXECUTE format('ALTER TABLE dvns_appalti_2025.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON dvns_appalti_2025.%I;', t || '_select_vercel', t);
    EXECUTE format(
      'CREATE POLICY %I ON dvns_appalti_2025.%I FOR SELECT TO dvns_vercel_preview, dvns_vercel_prod, dvns_vercel_build, dvns_vercel_canary USING (true);',
      t || '_select_vercel', t
    );
  END LOOP;
END $$;

ANALYZE dvns_appalti_2025.cpv_catalog;
ANALYZE dvns_appalti_2025.authorities;
ANALYZE dvns_appalti_2025.suppliers;
ANALYZE dvns_appalti_2025.contracts;
ANALYZE dvns_appalti_2025.contract_winners;
ANALYZE dvns_appalti_2025.agg_national_kpis;
ANALYZE dvns_appalti_2025.agg_breakdowns;
ANALYZE dvns_appalti_2025.agg_repeated_direct_awards;
ANALYZE dvns_appalti_2025.agg_anomalies_summary;
ANALYZE dvns_appalti_2025.agg_single_bid_2025;
ANALYZE dvns_appalti_2025.metadata;
