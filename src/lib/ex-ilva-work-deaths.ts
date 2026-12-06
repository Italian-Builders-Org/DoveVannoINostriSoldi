/**
 * Fatal work accidents at the Taranto plant that can be documented: a public
 * act, or two independent publishers. Not a complete list and not a count.
 * No names and no ages: ages differ between sources. A case seen only in a
 * ruling that does not identify the plant stays out.
 */
export type WorkDeathSource = { label: string; url: string; publisher: string; act?: true };
export type WorkDeath = { year: number; date: string; place: string; how: string; employer: "ilva" | "contractor" | null; sources: WorkDeathSource[] };

const FATTO: WorkDeathSource = { label: "Il Fatto Quotidiano, 02/03/2026", url: "https://www.ilfattoquotidiano.it/2026/03/02/ex-ilva-morti-lavoro-taranto-notizie/8311102/", publisher: "Il Fatto Quotidiano" };
const OLYMPUS = "https://olympus.uniurb.it/index.php?";

export const WORK_DEATHS: WorkDeath[] = [
  {
    year: 2003, date: "12 giugno 2003", place: "parchi minerali", employer: null,
    how: "Due morti per il cedimento di una macchina per il minerale, durante i lavori di manutenzione.",
    sources: [{ label: "Cassazione penale, sez. 4, n. 8277/2011", url: `${OLYMPUS}Itemid=60&catid=17%3Acassazione-penale&id=4488%3Acassazione-penale-sez-4-02-marzo-2011-n-8277-&option=com_content&view=article`, publisher: "Corte di cassazione", act: true }, FATTO],
  },
  {
    year: 2006, date: "18 aprile 2006", place: "rete del gas d'altoforno, centrale termoelettrica", employer: "contractor",
    how: "Inalazione di gas durante i lavori su una tubazione.",
    sources: [{ label: "Cassazione penale, sez. 4, n. 38380/2019", url: `${OLYMPUS}Itemid=138&catid=17&id=20998%3Acassazione-penale%2C-sez-4%2C-17-settembre-2019%2C-n-38380-infortunio-mortale-per-inalazione-di-gas-nella-centrale-termoelettrica-mancata-bonifica-preventiva%2C-mancata-chiusura-dell-altoforno%2C-mancata-predisposizione-di-rapide-via-di-fuga&option=com_content&view=article`, publisher: "Corte di cassazione", act: true }],
  },
  {
    year: 2006, date: "17 agosto 2006 (morte il 22 agosto)", place: "tubificio", employer: "ilva",
    how: "Investito da un tubo spinto dai rulli nella macchina cianfrinatrice.",
    sources: [{ label: "Tribunale di Taranto, sez. 2, 13/08/2012", url: `${OLYMPUS}option=com_content&view=article&id=15428%3Atribunale-di-taranto-sez-2-13-agosto-2012-infortunio-mortale-con-la-macchina-qcianfrinatriceq-e-varie-omissioni-in-materia-di-sicurezza&catid=226&Itemid=138`, publisher: "Tribunale di Taranto", act: true }],
  },
  {
    year: 2006, date: "25 settembre 2006", place: "nastro trasportatore del carbone", employer: "contractor",
    how: "Titolare di una ditta appaltatrice, impigliato e schiacciato in un nastro trasportatore.",
    sources: [{ label: "La Gazzetta del Mezzogiorno, 25/09/2006", url: "https://www.lagazzettadelmezzogiorno.it/news/home/53776/ennesimo-lavoratore-muore-all-ilva.html", publisher: "La Gazzetta del Mezzogiorno" }, FATTO],
  },
  {
    year: 2007, date: "31 luglio 2007", place: "tubificio 2", employer: "ilva",
    how: "Schiacciato tra due tubi d'acciaio durante il turno.",
    sources: [{ label: "Senato, commissione d'inchiesta sugli infortuni, relazione finale 2008", url: `${OLYMPUS}Itemid=142&catid=83&id=4554%3A2008-rel2&option=com_content&view=article`, publisher: "Senato della Repubblica", act: true }, FATTO],
  },
  {
    year: 2008, date: "11 dicembre 2008", place: "altoforno 4, fermo per rifacimento", employer: "contractor",
    how: "Precipitato da circa 14 metri durante i lavori di rifacimento.",
    sources: [{ label: "Conquiste del Lavoro, dicembre 2008 (rassegna ADAPT)", url: "https://www.bollettinoadapt.it/old/site/home/rassegna-stampa/363CONQUISTE_08_12_.pdf", publisher: "Conquiste del Lavoro" }, FATTO],
  },
  {
    year: 2012, date: "30 ottobre 2012", place: "movimento ferroviario", employer: "ilva",
    how: "Schiacciato durante l'aggancio della motrice ai vagoni.",
    sources: [{ label: "Blitz Quotidiano, 30/10/2012", url: "https://archivio.blitzquotidiano.it/cronaca-italia/claudio-marsella-ilva-taranto-morte-lavoro-1381186", publisher: "Blitz Quotidiano" }, FATTO],
  },
  {
    year: 2012, date: "28 novembre 2012", place: "molo dello stabilimento", employer: "ilva",
    how: "Gru abbattuta da una tromba d'aria e caduta in mare con l'operatore a bordo.",
    sources: [{ label: "LaPresse, 29/11/2012", url: "https://www.lapresse.it/cronaca/2012/11/29/maltempo-riprese-a-taranto-ricerche-operaio-ilva-disperso-in-mare/", publisher: "LaPresse" }, { label: "Il Post, 12/01/2013", url: "https://www.ilpost.it/2013/01/12/lorologio-dellilva/", publisher: "Il Post" }],
  },
  {
    year: 2013, date: "28 febbraio 2013", place: "cokeria, batteria 9", employer: "ilva",
    how: "Precipitato per il cedimento di una passerella.",
    sources: [{ label: "Libero, 28/02/2013", url: "https://www.liberoquotidiano.it/news/italia/21011009/crolla-un-ponteggio-all-ilva--muore-un-operaio--un-ferito-grave/", publisher: "Libero" }, { label: "Il Post, 01/03/2013", url: "https://www.ilpost.it/2013/03/01/ilva-taranto-incidenti-sul-lavoro/", publisher: "Il Post" }],
  },
  {
    year: 2014, date: "4 settembre 2014", place: "acciaieria 1", employer: "contractor",
    how: "Travolto sui binari da un mezzo meccanico durante la manutenzione.",
    sources: [{ label: "Fiscal Focus, 04/09/2014", url: "https://www.fiscal-focus.it/news-24/16-10-morto-operaio-all-ilva-di-taranto-i-sindacati-24-ore-di-sciopero,3,63276", publisher: "Fiscal Focus" }, FATTO],
  },
  {
    year: 2015, date: "8 giugno 2015 (morte il 12 giugno)", place: "altoforno 2", employer: "ilva",
    how: "Investito da materiale incandescente; l'altoforno fu sequestrato.",
    sources: [{ label: "Corte costituzionale, sentenza n. 58/2018", url: "https://www.giurcost.org/decisioni/2018/0058s-18.html", publisher: "Corte costituzionale", act: true }, { label: "Camera dei deputati, seduta del 21 luglio 2015", url: "https://documenti.camera.it/leg17/resoconti/assemblea/html/sed0466/stenografico.pdf", publisher: "Camera dei deputati", act: true }, FATTO],
  },
  {
    year: 2015, date: "17 novembre 2015", place: "agglomerato 2, linea D", employer: "contractor",
    how: "Colpito da una condotta metallica durante lo scarico da un semirimorchio.",
    sources: [{ label: "Camera dei deputati, risposta del governo, 10 maggio 2016", url: "https://documenti.camera.it/leg17/resoconti/assemblea/html/sed0621/stenografico.htm", publisher: "Camera dei deputati", act: true }],
  },
  {
    year: 2016, date: "17 settembre 2016", place: "altoforno 4, nastro trasportatore", employer: "contractor",
    how: "Schiacciato durante la manutenzione di un nastro trasportatore.",
    sources: [{ label: "Il Fatto Quotidiano, 17/09/2016", url: "https://www.ilfattoquotidiano.it/2016/09/17/ilva-mattarella-morte-sul-lavoro-ferisce-litalia-inammissibile-che-non-ci-siano-garanzie-emiliano-rabbia-incontenibile/3039701/", publisher: "Il Fatto Quotidiano" }, { label: "L'Espresso, 14/11/2026", url: "https://www.lespresso.it/c/attualita/2026/11/14/giacomo-campo-operaio-ex-ilva-morto-stele-memoria/65844", publisher: "L'Espresso" }],
  },
  {
    year: 2018, date: "17 maggio 2018", place: "porto, macchina scaricatrice", employer: "contractor",
    how: "Travolto da un cavo durante il cambio delle funi.",
    sources: [{ label: "Il Post, 17/05/2018", url: "https://www.ilpost.it/2018/05/17/operaio-ilva-taranto-incidente-sul-lavoro-morto/", publisher: "Il Post" }, { label: "Il Fatto Quotidiano, 17/05/2018", url: "https://www.ilfattoquotidiano.it/2018/05/17/ilva-operaio-28enne-muore-travolto-da-una-fune-taranto-sciopero-immediato-dei-lavoratori-fino-venerdi-mattina/4361814/", publisher: "Il Fatto Quotidiano" }],
  },
  {
    year: 2019, date: "10 luglio 2019", place: "porto", employer: "ilva",
    how: "Gru crollata per il maltempo e caduta in mare con l'operatore nella cabina.",
    sources: [{ label: "Dire, 11/07/2019", url: "https://www.dire.it/11-07-2019/352221-maltempo-fa-cadere-gru-allex-ilva-operaio-disperso-da-ieri-sera-proclamato-sciopero-a-oltranza/", publisher: "Dire" }, { label: "Open, 13/07/2019", url: "https://www.open.online/2019/07/13/recuperato-il-corpo-delloperaio-ex-ilva-di-maio-solidarieta-alla-famiglia/", publisher: "Open" }],
  },
  {
    year: 2026, date: "12 gennaio 2026", place: "acciaieria 2", employer: "ilva",
    how: "Precipitato dal quinto al quarto piano durante un controllo alle valvole.",
    sources: [{ label: "Camera dei deputati, seduta n. 596, gennaio 2026", url: "https://documenti.camera.it/leg19/resoconti/assemblea/html/sed0596/stenografico.pdf", publisher: "Camera dei deputati", act: true }, { label: "Open, 12/01/2026", url: "https://www.open.online/2026/01/12/ex-ilva-precipita-operaio-impianto-taranto-morto/", publisher: "Open" }],
  },
  {
    year: 2026, date: "2 marzo 2026", place: "agglomerato", employer: "contractor",
    how: "Precipitato nel vuoto durante la pulizia di un impianto.",
    sources: [{ label: "LaPresse, 02/03/2026", url: "https://www.lapresse.it/cronaca/2026/03/02/ex-ilva-precipita-da-quasi-20-metri-morto-operaio/", publisher: "LaPresse" }, { label: "ANSA, 02/03/2026", url: "https://www.ansa.it/sito/notizie/economia/2026/03/02/morto-loperaio.-ex-ilva-profondo-cordoglio-verifiche-in-corso_57abb8d6-d5a7-4f08-b2b1-86064d5e9842.html", publisher: "ANSA" }],
  },
];
