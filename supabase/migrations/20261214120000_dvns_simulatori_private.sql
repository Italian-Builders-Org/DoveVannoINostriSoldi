-- Simulatori DVNS: misure, parametri, serie, fonti e scenari (schema privato).
-- Applicare solo questa migrazione sul progetto DVNS scelto, come per dvns_corpus_private.
-- Nessuna policy pubblica: lettura solo con ruolo server (DVNS_DATABASE_URL).

create schema if not exists dvns_simulatori;

revoke all on schema dvns_simulatori from public, anon, authenticated;

comment on schema dvns_simulatori is
  'Dati strutturati per le pagine Simulatori. Ogni valore non ipotesi rimanda a dvns_simulatori.fonti.';

create table dvns_simulatori.fonti (
  id text primary key check (id ~ '^src_[a-z0-9]+$'),
  titolo text not null,
  editore text,
  anno integer,
  url text not null unique,
  tipo text,
  affidabilita text check (
    affidabilita is null
    or affidabilita in ('ufficiale', 'istituzionale', 'accademica', 'di_parte', 'stampa')
  ),
  dato_chiave text,
  nota text,
  creato_il timestamptz not null default now()
);

create table dvns_simulatori.misure (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  titolo text not null,
  descrizione text,
  stato text not null default 'in_vigore'
    check (stato in ('in_vigore', 'proposta', 'abrogata')),
  norma_attuale text,
  riferimento_url text,
  creato_il timestamptz not null default now()
);

create table dvns_simulatori.parametri (
  misura_id text not null references dvns_simulatori.misure (id) on delete cascade,
  chiave text not null check (chiave ~ '^[a-z0-9_]+$'),
  etichetta text not null,
  unita text,
  valore_default numeric,
  valore_min numeric,
  valore_max numeric,
  passo numeric,
  natura text not null check (natura in ('dato', 'derivato', 'stima_fonte', 'ipotesi')),
  fonte_id text references dvns_simulatori.fonti (id),
  nota text,
  primary key (misura_id, chiave),
  check (natura = 'ipotesi' or fonte_id is not null)
);

create table dvns_simulatori.serie (
  misura_id text not null references dvns_simulatori.misure (id) on delete cascade,
  metrica text not null check (metrica ~ '^[a-z0-9_]+$'),
  anno integer not null,
  perimetro text not null default 'nazionale',
  valore numeric not null,
  unita text not null,
  natura text not null check (natura in ('dato', 'derivato', 'stima_fonte', 'ipotesi')),
  fonte_id text not null references dvns_simulatori.fonti (id),
  nota text,
  primary key (misura_id, metrica, anno, perimetro)
);

-- Preset di input e risultati opzionali (illustrativi). I risultati non sostituiscono il motore in runtime.
create table dvns_simulatori.scenari (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  misura_id text not null references dvns_simulatori.misure (id) on delete cascade,
  titolo text not null,
  descrizione text,
  parametri jsonb not null,
  risultati jsonb,
  creato_il timestamptz not null default now()
);

create table dvns_simulatori.import_receipts (
  misura_id text not null references dvns_simulatori.misure (id) on delete cascade,
  version text not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  payload_bytes bigint not null check (payload_bytes > 0),
  fonti_count integer not null,
  parametri_count integer not null,
  serie_count integer not null,
  scenari_count integer not null,
  imported_at timestamptz not null default now(),
  primary key (misura_id, version)
);

create index serie_metrica_idx on dvns_simulatori.serie (misura_id, metrica, anno);

alter table dvns_simulatori.fonti enable row level security;
alter table dvns_simulatori.misure enable row level security;
alter table dvns_simulatori.parametri enable row level security;
alter table dvns_simulatori.serie enable row level security;
alter table dvns_simulatori.scenari enable row level security;
alter table dvns_simulatori.import_receipts enable row level security;

revoke all on all tables in schema dvns_simulatori from public, anon, authenticated;

comment on table dvns_simulatori.serie is
  'Zero osservato e assenza restano distinti: nessuna riga per il dato mancante.';
comment on table dvns_simulatori.scenari is
  'Preset e cache illustrativa. I risultati non sono proiezioni ufficiali.';