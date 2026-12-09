-- Quote storage Boards: documento serializzato lato applicazione, rappresentazione jsonb e numero massimo di ricette per utente.
-- Non modifica o cancella righe esistenti; l'advisory lock serializza solo gli INSERT dello stesso owner.
-- I vincoli sono reinstallati in modo ripetibile; i pre-check falliscono con conteggi e messaggi operativi prima della validazione generica.

do $$
declare
  owners_over_quota_count bigint;
  long_id_count bigint;
  oversized_document_count bigint;
begin
  select count(*)
    into owners_over_quota_count
    from (
      select owner_id
        from boards_private.boards
        group by owner_id
        having count(*) > 20
    ) owners_over_quota;
  if owners_over_quota_count > 0 then
    raise exception 'esistono % owner con piu di 20 board: migrazione non applicabile senza bonifica manuale', owners_over_quota_count;
  end if;

  select count(*)
    into long_id_count
    from boards_private.boards
    where char_length(id) > 80;
  if long_id_count > 0 then
    raise exception 'esistono % board con id oltre 80 caratteri: migrazione non applicabile senza bonifica manuale', long_id_count;
  end if;

  select count(*)
    into oversized_document_count
    from boards_private.boards
    where octet_length(document::text) > 786432;
  if oversized_document_count > 0 then
    raise exception 'esistono % documenti board oltre 768 KiB in jsonb: migrazione non applicabile senza bonifica manuale', oversized_document_count;
  end if;
end $$;

alter table boards_private.boards
  drop constraint if exists boards_id_length_check;
alter table boards_private.boards
  add constraint boards_id_length_check check (char_length(id) <= 80);

alter table boards_private.boards
  drop constraint if exists boards_document_storage_check;
alter table boards_private.boards
  add constraint boards_document_storage_check check (octet_length(document::text) <= 786432);

create or replace function boards_private.enforce_boards_quota()
returns trigger
language plpgsql security invoker set search_path = ''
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
