-- Applied in production on 2026-12-08. Added to repo for schema alignment.
create schema if not exists dvns_leggi;
comment on schema dvns_leggi is 'Corpus leggi italiane (nazionali e regionali) per formalizzazione Lean, issue #987';

create table dvns_leggi.fonti (
  id text primary key,
  nome text not null,
  url text,
  licenza text,
  uso_commerciale_consentito boolean not null default false,
  note text,
  created_at timestamptz not null default now()
);

create table dvns_leggi.atti (
  id bigint generated always as identity primary key,
  fonte_id text not null references dvns_leggi.fonti(id),
  chiave text not null,
  livello text not null check (livello in ('nazionale','regionale','provinciale')),
  ente text not null,
  tipo text,
  anno int,
  numero text,
  data date,
  titolo text,
  urn text,
  eli text,
  stato text not null default 'unknown' check (stato in ('vigente','abrogato','unknown')),
  storage_paths jsonb not null default '{}'::jsonb,
  sha256 text,
  chars int,
  extraction_method text,
  licenza text,
  uso_commerciale_consentito boolean not null default false,
  retrieved_at timestamptz,
  original_url text,
  extra jsonb not null default '{}'::jsonb,
  unique (fonte_id, chiave)
);
create index on dvns_leggi.atti (ente, anno, numero);
create index on dvns_leggi.atti (urn);
create index on dvns_leggi.atti (tipo);

create table dvns_leggi.versioni (
  id bigint generated always as identity primary key,
  atto_id bigint not null references dvns_leggi.atti(id) on delete cascade,
  versione text not null,
  vigenza_da date,
  vigenza_a date,
  formato text not null,
  storage_path text not null,
  sha256 text,
  bytes int,
  retrieved_at timestamptz,
  unique (atto_id, versione, formato)
);

alter table dvns_leggi.fonti enable row level security;
alter table dvns_leggi.atti enable row level security;
alter table dvns_leggi.versioni enable row level security;

revoke all on schema dvns_leggi from public, anon;
revoke all on all tables in schema dvns_leggi from public, anon;
grant usage on schema dvns_leggi to authenticated, service_role;
grant select on all tables in schema dvns_leggi to authenticated;
grant all on all tables in schema dvns_leggi to service_role;
grant usage, select on all sequences in schema dvns_leggi to service_role;

create policy fonti_read_auth on dvns_leggi.fonti for select to authenticated using (true);
create policy atti_read_auth on dvns_leggi.atti for select to authenticated using (true);
create policy versioni_read_auth on dvns_leggi.versioni for select to authenticated using (true);

insert into storage.buckets (id, name, public) values ('leggi-corpus','leggi-corpus', false) on conflict (id) do nothing;
