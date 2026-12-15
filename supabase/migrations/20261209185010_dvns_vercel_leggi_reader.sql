-- Applied in production on 2026-12-09. Added to repo for schema alignment.
create role dvns_vercel_leggi login noinherit nosuperuser nocreatedb nocreaterole nobypassrls noreplication connection limit 10;
alter role dvns_vercel_leggi set default_transaction_read_only = on;
alter role dvns_vercel_leggi set statement_timeout = '10s';
alter role dvns_vercel_leggi set idle_in_transaction_session_timeout = '15s';

grant usage on schema dvns_leggi to dvns_vercel_leggi;

-- The three views are security_invoker: the reader needs the exposed base columns, rows filtered by RLS.
grant select (id, blocco, categoria, grado, livello, ente, citante, dove, citazione, rinvio, bersaglio,
  nota_ufficiale, data_rottura, quando, link_citante, link_bersaglio, link_abrogante, verifica,
  testo_citante, data_riferimento, pubblicato) on dvns_leggi.errori to dvns_vercel_leggi;
grant select (id, nome, url, licenza, licenza_url, licenza_verificata_il, uso_commerciale_consentito)
  on dvns_leggi.fonti to dvns_vercel_leggi;
grant select (chiave, valore, data_riferimento) on dvns_leggi.studio_riepilogo to dvns_vercel_leggi;
grant select on dvns_leggi.errori_pubblici, dvns_leggi.studio_riepilogo_pubblico, dvns_leggi.fonti_pubbliche
  to dvns_vercel_leggi;

create policy errori_select_pubblicati_leggi on dvns_leggi.errori for select to dvns_vercel_leggi using (pubblicato is true);
create policy fonti_select_leggi on dvns_leggi.fonti for select to dvns_vercel_leggi using (true);
create policy riepilogo_select_leggi on dvns_leggi.studio_riepilogo for select to dvns_vercel_leggi using (true);
