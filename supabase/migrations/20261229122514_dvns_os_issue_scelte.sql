-- Il forum parte vuoto. Entrano da sole solo le issue create dopo la prima iscrizione, quella di chi amministra.
-- Una issue più vecchia entra solo se la sceglie chi amministra (p_scelta). Da quel momento si aggiorna come le altre.

drop function dvns_os.gh_issue(integer, text, text, text, text, bigint, boolean, timestamptz, integer);

-- Una issue nuova o modificata. p_nostra = id della discussione se l'ha aperta il forum.
-- Restituisce la discussione visibile a tutti, oppure null se la issue resta fuori.
create function dvns_os.gh_issue(p_numero integer, p_titolo text, p_testo text, p_argomento text, p_autore text, p_autore_id bigint,
  p_aperta boolean, p_creata timestamptz, p_nostra integer, p_scelta boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  trovata integer;
  visibile boolean;
begin
  perform pg_catalog.pg_advisory_xact_lock(1133, p_numero);
  if p_nostra is not null then
    -- Arriva prima della nostra registrazione: collega, non duplica. Un contrassegno copiato in un'altra issue non vale.
    update dvns_os.discussioni set gh_numero = p_numero, gh_errore = null
      where id = p_nostra and origine = 'os' and issue = 'approvata' and gh_numero is null and not exists (select from dvns_os.discussioni where gh_numero = p_numero);
  end if;
  select id, stato = 'pubblica' into trovata, visibile from dvns_os.discussioni where gh_numero = p_numero;
  if found then
    update dvns_os.discussioni set gh_aperta = p_aperta,
      titolo = case when origine = 'github' and stato = 'pubblica' then p_titolo else titolo end,
      testo = case when origine = 'github' and stato = 'pubblica' then p_testo else testo end
      where id = trovata;
    return case when visibile then trovata end;
  end if;
  if not p_scelta and not exists (select from dvns_os.iscritti where creato <= p_creata) then return null; end if;
  insert into dvns_os.discussioni (titolo, testo, argomento, origine, stato, gh_numero, gh_autore, gh_autore_id, gh_aperta, creata)
    values (p_titolo, p_testo, p_argomento, 'github', 'pubblica', p_numero, p_autore, p_autore_id, p_aperta, p_creata)
    returning id into trovata;
  return trovata;
end;
$$;

revoke all on all functions in schema dvns_os from public, anon, authenticated;
grant execute on function dvns_os.gh_issue(integer, text, text, text, text, bigint, boolean, timestamptz, integer, boolean) to dvns_os_web;
