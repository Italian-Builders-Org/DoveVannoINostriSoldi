-- Lista d'attesa di DVNS Law: contatti di chi è interessato allo studio e a ciò che ne nascerà.
-- Sono dati personali: schema separato da dvns_leggi, RLS attiva senza policy, nessun
-- ruolo dell'applicazione può leggere la tabella. Il sito può solo aggiungere un
-- indirizzo, tramite la funzione qui sotto, con il ruolo già usato da DVNS Law.
create schema if not exists dvns_lista_attesa;
revoke all on schema dvns_lista_attesa from public, anon, authenticated;

create table dvns_lista_attesa.iscritti (
  email text primary key check (email = lower(email) and char_length(email) between 6 and 254),
  profilo text not null check (profilo in ('studio_legale', 'legal_tech_ai', 'azienda', 'pa', 'ricerca_stampa', 'altro')),
  -- Risposta facoltativa a "Che cosa ti interessa di questo lavoro?".
  interesse text check (char_length(interesse) between 1 and 500),
  -- Versione del testo mostrato accanto al modulo quando la persona ha dato il consenso.
  informativa text not null check (informativa ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  origine text not null default 'dvns-law',
  iscritto_il timestamptz not null default now(),
  avvisato_il timestamptz
);
create index iscritti_iscritto_il_idx on dvns_lista_attesa.iscritti (iscritto_il);
alter table dvns_lista_attesa.iscritti enable row level security;
revoke all on dvns_lista_attesa.iscritti from public, anon, authenticated;

-- true = richiesta accolta. Un indirizzo già presente dà lo stesso esito di uno nuovo,
-- così nessuno può scoprire chi è iscritto. false = troppe iscrizioni nell'ultima ora.
create function dvns_lista_attesa.iscrivi(p_email text, p_profilo text, p_informativa text, p_interesse text)
returns boolean
language plpgsql security definer set search_path = '' set lock_timeout = '1500ms'
as $$
begin
  if (select count(*) from dvns_lista_attesa.iscritti where iscritto_il > now() - interval '1 hour') >= 500 then
    return false;
  end if;
  insert into dvns_lista_attesa.iscritti (email, profilo, informativa, interesse)
    values (lower(btrim(p_email)), p_profilo, p_informativa, nullif(btrim(p_interesse), ''))
    -- Chi ha già scritto può aggiungere il messaggio se mancava, ma nessuno può sovrascriverlo.
    on conflict (email) do update set interesse = excluded.interesse
      where iscritti.interesse is null and excluded.interesse is not null;
  return true;
end;
$$;
revoke all on function dvns_lista_attesa.iscrivi(text, text, text, text) from public, anon, authenticated;
grant usage on schema dvns_lista_attesa to dvns_vercel_leggi;
grant execute on function dvns_lista_attesa.iscrivi(text, text, text, text) to dvns_vercel_leggi;
