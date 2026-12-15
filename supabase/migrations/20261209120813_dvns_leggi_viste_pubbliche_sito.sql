-- Applied in production on 2026-12-09. Added to repo for schema alignment.
create view dvns_leggi.errori_pubblici with (security_invoker = true, security_barrier = true) as
select e.id, e.blocco, e.categoria, coalesce(e.grado, e.livello) as grado,
       coalesce(e.ente, case when e.blocco like 'statale%' then 'Stato' end) as ente,
       e.citante, e.dove, e.citazione, e.rinvio, e.bersaglio, e.nota_ufficiale, e.data_rottura, e.quando,
       e.link_citante, e.link_bersaglio, e.link_abrogante, e.verifica, e.testo_citante, e.data_riferimento
from dvns_leggi.errori e
where e.pubblicato is true;

create table dvns_leggi.studio_riepilogo (
  chiave text primary key,
  valore jsonb not null,
  data_riferimento date not null
);
alter table dvns_leggi.studio_riepilogo enable row level security;
create view dvns_leggi.studio_riepilogo_pubblico with (security_invoker = true) as
select chiave, valore, data_riferimento from dvns_leggi.studio_riepilogo;

create view dvns_leggi.fonti_pubbliche with (security_invoker = true) as
select id, nome, url, licenza, licenza_url, licenza_verificata_il, uso_commerciale_consentito
from dvns_leggi.fonti;

grant usage on schema dvns_leggi to dvns_vercel_preview;
grant select on dvns_leggi.errori_pubblici, dvns_leggi.studio_riepilogo_pubblico, dvns_leggi.fonti_pubbliche to dvns_vercel_preview;
grant select (id, blocco, categoria, grado, livello, ente, citante, dove, citazione, rinvio, bersaglio, nota_ufficiale,
              data_rottura, quando, link_citante, link_bersaglio, link_abrogante, verifica, testo_citante, data_riferimento, pubblicato)
  on dvns_leggi.errori to dvns_vercel_preview;
create policy errori_select_pubblicati_sito on dvns_leggi.errori for select to dvns_vercel_preview using (pubblicato is true);
grant select on dvns_leggi.studio_riepilogo to dvns_vercel_preview;
create policy riepilogo_select_sito on dvns_leggi.studio_riepilogo for select to dvns_vercel_preview using (true);
grant select (id, nome, url, licenza, licenza_url, licenza_verificata_il, uso_commerciale_consentito) on dvns_leggi.fonti to dvns_vercel_preview;
create policy fonti_select_sito on dvns_leggi.fonti for select to dvns_vercel_preview using (true);
