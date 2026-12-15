-- Applied in production on 2026-12-13. Added to repo for schema alignment.

create table if not exists dvns_leggi.segnalazioni_v2 (
  id text primary key,
  file text not null check (file in ('Rinvii','Date','Atti','Inesistenti','Testo')),
  categoria text not null check (categoria in ('rinvio_a_norma_abrogata','data_atto_citato_errata','atto_citato_inesistente','rinvio_a_disposizione_inesistente','parola_ripetuta')),
  esito text not null check (esito in ('confermato','condizionato','dubbio','non_piu_nel_vigente','non_verificabile','falso_positivo')),
  esito_originale text not null,
  riferimento text not null,
  atto text, articolo text, comma text, citazione text, motivo text,
  data_teorema text, efficace_dal text, testo text,
  link text check (link is null or link like 'https://www.normattiva.it/%'),
  data_riferimento date not null,
  creato_il timestamptz not null default now()
);
comment on table dvns_leggi.segnalazioni_v2 is 'DVNS Law, seconda analisi: le 3.034 segnalazioni sui 116.748 commi statali con l''esito della verifica su Normattiva (testo vigente all''8 dicembre 2026). Fonte: dg996/dvns-law contributi/analisi_parallela_v2/audit_3034_completo.tsv';
alter table dvns_leggi.segnalazioni_v2 enable row level security;
revoke all on dvns_leggi.segnalazioni_v2 from public, anon, authenticated;
drop policy if exists segnalazioni_v2_select_leggi on dvns_leggi.segnalazioni_v2;
drop policy if exists segnalazioni_v2_select_sito on dvns_leggi.segnalazioni_v2;
create policy segnalazioni_v2_select_leggi on dvns_leggi.segnalazioni_v2 for select to dvns_vercel_leggi using (true);
create policy segnalazioni_v2_select_sito on dvns_leggi.segnalazioni_v2 for select to dvns_vercel_preview using (true);
grant select (id, categoria, esito, atto, articolo, comma, citazione, link, data_riferimento) on dvns_leggi.segnalazioni_v2 to dvns_vercel_leggi, dvns_vercel_preview;
create or replace view dvns_leggi.segnalazioni_v2_pubbliche with (security_invoker = true) as
  select id, categoria, esito, atto, articolo, comma, citazione, link, data_riferimento from dvns_leggi.segnalazioni_v2;
create or replace view dvns_leggi.segnalazioni_v2_conteggi with (security_invoker = true) as
  select categoria, esito, count(*)::int as n, min(data_riferimento) as data_riferimento from dvns_leggi.segnalazioni_v2 group by categoria, esito;
revoke all on dvns_leggi.segnalazioni_v2_pubbliche, dvns_leggi.segnalazioni_v2_conteggi from public, anon, authenticated;
grant select on dvns_leggi.segnalazioni_v2_pubbliche, dvns_leggi.segnalazioni_v2_conteggi to dvns_vercel_leggi, dvns_vercel_preview;
