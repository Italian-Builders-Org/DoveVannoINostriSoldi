# Spesa per elezioni, anagrafe e stato civile (`/comuni/anagrafe`)

Issue [#1045](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1045).

## Fonti

| Fonte | Uso |
| --- | --- |
| [OpenBDAP, rendiconti dei Comuni 2021-2025](https://openbdap.rgs.mef.gov.it/IT/FET/Analizza), "Schemi di bilancio": spese e spese correnti per macroaggregato | Missione 01, Programma 07 |
| ISTAT, elenco 2025 dei Comuni | nomi, codici fiscali, Regione |
| [ISTAT, popolazione residente](https://demo.istat.it/), file dal 1° gennaio 2022 al 1° gennaio 2026 | denominatore di ogni anno: residenti al 31 dicembre |
| ISTAT, ricodifica dei Comuni sardi | abbinamento dei codici |
| [OpenCivitas 2023, amministrazione](https://www.opencivitas.it/portale/open-data) | etichetta "Gestione associata" (solo Regioni a statuto ordinario) |
| [Eligendo, archivio storico](https://elezionistorico.interno.gov.it/) | anni di voto nazionale |

URL, byte e SHA-256 sono in `scripts/etl/specs/comuni-anagrafe.source.json`.

Licenze: ISTAT pubblica con CC BY 4.0. I file dei rendiconti OpenBDAP e i file OpenCivitas 2023 non ne
dichiarano una, e lo snapshot li segna «non dichiarata».

## Regole

- Spesa = impegni di competenza del titolo 1.
- Valore in evidenza: stipendi (redditi da lavoro dipendente) per abitante; la spesa totale per abitante sta accanto.
  Gli stipendi risentono delle elezioni circa la metà della spesa totale.
- La fascia di popolazione è quella del 2025 per tutti gli anni, così il gruppo di un Comune non cambia lungo la serie.
- Rendiconto mancante, voce assente, ripartizione incoerente e zero restano distinti.
- Confrontabile: stipendi nel programma sia nel 2025 sia nel 2023. Il 2023 è l'anno senza voto nazionale: chi
  ha stipendi solo negli anni di voto sta registrando le elezioni, non l'ufficio anagrafe.
- Mediana degli stipendi per abitante per fascia, tra i soli confrontabili, con almeno cinque Comuni.
- Il Comune si abbina per codice fiscale e nome; se il codice fiscale porta a un Comune con un altro nome,
  vale il codice ISTAT con lo stesso nome. Né i codici ISTAT dei rendiconti né i codici fiscali dell'elenco
  ISTAT sono sempre giusti (in provincia di Fermo risultano scambiati).

## Cosa non c'è

- Carte d'identità emesse per Comune, addetti all'anagrafe e pratiche per addetto: non pubblicati dal
  Ministero dell'Interno, da ANPR o da OpenCivitas.
- Anagrafe separata dalle elezioni: il bilancio le tiene nello stesso programma.
- Stipendi e spesa per abitante non sono un costo per pratica né una misura di produttività.
- Anche un Comune confrontabile può avere nel programma solo una parte degli stipendi: l'importo è sempre visibile.

## Aggiornare

```bash
python3 scripts/etl/comuni_anagrafe.py --fetch --write
python3 scripts/etl/comuni_anagrafe.py --validate-committed
```

`--fetch` scarica circa 1,9 GB in `.cache/comuni-anagrafe/`. Serve `openpyxl` (`requirements-etl.txt`).
Dopo un nuovo anno aggiorna nel source spec anno, hash, `voteYears` ed `expectedReported`.

## Supabase

Il caricamento è di un maintainer, sul commit unito in `main`:

```bash
python3 scripts/etl/supabase_snapshot_documents.py --code-sha SHA --env-file FILE
```

Verifica (attesi: 7.896 Comuni, 39.480 righe, anni 2021-2025, 12 fonti):

```sql
select f.source_sha256, f.source_bytes,
       jsonb_array_length(d.payload->'comuni'->'rows') as comuni,
       jsonb_array_length(d.payload->'spese'->'rows') as righe,
       d.payload->'years' as anni,
       d.payload->>'observedAt' as letti_il,
       jsonb_array_length(d.payload->'sources') as fonti
from dvns_snapshots.documents d
join dvns_snapshots.files f using (code_sha, path)
where d.code_sha = 'SHA' and d.path = 'src/data/generated/comuni-anagrafe.json';
```

`source_sha256` deve coincidere con `shasum -a 256 src/data/generated/comuni-anagrafe.json`.
