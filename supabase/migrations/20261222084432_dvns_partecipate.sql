-- Società partecipate (issue #1072): perdite ricorrenti, consulenze, contenzioso, Corte dei conti.
-- Schema privato: RLS attiva, nessun accesso per anon e authenticated.
-- I dati si caricano con scripts/etl/partecipate_1072_load.py, non stanno nel codice.

create schema if not exists dvns_partecipate;
revoke all on schema dvns_partecipate from public, anon, authenticated;
grant usage on schema dvns_partecipate to service_role, dvns_vercel_preview;

create table if not exists dvns_partecipate.fonti (
  url text primary key,
  titolare text not null,
  titolo text not null,
  licenza text not null,
  periodo text not null,
  consultata_il date not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$')
);

-- Un file JSON del dataset per riga: schede, voci di bilancio, delibere, sintesi.
create table if not exists dvns_partecipate.documenti (
  nome text primary key,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  contenuto jsonb not null,
  caricato_il timestamptz not null default now()
);

-- null = dato non dichiarato, diverso da zero.
create table if not exists dvns_partecipate.perdite_ricorrenti (
  cf text not null,
  anno smallint not null,
  denominazione text not null,
  risultato_eur numeric,
  pagamenti_enti_eur numeric,
  pagamento_anomalo boolean not null,
  primary key (cf, anno)
);

create table if not exists dvns_partecipate.consulenze_contratti (
  cig text primary key,
  cf_societa text not null,
  denominazione text not null,
  anno smallint not null,
  data_pubblicazione date,
  categoria text not null,
  cpv text not null,
  oggetto text not null,
  procedura text,
  modalita text,
  importo_lotto_eur numeric,
  importo_aggiudicato_eur numeric,
  stato_importo text not null,
  fornitore text,
  cf_fornitore text check (cf_fornitore ~ '^[0-9]{11}$'),
  tipo_fornitore text not null
);
create index if not exists consulenze_contratti_societa_idx on dvns_partecipate.consulenze_contratti (cf_societa, anno);
create index if not exists consulenze_contratti_fornitore_idx on dvns_partecipate.consulenze_contratti (cf_fornitore);

alter table dvns_partecipate.fonti enable row level security;
alter table dvns_partecipate.documenti enable row level security;
alter table dvns_partecipate.perdite_ricorrenti enable row level security;
alter table dvns_partecipate.consulenze_contratti enable row level security;

revoke all on all tables in schema dvns_partecipate from public, anon, authenticated;
grant all on all tables in schema dvns_partecipate to service_role;
grant select on all tables in schema dvns_partecipate to dvns_vercel_preview;

drop policy if exists fonti_select_sito on dvns_partecipate.fonti;
create policy fonti_select_sito on dvns_partecipate.fonti for select to dvns_vercel_preview using (true);
drop policy if exists documenti_select_sito on dvns_partecipate.documenti;
create policy documenti_select_sito on dvns_partecipate.documenti for select to dvns_vercel_preview using (true);
drop policy if exists perdite_select_sito on dvns_partecipate.perdite_ricorrenti;
create policy perdite_select_sito on dvns_partecipate.perdite_ricorrenti for select to dvns_vercel_preview using (true);
drop policy if exists consulenze_select_sito on dvns_partecipate.consulenze_contratti;
create policy consulenze_select_sito on dvns_partecipate.consulenze_contratti for select to dvns_vercel_preview using (true);
