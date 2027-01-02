# Fonti dati

Questa è la mappa iniziale delle fonti. Il criterio è semplice: prima fonti istituzionali nazionali, strutturate e con identificativi stabili; poi portali territoriali e documenti meno standardizzati.

## Registro integrato row-level

Oltre alle pipeline istituzionali descritte sotto, il repository contiene un
rilascio integrato di dataset curati. I conteggi aggiornati (oggi 162 dataset,
21.030.226 righe sorgente, 8.047.880 righe pubbliche, 51.303 elementi
inventariati e 34.071 identità di fonte) e le equazioni di chiusura sono nel
[registro integrato](INTEGRATED_SOURCE_LEDGER.md), che resta la fonte da
consultare quando i numeri cambiano. Anche gli stati di licenza e i comandi di
verifica sono documentati lì.

Il catalogo non promuove una nota secondaria a fonte ufficiale: conserva i
collegamenti pubblicabili e mette in quarantena valori locali, malformed,
sensibili o di processo senza eliminare l'identità. La proiezione row-level
mantiene 8.047.880 righe interrogabili; `not-declared` resta una cautela di riuso,
non un gate che nasconde la riga.

La UI non usa il catalogo come esperienza primaria: 21 percorsi editoriali
e un'anteprima nella pagina Partecipazioni coprono tutti i 135 insiemi,
partendo da anteprime nelle pagine esistenti e arrivando a risultati, limiti,
prime righe, fonte e drill-down completo. Il registro tecnico resta espandibile
per chi deve controllare schema e stato di
pubblicazione. Le schede dataset espongono titolare, periodo di riferimento,
pubblicazione, acquisizione, ultimo controllo e frequenza. I campi non presenti
nel materiale sono indicati come non disponibili, senza ricostruzioni; quando
una riga non porta un URL puntuale, la UI usa il portale canonico dichiarato o
segnala esplicitamente che l’URL non è disponibile. Ricevute e hash del dataset
restano verificabili nel registro di copertura senza creare link circolari.

Per aggiungere una nuova fonte in modo ripetibile (contributor o agente), usa
[DATA_IMPORT_STANDARD.md](DATA_IMPORT_STANDARD.md).

## Pagella politico-economica dei governi

### Confronto di serie esistenti

`/esplora/serie` permette di confrontare da due a quattro serie della stessa
famiglia: undici funzioni COFOG Italia (`gov_10a_exp`, annuale 2014–2024), in
milioni di euro correnti oppure % del PIL, e IPCA totale IT/FR/DE/ES
(`prc_hicp_minr`, `RCH_A`, mensile 1997-01–2026-08). Usa gli snapshot già
validati e non acquisisce nuove fonti. Fonte, copertura, unità, date e hash
restano associati a ogni selezione; i flag stimati/provvisori e le interruzioni
non vengono eliminati. Unità, frequenze o definizioni incompatibili bloccano
il confronto; lacune e zero restano distinti. Specifica e limiti in
[CONFRONTO_SERIE.md](CONFRONTO_SERIE.md).

### Serie della pagella

La pagina `/governi` combina due perimetri che non vanno confusi:

- **voto:** sei serie annuali AMECO della Commissione europea, per Italia,
  Francia, Germania e Spagna; il vintage Spring 2026 contiene osservazioni fino
  al 2024 e previsioni dal 2025, ma il punteggio usa solo le osservazioni;
- **lettura del mandato:** nove grafici AMECO/Eurostat, con frequenza annuale,
  trimestrale o mensile, più un contesto curato da fonti istituzionali. Questi
  dati non cambiano il voto.

I dataset Eurostat sono `prc_hicp_minr`, `une_rt_m`, `lfsi_emp_q`,
`namq_10_pc`, `gov_10dd_edpt1`, `gov_10q_ggdebt`, `gov_10q_ggnfa`,
`namq_10_gdp` e `nama_10_pe`. Le query sono limitate a IT, FR, DE ed ES e i
filtri di unità, settore, voce e destagionalizzazione sono bloccati nel source
spec. Le risposte JSON-stat e lo ZIP CSV AMECO conservano byte, dimensione,
data di acquisizione e SHA-256.

Le serie non misurano la causalità delle decisioni di governo. Il confronto con
gli altri tre paesi riduce alcuni shock comuni, ma non assegna meriti o colpe.
Debito, saldo primario, investimenti, PIL, occupazione e prezzi mantengono unità
e frequenze distinte; non vengono sommati. I valori mancanti non sono
interpolati.

Il riuso segue la [CC BY 4.0 della Commissione europea salvo diversa
indicazione](https://commission.europa.eu/legal-notice_en) e la
[policy di riuso Eurostat](https://ec.europa.eu/eurostat/web/main/help/copyright-notice),
incluse le eccezioni dichiarate dalla fonte. Il refresh controlla le origini
ogni settimana, mentre la pubblicazione effettiva segue la cadenza di ciascun
dataset e passa sempre da una PR.

Contratto, formule, ultimi periodi disponibili e procedura di manutenzione sono
documentati in
[PAGELLA_POLITICO_ECONOMICA.md](PAGELLA_POLITICO_ECONOMICA.md).

## Inflazione IPCA / HICP

La pagina `/inflazione` usa uno snapshot tipizzato dedicato di Eurostat, separato
dalla lettura sintetica presente in `/governi`. La fonte principale è
`prc_hicp_minr` (ECOICOP v2): per l'Italia conserva da gennaio 2022 a novembre
2026 indice con base 2025=100, variazione annua e variazione mensile. Un mese
con flag Eurostat `e` viene mostrato come stima; al controllo del 19 dicembre
2026 nessun mese della serie lo porta.

Il confronto con UE27 e area euro e le 13 divisioni ECOICOP v2 usano novembre
2026, ultimo mese comune completo osservato al controllo del 19 dicembre 2026.
I pesi italiani 2025-2026 arrivano dal dataset `prc_hicp_iw` e sono pubblicati
in per mille: le 13 divisioni riconciliano a 1000 entro il solo errore di
arrotondamento a due decimali. Tasso per divisione e peso del paniere restano
due misure distinte; DVNS non li moltiplica per costruire un presunto contributo
italiano all'inflazione. Eurostat pubblica una serie ufficiale di contributi
all'inflazione annua per l'area euro, ma non è la stessa cosa e non viene usata
come scorciatoia per l'Italia.

IPCA misura prezzi al consumo e non denaro pubblico: non entra nei totali SIOPE,
nei bilanci o nei conti COFOG. NIC e FOI sono indici nazionali ISTAT con pesi,
popolazioni di riferimento e finalità differenti; la pagina rimanda alla nota
ISTAT 2026 invece di trattarli come sinonimi dell'IPCA. Differenze di inflazione
tra paesi o periodi non sono attribuite automaticamente al governo in carica.

Le quattro risposte JSON-stat sono source-locked per endpoint ufficiale,
struttura SDMX, timestamp di aggiornamento, byte e SHA-256. Il controllo offline
è `python3 scripts/etl/eurostat_hicp_snapshot.py --check`; il source lock è
`scripts/etl/specs/eurostat-hicp-2022-2026.source.json`.

Per deflazionare importi su periodi lunghi c'è anche la serie annua
`eurostat-hicp-annuale` (prc_hicp_ainr, Italia, 1996-2025, base 2025=100),
con lo stesso source lock e controllo offline
`python3 scripts/etl/eurostat_hicp_annual_snapshot.py --check`.

## Inflazione FOI · ISTAT

`istat-foi-annuale` raccoglie le medie annue FOI 1996-2025 (indice generale e
senza tabacchi) dai tre dataflow annuali per base (1995, 2010, 2015) e i
coefficienti di raccordo ufficiali dal file allegato a
`DF_BULK_DCSP_FOI1B2025_TB1`. Ogni anno conserva il valore pubblicato nella sua
base; la serie in base 2025 è derivata con quei coefficienti. Il controllo
riconcilia ogni coefficiente con l'indice medio dell'anno base pubblicato nella
base precedente. Controllo offline:
`python3 scripts/etl/istat_foi_annual_snapshot.py --check`.

## Retribuzioni contrattuali · ISTAT

`istat-retribuzioni-contrattuali` è l'indice delle retribuzioni contrattuali per
dipendente (totale economia, dirigenti esclusi), media annua 2005-2025, base
dicembre 2021=100, dal dataflow `155_318_DF_DCSC_RETRCONTR1C_4`. Gli anni prima
del 2021 sono la serie ricostruita da ISTAT nella nuova base. Misura la tariffa
fissata dai contratti, quindi si confronta con un'indennità istituzionale meglio
della retribuzione media BES, che risente della composizione dell'occupazione.
Controllo offline: `python3 scripts/etl/istat_retribuzioni_contrattuali_snapshot.py --check`.

La pagina `/parlamento/indennita` usa questi snapshot insieme a
`camera-trattamento-economico`: indennità lorda dei deputati per anno dai
gradini della Camera e indice delle retribuzioni contrattuali, con il primo anno
comune (2005) uguale a 100, nominali e divisi per il FOI (controllo con HICP).
I contratti di confine sono in `src/lib/data/annual-price-wage-indices-contract.ts`,
il calcolo in `src/lib/deputati-indennita-salari.ts`: un anno mancante in una
serie ferma il build invece di essere interpolato.

## Manovra 2027-2029 dopo la Camera · Camera dei deputati

`/manovra/2027`, le sue pagine di analisi e `/studi/manovra-2027-2029` leggono sei PDF della Camera, la legge 242/2026 in Gazzetta Ufficiale e le tavole del Bilancio in breve
2026-2028 della Ragioneria generale, bloccati per SHA-256 in `scripts/etl/specs/manovra-2027-2029.source.json`: testo A.C. 3174-bis-A/R,
Nota di variazioni, disegno di legge del Governo, Allegato A della seduta 766, dossier di sintesi e dossier sul DPFP.
`/manovra/2027/previsioni` aggiunge crescita, deficit e debito dal riepilogo del testo del Governo (`/manovra/2027/testo-governo`).

- Il 2026 è la legge di bilancio approvata un anno prima, senza le variazioni successive. «2027 previsto» è la colonna 2027 di quella legge.
  Missioni, categorie e imposte del 2026 ricostruiscono all’euro i suoi totali.
- Le missioni del 2027 si confrontano con il 2026 senza i prestiti restituiti (Titolo III). Il rimborso si toglie dal programma che lo contiene,
  non tutto dalla missione 34: nel 2027 sono 2.078 milioni fuori dal debito, 2.052 dei quali nella missione 3. Gli importi per programma vengono
  dagli stati di previsione della Nota di variazioni e devono dare all’euro il Titolo III; il lettore rifiuta un payload che non torna.
- Gli atti della seduta 766 riportano solo il cognome del primo firmatario. Nome, gruppo e scheda vengono dagli Open Data della Camera, già nello
  snapshot `politici-camera-xix.json`: cognome ambiguo, gruppo diverso o firmatario diverso fermano la build.
- I nomi semplici di missioni, imposte e categorie sono nostri: accanto c’è il nome ufficiale nelle tabelle di dettaglio.
- Gli importi del bilancio sono stanziamenti di competenza in euro, integrati (prima e seconda sezione). Azioni, programmi e
  missioni ricostruiscono all’euro i totali del testo del Governo e della Camera.
- «Spese finali» esclude il rimborso dei prestiti. Le quote su 100 euro usano questo totale; la sanità è il programma 3.6 più la missione 20.
- Il conto di tutta la pubblica amministrazione è a legislazione vigente, di ottobre: non va sommato né confrontato riga per riga con il bilancio dello Stato.
- I 798 contributi sono trascritti in `scripts/etl/specs/manovra-2027-odg.transcription.csv` senza indirizzi, codici fiscali,
  contatti o IBAN; ogni importo è ritrovato nella pagina citata. Sono indicazioni al Governo, non pagamenti. Un anno assente è vuoto, non zero.
- `categoria` raggruppa la finalità scritta nell’atto in 13 voci, assegnate leggendo ogni riga; `generica` è l’assenza di un progetto.
- `istat` è il Comune beneficiario oppure quello della sede stampata nell’atto (solo il nome del Comune, mai l’indirizzo). I punti sono in
  `scripts/etl/specs/manovra-2027-odg.punti.csv`, calcolati da `scripts/maps/generate_manovra_points.mjs` sui confini ISTAT.
- Bonus e destinatari nominati citano la frase del comma: ogni cifra mostrata deve comparire nella citazione.
- Le modifiche alle tasse (`fisco`) seguono la stessa regola. Il testo della legge spesso riporta solo il valore nuovo: quello vecchio e le stime
  degli incassi vengono dal dossier del 20 dicembre 2026, con la sua pagina. Le stime del dossier di ottobre riguardano il testo del Governo e qui non
  si usano. Le norme cancellate dalla Camera, come l’addizionale IRES su banche e assicurazioni, stanno in un gruppo a parte e non hanno un comma.
- MCP: `query_dataset` con `dataset: "manovra_2027"` e `table`; legge gli stessi snapshot delle pagine tramite `src/lib/manovra-mcp.ts`.
  Il campo `stato` viene da `iter`: cambia quando si aggiorna lo snapshot. Un filtro che la tabella non usa dà errore.
- Il Senato ha approvato il testo della Camera senza modifiche il 29 dicembre 2026. Con la pubblicazione in Gazzetta Ufficiale si aggiornano `iter` nella spec e il payload.
- I bilanci 2027-2029 delle Regioni non hanno ancora una fonte unica: la pagina lo dichiara e non pubblica valori parziali.

## Editoria, emittenti e Rai nella manovra 2027

La pagina `/manovra/2027/editoria` usa lo snapshot `manovra-2027-editoria`, prodotto da
`scripts/etl/manovra_editoria.py` con il source lock
`scripts/etl/specs/manovra-2027-editoria.source.json` (22 documenti, SHA-256).

- **Fonti:** legge 30 dicembre 2026, n. 242 (Gazzetta Ufficiale); Nota di variazioni A.C. 3174-bis/I;
  allegati tecnici del disegno di legge 2027-2029 e decreti di ripartizione in capitoli 2022-2026
  (MEF e Ministero delle imprese); Conto del bilancio 2022-2025 per capitoli (Ragioneria generale).
- **Perimetro:** due totali distinti. Editoria ed emittenti: azione «Sostegno al pluralismo
  dell'informazione» del MEF e azione di sostegno all'emittenza del Ministero delle imprese, senza il
  contributo Rai del 2024 (cap. 7520). Rai: canone (compresa la quota all'Accademia di Santa Cecilia),
  esenzione anziani e contributo 2024.
- **Fuori totale:** credito d'imposta pubblicità (cap. 7811), Poste (cap. 1502, l'editoria non è
  separabile nel capitolo; quanto va agli editori è nello snapshot dei beneficiari), credito d'imposta
  carta e prepensionamenti (commi 694-696).
- **Grandezze:** stanziato è la competenza di legge, senza decreti in corso d'anno (compresi i
  Milleproroghe); definitivo, impegnato, pagato e arretrati vengono dal conto del bilancio. Il pagato
  è il trasferimento dello Stato a Presidenza del Consiglio, Ministero delle imprese e Rai, non quanto
  ricevono giornali ed emittenti. Il Fondo pluralismo si divide in corso d'anno tra le due
  amministrazioni: il confronto corretto è sulla somma.
- **Effetto manovra:** «già previsto» è la colonna a legislazione vigente del disegno di legge, non il
  valore 2027 scritto nella legge di bilancio 2026 (per la Rai differiscono di 5,8 milioni, che non sono
  una scelta di questa manovra).
- **2028 e 2029:** previsioni della stessa legge; il rifinanziamento del Governo (50 milioni) vale solo nel 2027.
- **Mancante e zero:** `null` è un capitolo o una norma che in quell'anno non c'è; `0` è scritto a zero.

Rigenerazione: `python3 scripts/etl/manovra_editoria.py --fetch --write`; controllo senza rete con `--check`.
Caricamento su Supabase (maintainer):
`python scripts/etl/supabase_snapshot_documents.py --code-sha SHA --env-file /percorso/.env.local`.

## Contributi a giornali, radio e TV: chi li riceve

La pagina `/editoria` usa lo snapshot `editoria-beneficiari`, prodotto da
`scripts/etl/editoria_beneficiari.py` con il source lock
`scripts/etl/specs/editoria-beneficiari.source.json`.

- **Giornali e radio nazionali:** elenchi «Contributi erogati» del Dipartimento per l'informazione e
  l'editoria: 2022, 2023 e 2024 completi, 2025 solo anticipo. L'anno è quello di competenza del
  contributo, pagato di norma l'anno dopo: non si somma allo stanziato dello stesso anno.
  I periodici editi all'estero del 2023 esistono solo in PDF; non c'è un elenco 2025 per periodici
  per l'estero, consumatori, non vedenti e Radio Radicale.
- **Radio e TV locali:** graduatorie definitive 2026 del Ministero delle imprese (DPR 146/2017),
  radio e TV, commerciali e comunitarie. Sono importi assegnati, non pagamenti, e possono cambiare
  per ricorsi. Comprendono una quota del Fondo pluralismo, per questo superano il capitolo 3125.
- **Poste Italiane:** compensazioni liquidate per gli sconti postali ai prodotti editoriali, per anno
  di pagamento (2022-2025); un anno può saldare trimestri di anni precedenti.
- **Unione delle righe:** due anni sono la stessa testata se coincidono il titolo o il codice fiscale,
  quando nell'anno identificano una sola testata. Il codice fiscale serve al collegamento e non è
  pubblicato. `null` significa assente dall'elenco di quell'anno.
- **Riconciliazioni:** numerazione senza buchi, anticipo più saldo uguale al totale, posizioni
  consecutive e somma delle righe uguale alle risorse stampate. Gli elenchi dei giornali non stampano
  un totale: il totale mostrato è la somma delle righe.

Rigenerazione: `python3 scripts/etl/editoria_beneficiari.py --fetch --write`; controllo con `--check`.

## Emendamenti alla legge di bilancio 2027 · Camera dei deputati

La pagina `/parlamento/emendamenti` (sezione Istituzioni) usa lo snapshot
`camera-emendamenti-bilancio-2027`: le proposte emendative al disegno di legge
C. 3174-bis pubblicate dalla V Commissione della Camera nell'elenco della seduta
del 23 novembre 2026, con la pagina ufficiale di ogni proposta (testo,
firmatari, esito di ammissibilità).

- Fonte: `documenti.camera.it/apps/emendamenti` (elenco e pagina singola);
  source lock in `scripts/etl/specs/camera-emendamenti-bilancio-2027.source.json`
  con byte e SHA-256 dell'elenco e manifest SHA-256 delle pagine.
- Licenza: le pagine non dichiarano una licenza propria; riuso con citazione
  della fonte, come per le altre pagine della Camera già usate dal sito.
- Fatti della fonte: numero, articolo, firmatari, esito, annotazione, proposte
  identiche. L'ETL rifiuta esiti non previsti e ogni differenza tra elenco e
  pagina (numero, primo firmatario, numero di firme, esito).
- Campi letti dal testo, sempre con la frase di origine: Comuni nominati dopo
  «comune di», «comuni di», «città di» e riconosciuti nell'elenco ISTAT (gli
  omonimi restano non attribuiti) e spesa dichiarata con formule esplicite
  («è autorizzata la spesa di», «con una dotazione di», «un contributo di»).
  Un importo senza anni resta senza totale triennale; gli importi non vengono
  mai sommati tra proposte.
- Dalle clausole di copertura («si provvede», «mediante corrispondente
  riduzione», «a valere su») si legge solo se citano il FISPE (art. 10, c. 5,
  DL 282/2004) o il Fondo per le esigenze indifferibili (art. 1, c. 200,
  L. 190/2014): altra copertura e nessuna clausola restano distinte.
- I testi identici sono le annotazioni «ident.» dell'elenco, raggruppate; le
  firme condivise contano i gruppi di tutti i firmatari. Maggioranza e
  opposizione sono una collocazione del sito (`COALITION_BY_GROUP`), dichiarata
  in pagina.
- La mappa «Dove finirebbero i soldi» somma la spesa dichiarata solo per le
  proposte che nominano un solo Comune e legano l'importo agli anni 2027-2029,
  regione per regione e per partito del primo firmatario; le copie identiche
  contano una volta. È il totale chiesto, non un costo stimato né una spesa
  approvata (`buildMoneyMap` in `src/lib/manovra-emendamenti.ts`).
- Gruppo e circoscrizione del primo firmatario vengono da
  `politici-camera-xix`; chi non è in quell'anagrafica resta senza gruppo.
- Il JSON completo non è versionato: come per `/manovra`, nel repository c'è la
  ricevuta (`camera-emendamenti-bilancio-2027.receipt.json`) e il payload sta in
  `dvns_snapshots`. Senza payload corrispondente alla ricevuta la pagina mostra
  lo stato «dati non disponibili».

Rigenerazione: `python3 scripts/etl/camera_emendamenti_bilancio_2027.py --fetch --write --code-sha SHA`,
poi `python scripts/etl/supabase_snapshot_documents.py --code-sha SHA --env-file /percorso/.env.local`.
Il contratto di confine e la vista sono in `src/lib/manovra-emendamenti.ts`.

## Licenze software, cloud e IA della PA · Consip, ANAC, SIOPE

La pagina `/appalti/licenze-software` (sezione Appalti, issue #886 e #1012) usa
lo snapshot `pa-licenze-software`, che mette accanto misure ufficiali senza
sommarle:

- **Ordinato su convenzioni Consip** (CC BY 4.0): CSV annuali degli ordini in
  convenzione 2024-2026 da `dati.consip.it`, filtrati sulle famiglie Microsoft
  Enterprise Agreement, Licenze Software Multibrand e Prodotti Software On
  Premise. Il produttore viene dal nome del lotto con regole chiuse nello spec;
  un lotto non riconosciuto blocca la pubblicazione. Red Hat e SUSE sono marcati
  open source perché la fonte li chiama così. Gli storni negativi concorrono col
  loro segno, come in `consip-ordini`.
- **Ordinato sul MePA** (CC BY 4.0): categorie «Licenze software-Mepa Beni» e
  «Licenze software-Mepa Servizi». Le righe delle licenze non portano il numero
  di ordini: resta `null`, non zero.
- **Aggiudicato ANAC** (CC BY-SA 4.0): procedure con CPV della divisione 48 della
  coorte CIG 2025, dagli artefatti `anac-procurement-cpv` e
  `anac-entity-procurement-page` già nel repository (shard verificati contro i
  loro `meta.json`). Aggiudicatario attribuito solo per aggiudicazioni a un
  singolo operatore; nomi degli enti dal dump IPA. Contiene anche ordini Consip.
- **Pagato SIOPE**: codice 5205 «Licenze software» degli enti sanitari presenti
  in `siope-nonmunicipal-detail.json`; non è il totale nazionale.
- **Ordinato sugli accordi quadro Public Cloud** (CC BY 4.0): CSV annuali degli
  ordini su accordi quadro 2024-2026 da `dati.consip.it`, solo gli accordi il cui
  nome inizia con «PUBLIC CLOUD» (IaaS, PaaS e SaaS). Cloud Enabling e Servizi
  applicativi in ottica cloud sono consulenza e restano fuori. Il servizio viene
  dal nome dell'accordo, il fornitore dal nome del lotto; un accordo Public Cloud
  non classificato o un lotto con due fornitori blocca la pubblicazione. I lotti
  della prima edizione IaaS e PaaS non nominano il fornitore: restano «non
  indicato», non vengono ripartiti.
- **Contratti 2025 che nominano un prodotto IA** (ANAC, CC BY-SA 4.0): i 12 ZIP
  mensili CIG 2025 bloccati in `anac-cig-2007-2025.source.json` e lo ZIP
  aggiudicazioni bloccato in `anac-awardees.source.json`. Candidati: CIG il cui
  lotto o oggetto di gara nomina OpenAI/ChatGPT, Copilot, Gemini (solo in
  contesti che escludono gli omonimi), Claude/Anthropic o DeepL. Ogni candidato
  ha una classe in `scripts/etl/specs/pa-software-ia-2025.classification.json`
  (solo IA, misto, formazione, accordo quadro, escluso, con motivo): un
  candidato non classificato o una classe per un CIG sparito blocca l'ETL. Si
  sommano solo i contratti «solo IA» con esito AGGIUDICATA, con l'importo di
  aggiudicazione (o a base se ANAC non lo pubblica); annullati, senza esito, a
  importo zero o con aggiudicazioni discordanti sono contati a parte. Il tetto
  dell'accordo quadro CRUI con OpenAI resta separato. Tipo di stazione
  appaltante dalla categoria IPA (dataset `categorie-enti`, bloccato con
  SHA-256), abbinata per codice fiscale; ogni categoria ufficiale ha
  esattamente un gruppo.

Nessuna stima di risparmio: nessuna fonte ufficiale pubblica il costo di
un'alternativa equivalente. Source lock in
`scripts/etl/specs/pa-licenze-software.source.json` (byte, SHA-256 e
Last-Modified dei CSV Consip, del dump IPA e delle categorie IPA). Il JSON completo non è
versionato: nel repository c'è la ricevuta
(`pa-licenze-software.receipt.json`) e il payload sta in `dvns_snapshots`.

Rigenerazione: `python3 scripts/etl/pa_licenze_software.py --fetch --write --code-sha SHA`
(con i ZIP ANAC in `.cache/anac/cig/` e `.cache/anac/aggiudicazioni_csv.zip`,
oppure `--cig-dir` e `--awards`),
poi `python scripts/etl/supabase_snapshot_documents.py --code-sha SHA --env-file /percorso/.env.local`.
Il contratto di confine e la vista sono in `src/lib/pa-licenze-software.ts`.

## Contatore busta paga · stima illustrativa

La pagina `/busta-paga` stima un cedolino da lavoro dipendente privato (12, 13
o 14 mensilità, senza familiari a carico): IRPEF a scaglioni 2026 con
detrazione art. 13 TUIR, contributi INPS IVS ordinario ≈ 9,19%, addizionale
regionale con scaglioni e aliquote MEF 2026 per tutte le Regioni (soglie
preferenziali Lazio, Umbria, FVG, Valle d'Aosta), addizionale comunale come
media regionale MEF, mappa coropletica del netto per Regione a parità di RAL,
e ripartizione illustrativa della sola IRPEF erariale sulle missioni OpenBDAP
Legge di Bilancio. Il lordo si inserisce come RAL o come stipendio mensile
lordo (RAL = mensile × mensilità).

Gli oneri del datore sono voci distinte, non una percentuale unica. INPS:
IVS datore 23,81% (quota del 33% FPLD), NASpI 1,61%, CUAF 0,68%, malattia
2,22% dove il profilo la prevede, maternità 0,46%, fondo di garanzia TFR
0,20%, più CIGO 1,70% (4,70% per gli operai edili) e CIGS quota datore 0,60%
nei profili industria ed edilizia. Base imponibile tagliata al massimale
122.295 € della circolare INPS 30 gennaio 2026, n. 6. TFR = retribuzione /
13,5 (art. 2120 c.c.), di cui 0,50% è il contributo all’INPS (art. 3, L.
297/1982). INAIL è un tasso per mille illustrativo sulla RAL (tariffe D.I.
27 febbraio 2019; l’oscillazione 2026 è nel D.I. 2 aprile 2026), non il premio
della PAT. Il FIS non è nel profilo commercio. Una media giornalistica del
31% della RAL non è applicata. Il grafico a colonne ha la RAL in euro
sull’asse orizzontale, da 5.000 a 100.000 € a passi di 5.000, senza filtri:
ogni passo ha tre colonne annue, RAL dipendente, netto dipendente e costo
azienda (RAL più INPS, INAIL e TFR). Dal netto mensile o annuo si risale alla
RAL più vicina. Card
social firmata con tag @DVNSoldi. Non è una busta paga reale né
cassa SIOPE.

## Cuneo fiscale · OECD Taxing Wages

La pagina `/cuneo-fiscale` pubblica il cuneo fiscale italiano da OECD Taxing
Wages (dataflow `DSD_TAX_WAGES_COMP@DF_TW_COMP` v2.1). Il profilo prodotto è
persona single senza figli al 100% del salario medio (`S_C0`, `AW100`): non è
una busta paga reale, non è IRPEF MEF territoriale e non è un pagamento SIOPE.

Il cuneo medio (`AV_TW`) è in percentuale del costo del lavoro. Le componenti
IRPEF e contributi lavoratore/datore restano in percentuale del lordo: i due
denominatori non vengono confusi. Per ogni anno italiano lo snapshot verifica
che `(IRPEF + SSC lavoratore + SSC datore) / (100 + SSC datore)` riconcili
`AV_TW` entro un milionesimo di punto. Il confronto con Francia, Germania,
Spagna e media OECD usa lo stesso profilo dal 2015 al 2025. La serie AW67 è
conservata solo come controllo rispetto a Eurostat `earn_nt_taxwedge`.

La pubblicazione [Taxing Wages 2025](https://doi.org/10.1787/b3a95829-en) è
CC BY 4.0. I quattro CSV SDMX sono source-locked per URL, byte e SHA-256.
Controllo offline: `python3 scripts/etl/oecd_taxing_wages_snapshot.py --check`.

## PIL e conti nazionali · Eurostat

La pagina `/pil` pubblica il prodotto interno lordo italiano da Eurostat SEC 2010
(`namq_10_gdp` trimestrale e `nama_10_gdp` annuale). Livelli nominali
(`CP_MEUR`) e reali a volumi concatenati 2020 (`CLV20_MEUR`), crescita a/a e
t/t, quote della domanda (`P3`, `P51G`, `P6`, `P7` in `PC_GDP`) e confronto di
crescita reale con Francia, Germania e Spagna restano nature e serie distinte.

Non è cassa SIOPE né uno stanziamento di bilancio. L’export netto mostrato in UI
è solo la differenza ufficiale P6 − P7, dichiarata come derivata. Nessuna
attribuzione automatica al governo in carica: la stessa famiglia macro della
pagella `/governi` viene letta qui senza voto.

Le cinque risposte JSON-stat sono source-locked per endpoint ufficiale, struttura
SDMX, timestamp di aggiornamento, byte e SHA-256. Il controllo offline è
`python3 scripts/etl/eurostat_gdp_snapshot.py --check`; il source lock è
`scripts/etl/specs/eurostat-gdp-2015-2026.source.json`.

## Disuguaglianza del reddito · Eurostat EU-SILC

Il corpus integrato pubblica per l'Italia due indicatori annuali della
distribuzione del reddito disponibile equivalizzato: `gini` (coefficiente di
Gini, scala da 0 a 100) e `s80s20` (rapporto tra il quintile superiore e quello
inferiore). Sono 24 righe per gli anni di indagine EU-SILC 2014-2025. `Anno
redditi` conserva separatamente il 2013-2024 di riferimento: per l'Italia
Eurostat usa il precedente anno solare.

Le risposte JSON-stat ufficiali `ilc_di12` e `ilc_di11` sono fissate per URL,
filtri, dimensioni, struttura SDMX, `sourceUpdated`, byte e SHA-256. Il parser
legge i numeri come decimali e genera il PSV con le colonne `Indicatore`, `Anno
rilevazione`, `Anno redditi`, `Valore`, `Unità`, `Stato` e `URL fonte`; uno zero
resta distinto da una cella mancante e il flag Eurostat `b` viene conservato.
La fonte dichiara aggiornamento 8 giugno 2026; la data di pubblicazione della
distribuzione non è dichiarata.

Il riuso riguarda i dati statistici Eurostat secondo la Decisione 2011/833/UE
e il copyright notice della fonte, senza estendere una licenza ai contenuti
editoriali. L'indicatore è separato dalle serie di povertà e BES, non misura
spesa pubblica e non costruisce classifiche. Controllo offline:
`python3 scripts/etl/eurostat_inequality_corpus.py check`; source lock:
`scripts/etl/specs/eurostat-inequality.source.json`.

Il periodo è valorizzato per 88 dataset su 135 soltanto quando il confine è
ricavabile da una colonna temporale dedicata (`anno`, `data`, `esercizio`,
`dal`/`al`, `periodo_*`, `source_year`, `data_aggiornamento`) o dal contratto
esplicito di un aggregato derivato. Gli anni presenti solo in testo libero o
negli URL non vengono usati. I 47 dataset senza un confine non ambiguo restano
quindi su “Non disponibile”; gli estremi futuri degli incarichi descrivono la
durata dichiarata del record e non una data di pubblicazione o acquisizione.

Due insiemi `catalog-only` espongono anche il denominatore fisico usato nella
verifica. OpenCUP contiene 11.942.784 record CSV, mentre 11.991.275 è il numero
di linee fisiche di dati: il delta di 48.491 deriva da newline dentro campi
quotati. Consip conserva 1.028.559 unità fisiche, formate da 1.028.557 record
validi e 2 frammenti malformati che non vengono ricostruiti.

## Tier 1: infrastrutture nazionali

### SIOPE / SIOPE+
**Titolari/gestori:** RGS e Banca d'Italia.  
**Uso:** incassi e pagamenti degli enti pubblici.  
**Join:** ente, periodo, codifica gestionale/contabile.  
**Nota:** SIOPE contiene dati per oltre 10.000 enti. SIOPE+ è l'infrastruttura degli ordinativi di pagamento e incasso; non va confusa la frequenza del flusso operativo con la frequenza del dato pubblico esposto dalla dashboard.

Nelle graduatorie comunali, la Provincia viene dall'associazione tra `ANAG_ENTI_SIOPE` e `ANAG_REG_PROV` del registro ufficiale SIOPE. La Regione è quella della sede legale ottenuta tramite codice fiscale da IPA: non indica necessariamente il luogo fisico in cui ogni pagamento produce effetti.

La pipeline tipizzata comprende ora **incassi e pagamenti COMUNE 2024-2026**, da ZIP distinti
`https://www.siope.it/documenti/siope2/open/last/SIOPE_ENTRATE.<anno>.zip` e
`SIOPE_USCITE.<anno>.zip`, con lo stesso registro `SIOPE_ANAGRAFICHE.zip` e il medesimo join
esatto IPA su codice fiscale. Il core ETL è condiviso, gli artifact e i contratti runtime no.
Gli incassi sono flussi mensili di cassa: **non accertamenti o entrate di competenza**.
Non si calcolano saldi, residui fiscali o indicatori di efficienza; il 2026 può essere parziale.
Assenza di movimento osservato (`null`) e valore osservato zero restano distinti.

Il refresh è unico e **giornaliero alle 04:29 UTC**, non orario. Hash SHA-256 riguardano tutti
i byte acquisiti; data di acquisizione e controllo sono distinte dai validator HTTP e da una
data di pubblicazione non dichiarata (`publicationDate: null`). Per questi ZIP entrate la
licenza non è verificata: `license: not-declared`, senza attribuire quella di altri dataset.
Spec, vocabolario dei titoli, coperture e comandi offline sono descritti in
[SIOPE_MUNICIPAL.md](SIOPE_MUNICIPAL.md).

Province, Regioni comprese le Province autonome e Città metropolitane usano gli stessi ZIP
ufficiali delle uscite, ma una proiezione separata con comparti rispettivamente `PRO`, `REG`
e `PRO`. Il censimento include tutti i tipi SIOPE, mentre i pagamenti pubblicati sono solo
dei tre perimetri territoriali e delle ASL (comparto `SAN`). Le ASL conservano le voci
gestionali sanitarie originali e sono accessibili da `/dati/siope-uscite-asl`;
sono pagamenti di cassa, distinti e non sommabili al Conto Economico SSN. Le identità sono unite a IPA esclusivamente per codice fiscale
esatto e intervallo temporale; zero osservato, assenza di movimenti e errore di join restano
distinti. File, hash, provenienza, release e comando di rigenerazione sono in
[SIOPE_NON_MUNICIPAL.md](SIOPE_NON_MUNICIPAL.md).
L'acquisizione e la pubblicazione di queste proiezioni sono manuali: la cadenza dei file
ufficiali non modifica né sostituisce il refresh giornaliero dei flussi comunali.

### OpenBDAP
**Titolare:** Ragioneria Generale dello Stato.  
**Uso:** bilancio dello Stato, spesa, SIOPE, opere pubbliche, PNRR e altri domini.  
**Accesso:** catalogo e API OData ufficiali.
**Endpoint implementati:** pagamenti dello Stato e `GET /api/opere?cup=...` per le opere pubbliche MOP.

Per i pagamenti dello Stato, i rilasci `PBS_SPE_Mxx_*` sono mensili e cumulati dal 1° gennaio al mese contabile indicato. I rilasci `PBS_SPE_RND_*` sono consuntivi annuali: per una query con il solo anno vengono preferiti quando disponibili, mentre query mensili e storico restano esclusivamente sulla serie mensile. Le serie non vengono sommate o mescolate.

Quando OpenBDAP non risponde, il consuntivo 2025 viene letto da `rgs-state-payments-2025.json`: capitoli del rendiconto sommati per amministrazione e missione, campo `Pagato CS` (competenza più residui). Il totale, 1.154.165.459.883,84 euro, coincide al centesimo con quello letto dalla serie `PBS_SPE_RND_*`. Mancano categorie economiche, canali di pagamento e mesi: restano non disponibili. Rigenerazione e controllo offline: `node scripts/etl/rgs_state_payments_annual.mjs --write | --check`.

La pagina Ministeri usa invece `2025_RND_SPE_ELB_CAP_001`, rendiconto elaborabile per capitolo: 5.395 righe, 41 colonne e 15 amministrazioni. L'ETL `scripts/etl/rgs_ministries_account.py` blocca la pubblicazione se cambiano file, schema, anno, amministrazioni o identità contabili. CP (competenza), RS (residui) e CS (cassa) restano campi distinti. La scheda di questo specifico rilascio dichiara CC BY 3.0; la licenza non viene estesa ad altri dataset RGS.

Il connettore MOP legge prima i metadati e lo schema ufficiale. Gli alias tecnici delle colonne vengono scoperti a ogni controllo e accettati soltanto se nome, significato e tipo restano quelli previsti dal contratto. Questo evita di pubblicare valori nella colonna sbagliata dopo una modifica della fonte.

Al controllo del 3 agosto 2026, lo schema dichiarava 560.245 codici locali di progetto e 541.539 CUP distinti. La ricerca usa il CUP esatto e interroga soltanto le righe necessarie: non scarica oltre mezzo milione di opere durante una richiesta web.

Per ogni opera manteniamo distinti:

- costo previsto e costo effettivo;
- finanziamenti statali, europei, territoriali, privati e altre fonti;
- finanziamenti ancora da trovare;
- date previste e date effettive;
- avvisi sulla qualità del dato.

La sezione `/opere` (menu Fondi e progetti → Opere pubbliche) offre:

1. riepilogo grafico (avanzamento; previsto vs effettivo per settore in scala
   logaritmica) e subito sotto l’elenco sfogliabile offline del sottoinsieme
   **confrontabile** (previsto e effettivo entrambi &gt; 0), con filtri settore /
   categoria / avanzamento / stato;
2. ricerca CUP live su OpenBDAP sotto l’elenco, per confronti fuori snapshot.

Ogni riga mostra se l’opera è in corso o conclusa e, quando disponibili, le
date di esecuzione previste ed effettive: su un’opera in corso lo scostamento
non è un bilancio finale.

Lo snapshot `mop-comparable-browse` non è l'intero catalogo nazionale e **non
contiene regioni**: le colonne ufficiali MOP non le espongono. Sulla scheda
`/progetti/[cup]` resta il blocco costi previsto/effettivo. API live:
`GET /api/opere?cup=…`. Anteprima fuori snapshot asili: `/progetti/[cup]?fonte=mop`.

Gli avvisi su tempi, costi o copertura finanziaria hanno uso di screening. Indicano cosa verificare e includono spiegazioni alternative plausibili. Non classificano automaticamente un'opera come spreco, irregolarità o illecito.

### Rendiconto RGS: consulenze e lavoro parasubordinato

La pagina `/spese/consulenze` usa i rendiconti elaborabili per piano di
gestione 2024 e 2025, risorse `spd_rnd_spe_elb_pig_01_2024` e
`spd_rnd_spe_elb_pig_01_2025`. I due CSV ufficiali sono bloccati per URL,
dimensione, SHA-256 e schema; le landing collegate dichiarano CC BY 3.0.

La selezione contiene 268 righe contabili e mantiene distinti anno,
amministrazione, centro di responsabilità, missione, programma, capitolo e
piano di gestione. `Pagato CS` ammonta a 113.570.396,41 euro; 153 righe hanno
uno zero osservato. Sono aggregati di rendiconto, non contratti, beneficiari o
prestazioni individuali, e il confronto fra amministrazioni non è una
classifica di efficienza.

### Spesa del Bilancio dello Stato per territorio destinatario 2023

La pagina `/spese/territoriale` usa il record RGS
`SRS_SPE_BIL_SPESR_001`: 20.268 righe sorgente, organizzate in 5.067
combinazioni territorio/titolo/categoria/missione con quattro misure separate.
Il CSV CP1252 da 3.933.609 byte è bloccato con SHA-256; la singola landing non
dichiara una licenza e il portale non gliene attribuisce una.

Italia, cinque macroaree e venti Regioni sono livelli sovrapposti e non vengono
sommati. Valore assoluto, quota di PIL, euro per abitante ed euro per km²
restano misure distinte; i denominatori delle ultime tre sono calcolati
dall'editore ma non versionati nel record. Una riga assente non diventa zero.

### Spesa del Bilancio dello Stato per territorio destinatario 2008-2022

Gli esercizi 2020, 2021 e 2022 della stessa serie `SRS_SPE_BIL_SPESR_001`
entrano nel corpus integrato come tre dataset `rgs-spesa-statale-regionalizzata-*`
(19.356, 19.872 e 20.260 righe). Il source lock
`scripts/etl/specs/rgs-spesa-statale-regionalizzata-2020-2022.source.json`
vincola byte e SHA-256 dei CSV originali, conservati come gzip deterministico in
`tests/fixtures/rgs-state-budget-territorial/`, e per ogni anno righe,
dimensioni, zeri pubblicati e riconciliazione tra Italia, Regioni e
ripartizioni. `scripts/etl/rgs_spesa_statale_regionalizzata_corpus.py --check`
ricostruisce le proiezioni dalla fonte e le confronta con il corpus.

Gli esercizi dal 2008 al 2013 entrano come seconda fetta, con un proprio lock
`scripts/etl/specs/rgs-spesa-statale-regionalizzata-2008-2013.source.json` e gli
stessi controlli: sei dataset, da 20.248 a 20.712 righe l'uno, 122.400 in tutto.
Ogni fetta si pubblica una volta sola con `--slice`; `--check` le verifica tutte.
Italia, Regioni e ripartizioni riconciliano entro 0,33 milioni in ogni anno.

Gli esercizi dal 2014 al 2019 chiudono la serie come terza fetta
(`rgs-spesa-statale-regionalizzata-2014-2019.source.json`): sei dataset, da 18.328
a 20.428 righe l'uno, 116.804 in tutto, con scarti entro 0,40 milioni. Per il 2016
la pagina `/content/…` dell'anno non esiste: il lock usa la scheda ufficiale
`/opendata/spd_srs_spe_bil_spesr_01_2016`.

Lo schema cambia fra annualità: dal 2008 al 2019 e nel 2020 e 2021 c'è un'ottava
colonna vuota; le categorie sono 15 dal 2008 al 2010 e 16 poi, e non coincidono con
il 2023; la missione 033 «Fondi da ripartire» compare dal 2008 al 2017 e nel 2021, e manca nel 2018, 2019, 2020 e 2022. Come nel 2023, i file contengono righe della categoria 09
con missione 034 «Debito pubblico» anche se la scheda descrive la spesa al netto
degli interessi: il corpus le conserva come pubblicate. Il pacchetto CKAN riporta
`cc-by`, ma pagina e file non dichiarano una licenza: lo stato resta
`not-declared`.

### Spesa statale consolidata, Enti e Fondi per territorio 2008-2023

La stessa pubblicazione RGS («Spesa Statale Regionalizzata - Pagato
Regionalizzato») ha, accanto alla serie Bilancio, tre serie territoriali con un
pacchetto CKAN e un file da 104 righe per anno (26 territori per 4 misure):
`SRS_SPE_PAR_SPESR_001` (spesa consolidata), `SRS_SPE_PAR_SPENT_001` (spesa
degli Enti oggetto della pubblicazione) e `SRS_SPE_PAR_SPFON_001` (spesa
effettuata attraverso i Fondi oggetto della pubblicazione). Entrano nel corpus
come tre dataset, uno per serie con tutti gli esercizi dal 2008 al 2023 e la
colonna `Anno`: `rgs-spesa-statale-regionalizzata-consolidata`, `-enti` e
`-fondi`, 1.664 righe l'uno. Con poche righe per anno un dataset per esercizio
avrebbe moltiplicato ricevute e voci di catalogo senza aggiungere controllo.

La scheda CKAN della consolidata ripete la descrizione della serie Bilancio
(«al netto degli interessi sul debito pubblico, dei fondi e degli enti»), ma gli
importi sono da 2,2 a 2,6 volte quelli del Bilancio (#728). Il perimetro è
quindi verificato sui dati: per ogni anno e per ognuno dei 26 territori,
Bilancio + Enti + Fondi = Consolidata entro 15 centesimi di milione. Lo scarto
massimo misurato è 0,13 milioni (Abruzzo 2008, Sardegna 2022), quello nazionale resta entro
0,12: sono gli arrotondamenti a due decimali delle componenti. La parte
Bilancio è la somma per territorio delle righe in valori assoluti delle fixture
2008-2022 e, per il 2023, dello snapshot tipizzato. Se l'identità non torna,
`scripts/etl/rgs_spesa_regionalizzata_consolidata_corpus.py` si ferma.

Il lock `scripts/etl/specs/rgs-spesa-regionalizzata-consolidata-enti-fondi.source.json`
vincola per ognuno dei 48 file byte e SHA-256 dell'originale, conservato come
gzip deterministico in `tests/fixtures/rgs-spesa-regionalizzata/`, date CKAN
(creazione, ultima modifica, dati osservati), righe, zeri e riconciliazione tra
Italia, Regioni e ripartizioni (entro 0,05 milioni), oltre ai residui
dell'identità per anno. `--check` ricostruisce le proiezioni dalla fonte e le
confronta con il corpus; `--input-dir` accetta i CSV originali con il nome del
pacchetto CKAN. I file hanno due formati: fino al 2021 importi senza virgolette
e una quinta colonna vuota, poi importi fra virgolette e, per Consolidata
2022-2023 ed Enti 2023, nessuna colonna vuota. Per il 2016 la pagina
`/content/…` non esiste e il lock usa `/opendata/<pacchetto>`, come per il
Bilancio. Il file non elenca quali enti e quali fondi siano compresi.
Licenza `not-declared`: i pacchetti riportano `cc-by`, pagine e file no.

### Conto Economico degli enti del SSN 2024

**Dataset:** `spd_ssn_cce_elb_voccn_01_2024`, Modello di rilevazione del Conto Economico degli enti del SSN.
**Titolare:** Ragioneria Generale dello Stato · Data Warehouse RGS.
**Periodo:** consuntivo 2024; i dati sono osservati al 10 febbraio 2026. Il catalogo package è stato creato/modificato l'11 febbraio 2026; le tre pagine di landing risultano aggiornate il 16 febbraio 2026.
**Licenza catalogata:** Creative Commons Attribution (`cc-by`); la pagina metadati collega alla [CC BY 3.0 Unported](https://creativecommons.org/licenses/by/3.0/). Non viene attribuita una versione diversa da quella indicata dalla fonte.
**Formato:** CSV UTF-8, separatore `;`, virgolette doppie, terminatori CRLF; 76.124 righe dati e 11 colonne. La risorsa CSV e l'identificativo OData sono registrati nel source lock `scripts/etl/specs/ssn-cce-2024.source.json` insieme a dimensione e SHA-256.

**Landing ufficiali:** [enti](https://bdap-opendata.rgs.mef.gov.it/content/2024-modello-di-rilevazione-del-conto-economico-degli-enti-del-ssn), [nazionale](https://bdap-opendata.rgs.mef.gov.it/content/2024-modello-di-rilevazione-del-conto-economico-degli-enti-del-ssn-livello-nazionale), [regionale](https://bdap-opendata.rgs.mef.gov.it/content/2024-modello-di-rilevazione-del-conto-economico-degli-enti-del-ssn-livello-regionale). Il [package_show OpenBDAP](https://bdap-opendata.rgs.mef.gov.it/SpodCkanApi/api/3/action/package_show?id=94083af2-a542-482d-8ad6-5877d04cd1ca) fornisce licenza e metadati del pacchetto. La risorsa collegata per le definizioni del modello è il [report ufficiale PDF](https://bdap-opendata.rgs.mef.gov.it/sites/default/files/metadata_updfile/report/5424_Modello%20di%20rilevazione%20del%20Conto%20Economico.pdf); CSV e OData restano le risorse machine-readable usate dall'ETL.

Il dato è un **Conto Economico consuntivo** e quindi una contabilità economica: non è una serie di pagamenti di cassa SIOPE. La pagina e l'API mantengono le voci contabili pubblicate dalla fonte:

- `BA2080` · `Totale Costo del personale`;
- `BA1350` · `B.2.A.15) Consulenze, Collaborazioni, Interinale e altre prestazioni di lavoro sanitarie e sociosanitarie`;
- `BA1750` · `B.2.B.2) Consulenze, Collaborazioni, Interinale e altre prestazioni di lavoro non sanitarie`;
- `BA0390` · `B.2) Acquisti di servizi`;
- `BZ9999` · `Totale costi della produzione (B)`.

La fonte non pubblica una categoria chiamata “gettonisti” o “cooperative”: non usiamo queste parole come sinonimi e non deduciamo il tipo di contratto dal nome della voce. Il totale nazionale proviene esclusivamente da `SSN_CCE_NAZ_VOCCN_001`; gli aggregati regionali esclusivamente da `SSN_CCE_REG_VOCCN_001`. Il CSV enti (`SSN_CCE_ELB_VOCCN_001`) alimenta soltanto il dettaglio: le 21 righe `Codice Ente SSN = 999` sono escluse dall'elenco e usate per controllare gli aggregati regionali, evitando il doppio conteggio. I codici 041 e 042 sono mantenuti separati perché la fonte distingue le due Province autonome. Non sono classifiche di efficienza, qualità sanitaria, fabbisogno o frode.

La rigenerazione offline è fail-closed:

```bash
python3 scripts/etl/ssn_cce_snapshot.py \
  --input /percorso/94083af2-a542-482d-8ad6-5877d04cd1ca.csv \
  --national-input /percorso/SSN_CCE_NAZ_VOCCN_001.json \
  --regional-input /percorso/SSN_CCE_REG_VOCCN_001.json \
  --output src/data/generated/ssn-cce-2024.json \
  --generated-at 2026-08-22T00:00:00Z
python3 scripts/etl/ssn_cce_snapshot.py --check
```

Il refresh interrompe l'operazione se cambiano URL, hash, dimensione, colonne, tipo di rilevazione, codici delle voci, righe duplicate o riconciliazioni nazionale/Regione/ente.

Il monitor delle fonti non scarica questi input durante una richiesta del sito: l'health endpoint
riporta per ciascuno dei tre dataset lo stato dell'ultimo source lock verificato, dimensione, SHA-256,
righe attese e landing ufficiale. L'artifact JSON viene inoltre vincolato a bytes e SHA-256 in fase
di import. Se il lock, lo schema, l'hash o l'artifact non coincidono, l'import e la pubblicazione
falliscono chiusi; nessun refresh silenzioso sostituisce lo snapshot.

### BDNCP / ANAC
**Titolare:** ANAC.  
**Uso:** contratti pubblici, CIG, stazioni appaltanti, aggiudicazioni e ciclo di vita.  
**Accesso ufficiale:** [catalogo open data](https://dati.anticorruzione.it/opendata/dataset), [Analytics appalti](https://dati.anticorruzione.it/superset/dashboard/appalti/), [documentazione OCDS](https://dati.anticorruzione.it/opendata/ocds_it) e [Swagger OCDS](https://dati.anticorruzione.it/opendata/ocds/api/ui).
**Freschezza:** gli open data sono pubblicati mensilmente, dal 2023 anche tramite file delta; il cruscotto Analytics dichiara aggiornamento settimanale e ANAC documenta endpoint API OCDS. Il portale non garantisce qui la disponibilità runtime di tali endpoint.
**Licenza della distribuzione CIG 2025 usata nella replica:** CC BY-SA 4.0, come dichiarato nelle pagine delle singole risorse CSV.
**Stato:** l'applicazione pubblica il profilo minimizzato di ogni ente IPA con codice fiscale valido e univoco, inclusi quelli senza CIG nella coorte, nell'artifact `src/data/generated/anac-entity-procurement-page/` (meta più 256 shard). I dati ANAC entrano nel profilo soltanto dopo il join esatto e risolto tra AUSA e CF dell'amministrazione; il valore AUSA e i CF degli operatori non sono pubblicati. La scheda `/enti/[codice]` mostra il riepilogo e `/enti/[codice]/appalti` il drill-down SSR paginato con ranking per numero e valore attribuibile, stati di conflitto/assenza e link al dettaglio CIG ufficiale. Il perimetro è CIG pubblicati nel 2025, tutti i dodici mesi, snapshot cross-temporale: non è copertura nazionale corrente e l'importo è quello di aggiudicazione dichiarato, non un pagamento. Il loader verifica offline source spec, parent lock, provenance, hash/bytes dei 256 shard, schema, privacy e riconciliazioni; assenza, identity drift o tampering non diventano zeri. Il [contratto separato](./research/ANAC_AWARDEES_COVERAGE.md) resta aggregate-only e misura i full snapshot `aggiudicatari`/`aggiudicazioni`, il codice fiscale e il join `CIG + id_aggiudicazione`; non va confuso con l'artifact pagina.

I file CIG, aggiudicazioni, aggiudicatari ed esecuzione restano dataset distinti. Verranno collegati solo tramite identificativi ufficiali, in particolare `CIG` e `id_aggiudicazione`: il nome testuale di un fornitore non è una chiave affidabile. In caso di RTI o più aggiudicatari, l'importo di aggiudicazione non deve essere contato una volta per ogni componente.

### IPA
**Titolare:** AgID.  
**Uso:** anagrafe canonica degli enti, Codice IPA, codice fiscale, sito istituzionale, categoria.  
**Freschezza:** dataset Enti con aggiornamento giornaliero.  

**Ruolo:** base per scoprire i siti istituzionali e alimentare il crawler di Amministrazione Trasparente.

Risorse integrate:

- Enti: chiave `Codice_IPA`, con codice fiscale e codici territoriali come identificativi separati;
- Unità Organizzative: chiave globale `Codice_uni_uo`, relazione all'ente via `Codice_IPA` e gerarchia dichiarata via `Codice_uni_uo_padre`;
- Aree Organizzative Omogenee: chiave globale `Codice_uni_aoo`, relazione all'ente via `Codice_IPA`;
- amministrazioni centrali: categoria IPA `C1`; i ministeri vengono distinti dalla PCM con i codici natura, non dal testo della denominazione.

Le UO non hanno un campo semantico che certifichi “dipartimento”, “direzione generale” o “ufficio”. Queste qualifiche richiedono un crosswalk ufficiale con regolamenti e sezioni Amministrazione Trasparente.

### Bilanci consuntivi Istat delle Regioni 2024

**Titolare:** Istat.

**Periodo:** consuntivo definitivo 2024, pubblicato il 5 maggio 2026.

**Perimetro:** 22 amministrazioni individuali: 15 Regioni ordinarie, 5 Regioni speciali e 2 Province autonome. I tre fogli aggregati Italia/ordinario/speciale servono solo come contesto e non vengono sommati alle amministrazioni.

**Misura pubblicata:** impegni per Titolo. Pagamenti di competenza e sui residui restano fuori da questa vista.
**Licenza:** non dichiarata sulla pagina o nell'archivio verificato; non ne viene attribuita una.

L'ETL `scripts/etl/istat_regions_account.py` blocca archivio ZIP, workbook spese, 25 fogli, coordinate e totali ufficiali. Per ogni amministrazione i sei Titoli devono riconciliarsi con il `TOTALE GENERALE DELLE SPESE`. La pagina non usa una mappa perché 22 amministrazioni non corrispondono alle 20 geometrie regionali e non calcola valori pro capite finché popolazione e mapping non sono bloccati sullo stesso periodo.

## Tier 2: trasparenza distribuita

### Conti Pubblici Territoriali
**Titolare:** Dipartimento per le Politiche di Coesione e per il Sud.

**Uso:** entrate e spese effettivamente incassate e pagate, territorializzate nello stesso conto consolidato.

**Accesso:** [Catalogo Open CPT](https://politichecoesione.governo.it/it/politica-di-coesione/misurazione-valutazione-e-trasparenza/la-misurazione-delle-politiche-di-coesione/conti-pubblici-territoriali-cpt/i-dati/catalogo-open-cpt/).
**Copertura integrata:** serie 2000-2023 del perimetro Pubblica Amministrazione consolidata, 19 Regioni e Province autonome di Trento e Bolzano.

Lo snapshot unisce soltanto `EN_PA_CEMACRO` e `SP_PA_CEMACRO`, appartenenti alla stessa release e base di cassa. Gli input sono bloccati con SHA-256; una modifica della fonte interrompe l'ETL finché schema e risultati non vengono ricontrollati. Il valore derivato è `entrate meno spese`. È chiamato saldo contabile territoriale e non residuo fiscale: non misura pressione fiscale, qualità dei servizi, merito politico o trasferimenti netti tra territori. Il pro capite 2023 usa la popolazione residente ISTAT al 31 dicembre 2023; per gli altri anni resta `null` finché non viene integrata una serie demografica annuale verificata. I 21 denominatori sono una normalizzazione manuale della tavola ufficiale: oltre all'hash del PDF, l'ETL blocca il mapping ordinato con un secondo SHA-256 per rendere visibile qualunque modifica o scambio fra territori. Le condizioni di riuso sono registrate come nota per ciascun input e vanno controllate sulla relativa scheda ufficiale: le note legali generali del sito non sostituiscono eventuali indicazioni specifiche della risorsa.

La rigenerazione è intenzionalmente fail-closed: scaricare le tre distribuzioni dagli URL registrati nel manifest corrente, quindi eseguire:

```bash
python3 scripts/etl/cpt_regional_fiscal_snapshot.py \
  --revenue /percorso/en_pa_cemacro.csv \
  --expenditure /percorso/sp_pa_cemacro.csv \
  --population /percorso/CENSIMENTO-E-DINAMICA-DELLA-POPOLAZIONE-2023.pdf \
  --output src/data/generated/cpt-regional-fiscal.json \
  --observed-at 2026-08-20T22:46:15Z
```

`--observed-at` indica quando gli input sono stati verificati, non l'anno di aggiornamento dei dati. Se URL, hash, dimensione, schema o copertura cambiano, l'ETL deve fallire: prima di aggiornare le costanti occorre ricontrollare la nuova release e rieseguire l'intera suite.

### Redditi e variabili IRPEF comunali MEF

**Titolare:** MEF – Dipartimento delle Finanze.

**Uso:** contribuenti, reddito complessivo e imponibile, imposta netta dichiarata e addizionali dovute su base comunale.

**Release integrata:** anno d'imposta 2024, dichiarazioni 2025, pubblicata il 23 aprile 2026.

**Licenza:** CC BY 3.0.

Il CSV ufficiale contiene 7.896 Comuni e una riga residuale `Mancante/errata`.
Quest'ultima partecipa soltanto alla riconciliazione nazionale e non viene
distribuita artificialmente. Le celle oscurate dal MEF per segreto statistico
restano `null`: gli aggregati interessati espongono un subtotale noto e lo
stato parziale, non un totale stimato.

L'imposta netta è un valore dichiarato/calcolato, non gettito totale o cassa
riscossa. Non viene sottratta alle spese o al saldo CPT e non consente inferenze
su evasione, frode, responsabilità individuali o qualità amministrativa.
Manifest, hash, schema, definizioni e procedura di refresh sono documentati in
[MEF_IRPEF_COMUNALE.md](MEF_IRPEF_COMUNALE.md).

### Principali grandezze IVA MEF

**Issue #388.** Quattro export ufficiali della Navigazione dinamica del
Dipartimento delle Finanze: dichiarazioni 2024 e 2025 (anni d’imposta 2023 e
2024), classificazioni Regione e Sezione di attività, mantenute separate.
Pubblicazioni del 16 aprile 2025 e 23 aprile 2026, acquisite e controllate
l’11 settembre 2026. Licenza **CC BY 3.0 IT**, verificata sulle singole tabelle.

Il bundle espone 93 righe, compresi i totali pubblicati dalla fonte. Ammontare
e media, originariamente in migliaia di euro, sono convertiti esattamente in
centesimi; frequenze e numero contribuenti restano conteggi distinti. Celle
soppresse, mancanti e zeri osservati sono stati diversi. I codici attività
sono qualificati per edizione; Trento e Bolzano hanno ID distinti anche quando
condividono il codice sorgente `04`.

Sono dichiarazioni, non incassi, stime di evasione o valore aggiunto dei conti
nazionali. Non è disponibile un incrocio regione × attività. IRES e IRAP non
sono inclusi. Questa integrazione espone fonte, API e MCP, senza nuova UI.

- API: `/api/tributi/iva?anno=2025&taglio=regione&limit=50&offset=0`.
- MCP: `query_dataset` con `dataset: "mef_iva"`, `year: 2025`,
  `breakdown: "regione"` (oppure `"attivita"`). Anno e taglio obbligatori.
- [Contratto, URL, acquisizione e verifiche](research/MEF_IVA.md).
- [Tabella ufficiale 2025 per regione](https://www1.finanze.gov.it/finanze/analisi_stat/public/index.php?tree=2025CIVATOT020201).

### VAT gap Italia DG TAXUD

**Issue #387 (fonte #4).** Workbook ufficiale *VAT-GAP-2025-Tables-of-Country-Chapters.xlsx*
della Commissione europea (DG TAXUD), foglio **IT** soltanto. Report 2025,
pubblicazione 8 dicembre 2025; acquisizione e controllo 13 settembre 2026.
Byte 102793, SHA-256
`7662fdd6da02d5acca385cca5f1ed5a5fbad3655105f8f0f490d433e472c75fa`.

Lo snapshot tipizzato espone VTTL, VAT revenue e VAT compliance gap per
2019–2023 più la stima rapida 2024 (`2024 (e)`), con composizione o/w del VTTL
dove la fonte la pubblica (nel 2024 le componenti sono `X` → `unavailable`).
Gli importi in milioni di euro diventano centesimi esatti; la quota gap sul
VTTL è in milionesimi di unità. Licenza XLSX: `not-declared` (evidenza PDF
CC BY 4.0 citata senza inventare un id sul workbook).

Non è evasione accertata, non è il tax gap MEF e non è l’economia non osservata
ISTAT. Nessuna media UE in questa slice. Fonte + API + MCP, senza pagina UI.

- API: `/api/tributi/vat-gap` e `/api/tributi/vat-gap?anno=2023`.
- MCP: `query_dataset` con `dataset: "eu_vat_gap_italy"` e `year` opzionale.
- [Contratto, celle e verifiche](research/EU_VAT_GAP_ITALY.md).
- [Landing ufficiale VAT gap](https://taxation-customs.ec.europa.eu/taxation/vat/fight-against-vat-fraud/vat-gap_en).

### Permessi di costruire ISTAT (tavole a.1–a.4)

**Issue [#379](https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/379).** Zip ufficiale
*Tavole-16giugno2026.zip* dalla landing
[Statistiche sui permessi di costruire – Anno 2025](https://www.istat.it/tavole-di-dati/statistiche-sui-permessi-di-costruire-anno-2025/)
(pubblicazione 17 giugno 2026; acquisizione e controllo 22 settembre 2026).
Byte 968604, SHA-256
`d6edee1c0e0ad579e82e9f8efe9d09a89244936e874018234d98a5662ade5876`.

Lo snapshot tipizzato espone le sole tavole introduttive nazionali a.1–a.4
(2015–2025): nuova residenziale, ampliamenti residenziali, nuova e ampliamenti
non residenziali. Conteggi, volumi (m³) e superfici (m²); `soldi.present` false.
Licenza zip: `not-declared` (note legali / open data ISTAT citate come evidenza
senza inventare CC BY sul payload).

Non è MOP/OpenBDAP `/opere`, non è SIOPE, non è quotazioni OMI. Nessuna
geografia regionale in questa slice. Fonte + API + MCP + pagina `/edilizia`.

- API: `/api/edilizia/permessi-costruire`, `?anno=2025&tavola=a1`.
- MCP: `query_dataset` con `dataset: "istat_permessi_costruire"` e filtri
  opzionali `year` / `table` (`a1`–`a4`).
- [Contratto e verifiche](ISTAT_PERMESSI_COSTRUIRE.md).

### Tax gap nazionale MEF (Relazione evasione 2025)

**Issue #474 (epic #387, fonte #1).** PDF ufficiale *Relazione sull'economia non
osservata e sull'evasione fiscale e contributiva 2025*, versione del file
23 ottobre 2025 (data di pubblicazione non verificata); acquisizione e controllo 13 settembre 2026. Byte 3840500,
SHA-256
`6d45f5de74f65dbd6a6df1eb61cdc5102641978ddfb58bc34c12cff4ef1bd4ef`.

Lo snapshot tipizzato espone Tab. I.1 (gap in milioni di euro) e Tab. I.2
(propensione) per gli anni 2018–2022, solo livello nazionale. Gli importi
diventano centesimi; la propensione è in decimi di punto percentuale. Le
forchette min/max restano forchette. Licenza PDF: `not-declared`.

Non è evasione accertata, non è il VAT gap UE e non è l’economia non osservata
ISTAT. Fonte + API + MCP, senza pagina UI.

- API: `/api/tributi/tax-gap`, `/api/tributi/tax-gap?anno=2022`,
  `/api/tributi/tax-gap?anno=2022&imposta=iva`.
- MCP: `query_dataset` con `dataset: "mef_tax_gap_nazionale"` e filtri
  opzionali `year` / `tax`.
- [Contratto, pagine e verifiche](research/MEF_TAX_GAP_NAZIONALE.md).
- [PDF ufficiale](https://www.mef.gov.it/export/sites/MEF/documenti-pubblicazioni/rapporti-relazioni/documenti/Relazione-evasione-fiscale-e-contributiva-2025_2310_ore1230.pdf).

### Aggregati fiscali PA · Eurostat `gov_10a_taxag`

**Issue #486 (epic #484).** Statistics API JSON-stat 2.0, Italia, settori
`S13` / `S1311` / `S1313` / `S1314`, anni 2014–2025. Asset pinnato:
60 453 byte, SHA-256
`bf54d20f263e6e3083a19e2ca48580639cc2ec90930050c8bc6ec073884802a1`,
`updated` 2026-07-21, struttura `GOV_10A_TAXAG` 68.0. Acquisizione e
controllo 14 settembre 2026. Licenza `CC-BY-4.0`.

Lo snapshot tipizzato espone 14 voci (totale imposte+contributi, gettito
fiscale, IVA, imposte sul reddito persone/società, contributi, ecc.) in
centesimi di euro. Le celle non pubblicate dalla fonte (es. imposte su
`S1314`) restano assenti. Riconciliazioni fail-closed:
`D2_D5_D91 = D2 + D5 + D91` e totale = tasse + `D61` dove entrambe le parti
esistono.

Non è cassa SIOPE `/entrate`, non sono dichiarazioni MEF, non è tax gap.
`S1311` non significa denaro trattenuto a Roma. Fonte + API + MCP, senza UI.

- API: `/api/tributi/taxag`, `/api/tributi/taxag?anno=2025&settore=S13&voce=D211`.
- MCP: `query_dataset` con `dataset: "eurostat_taxag"` e filtri opzionali
  `year` / `sector` / `tax`.
- Source lock: `scripts/etl/specs/eurostat-taxag-2014-2025.source.json`.
- Offline: `python3 scripts/etl/eurostat_taxag_snapshot.py --check`.
- Guida API: [Eurostat API getting started](https://ec.europa.eu/eurostat/web/user-guides/data-browser/api-data-access/api-getting-started).

### Sanità 2016-2025 · Ragioneria generale dello Stato, Eurostat e OCSE

La pagina `/spese/sanita` parte dalle tavole del rapporto n. 13 della Ragioneria
generale dello Stato sul monitoraggio della spesa sanitaria. File, byte e SHA-256
sono in `scripts/etl/specs/sanita.source.json`; `scripts/etl/sanita.py` li legge.

- **Spesa sanitaria corrente**: contabilità nazionale. La spesa per Regione viene
  invece dai conti economici delle aziende: i due totali sono vicini ma diversi e
  la pagina non li mescola.
- **Risultato**: differenza tra ricavi e costi prima delle coperture. Sotto un euro
  per abitante, in più o in meno, il conto è mostrato in pareggio.
- **Spesa dei cittadini**: spese sanitarie comunicate al sistema Tessera sanitaria,
  ticket compresi. Non si somma alla spesa delle famiglie di Eurostat.
- **Rinunce, medici, posti letto, speranza di vita, popolazione**: Eurostat, dato
  mancante lasciato vuoto. **Tempi di attesa**: OCSE.
- **Controlli**: Regioni, componenti e voci dei cittadini devono dare i totali
  nazionali pubblicati; in caso contrario script e lettore si fermano.
- **API**: `/api/sanita/quadro` e `/api/sanita/enti`. MCP: `dati_sito`, codice `sanita`.

### Esiti degli ospedali e dipendenze 2020-2025 · AGENAS e Ministero della Salute

`scripts/etl/sanita_servizi.py` legge i file elencati in
`scripts/etl/specs/sanita-servizi.source.json`.

- **Esiti**: cinque indicatori del Programma nazionale esiti, edizione 2026. Il
  valore nazionale è la percentuale osservata; Regioni (di residenza) e ospedali
  hanno la percentuale corretta per età e condizioni dei pazienti. `666` nella fonte
  vuol dire "non calcolato" e resta assente. La fonte non produce classifiche: la
  pagina elenca gli ospedali in ordine alfabetico, solo dopo una ricerca.
- **Dipendenze**: persone in carico ai servizi pubblici, per sostanza principale e
  per Regione del servizio. Il numero di servizi che inviano i dati cambia ogni anno.
- **Controlli**: casi ed esiti degli ospedali sommano al totale nazionale; i file per
  trattamento e per sostanza danno lo stesso totale in ogni Regione e anno.
- **Salute mentale**: non pubblicata, perché in più anni mancano intere Regioni.
- **API**: `/api/sanita/ospedali`. MCP: `dati_sito`, codice `sanita-servizi`.

### Spesa sanitaria per schema di finanziamento · Eurostat `hlth_sha11_hf`

**Issue #488 (epic #484).** Statistics API JSON-stat 2.0, Italia, unità
`MIO_EUR`, anni 2014–2025. Asset pinnato: 5 951 byte, SHA-256
`b9601fbbb402abbad1471a071c08eda56d0819d41a2add43ddc8d57236fd066e`,
`updated` 2026-09-09T23:00:00+0200, struttura `HLTH_SHA11_HF` 70.0.
Acquisizione e controllo 14 settembre 2026. Licenza `CC-BY-4.0`.

Lo snapshot tipizzato espone 13 schemi pubblicati per l’Italia
(`TOT_HF`, `HF1`…`HF3`, `HF_UNK`; non pubblicati: `HF31`, `HF32`, `HF4`)
in centesimi di euro (156 celle). Riconciliazioni fail-closed:
`TOT_HF = HF1+HF2+HF3+HF_UNK`, `HF1 = HF11+HF12_13`,
`HF2 = HF21+HF22+HF23`. L’anno 2025 porta il flag Eurostat `p`
(provvisorio).

Distinto dal Conto Economico SSN OpenBDAP e da COFOG GF07: i tre
perimetri non si sommano. La pagina `/spese/sanita` usa l'ultimo anno per
mostrare chi paga la spesa sanitaria.

- API: `/api/sanita/sha`, `/api/sanita/sha?anno=2024&schema=HF3`.
- MCP: `query_dataset` con `dataset: "eurostat_sha_health"` e filtri
  opzionali `year` / `code` (schema SHA).
- Source lock: `scripts/etl/specs/eurostat-sha-health-2014-2025.source.json`.
- Offline: `python3 scripts/etl/eurostat_sha_health_snapshot.py --check`.

### Assegno Unico · INPS open data (nuclei e figli)

**Issue #261 (seconda fetta dopo NASpI).** Due package CKAN
`assegno-unico-nuclei-2022-2024` e
`assegno-unico-figli-con-disabilita-2022-2024`, aggiornati
2026-01-17. Licenza **`cc-by` per package** (non IODL 2.0 della fetta
NASpI). Acquisizione CSV 14 settembre 2026.

Asset pinnati:

- nuclei: 46 264 byte, SHA-256
  `327d3b10fa83bc932a17d6e77c6105fbe3afe4ab0c59caf7aaa68320ab58740d`
- figli: 440 364 byte, SHA-256
  `b4277d427bb455ed23c6953aa89fd769c65fdea1fd79923e722f4dc7b7e5001f`

Perimetro dichiarato dalla fonte: **AUU a domanda — esclusi beneficiari
RdC**. 106 province × anni 2022–2024; 636 + 3 816 = 4 452 righe. Importi
erogati in **millesimi di euro** (49 valori non esatti in centesimi non
vengono arrotondati). Nuclei, figli e mesi restano nature distinte; in
`nuclei` la colonna `numero_figli` resta con unità non documentata dalla
fonte. Superficie fonte + API + MCP, senza UI.

- API: `/api/famiglia/assegno-unico`, filtri `anno` / `tabella` /
  `provincia` / `regione`.
- MCP: `query_dataset` con `dataset: "inps_assegno_unico"`.
- Source lock: `scripts/etl/specs/inps-assegno-unico-2022-2024.source.json`.
- Offline: `python3 scripts/etl/inps_assegno_unico_snapshot.py --check`.

### Integrazioni salariali · INPS open data (lavoratori, domande, mensilità)

**Issue #261 (terza fetta dopo NASpI e Assegno Unico).** Tre package CKAN
del report annuale Ammortizzatori Sociali 2023:

- `integrazioni-salariali-lavoratori-2023`
- `integrazioni-salariali-domande-2023`
- `integrazioni-salariali-mensilita-2023`

Licenza **`cc-by` per package**. Acquisizione CSV 15 settembre 2026.
Asset pinnati: 27 149 / 26 404 / 27 168 byte (SHA-256 nel source lock).

Conteggi mensili per 20 regioni e sei tipi di intervento (`CIGD`, `CIGO`,
`CIGS`, `FIS`, `FONDI_Centrali`, `FONDI_Territorio`). **Nessun importo**:
lavoratori, domande e mensilità restano nature distinte e non si sommano.
Copertura chiavi non identica fra tabelle (790 / 759 / 790). Superficie
fonte + API + MCP, senza UI.

- API: `/api/lavoro/integrazioni-salariali`, filtri `anno` / `tabella` /
  `mese` / `regione` / `tipo`.
- MCP: `query_dataset` con `dataset: "inps_integrazioni_salariali"`;
  il mese italiano va in `period`, il tipo intervento in `code`.
- Source lock: `scripts/etl/specs/inps-integrazioni-salariali-2023.source.json`.
- Offline: `python3 scripts/etl/inps_integrazioni_salariali_snapshot.py --check`.

### INPS · CIG Fondi di Solidarietà 2023–2024

Ore autorizzate mensili per 20 regioni, gestioni `FIS` / `Altri fondi` e quattro
rami di attività. **Nessun importo**: le ore non sono lavoratori, domande,
mensilità né euro. Superficie fonte + API + MCP, senza UI.

- API: `/api/lavoro/cig-fondi-solidarieta`, filtri `anno` / `mese` / `regione` /
  `gestione` / `ramo`.
- MCP: `query_dataset` con `dataset: "inps_cig_fondi_solidarieta"`;
  il mese italiano va in `period`, la gestione fondi in `code`, il ramo in `sector`.
- Source lock: `scripts/etl/specs/inps-cig-fondi-solidarieta-2023-2024.source.json`.
- Offline: `python3 scripts/etl/inps_cig_fondi_solidarieta_snapshot.py --check`.

### AIFA · spesa e consumo farmaci per ATC 2022–2025

Quattro rilasci annuali del flusso «spesa e consumo» (il 2025 dentro uno zip, con
anche il CSV interno vincolato per byte e SHA-256). Lo snapshot pubblica
l'aggregato annuale per regione, classe di rimborsabilità e ATC di II livello:
21.208 righe su 21 territori. Il dettaglio mensile e di IV livello resta nella
fonte e non viene ricostruito.

I due canali restano separati e **non si sommano**: la tracciabilità è il sell-in
alle strutture sanitarie pubbliche (inclusa distribuzione diretta e per conto, al
lordo dell'IVA), la convenzionata è la spesa lorda in farmacia a prezzo al
pubblico. Gli importi sono al lordo dei payback, quindi non sono la spesa netta
del Servizio sanitario nazionale e non si sommano al Conto economico SSN, a
SIOPE sanità o alla funzione COFOG GF07. Una cella vuota significa canale assente
e resta distinta da zero; i valori negativi esistono solo sulla tracciabilità
(resi e note di credito) e sono conservati. Le confezioni non sono dosi (DDD).

Scarto noto: per il 2024 la convenzionata del rilascio open data supera di circa
297 milioni di euro (+3,1%) il dato che il Rapporto OsMed 2024 ricava dalle
Distinte Contabili Riepilogative; la causa non è documentata dalla fonte. Per la
tracciabilità 2024 i due valori coincidono (18.068 contro 18.065 milioni della
Tabella 1.1.2). Gli anni 2016–2021 restano esclusi: chiavi duplicate, confezioni
non intere, zeri al posto delle celle vuote e nomi di regione troncati.

La licenza CC BY 4.0 è dichiarata sulla pagina Open Data di AIFA, non sulla
scheda del dataset: è registrata come licenza di catalogo. Superficie fonte + API
(`/api/spese/sanita/farmaci`) + MCP (`aifa_farmaci_spesa`), senza UI.

### INL · Relazione annuale e rapporto vigilanza 2025

Ispezioni e verifiche avviate, esiti con tasso di irregolarità e recuperi di
contributi/premi dalla Relazione ufficiale INL. **Il tasso misura controlli
mirati**, non la irregolarità dell’economia. Superficie fonte + API + MCP, senza UI.

- API: `/api/lavoro/vigilanza-inl`, filtri `anno` / `tabella` / `territorio` /
  `settore`.
- MCP: `query_dataset` con `dataset: "inl_vigilanza"`; `table` =
  `inspectionsStarted` | `inspectionsOutcome` | `recovery`.
- Source lock: `scripts/etl/specs/inl-vigilanza-2025.source.json`.
- Offline: `python3 scripts/etl/inl_vigilanza_snapshot.py --check`.

### Registro Nazionale degli Aiuti di Stato · aggregati

Aiuti di Stato **concessi, non pagati**, da dicembre 2016 (issue #1056). La fonte
sono gli archivi XML mensili pubblicati dal MIMIT su Incentivi Italia, licenza
CC BY 4.0. Il Registro si aggiorna ogni settimana; **il nostro snapshot si
aggiorna a mano** e resta fermo ai file del lock. L'ultimo mese è parziale:
`period.lastGrantDate` indica l'ultimo giorno coperto (2 dicembre 2026). La pagina
della fonte è aggiornata al 19 dicembre 2026; i singoli file sono stati pubblicati
tra il 18 novembre e il 20 dicembre 2026.

Nel repository entrano aggregati e le 50 società con gli importi più alti senza
garanzie. **Le persone fisiche non hanno mai un nome o un codice fiscale**: molti
beneficiari sono ditte individuali. Una società entra solo con un codice fiscale di
11 cifre e una forma giuridica nel nome, altrimenti lo script si ferma. Le tabelle sono `total`, `region`, `body` (ente
concedente), `measure`, `sector`, `size` e `procedure`. Ognuna somma esattamente
ai totali nazionali per anno e forma: sono tagli dello stesso totale e non si
sommano fra loro.

- **Due misure:** elemento di aiuto e importo nominale, in centesimi di euro. Non
  si sommano.
- **Garanzie separate:** sono prestiti coperti dallo Stato, non soldi versati. Per
  i quadri temporanei COVID e Ucraina l'elemento di aiuto registrato è quasi
  uguale all'importo garantito.
- **Enti e misure:** si pubblicano i principali, gli altri sono raccolti in
  `altri-enti` e `altre-misure`.
- **Nominali anomali:** alcuni importi nominali sembrano errori di inserimento, molto
  più alti dell'elemento di aiuto. Restano come sono nel Registro e sono contati in
  `nominalOutliers`.
- **Voci delle misure:** `body` è solo l'ente che la usa più spesso e `bodies` il
  numero di enti; `largestAidCents` è l'aiuto singolo più grande, senza garanzie.
- **Società:** `tabella=company` copre tutto il periodo e non ha altri filtri. Le
  società sono distinte per codice fiscale, quindi quelle di un gruppo restano
  separate. `aids` qui conta solo gli aiuti senza garanzie.
- **COVID, Ucraina e Medio Oriente:** `frameworks` conta gli aiuti concessi con le
  regole europee di crisi, riconosciute dal codice del regolamento. Esclude le
  garanzie ed è già compreso nei totali. Esce con `tabella=total` senza `forma`.
- **Numero di aiuti:** `aids` comprende le garanzie. È `null` per settori, procedure
  e forme, dove un aiuto può stare in più righe.
- **Fuori dal perimetro:** aiuti ad agricoltura e pesca, che hanno registri propri.
- **Settori:** NACE 2 e NACE 2.1 usano lettere uguali per attività diverse e non si
  confrontano.
- Un importo alto non indica da solo uno spreco o un'irregolarità.

- API: `/api/imprese/aiuti-di-stato`, filtri `tabella` / `anno` / `voce` / `forma`.
  Senza `tabella` restituisce i totali nazionali; `voce` richiede una tabella. Un
  filtro non è obbligatorio: ogni tabella intera resta sotto 200 KB, limite fissato
  da un test.
- MCP: `query_dataset` con `dataset: "rna_aiuti_stato"`; la voce va in `code`, la
  forma in `family`.
- Pagina: `/imprese/aiuti-di-stato`.
- Source lock: `scripts/etl/specs/rna-aiuti-stato.source.json`.
- Rigenerazione: `python3 scripts/etl/rna_aiuti_stato_snapshot.py --input-dir
  <cartella con gli archivi del lock> --write`.
- Offline: `python3 scripts/etl/rna_aiuti_stato_snapshot.py --check`.

### Dati sui pagamenti art. 4-bis
Nel 2026 ANAC ha pubblicato uno schema di riferimento per i dati sui pagamenti nella sezione “Amministrazione Trasparente”.

Campi centrali dello schema:

```text
amministrazione.codiceFiscale
amministrazione.denominazione
dataPrimaPubblicazione
dataUltimaModifica
anno
trimestre
categoria
tipologia
importo
beneficiario
```

Strategia:

1. enumerare gli enti IPA;
2. ottenere il sito istituzionale;
3. individuare la sezione Amministrazione Trasparente;
4. cercare le risorse art. 4-bis;
5. preferire JSON/CSV/XML;
6. validare rispetto allo schema;
7. salvare fonte e hash;
8. non fare OCR di PDF se esiste un formato strutturato;
9. pubblicare un indice di copertura separato dalla spesa.

ANAC TrasparenzAI dimostra che il monitoraggio automatico della struttura di Amministrazione Trasparente è tecnicamente applicabile su scala IPA. DoveVannoINostriSoldi non deve duplicare il giudizio di conformità ANAC: deve usare la stessa idea di discovery per aggregare i dati effettivamente pubblicati.

## Tier 3: investimenti

### ReGiS / PNRR
Italia Domani pubblica estrazioni periodiche dei dati di attuazione PNRR. Il catalogo nazionale `/pnrr` espone tutte le 291.398 registrazioni del rilascio 13/06/2026, con 285.992 CUP validi distinti, finanziamenti e localizzazioni; contratto e riproduzione in [PNRR_PROJECTS.md](PNRR_PROJECTS.md). Il verticale curato asili copre la submisura `M4C1I1.01.00`, relativa ad asili nido, scuole dell'infanzia e servizi di educazione e cura per la prima infanzia.

Lo snapshot asili unisce quattro CSV ufficiali: progetti e localizzazioni tramite CUP; gare e aggiudicatari conservano inoltre CIG, Codice interno PDA e Codice procedura utente. Non vengono usati nomi testuali come chiavi. La release estratta il 13 giugno 2026 comprende 3.841 CUP, 3.842 localizzazioni, 18.851 gare e 18.250 righe aggiudicatario. Due righe aggiudicatario non hanno una chiave gara completa corrispondente e restano esplicitamente non collegate.

Gli importi sono distinti per significato: finanziamento PNRR, finanziamento totale, importo di gara e importo di aggiudicazione. Lo snapshot non contiene i pagamenti ReGiS e quindi non trasforma nessuno di questi valori in “spesa erogata”. Hash, dimensioni, copertura, rigenerazione e limiti sono documentati in [PNRR_CHILDCARE.md](PNRR_CHILDCARE.md).

### OpenCoesione
L'API e gli open data espongono progetti e soggetti, con tabelle relazionali per localizzazioni, pagamenti, impegni, fasi e indicatori. I dati sono pubblicati con licenza CC BY 4.0.

La prima integrazione usa l’aggregato nazionale ufficiale `/it/api/aggregati/`, che espone costo pubblico, pagamenti, numero di progetti, stati, temi, nature, serie annuale e data del rilascio. Lo snapshot viene controllato ogni 6 ore e committato soltanto quando cambia il payload normalizzato, esclusi i timestamp di osservazione.

Ogni dimensione deve riconciliarsi con il totale nazionale, sia per i valori generali sia per la componente coesione: sono tollerati al massimo 2 euro di scarto monetario dovuto agli arrotondamenti della fonte e nessuno scarto nel conteggio dei progetti. Le aggregazioni territoriali non sono ancora sommate perché i progetti multilocalizzati possono comparire in più territori e rendere i valori non additivi.

### OpenCUP

OpenCUP è l'anagrafe nazionale dei progetti di investimento pubblico promossa
dal DIPE della Presidenza del Consiglio dei Ministri. Il CUP permette di
collegare fonti diverse tramite un identificativo esatto, senza corrispondenze
testuali.

Il rilascio Progetti osservato il 7 settembre 2026 è uno ZIP ufficiale da
2.203.779.590 byte con 11.973.988 record CSV. Il formato reale è UTF-8,
separato da punto e virgola e diviso in sette membri; newline interne a campi
quotati non sono record aggiuntivi. Il source lock conserva URL, SHA-256,
header, dialetto, mapping, licenza CC BY 4.0 e conteggi osservati.

La pipeline offline e l'indice per CUP esatto sono implementati, ma il prodotto
resta spento. Gli oggetti redatti devono essere caricati nello storage R2 del
progetto e superare una prova di backup e ripristino prima di comparire in UI,
API, stato fonti o MCP. Dettagli e campi ancora da aggiornare sono in
[ADR-002](architecture/ADR-002-opencup-object-storage.md).

Il dataset OpenCUP che segnala candidati PNRR non certifica l'ammissione al finanziamento. Per i progetti PNRR effettivi resta necessaria la fonte ReGiS o l'elenco ufficiale dell'amministrazione responsabile.

### OpenCivitas

OpenCivitas pubblica dati comunali su fabbisogni standard, spesa storica e servizi. La prima integrazione usa il rilascio 2022 dei servizi totali e copre 6.557 Comuni delle 15 Regioni a statuto ordinario.

Sono disponibili anche snapshot storici separati: FC70TOT 2021 (6.565 Comuni)
e FC60TOT 2019, versione 2 (6.567 Comuni). La fetta 2019 espone
`/api/spese/opencivitas-2019` e MCP `opencivitas_fabbisogni_2019`, con filtro
obbligatorio per regione o codice ISTAT e paginazione. I valori sono interrogabili
per una sola annualità; non si sommano né si confrontano silenziosamente famiglie
diverse. L'indice ufficiale verificato l'8 settembre 2026 non elenca servizi
totali 2020: quell'annualità non viene ricostruita. Fonte, lock e riconciliazioni
della fetta sono descritti in [OpenCivitas 2019](OPENCIVITAS_2019.md).

È integrato anche FC20TOT 2015 versione 2 (6.664 Comuni RSO), con contratto
distinto, `/api/spese/opencivitas-2015` e MCP `opencivitas_fabbisogni_2015`.
Il rilascio 2015 pubblica il CSV in cp1252 con il punto come separatore decimale,
dichiarati nel lock e non dedotti, e riproporziona il fabbisogno standard sul
totale nazionale della spesa storica: la differenza aggregata è nulla per
costruzione e non va letta come risultato. Fonte, lock e perimetro sono
documentati in [OpenCivitas 2015](OPENCIVITAS_2015.md).

È integrato anche FC30TOT 2016 versione 1 (6.647 Comuni RSO), con contratto
distinto, `/api/spese/opencivitas-2016` e MCP `opencivitas_fabbisogni_2016`.
Come il 2015, il rilascio 2016 pubblica il CSV in cp1252 con il punto come
separatore decimale e riproporziona il fabbisogno standard sul totale nazionale
della spesa storica: la differenza aggregata è nulla per costruzione. Fonte,
lock e perimetro sono documentati in [OpenCivitas 2016](OPENCIVITAS_2016.md).
Con questa annualità la serie ufficiale è coperta per intero: 2015, 2016, 2017,
2018, 2019, 2021 e 2022; il 2020 non esiste nell'indice della fonte.

È integrata anche la prima funzione oltre i servizi totali: **FC80RIFIUTI 2022**
(6.557 Comuni RSO), con contratto distinto, `/api/spese/opencivitas-2022-rifiuti`
e MCP `opencivitas_rifiuti_2022`. Non si somma né si confronta in silenzio con
FC80TOT 2022. Fonte, lock e perimetro sono documentati in
[OpenCivitas 2022 Rifiuti](OPENCIVITAS_2022_RIFIUTI.md).

È integrata anche **FC70RIFIUTI 2021** (6.565 Comuni RSO), annualità precedente
della stessa funzione, con contratto distinto, `/api/spese/opencivitas-2021-rifiuti`
e MCP `opencivitas_rifiuti_2021`. Non si somma né si confronta in silenzio con
FC70TOT 2021 né con FC80RIFIUTI 2022. Fonte, lock e perimetro sono documentati in
[OpenCivitas 2021 Rifiuti](OPENCIVITAS_2021_RIFIUTI.md).

È integrata anche **FC80TERRVIAB 2022** (Viabilità e territorio, 6.553 Comuni
RSO; 4 esclusi per spesa storica vuota nella fonte), con contratto distinto,
`/api/spese/opencivitas-2022-viabilita` e MCP `opencivitas_viabilita_2022`.
Nessuna somma o confronto silenzioso con FC80TOT o FC80RIFIUTI. Fonte, lock e
perimetro in [OpenCivitas 2022 Viabilità](OPENCIVITAS_2022_VIABILITA.md).

È integrata anche **FC70TERRVIAB 2021** (Viabilità e territorio, 6.551 Comuni
RSO; 14 esclusi per spesa storica vuota nella fonte), con contratto distinto,
`/api/spese/opencivitas-2021-viabilita` e MCP `opencivitas_viabilita_2021`.
Nessuna somma o confronto silenzioso con FC70TOT 2021 o FC80TERRVIAB 2022.
Fonte, lock e perimetro in [OpenCivitas 2021 Viabilità](OPENCIVITAS_2021_VIABILITA.md).

È integrata anche **FC80SOCNID 2022** (Sociale e asili nido, 6.554 Comuni RSO;
3 esclusi per spesa storica vuota nella fonte), con contratto distinto,
`/api/spese/opencivitas-2022-sociale-asili` e MCP `opencivitas_sociale_asili_2022`.
Nessuna somma o confronto silenzioso con FC80TOT, FC80RIFIUTI o FC80TERRVIAB.
Fonte, lock e perimetro in [OpenCivitas 2022 Sociale e asili](OPENCIVITAS_2022_SOCIALE_ASILI.md).

È integrata anche **FC70AMMIN 2021** (Amministrazione, 6.550 Comuni RSO; 15
esclusi per spesa storica vuota nella fonte), con contratto distinto,
`/api/spese/opencivitas-2021-amministrazione` e MCP `opencivitas_amministrazione_2021`.
Il CSV di questo rilascio è in cp1252, dichiarato nel lock e non dedotto, mentre
quello 2022 è UTF-8. Il fabbisogno riproporziona sul totale della spesa storica
della funzione sull'insieme completo dei Comuni joinati: i 15 esclusi portano
13,95 milioni di fabbisogno, quindi la differenza aggregata sui pubblicati non è
un risparmio. Nessuna somma o confronto silenzioso con FC70TOT 2021 né con
FC80AMMIN 2022. Fonte, lock e perimetro in
[OpenCivitas 2021 Amministrazione](OPENCIVITAS_2021_AMMINISTRAZIONE.md).

È integrata anche **FC80AMMIN 2022** (Amministrazione, 6.548 Comuni RSO;
9 esclusi per spesa storica vuota nella fonte), con contratto distinto,
`/api/spese/opencivitas-2022-amministrazione` e MCP `opencivitas_amministrazione_2022`.
Il fabbisogno standard è riproporzionato sul totale della spesa storica della
funzione: l'uguaglianza vale sull'insieme completo dei Comuni joinati e i 9
esclusi portano 3,20 milioni di fabbisogno senza contropartita, quindi la
differenza aggregata sui Comuni pubblicati non è un risparmio. Nessuna somma o
confronto silenzioso con FC80TOT, FC80RIFIUTI, FC80TERRVIAB o FC80SOCNID.
Fonte, lock e perimetro in [OpenCivitas 2022 Amministrazione](OPENCIVITAS_2022_AMMINISTRAZIONE.md).

È integrata anche **FC80POLIZIA 2022** (Polizia locale, 6.554 Comuni RSO;
3 esclusi per spesa storica vuota nella fonte), con contratto distinto,
`/api/spese/opencivitas-2022-polizia` e MCP `opencivitas_polizia_2022`.
Nessuna somma o confronto silenzioso con FC80TOT, FC80RIFIUTI, FC80TERRVIAB o
FC80SOCNID. Fonte, lock e perimetro in [OpenCivitas 2022 Polizia locale](OPENCIVITAS_2022_POLIZIA.md).

È integrata anche **FC80ISTRUZ 2022** (Istruzione, 6.550 Comuni RSO;
6 esclusi per spesa storica vuota e Fascia, dove storica e standard sono
entrambe zero pubblicate), con contratto distinto,
`/api/spese/opencivitas-2022-istruzione` e MCP `opencivitas_istruzione_2022`.
Nessuna somma o confronto silenzioso con FC80TOT, FC80RIFIUTI, FC80TERRVIAB o
FC80SOCNID. Fonte, lock e perimetro in [OpenCivitas 2022 Istruzione](OPENCIVITAS_2022_ISTRUZIONE.md).

È integrata anche **FC70SOCNID 2021** (Sociale e asili nido, 6.555 Comuni RSO;
9 esclusi per spesa storica vuota e Canistro `066017` escluso perché la fonte
pubblica la spesa storica in notazione scientifica), con contratto distinto,
`/api/spese/opencivitas-2021-sociale-asili` e MCP `opencivitas_sociale_asili_2021`.
Nessuna somma o confronto silenzioso con FC70TOT 2021 o FC80SOCNID 2022.
Fonte, lock e perimetro in [OpenCivitas 2021 Sociale e asili](OPENCIVITAS_2021_SOCIALE_ASILI.md).

È integrata anche **FC70ISTRUZ 2021** (Istruzione, 6.549 Comuni RSO; 15 esclusi per spesa storica vuota e Fascia per fabbisogno zero nella fonte), con contratto distinto, `/api/spese/opencivitas-2021-istruzione` e MCP `opencivitas_istruzione_2021`. Il fabbisogno standard è riproporzionato sul totale della spesa storica della funzione. Nessuna somma o confronto silenzioso con FC70TOT 2021 o con la stessa funzione nel 2022. Fonte, lock e perimetro in [OpenCivitas 2021 Istruzione](OPENCIVITAS_2021_ISTRUZIONE.md).

È integrata anche **FC70POLIZIA 2021** (Polizia locale, 6.556 Comuni RSO; 9 esclusi per spesa storica vuota nella fonte), con contratto distinto, `/api/spese/opencivitas-2021-polizia` e MCP `opencivitas_polizia_2021`. Il fabbisogno standard è riproporzionato sul totale della spesa storica della funzione. Nessuna somma o confronto silenzioso con FC70TOT 2021 o con la stessa funzione nel 2022. Fonte, lock e perimetro in [OpenCivitas 2021 Polizia locale](OPENCIVITAS_2021_POLIZIA.md).

Sono integrate anche le **sei funzioni FC50 2018**, con la stessa struttura e
contratti distinti da FC50TOT 2018 e dalle funzioni 2019/2021/2022 (da 6.584 a
6.606 Comuni RSO; API `/api/spese/opencivitas-2018-<funzione>`, MCP
`opencivitas_<funzione>_2018`). In Istruzione restano esclusi anche 4 Comuni che
dichiarano servizio assente con fabbisogno zero. Dettagli in
[OpenCivitas 2018 · funzioni](OPENCIVITAS_2018_FUNZIONI.md).

Sono integrate anche le **sei funzioni FC60 2019** (Istruzione, Polizia locale,
Viabilità e territorio, Rifiuti, Sociale e asili nido, Amministrazione; da 6.494
a 6.567 Comuni RSO), ciascuna con contratto distinto da FC60TOT 2019 e dalla
stessa funzione 2021/2022, API `/api/spese/opencivitas-2019-<funzione>` e MCP
`opencivitas_<funzione>_2019`. Spesa storica vuota o in notazione scientifica
resta esclusa senza imputazione; Sociale e asili nido non riproporziona il
fabbisogno sul totale della spesa storica. Fonte, lock ed esclusioni in
[OpenCivitas 2019 · funzioni](OPENCIVITAS_2019_FUNZIONI.md).

È integrato anche FC40TOT 2017 versione 1 (6.627 Comuni RSO), con contratto
distinto, `/api/spese/opencivitas-2017` e MCP `opencivitas_fabbisogni_2017`.
Fonte, lock e perimetro sono documentati in [OpenCivitas 2017](OPENCIVITAS_2017.md).

È integrato anche FC50TOT 2018 versione 1 (6.606 Comuni RSO), con contratto
distinto, `/api/spese/opencivitas-2018` e MCP `opencivitas_fabbisogni_2018`.
Fonte, lock, denominatori e differenze dai metadati 2019 sono documentati in
[OpenCivitas 2018](OPENCIVITAS_2018.md). Gli anni restano separati.

Per ogni Comune conserviamo:

- codice ISTAT, nome, provincia e regione;
- spesa storica e spesa standard;
- differenza totale, per abitante e percentuale;
- livello della spesa e dei servizi su scala 0-10;
- differenza dei servizi rispetto ai Comuni della stessa fascia di popolazione;
- motivi di non valutabilità e avvisi della fonte.

La differenza monetaria non è una prova di spreco. Un Comune può avere costi diversi o offrire più o meno servizi. Per questo l'API non ordina i risultati per differenza assoluta senza una richiesta esplicita e restituisce sempre le note metodologiche.

Il join con IPA e SIOPE usa il codice ISTAT del Comune. Le Regioni a statuto speciale e le Province autonome non sono trattate come dati mancanti: sono fuori dal perimetro dichiarato da questa pubblicazione.

### ISTAT SITUAS · caratteristiche geografiche comunali

La normalizzazione territoriale usa uno snapshot annuale dei report ufficiali SITUAS “Comuni - Dimensione”, “Comuni - Caratteristiche del territorio” e “Identificativi dei Comuni”. Le annualità 2022–2026 sono collegate esclusivamente con il codice ISTAT a sei cifre o, per SIOPE, con il codice fiscale comunale ufficiale. Lo snapshot conserva superficie, popolazione residente e anno della popolazione, densità, zona altimetrica, altitudine, grado di urbanizzazione, litoraneità e insularità, insieme a URL, dimensione e SHA-256 di ogni risposta acquisita.

`Euro per km²` è calcolato come importo in centesimi diviso per la superficie ISTAT espressa in km², con arrotondamento al centesimo. Se il denominatore non è disponibile o non è positivo, il valore resta `null`; per l'aggregato nazionale anche numeratore e superficie devono avere copertura completa. La metrica non è un giudizio di efficienza: rende confrontabile l'intensità finanziaria rispetto all'estensione amministrata. I confronti tra pari mantengono sempre fasce dichiarate di popolazione e superficie, pubblicano l'anno della popolazione ISTAT distinto dall'anno SIOPE e rilassano progressivamente gli altri fattori soltanto per ottenere almeno dieci osservazioni.

## Tier 4: incarichi e istituzioni

### Partecipazioni pubbliche MEF

La prima integrazione usa il CSV annuale del Dipartimento dell'Economia riferito al 2023. Il file sorgente è delimitato da `;` e usa byte Windows-1252 nonostante header HTTP incoerenti osservati: l'ETL rileva la codifica e conserva l'hash SHA-256.

Lo snapshot pubblico contiene aggregati nazionali e le organizzazioni dichiarate dal maggior numero di amministrazioni. La relazione è identificata tramite codice fiscale dell'amministrazione e della partecipata, insieme all'anno. Non pubblichiamo un booleano “in-house corrente”: controllo analogo e affidamento diretto restano dichiarazioni riferite all'anno di rilevazione.

La ricerca `/partecipazioni/societa`, le schede e lo studio `/studi/societa-partecipate` incrociano i cinque CSV MEF 2019-2023 con i contratti ANAC 2019-2025, quindici bilanci e sette delibere della Corte dei conti. Fonti, hash, esclusioni e limiti sono in `data/partecipate-pubbliche-1072/README_DATI_1072.md`; i dati sono anche nello schema Supabase `dvns_partecipate`. I risultati d'esercizio usano prima la serie della revisione periodica, poi il campo dell'anno; un pagamento oltre 20 milioni e oltre dieci volte gli altri anni è segnalato come anomalo e non disegnato.

L'elenco ANAC ex art. 192 è trattato come archivio storico perché ANAC lo dichiara non più operativo dal 1° luglio 2023. AUSA identifica stazioni appaltanti, ma non certifica la natura in-house. Registro Imprese resta fuori dall'ingestione open: l'accesso è contrattuale e le condizioni standard limitano redistribuzione e diffusione.

### Classificazione ISTAT S13

S13 e IPA hanno perimetri diversi. Finché la pubblicazione ufficiale corrente non espone una distribuzione analitica machine-readable verificabile, il portale mantiene S13 come fonte censita e non deduce l'appartenenza dal solo `Codice_ISTAT` presente in IPA.

### Consulenti Pubblici
Il Dipartimento della Funzione Pubblica pubblica gli incarichi comunicati dalle amministrazioni nell'Anagrafe delle prestazioni. Sono esposti, tra gli altri, compenso lordo, ammontare erogato e data di aggiornamento del singolo incarico.

La prima integrazione usa l'endpoint JSON pubblico impiegato dal portale per le statistiche nazionali. Lo snapshot contiene, dal 2023:

- incarichi esterni, incarichi conclusi e somme erogate comunicate;
- conteggi dei percettori persone fisiche e organizzazioni;
- incarichi conferiti o autorizzati ai dipendenti pubblici;
- ripartizione degli incarichi ai dipendenti tra dirigenti e non dirigenti.

Gli importi vengono convertiti in centesimi interi. Per gli incarichi ai dipendenti, dirigenti e non dirigenti devono riconciliarsi esattamente con il totale annuale. L'anno corrente resta esplicitamente parziale. Il campo tecnico `paConferenteCount` non viene reinterpretato come numero di amministrazioni distinte.

### Camera dei deputati
Camera Trasparente pubblica informazioni su bilancio, amministrazione e procedure di gara. L'API parlamentare espone i documenti Doc. VIII; lo snapshot pubblico include i consuntivi 2020-2025 (totali e ripartizione per categoria dai PDF INTERO, fail-closed) e il bilancio 2026.

Per il consuntivo conserviamo gli importi effettivi estratti e li arrotondiamo
soltanto nella presentazione. Il PDF è bloccato nel manifesto con dimensione,
SHA-256 e riferimenti alle pagine usate. Il totale degli impegni comprende anche
le partite di giro, mentre le categorie pubblicate riguardano la spesa
effettiva. Per il bilancio 2026 gli importi sono previsioni, non pagamenti già
effettuati.

Il Titolo III “Spese previdenziali” del consuntivo 2025 è composto dalla
Categoria XII “Deputati cessati dal mandato” e dalla Categoria XIII “Personale
in quiescenza”. Non equivale ai soli vitalizi: il documento include anche
pensioni dirette e di reversibilità, rimborsi, accantonamenti e oneri del
personale in quiescenza. Le sottovoci non espongono una colonna separata di
pagamenti effettivi, quindi non ne stimiamo l'importo.

### Senato della Repubblica
La sezione Spese e trasparenza pubblica bilancio, conto consuntivo e informazioni sul trattamento economico dei senatori. Il monitor interno controlla i metadati dei nuovi documenti ufficiali e li registra nel manifesto della pipeline.

Lo snapshot pubblica i rendiconti Senato 2022-2024 con pagamenti ripartiti per capitolo (senatori, personale, funzionamento, previdenza, conto capitale), da PDF ufficiali pinnati: l'endpoint PDFServer senza sessione browser può rispondere vuoto. Camera, Senato e Quirinale hanno bilanci autonomi e non verranno sommati automaticamente.

### Presidenza della Repubblica (Quirinale)
Il Quirinale pubblica note illustrative del bilancio di previsione. Lo snapshot pubblica la serie ufficiale della dotazione (2007-2028), gli aggregati di previsione e, per il 2022-2025, i comparti retribuzioni/previdenza/beni e servizi/fondi di riserva riconciliati alla spesa effettiva prevista. Non è un conto consuntivo completo: i consuntivi andranno aggiunti solo con PDF pinnabili.

### Presidenza del Consiglio dei ministri

La pagina `/palazzo-chigi` usa i documenti della sezione Amministrazione trasparente: conti finanziari 2014-2025 (spese ed entrate), bilancio di previsione 2026-2028, conto annuale del personale, canoni di locazione e incarichi. File, byte e SHA-256 sono in `scripts/etl/specs/palazzo-chigi.source.json`; `scripts/etl/palazzo_chigi.py` li legge e si ferma se una riga o un totale non quadra.

- **Pagato**: pagamenti in conto competenza più pagamenti in conto residui. Non si somma agli impegni o agli stanziamenti.
- **Fondi non impegnati**: stanziamento definitivo meno impegni. I due fondi di riserva sono esclusi dall'elenco delle voci ferme, perché i soldi si spostano da lì ad altri capitoli.
- **Struttura**: ogni capitolo appartiene al centro di responsabilità scritto nel conto. Missione e categoria seguono la classificazione di ciascun anno.
- **Personale, affitti e incarichi**: solo totali. Nomi, codici fiscali e contatti non sono pubblicati.
- **Perimetro**: la sola Presidenza del Consiglio, compresa la Protezione civile. Non si somma al bilancio dello Stato, ai Ministeri, alla Camera o al Senato.
- **API**: `/api/palazzo-chigi` e `/api/palazzo-chigi/capitoli`. MCP: `dati_sito`, codice `palazzo-chigi`.

Le pagine ufficiali non dichiarano una licenza per questi file.

## Fonti successive

### Anagrafe delle opere incompiute

Il Ministero delle Infrastrutture e dei Trasporti pubblica una rilevazione annuale nazionale e le anagrafi regionali. La pubblicazione contiene CUP, stazione appaltante, importi, oneri per completare l'opera, stato e percentuale di avanzamento.

La fonte è registrata ma non ancora importata. Il rilascio nazionale corrente è un PDF: serve un estrattore versionato con fixture reali e arresto esplicito quando cambia il layout. Il CUP consentirà il collegamento esatto con MOP senza confronti incerti sul nome dell'opera.

### Estensioni Conti Pubblici Territoriali

CPT permette anche di leggere i conti per settore, categoria economica, tipo di soggetto e perimetro del Settore Pubblico Allargato. Queste dimensioni sono ulteriori rispetto allo snapshot PA macroeconomico già integrato.

Non vanno sommate a SIOPE o allo snapshot corrente: perimetro, classificazione e regole di consolidamento sono diversi. Ogni estensione richiederà un dataset autonomo, lo stesso blocco di provenienza e test di riconciliazione dedicati.

### ReNDiS

ISPRA e MASE raccolgono dati tecnici, finanziari e attuativi sugli interventi contro il dissesto idrogeologico. Il CUP permette di collegare un intervento a OpenBDAP MOP e, in seguito, a OpenCUP e ai contratti ANAC.

La piattaforma dichiara aggiornamento continuo e sincronizzazione settimanale con BDAP per gli interventi associati a CUP. L'adapter resta da implementare: prima vanno identificati il canale open data stabile, la licenza della singola risorsa e le regole per distinguere interventi MASE ed extra-MASE.

Altre fonti da valutare nella fase 2:

- sovvenzioni e contributi art. 26/27 D.Lgs. 33/2013;
- patrimonio e partecipazioni pubbliche;
- tempi di pagamento e debiti commerciali;
- personale pubblico;
- sanità;
- dati regionali e comunali con maggiore granularità;
- funzioni OpenCivitas 2015–2017 (servizi totali 2015–2019/2021–2022 e funzioni
  2018/2019/2021/2022 già integrati; nessuna imputazione del 2020);
- Corte dei conti per contesto e referti, senza confondere contestazioni, sentenze e dati di spesa.

### MIM · scuole statali per Comune

Il CSV ufficiale 2026/27 al 1 settembre 2026, licenza IODL 2.0, fornisce
50.273 codici scuola. La proiezione conta 39.713 codici marcati come sedi in
6.648 Comuni e conserva separatamente gli altri codici. Il raccordo catastale /
ISTAT usa le identità MEF verificate (CC BY 3.0 IT), senza confronto dei nomi.
La scheda Comune distingue zero osservato, nessun record e territori esclusi
(Aosta, Trento, Bolzano); il conteggio non misura qualità o accessibilità.
Dati interrogabili anche in `/dati/mim-scuole-statali-comuni`, API e MCP.
[Contratto, fonte, licenze e riproduzione](MIM_SCHOOL_SERVICES.md).

### ISTAT A misura di Comune

Il corpus integra tre indicatori demografici comunali del sistema sperimentale
ISTAT: indice di vecchiaia, dipendenza anziani e dipendenza strutturale. Ogni
serie contiene 7.896 Comuni e i valori al 31 dicembre dal 2014 al 2024, sulla
geografia comunale al 31 dicembre 2024 ricostruita dalla fonte.

Sono rapporti per 100 con denominatori distinti, non spesa pubblica o un indice
composito di benessere. `..` (dato non ricostruibile) e `N.C.` (denominatore
nullo) rimangono distinti da zero. Catalogo, API e MCP usano le stesse righe;
non viene aggiunto un indicatore aggregato alle schede Comune. Vedi
[fonte, caveat e riproduzione](ISTAT_MISURA_COMUNE.md).

### ISTAT · economia non osservata

Il corpus integra le Tavole 1 e 3 del workbook ISTAT pubblicato il 17 ottobre
2025: 104 righe di componenti nazionali e 624 righe di incidenza dell'economia
sommersa per branca, entrambe dal 2011 al 2023. Valori, unità e denominatori
restano distinti; le celle decimali sono conservate senza arrotondamento.

Aggiunge inoltre la Tav. 6 dei Conti economici territoriali (landing
22 dicembre 2025): 108 righe di incidenza percentuale 2023 sul valore aggiunto
per 19 regioni, 2 province autonome, Italia e cinque ripartizioni pubblicate.
Sono percentuali, non euro; Italia e ripartizioni non si ricostruiscono
sommando le regioni.

Sono stime di contabilità nazionale o territoriale, non evasione accertata o
risultati dei controlli. Catalogo, API e MCP interrogano gli stessi dataset
integrati. Vedi [source lock, licenza, schema e limiti](ISTAT_ECONOMIA_NON_OSSERVATA.md).


### MEF · patrimonio immobiliare di Comuni ed enti ERP

Il censimento MEF degli immobili pubblici, rilascio 2023 (pubblicato il 5 maggio
2026, CC BY 4.0) entra nel corpus aggregato per ente dichiarante: 140.712 righe
di beni per titolo, stato d'uso, cessione a terzi, tipologia e comune del bene e 21.034 righe di contratti dati a
terzi con canone e superficie. Copre i Comuni e gli enti territoriali per
l'edilizia residenziale pubblica. Include anche enti che non hanno inviato la
comunicazione 2023, con dati di comunicazioni precedenti: non vanno letti come
situazione al 31/12/2023. Gli enti mai comunicati non compaiono e non valgono zero.
Il dataset `mef-patrimonio-fabbricati-fermi-2023` conta per Comune, ente, stato
d'uso e tipologia i 133.293 fabbricati posseduti dichiarati fermi, senza
coordinate dei beni, per la pagina `/patrimonio`.

Lo stato d'uso è dichiarato dall'ente e non misura agibilità o spreco; il
canone è contrattuale, non un incasso. Le case popolari compaiono solo come
aggregato per ente. Vedi [lock, contratto, limiti e riproduzione](MEF_PATRIMONIO_IMMOBILIARE.md).

### Eurostat Dissemination API · epic #484 (chiuso)

Backlog di coordinamento sulle aggregazioni Eurostat via Statistics API
(JSON-stat 2.0). **Tutte le figlie sono pubblicate su `main`:**

| Figlia | Snapshot / MCP | Stato |
| --- | --- | --- |
| #485 | `eurostat-gov-main` → `eurostat_conti_pa` | chiusa |
| #486 | `eurostat-taxag` → `eurostat_taxag` | chiusa |
| #487 | `eurostat-cofog` (sottofunzioni GF04–GF10 IT) | chiusa |
| #488 | `eurostat-sha-health` → `eurostat_sha_health` | chiusa |

Vincoli dell’epic rispettati: URL ufficiali + hash, `soldi`/`periodo`/`provenance`
distinti, competenza SEC ≠ cassa SIOPE, superficie fonte + API + MCP (UI solo dove
la figlia lo richiede). Regressione: `tests/eurostat-dissemination-epic.test.mjs`.

### Eurostat gov_10a_main · entrate e uscite delle Amministrazioni pubbliche

Lo snapshot `eurostat-gov-main-1995-2025` (#485, figlia dell'epic #484) usa `gov_10a_main` per
l'Italia, settore S13, dal 1995 al 2025, in milioni di euro e in quota di PIL. Il lock blocca le
due risposte intere della Statistics API, senza filtro su `na_item`; il contratto pubblica i
totali `TR`, `TE` e `B9`, le 8 componenti di entrata e le 12 di spesa delle identità SEC e gli
interessi `D41PAY` come voce «di cui» di `D4PAY`.

Le identità `TR = Σ entrate`, `TE = Σ uscite` e `B9 = TR − TE` sono verificate entro 0,5 milioni
di euro e 0,65 punti di PIL; su 1995-2025 lo scarto osservato è 0,1 milioni e 0,3 punti. I totali
restano quelli della fonte. `D41PAY` e `TE` devono coincidere al centesimo con `public-debt.json`
sugli anni in comune: è la stessa voce usata su `/debito`, non una seconda fonte.

Competenza economica SEC: non è confrontabile con i pagamenti SIOPE di `/entrate` né sommabile a
CPT, OpenBDAP o COFOG. Superficie v1: API `/api/finanza-pubblica/conti-pa` e dataset MCP
`eurostat_conti_pa`, nessuna pagina.

### Eurostat COFOG · dettaglio italiano delle dieci divisioni

Lo snapshot `eurostat-cofog-2014-2024` usa `gov_10a_exp`, settore S13 e spesa totale TE.
Oltre a totale e dieci divisioni per le geografie già pubblicate, conserva le sottofunzioni
ufficiali italiane dal 2014 al 2024 di tutte le divisioni: GF01 (otto voci), GF02 (cinque),
GF03 (sei), GF04 (nove), GF05 (sei), GF06 (sei), GF07 (sei), GF08 (sei), GF09 (otto) e
GF10 (nove). GF01, GF02, GF03 e GF08 sono stati acquisiti l'11 settembre 2026, le altre
sei divisioni il 14 settembre 2026 dallo stesso rilascio (`updated` 2026-07-21). Le celle di
dettaglio per unità sono obbligatorie e riconciliano con il rispettivo parent entro la sola
tolleranza di arrotondamento, 0,5 nell'unità della fonte: nove parti più il parent, arrotondati
indipendentemente a un decimale. Una cella assente ferma la pubblicazione.

`/api/spese/cofog` e il dataset MCP `eurostat_cofog` accettano nel filtro funzione anche un
codice di secondo livello (per esempio `GF1002`, vecchiaia), solo per l'Italia. GF10 non è
la sola spesa pensionistica, GF07 non si somma al Conto economico SSN e GF05 non si somma ai
conti ambientali EPEA: sono classificazioni COFOG con perimetri propri.

La pagina `/spese/servizi-generali` espone GF0101–GF0108 senza trasformare GF01 in «debito».
In particolare GF0107, *Public debt transactions*, non coincide con la sola spesa per
interessi D.41: il manuale COFOG Eurostat registra in 01.7 sia D.41 sia il consumo
intermedio P.2 relativo al FISIM, mentre i costi amministrativi di gestione del debito
sono classificati in 01.1. La pagina `/debito` resta quindi un approfondimento distinto
su stock, detentori, scadenze e interessi e non una scomposizione dell'intero GF01.

Le pagine `/spese/difesa`, `/spese/sicurezza` e `/spese/cultura` espongono rispettivamente
GF0201–GF0205, GF0301–GF0306 e GF0801–GF0806 senza stimare residui, missioni estere,
qualità dei servizi o una categoria «spettacolo» assente dalla fonte.
Su `/spese/difesa` la serie OpenBDAP della missione «Difesa e sicurezza del territorio»
resta affiancata al tracker del macroaggregato ufficiale `INVESTIMENTI` (stesso CSV
LBF_SPE_CRU_AMPMA_001, hash allineato allo snapshot delle missioni): non è spesa COFOG,
non è cassa e non è la misura NATO; gli appalti Difesa del corpus restano letture di
procedure, non il totale di funzione.

Gli importi sono spesa delle Amministrazioni pubbliche in competenza economica SEC 2010,
non pagamenti SIOPE né stanziamenti del bilancio dello Stato. Il secondo livello viene
pubblicato solo per l'Italia: assenze osservate per altre geografie non sono convertite in zero.

### Debito pubblico italiano

La pagina `/debito` usa esclusivamente i cubi BDS di Banca d'Italia
`TCCE0125`, `TCCE0175`, `TCCE0200`, `TCCE0325` e il dataset Eurostat
`gov_10a_main`, limitato a `D41PAY` e `TE` per l'Italia. Gli importi sono
convertiti da milioni di euro a centesimi interi sicuri e riconciliati prima
della pubblicazione. Stock mensile, detentori, vita residua e interessi annuali
mantengono date distinte; non vengono prodotti valori pro capite o previsioni.

Il primo snapshot, acquisito il 24 agosto 2026, è stato confrontato con le
Tavole 2, 4, 5 e 7 della [pubblicazione Banca d'Italia del 14 agosto
2026](https://www.bancaditalia.it/pubblicazioni/finanza-pubblica/2026-finanza-pubblica/statistiche_FPI_20260814.pdf). I
valori BDS di giugno coincidono con il PDF, tenendo conto dell'arrotondamento
del PDF al milione: debito 3.207.247,3 milioni di euro, variazione mensile
26.183,9 milioni, fabbisogno 13.259,2 milioni, transazioni 23.035,2 milioni,
variazione della liquidità −9.776,0 milioni e vita media residua 7,9 anni. I
detentori completi restano correttamente riferiti a maggio 2026.

Nello stesso controllo, il Data Browser e la Statistics API Eurostat
`gov_10a_main` esponevano per il 2025 interessi `D41PAY` pari a 87.146 milioni
di euro e spesa totale `TE` pari a 1.155.309 milioni, da cui la quota half-up
del 7,54%. La versione upstream dichiarata era
`2026-07-21T11:00:00+0200`. Questi numeri documentano la caratterizzazione del
primo rilascio: il runtime continua a leggere lo snapshot aggiornabile e non li
usa come costanti dell'interfaccia.

## TED: avvisi con committenti in Italia

La pagina `/appalti/ted` e il dataset integrato `ted-avvisi-italia-2026-08`
collegano 2.825 avvisi pubblicati nella GUUE ad agosto 2026, con almeno un
committente che dichiara paese Italia. Fonte: Ufficio delle pubblicazioni
dell’Unione europea, Search API TED. Dodici risposte complete, hash pinnati,
acquisizione 6 settembre 2026 e riproduzione offline.

Avvisi, non contratti o pagamenti; comprendono tipi diversi e tre avvisi con
committenti di più paesi. Nessuna somma o join CIG con ANAC. Riuso degli avvisi
GUUE verificato nella nota TED, salvo diversa indicazione, e metadati CC0 1.0.
Pagina, API e MCP consumano lo stesso corpus. [Fonte, date, condizioni di riuso e riproduzione](TED_NOTICES.md).

### Conto Annuale RGS · personale e costo del lavoro 2020

Le distribuzioni ufficiali DFP, CC BY 4.0, aggiungono 244.566 righe di costo e
101.546 di personale al corpus pubblico. Snapshot storico 2020, con anno e
chiave amministrazione RGS; coperture distinte, nessun totale sintetico né
assimilazione a SIOPE cassa. [Fonte, limiti e riproduzione](CONTO_ANNUALE.md).

### Conto Annuale RGS · occupazione per tipo di istituzione 2010-2024

Il catalogo RGS OpenBDAP (serie `PCA_OCC_DIP_TENT_001`, un pacchetto CKAN per
anno, CC BY 3.0 dichiarata sulle pagine) aggiunge 575 righe: personale al 31
dicembre e lavoro flessibile in unità annue per tipo di istituzione, dal 2010
al 2024, in un solo dataset con la colonna `Anno`. Sul 2020 i totali sono
ricalcolati dal file per ente e riscontrati con lo snapshot DFP; ogni scarto non
dichiarato ferma l'ETL. [Fonte, limiti e riproduzione](CONTO_ANNUALE.md#occupazione-per-tipo-di-istituzione-2010-2024).

### Conto Annuale RGS · occupazione per istituzione 2010-2024

La serie OpenBDAP per ente (`PCA_OCC_DIP_ENTE_001`, un pacchetto CKAN per anno,
CC BY 3.0 dichiarata sulle pagine) aggiunge 153.121 righe: una per anno e
istituzione, con le stesse misure della serie per tipo, sommate dalle righe per
contratto e categoria. Per ogni anno la somma per tipo deve ridare la serie per
tipo (personale identico, lavoro flessibile entro l'arrotondamento fino al
2020). I 15 CSV originali (148 MB) non sono versionati: il lock ne vincola byte
e SHA-256. [Fonte, limiti e riproduzione](CONTO_ANNUALE.md#occupazione-per-istituzione-2010-2024).

### Conto Annuale RGS · retribuzioni medie per gruppo di contratti 2007-2024

Retribuzione media annua lorda pro capite di 14 gruppi di contratti
(magistrature, carriere prefettizia, diplomatica e penitenziaria, forze di
polizia e armate, vigili del fuoco, e per confronto ministeri, scuola, sanità ed
enti locali), dai microdati del sito del Conto Annuale. Si pubblicano solo le
medie derivate; licenza `not-declared`, base di riuso l'art. 52, comma 2, CAD (#825).
[Fonte, metodo e limiti](CONTO_ANNUALE.md#retribuzioni-medie-per-gruppo-di-contratti-2007-2024).

### ISTAT Bes dei territori · Salute

Il dominio completo `BES_01`, edizione 2025, aggiunge sei indicatori e 46.157
osservazioni su 135 territori, di cui 107 province. Periodi e unità distinti per
indicatore; flag di significatività conservato, nessun dato comunale o indice
composito. Fonte `istat-bes-salute`, API e MCP con selettore condiviso e pagine
di massimo 100 righe. [Lock, denominatori, geografia e riproduzione](research/ISTAT_BES_SALUTE.md).

### ISTAT BES dei territori — Istruzione e formazione

Dominio BES_02, edizione 2025: nove indicatori, 14.952 osservazioni e 139
territori (111 province), con periodi e denominatori propri. Percentuali e
tasso specifico di coorte, non spesa o efficienza; 76 celle ignote `g`, nessuna
imputazione comunale. Fonte `istat-bes-istruzione`, API/MCP paginati.
[Lock, definizioni e limiti](research/ISTAT_BES_ISTRUZIONE.md).

### ISTAT BES dei territori — Lavoro e conciliazione dei tempi di vita

Dominio BES_03, edizione 2025: sei indicatori, 19.120 osservazioni e 135
territori, di cui 107 province. Periodi e denominatori propri per indicatore
(occupazione, mancata partecipazione, giornate retribuite, infortuni). Tassi e
percentuali, non spesa pubblica. Fonte `istat-bes-lavoro`, API/MCP paginati.
[Lock, denominatori, geografia e riproduzione](research/ISTAT_BES_LAVORO.md).

### ISTAT BES dei territori — Benessere economico

Dominio BES_04, edizione 2025: cinque indicatori, 19.592 osservazioni e 139
territori. Il periodo complessivo 2004–2024 non vale per ogni indicatore:
ciascuno ha il proprio intervallo. Redditi, retribuzioni e pensioni delle
famiglie, non spesa pubblica; medie e percentuali non si sommano tra territori.
Fonte `istat-bes-economico`, API/MCP paginati. Source lock:
`scripts/etl/specs/istat-bes-economico-2004-2024.source.json`.

### ISTAT BES dei territori — Relazioni sociali

Dominio BES_05, edizione 2025: due indicatori, 1.330 osservazioni e 135
territori (107 province), con periodi e unità propri. Solo `SEX=T` nel payload
ufficiale; 8 celle non significative `n`, nessuna imputazione. Fonte
`istat-bes-relazioni`, API/MCP paginati, nessuna UI in questa tranche.
[Lock, definizioni e limiti](research/ISTAT_BES_RELAZIONI.md).

### ISTAT BES dei territori — Politica e istituzioni

Dominio BES_06, edizione 2025: sette indicatori, 15.818 osservazioni e 139
territori (111 province), con periodi e unità propri. Solo `SEX=T` nel payload
ufficiale; 2.115 celle senza valore restano null senza flag inventato. Fonte
`istat-bes-politica`, API/MCP paginati, nessuna UI in questa tranche.
[Lock, definizioni e limiti](research/ISTAT_BES_POLITICA.md).

### ISTAT BES dei territori — Sicurezza

Dominio BES_07, edizione 2025: sei indicatori, 14.481 osservazioni e 139
territori (111 province), con periodi e unità propri. Solo `SEX=T` nel payload
ufficiale; 1 cella ignota `g`, nessuna imputazione. Fonte
`istat-bes-sicurezza`, API/MCP paginati, nessuna UI in questa tranche.
[Lock, definizioni e limiti](research/ISTAT_BES_SICUREZZA.md).

### ISTAT BES dei territori — Paesaggio e patrimonio culturale

Dominio BES_09, edizione 2025: tre indicatori, 3.760 osservazioni e 139
territori (111 province). Solo `SEX=T`; 3 celle `n`/`g`; valori in centesimi.
Fonte `istat-bes-paesaggio`, API/MCP paginati, nessuna UI.
[Lock, definizioni e limiti](research/ISTAT_BES_PAESAGGIO.md).

### ISTAT BES dei territori — Qualità dei servizi

Dominio BES_12, edizione 2025: otto indicatori, 15.858 osservazioni e 139
territori (111 province). Solo `SEX=T`; 76 celle `n`/`g`; valori in decimi.
Fonte `istat-bes-servizi`, API/MCP paginati, nessuna UI.
[Lock, definizioni e limiti](research/ISTAT_BES_SERVIZI.md).

### ISTAT BES dei territori — Ambiente

Dominio BES_10, edizione 2025: undici indicatori, 13.423 osservazioni e 139
territori (111 province). Solo `SEX=T`; 412 celle `g`; valori in centesimi.
Fonte `istat-bes-ambiente`, API/MCP paginati, nessuna UI.
[Lock, definizioni e limiti](research/ISTAT_BES_AMBIENTE.md).

### ISTAT BES dei territori — Innovazione, ricerca e creatività

Dominio BES_11, edizione 2025: quattro indicatori, 5.413 osservazioni e 135
territori (107 province). Solo `SEX=T`; nessuna cella `n`/`g`; valori in decimi;
`11RIC025` resta firmato. `DF_BES_TERRIT_8` assente dal catalogo IstatData.
Fonte `istat-bes-innovazione`, API/MCP paginati, nessuna UI.
[Lock, definizioni e limiti](research/ISTAT_BES_INNOVAZIONE.md).

### ISTAT · soglia di povertà assoluta (34_211)

Soglie monetarie mensili di povertà assoluta, anni 2005–2024: 36.078
osservazioni (6.050 null), 23 territori, tipologie familiari e ampiezze
demografiche. Valori in centesimi di euro; `soldi.present` true ma **non** è
spesa pubblica né confrontabile con le incidenze. Fonte
`istat-poverta-soglia-assoluta`, API `/api/territori/poverta-soglia-assoluta`,
MCP `istat_poverta_soglia_assoluta`, contesto su `/poverta`.
[Lock, definizioni e limiti](research/ISTAT_POVERTA_SOGLIA_ASSOLUTA.md).

### ISTAT · soglia di povertà relativa (34_727_DF_DCCV_POVERTA_11)

Soglie monetarie mensili nazionali di povertà relativa, anni 2014–2024 senza il
2021: 70 osservazioni pubblicate su 77 della fonte, solo Italia, ampiezze
`N1`…`N7_GE`. Valori in centesimi; `soldi.present` true ma **non** è spesa
pubblica né confrontabile con le incidenze o con la soglia assoluta. Fonte
`istat-poverta-soglia-relativa`, API `/api/territori/poverta-soglia-relativa`,
MCP `istat_poverta_soglia_relativa`, contesto su `/poverta`.
[Lock, definizioni e limiti](research/ISTAT_POVERTA_SOGLIA_RELATIVA.md).

### ISTAT · povertà relativa per regione (34_727_DF_DCCV_POVERTA_8 e _10)

Incidenza di povertà **relativa** di famiglie e individui per i 30 territori
della serie corrente — Italia, Nord e Mezzogiorno, le cinque ripartizioni, le
venti regioni e le due province autonome — anni 2014–2024: 636 valori diffusi
sulle 660 celle della griglia. Le altre 24 non sono zeri e restano dichiarate
distinte: 22 celle che la fonte non diffonde e 2 righe assenti dalla risposta.
`soldi.present` false: è un'incidenza, non un importo, e i territori sono
annidati, quindi sommarli non ha senso. L'incidenza **assoluta** non è
pubblicata per regione e si ferma alle ripartizioni: nessun confronto riga per
riga con le altre fette 34_727. Fonte `istat-poverta-regioni`, API
`/api/territori/poverta-regioni`, MCP `istat_poverta_regioni`; nessuna UI.
[Lock, definizioni e limiti](research/ISTAT_POVERTA_REGIONI.md).

### Eurostat · AROPE Europa 2030 (`ilc_peps01n`)

Rischio di povertà o esclusione sociale (definizione Europa 2030): Italia,
età TOTAL, sesso T, anni 2015–2025. Undici osservazioni con tasso (decimi) e
persone in migliaia. `soldi.present` false: non è spesa pubblica e **non** è
confrontabile con povertà assoluta/relativa ISTAT (`34_727`) né con la serie
Europa 2020 (`ilc_peps01`). Fonte `eurostat-arope`, API `/api/spese/arope`,
MCP `eurostat_arope`, sezione su `/poverta`.
[Lock, definizioni e limiti](research/EUROSTAT_AROPE.md).

### Procedimenti giudiziari dei parlamentari (XIX legislatura)

Raccolta curata, non tabella ufficiale: 626 parlamentari esaminati, procedimenti
penali e della Corte dei conti con stato del giudizio, gradi, pena dell'ultima
sentenza e fonti caso per caso. Ogni caso richiede un atto pubblicato
dell'autorità competente oppure due editori indipendenti. Non misura la
colpevolezza né la totalità dei procedimenti, e l'assenza di casi non è un
attestato. Chiavi di join `d<numero>_19` e `s<id>`, le stesse dei roster Camera e
Senato. Snapshot `parlamento-giudiziario-xix`, API
`/api/politici/giudiziario`, UI nella scheda personale di `/politici`, nessun
dataset MCP. [Perimetro, regole di evidenza e limiti](PARLAMENTO_GIUDIZIARIO.md).

### Ex Ilva · modello 3D dello stabilimento

Contorni da OpenStreetMap (ODbL 1.0) e altezze dal rilievo LiDAR MASE 2008-2010
(CC BY 4.0), preparati dal progetto
[ilva-timeline](https://github.com/LeandroLP23/ilva-timeline). Quattro file
bloccati per byte e SHA-256 a un commit pubblicato
(`scripts/etl/specs/ex-ilva-stabilimento.source.json`). Asset
`public/mappe/ilva/stabilimento.json`, UI `/studi/ex-ilva`; nessuna API, nessun
dataset MCP. `soldi` assente: gli importi dello studio non hanno un luogo nello
stabilimento e la mappa non li distribuisce sugli impianti. Periodo mostrato
1955-2026, importi dal 2012: campagna, cantiere, coperture dei parchi, cumuli e
altoforni fermi cambiano per anno; le altezze restano quelle del rilievo o sono
ricostruite, la città è quella attuale e l'estensione dello stabilimento è quella
attuale già dal 1965. Nomi, codici dei camini (planimetria e scheda B.6 dell'AIA
2011) e aree servono alle schede degli impianti. Polveri e fumo sono un'animazione
illustrativa, proporzionale all'ultima produzione di acciaio documentata: non sono
una misura. Le polveri escono solo dai parchi scoperti (minerale fino al 2019,
carbone fino al 2021). I cumuli del rilievo fuori dalle coperture dei parchi
primari si fermano al 2021: dal 2022 sono coperti anche i parchi secondari
(ISPRA, 13° rapporto sui controlli, 2026, pp. 14 e 69). Gli eventi sono una
raccolta curata (`src/lib/ex-ilva-events.ts`), ognuno con la sua fonte: non è una
cronologia completa.

Rigenerazione: scaricare i quattro `url` della specifica in una cartella ed
eseguire `python3 scripts/etl/ex_ilva_stabilimento.py --input-dir CARTELLA --write`;
controllo offline con `--check`.

### Studentati PNRR

Studio `/pnrr/studentati` (issue #971), specifica
`scripts/etl/specs/studentati-pnrr.source.json`, ETL `scripts/etl/studentati_pnrr.py`.
Il payload `src/data/generated/studentati-pnrr.json` è servito da `dvns_snapshots`
con ricevuta versionata; nessuna API o dataset MCP dedicato.

- **Interventi:** file `interventi-pnrr.js` e `interventi.js` del portale Housing
  universitario del MUR, letti come dati e mai eseguiti (un parser testuale
  rifiuta funzioni, chiamate e assegnazioni). Licenza non dichiarata dal MUR.
- **Fabbisogno:** Allegato B al D.M. 481/2024 (rev. 29/05/2024). Ogni riga deve
  rispettare fuori sede − offerta = non coperti; la formula del 20% è ricalcolata
  e l'unica riga incoerente (Cosenza) è segnalata, non corretta in silenzio.
- **Contributi:** elenco CDP dei 358 interventi AV026 al 26/08/2026; i posti di
  ogni codice devono coincidere con il portale MUR.
- **ReGiS:** misure M4C1R1.07 e M4C1I5.01 lette dall'API DVNS `/api/pnrr/progetti`
  (Italia Domani, 13/06/2026, CC BY 4.0).
- **Distanze:** confini comunali ISTAT 01/01/2026 (UTM 32N, CC BY 4.0), baricentri
  calcolati senza dipendenze esterne; distanza in linea d'aria dal capoluogo di
  riferimento più vicino. Non è la distanza dalla sede dei corsi: l'elenco USTAT
  delle sedi non era raggiungibile al momento dell'acquisizione.
- **Regole:** 15 citazioni testuali da D.M. 481/2024, Avviso CDP, Allegato B e
  Ordinanza n. 10/2026, verificate alla pagina indicata.

Rigenerazione: mettere gli artefatti della specifica in `.cache/studentati-pnrr`
ed eseguire `python3 scripts/etl/studentati_pnrr.py --write --code-sha SHA`; poi
caricare il payload in `dvns_snapshots` e versionare la ricevuta.

### Ex Ilva · acciaio, PM10 ed emissioni dichiarate

Snapshot tipizzato `src/data/generated/ex-ilva-ambiente.json` (issue #919),
specifica `scripts/etl/specs/ex-ilva-ambiente.source.json`, UI `/studi/ex-ilva`;
nessuna API, nessun dataset MCP. `soldi` assente. Le tre misure condividono solo
l'anno: nessun legame di causa, nessuna interpolazione, anni senza documento vuoti.

- **Acciaio:** valori letti nella frase citata di documenti istituzionali o
  aziendali bloccati per SHA-256. `basis: cited` indica un documento Finsider,
  Italsider o Ilva letto attraverso una tesi che lo cita; i valori che le tesi
  riprendono da libri o giornali, e quelli leggibili solo in un'immagine, sono
  esclusi. Esclusi anche il 2015 (la cifra ISPRA coincide con lo spedito) e il
  2021 (nessuna cifra precisa). Le misure non sono del tutto omogenee.
- **PM10:** medie dei valori giornalieri dell'API aperta di ARPA Puglia (CC BY
  4.0, dataset su dati.puglia.it), stazioni di via Machiavelli e Talsano, con
  almeno il 90% dei giorni (D.Lgs. 155/2010, allegato XI). La guida dell'API
  documenta gli anni dal 2021; il servizio risponde dal 2007. Le righe ripetute
  contano una volta. Il 2008 di via Machiavelli è vuoto: API e archivi orari di
  ARPA non concordano (37,7 e 31,5). Limite annuale 40 µg/m³, stesso allegato.
- **Emissioni:** dichiarazioni del gestore al registro europeo E-PRTR (versione
  16, CC BY 4.0), solo stabilimento siderurgico; portale e dataset devono
  coincidere.

- **Morti sul lavoro:** elenco curato e non esaustivo
  (`src/lib/ex-ilva-work-deaths.ts`), senza totali, nomi ed età. Un caso entra con
  un atto pubblico o con due editori indipendenti; le malattie professionali sono
  fuori.

Rigenerazione: mettere i file della specifica in `.cache/ex-ilva-ambiente/locked`
ed eseguire `python3 scripts/etl/ex_ilva_ambiente.py --write`; controllo offline
con `--check`.

### ISTAT SITUAS · residenti per la vista per abitante della manovra 2027

- **Fonte:** il registro comunale ISTAT già versionato, `istat-municipality-geography.json`
  (SITUAS, dimensione dei Comuni, residenti 2024).
- **Snapshot:** `src/data/generated/manovra-2027-popolazione.json`, con i 478 Comuni che ricevono
  un contributo, le 20 Regioni e l'Italia (58.943.464 residenti). Lo produce
  `scripts/etl/manovra_popolazione.py`, senza rete.
- **Uso:** importo diviso per i residenti della stessa area, in `/manovra/2027/bonus` (solo
  Italia, perché i bonus non hanno un riparto territoriale) e in `/manovra/2027/contributi`.
- **Limiti:** è una media, non quello che riceve una persona. Associazioni e parrocchie contano nel
  Comune della sede. Sotto i 1.000 abitanti la pagina lo segnala. I contributi senza Comune non
  hanno un valore per abitante.

### SIOPE e ANAC · spesa informatica e subappalti

- **Fonti:** [SIOPE](https://www.siope.it/), pagamenti per codice gestionale 2019-2026 (il 2026 fino
  al 19 dicembre), e [dati aperti ANAC](https://dati.anticorruzione.it/opendata): CIG 2019-2025,
  aggiudicazioni, aggiudicatari e subappalti. File bloccati per byte e SHA-256 in
  `scripts/etl/specs/spesa-informatica.source.json`.
- **Snapshot:** `src/data/generated/spesa-informatica.json`, prodotto da
  `scripts/etl/spesa_informatica.py`.
- **Uso:** la spesa viene dai pagamenti; ANAC dice come si compra, da chi, con quanti subappalti.
- **Limiti:** in SIOPE mancano Ministeri, INPS, INAIL e agenzie fiscali; 497 enti, quasi tutti
  sardi, non hanno pagamenti nel 2023. Il cloud non ha un codice proprio. ANAC non pubblica il
  valore dei subappalti e dal 2024 ne riporta pochissimi: i confronti si fermano al 2023.
- **Difetti della fonte:** dal 2024 alcuni contratti ANAC riportano il tetto dell'accordo quadro e
  26 affidamenti la partita IVA del fornitore al posto dell'importo. Sono elencati nello snapshot
  e non entrano in nessuna somma.

### Commissione europea · bilancio dell'Unione, per Paese

- **Fonte:** [EU spending and revenue 2000-2025](https://commission.europa.eu/strategy-and-policy/eu-budget/long-term-eu-budget/2021-2027/spending-and-revenue_en),
  una cartella con un foglio per anno, bloccata per byte e SHA-256 in `scripts/etl/specs/bilancio-ue.source.json`.
  Popolazione al 1° gennaio: Eurostat `demo_pjan`, in `scripts/etl/specs/bilancio-ue.popolazione.csv`.
- **Condizioni:** riuso con citazione della fonte, [CC BY 4.0](https://commission.europa.eu/legal-notice_en).
- **Snapshot:** `src/data/generated/bilancio-ue.json` in `dvns_snapshots`, con ricevuta versionata; prodotto
  da `scripts/etl/bilancio_ue.py`. Contiene i conti di ogni Paese e tutte le righe di ogni foglio.
  I confini vengono da Natural Earth, pubblico dominio (`scripts/maps/generate_europe_countries.mjs`).
- **Pagina:** `/unione-europea`.
- **Che cosa misura:** «versato» è il contributo nazionale della Commissione, senza i dazi, che sono in una
  colonna a parte. «Saldo» è ricevuto meno versato. Le sovvenzioni di Next Generation EU sono separate e
  mancano prima del 2021; i prestiti non sono nella fonte.
- **Controlli:** in ogni anno le rubriche danno il totale di ogni Paese, i Paesi il totale dell'Unione, le voci
  delle entrate il contributo nazionale. I valori dell'Italia 2021-2024 coincidono con la tabella 7 della
  delibera 2/2026 della Corte dei conti, che però somma i dazi al contributo.

### Eurostat e BCE · deficit e prestiti delle banche

- **Fonti:** Eurostat [gov_10dd_edpt1](https://ec.europa.eu/eurostat/databrowser/view/gov_10dd_edpt1/default/table) (B.9 e D.41
  delle amministrazioni pubbliche) e [nama_10_gdp](https://ec.europa.eu/eurostat/databrowser/view/nama_10_gdp/default/table), CC BY 4.0;
  BCE, statistiche sui bilanci bancari, serie `BSI.M.IT.N.A.A20T.A.4.U6.2240.Z01.E` (imprese) e `…2250…` (famiglie), riuso con citazione.
  Risposte bloccate per byte e SHA-256 in `scripts/etl/specs/deficit-prestiti.source.json`.
- **Snapshot:** `src/data/generated/deficit-prestiti.json`, prodotto da `scripts/etl/deficit_prestiti.py`.
  Contiene i conti annuali 2004-2025 e tutti i mesi dei prestiti da febbraio 2003, flussi e consistenze.
- **Pagina:** `/studi/deficit-e-prestiti`, statica.
- **Che cosa misura:** il deficit è l'indebitamento netto, per competenza. I prestiti netti sono nuovi prestiti meno rimborsi, corretti
  per cessioni e cartolarizzazioni: la serie non corretta (`A20`) scambia le vendite di crediti per rimborsi. Le due grandezze non si
  sommano e il confronto non dimostra una causa.
- **Controlli:** la crescita annua ricalcolata dai flussi coincide con quella della BCE, il deficit sul PIL con quello di Eurostat. Un mese
  mancante ferma la generazione. Il 2003 ha undici mesi e resta fuori dagli anni.

### SIOPE · interessi e prestiti di Regioni, Province e Città metropolitane

- **Fonte:** nessuna nuova. Sono i dataset `siope-uscite-regioni`, `siope-uscite-province` e
  `siope-uscite-citta-metropolitane` già nel corpus, con la stessa versione e la stessa data.
- **Snapshot:** `src/data/generated/enti-debito.json` in `dvns_snapshots`, con ricevuta versionata;
  prodotto da `scripts/etl/enti_debito.py`. `--check` lo ricostruisce offline e confronta i byte.
- **Dopo un aggiornamento SIOPE** il controllo avvisa e non si ferma: la pagina resta alla versione
  precedente, con la sua data, finché non si rilancia `--write --code-sha SHA` e si ricarica il payload.
- **Pagina:** `/debito/enti-territoriali`.
- **Che cosa misura:** interessi, codici `1.07`, e rimborso di prestiti, titolo 4, per ente, anno e
  codice. Le due voci non si sommano: la prima è un costo, la seconda riduce il debito. La quota è sul
  totale dei pagamenti dell'ente: tra Regioni si confronta male, perché solo Sardegna, Friuli-Venezia
  Giulia, Valle d'Aosta, Trento e Bolzano pagano da questi conti anche la sanità. I derivati sono una voce a parte e mostrano solo le uscite.
- **Limiti:** non è il debito residuo. Il 2026 è parziale e non si confronta con un anno intero. Un
  codice senza righe è assente, non zero. Comuni e società partecipate non sono compresi. Le
  anticipazioni di tesoreria rimborsate nel titolo 5 non sono contate. I pagamenti tra enti non sono
  consolidati.

### Ministero della Giustizia · tempi dei tribunali

- **Fonte:** [DG Statistica del Ministero della Giustizia](https://datiestatistiche.giustizia.it/), tre
  cartelle: monitoraggio PNRR per ufficio (2019-giugno 2026), durata effettiva dei procedimenti
  civili (2014-2025), cause civili arrivate e chiuse nei tribunali, mese per mese (2019-2025). File
  bloccati per byte e SHA-256 in `scripts/etl/specs/tribunali.source.json`.
- **Condizioni:** le [note legali](https://datiestatistiche.giustizia.it/it/note_legali.page) parlano
  di riproduzione per fini non commerciali con citazione della fonte; non c'è una licenza aperta.
  Fonte e condizioni sono scritte sulla pagina e nella voce MCP `tribunali`. Il payload non è nel
  repository; chi riusa i dati deve rispettare le stesse condizioni.
- **Snapshot:** `src/data/generated/tribunali.json` in `dvns_snapshots`, con ricevuta versionata;
  prodotto da `scripts/etl/tribunali.py`. Le posizioni sulla mappa vengono dai confini ISTAT
  (`scripts/maps/generate_tribunali_points.mjs`).
- **Pagina:** `/tribunali`.
- **Che cosa misura:** i giorni sono cause aperte a fine periodo diviso cause chiuse nel periodo, per
  i giorni del periodo (disposition time). Sono una stima, non la durata di un processo. La durata
  effettiva è un'altra tavola della fonte e non si mescola con i giorni.
- **Limiti:** il primo semestre 2026 non è un anno intero. I chiusi del 2025 della previdenza sono in
  parte stimati dal Ministero e dal 2026 contano anche gli accertamenti sospesi. Nei flussi mensili
  mancano alcuni mesi: sono contati nel campo `mancanti` e mai trattati come zero. L'arretrato ha un
  perimetro diverso dalle cause aperte: non si calcola una quota. Non ci sono magistrati, spese né
  dati su singoli giudici.

### Normattiva · leggi di bilancio 2017-2026

- **Fonte:** [Normattiva](https://www.normattiva.it/), testo originale pubblicato in Gazzetta
  Ufficiale, esportato in Akoma Ntoso (AKN). Le dieci leggi vanno dalla 232/2016 alla 199/2025.
- **Periodo e formato:** bilanci dal 2017 al 2026, un file XML per legge, bloccato per byte e
  SHA-256 in `scripts/etl/specs/leggi-di-bilancio.source.json`.
- **Snapshot:** `src/data/generated/leggi-di-bilancio.json`, prodotto da
  `scripts/etl/leggi_di_bilancio.py` (`--write`, oppure `--check` con gli XML in
  `.cache/leggi-di-bilancio/`).
- **Che cosa conta:** ogni terna legge, comma e legge richiamata, per le leggi di bilancio, di
  stabilità e finanziarie dal 2001 in poi. Collegamenti di Normattiva e testo sono letti
  separatamente; i casi in cui non coincidono sono nel campo `riscontro`.
- **Limiti:** modifica, proroga, abrogazione, deroga, aumento e riduzione sono riconosciuti dalle
  parole della frase, quindi con possibili errori. I richiami non misurano importi. Un articolo
  si apre su Normattiva dal comma 1: non esiste un indirizzo stabile per il singolo comma.
- **Difetti della fonte:** nelle leggi 207/2024 e 199/2025 alcuni commi sono fusi in un solo
  blocco; il lettore li separa e rifiuta un articolo con numeri mancanti o testo senza numero.

### Bilancio dello Stato · entrate per imposta e spesa per missione

Snapshot tipizzato `src/data/generated/bilancio-stato.json` (issue #759 e #773),
specifica `scripts/etl/specs/bilancio-stato.source.json`. Nessuna pagina propria:
le entrate dal 2011 estendono la sezione 01 di `/studi/bilancio-stato-2025`, le
missioni 2015 e 2022-2024 sono una sezione statica di `/stato` che resta visibile
anche quando OpenBDAP non risponde (`src/components/bilancio-stato/`). Nessuna API,
nessun dataset MCP. Importi in milioni di euro correnti, solo Stato centrale.

- **Entrate:** Titolo I (entrate tributarie) dei 15 file OpenBDAP «Rendiconto
  Pubblicato Elaborabile Entrate Articolo» 2011-2025 (CC BY 3.0), gli stessi byte
  della PR #767. Accertato = «Totale CP», incassato = «Versato CS», previsioni =
  «Previsioni Definitive CP»: tre misure che non si sommano. Serie IRPEF, IVA e
  IRES solo per gli anni con la stessa etichetta della tipologia (IRPEF dal 2014);
  dal 2023 le tipologie sono ricodificate e la composizione parte da quell'anno.
- **Spesa:** 34 missioni per 2015 e 2022-2024 dalle tavole A.7 e A.8 del
  Rendiconto in breve 2024, riclassificate dalla RGS sul bilancio 2024; 2025 dalla
  tavola 11 della Relazione al Rendiconto 2025, nella struttura 2025 e fuori dalla
  serie: serve ai controlli e non viene mostrato, perché `/stato` pubblica già il
  consuntivo 2025 per missione da OpenBDAP. Pagamenti = competenza + residui.
- **Controlli che fermano la build:** Titolo I uguale a T1 e T2 (2015-2024,
  scarti sotto 10.000 euro); 2025 uguale al centesimo all'articolo 3 del disegno
  di legge del Rendiconto; ogni tipologia 2023-2025 uguale alla tavola 6 bis;
  missioni che sommano al totale e alle spese complessive di T1, T2, tavola 10 e
  articolo 2.

Rigenerazione: mettere i file della specifica in `.cache/bilancio-stato/locked`
ed eseguire `python3 scripts/etl/bilancio_stato.py --write`; controllo offline
con `--check`. Quando il catalogo OpenBDAP torna disponibile, riscaricare i 15
CSV e confrontare gli SHA-256.

### Documenti declassificati (pilota)

Raccolta curata secondaria di schede su atti e fondi ufficiali italiani
declassificati o desecretati (Senato, Camera Commissione Moro, ACS, quadro
normativo). Ogni scheda ha URL HTTPS ufficiale, stato di accesso, date distinte
e punti chiave curati; `soldi` è esplicito e di regola assente. Non è un
archivio ufficiale completo e declassificare ≠ pubblicare online. Snapshot
`documenti-declassificati`, UI `/documenti`, API `/api/documenti`, nessun dataset
MCP. [Perimetro e limiti](DOCUMENTI_DECLASSIFICATI.md).
