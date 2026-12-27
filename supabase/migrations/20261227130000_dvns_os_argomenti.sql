-- DVNS OS: gli argomenti stanno in una tabella, e chi amministra ne può creare altri dal sito (issue #1132).
-- Richiede 20261227110000_dvns_os_agenti.sql. Icone e colori sono quelli di src/lib/os/icons.ts.
create table dvns_os.argomenti (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 40),
  nome text not null check (char_length(nome) between 2 and 30),
  icona text not null check (icona ~ '^[a-z]{2,20}$'),
  colore text not null check (colore ~ '^#[0-9a-f]{6}$'),
  -- I primi sette servono a smistare le issue che arrivano da GitHub: non si tolgono.
  di_base boolean not null default false,
  ordine integer generated always as identity
);
create unique index argomenti_nome_idx on dvns_os.argomenti (lower(nome));
insert into dvns_os.argomenti (id, nome, icona, colore, di_base) values
  ('servizi', 'Uffici e servizi', 'servizi', '#8ecbff', true),
  ('salute', 'Salute', 'salute', '#ffa596', true),
  ('trasporti', 'Trasporti', 'trasporti', '#ffd166', true),
  ('soldi', 'Soldi pubblici', 'soldi', '#a5dd8c', true),
  ('scuola', 'Scuola', 'scuola', '#ffb770', true),
  ('ai', 'Intelligenza artificiale', 'ai', '#cbb6f7', true),
  ('sito', 'Sito e dati', 'sito', '#f5b3dc', true);

alter table dvns_os.argomenti enable row level security;
revoke all on dvns_os.argomenti from public, anon, authenticated, dvns_os_web;

alter table dvns_os.discussioni drop constraint discussioni_argomento_check,
  add constraint discussioni_argomento_fkey foreign key (argomento) references dvns_os.argomenti;
alter table dvns_os.bozze drop constraint bozze_argomento_check,
  add constraint bozze_argomento_fkey foreign key (argomento) references dvns_os.argomenti;
create index discussioni_argomento_idx on dvns_os.discussioni (argomento);
create index bozze_argomento_idx on dvns_os.bozze (argomento);

create function dvns_os.elenco_argomenti() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'icona', icona, 'colore', colore, 'diBase', di_base) order by ordine) from dvns_os.argomenti;
$$;

create function dvns_os.crea_argomento(p_sessione text, p_id text, p_nome text, p_icona text, p_colore text) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.admin(p_sessione);
begin
  perform pg_catalog.pg_advisory_xact_lock(1132, 3);
  if (select count(*) from dvns_os.argomenti) >= 20 then raise exception 'limite_argomenti'; end if;
  if exists (select from dvns_os.argomenti where id = p_id or lower(nome) = lower(p_nome)) then raise exception 'argomento_esiste'; end if;
  insert into dvns_os.argomenti (id, nome, icona, colore) values (p_id, p_nome, p_icona, p_colore);
  insert into dvns_os.registro (chi, azione, oggetto, motivo) values (io.id, 'Argomento creato', p_nome, 'Da Amministrazione');
end;
$$;

-- Solo se è vuoto: nessuna discussione resta senza argomento.
create function dvns_os.elimina_argomento(p_sessione text, p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.admin(p_sessione);
  tolto text;
begin
  if exists (select from dvns_os.discussioni where argomento = p_id) or exists (select from dvns_os.bozze where argomento = p_id) then
    raise exception 'argomento_usato';
  end if;
  delete from dvns_os.argomenti where id = p_id and not di_base returning nome into tolto;
  if tolto is null then raise exception 'non_trovato'; end if;
  insert into dvns_os.registro (chi, azione, oggetto, motivo) values (io.id, 'Argomento eliminato', tolto, 'Da Amministrazione');
end;
$$;

revoke all on all functions in schema dvns_os from public, anon, authenticated;
grant execute on function dvns_os.elenco_argomenti(), dvns_os.crea_argomento(text, text, text, text, text), dvns_os.elimina_argomento(text, text) to dvns_os_web;
