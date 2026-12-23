# DoveVannoINostriSoldi

Progetto civico open source per capire, con dati ufficiali, come vengono usati i soldi pubblici italiani.

Riunisce fonti pubbliche sparse su portali diversi e le rende leggibili in un unico posto. Ogni numero mostra **fonte**, **periodo** e **limiti**. Un valore insolito indica dove controllare meglio: non dimostra da solo uno spreco o un illecito.

**Sito:** [dovevannoinostrisoldi.com](https://www.dovevannoinostrisoldi.com)

## Perché esiste

Bilanci, pagamenti, appalti, debito, partecipazioni e fonti istituzionali esistono già, ma spesso sono dispersi, difficili da confrontare o poco leggibili per chi non lavora tutti i giorni con dati pubblici. DoveVannoINostriSoldi prova a ridurre questa distanza: meno opacità, più contesto, più verificabilità.

## Cosa puoi fare in 2 minuti

- Vedere come spendono Comuni, Stato, sanità ed enti pubblici.
- Confrontare territori, amministrazioni e serie storiche.
- Aprire la fonte ufficiale dietro ogni numero.
- Capire rapidamente che cosa il dato misura, e che cosa non misura.
- Fare domande al catalogo dati e al server MCP in sola lettura.
- Simulare la tua busta paga, il superbollo o una Legge di Bilancio scritta da te.
- Leggere gli studi su temi singoli, dai bilanci locali controllati dalla Corte dei conti alle luminarie di Natale.

Oggi il portale copre spesa pubblica (Eurostat COFOG), pagamenti comunali, imprese, istruzione, sanità, pensioni, debito, fondi e progetti, **opere pubbliche (previsto vs effettivo)**, enti, appalti ANAC, povertà, segnali da fonti ufficiali e una pagella politico-economica dei governi. Il [registro fonti](https://www.dovevannoinostrisoldi.com/fonti) elenca 60 collegamenti ufficiali. Il [catalogo MCP](https://www.dovevannoinostrisoldi.com/mcp) espone 103 dataset interrogabili in sola lettura. L’[assistente](https://www.dovevannoinostrisoldi.com/assistente) collega la tua AI personale per conversare sui dati verificati del sito e sui documenti che alleghi.

![Home: percorsi di analisi su spesa pubblica, Comuni, politica, economia e controlli](docs/readme/home.jpg)

| Spesa pubblica | Territori |
| --- | --- |
| ![Spesa pubblica: Eurostat COFOG, bilancio dello Stato e pagamenti dei Comuni](docs/readme/panoramica.jpg) | ![Territori: pagamenti comunali per regione, con filtro anno e metrica](docs/readme/territori.jpg) |

| Pagella dei governi | Atlante Imprese |
| --- | --- |
| ![Pagella politico-economica del governo in carica, con confronto europeo](docs/readme/governi.jpg) | ![Atlante Imprese: imprese attive per Regione, settore ATECO e periodo](docs/readme/imprese.jpg) |

| Atlante Istruzione | Opere pubbliche |
| --- | --- |
| ![Atlante Istruzione: studenti osservati per Regione, anno e percorso](docs/readme/istruzione.jpg) | ![Opere pubbliche: confronto costo previsto e costo effettivo OpenBDAP MOP](docs/readme/opere.jpg) |

| Operatori ANAC | Cosa controllare |
| --- | --- |
| ![Appalti: indice nazionale operatori ANAC](docs/readme/appalti-operatori.jpg) | ![Cosa controllare: segnali da fonti ufficiali, con limiti visibili](docs/readme/controlli.jpg) |

| Catalogo dati | Confronto Comuni |
| --- | --- |
| ![Catalogo dati: dataset integrati, filtri per evidenza e pubblicazione](docs/readme/dati.jpg) | ![Confronto Comuni: quattro profili OpenCivitas e perimetro 2022](docs/readme/confronto-territori.jpg) |

| Debito pubblico | Sanità |
| --- | --- |
| ![Debito pubblico: stock, detentori e interessi da Banca d'Italia ed Eurostat](docs/readme/debito.jpg) | ![Sanità: voci del Conto economico SSN, personale e servizi](docs/readme/sanita.jpg) |

| Spese dello Stato | Povertà |
| --- | --- |
| ![Spese dello Stato: pagamenti OpenBDAP per funzione e amministrazione](docs/readme/stato.jpg) | ![Povertà: indicatori ISTAT assoluta e relativa](docs/readme/poverta.jpg) |

| Studi | Legge di Bilancio |
| --- | --- |
| ![Studi: archivio per tema, ogni studio con un'anteprima grafica](docs/readme/studi.jpg) | ![Legge di Bilancio: mosaico degli stanziamenti per missione e simulazione della manovra](docs/readme/legge-di-bilancio.jpg) |

| Busta paga | Assistente |
| --- | --- |
| ![Busta paga: netto mensile, trattenute e costo azienda per Regione e mensilità](docs/readme/busta-paga.jpg) | ![Assistente: chat sui dati verificati del sito](docs/readme/assistente.jpg) |

| MCP | Comuni in dissesto |
| --- | --- |
| ![Pagina MCP: endpoint pubblico, strumenti list_datasets e query_dataset](docs/readme/mcp.jpg) | ![Comuni in dissesto o in riequilibrio: mappa per Regione ed elenco completo](docs/readme/dissesto.jpg) |

## Cosa trovi sul sito

| Sezione | In sintesi |
| --- | --- |
| [Home](https://www.dovevannoinostrisoldi.com/) | Percorsi di analisi su spesa, territori, istituzioni, economia e controlli |
| [Spesa pubblica](https://www.dovevannoinostrisoldi.com/spese/panoramica) | Spesa PA (Eurostat COFOG), bilancio dello Stato e pagamenti dei Comuni |
| [Imprese](https://www.dovevannoinostrisoldi.com/imprese) | Imprese attive, addetti, localizzazioni e fatturato aggregato (ISTAT) |
| [Istruzione](https://www.dovevannoinostrisoldi.com/istruzione) | Scuola secondaria di II grado per Regione (MIM) e università/ricerca |
| [Povertà](https://www.dovevannoinostrisoldi.com/poverta) | Povertà assoluta e relativa (ISTAT) |
| [Soldi](https://www.dovevannoinostrisoldi.com/spese) | Uscite di cassa comunali (SIOPE), sanità, invalidità, pensioni, ambiente, consulenze |
| [Territori](https://www.dovevannoinostrisoldi.com/territori) | Confronti per Regione e Comune, profili OpenCivitas, CPT e IRPEF MEF |
| [Fondi e progetti](https://www.dovevannoinostrisoldi.com/coesione) | OpenCoesione, PNRR Italia Domani, asili e incarichi PNRR |
| [Opere pubbliche](https://www.dovevannoinostrisoldi.com/opere) | Costo previsto vs effettivo (OpenBDAP MOP), avanzamento e filtri |
| [Spese dello Stato](https://www.dovevannoinostrisoldi.com/stato) | Pagamenti per funzione e amministrazione (OpenBDAP/RGS) |
| [Debito pubblico](https://www.dovevannoinostrisoldi.com/debito) | Stock, detentori, scadenze e interessi (Banca d'Italia ed Eurostat) |
| [Legge di Bilancio](https://www.dovevannoinostrisoldi.com/spese/legge-di-bilancio) | Mosaico degli stanziamenti per missione, in cui l'area di ogni cella segue l'importo, e simulazione della tua manovra (OpenBDAP, competenza A1) |
| [Istituzioni](https://www.dovevannoinostrisoldi.com/istituzioni) | Parlamento, Palazzo Chigi, pagella dei governi, ministeri e regioni |
| [Enti e società](https://www.dovevannoinostrisoldi.com/enti) | Indice PA, schede enti, partecipazioni MEF, appalti per ente |
| [Appalti](https://www.dovevannoinostrisoldi.com/appalti) | Affidamenti, operatori ANAC, TED e confronti verificati |
| [Cosa controllare](https://www.dovevannoinostrisoldi.com/controlli) | Segnali da fonti ufficiali, incarichi e catalogo dati |
| [Assistente](https://www.dovevannoinostrisoldi.com/assistente) | Chat con la tua AI personale, dati verificati del sito e allegati |
| [Fonti](https://www.dovevannoinostrisoldi.com/fonti) | Stato dei collegamenti, catalogo, copertura e calendario |
| [MCP](https://www.dovevannoinostrisoldi.com/mcp) | Catalogo e istruzioni per collegare un client AI in sola lettura |
| [Dati](https://www.dovevannoinostrisoldi.com/dati) | Catalogo integrato (135 dataset) |
| [Studi](https://www.dovevannoinostrisoldi.com/studi) | Paper e analisi per tema: Comuni, conti dello Stato, fisco, welfare, leggi e istituzioni |
| [Simulatori](https://www.dovevannoinostrisoldi.com/simulatori) | [Busta paga](https://www.dovevannoinostrisoldi.com/busta-paga), superbollo e Legge di Bilancio |
| [Report](https://www.dovevannoinostrisoldi.com/report) | Articoli mensili e approfondimenti |

Pagine di dettaglio: [pensioni](https://www.dovevannoinostrisoldi.com/spese/pensioni), [sanità](https://www.dovevannoinostrisoldi.com/spese/sanita), [invalidità civile](https://www.dovevannoinostrisoldi.com/spese/invalidita), [operatori ANAC](https://www.dovevannoinostrisoldi.com/appalti/operatori), [opere pubbliche](https://www.dovevannoinostrisoldi.com/opere), [pagella dei governi](https://www.dovevannoinostrisoldi.com/governi), [confronto Comuni](https://www.dovevannoinostrisoldi.com/territori/confronto), [partecipazioni](https://www.dovevannoinostrisoldi.com/partecipazioni), [studio asili PNRR](https://www.dovevannoinostrisoldi.com/studi/dai-fondi-ai-posti), [bilanci locali e Corte dei conti](https://www.dovevannoinostrisoldi.com/studi/corte-dei-conti-bilanci-locali), [Comuni in dissesto](https://www.dovevannoinostrisoldi.com/comuni/dissesto), [confronta due governi](https://www.dovevannoinostrisoldi.com/governi/confronta), [storico della sanità](https://www.dovevannoinostrisoldi.com/spese/sanita/storico), [incarichi per territorio](https://www.dovevannoinostrisoldi.com/incarichi/territori).

## Come leggere il progetto

Non è un feed di accuse e non è un motore che inventa conclusioni. È uno strumento di lettura:

- separa pagamenti, stanziamenti, costi previsti e stock di debito;
- mostra quando una copertura è parziale;
- espone caveat e perimetro di ogni fonte;
- mantiene visibile il collegamento con l'origine ufficiale del dato.

## Regole in breve

- Nessun numero senza fonte e data.
- Nessun dato inventato o dimostrativo nelle pagine pubbliche.
- Pagamenti, costi previsti, debiti e ipotesi restano separati.
- Un segnale non è una colpa.
- I confronti usano solo misure compatibili.
- Se una fonte non risponde, il problema resta visibile.

Dettaglio: [docs/LEGAL_AND_ETHICS.md](docs/LEGAL_AND_ETHICS.md) e [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Anno e limiti

Su Spesa pubblica, Soldi e Territori puoi scegliere `2024`, `2025` o `2026` (resta nell’URL, es. `/spese/panoramica?anno=2025`).

Limiti importanti:

- ANAC CIG 2025: snapshot mensile verificato, non ricerca live per CIG o fornitore.
- PNRR: perimetro asili e prima infanzia; non include i pagamenti ReGiS né tutto il Piano.
- OpenCivitas 2022: Comuni a statuto ordinario (6.557 enti, 15 Regioni).
- [Pagella dei governi](docs/PAGELLA_POLITICO_ECONOMICA.md): descrive il periodo osservato e il confronto con Francia, Germania e Spagna; non stima quanto sia attribuibile all’esecutivo.
- Assistente: chat multi-turno su `/api/assistant/chat`, con contesto della conversazione e allegati; non risponde su un singolo Comune e non accetta richieste su frode o corruzione. Dettagli in [docs/ASSISTENTE.md](docs/ASSISTENTE.md).
- Contabilità diverse non si sommano (SIOPE, IRPEF, CPT, costi previsti, debiti).

Registro integrato, copertura e caveat: [docs/INTEGRATED_SOURCE_LEDGER.md](docs/INTEGRATED_SOURCE_LEDGER.md).

## Per chi sviluppa

### Avvio locale

Node.js **22.19+**.

```bash
npm ci
npm run dev
```

Apri [http://localhost:3000](http://localhost:3000).

### MCP (assistenti AI)

Server [Model Context Protocol](https://modelcontextprotocol.io/) pubblico, sola lettura:

```text
https://www.dovevannoinostrisoldi.com/api/mcp
```

In locale: `http://localhost:3000/api/mcp`. Pagina catalogo: [/mcp](https://www.dovevannoinostrisoldi.com/mcp). Per evitare errori di configurazione, `POST /mcp` e `OPTIONS /mcp` sono alias compatibili dell'endpoint canonico; `GET /mcp` resta la pagina informativa.

Strumenti principali: `list_datasets`, `query_dataset`.

```json
{
  "mcpServers": {
    "dove-vanno-i-nostri-soldi": {
      "type": "http",
      "url": "https://www.dovevannoinostrisoldi.com/api/mcp"
    }
  }
}
```

Guida completa: [docs/MCP.md](docs/MCP.md). Distribuzione su client esterni: [docs/MCP_DISTRIBUTION.md](docs/MCP_DISTRIBUTION.md).

Il MCP pubblico di [Cruscotto Italia](https://cruscotto-italia.dati.gov.it/about.html#accesso-mcp) (AgID) è un servizio esterno complementare: DVNS non lo inoltra e non lo tratta come dato validato localmente.

### API HTTP

Esempi:

```text
GET /api/spese/comuni
GET /api/territori/irpef?anno=2024&livello=regione
GET /api/controlli
GET /api/opere?cup=…
GET /api/dati/consulenze-legali?q=2024&limit=20
```

Elenco e contratti: documentazione in `docs/` e catalogo su [/mcp](https://www.dovevannoinostrisoldi.com/mcp).

### Controlli prima di una modifica

```bash
npm run ci:static
npm test
npm run build
NEXT_PORT=3218 npm run test:production
```

Il runner produzione avvia e termina il proprio server. Setup Python, test ETL,
verifica snapshot e comandi mirati in [CONTRIBUTING.md](CONTRIBUTING.md).

### Screenshot del README

```bash
DVNS_BASE_URL=https://www.dovevannoinostrisoldi.com npm run readme:screenshots
```

Le catture finiscono in `docs/readme/`. In locale si può puntare a un `next start` sulla stessa porta usata per i test.

### Aggiornamento dati

Gli script in `scripts/etl/` scaricano le fonti ufficiali e producono gli snapshot usati dal sito. Esempio:

```bash
python3 scripts/etl/siope_municipal_snapshot.py --year 2025 \
  --output src/data/generated/siope-municipal-2025.json \
  --detail-output src/data/generated/siope-municipal-detail-2025.json
python3 scripts/etl/opencoesione_snapshot.py --check
python3 scripts/etl/public_debt_snapshot.py --check
```

La route `/debito`, `GET /api/debito` e il dataset MCP `debito_pubblico_italiano`
usano lo stesso snapshot verificato di Banca d'Italia ed Eurostat. Il refresh
live è atomico; la CI delle pull request usa esclusivamente fixture offline.

Politica di freschezza: [docs/FRESHNESS_AND_REFRESH.md](docs/FRESHNESS_AND_REFRESH.md).

### Struttura del repository

```text
src/app/            pagine e API
src/components/     interfaccia
src/lib/            lettura e collegamento dati
src/lib/mcp/        catalogo MCP
src/data/generated/ snapshot verificati
scripts/etl/        aggiornamento fonti
tests/              controlli automatici
docs/               metodo, architettura, note legali
```

## Contribuire

Segnalazioni utili: fonti mancanti, correzioni alle spiegazioni, qualità dei dati, accessibilità. Dal sito puoi usare il pulsante «Segnala un problema», presente in ogni pagina: crea una issue pubblica già strutturata ([docs/SEGNALAZIONI.md](docs/SEGNALAZIONI.md)).

Se vuoi contribuire anche senza scrivere codice, sono utili:

- segnalazioni di fonti ufficiali mancanti;
- controlli sui testi e sulla chiarezza delle spiegazioni;
- verifiche su date, perimetri e limiti esposti nelle pagine;
- feedback su accessibilità e leggibilità.

Prima di una PR leggi [CONTRIBUTING.md](CONTRIBUTING.md).

Il [comando GovCore facoltativo](docs/GOVCORE.md) aggiunge riferimenti pubblici separati alla proiezione degli enti, senza modificare contabilità o attivare lookup nelle pagine.

Ruoli dei maintainer e regole di decisione: [GOVERNANCE.md](GOVERNANCE.md).

Per una vulnerabilità non ancora corretta non aprire una issue: usa il [canale privato](SECURITY.md).

Per una nuova fonte, in issue indica: ente, URL ufficiale, licenza, formato, frequenza, identificativi (IPA, CF, CIG, CUP) e cosa il dato **non** misura.

Richieste della community: [docs/COMMUNITY_FEEDBACK.md](docs/COMMUNITY_FEEDBACK.md).
Coda di sviluppo con priorità e issue: [docs/ROADMAP.md](docs/ROADMAP.md).

## Fondatori

- [@dom_gag_96](https://x.com/dom_gag_96)
- [@fragiannicola](https://x.com/fragiannicola)

## Contributors

<!-- Grazie a tutti i contributori del progetto! -->

<a href="https://github.com/metaforismo"><img src="https://avatars.githubusercontent.com/u/39646696?v=4" width="50" height="50" alt="metaforismo" style="border-radius:50%" /></a>
<a href="https://github.com/domgag96"><img src="https://avatars.githubusercontent.com/u/111145375?v=4" width="50" height="50" alt="domgag96" style="border-radius:50%" /></a>
<a href="https://github.com/sephmartin"><img src="https://avatars.githubusercontent.com/u/275498367?v=4" width="50" height="50" alt="sephmartin" style="border-radius:50%" /></a>
<a href="https://github.com/lucaosti"><img src="https://avatars.githubusercontent.com/u/27920903?v=4" width="50" height="50" alt="lucaosti" style="border-radius:50%" /></a>
<a href="https://github.com/rinocitarella"><img src="https://avatars.githubusercontent.com/u/42648964?v=4" width="50" height="50" alt="rinocitarella" style="border-radius:50%" /></a>
<a href="https://github.com/Elgabor"><img src="https://avatars.githubusercontent.com/u/71511127?v=4" width="50" height="50" alt="Elgabor" style="border-radius:50%" /></a>
<a href="https://github.com/marianimatteo-lexroom"><img src="https://avatars.githubusercontent.com/u/253467472?v=4" width="50" height="50" alt="marianimatteo-lexroom" style="border-radius:50%" /></a>
<a href="https://github.com/nellicus"><img src="https://avatars.githubusercontent.com/u/8770097?v=4" width="50" height="50" alt="nellicus" style="border-radius:50%" /></a>
<a href="https://github.com/Zer0codestuff"><img src="https://avatars.githubusercontent.com/u/105509672?v=4" width="50" height="50" alt="Zer0codestuff" style="border-radius:50%" /></a>
<a href="https://github.com/calca"><img src="https://avatars.githubusercontent.com/u/78342?v=4" width="50" height="50" alt="calca" style="border-radius:50%" /></a>
<a href="https://github.com/saliougaye"><img src="https://avatars.githubusercontent.com/u/72109418?v=4" width="50" height="50" alt="saliougaye" style="border-radius:50%" /></a>
<a href="https://github.com/VoxamVox"><img src="https://avatars.githubusercontent.com/u/178662220?v=4" width="50" height="50" alt="VoxamVox" style="border-radius:50%" /></a>
<a href="https://github.com/danielemeanti23"><img src="https://avatars.githubusercontent.com/u/76477634?v=4" width="50" height="50" alt="danielemeanti23" style="border-radius:50%" /></a>
<a href="https://github.com/not-knope"><img src="https://avatars.githubusercontent.com/u/102312680?v=4" width="50" height="50" alt="not-knope" style="border-radius:50%" /></a>
<a href="https://github.com/superpios"><img src="https://avatars.githubusercontent.com/u/122306526?v=4" width="50" height="50" alt="superpios" style="border-radius:50%" /></a>

## Licenza

Il codice è sotto [GNU Affero GPL v3](LICENSE).

Puoi usare, studiare e migliorare il progetto rispettando l’AGPL (incluso, quando richiesto, il codice sorgente corrispondente). Per un prodotto o servizio proprietario da vendere senza obblighi AGPL serve una [licenza commerciale](COMMERCIAL.md).

Chi pubblica una versione propria deve mostrare “Basato su DoveVannoINostriSoldi (DVNS)” con il link al sito, dichiarare le modifiche e usare un altro nome e un altro logo. Le [condizioni aggiuntive](LICENSE) seguono la sezione 7 dell’AGPL.

I dati di terzi restano sotto le loro licenze: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
