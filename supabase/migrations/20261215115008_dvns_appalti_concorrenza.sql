-- Concorrenza negli appalti pubblici: fonti, indicatori aggregati e domande di ricerca.
-- Schema privato: RLS attiva, nessun accesso per anon e authenticated.
-- Lettura consentita solo al ruolo di sola lettura del sito (e ai ruoli che ne sono membri).
-- I dati si caricano con scripts/etl/appalti_concorrenza_load.py, non stanno nel codice.

create schema if not exists dvns_appalti_concorrenza;
revoke all on schema dvns_appalti_concorrenza from public, anon, authenticated;
grant usage on schema dvns_appalti_concorrenza to service_role, dvns_vercel_preview;

create table if not exists dvns_appalti_concorrenza.fonti (
  id text primary key,
  nome text not null,
  ente text not null,
  url text not null,
  url_documento text,
  licenza text not null,
  licenza_url text,
  periodo text not null,
  copertura text not null,
  lacune text not null,
  consultata_il date not null,
  caricata boolean not null default true
);

create table if not exists dvns_appalti_concorrenza.indicatori (
  id bigint generated always as identity primary key,
  fonte_id text not null references dvns_appalti_concorrenza.fonti(id),
  indicatore text not null,
  periodo text not null,
  dimensione text not null default 'totale',
  categoria text not null default 'Tutte',
  sottocategoria text not null default '',
  valore numeric,
  unita text not null,
  n_base bigint,
  nota text,
  caricato_il timestamptz not null default now(),
  constraint indicatori_chiave unique (fonte_id, indicatore, periodo, dimensione, categoria, sottocategoria)
);
create index if not exists indicatori_indicatore_periodo_idx
  on dvns_appalti_concorrenza.indicatori (indicatore, periodo);

create table if not exists dvns_appalti_concorrenza.domande_ricerca (
  id text primary key,
  ordine integer not null,
  tema text not null,
  domanda text not null,
  dati_disponibili text not null,
  lacune text not null,
  metodo_proposto text not null
);

alter table dvns_appalti_concorrenza.fonti enable row level security;
alter table dvns_appalti_concorrenza.indicatori enable row level security;
alter table dvns_appalti_concorrenza.domande_ricerca enable row level security;

revoke all on all tables in schema dvns_appalti_concorrenza from public, anon, authenticated;
revoke all on all sequences in schema dvns_appalti_concorrenza from public, anon, authenticated;
grant all on all tables in schema dvns_appalti_concorrenza to service_role;
grant select on all tables in schema dvns_appalti_concorrenza to dvns_vercel_preview;

drop policy if exists fonti_select_sito on dvns_appalti_concorrenza.fonti;
create policy fonti_select_sito on dvns_appalti_concorrenza.fonti
  for select to dvns_vercel_preview using (true);
drop policy if exists indicatori_select_sito on dvns_appalti_concorrenza.indicatori;
create policy indicatori_select_sito on dvns_appalti_concorrenza.indicatori
  for select to dvns_vercel_preview using (true);
drop policy if exists domande_select_sito on dvns_appalti_concorrenza.domande_ricerca;
create policy domande_select_sito on dvns_appalti_concorrenza.domande_ricerca
  for select to dvns_vercel_preview using (true);
