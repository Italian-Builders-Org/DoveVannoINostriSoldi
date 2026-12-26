-- Candidature alla piattaforma collaborativa DVNS (issue #1132).
-- Sono dati personali nel progetto Supabase del sito: stanno in uno schema separato, con RLS
-- attiva senza policy, e nessuno dei ruoli che leggono il corpus vi ha accesso.
-- Il sito può soltanto inviare e confermare una candidatura con le due funzioni in
-- fondo: il suo ruolo non legge, non modifica e non cancella le righe.
create schema if not exists dvns_collabora;
revoke all on schema dvns_collabora from public, anon, authenticated;

-- Senza login né password: si abilitano a mano, fuori dal repository, quando si collega il sito.
do $$
begin
  if not exists (select from pg_roles where rolname = 'dvns_collabora_web') then
    create role dvns_collabora_web nologin noinherit connection limit 5;
  end if;
end;
$$;

create table dvns_collabora.community_applications (
  id uuid primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  display_name text not null check (char_length(display_name) between 2 and 80),
  email text not null check (email = lower(email) and char_length(email) between 6 and 254),
  contact_url text check (contact_url ~ '^https://' and char_length(contact_url) <= 300),
  roles text[] not null check (
    cardinality(roles) between 1 and 4
    and roles <@ array['ricerca_analisi', 'dati_fonti', 'codice_ux', 'azione_civica_dominio']
  ),
  weekly_availability text not null check (weekly_availability in ('saltuaria', '1_2_ore', '3_5_ore', 'oltre_5_ore')),
  uses_ai_agents boolean not null default false,
  ai_tools_note text check (char_length(ai_tools_note) <= 300),
  topics_of_interest text[] not null default '{}' check (
    cardinality(topics_of_interest) <= 7
    and topics_of_interest <@ array['manovra_bilancio', 'sanita', 'appalti_pnrr', 'leggi_norme', 'enti_locali', 'ux_chiarezza', 'foia']
  ),
  selected_task_slug text check (selected_task_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(selected_task_slug) <= 80),
  pitch_or_dataset text not null check (char_length(pitch_or_dataset) between 20 and 1000),
  -- Versione dell'informativa mostrata quando la persona ha dato il consenso.
  privacy_notice text not null check (privacy_notice ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  -- Finché è null la candidatura non è da esaminare: chi l'ha inviata non ha dimostrato di avere l'email.
  email_confirmed_at timestamptz,
  code_hash text,
  code_expires_at timestamptz,
  code_attempts smallint not null default 0,
  status text not null default 'pending' check (status in ('pending', 'reviewing', 'accepted', 'waitlist', 'declined')),
  review_notes text,
  reviewed_by text,
  reviewed_at timestamptz,
  -- Ogni decisione ha una persona, una data e un motivo, e riguarda un'email confermata.
  constraint community_applications_motivated_decision check (
    status in ('pending', 'reviewing')
    or coalesce(email_confirmed_at is not null and reviewed_at is not null
      and char_length(btrim(reviewed_by)) > 0 and char_length(btrim(review_notes)) >= 10, false)
  )
);
create index community_applications_created_at_idx on dvns_collabora.community_applications (created_at);
create index community_applications_email_idx on dvns_collabora.community_applications (email, created_at);
-- Una sola candidatura confermata e non rifiutata per email.
create unique index community_applications_active_email_idx on dvns_collabora.community_applications (email)
  where email_confirmed_at is not null and status <> 'declined';

alter table dvns_collabora.community_applications enable row level security;
revoke all on dvns_collabora.community_applications from public, anon, authenticated, dvns_collabora_web;

create function dvns_collabora.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger community_applications_touch before update on dvns_collabora.community_applications
  for each row execute function dvns_collabora.touch_updated_at();

-- 'accolta' oppure 'limite'. Non dice mai se l'email è già presente.
create function dvns_collabora.submit_application(
  p_id uuid, p_code_hash text, p_display_name text, p_email text, p_contact_url text, p_roles text[],
  p_weekly_availability text, p_uses_ai_agents boolean, p_ai_tools_note text, p_topics text[],
  p_task_slug text, p_pitch text, p_privacy_notice text
) returns text
language plpgsql security definer set search_path = '' set lock_timeout = '1500ms'
as $$
begin
  -- Un invio alla volta: senza il blocco, richieste simultanee supererebbero i tetti.
  perform pg_catalog.pg_advisory_xact_lock(1132, 1);
  if (select count(*) from dvns_collabora.community_applications
      where created_at > now() - interval '1 hour') >= 200 then
    return 'limite';
  end if;
  -- Evita che qualcuno riempia di codici la casella di un'altra persona.
  if (select count(*) from dvns_collabora.community_applications
      where email = lower(p_email) and created_at > now() - interval '1 hour') >= 3 then
    return 'limite';
  end if;
  insert into dvns_collabora.community_applications (
    id, code_hash, code_expires_at, display_name, email, contact_url, roles, weekly_availability,
    uses_ai_agents, ai_tools_note, topics_of_interest, selected_task_slug, pitch_or_dataset, privacy_notice
  ) values (
    p_id, p_code_hash, now() + interval '15 minutes', p_display_name, lower(p_email), p_contact_url, p_roles,
    p_weekly_availability, p_uses_ai_agents, p_ai_tools_note, p_topics, p_task_slug, p_pitch, p_privacy_notice
  );
  return 'accolta';
end;
$$;

-- 'confermata', 'gia_presente', 'codice_errato' oppure 'scaduta' (anche per un id sconosciuto).
create function dvns_collabora.confirm_application(p_id uuid, p_code_hash text) returns text
language plpgsql security definer set search_path = '' set lock_timeout = '1500ms'
as $$
declare
  application dvns_collabora.community_applications%rowtype;
begin
  select * into application from dvns_collabora.community_applications where id = p_id for update;
  if not found or application.code_hash is null or application.code_expires_at < now()
    or application.code_attempts >= 5 then
    return 'scaduta';
  end if;
  if application.code_hash is distinct from p_code_hash then
    update dvns_collabora.community_applications set code_attempts = code_attempts + 1 where id = p_id;
    return 'codice_errato';
  end if;
  begin
    update dvns_collabora.community_applications
      set email_confirmed_at = now(), code_hash = null, code_expires_at = null where id = p_id;
  exception when unique_violation then
    -- L'email ha già una candidatura attiva: resta quella, la nuova non serve.
    delete from dvns_collabora.community_applications where id = p_id;
    return 'gia_presente';
  end;
  return 'confermata';
end;
$$;

-- Le candidature mai confermate possono riguardare un'email altrui: restano al massimo 48 ore.
create function dvns_collabora.delete_unconfirmed() returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  removed integer;
begin
  delete from dvns_collabora.community_applications
    where email_confirmed_at is null and created_at < now() - interval '48 hours';
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on all functions in schema dvns_collabora from public, anon, authenticated;
grant usage on schema dvns_collabora to dvns_collabora_web;
grant execute on function dvns_collabora.submit_application(
  uuid, text, text, text, text, text[], text, boolean, text, text[], text, text, text
) to dvns_collabora_web;
grant execute on function dvns_collabora.confirm_application(uuid, text) to dvns_collabora_web;

-- Un Postgres locale senza pg_cron può comunque applicare la migrazione.
do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('dvns-collabora-non-confermate', '17 * * * *', 'select dvns_collabora.delete_unconfirmed();');
  end if;
end;
$$;
