-- DVNS Appalti Pilota 2025 - Schema DDL (tables only; secondary indexes created after bulk load)
CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS dvns_appalti_2025;

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.cpv_catalog (
  cpv_code       text PRIMARY KEY,
  cpv_division   char(2),
  cpv_label      text NOT NULL,
  division_label text
);

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.authorities (
  authority_id             text PRIMARY KEY,
  codice_ipa               text,
  cf_ente                  text,
  name                     text NOT NULL,
  entity_type              text,
  category_code            text,
  istat_code               text,
  comune                   text,
  provincia                text,
  region                   text,
  cigs_count               integer NOT NULL DEFAULT 0,
  awarded_cigs_count       integer NOT NULL DEFAULT 0,
  awards_count             integer NOT NULL DEFAULT 0,
  total_lot_clean          numeric(18,2) NOT NULL DEFAULT 0,
  total_award_raw          numeric(18,2) NOT NULL DEFAULT 0,
  total_award_clean        numeric(18,2) NOT NULL DEFAULT 0,
  direct_awards_count      integer NOT NULL DEFAULT 0,
  direct_awards_clean      numeric(18,2) NOT NULL DEFAULT 0,
  distinct_suppliers_count integer NOT NULL DEFAULT 0,
  top1_supplier_ref        text,
  top1_share               numeric(6,4),
  top3_share               numeric(6,4),
  hhi                      numeric(8,6),
  anomaly_count            integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.suppliers (
  supplier_ref               text PRIMARY KEY,
  name                       text NOT NULL,
  name_variants              integer NOT NULL DEFAULT 1,
  awards_count               integer NOT NULL DEFAULT 0,
  cigs_count                 integer NOT NULL DEFAULT 0,
  single_op_awards_count     integer NOT NULL DEFAULT 0,
  shared_awards_count        integer NOT NULL DEFAULT 0,
  total_award_raw            numeric(18,2) NOT NULL DEFAULT 0,
  total_attributed_clean     numeric(18,2) NOT NULL DEFAULT 0,
  distinct_authorities_count integer NOT NULL DEFAULT 0,
  top_cpv_division           char(2),
  top_sector                 text,
  direct_awards_count        integer NOT NULL DEFAULT 0,
  direct_awards_clean        numeric(18,2) NOT NULL DEFAULT 0,
  anomaly_count              integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.contracts (
  cig                   text PRIMARY KEY,
  published_at          date,
  pub_month             smallint,
  object_text           text,
  cpv_code              text,
  cpv_division          char(2),
  sector                text,
  procedure_raw         text,
  procedure_class       text NOT NULL,
  realization_raw       text,
  is_accordo_quadro     boolean NOT NULL DEFAULT false,
  is_derived_from_aq    boolean NOT NULL DEFAULT false,
  is_pnrr               boolean NOT NULL DEFAULT false,
  state                 text,
  authority_id          text NOT NULL,
  codice_ipa            text,
  region                text,
  lot_amount_raw        numeric(18,2),
  lot_amount_clean      numeric(18,2),
  has_award             boolean NOT NULL DEFAULT false,
  award_id              text,
  awarded_at            date,
  award_count           smallint NOT NULL DEFAULT 0,
  award_amount_raw      numeric(18,2),
  award_amount_clean    numeric(18,2),
  attribution           text,
  winner_count          smallint NOT NULL DEFAULT 0,
  is_rti_or_group       boolean NOT NULL DEFAULT false,
  primary_supplier_ref  text,
  is_amount_clean       boolean NOT NULL DEFAULT true,
  amount_anomaly_flag   text,
  amount_anomaly_reason text
);

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.contract_winners (
  cig                     text NOT NULL,
  award_id                text NOT NULL,
  supplier_ref            text NOT NULL,
  is_shared               boolean NOT NULL DEFAULT false,
  award_amount_raw        numeric(18,2),
  attributed_amount_clean numeric(18,2),
  PRIMARY KEY (cig, award_id, supplier_ref)
);

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.agg_national_kpis (
  kpi_key  text PRIMARY KEY,
  payload  jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.agg_breakdowns (
  dimension          text NOT NULL,
  key                text NOT NULL,
  label              text NOT NULL,
  cigs_count         integer NOT NULL,
  awarded_cigs_count integer NOT NULL,
  lot_clean          numeric(18,2) NOT NULL,
  award_raw          numeric(18,2) NOT NULL,
  award_clean        numeric(18,2) NOT NULL,
  award_clean_no_aq  numeric(18,2) NOT NULL,
  direct_cigs_count  integer NOT NULL,
  direct_award_clean numeric(18,2) NOT NULL,
  anomaly_count      integer NOT NULL,
  PRIMARY KEY (dimension, key)
);

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.agg_repeated_direct_awards (
  authority_id             text NOT NULL,
  codice_ipa               text,
  authority_name           text NOT NULL,
  region                   text,
  supplier_ref             text NOT NULL,
  supplier_name            text NOT NULL,
  cpv_division             char(2) NOT NULL,
  cpv_division_label       text,
  sector                   text,
  contracts_count          integer NOT NULL,
  total_clean              numeric(18,2) NOT NULL,
  avg_contract             numeric(18,2) NOT NULL,
  max_single               numeric(18,2) NOT NULL,
  band_35k_40k             integer NOT NULL DEFAULT 0,
  band_120k_140k           integer NOT NULL DEFAULT 0,
  band_135k_150k           integer NOT NULL DEFAULT 0,
  threshold_eur            integer NOT NULL,
  exceeds_single_threshold boolean NOT NULL DEFAULT false,
  PRIMARY KEY (authority_id, supplier_ref, cpv_division)
);

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.agg_anomalies_summary (
  flag              text PRIMARY KEY,
  is_hard_exclusion boolean NOT NULL,
  contracts_count   integer NOT NULL,
  raw_award_sum     numeric(18,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.agg_single_bid_2025 (
  indicatore     text NOT NULL,
  periodo        text NOT NULL,
  dimensione     text NOT NULL,
  categoria      text NOT NULL,
  sottocategoria text NOT NULL DEFAULT '',
  valore         numeric(18,4),
  unita          text,
  fonte_id       text,
  PRIMARY KEY (indicatore, periodo, dimensione, categoria, sottocategoria)
);

CREATE TABLE IF NOT EXISTS dvns_appalti_2025.metadata (
  key        text PRIMARY KEY,
  payload    jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
