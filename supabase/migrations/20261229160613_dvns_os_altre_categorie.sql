-- DVNS Forum: dieci categorie e ventisei argomenti, per trovare un posto a quasi ogni discussione.
-- Richiede 20261229145149_dvns_os_categorie.sql. Icone e colori sono quelli di src/lib/os/icons.ts.

update dvns_os.argomenti set descrizione = 'Un caso ricostruito con documenti e fonti.' where id = 'inchieste';
update dvns_os.argomenti set descrizione = 'Una regola da cambiare per spendere meglio.', icona = 'matita' where id = 'riforme';
update dvns_os.argomenti set nome = 'Scuola e università' where id = 'scuola';
update dvns_os.argomenti set nome = 'Digitale e AI' where id = 'ai';

insert into dvns_os.argomenti (id, nome, icona, colore, di_base, gruppo, descrizione) values
  ('domande', 'Domande', 'domanda', '#cbb6f7', true, 'categoria', 'Una cosa che non capisci e che altri possono spiegarti.'),
  ('proposte', 'Proposte', 'idea', '#ffb770', true, 'categoria', 'Un''idea per far funzionare meglio un servizio.'),
  ('dati-mancanti', 'Dati mancanti', 'vuoto', '#b9c6d3', true, 'categoria', 'Un dato che dovrebbe essere pubblico e non si trova.'),
  ('notizie', 'Notizie', 'giornale', '#d7df7a', true, 'categoria', 'Una legge, una delibera o un articolo da commentare.'),
  ('buoni-esempi', 'Buoni esempi', 'stella', '#a9b8ff', true, 'categoria', 'Un ente che spende bene e che altri possono copiare.'),
  ('tasse', 'Tasse', 'percento', '#ffd166', true, 'argomento', null),
  ('pensioni', 'Pensioni e famiglie', 'cuore', '#f5b3dc', true, 'argomento', null),
  ('ambiente', 'Ambiente e rifiuti', 'ambiente', '#a5dd8c', true, 'argomento', null),
  ('opere', 'Opere pubbliche', 'ponte', '#b9c6d3', true, 'argomento', null),
  ('pnrr', 'PNRR e fondi europei', 'euro', '#8ecbff', true, 'argomento', null),
  ('enti-locali', 'Comuni e Regioni', 'segnaposto', '#ffa596', true, 'argomento', null),
  ('partecipate', 'Aziende pubbliche', 'fabbrica', '#ffb770', true, 'argomento', null),
  ('politica', 'Politica e istituzioni', 'cultura', '#cbb6f7', true, 'argomento', null),
  ('personale', 'Dipendenti pubblici', 'persone', '#a9b8ff', true, 'argomento', null),
  ('casa', 'Casa', 'casa', '#d9c3a5', true, 'argomento', null),
  ('energia', 'Energia e acqua', 'energia', '#ffd166', true, 'argomento', null),
  ('giustizia', 'Giustizia e sicurezza', 'giustizia', '#a9b8ff', true, 'argomento', null),
  ('difesa', 'Difesa', 'scudo', '#b9c6d3', true, 'argomento', null),
  ('cultura', 'Cultura e sport', 'nota', '#f5b3dc', true, 'argomento', null),
  ('imprese', 'Lavoro e imprese', 'negozio', '#ffa596', true, 'argomento', null),
  ('agricoltura', 'Agricoltura', 'spiga', '#d7df7a', true, 'argomento', null),
  ('estero', 'Estero e immigrazione', 'globo', '#8ecbff', true, 'argomento', null);

update dvns_os.argomenti a set ordine = x.n
  from unnest(array['segnalazioni', 'domande', 'proposte', 'riforme', 'inchieste', 'analisi-dati', 'dati-mancanti', 'studi', 'notizie', 'buoni-esempi',
    'soldi', 'tasse', 'appalti', 'consulenze', 'salute', 'scuola', 'trasporti', 'pensioni', 'ambiente',
    'opere', 'pnrr', 'enti-locali', 'partecipate', 'politica', 'personale', 'servizi', 'casa', 'energia', 'giustizia', 'difesa',
    'cultura', 'imprese', 'agricoltura', 'estero', 'ai', 'sito']) with ordinality x(id, n)
  where a.id = x.id;
-- Le voci create da chi amministra vengono dopo, non in mezzo a queste.
alter table dvns_os.argomenti alter column ordine restart with 101;

create or replace function dvns_os.crea_argomento(p_sessione text, p_id text, p_nome text, p_icona text, p_colore text, p_gruppo text, p_descrizione text) returns void
language plpgsql security definer set search_path = '' as $$
declare io dvns_os.iscritti := dvns_os.admin(p_sessione);
begin
  perform pg_catalog.pg_advisory_xact_lock(1132, 3);
  if (select count(*) from dvns_os.argomenti) >= 60 then raise exception 'limite_argomenti'; end if;
  if exists (select from dvns_os.argomenti where id = p_id or lower(nome) = lower(p_nome)) then raise exception 'argomento_esiste'; end if;
  insert into dvns_os.argomenti (id, nome, icona, colore, gruppo, descrizione) values (p_id, p_nome, p_icona, p_colore, p_gruppo, p_descrizione);
  insert into dvns_os.registro (chi, azione, oggetto, motivo)
    values (io.id, case p_gruppo when 'categoria' then 'Categoria creata' else 'Argomento creato' end, p_nome, 'Da Amministrazione');
end;
$$;
