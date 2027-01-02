-- DVNS OS: ogni iscritto può collegare il proprio agente (MCP con OAuth 2.1, issue #1132).
-- L'agente legge quello che legge la persona e prepara bozze. Non pubblica, non vota e non decide:
-- la funzione `agente` contiene l'elenco chiuso di ciò che può fare. Richiede 20261227131718_dvns_os.sql.

-- Un collegamento per riga. Codici e chiavi sono impronte: una copia della tabella non apre niente.
create table dvns_os.agenti (
  id uuid primary key default gen_random_uuid(),
  iscritto_id uuid not null references dvns_os.iscritti on delete cascade,
  nome text not null check (char_length(nome) between 1 and 60),
  cliente text not null,
  -- Codice monouso, da scambiare con la prima chiave.
  codice text unique,
  codice_scade timestamptz not null default now() + interval '2 minutes',
  sfida text not null,
  ritorno text not null,
  chiave text unique,
  chiave_scade timestamptz,
  rinnovo text unique,
  creato timestamptz not null default now(),
  usato timestamptz not null default now()
);
create index agenti_iscritto_idx on dvns_os.agenti (iscritto_id);

-- Le chiavi di rinnovo già sostituite. Servono tutte, non solo l'ultima: chi ne copia una può rinnovarla
-- più volte prima che la persona torni a usare il suo agente.
create table dvns_os.rinnovi (
  impronta text primary key,
  agente_id uuid not null references dvns_os.agenti on delete cascade,
  usato timestamptz not null default now()
);
create index rinnovi_agente_idx on dvns_os.rinnovi (agente_id);

create table dvns_os.bozze (
  id integer generated always as identity primary key,
  iscritto_id uuid not null references dvns_os.iscritti on delete cascade,
  agente text not null,
  tipo text not null check (tipo in ('discussione', 'commento', 'issue')),
  discussione_id integer references dvns_os.discussioni on delete cascade,
  padre_id integer references dvns_os.commenti on delete cascade,
  titolo text check (char_length(titolo) <= 140),
  argomento text check (argomento in ('servizi', 'salute', 'trasporti', 'soldi', 'scuola', 'ai', 'sito')),
  testo text not null check (char_length(testo) between 1 and 5000),
  creata timestamptz not null default now(),
  check ((tipo = 'discussione') = (discussione_id is null)),
  check (tipo <> 'discussione' or (titolo is not null and argomento is not null)),
  check (tipo = 'commento' or padre_id is null)
);
create index bozze_iscritto_idx on dvns_os.bozze (iscritto_id);
create index bozze_discussione_idx on dvns_os.bozze (discussione_id);
create index bozze_padre_idx on dvns_os.bozze (padre_id);

alter table dvns_os.agenti enable row level security;
alter table dvns_os.rinnovi enable row level security;
alter table dvns_os.bozze enable row level security;
revoke all on dvns_os.agenti, dvns_os.rinnovi, dvns_os.bozze from public, anon, authenticated, dvns_os_web;

create function dvns_os.pulizia_agenti() returns void
language sql security definer set search_path = '' as $$
  delete from dvns_os.agenti where (chiave is null and codice_scade < now()) or usato < now() - interval '60 days';
  delete from dvns_os.rinnovi where usato < now() - interval '60 days';
  delete from dvns_os.bozze where creata < now() - interval '30 days';
$$;

-- Collegamento --------------------------------------------------------------------------------------

create function dvns_os.autorizza_agente(p_sessione text, p_nome text, p_cliente text, p_codice text, p_sfida text, p_ritorno text) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  perform pg_catalog.pg_advisory_xact_lock(1132, pg_catalog.hashtext(io.id::text));
  perform dvns_os.pulizia_agenti();
  if (select count(*) from dvns_os.agenti where iscritto_id = io.id) >= 10 then raise exception 'limite_agenti'; end if;
  insert into dvns_os.agenti (iscritto_id, nome, cliente, codice, sfida, ritorno)
    values (io.id, p_nome, p_cliente, p_codice, p_sfida, p_ritorno);
end;
$$;

create function dvns_os.scambia_codice(p_codice text, p_cliente text, p_ritorno text, p_sfida text, p_chiave text, p_rinnovo text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update dvns_os.agenti a set codice = null, chiave = p_chiave, chiave_scade = now() + interval '1 hour', rinnovo = p_rinnovo, usato = now()
    from dvns_os.iscritti i where i.id = a.iscritto_id and i.stato = 'attivo'
      and a.codice = p_codice and a.codice_scade > now() and a.cliente = p_cliente and a.ritorno = p_ritorno and a.sfida = p_sfida;
  return found;
end;
$$;

-- Ogni rinnovo cambia tutte e due le chiavi. Quella appena sostituita vale ancora due minuti, perché la
-- risposta può perdersi; se una vecchia ricompare più tardi qualcuno l'ha copiata e il collegamento si chiude.
create function dvns_os.rinnova_agente(p_rinnovo text, p_cliente text, p_chiave text, p_nuovo text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  a dvns_os.agenti%rowtype;
  sostituita timestamptz;
begin
  select * into a from dvns_os.agenti where cliente = p_cliente
    and (rinnovo = p_rinnovo or id = (select agente_id from dvns_os.rinnovi where impronta = p_rinnovo)) for update;
  if not found or a.usato < now() - interval '60 days'
    or not exists (select from dvns_os.iscritti where id = a.iscritto_id and stato = 'attivo') then return false; end if;
  select usato into sostituita from dvns_os.rinnovi where impronta = p_rinnovo;
  if sostituita < now() - interval '2 minutes' then
    delete from dvns_os.agenti where id = a.id;
    return false;
  end if;
  insert into dvns_os.rinnovi (impronta, agente_id) values (a.rinnovo, a.id);
  update dvns_os.agenti set chiave = p_chiave, chiave_scade = now() + interval '1 hour', rinnovo = p_nuovo, usato = now() where id = a.id;
  return true;
end;
$$;

-- Di quale collegamento è la chiave e quando scade, in secondi; null se non apre niente.
create function dvns_os.chiave_valida(p_chiave text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'scade', extract(epoch from a.chiave_scade)::bigint) from dvns_os.agenti a join dvns_os.iscritti i on i.id = a.iscritto_id
  where a.chiave = p_chiave and a.chiave_scade > now() and i.stato = 'attivo';
$$;

create function dvns_os.agenti_di(p_sessione text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'creato', creato, 'usato', usato) order by creato desc)
    from dvns_os.agenti where iscritto_id = io.id and chiave is not null), '[]'::jsonb);
end;
$$;

create function dvns_os.scollega_agente(p_sessione text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.chi(p_sessione);
begin
  if io.id is null then raise exception 'non_entrato'; end if;
  delete from dvns_os.agenti where id = p_id and iscritto_id = io.id;
end;
$$;

-- Bozze ---------------------------------------------------------------------------------------------

create function dvns_os.bozze_di(p_sessione text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'tipo', b.tipo, 'agente', b.agente, 'creata', b.creata,
      'titolo', b.titolo, 'argomento', b.argomento, 'testo', b.testo, 'discussione', b.discussione_id, 'commento', b.padre_id,
      'titoloDiscussione', d.titolo,
      'rispondeA', case when c.stato = 'pubblico' then left(c.testo, 300) end) order by b.id desc)
    from dvns_os.bozze b left join dvns_os.discussioni d on d.id = b.discussione_id left join dvns_os.commenti c on c.id = b.padre_id
    where b.iscritto_id = io.id), '[]'::jsonb);
end;
$$;

create function dvns_os.scarta_bozza(p_sessione text, p_id integer) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  delete from dvns_os.bozze where id = p_id and iscritto_id = io.id;
  if not found then raise exception 'non_trovato'; end if;
end;
$$;

-- Solo una persona entrata dal sito arriva qui. Il testo è quello che ha davanti, anche se l'ha corretto.
-- Limiti, permessi e notifiche sono quelli di sempre: se una funzione rifiuta, la bozza resta.
create function dvns_os.pubblica_bozza(p_sessione text, p_id integer, p_titolo text, p_argomento text, p_testo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.attivo(p_sessione);
  b dvns_os.bozze%rowtype;
  esito jsonb;
begin
  delete from dvns_os.bozze where id = p_id and iscritto_id = io.id returning * into b;
  if not found then raise exception 'non_trovato'; end if;
  if b.tipo = 'discussione' then
    esito := dvns_os.proponi(p_sessione, p_titolo, p_testo, p_argomento, null, null, null, null);
    return jsonb_build_object('discussione', esito -> 'id', 'commento', null, 'avvisa', esito -> 'avvisa');
  elsif b.tipo = 'commento' then
    return jsonb_build_object('discussione', b.discussione_id, 'avvisa', false,
      'commento', dvns_os.commenta(p_sessione, b.discussione_id, b.padre_id, p_testo, null, null, null, null));
  end if;
  esito := dvns_os.richiedi_issue(p_sessione, b.discussione_id, p_testo);
  return jsonb_build_object('discussione', b.discussione_id, 'commento', null, 'avvisa', esito -> 'avvisa');
end;
$$;

create function dvns_os.prepara_bozza(io dvns_os.iscritti, p_agente text, p jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  d dvns_os.discussioni%rowtype;
  nuova integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(1132, pg_catalog.hashtext(io.id::text));
  if (select count(*) from dvns_os.bozze where iscritto_id = io.id) >= 20 then raise exception 'limite_bozze'; end if;
  if p ->> 'tipo' <> 'discussione' then
    select * into d from dvns_os.discussioni where id = (p ->> 'discussione')::integer;
    if not found or d.stato not in ('pubblica', 'in_attesa') then raise exception 'non_trovato'; end if;
    if p ->> 'commento' is not null and not exists (select from dvns_os.commenti
      where id = (p ->> 'commento')::integer and discussione_id = d.id and stato = 'pubblico') then raise exception 'non_trovato'; end if;
    if p ->> 'tipo' = 'issue' then
      if d.stato <> 'pubblica' or d.origine <> 'os' then raise exception 'issue_non_possibile'; end if;
      if d.issue <> 'no' then raise exception 'issue_gia_chiesta'; end if;
    end if;
  end if;
  insert into dvns_os.bozze (iscritto_id, agente, tipo, discussione_id, padre_id, titolo, argomento, testo)
    values (io.id, p_agente, p ->> 'tipo', d.id, (p ->> 'commento')::integer, p ->> 'titolo', p ->> 'argomento', p ->> 'testo')
    returning id into nuova;
  return nuova;
end;
$$;

-- Quello che può fare un agente: niente altro. Per leggere usa le stesse funzioni della persona, con una
-- sessione che nasce e muore in questa transazione, quindi nessuno può vederla o riusarla.
create function dvns_os.agente(p_chiave text, p_cosa text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a dvns_os.agenti%rowtype;
  io dvns_os.iscritti%rowtype;
  s text := 'agente:' || gen_random_uuid();
  esito jsonb;
begin
  select * into a from dvns_os.agenti where chiave = p_chiave and chiave_scade > now();
  if not found then raise exception 'non_entrato'; end if;
  select * into io from dvns_os.iscritti where id = a.iscritto_id;
  if io.stato <> 'attivo' then raise exception 'non_attivo'; end if;
  if a.usato < now() - interval '5 minutes' then update dvns_os.agenti set usato = now() where id = a.id; end if;
  insert into dvns_os.sessioni (impronta, iscritto_id) values (s, io.id);
  case p_cosa
    when 'elenco' then esito := dvns_os.elenco(s, p ->> 'ordine', p ->> 'argomento', p ->> 'cerca',
      case when p ->> 'quali' = 'mie' then io.nome end, case when p ->> 'quali' = 'salvate' then 'salvate' end,
      (p ->> 'limite')::integer, (p ->> 'salta')::integer);
    when 'discussione' then esito := dvns_os.discussione(s, (p ->> 'id')::integer);
    when 'notifiche' then esito := dvns_os.notifiche_di(s);
    when 'bozze' then esito := dvns_os.bozze_di(s);
    when 'prepara' then esito := to_jsonb(dvns_os.prepara_bozza(io, a.nome, p));
    when 'scarta' then perform dvns_os.scarta_bozza(s, (p ->> 'id')::integer);
    else raise exception 'non_valido';
  end case;
  delete from dvns_os.sessioni where impronta = s;
  return esito;
end;
$$;

-- Permessi ------------------------------------------------------------------------------------------

revoke all on all functions in schema dvns_os from public, anon, authenticated;
grant execute on function
  dvns_os.autorizza_agente(text, text, text, text, text, text), dvns_os.scambia_codice(text, text, text, text, text, text),
  dvns_os.rinnova_agente(text, text, text, text), dvns_os.chiave_valida(text), dvns_os.agenti_di(text), dvns_os.scollega_agente(text, uuid),
  dvns_os.bozze_di(text), dvns_os.scarta_bozza(text, integer), dvns_os.pubblica_bozza(text, integer, text, text, text),
  dvns_os.agente(text, text, jsonb)
  to dvns_os_web;

do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    perform cron.schedule('dvns-os-pulizia-agenti', '27 * * * *', 'select dvns_os.pulizia_agenti();');
  end if;
end;
$$;
