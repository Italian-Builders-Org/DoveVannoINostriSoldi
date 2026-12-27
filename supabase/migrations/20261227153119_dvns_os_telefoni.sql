-- DVNS Forum: notifiche sul telefono (Web Push).
-- `indirizzo` è l'URL che il browser dà per raggiungere quel dispositivo: è un dato personale, sta
-- come il resto senza lettura per il ruolo del sito e sparisce con l'account, l'uscita o il disuso.

create table dvns_os.telefoni (
  indirizzo text primary key check (indirizzo ~ '^https://' and char_length(indirizzo) <= 1000),
  iscritto_id uuid not null references dvns_os.iscritti on delete cascade,
  -- Chiavi pubbliche del browser: servono a cifrare il testo, che chi lo consegna non può leggere.
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  -- Impronta della sessione che l'ha collegato: chi esce da un dispositivo non vi riceve più niente.
  sessione text not null,
  visto timestamptz not null default now()
);
create index telefoni_iscritto_idx on dvns_os.telefoni (iscritto_id, visto);
create index telefoni_sessione_idx on dvns_os.telefoni (sessione);
alter table dvns_os.telefoni enable row level security;
revoke all on dvns_os.telefoni from public, anon, authenticated, dvns_os_web;

alter table dvns_os.notifiche add column spinta boolean not null default false;
create index notifiche_da_spingere_idx on dvns_os.notifiche (id) where not spinta;

-- Lo stesso dispositivo con un altro account passa a chi è entrato per ultimo. Dieci a persona.
create function dvns_os.collega_telefono(p_sessione text, p_indirizzo text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.attivo(p_sessione);
begin
  insert into dvns_os.telefoni (indirizzo, iscritto_id, p256dh, auth, sessione) values (p_indirizzo, io.id, p_p256dh, p_auth, p_sessione)
    on conflict (indirizzo) do update set iscritto_id = excluded.iscritto_id, p256dh = excluded.p256dh, auth = excluded.auth,
      sessione = excluded.sessione, visto = now();
  delete from dvns_os.telefoni where indirizzo in (
    select t.indirizzo from dvns_os.telefoni t where t.iscritto_id = io.id order by t.visto desc, t.indirizzo offset 10);
end;
$$;

create function dvns_os.scollega_telefono(p_sessione text, p_indirizzo text) returns void
language sql security definer set search_path = '' as $$
  delete from dvns_os.telefoni where indirizzo = p_indirizzo and iscritto_id = (dvns_os.chi(p_sessione)).id;
$$;

-- Chi consegna le notifiche dice che questo indirizzo non esiste più.
create function dvns_os.dimentica_telefono(p_indirizzo text) returns void
language sql security definer set search_path = '' as $$
  delete from dvns_os.telefoni where indirizzo = p_indirizzo;
$$;

-- Prende le notifiche da mandare e le segna subito: due richieste insieme non le mandano due volte.
-- Quelle lette nel frattempo o rimaste ferme più di un giorno non partono, ma nel forum ci sono.
create function dvns_os.notifiche_da_spingere() returns jsonb
language sql security definer set search_path = '' as $$
  with prese as (
    update dvns_os.notifiche n set spinta = true
    where n.id in (select id from dvns_os.notifiche where not spinta order by id limit 100 for update skip locked)
    returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('tipo', p.tipo, 'da', p.da, 'titolo', d.titolo, 'discussione', p.discussione_id, 'commento', p.commento_id,
    'daLeggere', (select count(*) from dvns_os.notifiche x where x.iscritto_id = p.iscritto_id and not x.letta),
    'telefono', jsonb_build_object('indirizzo', t.indirizzo, 'p256dh', t.p256dh, 'auth', t.auth)) order by p.id), '[]'::jsonb)
  from prese p join dvns_os.discussioni d on d.id = p.discussione_id and d.stato <> 'eliminata'
    join dvns_os.iscritti i on i.id = p.iscritto_id and i.stato = 'attivo'
    join dvns_os.telefoni t on t.iscritto_id = i.id
  where not p.letta and p.creata > now() - interval '1 day';
$$;

-- Per l'avviso «c'è qualcosa da decidere», insieme all'email.
create function dvns_os.telefoni_admin() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('indirizzo', t.indirizzo, 'p256dh', t.p256dh, 'auth', t.auth)), '[]'::jsonb)
  from dvns_os.telefoni t join dvns_os.iscritti i on i.id = t.iscritto_id where i.ruolo = 'admin' and i.stato = 'attivo';
$$;

create or replace function dvns_os.esci(p_sessione text) returns void
language sql security definer set search_path = '' as $$
  delete from dvns_os.telefoni where sessione = p_sessione;
  delete from dvns_os.sessioni where impronta = p_sessione;
$$;

-- La stessa di prima, con i telefoni fermi da 60 giorni, quanto dura una sessione.
create or replace function dvns_os.pulizia() returns void
language sql security definer set search_path = '' as $$
  -- Un'email mai confermata può essere di un'altra persona: non resta più di un giorno.
  delete from dvns_os.codici where creato < now() - interval '1 day';
  delete from dvns_os.sessioni where scade < now();
  delete from dvns_os.telefoni where visto < now() - interval '60 days';
  delete from dvns_os.notifiche where creata < now() - interval '90 days';
  -- Chi non è stato accettato: i dati restano 30 giorni dopo la decisione.
  select dvns_os.dimentica_nome(nome) from dvns_os.iscritti where stato = 'rifiutato' and deciso_il < now() - interval '30 days';
  delete from dvns_os.iscritti where stato = 'rifiutato' and deciso_il < now() - interval '30 days';
  delete from dvns_os.feedback where creato < now() - interval '1 year';
$$;

revoke all on all functions in schema dvns_os from public, anon, authenticated;
grant execute on function
  dvns_os.collega_telefono(text, text, text, text), dvns_os.scollega_telefono(text, text), dvns_os.dimentica_telefono(text),
  dvns_os.notifiche_da_spingere(), dvns_os.telefoni_admin()
  to dvns_os_web;
