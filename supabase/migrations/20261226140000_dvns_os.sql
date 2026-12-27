-- DVNS OS: forum collegato alle issue di GitHub (issue #1132).
-- Contiene dati personali (email, richieste di iscrizione) nel progetto Supabase del sito: sta in
-- uno schema separato, con RLS attiva senza policy, e i ruoli che leggono il corpus non vi accedono.
-- Il ruolo del sito non legge né scrive le tabelle: può solo eseguire le funzioni in fondo, che
-- controllano da sole sessione, stato dell'iscrizione e limiti.
create schema if not exists dvns_os;
revoke all on schema dvns_os from public, anon, authenticated;

-- Senza login né password: si abilitano a mano, fuori dal repository, quando si collega il sito.
do $$
begin
  if not exists (select from pg_roles where rolname = 'dvns_os_web') then
    create role dvns_os_web nologin noinherit connection limit 15;
  end if;
end;
$$;
-- Supabase scrive nei log, con i parametri, le query sopra i 10 secondi: qui i parametri sono email e testi.
alter role dvns_os_web set statement_timeout = '8s';
alter role dvns_os_web set idle_in_transaction_session_timeout = '15s';

-- Tabelle -----------------------------------------------------------------------------------------

create table dvns_os.iscritti (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome ~ '^[[:alnum:]][[:alnum:] ._''-]{0,28}[[:alnum:].]$'),
  email text not null unique check (email = lower(email) and char_length(email) between 6 and 254),
  motivo text not null check (char_length(motivo) between 1 and 500),
  -- Versione dell'informativa mostrata al momento del consenso.
  informativa text not null check (informativa ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  stato text not null default 'in_attesa' check (stato in ('in_attesa', 'attivo', 'rifiutato', 'sospeso')),
  ruolo text not null default 'iscritto' check (ruolo in ('iscritto', 'admin')),
  bio text not null default '' check (char_length(bio) <= 160),
  avatar smallint[] not null default '{1,0,1,0,0,0}' check (cardinality(avatar) = 6 and 0 <= all (avatar) and 9 >= all (avatar)),
  creato timestamptz not null default now(),
  deciso_il timestamptz
);
create unique index iscritti_nome_idx on dvns_os.iscritti (lower(nome));

-- Un codice via email serve sia a iscriversi (nome presente) sia a entrare.
create table dvns_os.codici (
  id uuid primary key,
  email text not null,
  impronta text,
  nome text,
  motivo text,
  informativa text,
  avatar smallint[],
  tentativi smallint not null default 0,
  creato timestamptz not null default now(),
  scade timestamptz not null default now() + interval '15 minutes'
);
create index codici_email_idx on dvns_os.codici (email, creato);
create index codici_creato_idx on dvns_os.codici (creato);

create table dvns_os.sessioni (
  impronta text primary key,
  iscritto_id uuid not null references dvns_os.iscritti on delete cascade,
  creato timestamptz not null default now(),
  scade timestamptz not null default now() + interval '60 days'
);
create index sessioni_iscritto_idx on dvns_os.sessioni (iscritto_id);

create table dvns_os.immagini (
  id uuid primary key default gen_random_uuid(),
  iscritto_id uuid references dvns_os.iscritti on delete set null,
  contenuto bytea not null check (octet_length(contenuto) between 100 and 800000),
  larghezza integer not null check (larghezza between 1 and 4000),
  altezza integer not null check (altezza between 1 and 4000),
  descrizione text not null default '' check (char_length(descrizione) <= 200),
  creata timestamptz not null default now()
);

create table dvns_os.discussioni (
  id integer generated always as identity primary key,
  titolo text not null check (char_length(titolo) between 1 and 300),
  testo text not null check (char_length(testo) <= 70000),
  argomento text not null check (argomento in ('servizi', 'salute', 'trasporti', 'soldi', 'scuola', 'ai', 'sito')),
  immagine_id uuid references dvns_os.immagini on delete set null,
  autore_id uuid references dvns_os.iscritti on delete set null,
  origine text not null check (origine in ('os', 'github')),
  stato text not null check (stato in ('in_attesa', 'pubblica', 'non_approvata', 'rimossa', 'eliminata')),
  motivo text,
  deciso_da uuid references dvns_os.iscritti on delete set null,
  deciso_il timestamptz,
  creata timestamptz not null default now(),
  voti integer not null default 0,
  commenti integer not null default 0,
  -- Una discussione resta qui finché qualcuno non chiede una issue e chi amministra non la approva.
  issue text not null default 'no' check (issue in ('no', 'richiesta', 'approvata')),
  issue_da uuid references dvns_os.iscritti on delete set null,
  -- Cosa bisogna fare, secondo chi la chiede. La legge solo chi decide e si cancella con la decisione.
  issue_cosa text check (char_length(issue_cosa) between 5 and 500),
  issue_decisa_il timestamptz,
  gh_numero integer unique,
  gh_autore text,
  gh_autore_id bigint,
  gh_aperta boolean not null default true,
  gh_tolta boolean not null default false,
  gh_tentativi smallint not null default 0,
  gh_prossimo timestamptz not null default now(),
  gh_errore text,
  -- Ogni rifiuto o rimozione ha una data e un motivo.
  constraint discussioni_decisione_motivata check (
    stato not in ('non_approvata', 'rimossa') or coalesce(char_length(btrim(motivo)) >= 5 and deciso_il is not null, false))
);
create index discussioni_elenco_idx on dvns_os.discussioni (stato, creata desc);
create index discussioni_autore_idx on dvns_os.discussioni (autore_id);
create index discussioni_gh_autore_idx on dvns_os.discussioni (gh_autore_id);
create index discussioni_issue_da_idx on dvns_os.discussioni (issue_da);

create table dvns_os.commenti (
  id integer generated always as identity primary key,
  discussione_id integer not null references dvns_os.discussioni on delete cascade,
  padre_id integer references dvns_os.commenti on delete set null,
  testo text not null check (char_length(testo) <= 70000),
  immagine_id uuid references dvns_os.immagini on delete set null,
  autore_id uuid references dvns_os.iscritti on delete set null,
  origine text not null check (origine in ('os', 'github')),
  stato text not null default 'pubblico' check (stato in ('pubblico', 'rimosso', 'eliminato')),
  creato timestamptz not null default now(),
  voti integer not null default 0,
  gh_id bigint unique,
  gh_autore text,
  gh_autore_id bigint,
  gh_tolto boolean not null default false,
  gh_tentativi smallint not null default 0,
  gh_prossimo timestamptz not null default now(),
  gh_errore text
);
create index commenti_discussione_idx on dvns_os.commenti (discussione_id, id);
create index commenti_padre_idx on dvns_os.commenti (padre_id);
create index commenti_autore_idx on dvns_os.commenti (autore_id);
create index commenti_gh_autore_idx on dvns_os.commenti (gh_autore_id);

create table dvns_os.voti (
  iscritto_id uuid not null references dvns_os.iscritti on delete cascade,
  tipo text not null check (tipo in ('discussione', 'commento')),
  oggetto_id integer not null,
  valore smallint not null check (valore in (-1, 1)),
  creato timestamptz not null default now(),
  primary key (iscritto_id, tipo, oggetto_id)
);

create table dvns_os.salvate (
  iscritto_id uuid not null references dvns_os.iscritti on delete cascade,
  discussione_id integer not null references dvns_os.discussioni on delete cascade,
  creata timestamptz not null default now(),
  primary key (iscritto_id, discussione_id)
);
create index salvate_discussione_idx on dvns_os.salvate (discussione_id);

create table dvns_os.segnalazioni (
  id integer generated always as identity primary key,
  iscritto_id uuid references dvns_os.iscritti on delete cascade,
  tipo text not null check (tipo in ('discussione', 'commento')),
  oggetto_id integer not null,
  motivo text not null check (motivo in ('spam', 'pubblicita', 'crypto', 'truffa', 'propaganda', 'insulti', 'dati_personali', 'fuori_tema', 'altro')),
  creata timestamptz not null default now(),
  chiusa timestamptz,
  unique (iscritto_id, tipo, oggetto_id)
);
create index segnalazioni_aperte_idx on dvns_os.segnalazioni (creata) where chiusa is null;

create table dvns_os.notifiche (
  id integer generated always as identity primary key,
  iscritto_id uuid not null references dvns_os.iscritti on delete cascade,
  tipo text not null check (tipo in ('commento', 'risposta', 'approvata', 'non_approvata', 'rimossa', 'issue_approvata', 'issue_non_approvata')),
  discussione_id integer not null references dvns_os.discussioni on delete cascade,
  commento_id integer references dvns_os.commenti on delete cascade,
  da text,
  nota text,
  creata timestamptz not null default now(),
  letta boolean not null default false
);
create index notifiche_iscritto_idx on dvns_os.notifiche (iscritto_id, id desc);
create index notifiche_discussione_idx on dvns_os.notifiche (discussione_id);
create index notifiche_commento_idx on dvns_os.notifiche (commento_id);

create table dvns_os.feedback (
  id integer generated always as identity primary key,
  iscritto_id uuid references dvns_os.iscritti on delete set null,
  testo text not null check (char_length(testo) between 10 and 2000),
  email text check (char_length(email) <= 254),
  creato timestamptz not null default now()
);

-- Chi ha deciso cosa, quando e perché. Non contiene email.
create table dvns_os.registro (
  id integer generated always as identity primary key,
  chi uuid references dvns_os.iscritti on delete set null,
  azione text not null,
  oggetto text not null,
  -- Serve a togliere il titolo da qui quando chi l'ha scritto lo cancella.
  discussione_id integer references dvns_os.discussioni on delete set null,
  motivo text not null check (char_length(btrim(motivo)) >= 5),
  quando timestamptz not null default now()
);
create index registro_discussione_idx on dvns_os.registro (discussione_id);

create table dvns_os.avvisi (chiave text primary key, ultimo timestamptz not null);

do $$
declare t text;
begin
  foreach t in array array['iscritti', 'codici', 'sessioni', 'immagini', 'discussioni', 'commenti',
    'voti', 'salvate', 'segnalazioni', 'notifiche', 'feedback', 'registro', 'avvisi'] loop
    execute format('alter table dvns_os.%I enable row level security', t);
    execute format('revoke all on dvns_os.%I from public, anon, authenticated, dvns_os_web', t);
  end loop;
end;
$$;

-- Funzioni interne ----------------------------------------------------------------------------------
-- Gli errori previsti hanno codice P0001 e una parola che il sito traduce in una frase.

create function dvns_os.chi(p_sessione text) returns dvns_os.iscritti
language sql stable security definer set search_path = '' as $$
  select i.* from dvns_os.sessioni s join dvns_os.iscritti i on i.id = s.iscritto_id
  where s.impronta = p_sessione and s.scade > now();
$$;

create function dvns_os.attivo(p_sessione text) returns dvns_os.iscritti
language plpgsql stable security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.chi(p_sessione);
begin
  if io.id is null then raise exception 'non_entrato'; end if;
  if io.stato <> 'attivo' then raise exception 'non_attivo'; end if;
  return io;
end;
$$;

create function dvns_os.admin(p_sessione text) returns dvns_os.iscritti
language plpgsql stable security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  if io.ruolo <> 'admin' then raise exception 'non_admin'; end if;
  return io;
end;
$$;

-- Vero una volta ogni tre ore: chi approva riceve un avviso, non uno per ogni richiesta.
create function dvns_os.avvisa(p_chiave text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into dvns_os.avvisi as a (chiave, ultimo) values (p_chiave, now())
    on conflict (chiave) do update set ultimo = now() where a.ultimo < now() - interval '3 hours';
  return found;
end;
$$;

create function dvns_os.vede(d dvns_os.discussioni, io dvns_os.iscritti) returns boolean
language sql immutable set search_path = '' as $$
  select d.stato = 'pubblica'
    or coalesce(io.stato = 'attivo' and d.stato = 'in_attesa', false)
    or coalesce(d.autore_id = io.id and d.stato <> 'eliminata', false);
$$;

create function dvns_os.autore(p_id uuid, p_gh text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('nome', nome, 'avatar', to_jsonb(avatar), 'github', null) from dvns_os.iscritti where id = p_id),
    case when p_gh is not null then jsonb_build_object('nome', p_gh, 'avatar', null, 'github', p_gh) end);
$$;

create function dvns_os.scheda(d dvns_os.discussioni, io dvns_os.iscritti) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'titolo', d.titolo, 'testo', d.testo, 'argomento', d.argomento, 'stato', d.stato, 'origine', d.origine,
    'motivo', case when d.autore_id = io.id then d.motivo end,
    'creata', d.creata, 'voti', d.voti, 'commenti', d.commenti, 'numero', d.gh_numero, 'aperta', d.gh_aperta, 'issue', d.issue,
    'autore', dvns_os.autore(d.autore_id, d.gh_autore), 'mia', coalesce(d.autore_id = io.id, false),
    'immagine', (select jsonb_build_object('id', m.id, 'larghezza', m.larghezza, 'altezza', m.altezza, 'descrizione', m.descrizione)
      from dvns_os.immagini m where m.id = d.immagine_id),
    'mioVoto', coalesce((select valore from dvns_os.voti v where v.iscritto_id = io.id and v.tipo = 'discussione' and v.oggetto_id = d.id), 0),
    'salvata', exists (select from dvns_os.salvate s where s.iscritto_id = io.id and s.discussione_id = d.id));
$$;

create function dvns_os.scheda_commento(c dvns_os.commenti, io dvns_os.iscritti) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'padre', c.padre_id, 'discussione', c.discussione_id, 'origine', c.origine, 'stato', c.stato, 'creato', c.creato,
    'testo', case when c.stato = 'pubblico' then c.testo else '' end, 'voti', c.voti,
    'autore', case when c.stato = 'pubblico' then dvns_os.autore(c.autore_id, c.gh_autore) end,
    'mio', coalesce(c.autore_id = io.id, false),
    'immagine', case when c.stato = 'pubblico' then (
      select jsonb_build_object('id', m.id, 'larghezza', m.larghezza, 'altezza', m.altezza, 'descrizione', m.descrizione)
      from dvns_os.immagini m where m.id = c.immagine_id) end,
    'mioVoto', coalesce((select valore from dvns_os.voti v where v.iscritto_id = io.id and v.tipo = 'commento' and v.oggetto_id = c.id), 0));
$$;

create function dvns_os.aggiungi_immagine(io uuid, p_contenuto bytea, p_larghezza integer, p_altezza integer, p_descrizione text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare nuova uuid;
begin
  if p_contenuto is null then return null; end if;
  if (select count(*) from dvns_os.immagini where iscritto_id = io and creata > now() - interval '1 day') >= 20 then
    raise exception 'limite_immagini';
  end if;
  insert into dvns_os.immagini (iscritto_id, contenuto, larghezza, altezza, descrizione)
    values (io, p_contenuto, p_larghezza, p_altezza, coalesce(p_descrizione, '')) returning id into nuova;
  return nuova;
end;
$$;

-- Toglie davvero testo e immagine: resta solo il segnaposto che tiene insieme le risposte.
create function dvns_os.svuota(p_tipo text, p_id integer, p_stato text, p_motivo text, p_chi uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  figura uuid;
  ospite integer;
begin
  if p_tipo = 'discussione' then
    select immagine_id into figura from dvns_os.discussioni where id = p_id;
    update dvns_os.discussioni set stato = p_stato, motivo = p_motivo, deciso_da = p_chi, deciso_il = now(),
      titolo = 'Discussione rimossa', testo = '', immagine_id = null, issue_cosa = null,
      issue = case when issue = 'richiesta' then 'no' else issue end, gh_tentativi = 0, gh_prossimo = now()
      where id = p_id;
  else
    select immagine_id, discussione_id into figura, ospite from dvns_os.commenti where id = p_id;
    update dvns_os.commenti set stato = p_stato, testo = '', immagine_id = null, gh_tentativi = 0, gh_prossimo = now() where id = p_id;
    update dvns_os.discussioni d set commenti = (
      select count(*) from dvns_os.commenti c where c.discussione_id = d.id and c.stato = 'pubblico') where d.id = ospite;
  end if;
  if p_stato = 'eliminata' then
    update dvns_os.registro set oggetto = 'Discussione eliminata' where discussione_id = p_id;
  end if;
  delete from dvns_os.immagini where id = figura;
  update dvns_os.segnalazioni set chiusa = now() where tipo = p_tipo and oggetto_id = p_id and chiusa is null;
end;
$$;

-- Il registro conserva la decisione, non il nome di chi non è più iscritto.
create function dvns_os.dimentica_nome(p_nome text) returns void
language sql security definer set search_path = '' as $$
  update dvns_os.registro set oggetto = 'Account cancellato'
    where lower(oggetto) = lower(p_nome) and (azione like 'Iscrizione %' or azione like 'Account %');
$$;

create function dvns_os.pulizia() returns void
language sql security definer set search_path = '' as $$
  -- Un'email mai confermata può essere di un'altra persona: non resta più di un giorno.
  delete from dvns_os.codici where creato < now() - interval '1 day';
  delete from dvns_os.sessioni where scade < now();
  delete from dvns_os.notifiche where creata < now() - interval '90 days';
  -- Chi non è stato accettato: i dati restano 30 giorni dopo la decisione.
  select dvns_os.dimentica_nome(nome) from dvns_os.iscritti where stato = 'rifiutato' and deciso_il < now() - interval '30 days';
  delete from dvns_os.iscritti where stato = 'rifiutato' and deciso_il < now() - interval '30 days';
  delete from dvns_os.feedback where creato < now() - interval '1 year';
$$;

-- Accesso -------------------------------------------------------------------------------------------

-- 'codice', 'sconosciuta' (nessun account: il sito lo scrive solo nell'email), 'nome_occupato', 'limite'.
create function dvns_os.richiedi_codice(p_id uuid, p_impronta text, p_email text, p_nome text, p_motivo text, p_informativa text, p_avatar smallint[]) returns text
language plpgsql security definer set search_path = '' set lock_timeout = '1500ms' as $$
declare esiste boolean;
begin
  -- Un invio alla volta: senza il blocco, richieste simultanee supererebbero i tetti.
  perform pg_catalog.pg_advisory_xact_lock(1132, 1);
  perform dvns_os.pulizia();
  if (select count(*) from dvns_os.codici where creato > now() - interval '1 hour') >= 300
    or (select count(*) from dvns_os.codici where email = p_email and creato > now() - interval '1 hour') >= 4 then
    return 'limite';
  end if;
  esiste := exists (select from dvns_os.iscritti where email = p_email);
  -- Vale anche per un'email già iscritta: una risposta diversa direbbe a chiunque chi ha un account.
  if p_nome is not null and (exists (select from dvns_os.iscritti where lower(nome) = lower(p_nome))
      -- Nessuno si presenta con il nome di chi scrive da GitHub.
      or exists (select from dvns_os.discussioni where lower(gh_autore) = lower(p_nome))
      or exists (select from dvns_os.commenti where lower(gh_autore) = lower(p_nome))) then
    return 'nome_occupato';
  end if;
  if p_nome is null and not esiste then
    insert into dvns_os.codici (id, email) values (p_id, p_email);
    return 'sconosciuta';
  end if;
  insert into dvns_os.codici (id, email, impronta, nome, motivo, informativa, avatar)
    values (p_id, p_email, p_impronta, p_nome, p_motivo, p_informativa, p_avatar);
  return 'codice';
end;
$$;

-- esito: 'entrato', 'codice_errato', 'scaduto' (anche per un id sconosciuto), 'nome_occupato'.
create function dvns_os.conferma_codice(p_id uuid, p_impronta text, p_sessione text, p_email_admin text) returns jsonb
language plpgsql security definer set search_path = '' set lock_timeout = '1500ms' as $$
declare
  c dvns_os.codici%rowtype;
  io dvns_os.iscritti%rowtype;
  nuovo boolean := false;
begin
  select * into c from dvns_os.codici where id = p_id for update;
  if not found or c.impronta is null or c.scade < now() or c.tentativi >= 5 then
    return jsonb_build_object('esito', 'scaduto');
  end if;
  if c.impronta is distinct from p_impronta then
    update dvns_os.codici set tentativi = tentativi + 1 where id = p_id;
    return jsonb_build_object('esito', 'codice_errato');
  end if;
  select * into io from dvns_os.iscritti where email = c.email;
  if not found then
    if c.nome is null then return jsonb_build_object('esito', 'scaduto'); end if;
    begin
      insert into dvns_os.iscritti (nome, email, motivo, informativa, avatar, stato, ruolo, deciso_il)
        values (c.nome, c.email, c.motivo, c.informativa, coalesce(c.avatar, '{1,0,1,0,0,0}'),
          case when c.email = p_email_admin then 'attivo' else 'in_attesa' end,
          case when c.email = p_email_admin then 'admin' else 'iscritto' end,
          case when c.email = p_email_admin then now() end)
        returning * into io;
    exception when unique_violation then
      return jsonb_build_object('esito', 'nome_occupato');
    end;
    nuovo := io.stato = 'in_attesa';
  end if;
  update dvns_os.codici set impronta = null, nome = null, motivo = null where id = p_id;
  insert into dvns_os.sessioni (impronta, iscritto_id) values (p_sessione, io.id);
  return jsonb_build_object('esito', 'entrato', 'stato', io.stato, 'avvisa', nuovo and dvns_os.avvisa('approvazioni'));
end;
$$;

create function dvns_os.sessione(p_sessione text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.chi(p_sessione);
begin
  if io.id is null then return null; end if;
  return jsonb_build_object('nome', io.nome, 'stato', io.stato, 'ruolo', io.ruolo, 'bio', io.bio, 'avatar', to_jsonb(io.avatar),
    'notifiche', (select count(*) from dvns_os.notifiche n where n.iscritto_id = io.id and not n.letta),
    'daDecidere', case when io.ruolo = 'admin' and io.stato = 'attivo' then
      (select count(*) from dvns_os.iscritti where stato = 'in_attesa')
      + (select count(*) from dvns_os.discussioni where stato = 'in_attesa')
      + (select count(*) from dvns_os.discussioni where issue = 'richiesta')
      + (select count(distinct (tipo, oggetto_id)) from dvns_os.segnalazioni where chiusa is null) else 0 end);
end;
$$;

create function dvns_os.esci(p_sessione text) returns void
language sql security definer set search_path = '' as $$
  delete from dvns_os.sessioni where impronta = p_sessione;
$$;

create function dvns_os.elimina_account(p_sessione text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.chi(p_sessione);
  r record;
begin
  if io.id is null then raise exception 'non_entrato'; end if;
  if io.ruolo = 'admin' then raise exception 'admin_resta'; end if;
  for r in select id from dvns_os.commenti where autore_id = io.id and origine = 'os' and stato = 'pubblico' loop
    perform dvns_os.svuota('commento', r.id, 'eliminato', null, null);
  end loop;
  for r in select id from dvns_os.discussioni where autore_id = io.id and origine = 'os' and stato in ('in_attesa', 'pubblica', 'non_approvata') loop
    perform dvns_os.svuota('discussione', r.id, 'eliminata', null, null);
  end loop;
  update dvns_os.discussioni set issue = 'no', issue_cosa = null where issue_da = io.id and issue = 'richiesta';
  -- I voti dati spariscono anche dai totali.
  update dvns_os.discussioni d set voti = d.voti - v.valore from dvns_os.voti v
    where v.iscritto_id = io.id and v.tipo = 'discussione' and v.oggetto_id = d.id;
  update dvns_os.commenti c set voti = c.voti - v.valore from dvns_os.voti v
    where v.iscritto_id = io.id and v.tipo = 'commento' and v.oggetto_id = c.id;
  update dvns_os.notifiche set da = null where da = io.nome;
  perform dvns_os.dimentica_nome(io.nome);
  -- Anche i titoli delle discussioni già rimosse da chi amministra.
  update dvns_os.registro set oggetto = 'Discussione eliminata'
    where discussione_id in (select id from dvns_os.discussioni where autore_id = io.id and origine = 'os');
  delete from dvns_os.feedback where iscritto_id = io.id;
  delete from dvns_os.codici where email = io.email;
  delete from dvns_os.iscritti where id = io.id;
end;
$$;

create function dvns_os.aggiorna_profilo(p_sessione text, p_bio text, p_avatar smallint[]) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  update dvns_os.iscritti set bio = p_bio, avatar = p_avatar where id = io.id;
end;
$$;

-- Lettura -------------------------------------------------------------------------------------------

create function dvns_os.elenco(p_sessione text, p_ordine text, p_argomento text, p_cerca text, p_autore text, p_solo text,
  p_limite integer, p_salta integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.chi(p_sessione);
  cerca text := '%' || replace(replace(replace(p_cerca, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  di uuid := (select id from dvns_os.iscritti where lower(nome) = lower(p_autore) and stato in ('attivo', 'sospeso'));
begin
  return coalesce((
    select jsonb_agg(dvns_os.scheda(x.d, io) || jsonb_build_object('testo', left((x.d).testo, 600)) order by x.n)
    from (
      select d, row_number() over (order by
        case p_ordine
          when 'votate' then d.voti::double precision
          when 'evidenza' then (d.voti + 3 * d.commenti + 1)
            / power(greatest(extract(epoch from now() - d.creata), 0)::double precision / 3600 + 30, 0.6)
          else 0 end desc, d.creata desc, d.id desc) as n
      from dvns_os.discussioni d
      where dvns_os.vede(d, io)
        and (p_argomento is null or d.argomento = p_argomento)
        and (p_cerca is null or d.titolo ilike cerca or d.testo ilike cerca)
        and (p_autore is null or (di is not null and d.autore_id = di)
          or (di is null and d.autore_id is null and lower(d.gh_autore) = lower(p_autore)))
        and (p_solo is distinct from 'salvate' or exists (
          select from dvns_os.salvate s where s.iscritto_id = io.id and s.discussione_id = d.id))
        and (p_solo is distinct from 'votate' or exists (
          select from dvns_os.voti v where v.iscritto_id = io.id and v.tipo = 'discussione' and v.oggetto_id = d.id))
      order by n limit least(p_limite, 51) offset least(p_salta, 5000)
    ) x), '[]'::jsonb);
end;
$$;

create function dvns_os.discussione(p_sessione text, p_id integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.chi(p_sessione);
  d dvns_os.discussioni%rowtype;
begin
  select * into d from dvns_os.discussioni where id = p_id;
  if not found or not dvns_os.vede(d, io) then return null; end if;
  return dvns_os.scheda(d, io) || jsonb_build_object('elenco', coalesce((
    select jsonb_agg(dvns_os.scheda_commento(c, io) order by (c).id)
    from (select c from dvns_os.commenti c where c.discussione_id = d.id order by c.id limit 1000) x), '[]'::jsonb));
end;
$$;

create function dvns_os.commenti_di(p_sessione text, p_autore text, p_solo text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.chi(p_sessione);
  di uuid := (select id from dvns_os.iscritti where lower(nome) = lower(p_autore) and stato in ('attivo', 'sospeso'));
begin
  return coalesce((
    select jsonb_agg(dvns_os.scheda_commento(x.c, io) || jsonb_build_object('titolo', x.titolo) order by (x.c).id desc)
    from (
      select c, d.titolo from dvns_os.commenti c join dvns_os.discussioni d on d.id = c.discussione_id
      where c.stato = 'pubblico' and dvns_os.vede(d, io)
        and (p_autore is null or (di is not null and c.autore_id = di)
          or (di is null and c.autore_id is null and lower(c.gh_autore) = lower(p_autore)))
        and (p_solo is distinct from 'votate' or exists (
          select from dvns_os.voti v where v.iscritto_id = io.id and v.tipo = 'commento' and v.oggetto_id = c.id))
        and (p_autore is not null or p_solo = 'votate')
      order by c.id desc limit 50
    ) x), '[]'::jsonb);
end;
$$;

create function dvns_os.profilo(p_nome text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u dvns_os.iscritti%rowtype;
  gh text;
begin
  select * into u from dvns_os.iscritti where lower(nome) = lower(p_nome) and stato in ('attivo', 'sospeso');
  if found then
    return jsonb_build_object('nome', u.nome, 'bio', u.bio, 'avatar', to_jsonb(u.avatar), 'daQuando', u.creato, 'github', null,
      'punti', coalesce((select sum(voti) from dvns_os.discussioni where autore_id = u.id and stato = 'pubblica'), 0)
        + coalesce((select sum(voti) from dvns_os.commenti where autore_id = u.id and stato = 'pubblico'), 0));
  end if;
  select d.gh_autore into gh from dvns_os.discussioni d
    where lower(d.gh_autore) = lower(p_nome) and d.autore_id is null and d.stato = 'pubblica' limit 1;
  if gh is null then
    select c.gh_autore into gh from dvns_os.commenti c join dvns_os.discussioni d on d.id = c.discussione_id
      where lower(c.gh_autore) = lower(p_nome) and c.autore_id is null and c.stato = 'pubblico' and d.stato = 'pubblica' limit 1;
  end if;
  if gh is null then return null; end if;
  return jsonb_build_object('nome', gh, 'bio', '', 'avatar', null, 'daQuando', null, 'github', gh, 'punti', null);
end;
$$;

-- pubblica = può stare in una cache condivisa.
create function dvns_os.immagine(p_sessione text, p_id uuid) returns table (contenuto bytea, pubblica boolean)
language plpgsql stable security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.chi(p_sessione);
begin
  return query
    select m.contenuto, d.stato = 'pubblica' from dvns_os.immagini m
    join lateral (
      select d.* from dvns_os.discussioni d where d.immagine_id = m.id
      union all
      select d.* from dvns_os.commenti c join dvns_os.discussioni d on d.id = c.discussione_id
        where c.immagine_id = m.id and c.stato = 'pubblico'
    ) d on true
    where m.id = p_id and (d.stato = 'pubblica' or (d.stato = 'in_attesa' and io.stato = 'attivo') or d.autore_id = io.id)
    limit 1;
end;
$$;

-- Partecipazione ------------------------------------------------------------------------------------

create function dvns_os.proponi(p_sessione text, p_titolo text, p_testo text, p_argomento text,
  p_immagine bytea, p_larghezza integer, p_altezza integer, p_descrizione text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.attivo(p_sessione);
  nuova integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(1132, pg_catalog.hashtext(io.id::text));
  if (select count(*) from dvns_os.discussioni where autore_id = io.id and origine = 'os' and creata > now() - interval '1 day') >= 5 then
    raise exception 'limite_discussioni';
  end if;
  insert into dvns_os.discussioni (titolo, testo, argomento, autore_id, origine, stato, immagine_id)
    values (p_titolo, p_testo, p_argomento, io.id, 'os', 'in_attesa',
      dvns_os.aggiungi_immagine(io.id, p_immagine, p_larghezza, p_altezza, p_descrizione))
    returning id into nuova;
  return jsonb_build_object('id', nuova, 'avvisa', io.ruolo <> 'admin' and dvns_os.avvisa('approvazioni'));
end;
$$;

create function dvns_os.commenta(p_sessione text, p_discussione integer, p_padre integer, p_testo text,
  p_immagine bytea, p_larghezza integer, p_altezza integer, p_descrizione text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.attivo(p_sessione);
  d dvns_os.discussioni%rowtype;
  padre dvns_os.commenti%rowtype;
  nuovo integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(1132, pg_catalog.hashtext(io.id::text));
  select * into d from dvns_os.discussioni where id = p_discussione for update;
  if not found or d.stato not in ('pubblica', 'in_attesa') then raise exception 'non_trovato'; end if;
  if p_padre is not null then
    select * into padre from dvns_os.commenti where id = p_padre and discussione_id = d.id and stato = 'pubblico';
    if not found then raise exception 'non_trovato'; end if;
  end if;
  if (select count(*) from dvns_os.commenti where autore_id = io.id and origine = 'os' and creato > now() - interval '1 hour') >= 20 then
    raise exception 'limite_commenti';
  end if;
  insert into dvns_os.commenti (discussione_id, padre_id, testo, autore_id, origine, immagine_id)
    values (d.id, p_padre, p_testo, io.id, 'os', dvns_os.aggiungi_immagine(io.id, p_immagine, p_larghezza, p_altezza, p_descrizione))
    returning id into nuovo;
  update dvns_os.discussioni set commenti = commenti + 1 where id = d.id;
  if padre.autore_id is not null and padre.autore_id <> io.id then
    insert into dvns_os.notifiche (iscritto_id, tipo, discussione_id, commento_id, da) values (padre.autore_id, 'risposta', d.id, nuovo, io.nome);
  end if;
  if d.autore_id is not null and d.autore_id <> io.id and d.autore_id is distinct from padre.autore_id then
    insert into dvns_os.notifiche (iscritto_id, tipo, discussione_id, commento_id, da) values (d.autore_id, 'commento', d.id, nuovo, io.nome);
  end if;
  return nuovo;
end;
$$;

-- 0 toglie il voto. Nessuno vota i propri testi.
create function dvns_os.vota(p_sessione text, p_tipo text, p_id integer, p_valore integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.attivo(p_sessione);
  prima integer;
  di uuid;
  totale integer;
begin
  if p_valore not in (-1, 0, 1) then raise exception 'non_valido'; end if;
  -- La riga votata resta bloccata: due voti insieme non si perdono nel totale.
  if p_tipo = 'discussione' then
    select autore_id into di from dvns_os.discussioni where id = p_id and stato in ('pubblica', 'in_attesa') for update;
  elsif p_tipo = 'commento' then
    select c.autore_id into di from dvns_os.commenti c join dvns_os.discussioni d on d.id = c.discussione_id
      where c.id = p_id and c.stato = 'pubblico' and d.stato in ('pubblica', 'in_attesa') for update of c;
  else raise exception 'non_valido';
  end if;
  if not found then raise exception 'non_trovato'; end if;
  if di = io.id then raise exception 'voto_proprio'; end if;
  prima := coalesce((select valore from dvns_os.voti where iscritto_id = io.id and tipo = p_tipo and oggetto_id = p_id), 0);
  if p_valore = 0 then
    delete from dvns_os.voti where iscritto_id = io.id and tipo = p_tipo and oggetto_id = p_id;
  else
    insert into dvns_os.voti (iscritto_id, tipo, oggetto_id, valore) values (io.id, p_tipo, p_id, p_valore)
      on conflict (iscritto_id, tipo, oggetto_id) do update set valore = excluded.valore;
  end if;
  if p_tipo = 'discussione' then
    update dvns_os.discussioni set voti = voti + p_valore - prima where id = p_id returning voti into totale;
  else
    update dvns_os.commenti set voti = voti + p_valore - prima where id = p_id returning voti into totale;
  end if;
  return totale;
end;
$$;

create function dvns_os.salva(p_sessione text, p_id integer, p_salva boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  if p_salva then
    insert into dvns_os.salvate (iscritto_id, discussione_id)
      select io.id, id from dvns_os.discussioni where id = p_id and stato in ('pubblica', 'in_attesa')
      on conflict do nothing;
  else
    delete from dvns_os.salvate where iscritto_id = io.id and discussione_id = p_id;
  end if;
end;
$$;

create function dvns_os.segnala(p_sessione text, p_tipo text, p_id integer, p_motivo text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  if (select count(*) from dvns_os.segnalazioni where iscritto_id = io.id and creata > now() - interval '1 day') >= 20 then
    raise exception 'limite_segnalazioni';
  end if;
  if not ((p_tipo = 'discussione' and exists (select from dvns_os.discussioni where id = p_id and stato in ('pubblica', 'in_attesa')))
    or (p_tipo = 'commento' and exists (select from dvns_os.commenti where id = p_id and stato = 'pubblico'))) then
    raise exception 'non_trovato';
  end if;
  insert into dvns_os.segnalazioni (iscritto_id, tipo, oggetto_id, motivo) values (io.id, p_tipo, p_id, p_motivo) on conflict do nothing;
  return found and dvns_os.avvisa('segnalazioni');
end;
$$;

create function dvns_os.elimina(p_sessione text, p_tipo text, p_id integer) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.chi(p_sessione);
begin
  if io.id is null then raise exception 'non_entrato'; end if;
  -- Quello che nasce su GitHub si cancella lì, e poi sparisce anche qui.
  if p_tipo = 'discussione' and exists (select from dvns_os.discussioni where id = p_id and autore_id = io.id and origine = 'os'
      and stato in ('in_attesa', 'pubblica', 'non_approvata')) then
    perform dvns_os.svuota('discussione', p_id, 'eliminata', null, null);
  elsif p_tipo = 'commento' and exists (select from dvns_os.commenti where id = p_id and autore_id = io.id and origine = 'os' and stato = 'pubblico') then
    perform dvns_os.svuota('commento', p_id, 'eliminato', null, null);
  else raise exception 'non_trovato';
  end if;
end;
$$;

create function dvns_os.notifiche_di(p_sessione text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
    select n.id, n.tipo, n.da, n.creata, n.letta, n.discussione_id as discussione, n.commento_id as commento, d.titolo, coalesce(n.nota, d.motivo) as motivo
    from dvns_os.notifiche n join dvns_os.discussioni d on d.id = n.discussione_id
    where n.iscritto_id = io.id and (d.stato <> 'eliminata') order by n.id desc limit 50) x), '[]'::jsonb);
end;
$$;

create function dvns_os.segna_lette(p_sessione text) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  update dvns_os.notifiche set letta = true where iscritto_id = io.id and not letta;
end;
$$;

-- Restituisce il nome di chi scrive, se ha un account.
create function dvns_os.manda_feedback(p_sessione text, p_testo text, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.chi(p_sessione);
begin
  perform pg_catalog.pg_advisory_xact_lock(1132, 2);
  if (select count(*) from dvns_os.feedback where creato > now() - interval '1 hour') >= 30
    or (io.id is not null and (select count(*) from dvns_os.feedback where iscritto_id = io.id and creato > now() - interval '1 hour') >= 5) then
    raise exception 'limite_feedback';
  end if;
  insert into dvns_os.feedback (iscritto_id, testo, email) values (io.id, p_testo, p_email);
  return io.nome;
end;
$$;

-- Amministrazione -----------------------------------------------------------------------------------

create function dvns_os.da_decidere(p_sessione text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.admin(p_sessione);
begin
  return jsonb_build_object(
    'iscrizioni', coalesce((select jsonb_agg(to_jsonb(x) order by x.creato) from (
      select id, nome, motivo, creato from dvns_os.iscritti where stato = 'in_attesa' order by creato limit 50) x), '[]'::jsonb),
    'discussioni', coalesce((select jsonb_agg(dvns_os.scheda(x.d, io) order by (x.d).creata)
      from (select d from dvns_os.discussioni d where d.stato = 'in_attesa' order by d.creata limit 50) x), '[]'::jsonb),
    'issue', coalesce((select jsonb_agg(dvns_os.scheda(x.d, io) || jsonb_build_object('cosa', (x.d).issue_cosa,
        'chi', (select nome from dvns_os.iscritti where id = (x.d).issue_da)) order by (x.d).id)
      from (select d from dvns_os.discussioni d where d.issue = 'richiesta' order by d.id limit 50) x), '[]'::jsonb),
    'segnalazioni', coalesce((select jsonb_agg(to_jsonb(x) order by x.creata) from (
      select min(s.id) as id, s.tipo, s.oggetto_id as oggetto, array_agg(distinct s.motivo) as motivi, count(*) as quante, min(s.creata) as creata,
        coalesce(min(d.titolo), min(cd.titolo)) as titolo, coalesce(min(d.testo), min(c.testo)) as testo,
        coalesce(min(d.id), min(c.discussione_id)) as discussione,
        coalesce(min(di.nome), min(ci.nome), min(d.gh_autore), min(c.gh_autore)) as autore
      from dvns_os.segnalazioni s
      left join dvns_os.discussioni d on s.tipo = 'discussione' and d.id = s.oggetto_id
      left join dvns_os.commenti c on s.tipo = 'commento' and c.id = s.oggetto_id
      left join dvns_os.discussioni cd on cd.id = c.discussione_id
      left join dvns_os.iscritti di on di.id = d.autore_id
      left join dvns_os.iscritti ci on ci.id = c.autore_id
      where s.chiusa is null group by s.tipo, s.oggetto_id order by min(s.creata) limit 50) x), '[]'::jsonb),
    'feedback', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
      select f.id, f.testo, f.creato, i.nome from dvns_os.feedback f
      left join dvns_os.iscritti i on i.id = f.iscritto_id order by f.id desc limit 20) x), '[]'::jsonb),
    'registro', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
      select r.id, r.azione, r.oggetto, r.motivo, r.quando, i.nome as chi from dvns_os.registro r
      left join dvns_os.iscritti i on i.id = r.chi order by r.id desc limit 20) x), '[]'::jsonb),
    'inCoda', (select count(*) from dvns_os.discussioni where origine = 'os'
        and ((stato = 'pubblica' and issue = 'approvata' and gh_numero is null) or (stato in ('rimossa', 'eliminata') and gh_numero is not null and not gh_tolta)))
      + (select count(*) from dvns_os.commenti c join dvns_os.discussioni d on d.id = c.discussione_id where c.origine = 'os'
        and ((c.stato = 'pubblico' and c.gh_id is null and d.gh_numero is not null and d.stato = 'pubblica' and c.creato >= coalesce(d.issue_decisa_il, d.creata))
          or (c.stato <> 'pubblico' and c.gh_id is not null and not c.gh_tolto))),
    'errori', coalesce((select jsonb_agg(distinct x.gh_errore) from (
      select gh_errore from dvns_os.discussioni where gh_errore is not null
      union select gh_errore from dvns_os.commenti where gh_errore is not null limit 5) x), '[]'::jsonb));
end;
$$;

-- Restituisce l'email: serve al server per avvisare la persona e non va mostrata a nessuno.
create function dvns_os.decidi_iscrizione(p_sessione text, p_id uuid, p_accetta boolean, p_motivo text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.admin(p_sessione);
  u dvns_os.iscritti%rowtype;
begin
  update dvns_os.iscritti set stato = case when p_accetta then 'attivo' else 'rifiutato' end, deciso_il = now()
    where id = p_id and stato = 'in_attesa' returning * into u;
  if not found then raise exception 'gia_deciso'; end if;
  insert into dvns_os.registro (chi, azione, oggetto, motivo)
    values (io.id, case when p_accetta then 'Iscrizione accettata' else 'Iscrizione rifiutata' end, u.nome, p_motivo);
  return u.email;
end;
$$;

create function dvns_os.decidi_discussione(p_sessione text, p_id integer, p_approva boolean, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.admin(p_sessione);
  d dvns_os.discussioni%rowtype;
begin
  update dvns_os.discussioni set stato = case when p_approva then 'pubblica' else 'non_approvata' end,
    motivo = case when p_approva then null else p_motivo end, deciso_da = io.id, deciso_il = now()
    where id = p_id and stato = 'in_attesa' returning * into d;
  if not found then raise exception 'gia_deciso'; end if;
  insert into dvns_os.registro (chi, azione, oggetto, discussione_id, motivo)
    values (io.id, case when p_approva then 'Discussione approvata' else 'Discussione non approvata' end, d.titolo, d.id, p_motivo);
  if d.autore_id is not null and d.autore_id <> io.id then
    insert into dvns_os.notifiche (iscritto_id, tipo, discussione_id)
      values (d.autore_id, case when p_approva then 'approvata' else 'non_approvata' end, d.id);
  end if;
end;
$$;

-- Chi amministra e la chiede l'ha già approvata. Dopo un no si può richiedere passata una settimana.
create function dvns_os.richiedi_issue(p_sessione text, p_id integer, p_cosa text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.attivo(p_sessione);
  d dvns_os.discussioni%rowtype;
begin
  perform pg_catalog.pg_advisory_xact_lock(1132, pg_catalog.hashtext(io.id::text));
  select * into d from dvns_os.discussioni where id = p_id and stato = 'pubblica' and origine = 'os' for update;
  if not found then raise exception 'non_trovato'; end if;
  if d.issue <> 'no' then raise exception 'issue_gia_chiesta'; end if;
  if io.ruolo = 'admin' then
    update dvns_os.discussioni set issue = 'approvata', issue_da = io.id, issue_decisa_il = now(), gh_tentativi = 0, gh_prossimo = now() where id = d.id;
    insert into dvns_os.registro (chi, azione, oggetto, discussione_id, motivo) values (io.id, 'Issue approvata', d.titolo, d.id, p_cosa);
    if d.autore_id is not null and d.autore_id <> io.id then
      insert into dvns_os.notifiche (iscritto_id, tipo, discussione_id) values (d.autore_id, 'issue_approvata', d.id);
    end if;
    return jsonb_build_object('esito', 'approvata', 'avvisa', false);
  end if;
  if d.issue_decisa_il > now() - interval '7 days' then raise exception 'issue_decisa_da_poco'; end if;
  if (select count(*) from dvns_os.discussioni where issue_da = io.id and issue = 'richiesta') >= 3 then raise exception 'limite_issue'; end if;
  update dvns_os.discussioni set issue = 'richiesta', issue_da = io.id, issue_cosa = p_cosa where id = d.id;
  return jsonb_build_object('esito', 'richiesta', 'avvisa', dvns_os.avvisa('approvazioni'));
end;
$$;

create function dvns_os.decidi_issue(p_sessione text, p_id integer, p_approva boolean, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.admin(p_sessione);
  d dvns_os.discussioni%rowtype;
begin
  update dvns_os.discussioni set issue = case when p_approva then 'approvata' else 'no' end, issue_cosa = null,
    issue_decisa_il = now(), gh_tentativi = 0, gh_prossimo = now()
    where id = p_id and issue = 'richiesta' and stato = 'pubblica' returning * into d;
  if not found then raise exception 'gia_deciso'; end if;
  insert into dvns_os.registro (chi, azione, oggetto, discussione_id, motivo)
    values (io.id, case when p_approva then 'Issue approvata' else 'Issue non approvata' end, d.titolo, d.id, p_motivo);
  -- Un sì interessa anche a chi ha scritto la discussione, un no solo a chi ha chiesto.
  insert into dvns_os.notifiche (iscritto_id, tipo, discussione_id, nota)
    select distinct a, case when p_approva then 'issue_approvata' else 'issue_non_approvata' end, d.id, case when p_approva then null else p_motivo end
    from unnest(array[d.issue_da, case when p_approva then d.autore_id end]) a where a is not null and a <> io.id;
end;
$$;

create function dvns_os.rimuovi(p_sessione text, p_tipo text, p_id integer, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.admin(p_sessione);
  di uuid;
  dove integer;
  nome text;
begin
  if p_tipo = 'discussione' then
    select d.autore_id, d.id, d.titolo into di, dove, nome from dvns_os.discussioni d where d.id = p_id and d.stato in ('pubblica', 'in_attesa');
  else
    select c.autore_id, c.discussione_id, 'Commento in: ' || d.titolo into di, dove, nome
      from dvns_os.commenti c join dvns_os.discussioni d on d.id = c.discussione_id where c.id = p_id and c.stato = 'pubblico';
  end if;
  if dove is null then raise exception 'non_trovato'; end if;
  perform dvns_os.svuota(p_tipo, p_id, case when p_tipo = 'discussione' then 'rimossa' else 'rimosso' end, p_motivo, io.id);
  insert into dvns_os.registro (chi, azione, oggetto, discussione_id, motivo) values (io.id, 'Testo rimosso', nome, dove, p_motivo);
  if di is not null and di <> io.id then
    insert into dvns_os.notifiche (iscritto_id, tipo, discussione_id, da) values (di, 'rimossa', dove, null);
  end if;
end;
$$;

create function dvns_os.chiudi_segnalazione(p_sessione text, p_id integer, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.admin(p_sessione);
  s dvns_os.segnalazioni%rowtype;
begin
  select * into s from dvns_os.segnalazioni where id = p_id and chiusa is null;
  if not found then raise exception 'gia_deciso'; end if;
  update dvns_os.segnalazioni set chiusa = now() where tipo = s.tipo and oggetto_id = s.oggetto_id and chiusa is null;
  insert into dvns_os.registro (chi, azione, oggetto, motivo) values (io.id, 'Segnalazione chiusa, il testo resta', s.tipo || ' ' || s.oggetto_id, p_motivo);
end;
$$;

create function dvns_os.sospendi(p_sessione text, p_nome text, p_sospendi boolean, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.admin(p_sessione);
begin
  update dvns_os.iscritti set stato = case when p_sospendi then 'sospeso' else 'attivo' end, deciso_il = now()
    where lower(nome) = lower(p_nome) and ruolo <> 'admin' and stato = case when p_sospendi then 'attivo' else 'sospeso' end;
  if not found then raise exception 'non_trovato'; end if;
  insert into dvns_os.registro (chi, azione, oggetto, motivo)
    values (io.id, case when p_sospendi then 'Account sospeso' else 'Account riattivato' end, p_nome, p_motivo);
end;
$$;

-- GitHub --------------------------------------------------------------------------------------------

-- Una issue nuova o modificata. p_nostra = id della discussione se l'ha aperta DVNS OS.
create function dvns_os.gh_issue(p_numero integer, p_titolo text, p_testo text, p_argomento text, p_autore text, p_autore_id bigint,
  p_aperta boolean, p_creata timestamptz, p_nostra integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare trovata integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(1133, p_numero);
  if p_nostra is not null then
    -- Arriva prima della nostra registrazione: collega, non duplica. Un contrassegno copiato in un'altra issue non vale.
    update dvns_os.discussioni set gh_numero = p_numero, gh_errore = null
      where id = p_nostra and origine = 'os' and issue = 'approvata' and gh_numero is null and not exists (select from dvns_os.discussioni where gh_numero = p_numero);
  end if;
  select id into trovata from dvns_os.discussioni where gh_numero = p_numero;
  if found then
    update dvns_os.discussioni set gh_aperta = p_aperta,
      titolo = case when origine = 'github' and stato = 'pubblica' then p_titolo else titolo end,
      testo = case when origine = 'github' and stato = 'pubblica' then p_testo else testo end
      where id = trovata;
    return trovata;
  end if;
  insert into dvns_os.discussioni (titolo, testo, argomento, origine, stato, gh_numero, gh_autore, gh_autore_id, gh_aperta, creata)
    values (p_titolo, p_testo, p_argomento, 'github', 'pubblica', p_numero, p_autore, p_autore_id, p_aperta, p_creata)
    returning id into trovata;
  return trovata;
end;
$$;

create function dvns_os.gh_commento(p_numero integer, p_gh_id bigint, p_testo text, p_autore text, p_autore_id bigint, p_creato timestamptz, p_nostro integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  d dvns_os.discussioni%rowtype;
  nuovo integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(1133, p_numero);
  select * into d from dvns_os.discussioni where gh_numero = p_numero;
  if not found or d.stato <> 'pubblica' then return false; end if;
  if p_nostro is not null then
    update dvns_os.commenti set gh_id = p_gh_id, gh_errore = null
      where id = p_nostro and discussione_id = d.id and origine = 'os' and gh_id is null and not exists (select from dvns_os.commenti where gh_id = p_gh_id);
  end if;
  if exists (select from dvns_os.commenti where gh_id = p_gh_id) then
    update dvns_os.commenti set testo = p_testo where gh_id = p_gh_id and origine = 'github' and stato = 'pubblico';
    return true;
  end if;
  insert into dvns_os.commenti (discussione_id, testo, origine, gh_id, gh_autore, gh_autore_id, creato)
    values (d.id, p_testo, 'github', p_gh_id, p_autore, p_autore_id, p_creato) returning id into nuovo;
  update dvns_os.discussioni set commenti = commenti + 1 where id = d.id;
  if d.autore_id is not null and p_creato > now() - interval '1 day' then
    insert into dvns_os.notifiche (iscritto_id, tipo, discussione_id, commento_id, da) values (d.autore_id, 'commento', d.id, nuovo, p_autore);
  end if;
  return true;
end;
$$;

-- Cancellato su GitHub: sparisce anche qui, chiunque l'avesse scritto.
create function dvns_os.gh_cancellato(p_tipo text, p_gh bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare trovato integer;
begin
  if p_tipo = 'discussione' then
    update dvns_os.discussioni set gh_tolta = true where gh_numero = p_gh returning id into trovato;
    if exists (select from dvns_os.discussioni where id = trovato and stato = 'pubblica') then
      perform dvns_os.svuota('discussione', trovato, 'eliminata', null, null);
    end if;
  else
    update dvns_os.commenti set gh_tolto = true where gh_id = p_gh returning id into trovato;
    if exists (select from dvns_os.commenti where id = trovato and stato = 'pubblico') then
      perform dvns_os.svuota('commento', trovato, 'eliminato', null, null);
    end if;
  end if;
end;
$$;

-- Prende la prossima cosa da scrivere su GitHub. Se il server si ferma a metà, torna disponibile dopo qualche minuto.
create function dvns_os.gh_prossimo() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d dvns_os.discussioni%rowtype;
  c dvns_os.commenti%rowtype;
begin
  select * into d from dvns_os.discussioni x where x.origine = 'os' and x.gh_tentativi < 8 and x.gh_prossimo <= now()
      and ((x.stato = 'pubblica' and x.issue = 'approvata' and x.gh_numero is null) or (x.stato in ('rimossa', 'eliminata') and x.gh_numero is not null and not x.gh_tolta))
    order by x.id limit 1 for update skip locked;
  if found then
    update dvns_os.discussioni set gh_tentativi = gh_tentativi + 1, gh_prossimo = now() + interval '2 minutes' * power(2, gh_tentativi) where id = d.id;
    return jsonb_build_object('tipo', case when d.stato = 'pubblica' then 'apri' else 'chiudi' end, 'id', d.id, 'discussione', d.id,
      'numero', d.gh_numero, 'titolo', d.titolo, 'testo', d.testo, 'tentativi', d.gh_tentativi, 'creato', coalesce(d.issue_decisa_il, d.creata),
      'autore', (select nome from dvns_os.iscritti where id = d.autore_id),
      'immagine', (select jsonb_build_object('id', id, 'descrizione', descrizione) from dvns_os.immagini where id = d.immagine_id));
  end if;
  select x.* into c from dvns_os.commenti x join dvns_os.discussioni y on y.id = x.discussione_id
    where x.origine = 'os' and x.gh_tentativi < 8 and x.gh_prossimo <= now() and y.gh_numero is not null
      and ((x.stato = 'pubblico' and x.gh_id is null and y.stato = 'pubblica'
          -- Quelli scritti prima della issue restano solo qui: la issue rimanda alla discussione.
          and x.creato >= coalesce(y.issue_decisa_il, y.creata))
        or (x.stato <> 'pubblico' and x.gh_id is not null and not x.gh_tolto))
    order by x.id limit 1 for update of x skip locked;
  if found then
    update dvns_os.commenti set gh_tentativi = gh_tentativi + 1, gh_prossimo = now() + interval '2 minutes' * power(2, gh_tentativi) where id = c.id;
    return jsonb_build_object('tipo', case when c.stato = 'pubblico' then 'commenta' else 'togli' end, 'id', c.id, 'discussione', c.discussione_id,
      'numero', (select gh_numero from dvns_os.discussioni where id = c.discussione_id), 'commento', c.gh_id, 'testo', c.testo,
      'tentativi', c.gh_tentativi, 'creato', c.creato,
      'autore', (select nome from dvns_os.iscritti where id = c.autore_id),
      'padre', (select jsonb_build_object('autore', coalesce(dvns_os.autore(p.autore_id, p.gh_autore) ->> 'nome', ''), 'testo', left(p.testo, 300))
        from dvns_os.commenti p where p.id = c.padre_id and p.stato = 'pubblico'),
      'immagine', (select jsonb_build_object('id', id, 'descrizione', descrizione) from dvns_os.immagini where id = c.immagine_id));
  end if;
  return null;
end;
$$;

create function dvns_os.gh_fatto(p_tipo text, p_id integer, p_gh bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_tipo = 'apri' then
    update dvns_os.discussioni set gh_numero = p_gh, gh_errore = null where id = p_id and gh_numero is null
      and not exists (select from dvns_os.discussioni where gh_numero = p_gh);
  elsif p_tipo = 'chiudi' then
    update dvns_os.discussioni set gh_tolta = true, gh_errore = null where id = p_id;
  elsif p_tipo = 'commenta' then
    update dvns_os.commenti set gh_id = p_gh, gh_errore = null where id = p_id and gh_id is null
      and not exists (select from dvns_os.commenti where gh_id = p_gh);
  else
    update dvns_os.commenti set gh_tolto = true, gh_errore = null where id = p_id;
  end if;
  -- Inviati: i tentativi ripartono, perché lo stesso testo può dover essere tolto più avanti.
  if p_tipo in ('apri', 'chiudi') then update dvns_os.discussioni set gh_tentativi = 0, gh_prossimo = now() where id = p_id;
  else update dvns_os.commenti set gh_tentativi = 0, gh_prossimo = now() where id = p_id; end if;
end;
$$;

create function dvns_os.gh_errore(p_tipo text, p_id integer, p_errore text) returns void
language sql security definer set search_path = '' as $$
  update dvns_os.discussioni set gh_errore = left(p_errore, 200) where p_tipo in ('apri', 'chiudi') and id = p_id;
  update dvns_os.commenti set gh_errore = left(p_errore, 200) where p_tipo in ('commenta', 'togli') and id = p_id;
$$;

create function dvns_os.gh_riprova(p_sessione text) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.admin(p_sessione);
begin
  update dvns_os.discussioni set gh_tentativi = 1, gh_prossimo = now(), gh_errore = null where gh_errore is not null;
  update dvns_os.commenti set gh_tentativi = 1, gh_prossimo = now(), gh_errore = null where gh_errore is not null;
end;
$$;

-- Permessi ------------------------------------------------------------------------------------------

revoke all on all functions in schema dvns_os from public, anon, authenticated;
grant usage on schema dvns_os to dvns_os_web;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'dvns_os' and p.proname not in (
      'chi', 'attivo', 'admin', 'avvisa', 'vede', 'autore', 'scheda', 'scheda_commento', 'aggiungi_immagine', 'svuota', 'dimentica_nome', 'pulizia') loop
    execute format('grant execute on function %s to dvns_os_web', f);
  end loop;
end;
$$;

-- Un Postgres locale senza pg_cron può comunque applicare la migrazione.
do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('dvns-os-pulizia', '17 * * * *', 'select dvns_os.pulizia();');
  end if;
end;
$$;
