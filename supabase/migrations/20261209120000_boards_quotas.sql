-- Quote storage Boards: documento serializzato lato applicazione, rappresentazione jsonb e numero massimo di ricette per utente.
-- Non modifica o cancella righe esistenti; l'advisory lock serializza solo gli INSERT dello stesso owner.

-- Fail closed before installing the trigger if pre-existing data already
-- violates the per-owner invariant. Nothing is deleted: an operator must
-- export/clean those rows explicitly before replaying the migration.
do $$
begin
  if exists (
    select 1
      from boards_private.boards
      group by owner_id
      having count(*) > 20
  ) then
    raise exception 'esistono owner con piu di 20 board: migrazione non applicabile senza bonifica manuale';
  end if;
end $$;

alter table boards_private.boards
  add constraint boards_id_length_check check (char_length(id) <= 80);

alter table boards_private.boards
  add constraint boards_document_storage_check check (octet_length(document::text) <= 786432);

create or replace function boards_private.enforce_boards_quota()
returns trigger
language plpgsql
as $$
declare
  existing_count integer;
begin
  perform pg_advisory_xact_lock(hashtext(new.owner_id)::bigint);

  select count(*)
    into existing_count
    from boards_private.boards
    where owner_id = new.owner_id;

  if existing_count >= 20 then
    raise exception 'quota boards superata: massimo 20 board per utente';
  end if;

  return new;
end;
$$;

drop trigger if exists boards_quota_before_insert on boards_private.boards;
create trigger boards_quota_before_insert
  before insert on boards_private.boards
  for each row execute function boards_private.enforce_boards_quota();
