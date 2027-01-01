export type EditorialDatasetPreview = Readonly<{
  id: string;
  label: string;
  catalogBoundary?: string;
  columns?: readonly Readonly<{
    key: string;
    label: string;
  }>[];
}>;

export type EditorialSurfacePreview = Readonly<{
  surface:
    | "/partecipazioni"
    | "/spese/sanita"
    | "/dati"
    | "/enti"
    | "/appalti/ted"
    | "/appalti/bandi-aperti"
    | "/appalti/mepa"
    | "/pnrr"
    | "/disuguaglianza";
  title: string;
  description: string;
  datasets: readonly EditorialDatasetPreview[];
}>;

export type EditorialTopic = Readonly<{
  section: "appalti" | "incarichi" | "spese" | "controlli" | "trasparenza" | "confronti";
  slug: string;
  title: string;
  description: string;
  introduction: string;
  status: "Fatto documentato" | "Dato mancante" | "Richiede una spiegazione";
  primaryMetric: string;
  primaryLabel: string;
  hubSummary: string;
  readingNotes: readonly string[];
  datasets: readonly EditorialDatasetPreview[];
  featuredExploration?: Readonly<{ href: string; title: string; description: string }>;
}>;

export const EDITORIAL_TOPICS: readonly EditorialTopic[] = [
  {
    section: "appalti",
    slug: "affidamenti-diretti",
    title: "Affidamenti diretti e CIG",
    description: "Quanti acquisti senza gara fanno ministeri, agenzie e autorità, quanto valgono e chi li riceve, dagli elenchi pubblicati sui loro siti.",
    introduction: "Un affidamento diretto è un acquisto in cui l’amministrazione sceglie l’impresa senza fare una gara. La legge lo permette sotto certe soglie. Qui ci sono quelli che ministeri, agenzie e autorità pubblicano sui propri siti.",
    status: "Fatto documentato",
    primaryMetric: "6.506",
    primaryLabel: "affidamenti diretti",
    hubSummary: "Quanti ne fa ogni ente, quanto valgono e a chi vanno.",
    readingNotes: [
      "Solo una parte degli affidamenti ha un importo e il nome di chi lo riceve: i totali sono più bassi del vero.",
      "Per alcune righe si conosce solo l’anno, non il giorno.",
      "Un affidamento diretto è permesso dalla legge: da solo non indica uno spreco.",
      "Gli altri elenchi di questa pagina possono contenere gli stessi acquisti: non vanno sommati.",
    ],
    datasets: [
      {
        id: "affidamenti-diretti",
        label: "Affidamenti diretti",
        columns: [
          { key: "ente", label: "Ente" },
          { key: "oggetto", label: "Oggetto" },
          { key: "importo", label: "Importo" },
          { key: "contraente", label: "Contraente" },
          { key: "cig", label: "CIG" },
        ],
      },
      {
        id: "cig-ministeri",
        label: "Gare e affidamenti dei ministeri",
        columns: [
          { key: "ente", label: "Ente" },
          { key: "cig", label: "CIG" },
          { key: "aggiudicatario", label: "Aggiudicatario" },
          { key: "importo_euro", label: "Importo" },
          { key: "data", label: "Data" },
        ],
      },
      {
        id: "cig-autorita",
        label: "Gare e affidamenti delle autorità",
        columns: [
          { key: "ente", label: "Ente" },
          { key: "cig", label: "CIG" },
          { key: "aggiudicatario", label: "Aggiudicatario" },
          { key: "importo_euro", label: "Importo" },
          { key: "data", label: "Data" },
        ],
      },
      { id: "cig-aggiudicatari-extra", label: "Altri affidamenti con il vincitore" },
      { id: "procurement-atti-mimit", label: "Atti di acquisto del Ministero delle Imprese" },
      {
        id: "procurement-indici-mimit",
        label: "Elenchi di atti del Ministero delle Imprese",
        catalogBoundary: "Mescola pagine di elenco e singoli atti: vanno separati prima di pubblicare le righe.",
      },
      { id: "procurement-affidamenti-c1-extra", label: "Altri affidamenti dei ministeri" },
      { id: "procurement-difesa-direzioni", label: "Affidamenti delle direzioni della Difesa" },
      { id: "procurement-difesa-procedimenti", label: "Procedimenti della Difesa" },
      {
        id: "procurement-partecipate",
        label: "Affidamenti delle società partecipate",
        catalogBoundary: "Contiene affidamenti già presenti in altri elenchi: vanno tolti i doppioni.",
      },
      {
        id: "procurement-mimit-dork",
        label: "Altri atti del Ministero delle Imprese",
        catalogBoundary: "Contiene atti già presenti in altri elenchi: vanno tolti i doppioni.",
      },
    ],
  },
  {
    section: "appalti",
    slug: "fornitori",
    title: "Fornitori e aggiudicatari",
    description: "Le imprese che ricevono affidamenti da ministeri e agenzie e quelle che vincono i lotti delle gare Consip.",
    introduction: "Chi vende alle amministrazioni nazionali: i fornitori con un importo pubblicato e le imprese che hanno vinto i lotti delle gare Consip.",
    status: "Fatto documentato",
    primaryMetric: "682",
    primaryLabel: "imprese ed enti fornitori",
    hubSummary: "Chi riceve gli affidamenti e chi vince le gare Consip.",
    readingNotes: [
      "La classifica per importo riguarda solo i fornitori che hanno sia il nome sia l’importo.",
      "Imprese dello stesso gruppo restano separate.",
      "Lo stesso lotto Consip può comparire in più anni: qui viene contato una volta.",
      "Vincere un lotto Consip non dice quanto l’impresa ha poi incassato.",
    ],
    datasets: [
      {
        id: "vincitori",
        label: "Fornitori per settore e importo",
        columns: [
          { key: "ragione_sociale", label: "Fornitore" },
          { key: "settore_cpv", label: "Settore" },
          { key: "enti_committenti", label: "Enti committenti" },
          { key: "importo_totale", label: "Importo totale" },
        ],
      },
      {
        id: "gruppi-vincitori",
        label: "Gruppi societari",
        catalogBoundary: "Per dire che due imprese sono dello stesso gruppo non basta un nome simile: serve una verifica.",
        columns: [
          { key: "gruppo", label: "Gruppo" },
          { key: "ragione_sociale", label: "Fornitore" },
          { key: "importo_euro", label: "Importo" },
          { key: "fonte_url", label: "Fonte" },
        ],
      },
      { id: "consip-ranking", label: "Classifica dei vincitori Consip" },
      { id: "consip-winners-2024", label: "Vincitori Consip, 2024" },
      { id: "consip-winners-2025", label: "Vincitori Consip, 2025" },
      { id: "consip-winners-2026", label: "Vincitori Consip, 2026" },
      { id: "vincitori-cig", label: "Vincitori, contratto per contratto" },
      { id: "consip-contratti-riconciliati", label: "Contratti Consip" },
      {
        id: "consip-snapshot-strutturati",
        label: "File originali Consip",
        catalogBoundary: "Sono file di anni e formati diversi, alcuni incompleti: non formano un unico elenco.",
      },
    ],
  },
  {
    section: "appalti",
    slug: "rinnovi-proroghe",
    title: "Rinnovi, proroghe e incarichi ripetuti",
    description: "Incarichi rinnovati, prorogati o affidati più volte alla stessa persona o impresa dallo stesso ente.",
    introduction: "Quando lo stesso ente dà più incarichi alla stessa persona o impresa, uno dopo l’altro. Mettere in fila gli atti aiuta a capire quanto dura davvero il rapporto.",
    status: "Richiede una spiegazione",
    primaryMetric: "440",
    primaryLabel: "incarichi ripetuti",
    hubSummary: "Chi riceve più incarichi di seguito dallo stesso ente.",
    readingNotes: [
      "Quasi mai si conoscono gli importi, quindi non c’è un totale in euro.",
      "Due incarichi di fila non sono di per sé un problema: servono l’oggetto, la durata e i motivi.",
      "Gli enti che non pubblicano gli elenchi non compaiono.",
    ],
    datasets: [{
      id: "rinnovi-proroghe",
      label: "Rinnovi e proroghe",
      columns: [
        { key: "ente", label: "Ente" },
        { key: "nome", label: "Nominativo" },
        { key: "tipo", label: "Tipo" },
        { key: "n_atti", label: "Atti" },
        { key: "periodi", label: "Periodo" },
      ],
    }],
  },
  {
    section: "appalti",
    slug: "consip-da-confrontare",
    title: "Acquisti da rendere confrontabili",
    description: "Acquisti fatti fuori da Consip su prodotti che Consip vende già, e che cosa manca per confrontare i prezzi.",
    introduction: "Consip compra all’ingrosso per tutta la pubblica amministrazione. Alcuni enti comprano da soli prodotti dello stesso tipo. Per sapere se hanno speso di più servono dati che gli atti non riportano.",
    status: "Dato mancante",
    primaryMetric: "207",
    primaryLabel: "acquisti esaminati",
    hubSummary: "Acquisti fuori da Consip: perché il prezzo non si può ancora confrontare.",
    readingNotes: [
      "Nessuno di questi acquisti si può dire più caro o meno caro di Consip.",
      "La convenzione indicata è la più vicina che abbiamo trovato, non per forza lo stesso prodotto.",
      "In alcuni casi l’acquisto autonomo è permesso, per esempio se la convenzione non è attiva.",
    ],
    datasets: [{
      id: "fuori-consip",
      label: "Acquisti fuori da Consip",
      columns: [
        { key: "ente", label: "Ente" },
        { key: "oggetto", label: "Oggetto" },
        { key: "cig", label: "CIG" },
        { key: "importo", label: "Importo" },
        { key: "motivo_non_confrontabile", label: "Perché non confrontabile" },
      ],
    }],
  },
  {
    section: "incarichi",
    slug: "consulenze-legali",
    title: "Consulenze legali",
    description: "Quanto spendono ministeri, agenzie e autorità in avvocati e studi legali esterni, ente per ente.",
    introduction: "Gli incarichi dati ad avvocati e studi legali esterni da ministeri, agenzie e autorità, con gli importi pubblicati.",
    status: "Fatto documentato",
    primaryMetric: "341",
    primaryLabel: "incarichi legali",
    hubSummary: "Quanto spendono gli enti nazionali in avvocati esterni.",
    readingNotes: [
      "Il totale somma solo gli incarichi con un importo.",
      "Undici enti non hanno un elenco leggibile: non vuol dire che non abbiano dato incarichi.",
      "Un avvocato esterno può essere necessario: un incarico da solo non indica uno spreco.",
    ],
    datasets: [{
      id: "consulenze-legali",
      label: "Consulenze legali",
      columns: [
        { key: "ente", label: "Ente" },
        { key: "nome_studio", label: "Studio o professionista" },
        { key: "oggetto", label: "Oggetto" },
        { key: "anno", label: "Anno" },
        { key: "importo", label: "Importo" },
      ],
    }],
  },
  {
    section: "incarichi",
    slug: "pnrr",
    title: "Consulenze e incarichi PNRR",
    description: "Quanto spendono i ministeri per gli esperti del PNRR e quali incarichi hanno firmato gli enti nazionali.",
    introduction: "Per gestire il PNRR le amministrazioni pagano esperti esterni. Ci sono due modi per vederlo: i pagamenti nel bilancio dei ministeri e i contratti pubblicati dagli enti.",
    status: "Fatto documentato",
    primaryMetric: "159",
    primaryLabel: "incarichi con un nome",
    hubSummary: "I pagamenti dei ministeri per gli esperti e i contratti pubblicati dagli enti.",
    readingNotes: [
      "I pagamenti dei ministeri e i contratti degli enti non si sommano: sono due misure diverse.",
      "Il bilancio non dice a chi sono andati i soldi.",
      "Dove il pagato è zero, il fondo c’era ma quell’anno non è uscito niente.",
    ],
    datasets: [{
      id: "consulenze-pnrr",
      label: "Consulenze PNRR",
      columns: [
        { key: "strato", label: "Strato" },
        { key: "ente", label: "Ente" },
        { key: "nome_o_ditta", label: "Nominativo o ditta" },
        { key: "oggetto", label: "Oggetto" },
        { key: "importo", label: "Importo" },
      ],
    }],
  },
  {
    section: "incarichi",
    slug: "nominativi",
    title: "Incarichi con nome e compenso",
    description: "Chi riceve incarichi di consulenza e collaborazione dagli enti nazionali, con compenso, durata e oggetto.",
    introduction: "I singoli incarichi di consulenza e collaborazione che 44 enti nazionali pubblicano con il nome di chi li riceve e il compenso.",
    status: "Fatto documentato",
    primaryMetric: "1.633",
    primaryLabel: "incarichi con un nome",
    hubSummary: "Chi li riceve, da quale ente e per quale compenso.",
    readingNotes: [
      "Il compenso è quello previsto dal contratto, non sempre quello pagato.",
      "Gli enti che non pubblicano un elenco leggibile non compaiono.",
      "Gli altri elenchi della pagina possono contenere gli stessi incarichi: non vanno sommati.",
      "Un incarico autorizzato a un dipendente può essere pagato da un altro soggetto, anche privato.",
    ],
    datasets: [
      {
        id: "nominativi-incarichi",
        label: "Incarichi con nome e compenso",
        columns: [
          { key: "ente", label: "Ente" },
          { key: "nome", label: "Nominativo" },
          { key: "oggetto", label: "Incarico" },
          { key: "dal", label: "Dal" },
          { key: "importo_totale", label: "Compenso totale" },
        ],
      },
      { id: "collaboratori-extra", label: "Altri collaboratori" },
      {
        id: "collaboratori-frammenti",
        label: "Altri elenchi di collaboratori",
        catalogBoundary: "Si sovrappone in parte all’elenco dei collaboratori: vanno tolti i doppioni.",
      },
      {
        id: "cv-incarichi",
        label: "Curriculum e incarichi",
        catalogBoundary: "Per dire se un curriculum è adatto a un incarico serve leggere il bando: le righe non sono pubblicate.",
        columns: [
          { key: "ente", label: "Ente" },
          { key: "nome", label: "Nominativo" },
          { key: "ruolo", label: "Incarico" },
          { key: "anni_esperienza_dichiarati", label: "Esperienza dichiarata" },
          { key: "importo_totale", label: "Compenso totale" },
        ],
      },
      { id: "segnalazioni-card", label: "Schede preparate" },
      { id: "parti-atti", label: "Chi firma e chi riceve gli atti" },
      {
        id: "incarichi-nominativi-shard",
        label: "Elenchi completi di consulenti, ente per ente",
        catalogBoundary: "Gli shard contengono varianti, lotti e granularità diverse dal master: il conteggio non equivale a nuovi incarichi o persone uniche.",
      },
      { id: "incarichi-nominativi-buchi-copertura", label: "Elenchi che non si trovano" },
      { id: "incarichi-nominativi-buchi-riga", label: "Incarichi con dati mancanti" },
    ],
  },
  {
    section: "incarichi",
    slug: "personale-organi",
    title: "Personale, staff e organi",
    description: "Quanti sono i dipendenti pubblici, dove lavorano, come sono cambiati dal 2010 e quanto prendono i vertici degli enti nazionali.",
    introduction: "Quante persone lavorano per lo Stato, le Regioni, i Comuni e gli altri enti pubblici, e quanto guadagna chi guida gli enti nazionali.",
    status: "Fatto documentato",
    primaryMetric: "3.388.794",
    primaryLabel: "dipendenti pubblici a fine 2024",
    hubSummary: "Dove lavorano, quanti erano nel 2010 e quanto prendono i vertici.",
    readingNotes: [
      "Si contano le persone in servizio il 31 dicembre. Il lavoro a termine è misurato in anni di lavoro e resta fuori.",
      "Dal 2010 al 2024 il conto ha incluso nuovi enti: non tutta la crescita sono assunzioni.",
      "I compensi dei vertici sono solo quelli pubblicati, e alcuni sono il massimo previsto.",
      "Avere più o meno personale non dice da solo se un ente lavora bene.",
    ],
    featuredExploration: {
      href: "/personale-pa/conto-annuale",
      title: "Quanti dipendenti ha il tuo ente",
      description: "Cerca il tuo Comune, un ministero o un’altra istituzione e guarda come è cambiato il personale dal 2010 al 2024.",
    },
    datasets: [
      {
        id: "personale",
        label: "Personale degli enti nazionali",
        columns: [
          { key: "ente", label: "Ente" },
          { key: "anno", label: "Anno" },
          { key: "teste", label: "Personale" },
          { key: "fte", label: "FTE" },
          { key: "costo_lordo_eur", label: "Costo lordo" },
        ],
      },
      {
        id: "rgs-conto-annuale-costo-2020",
        label: "Conto Annuale · costo del lavoro 2020",
        columns: [
          { key: "Anno", label: "Anno" },
          { key: "Amministrazione", label: "Amministrazione" },
          { key: "Contratto", label: "Contratto" },
          { key: "Descrizione voce", label: "Voce" },
          { key: "Importo euro", label: "Euro" },
        ],
      },
      {
        id: "rgs-conto-annuale-personale-2020",
        label: "Conto Annuale · personale al 31 dicembre 2020",
        columns: [
          { key: "Anno", label: "Anno" },
          { key: "Amministrazione", label: "Amministrazione" },
          { key: "Descrizione qualifica", label: "Qualifica" },
          { key: "Tempo pieno uomini", label: "Tempo pieno uomini" },
          { key: "Tempo pieno donne", label: "Tempo pieno donne" },
        ],
      },
      {
        id: "rgs-conto-annuale-occupazione-tipologia-2010-2024",
        label: "Conto Annuale · personale per tipo di istituzione 2010–2024",
        columns: [
          { key: "Anno", label: "Anno" },
          { key: "Tipo istituzione", label: "Tipo di istituzione" },
          { key: "Numero Dipendenti Uomini Tempo Pieno", label: "Tempo pieno uomini" },
          { key: "Numero Dipendenti Donne Tempo Pieno", label: "Tempo pieno donne" },
        ],
      },
      {
        id: "rgs-conto-annuale-occupazione-ente-2010-2024",
        label: "Conto Annuale · personale per istituzione 2010–2024",
        columns: [
          { key: "Anno", label: "Anno" },
          { key: "Ente", label: "Istituzione" },
          { key: "Tipo istituzione", label: "Tipo di istituzione" },
          { key: "Numero Dipendenti Uomini Tempo Pieno", label: "Tempo pieno uomini" },
          { key: "Numero Dipendenti Donne Tempo Pieno", label: "Tempo pieno donne" },
        ],
      },
      { id: "staff-funzioni", label: "Personale per tipo di lavoro" },
      { id: "indennita-organi", label: "Compensi dei vertici" },
      {
        id: "comparazione-ue",
        label: "Confronti con altri Paesi europei",
        catalogBoundary: "Anni, valute e modi di contare il personale non sono ancora uguali fra i Paesi.",
      },
      {
        id: "comparazione-ue-staff-funzioni",
        label: "Personale per tipo di lavoro in Europa",
        catalogBoundary: "Ogni Paese divide il personale in modo diverso.",
      },
      { id: "openbdap-personale-piani-gestione", label: "Spese di personale nel bilancio dello Stato" },
      { id: "buchi-organico", label: "Dati sul personale che mancano" },
      { id: "cdp-compensi-sedi", label: "Compensi e sedi di Cassa Depositi e Prestiti" },
    ],
  },
  {
    section: "spese",
    slug: "eventi",
    title: "Eventi e convegni",
    description: "Quanto spendono gli enti nazionali per eventi, fiere, convegni e allestimenti.",
    introduction: "Le spese di ministeri e agenzie per eventi, fiere, convegni e allestimenti, quando pubblicano l’importo.",
    status: "Fatto documentato",
    primaryMetric: "109",
    primaryLabel: "eventi e convegni",
    hubSummary: "Chi li organizza, che cosa compra e quanto spende.",
    readingNotes: [
      "Il totale riguarda solo gli eventi con un importo.",
      "Tre decisioni dell’ICE del 2025 riportano la stessa cifra, 152.700 €: può essere un valore complessivo ripetuto.",
      "L’importo non dice se l’evento è stato utile.",
    ],
    datasets: [{
      id: "eventi-convegni",
      label: "Eventi e convegni",
      columns: [
        { key: "ente", label: "Ente" },
        { key: "oggetto", label: "Evento" },
        { key: "contraente", label: "Fornitore" },
        { key: "anno", label: "Anno" },
        { key: "importo", label: "Importo" },
      ],
    }],
  },
  {
    section: "spese",
    slug: "campagne",
    title: "Campagne e pubblicità",
    description: "Campagne istituzionali, grafica, spazi pubblicitari e sponsorizzazioni degli enti nazionali.",
    introduction: "Campagne di comunicazione, spazi pubblicitari, grafica e sponsorizzazioni comprati dagli enti nazionali. Quasi sempre manca il prezzo.",
    status: "Fatto documentato",
    primaryMetric: "94",
    primaryLabel: "acquisti di pubblicità",
    hubSummary: "Che cosa comprano gli enti e quante volte dicono il prezzo.",
    readingNotes: [
      "Il totale riguarda solo gli acquisti con un importo.",
      "Il costo non dice se la campagna ha funzionato.",
    ],
    datasets: [{
      id: "campagne-pubblicita",
      label: "Campagne e pubblicità",
      columns: [
        { key: "ente", label: "Ente" },
        { key: "oggetto", label: "Campagna" },
        { key: "contraente", label: "Fornitore" },
        { key: "anno", label: "Anno" },
        { key: "importo", label: "Importo" },
      ],
    }],
  },
  {
    section: "spese",
    slug: "affitti",
    title: "Affitti e immobili",
    description: "Quanto pagano i ministeri per gli uffici in affitto e quali contratti pubblicano gli enti.",
    introduction: "Lo Stato paga l’affitto di molti uffici. Il bilancio dice quanto spende ogni ministero, i siti degli enti dicono per quali edifici.",
    status: "Fatto documentato",
    primaryMetric: "569 milioni",
    primaryLabel: "pagati dai ministeri nel 2025",
    hubSummary: "Quanto spende ogni ministero e i contratti pubblicati. Un solo record ha sia il canone sia i metri quadri, quindi il prezzo al metro non si può confrontare.",
    readingNotes: [
      "I pagamenti dei ministeri e i canoni dei singoli contratti non si sommano.",
      "Per il 2026 esiste solo la previsione, che qui non è contata.",
      "Alcuni canoni riguardano più edifici insieme.",
    ],
    datasets: [{
      id: "affitti-immobili",
      label: "Affitti e immobili",
      columns: [
        { key: "ente", label: "Ente" },
        { key: "immobile", label: "Immobile" },
        { key: "anno", label: "Anno" },
        { key: "canone_annuo_eur", label: "Canone annuo" },
        { key: "mq", label: "Metri quadrati" },
      ],
    }],
  },
  {
    section: "spese",
    slug: "missioni",
    title: "Missioni e trasferte ministeriali",
    description: "Quanto hanno pagato i ministeri per missioni e trasferte nel 2024 e nel 2025.",
    introduction: "Quanto pagano i ministeri quando il personale si sposta per lavoro: viaggi, alberghi, indennità.",
    status: "Fatto documentato",
    primaryMetric: "421 milioni",
    primaryLabel: "pagati nel 2025",
    hubSummary: "Quanto spende ogni ministero per le trasferte, 2024 e 2025.",
    readingNotes: [
      "Il bilancio non dice chi ha viaggiato, dove e perché.",
      "Per Cassa Depositi e Prestiti risultano riunioni fuori sede, ma nessun importo: manca il dato, non vuol dire zero.",
    ],
    datasets: [
      {
        id: "missioni",
        label: "Missioni dei ministeri",
        columns: [
          { key: "ente", label: "Ministero" },
          { key: "codice_capitolo", label: "Capitolo" },
          { key: "descrizione", label: "Descrizione" },
          { key: "anno", label: "Anno" },
          { key: "pagato", label: "Pagato" },
        ],
      },
      { id: "missioni-cdp", label: "Riunioni fuori sede di Cassa Depositi e Prestiti" },
      { id: "missioni-cdp-buchi", label: "Dati che mancano per Cassa Depositi e Prestiti" },
    ],
  },
  {
    section: "spese",
    slug: "auto-welfare",
    title: "Auto e welfare",
    description: "Buoni pasto, carburante, noleggi e auto comprati dagli enti nazionali.",
    introduction: "Buoni pasto, carburante e noleggio di auto comprati dagli enti nazionali. Le convenzioni Consip sono a parte, perché fissano un tetto e non una spesa.",
    status: "Fatto documentato",
    primaryMetric: "114",
    primaryLabel: "acquisti trovati",
    hubSummary: "Buoni pasto, carburante e auto: chi compra e quanto spende.",
    readingNotes: [
      "Il tetto di una convenzione Consip non è una spesa.",
      "La maggior parte degli acquisti non ha un importo pubblicato.",
    ],
    datasets: [{
      id: "auto-welfare",
      label: "Auto e welfare",
      columns: [
        { key: "ente", label: "Ente" },
        { key: "tipo", label: "Tipo" },
        { key: "oggetto", label: "Oggetto" },
        { key: "modello", label: "Modello" },
        { key: "importo", label: "Importo" },
      ],
    }],
  },
  {
    section: "spese",
    slug: "rimborsi",
    title: "Rimborsi spese",
    description: "I rimborsi spese ai dipendenti che hanno una voce propria nel bilancio dei ministeri.",
    introduction: "I soldi restituiti ai dipendenti per spese fatte per lavoro, come l’iscrizione a un albo professionale. Qui ci sono solo quelli con una voce propria nel bilancio.",
    status: "Fatto documentato",
    primaryMetric: "302 mila €",
    primaryLabel: "pagati nel 2025",
    hubSummary: "Le voci di rimborso nei bilanci dei ministeri.",
    readingNotes: [
      "Un rimborso restituisce una spesa: non è uno stipendio in più.",
      "Molti rimborsi stanno dentro voci più grandi e non si vedono.",
    ],
    datasets: [
      {
        id: "rimborsi-spese",
        label: "Rimborsi spese",
        columns: [
          { key: "ente", label: "Ente" },
          { key: "nome", label: "Beneficiario" },
          { key: "descrizione", label: "Oggetto" },
          { key: "anno", label: "Anno" },
          { key: "pagato", label: "Pagato" },
        ],
      },
      { id: "rimborsi-spese-buchi", label: "Rimborsi che non si riescono a contare" },
    ],
  },
  {
    section: "spese",
    slug: "capitoli-progetti",
    title: "Capitoli contabili e progetti",
    description: "Tutti i capitoli di spesa del bilancio dello Stato dal 2024 al 2026, per missione e ministero.",
    introduction: "Il bilancio dello Stato è diviso in migliaia di capitoli. Qui si vedono per argomento e per ministero, con quello che è stato previsto e quello che è stato pagato.",
    status: "Fatto documentato",
    primaryMetric: "17.792",
    primaryLabel: "capitoli di spesa",
    hubSummary: "Per che cosa spende lo Stato, ministero per ministero.",
    readingNotes: [
      "Il totale comprende gli interessi e il rimborso del debito pubblico.",
      "Per il 2026 ci sono solo le previsioni.",
      "Un capitolo non dice chi ha ricevuto i soldi.",
      "Gli altri elenchi di questa pagina, come 5 per mille, immobili dello Stato e pagamenti di Regioni e ASL, misurano cose diverse e non si sommano al bilancio.",
    ],
    datasets: [
      {
        id: "openbdap-capitoli-2024-2026",
        label: "Capitoli del bilancio dello Stato",
        columns: [
          { key: "amministrazione", label: "Ente" },
          { key: "esercizio", label: "Anno" },
          { key: "numero_capitolo", label: "Numero capitolo" },
          { key: "capitolo", label: "Capitolo" },
          { key: "pagato", label: "Pagato" },
        ],
      },
      {
        id: "capitoli-consulenze",
        label: "Capitoli per consulenze",
        columns: [
          { key: "ente", label: "Ente" },
          { key: "anno", label: "Anno" },
          { key: "codice_capitolo", label: "Capitolo" },
          { key: "descrizione", label: "Descrizione" },
          { key: "pagato", label: "Pagato" },
        ],
      },
      {
        id: "opencup-census-window",
        label: "Controllo sui codici dei progetti",
        catalogBoundary: "Sono cinque righe di controllo, non un elenco di progetti.",
      },
      { id: "openbdap-consulenze-ce", label: "Consulenze nel bilancio dello Stato, voce per voce" },
      { id: "capitoli-consulenze-copertura", label: "Per quali enti ci sono le consulenze" },
      {
        id: "opencup-progetti-bulk",
        label: "Progetti di investimento pubblico",
        catalogBoundary: "I codici dei progetti vanno verificati prima di pubblicare le righe.",
      },
      {
        id: "opencup-soggetti",
        label: "Enti collegati ai progetti",
        catalogBoundary: "Uno stesso ente compare per ogni suo progetto: non è un conto degli enti.",
      },
      {
        id: "opencup-trend-area-soggetto",
        label: "Progetti per area e tipo di ente",
        catalogBoundary: "È un riassunto degli elenchi sui progetti.",
      },
      {
        id: "opencup-metadati",
        label: "Descrizione dei file sui progetti",
        catalogBoundary: "Descrive i file, non contiene altri progetti.",
      },
      {
        id: "siope-inventario-enti",
        label: "Elenco degli enti che pagano",
        columns: [
          { key: "entityType", label: "Tipo di ente" },
          { key: "year", label: "Anno" },
          { key: "registryRows", label: "Righe anagrafiche" },
          { key: "coverageStatus", label: "Copertura" },
        ],
      },
      {
        id: "siope-uscite-asl",
        label: "Pagamenti delle ASL",
        columns: [
          { key: "entityName", label: "Ente" },
          { key: "year", label: "Anno" },
          { key: "month", label: "Mese" },
          { key: "managementLabel", label: "Voce SAN" },
          { key: "amountCents", label: "Importo in centesimi" },
        ],
      },
      {
        id: "siope-uscite-province",
        label: "Pagamenti delle Province",
        columns: [
          { key: "entityName", label: "Ente" },
          { key: "year", label: "Anno" },
          { key: "month", label: "Mese" },
          { key: "amountCents", label: "Importo in centesimi" },
        ],
      },
      {
        id: "siope-uscite-regioni",
        label: "Pagamenti delle Regioni",
        columns: [
          { key: "entityName", label: "Ente" },
          { key: "year", label: "Anno" },
          { key: "month", label: "Mese" },
          { key: "amountCents", label: "Importo in centesimi" },
        ],
      },
      {
        id: "siope-uscite-citta-metropolitane",
        label: "Pagamenti delle Città metropolitane",
        columns: [
          { key: "entityName", label: "Ente" },
          { key: "year", label: "Anno" },
          { key: "month", label: "Mese" },
          { key: "amountCents", label: "Importo in centesimi" },
        ],
      },
      {
        id: "ade-cinque-per-mille-territori-2024",
        label: "5 per mille 2024 · importi erogabili",
        columns: [
          { key: "Territorio", label: "Territorio" },
          { key: "Enti ammessi", label: "Enti ammessi" },
          { key: "Enti senza importo erogabile pubblicato", label: "Senza importo" },
          { key: "Totale erogabile pubblicato (euro)", label: "Erogabile pubblicato" },
        ],
      },
      {
        id: "ade-immobili-prelievo-2015-2024",
        label: "AdE · prelievo fiscale sugli immobili 2015-2024",
        columns: [
          { key: "Voce", label: "Voce" },
          { key: "Anno", label: "Anno" },
          { key: "Importo (mld euro)", label: "Importo (mld €)" },
        ],
      },
      {
        id: "ade-immobili-utilizzo-provincia-2023",
        label: "AdE · utilizzo immobiliare per provincia 2023",
        columns: [
          { key: "Provincia (sigla)", label: "Provincia" },
          { key: "Categoria utilizzo", label: "Categoria" },
          { key: "Indicatore", label: "Indicatore" },
          { key: "Valore", label: "Valore" },
        ],
      },
      {
        id: "ade-immobili-tabelle-2026",
        label: "AdE · tabelle Immobili in Italia 2026",
        columns: [
          { key: "Tabella id", label: "Tabella" },
          { key: "Titolo tabella", label: "Titolo" },
          { key: "Riga", label: "Riga" },
          { key: "Colonna", label: "Colonna" },
          { key: "Valore", label: "Valore" },
        ],
      },
      {
        id: "arera-entrate-2024-2025",
        label: "ARERA · entrate e contributi 2024-2025",
        columns: [
          { key: "Anno", label: "Anno" },
          { key: "Voce", label: "Voce" },
          { key: "Accertamenti (euro)", label: "Accertamenti" },
          { key: "Incassi totali (euro)", label: "Incassi" },
        ],
      },
      {
        id: "arera-spese-2024-2025",
        label: "ARERA · spese per titolo 2024-2025",
        columns: [
          { key: "Anno", label: "Anno" },
          { key: "Voce", label: "Voce" },
          { key: "Impegni (euro)", label: "Impegni" },
          { key: "Pagamenti totali (euro)", label: "Pagamenti" },
        ],
      },
    ],
  },
  {
    section: "trasparenza",
    slug: "documenti-mancanti",
    title: "Documenti che non si trovano",
    description: "Che cosa manca nelle sezioni trasparenza degli enti nazionali, quali pagine non si aprono e come chiedere un documento.",
    introduction: "Bilanci, contratti, consulenti: ogni ente deve pubblicarli. Abbiamo controllato i siti degli enti nazionali e segnato che cosa non si trova.",
    status: "Dato mancante",
    primaryMetric: "258",
    primaryLabel: "documenti o sezioni che mancano",
    hubSummary: "Che cosa manca sui siti degli enti e come chiederlo.",
    readingNotes: [
      "Vale per il giorno del controllo: la pagina può essere stata sistemata.",
      "Non trovare un documento non prova una violazione.",
      "Il sito non manda richieste agli enti: chi vuole può farlo dal collegamento nella riga.",
    ],
    datasets: [
      {
        id: "problemi-trasparenza",
        label: "Dati incompleti",
        columns: [
          { key: "ente", label: "Ente" },
          { key: "sezione", label: "Sezione" },
          { key: "buco", label: "Documento non reperito" },
          { key: "norma", label: "Norma" },
          { key: "istruzione_accesso_civico", label: "Accesso civico" },
        ],
      },
      { id: "catalogo-url-trasparenza", label: "Pagine controllate" },
      { id: "buchi-trasparenza", label: "Sezioni e documenti mancanti" },
      { id: "url-morti", label: "Indirizzi che non funzionano" },
    ],
  },
  {
    section: "trasparenza",
    slug: "perimetro-enti",
    title: "Enti compresi nei dati",
    description: "I 170 enti nazionali di cui il sito raccoglie contratti, incarichi e documenti.",
    introduction: "Le pagine su incarichi, contratti e trasparenza riguardano 170 enti nazionali. Ecco quali sono e quali pagine dei loro siti abbiamo controllato.",
    status: "Fatto documentato",
    primaryMetric: "170",
    primaryLabel: "enti nazionali",
    hubSummary: "L’elenco degli enti di cui il sito raccoglie documenti.",
    readingNotes: [
      "Essere nell’elenco non indica un problema.",
      "Una pagina controllata può non avere tutti i documenti dovuti.",
    ],
    datasets: [
      {
        id: "indice-enti",
        label: "Indice degli enti",
        columns: [
          { key: "denominazione", label: "Ente" },
          { key: "Codice_IPA", label: "Codice IPA" },
          { key: "tipologia", label: "Tipologia" },
          { key: "sito", label: "Sito" },
        ],
      },
      {
        id: "cataloghi-url-supplementari",
        label: "Altre pagine controllate",
        catalogBoundary: "Sono quattro file con colonne diverse.",
      },
      {
        id: "trasparenza-parchi-l38",
        label: "Pagine dei parchi nazionali",
      },
    ],
  },
  {
    section: "controlli",
    slug: "segnalazioni",
    title: "Domande aperte agli enti",
    description: "Casi in cui un documento pubblico fa nascere una domanda: elenchi fermi, spese senza nomi, incarichi da capire.",
    introduction: "Leggendo i documenti pubblici nascono delle domande. Le abbiamo messe in fila, con l’ente, il motivo e la fonte per controllare.",
    status: "Richiede una spiegazione",
    primaryMetric: "168",
    primaryLabel: "domande aperte",
    hubSummary: "Che cosa non torna, su quale ente e dove controllare.",
    readingNotes: [
      "Una domanda non è un’accusa.",
      "Priorità alta vuol dire da controllare prima, non che sia grave.",
      "Gli importi riguardano anni e cose diverse: non si sommano.",
    ],
    datasets: [
      {
        id: "segnalazioni",
        label: "Segnalazioni",
        columns: [
          { key: "priorita", label: "Priorità" },
          { key: "tipo", label: "Tipo" },
          { key: "ente", label: "Ente" },
          { key: "perche", label: "Perché richiede verifica" },
          { key: "importo", label: "Importo" },
        ],
      },
      { id: "segnalazioni-parti", label: "Chi firma e chi riceve gli atti segnalati" },
    ],
  },
  {
    section: "controlli",
    slug: "corte-dei-conti",
    title: "Atti della Corte dei conti",
    description: "Le relazioni della Corte dei conti sugli enti nazionali dal 2022, con i programmi e gli importi esaminati.",
    introduction: "La Corte dei conti controlla come enti e ministeri usano i soldi pubblici. Qui ci sono le relazioni che riguardano gli enti nazionali.",
    status: "Fatto documentato",
    primaryMetric: "93",
    primaryLabel: "atti raccolti",
    hubSummary: "Su quali enti e programmi ha scritto la Corte.",
    readingNotes: [
      "Gli importi sono il valore dei programmi esaminati, non danni accertati.",
      "L’archivio completo delle delibere, compresi Comuni e Regioni, è nella pagina della Corte dei conti.",
    ],
    datasets: [{
      id: "corte-conti",
      label: "Atti della Corte dei conti",
      columns: [
        { key: "ente", label: "Ente" },
        { key: "atto", label: "Atto" },
        { key: "importo", label: "Importo citato" },
        { key: "url", label: "Collegamento" },
      ],
    }],
  },
  {
    section: "controlli",
    slug: "working-set",
    title: "Casi da verificare",
    description: "Quanti casi sono stati raccolti e aspettano ancora un controllo.",
    introduction: "Oltre alle domande già pubblicate ci sono altri casi raccolti e non ancora controllati. Finché non lo sono, pubblichiamo solo quanti sono.",
    status: "Richiede una spiegazione",
    primaryMetric: "3.144",
    primaryLabel: "casi da controllare",
    hubSummary: "Casi raccolti e non ancora controllati.",
    readingNotes: [
      "Un caso raccolto non è uno spreco accertato.",
      "Le righe non sono pubblicate perché nessuno le ha ancora verificate una per una.",
    ],
    datasets: [
      {
        id: "c8-a",
        label: "Primo gruppo",
        catalogBoundary: "Sono casi raccolti e non ancora controllati uno per uno.",
      },
      {
        id: "c8-b",
        label: "Secondo gruppo",
        catalogBoundary: "Sono casi raccolti e non ancora controllati uno per uno.",
      },
      {
        id: "c8-c",
        label: "Terzo gruppo",
        catalogBoundary: "Sono casi raccolti e non ancora controllati uno per uno.",
      },
      {
        id: "c8-d",
        label: "Quarto gruppo",
        catalogBoundary: "Sono casi raccolti e non ancora controllati uno per uno.",
      },
    ],
  },
  {
    section: "confronti",
    slug: "catalogo",
    title: "Confronti fra enti",
    description: "Quanti confronti fra enti sono stati preparati e perché molti non si possono ancora pubblicare.",
    introduction: "Confrontare due enti è giusto solo se si misura la stessa cosa: stesso anno, stessa durata, stesso tipo di spesa. Questi confronti sono stati preparati e aspettano dati omogenei.",
    status: "Richiede una spiegazione",
    primaryMetric: "90",
    primaryLabel: "confronti preparati",
    hubSummary: "Consulenze, contratti e istituzioni da confrontare.",
    readingNotes: [
      "Una differenza fra due enti non prova uno spreco.",
      "Le righe non sono pubblicate finché le misure non sono uguali.",
    ],
    datasets: [
      {
        id: "benchmark-consulenze",
        label: "Confronti fra consulenze",
        catalogBoundary: "Oggetto e durata degli incarichi non sono ancora uguali in tutte le righe.",
      },
      {
        id: "benchmark-contratti",
        label: "Confronti fra contratti",
        catalogBoundary: "Modello, quantità e IVA non coincidono sempre.",
      },
      {
        id: "benchmark-istituzioni",
        label: "Confronti fra istituzioni",
        catalogBoundary: "Anni, valute e modi di contare il personale vanno resi uguali.",
      },
    ],
  },
  {
    section: "spese",
    slug: "sisma-2016-cratere",
    title: "Sisma 2016 nel cratere centrale",
    description:
      "Contributi alle case, opere pubbliche, contratti, varianti, sospensioni e pagamenti per la ricostruzione in Marche, Umbria, Lazio e Abruzzo.",
    introduction:
      "Qui ci sono i ventisette elenchi sulla ricostruzione dopo i terremoti del 2016 e 2017: domande e contributi, opere pubbliche, contratti e fondi per l’emergenza.",
    status: "Fatto documentato",
    primaryMetric: "83.116",
    primaryLabel: "righe pubblicate sul sisma 2016",
    hubSummary: "Case, opere pubbliche, contratti, tempi dei lavori e fondi per l’emergenza.",
    readingNotes: [
      "Stanziato, programmato, concesso, impegnato, aggiudicato e pagato misurano momenti diversi della spesa: non si sommano.",
      "Nel file delle gare un CIG può comparire più volte: per sommare gli importi va contato una volta.",
      "I progetti PNRR sono quelli situati nei Comuni del cratere, anche quando non riguardano il sisma.",
    ],
    datasets: [
      { id: "sisma-2016-quadro-fondi", label: "Quadro per canale" },
      { id: "sisma-2016-privata-regione", label: "Case e imprese, per regione" },
      { id: "sisma-2016-privata-comune", label: "Case e imprese, per Comune" },
      { id: "sisma-2016-pubblica-regione", label: "Opere pubbliche per regione" },
      { id: "sisma-2016-pubblica-fase", label: "Opere pubbliche per fase" },
      { id: "sisma-2016-pubblica-comune", label: "Opere pubbliche per Comune" },
      { id: "sisma-2016-pubblica-opere", label: "Elenco delle opere" },
      { id: "sisma-2016-avanzamento-opere", label: "Opere: fasi 2025 e 2026 a confronto" },
      { id: "sisma-2016-contratti", label: "Contratti, uno per CIG" },
      { id: "sisma-2016-gare", label: "Gare e aggiudicazioni" },
      { id: "sisma-2016-varianti", label: "Varianti" },
      { id: "sisma-2016-sospensioni", label: "Sospensioni" },
      { id: "sisma-2016-stati-avanzamento", label: "Stati di avanzamento" },
      { id: "sisma-2016-subappalti", label: "Subappalti" },
      { id: "sisma-2016-fonti-contratti", label: "Fonti di finanziamento dei contratti" },
      { id: "sisma-2016-pagamenti-cup", label: "Pagamenti per opera" },
      { id: "sisma-2016-opencup", label: "Schede dei progetti (CUP)" },
      { id: "sisma-2016-enti-attuatori", label: "Enti attuatori" },
      { id: "sisma-2016-cup-cig", label: "Collegamenti tra opere e contratti" },
      { id: "sisma-2016-ordinanze", label: "Ordinanze del Commissario" },
      { id: "sisma-2016-riscontro-actionaid", label: "Opere al 30 aprile 2025" },
      { id: "sisma-2016-pnrr-cratere", label: "Progetti PNRR nei Comuni del cratere" },
      { id: "sisma-2016-opencoesione", label: "Progetti OpenCoesione" },
      { id: "sisma-2016-nextappennino", label: "Graduatorie NextAppennino" },
      { id: "sisma-2016-aiuti-imprese", label: "Aiuti alle imprese" },
      { id: "sisma-2016-protezione-civile", label: "Trasferimenti della Protezione Civile" },
      { id: "sisma-2016-emergenza-lazio", label: "Spesa per l'emergenza nel Lazio" },
    ],
    featuredExploration: {
      href: "/studi/sisma-2016-centro-italia",
      title: "Studio Sisma 2016 Centro Italia",
      description: "Fondi, stato delle opere, contratti, tempi dei lavori e dati mancanti.",
    },
  },
] as const;

export const EDITORIAL_SURFACE_PREVIEWS: readonly EditorialSurfacePreview[] = [
  {
    surface: "/dati",
    title: "Spesa storica per dispositivi medici",
    description: "Spesa rilevata nel 2018 e 2019, con rettifiche e perimetro della fonte; non incassi dei fabbricanti o prezzi unitari.",
    datasets: [
      { id: "salute-spesa-dispositivi-2018", label: "Spesa rilevata · 2018" },
      { id: "salute-spesa-dispositivi-2019", label: "Spesa rilevata · 2019" },
    ],
  },
  {
    surface: "/dati",
    title: "Spesa recente per dispositivi medici",
    description: "Spesa rilevata nel 2020 e 2021, con rettifiche e perimetro della fonte; non incassi dei fabbricanti o prezzi unitari.",
    datasets: [
      { id: "salute-spesa-dispositivi-2020", label: "Spesa rilevata · 2020" },
      { id: "salute-spesa-dispositivi-2021", label: "Spesa rilevata · 2021" },
    ],
  },
  {
    surface: "/dati",
    title: "Anagrafica e classificazione dei dispositivi",
    description: "Snapshot BD/RDM e CND distinti dalla spesa storica, senza riclassificazioni automatiche.",
    datasets: [
      { id: "salute-dispositivi-bdrdm", label: "Anagrafica BD/RDM · settembre 2026" },
      { id: "salute-classificazione-cnd", label: "Classificazione CND · settembre 2026" },
    ],
  },
  {
    surface: "/disuguaglianza",
    title: "Distribuzione dei redditi in Italia",
    description: "Gini e rapporto S80/S20, con anni dei redditi e della rilevazione distinti.",
    datasets: [{ id: "eurostat-disuguaglianza-redditi", label: "Disuguaglianza dei redditi · Eurostat" }],
  },
  {
    surface: "/pnrr",
    title: "Tutti i progetti PNRR",
    description: "Registrazioni ReGiS di tutte le missioni, con finanziamenti e localizzazioni dichiarate al 13 giugno 2026.",
    datasets: [{ id: "pnrr-progetti", label: "Catalogo nazionale progetti PNRR" }],
  },
  {
    surface: "/appalti/ted",
    title: "Avvisi TED con committenti in Italia",
    description: "Avvisi europei con almeno un committente in Italia, con ricerca e collegamenti ai documenti ufficiali.",
    datasets: [
      { id: "ted-avvisi-italia-2026-08", label: "Avvisi pubblicati ad agosto 2026" },
    ],
  },
  {
    surface: "/appalti/bandi-aperti",
    title: "Bandi aperti con committente in Italia",
    description: "Avvisi TED con scadenza delle offerte pubblicata e committente in Italia; lavori, servizi e forniture distinguibili.",
    datasets: [{ id: "ted-bandi-aperti-italia-2026-10", label: "Bandi TED con scadenza futura" }],
  },
  {
    surface: "/appalti/mepa",
    title: "MePA e bandi del programma Consip",
    description: "Metadati open data Consip su iniziative e lotti; non sostituisce la bacheca live né gli ordini conclusi.",
    datasets: [{ id: "consip-bandi-gare-programma-2026", label: "Bandi e gare programma 2026" }],
  },
  {
    surface: "/enti",
    title: "Scuole statali nel Comune",
    description: "Le schede comunali collegano i codici scuola MIM alle identità territoriali ufficiali, con copertura e limiti dichiarati.",
    datasets: [
      { id: "mim-scuole-statali-comuni", label: "Sedi scolastiche statali per Comune" },
    ],
  },
  {
    surface: "/dati",
    title: "A misura di Comune",
    description: "Tre serie demografiche ISTAT dal 2014 al 2024, disponibili nel catalogo con unità e geografia della fonte.",
    datasets: [
      { id: "istat-misura-comune-vecchiaia", label: "Indice di vecchiaia" },
      { id: "istat-misura-comune-dipendenza-anziani", label: "Indice di dipendenza anziani" },
      { id: "istat-misura-comune-dipendenza-strutturale", label: "Indice di dipendenza strutturale" },
    ],
  },
  {
    surface: "/dati",
    title: "Economia non osservata",
    description: "Stime ISTAT nazionali 2011–2023 e incidenza territoriale 2023 sul valore aggiunto, con unità e denominatori distinti.",
    datasets: [
      { id: "istat-economia-non-osservata-componenti", label: "Componenti dell’economia non osservata" },
      { id: "istat-economia-sommersa-branche", label: "Economia sommersa per branca" },
      { id: "istat-economia-non-osservata-territori", label: "Incidenza territoriale 2023" },
    ],
  },
  {
    surface: "/dati",
    title: "Patrimonio immobiliare di Comuni ed enti ERP",
    description: "Censimento MEF al 31 dicembre 2023, aggregato per ente: beni per titolo e stato d’uso dichiarato, contratti dati a terzi e canoni, e comunicazione 2023 di ogni ente.",
    datasets: [
      {
        id: "mef-patrimonio-beni-2023",
        label: "Beni per stato d’uso",
        catalogBoundary: "Stato d’uso dichiarato dall’ente, non agibilità, occupazione o valutazione di efficienza.",
      },
      {
        id: "mef-patrimonio-contratti-2023",
        label: "Contratti e canoni dichiarati",
        catalogBoundary: "Canoni contrattuali dichiarati, non incassi; l’edilizia residenziale pubblica compare solo aggregata per ente.",
      },
      {
        id: "mef-patrimonio-adempimento-2023",
        label: "Comunicazione 2023 per ente",
        catalogBoundary: "Adempimento dichiarato al MEF, non qualità dei dati: distingue chi ha comunicato per il 2023 da chi ha beni a sistema da comunicazioni precedenti.",
      },
    ],
  },
  {
    surface: "/dati",
    title: "Fabbricati pubblici fermi",
    description: "Censimento MEF al 31 dicembre 2023: fabbricati di Comuni ed enti ERP dichiarati non utilizzati, inutilizzabili o in ristrutturazione, contati per Comune, senza la posizione dei singoli edifici.",
    datasets: [
      {
        id: "mef-patrimonio-fabbricati-fermi-2023",
        label: "Fabbricati fermi per Comune",
        catalogBoundary: "Stato d’uso dichiarato dall’ente, non agibilità né spreco; un bene in comproprietà è contato una volta per proprietario.",
      },
    ],
  },
  {
    surface: "/dati",
    title: "Spesa statale per territorio 2008–2010",
    description: "Spesa del Bilancio dello Stato per territorio destinatario, un dataset per esercizio: Italia, ripartizioni e Regioni sono livelli sovrapposti da non sommare.",
    datasets: [
      { id: "rgs-spesa-statale-regionalizzata-2008", label: "Esercizio 2008" },
      { id: "rgs-spesa-statale-regionalizzata-2009", label: "Esercizio 2009" },
      { id: "rgs-spesa-statale-regionalizzata-2010", label: "Esercizio 2010" },
    ],
  },
  {
    surface: "/dati",
    title: "Spesa statale per territorio 2011–2013",
    description: "Spesa del Bilancio dello Stato per territorio destinatario, un dataset per esercizio: Italia, ripartizioni e Regioni sono livelli sovrapposti da non sommare.",
    datasets: [
      { id: "rgs-spesa-statale-regionalizzata-2011", label: "Esercizio 2011" },
      { id: "rgs-spesa-statale-regionalizzata-2012", label: "Esercizio 2012" },
      { id: "rgs-spesa-statale-regionalizzata-2013", label: "Esercizio 2013" },
    ],
  },
  {
    surface: "/dati",
    title: "Spesa statale per territorio 2014–2016",
    description: "Spesa del Bilancio dello Stato per territorio destinatario, un dataset per esercizio: Italia, ripartizioni e Regioni sono livelli sovrapposti da non sommare.",
    datasets: [
      { id: "rgs-spesa-statale-regionalizzata-2014", label: "Esercizio 2014" },
      { id: "rgs-spesa-statale-regionalizzata-2015", label: "Esercizio 2015" },
      { id: "rgs-spesa-statale-regionalizzata-2016", label: "Esercizio 2016" },
    ],
  },
  {
    surface: "/dati",
    title: "Spesa statale per territorio 2017–2019",
    description: "Spesa del Bilancio dello Stato per territorio destinatario, un dataset per esercizio: Italia, ripartizioni e Regioni sono livelli sovrapposti da non sommare.",
    datasets: [
      { id: "rgs-spesa-statale-regionalizzata-2017", label: "Esercizio 2017" },
      { id: "rgs-spesa-statale-regionalizzata-2018", label: "Esercizio 2018" },
      { id: "rgs-spesa-statale-regionalizzata-2019", label: "Esercizio 2019" },
    ],
  },
  {
    surface: "/dati",
    title: "Spesa statale per territorio 2020–2022",
    description: "Spesa del Bilancio dello Stato per territorio destinatario, un dataset per esercizio: Italia, ripartizioni e Regioni sono livelli sovrapposti da non sommare.",
    datasets: [
      { id: "rgs-spesa-statale-regionalizzata-2020", label: "Esercizio 2020" },
      { id: "rgs-spesa-statale-regionalizzata-2021", label: "Esercizio 2021" },
      { id: "rgs-spesa-statale-regionalizzata-2022", label: "Esercizio 2022" },
    ],
  },
  {
    surface: "/dati",
    title: "Spesa statale consolidata per territorio 2008–2023",
    description: "Spesa consolidata = Bilancio dello Stato + Enti + Fondi oggetto della pubblicazione, quote regionalizzate: tre dataset con tutti gli esercizi, livelli territoriali sovrapposti da non sommare.",
    datasets: [
      { id: "rgs-spesa-statale-regionalizzata-consolidata", label: "Spesa consolidata" },
      { id: "rgs-spesa-statale-regionalizzata-enti", label: "Componente Enti" },
      { id: "rgs-spesa-statale-regionalizzata-fondi", label: "Componente Fondi" },
    ],
  },
  {
    surface: "/spese/sanita",
    title: "La dotazione ospedaliera",
    description: "Posti letto al 1° gennaio 2023 accanto ai costi CE 2024, con anni e unità distinti.",
    datasets: [{
      id: "salute-posti-letto-2023",
      label: "Posti letto per Regione e disciplina",
      catalogBoundary: "Dotazione dichiarata delle strutture, non pazienti curati, tempi di attesa o qualità delle cure.",
    }],
  },
  {
    surface: "/partecipazioni",
    title: "Approfondimenti sulle partecipate statali",
    description: "Tre viste di dettaglio affiancano il censimento MEF nazionale senza sostituirne il totale né sommare perimetri diversi.",
    datasets: [
      {
        id: "partecipate-statali-focus",
        label: "Focus sulle partecipate statali",
        catalogBoundary: "Il focus seleziona società e documenti di interesse: non rappresenta l’universo nazionale delle relazioni MEF.",
      },
      {
        id: "partecipate-statali-perimetro",
        label: "Perimetro delle partecipate statali",
        catalogBoundary: "È un inventario di controllo del perimetro, non un secondo censimento di partecipazioni da aggiungere alle 53.656 relazioni MEF.",
      },
      {
        id: "partecipate-at-focus",
        label: "Trasparenza delle partecipate",
        catalogBoundary: "Raccoglie percorsi e documenti di Amministrazione Trasparente; non certifica completezza, controllo pubblico attuale o valore economico della quota.",
      },
    ],
  },
] as const;

export function getEditorialTopic(section: EditorialTopic["section"], slug: string) {
  return EDITORIAL_TOPICS.find((topic) => topic.section === section && topic.slug === slug);
}

export function getEditorialTopics(section: EditorialTopic["section"]) {
  return EDITORIAL_TOPICS.filter((topic) => topic.section === section);
}

export function getEditorialSurfacePreview(surface: EditorialSurfacePreview["surface"]) {
  return EDITORIAL_SURFACE_PREVIEWS.find((preview) => preview.surface === surface);
}
