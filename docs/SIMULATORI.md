# Simulatori

Pagine sotto `/simulatori` per stimare l'effetto di singole misure fiscali o di spesa. Ogni numero
rimanda a una fonte o è etichettato come ipotesi. L'output è sempre scenario, non previsione.

## Architettura

| Strato | Ruolo |
| --- | --- |
| `data/simulatori/<misura>/` | CSV ufficiali e catalogo fonti, pin SHA-256 in `scripts/etl/specs/` |
| `scripts/etl/simulatori_*_build.py` | Costruisce lo snapshot JSON e il receipt |
| `src/data/generated/simulatori-*.receipt.json` | Pin versionato; payload in `dvns_snapshots` o file locale |
| `src/lib/simulatori/contract.ts` | Contratto fail-closed dello snapshot |
| `src/lib/simulatori/*-engine.ts` | Motore puro, unit test |
| `src/lib/simulatori/*-scenarios.ts` | Scenari: legge i parametri dello snapshot, nessun numero fisso |
| `src/app/simulatori/` | Pagine con CSS module `simulatori.module.css`; indicizzate, nella sitemap e nel menu «Simulatori» |

Il simulatore [Legge di Bilancio](/spese/legge-di-bilancio) resta fuori da questo schema: usa
OpenBDAP a livello missione, non il corpus Simulatori.

## Supabase

Un solo posto: lo snapshot JSON va in `dvns_snapshots.documents` con il flusso standard
(`supabase_snapshot_documents.py`), come gli altri studi. Non esiste uno schema dedicato ai
simulatori: duplicherebbe gli stessi dati.

```sh
python3 scripts/etl/simulatori_superbollo_build.py --write --code-sha $(git rev-parse HEAD)
```

Gli hash in `scripts/etl/specs/` sono calcolati sui file come li salva git (fine riga LF).

## Come si potevano spendere

- `data/simulatori/spesa-alternativa/catalogo.json` contiene ogni costo unitario con i due importi
  ufficiali da cui deriva (`da`: dotazione e numero di unità; `per`: importo mensile e mesi) e le
  pagine dei documenti in cui si leggono (`prove`).
- `python3 scripts/etl/simulatori_spesa_alternativa_build.py --verify-sources` ricalcola le divisioni,
  scarica i documenti e cerca ogni importo nella pagina dichiarata. `--write --code-sha SHA` scrive
  payload e receipt.
- L'intervallo si dichiara solo se una fonte dà un minimo e un massimo: non si inventa un margine.
- Le voci pagate ogni anno (stipendi, borse, assegni) restano separate da quelle pagate una volta.

## Modello del superbollo

- Ogni auto in più porta gettito diviso per ente: superbollo e IVA allo Stato, bollo alle Regioni,
  IPT alle Province. Il pareggio è mostrato sia per lo Stato sia per il totale pubblico.
- L'IVA conta solo per la quota davvero aggiuntiva (parametro `quota_iva_aggiuntiva`, default 0):
  chi compra un'auto in più spesso rinuncia ad altre spese che pagano già IVA.
- Per le auto che tornano dall'estero l'IVA non si conta mai: è già dovuta in Italia (DL 331/1993
  art. 38 c. 3 lett. e; DPR 633/1972 art. 7-sexies per il noleggio a lungo termine).
- Il risparmio di chi compra conta solo gli anni in cui la misura vale: lo sconto 185-200 kW vale
  per il solo 2027 (150 euro per un'auto da 192,5 kW), l'abolizione per tutti gli anni di possesso.
- La pagina non espone tutti gli scenari del modello. Con ogni combinazione di ipotesi lo Stato
  perde, quindi mostra la risposta e un solo cursore, la quota di IVA nuova (`SiRipaga` in
  `SuperbolloClient.tsx`): abolizione su un anno, sconto su tre come la relazione tecnica. Il
  confronto è tra le auto in più necessarie al pareggio e le immatricolazioni annue della fascia.
  Gli scenari con auto dall'estero e le basi di costo restano nel modello e nei test di robustezza.
- Il conto per ente (`ContoPerEnte`, `contoAbolizione`) mostra il saldo dell'abolizione per Stato,
  Regioni e Province sull'orizzonte dello snapshot (tre anni), con ipotesi prudente, intermedia e
  ottimista. Un'auto usata che resta in Italia vale quanto una che torna dall'estero: IPT al
  passaggio, bollo ogni anno, nessuna IVA nuova. Il massimo per l'usato è l'aumento dell'export
  2011-2012 dichiarato dalla filiera, fonte di parte. Restano fuori accise e imposta RC auto.
- La sezione sul mercato (`superbollo-contesto.ts`) calcola dalle serie ACI e UNRAE le quote
  sopra 130 kW e dei segmenti di fascia alta. Un anno senza dato viene saltato e dichiarato, non
  messo a zero.
- L'effetto sulle emissioni (studio Bergantino, Intini, Percoco) è descritto a parte e non entra
  nel saldo.
- Il motore rifiuta con `RangeError` input non finiti, negativi o un orizzonte non intero: un dato
  corrotto ferma la pagina invece di mostrare NaN o auto negative. Senza costo da coprire il pareggio
  vale 0 auto, mai un numero negativo. `tests/simulatori-superbollo-robustezza.test.mjs` prova tutte
  le combinazioni di minimo, default e massimo dei cursori di ogni scenario.

## Menu, indicizzazione e costi

- La sezione «Simulatori» di `PRIMARY_NAV` (`src/lib/site-navigation.ts`) alimenta il menu laterale,
  la mappa dei dati della home e la ricerca: una nuova misura va aggiunta lì come pagina figlia.
- `/simulatori` e `/simulatori/superbollo` sono in `PUBLIC_INDEXABLE_PATHS`, quindi nella sitemap.
  Sono un URL ciascuna, senza parametri di query: i cursori cambiano solo lo stato nel browser.
  La pagina del superbollo legge lo snapshot verificato una volta per istanza (`superbollo-store.ts`);
  una visita non avvia acquisizioni né chiamate a fonti esterne.

## Aggiungere una misura

1. Aprire una issue con fonti, periodo e cosa il dato non misura.
2. Aggiungere CSV sotto `data/simulatori/<id>/` e un file `scripts/etl/specs/simulatori-<id>.source.json`
   con hash dei byte.
3. Righe con `misura_id` distinto nello stesso formato di snapshot.
4. Implementare `*-engine.ts` puro + test Node; build Python che rispetta [DATA_IMPORT_STANDARD.md](DATA_IMPORT_STANDARD.md).
5. Pagina `/simulatori/<id>`, voce nell'indice e nel menu «Simulatori», percorso in
   `PUBLIC_INDEXABLE_PATHS`, receipt in `generated-artifacts.json`.
6. Documentare discrepanze tra fonti in `discrepanze[]` nello snapshot, non scegliendo in silenzio.

## Lacune dati (superbollo, dicembre 2026)

- Immatricolazioni annue ufficiali **sopra 185 kW** (stima da turnover parco >130 kW).
- Relazione tecnica originale dell'emendamento (numeri ripresi da stampa).
- Serie completa capitoli 1220/1221 allineata agli articoli ruoli per tutti gli anni PDF.
- Stime indipendenti dell'IVA persa su targhe estere (oltre casi GiF e lettera filiera 2013).
- Differenza residua tra 321,8 mln (RGS cassa + ruoli 2025) e 326,2 mln (Quattroruote/MEF).

## Issue di riferimento

- [#1031](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/1031)