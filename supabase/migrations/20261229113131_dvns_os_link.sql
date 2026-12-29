-- DVNS Forum: chi si iscrive indica un suo profilo pubblico, che aiuta a decidere sulla richiesta.
-- Lo legge solo chi amministra. Dopo la decisione resta soltanto se la persona ha scelto di mostrarlo nel profilo.

alter table dvns_os.codici add column link text, add column link_pubblico boolean;
alter table dvns_os.iscritti
  add column link text check (char_length(link) <= 200 and link ~ '^https?://[^[:space:]]+$'),
  add column link_pubblico boolean not null default false,
  -- Fuori dalla lista d'attesa esistono solo link che la persona ha scelto di mostrare.
  add constraint iscritti_link check (link is null or link_pubblico or stato = 'in_attesa');

-- Ogni decisione ha un motivo. Solo chi accetta un'iscrizione può non scriverlo.
alter table dvns_os.registro alter column motivo drop not null, drop constraint registro_motivo_check,
  add constraint registro_motivo check (azione = 'Iscrizione accettata' or coalesce(char_length(btrim(motivo)) >= 5, false));

-- Cambiano i parametri: quelle di prima non servono più.
drop function dvns_os.richiedi_codice(uuid, text, text, text, text, text, smallint[]);
drop function dvns_os.aggiorna_profilo(text, text, smallint[]);

-- 'codice', 'sconosciuta' (nessun account: il sito lo scrive solo nell'email), 'nome_occupato', 'limite'.
create function dvns_os.richiedi_codice(p_id uuid, p_impronta text, p_email text, p_nome text, p_motivo text, p_informativa text, p_avatar smallint[],
  p_link text, p_link_pubblico boolean) returns text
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
  insert into dvns_os.codici (id, email, impronta, nome, motivo, informativa, avatar, link, link_pubblico)
    values (p_id, p_email, p_impronta, p_nome, p_motivo, p_informativa, p_avatar, p_link, p_link_pubblico);
  return 'codice';
end;
$$;

create or replace function dvns_os.conferma_codice(p_id uuid, p_impronta text, p_sessione text, p_email_admin text) returns jsonb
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
      insert into dvns_os.iscritti (nome, email, motivo, informativa, avatar, link, link_pubblico, stato, ruolo, deciso_il)
        values (c.nome, c.email, c.motivo, c.informativa, coalesce(c.avatar, '{1,0,1,0,0,0}'),
          -- Chi amministra entra subito: nessuno deve valutare il suo link.
          case when c.email is distinct from p_email_admin or c.link_pubblico then c.link end, coalesce(c.link_pubblico, false),
          case when c.email = p_email_admin then 'attivo' else 'in_attesa' end,
          case when c.email = p_email_admin then 'admin' else 'iscritto' end,
          case when c.email = p_email_admin then now() end)
        returning * into io;
    exception when unique_violation then
      return jsonb_build_object('esito', 'nome_occupato');
    end;
    nuovo := io.stato = 'in_attesa';
  end if;
  update dvns_os.codici set impronta = null, nome = null, motivo = null, link = null where id = p_id;
  insert into dvns_os.sessioni (impronta, iscritto_id) values (p_sessione, io.id);
  return jsonb_build_object('esito', 'entrato', 'stato', io.stato, 'avvisa', nuovo and dvns_os.avvisa('approvazioni'));
end;
$$;

create function dvns_os.aggiorna_profilo(p_sessione text, p_bio text, p_avatar smallint[], p_link text) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  update dvns_os.iscritti set bio = p_bio, avatar = p_avatar, link = p_link, link_pubblico = p_link is not null where id = io.id;
end;
$$;

create or replace function dvns_os.profilo(p_nome text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u dvns_os.iscritti%rowtype;
  gh text;
begin
  select * into u from dvns_os.iscritti where lower(nome) = lower(p_nome) and stato in ('attivo', 'sospeso');
  if found then
    return jsonb_build_object('nome', u.nome, 'bio', u.bio, 'avatar', to_jsonb(u.avatar), 'daQuando', u.creato, 'github', null,
      'link', case when u.stato = 'attivo' and u.link_pubblico then u.link end,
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
  return jsonb_build_object('nome', gh, 'bio', '', 'avatar', null, 'daQuando', null, 'github', gh, 'link', null, 'punti', null);
end;
$$;

create or replace function dvns_os.da_decidere(p_sessione text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.admin(p_sessione);
begin
  return jsonb_build_object(
    'iscrizioni', coalesce((select jsonb_agg(to_jsonb(x) order by x.creato) from (
      select id, nome, motivo, link, creato from dvns_os.iscritti where stato = 'in_attesa' order by creato limit 50) x), '[]'::jsonb),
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
create or replace function dvns_os.decidi_iscrizione(p_sessione text, p_id uuid, p_accetta boolean, p_motivo text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  io dvns_os.iscritti := dvns_os.admin(p_sessione);
  u dvns_os.iscritti%rowtype;
begin
  update dvns_os.iscritti set stato = case when p_accetta then 'attivo' else 'rifiutato' end, deciso_il = now(),
      link = case when p_accetta and link_pubblico then link end
    where id = p_id and stato = 'in_attesa' returning * into u;
  if not found then raise exception 'gia_deciso'; end if;
  insert into dvns_os.registro (chi, azione, oggetto, motivo)
    values (io.id, case when p_accetta then 'Iscrizione accettata' else 'Iscrizione rifiutata' end, u.nome, p_motivo);
  return u.email;
end;
$$;

revoke all on all functions in schema dvns_os from public, anon, authenticated;
grant execute on function
  dvns_os.richiedi_codice(uuid, text, text, text, text, text, smallint[], text, boolean), dvns_os.aggiorna_profilo(text, text, smallint[], text)
  to dvns_os_web;
