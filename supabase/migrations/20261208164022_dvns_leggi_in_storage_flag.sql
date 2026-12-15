-- Applied in production on 2026-12-08. Added to repo for schema alignment.
alter table dvns_leggi.atti add column if not exists in_storage boolean not null default false;
alter table dvns_leggi.versioni add column if not exists in_storage boolean not null default false;
alter table dvns_leggi.versioni add column if not exists chars int;
