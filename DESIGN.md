# DoveVannoINostriSoldi — Design System

## 01 Overview

**Direzione: “Il registro pubblico.”**

DoveVannoINostriSoldi è un prodotto operativo di consultazione e verifica. Deve sembrare un documento pubblico contemporaneo: carta fredda, inchiostro blu scuro, un accento rosso per azioni ed evidenze e toni petrolio per i dati. Niente pannelli traslucidi, niente bagliori, angoli squadrati per i pannelli di dati.

La direzione è **dati subito, fonte vicina, superfici piatte**.

La schermata deve far capire rapidamente:

1. che cosa si sta guardando;
2. qual è il dato o confronto principale;
3. da quale fonte arriva e quanto è fresco;
4. come approfondirlo fino al record originale.

Una sola metrica può dominare una superficie. Le altre diventano confronti, serie, metadata o dettagli. Grafici e mappe devono ridurre il tempo necessario per capire un pattern, mai decorare uno spazio vuoto.

La domanda sceglie la forma: mappa per geografia, linea per trend, barre o dot plot per confronti, distribuzione/percentili per benchmark, tabella per valori esatti e card per un singolo insight verificabile. Un treemap è ammesso solo per parti additive dello stesso totale, con categorie non sovrapposte, denominatore e copertura dichiarati, etichette leggibili, equivalente tabellare e fallback mobile. Non usare una visualizzazione solo perché più spettacolare.

L'ordine di lettura condiviso è: **dato principale → confronto → contesto → dettaglio → fonte**. Su mobile resta lo stesso ordine semantico: non si anticipa un elenco secondario davanti alla visualizzazione o al confronto che spiega la pagina. La gerarchia deve restare leggibile in scala di grigi attraverso posizione, dimensione, peso, spaziatura e linee; il colore non porta mai da solo la priorità.

Il marchio «D a spicchi» è una D: lo stelo sono le entrate, la pancia è un mezzo grafico a ciambella con le quote reali della spesa pubblica italiana per funzione (COFOG 2024: protezione sociale 42,2%, servizi generali 15,4%, sanità 13,2%, altro 29,2%). Il marchio ha due colori propri, uguali su fondo chiaro e scuro: verde `#0b8a57` per stelo e spicchi, rosso `#e63027` per il primo spicchio. Sono colori del marchio, non token del sito. Geometria, colori e tagli ottici (≥64 px quattro spicchi, 28–63 px tre, ≤27 px due con taglio orizzontale) vivono in `src/lib/brand/mark.ts`; nell'interfaccia il marchio è il componente inline `BrandMark`. Master SVG e logotipi sono in `public/brand/*.svg`; il kit per social e stampa è in `brand/` (con README). Favicon, icone, avatar, immagine Open Graph e kit si rigenerano con `npm run brand:generate` (`brand:check` in CI). Il marchio non è la palette delle visualizzazioni.

I token vivono in `src/app/design-system.css`; la base e la chrome dell'applicazione in `src/app/globals.css`. Nessun colore va scritto a mano in un componente: se manca un token, si aggiunge lì.

## 02 Colors

La palette è carta fredda istituzionale con rosso di segnalazione e petrolio per mappe e serie quantitative. Evitare neon, glow e colori decorativi in competizione con i dati.

### Core tokens

- `--color-bg: #f3f5f7` — fondo applicazione;
- `--color-surface: #e8edf2` — fondo secondario;
- `--color-raised: #ffffff` — superficie dei pannelli;
- `--color-text: #182b3a` — testo principale e fondo dei tooltip;
- `--color-accent: #b42332` — azione ed evidenza;
- `--color-accent-2: #a82b3b` — accento secondario, usato di rado;
- `--color-divider` — separatore calcolato dal testo.

### Rampe tonali

Nel tema chiaro, `--color-neutral-100…900` usa grigi freddi ordinati per luminosità; `--color-accent-100…900` riserva il rosso ad azioni e stati. I passi non implicano un identico contrasto fra famiglie: si verificano le coppie effettive. Palette, motivazioni e soglie sono in [Palette istituzionale](docs/INSTITUTIONAL_PALETTE.md). Le regole d'uso:

- `neutral-200` separatori interni di tabelle ed elenchi;
- `neutral-300` bordo dei pannelli e delle bande;
- `neutral-400` bordo dei controlli (input, bottoni secondari);
- `neutral-600` testo secondario e didascalie;
- `neutral-700` etichette dei pannelli;
- `neutral-800` testo di paragrafo dentro un pannello.

### Status

`--color-positive`, `--color-warning` e `--color-critical` (con i rispettivi `-bg` e `-border`) servono solo agli stati delle fonti e alla freschezza dei dati. Restano dentro il valore tonale del testo: un badge di stato non deve mai gridare più forte di un numero.

`--color-on-strong` e `--color-on-strong-muted` sono i ruoli testuali per le superfici inverse, come i tooltip con fondo `--color-text`. Non usare un passo della rampa neutra come se fosse bianco: i token di foreground dichiarano il rapporto con la superficie e devono essere provati nel browser.

### Tema scuro

Il selettore nell'header salva la scelta nel browser. In assenza di una scelta segue il sistema; se lo storage è bloccato, la selezione resta valida durante la navigazione. Lo script costante di `src/lib/theme.ts` imposta `data-theme` su `<html>` prima del primo rendering, senza rendere dinamiche le pagine statiche. Il controllo React osserva lo stesso attributo e sincronizza cambi di sistema e altre schede.

Il blocco `[data-theme="dark"]` ridefinisce superfici, rampe, stati e serie. Le rampe crescono verso il testo chiaro; il testo sulle superfici inverse diventa scuro. I neutri scuri sono ardesia fredda, la stessa temperatura dell'inchiostro blu del tema chiaro: cambiare tema non deve far sembrare un altro sito. Ogni passo ha la stessa luminanza relativa del valore caldo precedente, quindi i contrasti misurati restano validi. Gli annunci hanno una coppia di token propria. Usa questi ruoli anche per selezioni, hover e tooltip: sfondi bianchi fissi o testo bianco su `--color-text` interrompono il cambio di tema. `npm run test:browser:theme` verifica la preferenza iniziale prima dell'idratazione, persistenza, tastiera, navigazione, sincronizzazione e storage bloccato.

### Significato, confronto e direzione

- **Fatto documentato** e **confronto calcolato** usano tono neutro e un'etichetta testuale.
- **Segnale da approfondire** usa accento più una frase esplicita; non implica spreco o illecito.
- **Dato mancante** usa un ruolo neutro e spiega il motivo; zero, assente e non disponibile restano distinti.
- Verde e rosso indicano un esito positivo o negativo solo quando l'indicatore dichiara una direzione. Per spesa, costo o pagamento, più alto o più basso non è automaticamente migliore.
- Le scale sequenziali rappresentano quantità; le scale divergenti sono ammesse solo attorno a un riferimento dichiarato. Legenda, unità e valore testuale rendono il colore ridondante.

### Token per le visualizzazioni

I dati hanno una palette propria di otto tinte, `--series-1…8`: blu, arancio, verde acqua, oro, magenta, verde, viola, mattone.
- L'ordine è fisso e non si cicla: è quello che supera i controlli per daltonismo (coppie adiacenti), banda di luminosità e contrasto ≥ 3:1 su ogni superficie, in chiaro e in scuro (validatore `dataviz`).
- Una nona serie va in «Altro». Mappe, dispersioni e piccoli multipli usano al massimo i posti 1, 2 e 4.
- Il mattone è l'ultimo posto: il rosso resta per azioni ed evidenze critiche.

Ruoli derivati:
- `--chart-data-primary` (quantità singola) è il blu `--series-1`.
- `--chart-secondary…quinary` sono le serie 2–5.
- `--chart-context` (grigio) è riservato a riferimenti, mediane, valori parziali e «Altro».
- Le grandezze con segno usano la coppia divergente `--series-diverging-neg/mid/pos` (arancio, grigio, blu), mai il rosso delle azioni.
- I confronti tra paesi usano `--chart-country-*`, che sono alias delle serie.
- Un elenco ordinato di enti diversi resta di una sola tinta: il colore segue l'identità, non la posizione in classifica.
- Il testo usa sempre i token di testo, mai il colore della serie.

Ogni sezione del menu ha una tinta della palette (`SECTION_HUES` in `src/lib/section-hues.ts`). La usano l'icona della sezione nel menu e in «Altro in» e, sulla home, i dati di ogni blocco (`sectionHue()`). Sulla home c'è un solo bottone rosso, «Chiedi ai dati»: i collegamenti delle sezioni sono bottoni secondari con bordo d'inchiostro.

Per le composizioni additive (treemap Ministeri / Palazzo Chigi / Regioni) esistono `--chart-category-blue|orange|teal|amber|magenta|green|purple|slate`: stesse famiglie, più scure per reggere testo bianco AA, senza rosso.

Le coroplete regionali usano cinque passi sequenziali `--chart-map-1…5`, dal blu chiaro allo scuro, con contorno `--color-neutral-500` da 1px e valori testuali associati. Il passo più chiaro deve distinguersi dal pannello bianco; i confini restano leggibili anche fra due regioni chiare. Nel tema scuro la quantità crescente usa passi progressivamente più chiari, con la stessa legenda. `--chart-data-primary` e `--chart-data-track` sono i ruoli per serie quantitative senza significato di allarme.

Regione selezionata: contorno `--color-text` da 2px. Regione senza dato: `--color-neutral-200`.

## 03 Typography

Un'unica famiglia: **Geist**, caricata con `next/font/google` e self-hosted. `--font-heading-weight: 600` per titoli ed etichette, 400–600 per il testo. `--font-mono` è riservato a codice, identificativi e valori tecnici; etichette, testo editoriale e titoli usano sempre i token Geist.

### Ramp

Una sola scala per tutte le pagine, in `design-system.css` (`--text-*`): 12 (`--text-2xs` e `--text-xs`), 13, 14, 16, 18, 20, 24, 28 e 32px, più `--text-h1`. Nessun testo sotto i 12px. I moduli CSS non scrivono dimensioni proprie tra 10 e 32px; `tests/design-scale.test.mjs` lo verifica, insieme ai pesi (solo 400, 500 e 600) e alla spaziatura delle etichette maiuscole (`--tracking-caps`, .08em).

- `h1` di pagina: `--text-h1`, da 26px su telefono a 34px da 1280px, peso 600, `--tracking-tight`; uguale su ogni route;
- titolo di sezione: `--text-2xl` o `--text-3xl`; titolo di scheda: `--text-lg`–`--text-xl`;
- corpo: `--text-md` (14px), `line-height: 1.55`; attacco della pagina (`.page-intro p`): `--text-lg`;
- eyebrow sopra un titolo (`.eyebrow`, `.kicker`): `--text-xs`, 600, maiuscolo, `--tracking-caps`, `neutral-600`;
- etichetta di pannello e intestazione di tabella: `--text-2xs`/`--font-size-caption`, maiuscolo;
- didascalia e nota: `--text-xs`, `neutral-600`.

I numeri grandi (cifre principali, punteggi) restano fuori dalla scala con `clamp()` propri. Nessun carattere serif: anche l'atlante della politica usa Geist.

La scala spaziale condivisa è 4/8/12/16/20/24/32px (`--space-1/2/3/4/5/6/8`). Le eccezioni ottiche restano locali e motivate; valori ricorrenti non devono essere riscritti pagina per pagina.

Ogni cifra confrontabile usa `font-variant-numeric: tabular-nums`. Le celle numeriche non vanno a capo: è il contenitore a scorrere.

### Regole sui numeri

Tutto in `src/lib/format.ts`. Sono regole di lettura, non di stile:

- **Separatore delle migliaia sempre** (`useGrouping: "always"`). Il CLDR italiano non raggruppa le cifre a quattro posizioni: “7893” e “1203,55 €” non sono come si scrive un conto pubblico.
- **Decimali fissi nella forma compatta**: due per i miliardi, uno per i milioni. “5 mld €” in mezzo a “10,74 mld €” rompe l'incolonnamento.
- **Una sola unità per colonna** (`compactEuroLike`). Una classifica che passa da “mld” a “mln” a metà elenco costringe a ri-scalare ogni riga: la colonna sceglie l'unità dal valore più grande e la tiene per tutti.
- **Compatto più esatto**: il titolo mostra “70,94 mld €”, la riga sotto “70.936.770.818,54 € esatti”. Il lettore deve poter riconciliare quello che stampiamo con il file della fonte.
- **Mai un numero al posto di un buco**: “Non disponibile” o “non ancora collegata”, mai una stima travestita da dato.

## 04 Elevation

Il sistema è piatto. `--radius-sm/md/lg` valgono `0px` e non vanno sovrascritti.

La gerarchia si costruisce con il fondo e una linea da 1px, non con l'ombra:

- pannello: `--color-raised` + `1px solid --color-neutral-300`;
- pannello di avvertenza: `--color-neutral-100` + bordo `--color-accent-300`;
- riquadro dentro un pannello: `--color-neutral-100` + bordo `--color-neutral-200`.

`--shadow-sm/md/lg` esistono per gli elementi che stanno davvero sopra la pagina — tooltip e overlay — e nient'altro.

I pulsanti, i campi della ricerca globale e i menu a tendina usano `--radius-action`. La freccia dei menu lascia spazio al valore e al bordo. Per i `select` nativi la disegna `globals.css`. Usa `data-own-chevron` soltanto se il controllo include già una freccia, come nella navigazione di sezione.

Per i gruppi di filtri usa `.filter-grid`. Il modulo della pagina definisce le colonne. Tra etichetta e campo ci sono 8px, tra i campi 12px. Campi e pulsante sono allineati in basso e alti almeno 44px. Per i filtri espandibili dei cataloghi riusa `CatalogFilters`.

## 05 Components

### Shell

`.shell` dà a header, nav, main e footer la stessa misura: larghezza piena, `max-width: --max`, `padding-inline: --gutter`. È **fluida**: nessuna superficie ha una larghezza fissa, così la pagina non lascia mai spazio morto su un lato. Il gutter scende da 28px a 20px e poi a 14px sui breakpoint.

### Navigation

Header su una riga con marchio, ricerca e azioni. La navigazione completa si apre dal pulsante nell’header, su desktop e mobile, in un dialogo con sottomenu a fisarmonica e sezione corrente aperta. Il contenuto occupa tutta la larghezza disponibile, senza sidebar fissa. Le pagine interne conservano il selettore delle pagine della sezione. Un percorso più profondo dentro la pagina (`nav[aria-label="Percorso"]`, es. «Appalti pubblici / TED») ha lo stile della traccia del sito ed esiste solo se aggiunge un livello: non ripete «Home / Sezione».

Ogni pagina di una sezione finisce con lo stesso blocco «Altro in <Sezione>» (`SectionContinue`): le altre pagine della sezione, poi le altre sezioni. Viene da `PRIMARY_NAV`, come menu e selettore, e non c'è su home, ricerca, assistente e superfici immersive.

Le tre mappe a schermo intero (Mappa della mobilità, Mappa della politica, Mappa dei Comuni) non mostrano la testata del sito ma condividono una sola barra, `ImmersiveBar` in `src/components/immersive-bar.tsx`, con gli stili `.immersive-bar` in `globals.css`. La barra ha la carta, il filetto e le azioni con bordo della testata del sito. Da sinistra contiene il marchio con «DVNS», il nome della mappa, gli strumenti propri della mappa, «Fonti e limiti», «Torna al sito» e il tema.

Il nome della mappa apre l'elenco delle tre mappe. I nomi stanno in `src/lib/immersive-maps.ts`, lo stesso registro che usano le anteprime in home. I menu della barra si chiudono con un tocco fuori o con Escape, e se ne apre uno alla volta. Su telefono la prima riga ha il marchio, il nome breve della mappa («Mobilità», «Politica», «Comuni»), «Fonti e limiti» come icona, «Sito» e il tema. La seconda riga c'è solo se la mappa ha un controllo proprio: il selettore «Velocità | Tempo reale» o la ricerca dei Comuni. I margini sono il `--gutter` del sito, anche nei pannelli laterali. Le pagine passano solo contenuti (`map`, `tools`, `actions`, `sources`) e non stilano la barra nei propri moduli.

Le mappe dei Comuni e dei ritardi dei treni usano `MapSearchField` per i suggerimenti e `.segmented` per le scelte. I comandi sulla mappa hanno un’area attiva di almeno 44px e usano `--radius-action`. I pannelli sovrapposti seguono lo stesso raggio sui bordi esposti. Il menu condivide fondo, margini e riga attiva con la ricerca globale.

Le viste o le sezioni di uno strumento, come le istituzioni dell'atlante o le sezioni della scheda Comune, usano `.tab-bar`: etichette grigie su un filetto, con quella corrente in inchiostro e una riga di 2px. I pulsanti secondari delle mappe sono `.btn .btn-secondary`. Le cifre chiave usano `.stat-strip` (`.stat-strip-2` in una colonna stretta) e i link verso altre pagine sono i link rossi del sito. I reset dei moduli delle mappe hanno specificità zero (`:where(.immersivePage)`), così non battono i componenti condivisi.

Il riquadro «Velocità» della mobilità è una pagina generata dal progetto di ricerca. Lo script di pubblicazione le aggiunge lo strato DVNS, che carica Geist dalla cartella del riquadro, porta ogni peso a 400 o 600 e ogni corpo sotto i 12px a 12px.

Una scelta (anno, vista, scheda, pagina) è sempre inchiostro: `--color-selected-bg` e `--color-selected-text`. Le scelte esclusive di una pagina (anno, misura, vista) usano un solo componente, `.segmented` in `globals.css`. È fatto di segmenti con bordo, alti 44px, con la scelta in inchiostro; se non entra in un telefono scorre di lato. I moduli aggiungono solo layout. Il rosso pieno resta per l'azione principale (`.btn-primary`, `accent-700` con `accent-800` all'hover) e per le evidenze: una selezione non deve sembrare un invito ad agire. Sotto 1100px la ricerca si apre da un pulsante. Escape chiude la ricerca e restituisce il focus.

Una banda di pubblicazione presenta una frase e il collegamento al report o allo studio. La rotazione ogni sette secondi si ferma con hover, focus, pausa, pagina nascosta e movimento ridotto. I controlli testuali si mostrano al focus da tastiera.

### Dashboard

La home introduce cinque percorsi editoriali: spesa pubblica, Comuni e territori, politica e istituzioni, economia e società, controlli e analisi. Dopo l’introduzione compaiono direttamente le sezioni con titolo descrittivo, anteprima, fonte e collegamento alla dashboard. Non c’è un indice intermedio da cliccare. Il quadro dei conti completo è nella pagina Spesa pubblica (`/spese/panoramica`), raggiungibile direttamente dalle analisi e dalla directory. La ricerca e la mappa completa del sito vengono dopo le analisi. La directory riusa il catalogo di navigazione ed è presente solo nella home, senza duplicati nel footer; le mappe restano raggiungibili da collegamenti testuali. Nessuna numerazione decorativa o slogan nei titoli. La navigazione è condivisa con le pagine interne. Titoli e spaziature più ampi sono un’eccezione editoriale locale, mentre i token e i contratti dei dati restano condivisi.

Le pagine tematiche mostrano prima domanda, dato, periodo e filtri. Fonti, definizioni e limiti estesi rimangono disponibili in dettagli espandibili sotto i risultati; le qualifiche indispensabili per interpretare il valore restano vicine al dato. Usare “Non disponibile” al posto di sigle ambigue, senza confondere celle vuote, oscurate e zero.

### Composizione della spesa

`SpendingComposition` riceve valori assoluti, totale canonico, periodo, perimetro, denominatore e fonte. Lo stato `ready` deve riconciliare la somma al centesimo; `partial` mostra residuo e categorie mancanti senza simulare copertura completa. L'area è proporzionale al valore. Le celle sotto la soglia di leggibilità usano un indice e restano spiegate nella lista; sotto 620px il treemap collassa in lista con barre. Tooltip da tastiera e tabella equivalente non sostituiscono i dati essenziali già visibili.

Use: fotografia additiva dello stesso totale, categorie mutuamente esclusive, copertura verificata. Avoid: trend, ranking preciso, benchmark, categorie sovrapposte, denominatori o periodi diversi.

### Panels

`.panel` più `.panel-title` sono l'unità di base di ogni pagina. Il titolo è un'etichetta, non un titolo tipografico: piccolo, maiuscolo, `neutral-700`.

### Tables

`.table` dentro `.table-scroll`. Le intestazioni di colonna sono maiuscole e piccole; l'intestazione di riga è il nome della riga, in caso normale, con un'eventuale seconda riga di contesto in `small`. Le colonne numeriche usano `.num`.

### Stat strip

`.stat-strip`: una banda bianca divisa in colonne, ognuna con etichetta maiuscola piccola, valore in Geist 600 e nota esplicativa. Le celle condividono le righe della banda (`subgrid`), così i valori restano allineati anche quando un'etichetta va a capo. Con un numero dispari di celle su due colonne, l'ultima occupa tutta la riga. Etichetta, valore e nota sono `display: block` e stanno su righe separate — accostati sulla stessa riga il numero si attacca all'etichetta e diventa illeggibile. Quattro colonne su desktop, due sotto i 900px, una sotto i 620px.

### Bar rows

Il pattern ricorrente `etichetta | traccia | valore`: traccia `--chart-data-track`, riempimento `--chart-data-primary`, valore tabulare a destra.

**Il mese ancora in corso usa `neutral-500` invece del petrolio quantitativo** e porta un asterisco: è un numero destinato a salire e non va confrontato con i mesi chiusi. Un anno già concluso non ha nessun mese in corso — tutte le barre usano il ruolo quantitativo e la nota dice “Anno chiuso: tutti i mesi sono definitivi”. La regola sta in `src/lib/siope-calendar.ts` e decide in base all'anno in cui abbiamo scaricato il file, non al numero del mese.

### Charts

Recharts legge i token: assi e griglia in `--color-neutral-300/600`, serie dai `--chart-*`. I tooltip usano una superficie inversa: fondo `--color-text`, testo `--color-on-strong-muted`, valore `--color-on-strong`.

Dove basta, il grafico è HTML e CSS (barre, donut in `conic-gradient`) invece di una libreria: meno JavaScript e stessa leggibilità.

### Icone

Un solo set, `src/components/icon-paths.ts`, disegnato su griglia 24px con tratto 1.75 e terminali tondi, e reso da `<Icon>`. Lo usa anche l'assistente. Restano esterni solo i loghi di terze parti (`brand-icons.tsx`).

Nei link le frecce non si scrivono nel testo:
- un link interno con freccia usa `.link-arrow`;
- un link esterno usa `.link-external`.

Il glifo è la stessa icona del set, disegnata in CSS, e non va mai a capo da solo.

### Source provenance

Ogni pagina dichiara fonte, data del dato e data del nostro controllo. Se un dato manca si scrive “—” o “non disponibile”: mai una stima al posto di un buco.

### Status

`.status-attiva`, `.status-integrazione`, `.status-mappata`: rettangoli con bordo, nessun raggio, testo in colore di stato.

### Motion

Transizioni brevi (140ms, `--ease-out`) su colore e sfondo. Nessuna animazione d'ingresso. `prefers-reduced-motion` azzera tutto.

## 06 Do's and Don'ts

### Do

- Usare i token: se serve un colore nuovo, si aggiunge a `design-system.css`.
- Comporre le pagine con `.panel`, `.table`, `.stat-strip`, `.notice`, `.btn`; il modulo CSS della pagina copre solo ciò che è davvero specifico.
- Mostrare il valore compatto e quello esatto: “70,94 mld €” con sotto “70.936.770.818,54 € esatti”.
- Far scorrere il contenuto largo dentro il suo contenitore, mai la pagina.
- Spiegare in italiano semplice che cosa misura un numero e che cosa non dimostra.
- Verificare ogni pagina a 320, 375, 768, 1024, 1280 e 1600px: nessun `scrollWidth` maggiore del viewport e nessuno spazio morto asimmetrico.
- Distinguere un dato provvisorio da uno definitivo, nel colore e nelle parole.

### Don't

- Nessuna larghezza fissa sui contenitori di pagina.
- Nessun `border-radius`, gradiente decorativo o ombra sui pannelli di dati.
- Nessun colore aggiunto per “dare varietà”: usare i ruoli quantitativi, istituzionali e di stato dichiarati.
- Nessun colore scritto a mano in un componente o in un modulo CSS.
- Nessun numero senza fonte e senza data.
- Nessuna parola che trasformi un segnale in un'accusa.
- Nessuna etichetta di comodo su un aggregato: se una fetta somma due voci diverse, si chiama con un nome che le contiene entrambe, non con quello della più grande.

L’header mantiene la stessa griglia di 1320px su tutte le route: menu, logo, navigazione, ricerca, tema e account. MCP e GitHub restano nel menu. Panoramica e pagamenti usano la stessa larghezza, mentre le superfici specialistiche possono mantenere una superficie dati più ampia. I filtri della panoramica precedono i dati del rispettivo perimetro: PA, bilancio dello Stato e cassa comunale sono distinguibili anche senza colore.
