import { euro, importo, numero, pct } from "@/components/dossier/formato";
import { readableName } from "@/lib/readable-case";

import { anno, barreConteggio, barreImporto, conta, centesimi, fasce, maggiori, nomeEnte, oggetto, perAnno, perImporto, perRighe, presente, raggruppa, testoPulito, totale, type Celle, type Righe, type Sintesi, type Voce } from "@/lib/temi/base";

const ente = (r: Celle) => nomeEnte(r.ente);
/** One value for each code of the source, in words a reader knows. */
const etichetta = (nomi: Readonly<Record<string, string>>, chiave: string) => (r: Celle) => nomi[r[chiave] ?? ""] ?? testoPulito(r[chiave]).replace(/_/gu, " ").replace(/^\p{L}/u, (c) => c.toLocaleUpperCase("it-IT"));
const tabellaMaggiori = (righe: readonly Celle[], colonna: string, n: number, titolo: string) => ({
  tipo: "tabella" as const, titolo, colonne: [{ nome: "Ente" }, { nome: "Per che cosa" }, { nome: "Data" }, { nome: "Importo", num: true }],
  righe: maggiori(righe, colonna, n).map((r) => [ente(r), oggetto(r.oggetto), anno(r.data) ?? anno(r.anno) ?? "Non indicata", euro(centesimi(r[colonna])!)]),
});
const tabellaEnti = (righe: readonly Celle[], colonna: string, titolo: string) => {
  const gruppi = perRighe(raggruppa(righe, ente, colonna));
  return { tipo: "tabella" as const, titolo, colonne: [{ nome: "Ente" }, { nome: "Righe", num: true }, { nome: "Con importo", num: true }, { nome: "Totale conosciuto", num: true }], righe: gruppi.map((g) => [g.nome, numero(g.righe), numero(g.conImporto), g.conImporto ? euro(g.cents) : "Non pubblicato"]) };
};

export async function affidamentiDiretti(righe: Righe): Promise<Sintesi> {
  const [tutti, ministeri, autorita] = await Promise.all([righe("affidamenti-diretti"), righe("cig-ministeri"), righe("cig-autorita")]);
  const somma = totale(tutti, "importo");
  const enti = raggruppa(tutti, ente, "importo");
  const ultimo = tutti.map((r) => anno(r.data)!).sort().at(-1)!;
  const conNome = tutti.filter((r) => presente(r.contraente)).length;
  const cig = raggruppa([...ministeri, ...autorita], ente);
  // A name that starts in lower case is a sentence cut by the source, not a contractor.
  const nomi = perRighe(raggruppa(tutti.filter((r) => presente(r.contraente) && !/^\p{Ll}{2,3}\s/u.test(r.contraente)), (r) => readableName(testoPulito(r.contraente))));
  return {
    cifre: [
      { nome: "Affidamenti diretti", valore: numero(tutti.length), nota: `di ${numero(enti.length)} enti, dal 2024 al ${ultimo}` },
      { nome: "Con importo", valore: pct(somma.conImporto, tutti.length), nota: `${numero(somma.conImporto)} affidamenti` },
      { nome: "Con il nome di chi riceve", valore: pct(conNome, tutti.length), nota: `${numero(conNome)} affidamenti` },
      { nome: "Valore conosciuto", valore: importo(somma.cents), nota: "solo dove l’importo è pubblicato" },
    ],
    sezioni: [
      {
        id: "enti", breve: "Quanti e di chi", titolo: "Chi ne fa di più",
        blocchi: [barreConteggio(enti, 14), tabellaEnti(tutti, "importo", "Tutti gli enti, con importi")],
        nota: "Il numero dipende anche da quanto un ente pubblica: chi elenca ogni singolo acquisto ne mostra di più.",
      },
      {
        id: "valori", breve: "Importi", titolo: "Quanto vale un affidamento",
        blocchi: [
          { tipo: "colonne", serie: [{ titolo: "Affidamenti per importo, in migliaia di euro", voci: fasce(tutti, "importo") }, { titolo: "Affidamenti per anno", voci: perAnno(tutti, (r) => anno(r.data), ultimo) }] },
        ],
        nota: `* Il ${ultimo} è parziale: gli elenchi sono stati letti ad agosto. Le fasce contano solo gli affidamenti con un importo.`,
      },
      {
        id: "spesa", breve: "Spesa", titolo: "Il valore conosciuto, ente per ente",
        testo: ["Dove pochi affidamenti hanno un importo, la spesa vera è più alta di quella che si vede qui."],
        blocchi: [barreImporto(enti, ["affidamento", "affidamenti"])],
      },
      {
        id: "imprese", breve: "Chi li riceve", titolo: "Chi compare più volte",
        blocchi: [{ tipo: "barre", voci: nomi.slice(0, 12).map((g) => ({ nome: g.nome, valore: g.righe, cifra: numero(g.righe) })) }],
        nota: `Il nome di chi riceve l’affidamento c’è solo in ${numero(conNome)} affidamenti su ${numero(tutti.length)}: non è una classifica dei fornitori dello Stato.`,
      },
      {
        id: "gare", breve: "Tutte le gare", titolo: "Gli altri acquisti che si trovano sui siti",
        testo: [`Ogni acquisto pubblico ha un codice, il CIG. Sui siti di ministeri e autorità ne abbiamo trovati ${numero(ministeri.length + autorita.length)}, tra gare e affidamenti. Una parte coincide con quelli qui sopra.`],
        blocchi: [barreConteggio(cig, 12)],
        vedi: { href: "/appalti", nome: "Tutti gli appalti, dalla banca dati nazionale" },
      },
    ],
  };
}

export async function fornitori(righe: Righe): Promise<Sintesi> {
  const [imprese, ...consip] = await Promise.all(["vincitori", "consip-winners-2024", "consip-winners-2025", "consip-winners-2026"].map(righe));
  const somma = totale(imprese, "importo_totale");
  const pagate = imprese.filter((r) => (centesimi(r.importo_totale) ?? 0) > 0);
  // The yearly files repeat the lots still open: a company counts once for each lot.
  const lotti = new Map<string, { nome: string; lotti: Set<string> }>();
  for (const r of consip.flat()) {
    const impresa = lotti.get(r.Partita_Iva!) ?? { nome: readableName(testoPulito(r.Ragione_Sociale)), lotti: new Set<string>() };
    impresa.lotti.add(r.Identificativo_Lotto!);
    lotti.set(r.Partita_Iva!, impresa);
  }
  const vincitrici = [...lotti.values()].sort((a, b) => b.lotti.size - a.lotti.size || a.nome.localeCompare(b.nome, "it"));
  const tuttiLotti = new Set(consip.flat().map((r) => r.Identificativo_Lotto)).size;
  return {
    cifre: [
      { nome: "Imprese ed enti fornitori", valore: numero(imprese.length), nota: "trovati negli elenchi di ministeri, agenzie e Consip" },
      { nome: "Con un importo", valore: numero(pagate.length), nota: "per gli altri è pubblicata solo l’aggiudicazione" },
      { nome: "Valore conosciuto", valore: importo(somma.cents), nota: "dal 2024 al 2026" },
      { nome: "Lotti Consip assegnati", valore: numero(tuttiLotti), nota: `a ${numero(vincitrici.length)} imprese` },
    ],
    sezioni: [
      {
        id: "importi", breve: "Per importo", titolo: "I fornitori con gli importi più alti",
        blocchi: [
          { tipo: "barre", voci: maggiori(pagate, "importo_totale", 16).map((r) => ({ nome: readableName(testoPulito(r.ragione_sociale)), valore: centesimi(r.importo_totale)!, cifra: importo(centesimi(r.importo_totale)!), nota: nomeEnte(r.enti_committenti!.split(";")[0]) + (r.enti_committenti!.includes(";") ? " e altri" : "") })) },
          { tipo: "tabella", titolo: "I primi 40, anno per anno", colonne: [{ nome: "Fornitore" }, { nome: "2024", num: true }, { nome: "2025", num: true }, { nome: "2026", num: true }, { nome: "Totale", num: true }], righe: maggiori(pagate, "importo_totale", 40).map((r) => [readableName(testoPulito(r.ragione_sociale)), ...["importo_2024", "importo_2025", "importo_2026", "importo_totale"].map((c) => euro(centesimi(r[c]) ?? 0))]) },
        ],
        nota: "Conta solo gli affidamenti che hanno sia il nome sia l’importo. Un fornitore può avere altri contratti che non compaiono.",
      },
      {
        id: "consip", breve: "Consip", titolo: "Chi vince i lotti Consip",
        testo: ["Consip fa le gare per gli acquisti di tutta la pubblica amministrazione: computer, pulizie, autobus, apparecchi medici. Le amministrazioni poi comprano dalle imprese che hanno vinto."],
        blocchi: [
          { tipo: "barre", titolo: "Lotti vinti da ogni impresa", voci: vincitrici.slice(0, 16).map((v) => ({ nome: v.nome, valore: v.lotti.size, cifra: numero(v.lotti.size) })) },
          { tipo: "colonne", serie: [{ titolo: "Lotti con almeno un vincitore negli elenchi di ogni anno", voci: ["2024", "2025", "2026"].map((a, i) => { const n = new Set(consip[i].map((r) => r.Identificativo_Lotto)).size; return { nome: a, valore: n, cifra: numero(n), parziale: a === "2026" }; }) }] },
        ],
        nota: "Un lotto può avere più vincitori e un’impresa può vincere insieme ad altre: qui conta anche in quel caso. Vincere un lotto non dice quanto l’impresa ha poi venduto. * Il 2026 è parziale.",
        vedi: { href: "/appalti/operatori", nome: "Cerca un’impresa negli appalti pubblici" },
      },
    ],
  };
}

export async function rinnovi(righe: Righe): Promise<Sintesi> {
  const tutti = await righe("rinnovi-proroghe");
  const tipi = { multi_incarico: "Più incarichi alla stessa persona", rinnovo: "Rinnovi", proroga: "Proroghe" };
  const atti = tutti.reduce((n, r) => n + Number(r.n_atti), 0);
  const perAtti = (min: number, max: number) => tutti.filter((r) => Number(r.n_atti) >= min && Number(r.n_atti) <= max).length;
  const piu = [...tutti].filter((r) => presente(r.nome)).sort((a, b) => Number(b.n_atti) - Number(a.n_atti) || a.nome!.localeCompare(b.nome!, "it")).slice(0, 25);
  return {
    cifre: [
      { nome: "Incarichi ripetuti", valore: numero(tutti.length), nota: "stessa persona o impresa, stesso ente" },
      { nome: "Atti collegati", valore: numero(atti), nota: "tra primi incarichi, rinnovi e proroghe" },
      { nome: "Enti", valore: numero(raggruppa(tutti, ente).length) },
      { nome: "Con più di due atti", valore: numero(perAtti(3, 99)), nota: "tre o più incarichi di seguito" },
    ],
    sezioni: [
      {
        id: "tipo", breve: "Che cosa sono", titolo: "Rinnovi, proroghe e incarichi multipli",
        blocchi: [
          barreConteggio(raggruppa(tutti, etichetta(tipi, "tipo"))),
          { tipo: "colonne", serie: [{ titolo: "Quanti atti di seguito", voci: ([["2 atti", 2, 2], ["3 atti", 3, 3], ["4 atti", 4, 4], ["5 o più", 5, 99]] as const).map(([nome, da, a]) => ({ nome, valore: perAtti(da, a), cifra: numero(perAtti(da, a)) })) }] },
        ],
      },
      {
        id: "enti", breve: "Dove", titolo: "Gli enti dove succede più spesso",
        blocchi: [barreConteggio(raggruppa(tutti, ente), 12)],
        nota: "Gli enti di ricerca danno molti incarichi a termine e pubblicano elenchi lunghi: per questo sono in cima.",
      },
      {
        id: "casi", breve: "Casi", titolo: "Le sequenze più lunghe",
        blocchi: [{ tipo: "tabella", titolo: "I primi 25 per numero di atti", colonne: [{ nome: "A chi" }, { nome: "Ente" }, { nome: "Atti", num: true }, { nome: "Dal" }], righe: piu.map((r) => [readableName(testoPulito(r.nome)), ente(r), r.n_atti!, anno(r.dal) ?? "Non indicato"]) }],
        nota: "Ripetere un incarico è permesso. Per capire se era necessario bisogna leggere durata, motivi e modo in cui è stato scelto.",
      },
    ],
  };
}

export async function consipDaConfrontare(righe: Righe): Promise<Sintesi> {
  const tutti = await righe("fuori-consip");
  const conImporto = totale(tutti, "importo").conImporto;
  const senza = tutti.filter((r) => r.motivo_non_confrontabile === "atto_senza_modello_sku").length;
  return {
    cifre: [
      { nome: "Acquisti esaminati", valore: numero(tutti.length), nota: "su prodotti che Consip vende già" },
      { nome: "Confrontabili", valore: numero(tutti.filter((r) => r.esito_confronto !== "non_confrontabile").length), nota: "nessuno ha dati a sufficienza" },
      { nome: "Senza il modello", valore: numero(senza), nota: "l’atto non dice che cosa è stato comprato" },
      { nome: "Con importo", valore: numero(conImporto), nota: `su ${numero(tutti.length)}` },
    ],
    sezioni: [
      {
        id: "prodotti", breve: "Che cosa", titolo: "Che cosa è stato comprato fuori da Consip",
        testo: ["Sono acquisti fatti da soli su prodotti per cui esiste una convenzione Consip. Vorremmo dire se il prezzo era migliore o peggiore, ma gli atti pubblicati non lo permettono."],
        blocchi: [barreConteggio(raggruppa(tutti, (r) => testoPulito(r.categoria_consip))), { ...barreConteggio(raggruppa(tutti, (r) => readableName(testoPulito(r.convenzione_consip_candidato)).replace(/^Aq /u, "")), 10), tipo: "barre", titolo: "La convenzione Consip più vicina" }] as Sintesi["sezioni"][number]["blocchi"],
      },
      {
        id: "manca", breve: "Che cosa manca", titolo: "Perché il confronto non si può fare",
        blocchi: [
          barreConteggio(raggruppa(tutti, etichetta({ atto_senza_modello_sku: "Manca il modello del prodotto", modello_senza_sku_cerebro: "Il modello c’è, ma non è nel catalogo Consip" }, "motivo_non_confrontabile"))),
          { ...barreConteggio(raggruppa(tutti, ente), 8), tipo: "barre", titolo: "Chi ha fatto questi acquisti" },
        ] as Sintesi["sezioni"][number]["blocchi"],
        nota: "Per confrontare due prezzi servono lo stesso modello, la stessa quantità, gli stessi servizi inclusi e la stessa regola sull’IVA. Comprare fuori da Consip non è di per sé una spesa sbagliata.",
      },
    ],
  };
}

const TIPI_EVENTO = { evento: "Eventi", fiera: "Fiere", allestimento: "Allestimenti", stand: "Stand", grafica: "Grafica", congresso: "Congressi", audiovisivo_evento: "Video e audio", cda_fuori_sede: "Consigli di amministrazione fuori sede", variazione_sede_legale: "Cambi di sede", trasferta_organi: "Trasferte", pubblicita: "Pubblicità", convegno: "Convegni" };

export async function eventi(righe: Righe): Promise<Sintesi> {
  const tutti = await righe("eventi-convegni");
  const somma = totale(tutti, "importo");
  const enti = raggruppa(tutti, ente, "importo");
  const conAnno = tutti.filter((r) => /^\d{4}$/u.test(r.anno ?? ""));
  return {
    cifre: [
      { nome: "Eventi e convegni", valore: numero(tutti.length), nota: `di ${numero(enti.length)} enti` },
      { nome: "Valore conosciuto", valore: importo(somma.cents), nota: `su ${numero(somma.conImporto)} con importo` },
      { nome: "Media per evento", valore: importo(Math.round(somma.cents / somma.conImporto)), nota: "tra quelli con importo" },
      { nome: "Senza importo", valore: numero(tutti.length - somma.conImporto), nota: "l’ente non dice quanto ha speso" },
    ],
    sezioni: [
      { id: "enti", breve: "Chi", titolo: "Chi spende di più in eventi", blocchi: [barreImporto(enti, ["evento", "eventi"]), tabellaEnti(tutti, "importo", "Tutti gli enti")] },
      { id: "tipi", breve: "Che cosa", titolo: "Che cosa si compra", blocchi: [barreImporto(raggruppa(tutti, etichetta(TIPI_EVENTO, "tipo"), "importo"), ["acquisto", "acquisti"]), { tipo: "colonne", serie: [{ titolo: "Eventi per anno", voci: perAnno(conAnno, (r) => r.anno, "2026") }, { titolo: "Eventi per importo, in migliaia di euro", voci: fasce(tutti, "importo").filter((v) => v.valore > 0) }] }], nota: "* Il 2026 è parziale: gli elenchi sono stati letti ad agosto." },
      { id: "maggiori", breve: "I più costosi", titolo: "Le spese più alte", blocchi: [{ tipo: "barre", voci: maggiori(tutti, "importo", 10).map((r) => ({ nome: oggetto(r.oggetto, 70), valore: centesimi(r.importo)!, cifra: importo(centesimi(r.importo)!), nota: ente(r) })) }, tabellaMaggiori(tutti, "importo", 25, "Le prime 25")], nota: "Tre decisioni dell’ICE del 2025 riportano la stessa cifra, 152.700 €: può essere un valore complessivo ripetuto." },
    ],
  };
}

export async function campagne(righe: Righe): Promise<Sintesi> {
  const tutte = await righe("campagne-pubblicita");
  const somma = totale(tutte, "importo");
  const tipi = { campagna: "Campagne di comunicazione", grafica: "Grafica e stampa", agenzia_comunicazione: "Agenzie di comunicazione", pubblicita: "Spazi pubblicitari", social: "Social", sponsorizzazione: "Sponsorizzazioni" };
  const prima = maggiori(tutte, "importo", 1)[0];
  return {
    cifre: [
      { nome: "Campagne e pubblicità", valore: numero(tutte.length), nota: `di ${numero(raggruppa(tutte, ente).length)} enti` },
      { nome: "Con importo", valore: numero(somma.conImporto), nota: `su ${numero(tutte.length)}` },
      { nome: "Valore conosciuto", valore: importo(somma.cents), nota: "solo dove l’importo è pubblicato" },
      { nome: "La spesa più alta", valore: importo(centesimi(prima.importo)!), nota: ente(prima) },
    ],
    sezioni: [
      {
        id: "manca", breve: "Quanto si sa", titolo: "Quasi sempre manca il prezzo",
        testo: [`Solo ${numero(somma.conImporto)} acquisti su ${numero(tutte.length)} dicono quanto è stato speso. Una sola spesa, di ${ente(prima)}, vale il ${pct(centesimi(prima.importo)!, somma.cents)} del totale conosciuto.`],
        blocchi: [{ tipo: "barre", titolo: "Acquisti per ente", voci: perRighe(raggruppa(tutte, ente, "importo")).map((g) => ({ nome: g.nome, valore: g.righe, cifra: numero(g.righe), nota: `${numero(g.conImporto)} con importo` })) }, { ...barreConteggio(raggruppa(tutte, etichetta(tipi, "tipo"))), tipo: "barre", titolo: "Che cosa è stato comprato" }] as Sintesi["sezioni"][number]["blocchi"],
      },
      { id: "importi", breve: "Importi", titolo: "Le spese di cui si conosce il prezzo", blocchi: [barreImporto(raggruppa(tutte, ente, "importo"), ["acquisto", "acquisti"]), tabellaMaggiori(tutte, "importo", 25, "Tutte le spese con importo")] },
    ],
  };
}

export async function affitti(righe: Righe): Promise<Sintesi> {
  const tutti = await righe("affitti-immobili");
  const bilancio = tutti.filter((r) => r.tipo === "capitolo_openbdap" && r.anno !== "2026");
  const contratti = tutti.filter((r) => r.tipo === "locazione_passiva");
  const spesa = (a: string) => totale(bilancio.filter((r) => r.anno === a), "canone_annuo_eur").cents;
  const ultimo = bilancio.filter((r) => r.anno === "2025");
  const conSuperficie = tutti.filter((r) => Number(r.mq) > 0 && (centesimi(r.canone_annuo_eur) ?? 0) > 0).length;
  const singoli = contratti.filter((r) => r.stato === "pubblicato" && presente(r.indirizzo));
  return {
    cifre: [
      { nome: "Affitti pagati dai ministeri", valore: importo(spesa("2025")), nota: "nel 2025" },
      { nome: "Nel 2024", valore: importo(spesa("2024")), nota: "stesse voci di bilancio" },
      { nome: "Righe raccolte", valore: numero(tutti.length), nota: "tra bilanci, contratti e immobili" },
      { nome: "Con canone e superficie", valore: numero(conSuperficie), nota: "senza i metri quadri il prezzo non si può giudicare" },
    ],
    sezioni: [
      {
        id: "ministeri", breve: "Ministeri", titolo: "Quanto spendono i ministeri in affitti",
        testo: ["Sono i pagamenti dei ministeri per i locali in affitto, compresi quelli per gli immobili dei fondi creati dallo Stato quando ha venduto i propri uffici."],
        blocchi: [
          { tipo: "barre", titolo: "Pagato nel 2025", voci: perImporto(raggruppa(ultimo, ente, "canone_annuo_eur")).filter((g) => g.cents > 0).map((g) => ({ nome: g.nome, valore: g.cents, cifra: importo(g.cents) })) },
          { tipo: "tabella", titolo: "2024 e 2025 a confronto", colonne: [{ nome: "Ministero" }, { nome: "2024", num: true }, { nome: "2025", num: true }], righe: perImporto(raggruppa(bilancio, ente, "canone_annuo_eur")).map((g) => [g.nome, ...["2024", "2025"].map((a) => euro(totale(bilancio.filter((r) => ente(r) === g.nome && r.anno === a), "canone_annuo_eur").cents))]) },
        ],
      },
      {
        id: "contratti", breve: "Contratti", titolo: "I contratti pubblicati, edificio per edificio",
        testo: [`Alcuni enti elencano anche i singoli edifici: ne risultano ${numero(contratti.length)}. Vengono dai siti degli enti e non si sommano ai pagamenti dei ministeri.`],
        blocchi: [
          barreConteggio(raggruppa(contratti, ente), 10),
          { tipo: "tabella", titolo: "I 25 canoni annui più alti con un indirizzo", colonne: [{ nome: "Ente" }, { nome: "Immobile" }, { nome: "Indirizzo" }, { nome: "Canone annuo", num: true }], righe: maggiori(singoli, "canone_annuo_eur", 25).map((r) => [ente(r), oggetto((r.immobile ?? "").replace(/^[\s-]+/u, ""), 90), readableName(testoPulito(r.indirizzo)), euro(centesimi(r.canone_annuo_eur)!)]) },
        ],
        nota: `${numero(tutti.filter((r) => r.tipo === "buco_at").length)} enti non mostrano un elenco dei propri affitti che si possa leggere.`,
      },
    ],
  };
}

export async function missioni(righe: Righe): Promise<Sintesi> {
  const tutte = await righe("missioni");
  const spesa = (a: string, nome?: string) => totale(tutte.filter((r) => r.anno === a && (!nome || ente(r) === nome)), "pagato").cents;
  const ministeri = perImporto(raggruppa(tutte.filter((r) => r.anno === "2025"), ente, "pagato"));
  const variazione = spesa("2025") - spesa("2024");
  return {
    cifre: [
      { nome: "Missioni e trasferte", valore: importo(spesa("2025")), nota: "pagati dai ministeri nel 2025" },
      { nome: "Rispetto al 2024", valore: `${variazione >= 0 ? "+" : "−"}${pct(Math.abs(variazione), spesa("2024"))}`, nota: `erano ${importo(spesa("2024"))}` },
      { nome: "Difesa e Interno", valore: pct(ministeri.filter((g) => /Difesa|Interno/u.test(g.nome)).reduce((n, g) => n + g.cents, 0), spesa("2025")), nota: "della spesa del 2025" },
      { nome: "Voci di bilancio", valore: numero(tutte.length), nota: `di ${numero(ministeri.length)} ministeri, su due anni` },
    ],
    sezioni: [
      {
        id: "ministeri", breve: "Ministeri", titolo: "Quanto spende ogni ministero",
        testo: ["In cima ci sono Difesa e Interno, che spostano militari e forze di polizia."],
        blocchi: [
          { tipo: "barre", voci: ministeri.map((g) => ({ nome: g.nome, valore: g.cents, cifra: importo(g.cents), nota: `${importo(spesa("2024", g.nome))} nel 2024` })) },
          { tipo: "tabella", titolo: "Importi esatti", colonne: [{ nome: "Ministero" }, { nome: "2024", num: true }, { nome: "2025", num: true }, { nome: "Differenza", num: true }], righe: ministeri.map((g) => { const d = g.cents - spesa("2024", g.nome); return [g.nome, euro(spesa("2024", g.nome)), euro(g.cents), `${d >= 0 ? "+" : "−"}${euro(Math.abs(d))}`]; }) },
        ],
        nota: "Il bilancio dice quanto è stato pagato, non chi ha viaggiato, dove e perché.",
      },
      {
        id: "voci", breve: "Voci", titolo: "Le voci più grandi del 2025",
        blocchi: [{ tipo: "tabella", titolo: "Le prime 25 voci", colonne: [{ nome: "Ministero" }, { nome: "Voce" }, { nome: "Capitolo" }, { nome: "Pagato", num: true }], righe: maggiori(tutte.filter((r) => r.anno === "2025"), "pagato", 25).map((r) => [ente(r), oggetto(r.descrizione), r.codice_capitolo!, euro(centesimi(r.pagato)!)]) }],
        nota: "Molti capitoli si chiamano «acquisto di beni e servizi» e contengono una voce dedicata alle missioni: contiamo solo quella.",
      },
    ],
  };
}

export async function autoWelfare(righe: Righe): Promise<Sintesi> {
  const tutte = await righe("auto-welfare");
  const tipi = { welfare_buoni_pasto: "Buoni pasto", consip_aq_massimale: "Convenzioni Consip", carburante: "Carburante", noleggio_auto: "Noleggio auto", welfare_altro: "Altri servizi ai dipendenti", acquisto_auto: "Acquisto auto" };
  // A Consip ceiling is what all administrations could buy, not what somebody spent.
  const acquisti = tutte.filter((r) => r.tipo !== "consip_aq_massimale");
  const somma = totale(acquisti, "importo");
  return {
    cifre: [
      { nome: "Acquisti trovati", valore: numero(acquisti.length), nota: `di ${numero(raggruppa(acquisti, ente).length)} enti` },
      { nome: "Con importo", valore: numero(somma.conImporto), nota: `su ${numero(acquisti.length)}` },
      { nome: "Valore conosciuto", valore: importo(somma.cents), nota: "quasi tutto buoni pasto" },
      { nome: "Convenzioni Consip", valore: numero(tutte.length - acquisti.length), nota: "tetti di spesa, tenuti a parte" },
    ],
    sezioni: [
      {
        id: "tipi", breve: "Che cosa", titolo: "Che cosa comprano gli enti",
        blocchi: [barreConteggio(raggruppa(acquisti, etichetta(tipi, "tipo"))), { ...barreImporto(raggruppa(acquisti, ente, "importo"), ["acquisto", "acquisti"], 12), tipo: "barre", titolo: "Valore conosciuto per ente" }, tabellaMaggiori(acquisti, "importo", 25, "Tutti gli acquisti con importo")] as Sintesi["sezioni"][number]["blocchi"],
        nota: `Per ${numero(acquisti.length - somma.conImporto)} acquisti su ${numero(acquisti.length)} l’importo non è pubblicato: il valore vero è più alto.`,
      },
      {
        id: "consip", breve: "Consip", titolo: "I tetti di spesa delle convenzioni",
        testo: [`Le convenzioni Consip per veicoli e buoni pasto fissano quanto possono comprare al massimo tutte le amministrazioni insieme. Sono ${numero(tutte.length - acquisti.length)} e non sono soldi spesi.`],
        blocchi: [tabellaMaggiori(tutte.filter((r) => r.tipo === "consip_aq_massimale"), "importo", 15, "Le 15 convenzioni con il tetto più alto")],
      },
    ],
  };
}

export async function rimborsi(righe: Righe): Promise<Sintesi> {
  const [voci, mancanti] = await Promise.all([righe("rimborsi-spese"), righe("rimborsi-spese-buchi")]);
  const spesa = (a: string) => totale(voci.filter((r) => r.anno === a), "pagato").cents;
  return {
    cifre: [
      { nome: "Rimborsi pagati nel 2025", valore: importo(spesa("2025")), nota: `da ${numero(raggruppa(voci.filter((r) => r.anno === "2025" && (centesimi(r.pagato) ?? 0) > 0), ente).length)} ministeri` },
      { nome: "Nel 2024", valore: importo(spesa("2024")) },
      { nome: "Voci di bilancio", valore: numero(voci.length), nota: "intitolate ai rimborsi spese" },
      { nome: "Casi senza importo", valore: numero(mancanti.length), nota: "rimborsi che esistono ma non si possono contare" },
    ],
    sezioni: [
      {
        id: "ministeri", breve: "Ministeri", titolo: "Chi rimborsa le spese ai dipendenti",
        blocchi: [
          { tipo: "barre", titolo: "Somma di 2024 e 2025", voci: perImporto(raggruppa(voci.filter((r) => r.anno !== "2026"), ente, "pagato")).map((g) => ({ nome: g.nome, valore: g.cents, cifra: importo(g.cents) })) },
          { tipo: "tabella", titolo: "Voce per voce", colonne: [{ nome: "Ministero" }, { nome: "Voce" }, { nome: "Anno" }, { nome: "Pagato", num: true }], righe: [...voci].sort((a, b) => (centesimi(b.pagato) ?? -1) - (centesimi(a.pagato) ?? -1)).map((r) => [ente(r), oggetto(r.descrizione), r.anno!, centesimi(r.pagato) === null ? "Solo previsione" : euro(centesimi(r.pagato)!)]) },
        ],
        nota: "Sono solo le voci che si chiamano rimborsi. Altri rimborsi stanno dentro capitoli più grandi e non si vedono da soli.",
        vedi: { href: "/spese/missioni", nome: "Missioni e trasferte dei ministeri" },
      },
      {
        id: "mancanti", breve: "Che cosa manca", titolo: "Rimborsi che non si riescono a contare",
        blocchi: [barreConteggio(raggruppa(mancanti, etichetta({ capitolo_misto_senza_pg: "Dentro una voce che contiene anche altro", organi_rimborsi_misti_in_capitolo: "Dentro una voce che contiene anche altro", incarico_rimborsi_senza_importo_separato: "Previsti da un incarico, senza importo a parte", at_note_spese_assente_su_disco: "Note spese non pubblicate", zero_url_note_spese: "Note spese non pubblicate", no_colonna_rimborsi: "Elenco senza la colonna dei rimborsi", organi_rimborsi_pdf_waf: "Documento che non si riesce ad aprire", organi_rimborsi_tariffe_non_totale: "Ci sono le tariffe, manca il totale" }, "buco")))],
      },
    ],
  };
}

export async function capitoli(righe: Righe): Promise<Sintesi> {
  const [tutti, consulenze] = await Promise.all([righe("openbdap-capitoli-2024-2026"), righe("openbdap-consulenze-ce")]);
  const nel = (a: string) => tutti.filter((r) => r.esercizio === a);
  const pagato = (a: string) => totale(nel(a), "pagato").cents;
  const previsto = (a: string) => totale(nel(a), "previsioni_definitive_cp").cents;
  const esperti = (a: string) => totale(consulenze.filter((r) => r.esercizio === a), "pagato_cp").cents;
  const voce = (nome: string, cents: number): Voce => ({ nome, valore: cents, cifra: importo(cents) });
  return {
    cifre: [
      { nome: "Capitoli di spesa", valore: numero(tutti.length), nota: "del bilancio dello Stato, dal 2024 al 2026" },
      { nome: "Pagati nel 2025", valore: importo(pagato("2025")), nota: "compresi interessi e rimborsi del debito" },
      { nome: "Pagati nel 2024", valore: importo(pagato("2024")) },
      { nome: "Previsti nel 2026", valore: importo(previsto("2026")), nota: "dalla legge di bilancio" },
    ],
    sezioni: [
      {
        id: "missioni", breve: "Per che cosa", titolo: "Per che cosa spende lo Stato, 2025",
        blocchi: [
          { tipo: "barre", voci: perImporto(raggruppa(nel("2025"), (r) => testoPulito(r.missione).replace(/a' /gu, "à ").replace(/'(?=\p{L})/gu, "’"), "pagato")).slice(0, 14).map((g) => ({ nome: g.nome, valore: g.cents, cifra: importo(g.cents) })) },
          { tipo: "tabella", titolo: "Tutte le missioni, 2024 e 2025", colonne: [{ nome: "Missione" }, { nome: "Pagato 2024", num: true }, { nome: "Pagato 2025", num: true }], righe: perImporto(raggruppa(nel("2025"), (r) => r.missione, "pagato")).map((g) => [g.nome, euro(totale(nel("2024").filter((r) => r.missione === g.nome), "pagato").cents), euro(g.cents)]) },
        ],
        vedi: { href: "/stato", nome: "Il bilancio dello Stato, anno per anno" },
      },
      { id: "ministeri", breve: "Ministeri", titolo: "Quale ministero paga, 2025", blocchi: [barreImporto(raggruppa(nel("2025"), (r) => nomeEnte(r.amministrazione), "pagato"), ["capitolo", "capitoli"], 16)], nota: "Il Ministero dell’Economia è in testa perché paga il debito pubblico e trasferisce i soldi a Regioni, Comuni e altri enti." },
      {
        id: "previsioni", breve: "Previsto e pagato", titolo: "Previsto e pagato",
        blocchi: [{ tipo: "barre", voci: [voce("Previsto nel 2024", previsto("2024")), voce("Pagato nel 2024", pagato("2024")), voce("Previsto nel 2025", previsto("2025")), voce("Pagato nel 2025", pagato("2025")), voce("Previsto nel 2026", previsto("2026"))] }],
        nota: "Il pagato del 2026 non esiste ancora: non è zero.",
      },
      {
        id: "consulenze", breve: "Consulenze", titolo: "Le consulenze nel bilancio",
        testo: [`Le voci per consulenze e prestazioni professionali valgono ${importo(esperti("2024"))} nel 2024 e ${importo(esperti("2025"))} nel 2025.`],
        blocchi: [barreImporto(raggruppa(consulenze.filter((r) => r.esercizio === "2025"), (r) => nomeEnte(r.amministrazione), "pagato_cp"), ["voce", "voci"], 12)],
        nota: "Il bilancio dice quanto paga il ministero, non chi riceve i soldi.",
        vedi: { href: "/spese/consulenze", nome: "Le consulenze dei ministeri, voce per voce" },
      },
    ],
  };
}

const PROBLEMI = { "FTE assente": "Manca il personale in anni di lavoro", "organico 2025 assente": "Manca il personale del 2025", "auto/noleggio assente": "Mancano auto e noleggi", "vertice nome n.d.": "Manca il nome di chi guida l’ente", "importo n.d.": "Manca l’importo", "capi dipartimento senza nome": "Capi dipartimento senza nome", "albero AT irraggiungibile": "Sezione trasparenza irraggiungibile", "sezione 404": "Pagina non trovata", "elenco fermo": "Elenco non più aggiornato", "CSV fermo": "File non più aggiornato", "sezione N/A": "Sezione segnata come non dovuta", "dichiarazione inapplicabilità": "L’ente dice che non è dovuta", "404": "Pagina non trovata", rinvio: "Rimanda a un altro sito", "AD senza CIG": "Affidamenti senza codice", "WAF 403": "Il sito blocca la lettura automatica", "SSL EOF": "Collegamento sicuro non riuscito", "SSL cert": "Certificato di sicurezza non valido", "DNS NXDOMAIN": "L’indirizzo non esiste più", "HTTP 404": "Pagina non trovata", timeout: "Il sito non risponde", "WAF 200": "Il sito blocca la lettura automatica", "HTTP 202 WAF": "Il sito blocca la lettura automatica", "HTTP 500": "Errore del sito", "HTTP 503": "Errore del sito", "HTTP 200 stub": "Pagina vuota" };
const SEZIONI = { "Sovvenzioni art.26": "Sovvenzioni e contributi", "Consulenti e collaboratori": "Consulenti", Bandi: "Bandi e contratti", "Indicatore tempestività": "Tempi di pagamento", "Attestazione ANAC": "Controllo annuale per l’ANAC", "Indice AT": "Indice della sezione", "Indice AT/hub": "Indice della sezione", Sovvenzioni: "Sovvenzioni e contributi", "Pagamenti / dati": "Pagamenti" };

export async function documentiMancanti(righe: Righe): Promise<Sintesi> {
  const [problemi, buchi, morti] = await Promise.all([righe("problemi-trasparenza"), righe("buchi-trasparenza"), righe("url-morti")]);
  return {
    cifre: [
      { nome: "Documenti o sezioni che mancano", valore: numero(buchi.length), nota: `in ${numero(raggruppa(buchi, ente).length)} enti` },
      { nome: "Indirizzi che non funzionano", valore: numero(morti.length), nota: `di ${numero(raggruppa(morti, ente).length)} enti` },
      { nome: "Dati incompleti", valore: numero(problemi.length), nota: "soprattutto su personale e vertici" },
      { nome: "Controllo fatto il", valore: "20 agosto 2026", nota: "da allora qualcosa può essere cambiato" },
    ],
    sezioni: [
      {
        id: "sezioni", breve: "Che cosa manca", titolo: "Che cosa non si trova sui siti",
        testo: ["La legge chiede a ogni amministrazione di pubblicare bilanci, contratti, consulenti e sovvenzioni in una sezione del sito, «Amministrazione trasparente». Abbiamo controllato quelle degli enti nazionali."],
        blocchi: [{ ...barreConteggio(raggruppa(buchi, etichetta(SEZIONI, "sezione")), 12), tipo: "barre", titolo: "Le sezioni con più mancanze" }, { ...barreConteggio(raggruppa(buchi, etichetta(PROBLEMI, "buco")), 12), tipo: "barre", titolo: "Che cosa succede quando si aprono" }] as Sintesi["sezioni"][number]["blocchi"],
      },
      {
        id: "enti", breve: "Enti", titolo: "Gli enti con più mancanze",
        blocchi: [barreConteggio(raggruppa(buchi, ente), 14), { tipo: "tabella", titolo: "Tutti gli enti", colonne: [{ nome: "Ente" }, { nome: "Mancanze", num: true }], righe: perRighe(raggruppa(buchi, ente)).map((g) => [g.nome, numero(g.righe)]) }],
        nota: "Non averlo trovato non prova che l’ente abbia violato la legge: il documento può stare in un’altra pagina o non essere dovuto.",
      },
      { id: "indirizzi", breve: "Indirizzi", titolo: "Perché un indirizzo non funziona", blocchi: [barreConteggio(raggruppa(morti, etichetta(PROBLEMI, "errore")))], nota: "Alcuni siti si aprono da un computer normale ma bloccano i programmi che leggono le pagine." },
      { id: "incompleti", breve: "Dati incompleti", titolo: "I dati incompleti", blocchi: [barreConteggio(raggruppa(problemi, etichetta(PROBLEMI, "buco")), 10)], nota: "Chi vuole un documento può chiederlo gratis all’ente con l’accesso civico. In ogni riga dei dati c’è il collegamento alla pagina dove farlo, quando esiste.", vedi: { href: "/dati/problemi-trasparenza", nome: "Tutte le righe, con il collegamento per chiedere il documento" } },
    ],
  };
}

const GRUPPI = { altri: "Altri enti nazionali", agenzie: "Agenzie", autorita: "Autorità", ministeri: "Ministeri", pcm: "Presidenza del Consiglio" };
export async function perimetroEnti(righe: Righe): Promise<Sintesi> {
  const [enti, pagine] = await Promise.all([righe("indice-enti"), righe("catalogo-url-trasparenza")]);
  const sezioni = raggruppa(pagine, etichetta(SEZIONI, "sezione"));
  return {
    cifre: [
      { nome: "Enti nazionali", valore: numero(enti.length), nota: "ministeri, agenzie, autorità e altri" },
      { nome: "Pagine controllate", valore: numero(pagine.length), nota: "delle sezioni trasparenza" },
      { nome: "Ministeri", valore: numero(enti.filter((r) => r.gruppo === "ministeri").length) },
      { nome: "Autorità", valore: numero(enti.filter((r) => r.gruppo === "autorita").length) },
    ],
    sezioni: [
      { id: "tipi", breve: "Quali sono", titolo: "Di quali enti parlano i dati", blocchi: [barreConteggio(raggruppa(enti, etichetta(GRUPPI, "gruppo"))), { ...barreConteggio(raggruppa(enti, (r) => testoPulito(r.categoria_nome).replace(/a'(?=\s|$)/gu, "à").replace(/'/gu, "’"))), tipo: "barre", titolo: "Secondo l’indice nazionale delle amministrazioni" }] as Sintesi["sezioni"][number]["blocchi"], nota: "Comuni, Regioni, scuole e ASL non sono in questo elenco: hanno pagine proprie sul sito." },
      { id: "elenco", breve: "Elenco", titolo: "L’elenco completo", blocchi: [{ tipo: "tabella", titolo: `Tutti i ${numero(enti.length)} enti`, colonne: [{ nome: "Ente" }, { nome: "Tipo" }], righe: enti.map((r) => [readableName(testoPulito(r.denominazione)), etichetta(GRUPPI, "gruppo")(r)]).sort((a, b) => a[0].localeCompare(b[0], "it")) }] },
      { id: "pagine", breve: "Pagine", titolo: "Le pagine controllate sui loro siti", blocchi: [barreConteggio(sezioni, 12)], vedi: { href: "/trasparenza/documenti-mancanti", nome: "Che cosa manca su questi siti" } },
    ],
  };
}

const SEGNALAZIONI = { incarico_nominativo: "Incarichi a una persona", elenco_fermo: "Elenchi non più aggiornati", consulenze_aggregato: "Consulenze senza nomi", affidamento_diretto: "Affidamenti diretti", inapplicabilita_33: "Enti che si dicono esclusi dalla legge sulla trasparenza", rendiconto_mancante: "Bilanci che mancano", altro: "Altro", incarichi_aggregato: "Incarichi senza nomi", sezione_assente: "Sezioni che mancano", gara_aperta: "Gare aperte", contributi_gruppi: "Contributi ai gruppi parlamentari", bando_senza_cig: "Bandi senza codice" };
export async function segnalazioni(righe: Righe): Promise<Sintesi> {
  const tutte = await righe("segnalazioni");
  const alte = tutte.filter((r) => r.priorita === "alta");
  return {
    cifre: [
      { nome: "Domande aperte", valore: numero(tutte.length), nota: `su ${numero(raggruppa(tutte, ente).length)} enti` },
      { nome: "Da controllare prima", valore: numero(alte.length), nota: "priorità alta" },
      { nome: "Su incarichi a persone", valore: numero(tutte.filter((r) => r.tipo === "incarico_nominativo").length) },
      { nome: "Con un importo", valore: numero(tutte.filter((r) => presente(r.importo)).length), nota: "importi di anni e tipi diversi: non si sommano" },
    ],
    sezioni: [
      { id: "tipi", breve: "Di che cosa", titolo: "Di che cosa si tratta", testo: ["Sono casi in cui un documento pubblico fa nascere una domanda: un elenco fermo da anni, una spesa senza nomi, un incarico da capire meglio. Una domanda non è un’accusa."], blocchi: [barreConteggio(raggruppa(tutte, etichetta(SEGNALAZIONI, "tipo")))] },
      { id: "enti", breve: "Enti", titolo: "Su quali enti", blocchi: [barreConteggio(raggruppa(tutte, ente), 14)], nota: "Chi pubblica di più offre anche più cose da controllare: stare in cima non vuol dire comportarsi peggio." },
      { id: "prima", breve: "Da controllare", titolo: "Le domande da controllare prima", blocchi: [{ tipo: "tabella", titolo: `Le ${numero(alte.filter((r) => r.tipo !== "incarico_nominativo").length)} che non riguardano singole persone`, colonne: [{ nome: "Ente" }, { nome: "Tipo" }, { nome: "Che cosa risulta" }], righe: alte.filter((r) => r.tipo !== "incarico_nominativo").map((r) => [ente(r), etichetta(SEGNALAZIONI, "tipo")(r), oggetto(r.perche, 260)]) }] },
    ],
  };
}

export async function corteDeiConti(righe: Righe): Promise<Sintesi> {
  const atti = await righe("corte-conti");
  const annoAtto = (r: Celle) => /\/(20\d{2})/u.exec(r.atto ?? "")?.[1] ?? null;
  const citati = atti.filter((r) => (centesimi(r.importo) ?? 0) > 0);
  const titolo = (r: Celle) => testoPulito(r.atto).replace(/^Deliber\w*\s+/iu, "Delibera ");
  return {
    cifre: [
      { nome: "Atti raccolti", valore: numero(atti.length), nota: "controlli sulla gestione degli enti nazionali" },
      { nome: "Enti coinvolti", valore: numero(raggruppa(atti, ente).length) },
      { nome: "Con un importo", valore: numero(citati.length), nota: "soldi citati nell’atto, non danni accertati" },
      { nome: "Anni", valore: "2022-2026" },
    ],
    sezioni: [
      { id: "enti", breve: "Enti", titolo: "Su chi ha controllato la Corte", blocchi: [barreConteggio(raggruppa(atti, ente), 12), { tipo: "colonne", serie: [{ titolo: "Atti per anno", voci: perAnno(atti, annoAtto, "2026") }] }], nota: `* Il 2026 è parziale. ${numero(atti.filter((r) => annoAtto(r) === null).length)} atti non riportano l’anno nel titolo.` },
      { id: "importi", breve: "Importi", titolo: "I programmi di cui parlano gli atti", testo: ["È il valore del programma o del fondo esaminato dalla Corte. Non è una somma sprecata né un danno da restituire."], blocchi: [{ tipo: "barre", voci: maggiori(citati, "importo", 10).map((r) => ({ nome: titolo(r).replace(/^Delibera n\.\s*\S+\s*(?:-\s*)?/u, "").replace(/^Deliberazione n\.\s*\S+\s*(?:-\s*)?/u, ""), valore: centesimi(r.importo)!, cifra: importo(centesimi(r.importo)!), nota: ente(r) })) }] },
      { id: "elenco", breve: "Elenco", titolo: "Tutti gli atti", blocchi: [{ tipo: "tabella", titolo: `Tutti i ${numero(atti.length)} atti`, colonne: [{ nome: "Atto" }, { nome: "Ente" }], righe: [...atti].sort((a, b) => (annoAtto(b) ?? "").localeCompare(annoAtto(a) ?? "")).map((r) => [titolo(r), ente(r)]) }], vedi: { href: "/corte-dei-conti", nome: "L’archivio completo delle delibere dal 2020" } },
    ],
  };
}

const SISMA_2016_DATASETS = [
  "sisma-2016-quadro-fondi",
  "sisma-2016-privata-regione",
  "sisma-2016-privata-comune",
  "sisma-2016-pubblica-regione",
  "sisma-2016-pubblica-fase",
  "sisma-2016-pubblica-comune",
  "sisma-2016-pubblica-opere",
  "sisma-2016-avanzamento-opere",
  "sisma-2016-contratti",
  "sisma-2016-gare",
  "sisma-2016-varianti",
  "sisma-2016-sospensioni",
  "sisma-2016-stati-avanzamento",
  "sisma-2016-subappalti",
  "sisma-2016-fonti-contratti",
  "sisma-2016-pagamenti-cup",
  "sisma-2016-opencup",
  "sisma-2016-enti-attuatori",
  "sisma-2016-cup-cig",
  "sisma-2016-ordinanze",
  "sisma-2016-riscontro-actionaid",
  "sisma-2016-pnrr-cratere",
  "sisma-2016-opencoesione",
  "sisma-2016-nextappennino",
  "sisma-2016-aiuti-imprese",
  "sisma-2016-protezione-civile",
  "sisma-2016-emergenza-lazio",
] as const;

type Quante = (datasetId: string) => Promise<number>;

const fasePubblicaSisma = (r: Celle) => testoPulito(r["Fase al 30/04/2026"] ?? "").replace(/^FA_\d+\s*-\s*/u, "").replace(/Lavori$/u, "lavori").replace(/^Rup /u, "Responsabile ");
const frase = (v: string) => v.charAt(0) + v.slice(1).toLowerCase().replace("piu'", "più");
const accordoQuadro = (r: Celle) => /accordi quadro con pi/iu.test(r["Oggetto gara"] ?? "");

export async function sisma2016Cratere(righe: Righe, quante: Quante): Promise<Sintesi> {
  const [privataRegione, quadro, pubblicaFase, gare] = await Promise.all(["privata-regione", "quadro-fondi", "pubblica-fase", "gare"].map((id) => righe(`sisma-2016-${id}`)));
  const righePubblicate = (await Promise.all(SISMA_2016_DATASETS.map((id) => quante(id)))).reduce((a, n) => a + n, 0);
  // Il file ripete la gara per ogni progetto collegato: un CIG vale una sola volta.
  const perCig = [...new Map(gare.filter((r) => presente(r.CIG)).map((r) => [r.CIG, r])).values()];
  const aggiudicate = perCig.filter((r) => (centesimi(r["Importo aggiudicazione (euro)"]) ?? 0) > 0);
  const contratti = aggiudicate.filter((r) => !accordoQuadro(r)), tetti = aggiudicate.filter(accordoQuadro);
  const interventi = pubblicaFase.reduce((n, r) => n + Number(r.Interventi ?? 0), 0);
  const vedi = { href: "/studi/sisma-2016-centro-italia", nome: "Studio Sisma 2016 Centro Italia" };

  return {
    cifre: [
      { nome: "Righe sul sisma 2016", valore: numero(righePubblicate), nota: "in ventisette elenchi" },
      { nome: "Gare tracciate", valore: numero(perCig.length), nota: "ogni codice CIG conta una volta" },
      { nome: "Concesso per case e imprese", valore: importo(totale(privataRegione, "Importo concesso (euro)").cents), nota: "quattro regioni, al 31 maggio 2026" },
      { nome: "Opere pubbliche", valore: numero(interventi), nota: "al 30 aprile 2026" },
    ],
    sezioni: [
      {
        id: "privata",
        breve: "Case e imprese",
        titolo: "Contributi concessi per regione",
        blocchi: [barreImporto(raggruppa(privataRegione, (r) => testoPulito(r.Regione ?? "").replace(/^(.)(.*)$/u, (_, a: string, b: string) => a + b.toLowerCase()), "Importo concesso (euro)"), ["regione", "regioni"])].map((b) => (b.tipo === "barre" ? { ...b, voci: b.voci.map(({ nome, valore, cifra }) => ({ nome, valore, cifra })) } : b)),
      },
      {
        id: "canali",
        breve: "Canali",
        titolo: "Fondi per canale e fase contabile",
        blocchi: [{
          tipo: "tabella",
          titolo: "Fondi per canale e fase contabile",
          colonne: [{ nome: "Canale" }, { nome: "Fase" }, { nome: "Importo", num: true }],
          righe: quadro.map((r) => [testoPulito(r.Canale), testoPulito(r["Stato del dato"]), importo(centesimi(r["Importo (euro)"]) ?? 0)]),
        }],
        nota: "Ogni riga misura un momento diverso della spesa. Le righe non si sommano.",
      },
      {
        id: "pubblica",
        breve: "Opere pubbliche",
        titolo: "Opere pubbliche per fase",
        blocchi: [barreImporto(raggruppa(pubblicaFase, fasePubblicaSisma, "Importo programmato (euro)").map((g) => {
          const opere = pubblicaFase.filter((r) => fasePubblicaSisma(r) === g.nome).reduce((n, r) => n + Number(r.Interventi ?? 0), 0);
          return { ...g, righe: opere, conImporto: opere };
        }), ["opera", "opere"])],
        nota: "L’importo è il costo programmato delle opere.",
      },
      {
        id: "gare",
        breve: "Gare",
        titolo: "Importi aggiudicati per tipo di procedura",
        blocchi: [barreImporto(raggruppa(contratti, (r) => presente(r["Tipo scelta contraente"]) ? frase(testoPulito(r["Tipo scelta contraente"])) : "Tipo non indicato", "Importo aggiudicazione (euro)"), ["gara", "gare"], 40)],
        nota: `Fuori dal grafico ${conta(tetti.length, "lotto", "lotti")} di accordo quadro, con un valore massimo di ${importo(totale(tetti, "Importo aggiudicazione (euro)").cents)}.`,
        vedi,
      },
    ],
  };
}

const lotti = async (quante: Quante, voci: readonly (readonly [string, string])[]) => Promise.all(voci.map(async ([id, nome]) => { const n = await quante(id); return { nome, valore: n, cifra: numero(n) }; }));

export async function casiDaVerificare(righe: Righe, quante: Quante): Promise<Sintesi> {
  const [casi, pubblicate] = await Promise.all([lotti(quante, [["c8-a", "Primo gruppo"], ["c8-b", "Secondo gruppo"], ["c8-c", "Terzo gruppo"], ["c8-d", "Quarto gruppo"]]), quante("segnalazioni")]);
  return {
    cifre: [
      { nome: "Casi da controllare", valore: numero(casi.reduce((n, c) => n + c.valore, 0)), nota: "raccolti in quattro gruppi" },
      { nome: "Domande già pubblicate", valore: numero(pubblicate), nota: "con motivo e fonte" },
    ],
    sezioni: [{ id: "gruppi", breve: "Quanti sono", titolo: "Quanti casi aspettano un controllo", blocchi: [{ tipo: "barre", voci: casi }], nota: "Sono spunti da esaminare uno per uno. Molti possono risolversi con una spiegazione semplice.", vedi: { href: "/controlli/segnalazioni", nome: "Le domande già pubblicate" } }],
  };
}

export async function confrontiFraEnti(righe: Righe, quante: Quante): Promise<Sintesi> {
  const voci = await lotti(quante, [["benchmark-consulenze", "Consulenze"], ["benchmark-istituzioni", "Istituzioni italiane ed europee"], ["benchmark-contratti", "Contratti"]]);
  return {
    cifre: [{ nome: "Confronti preparati", valore: numero(voci.reduce((n, v) => n + v.valore, 0)) }, ...voci.map((v) => ({ nome: v.nome, valore: v.cifra }))],
    sezioni: [{ id: "confronti", breve: "Quali sono", titolo: "Che cosa si vuole confrontare", blocchi: [{ tipo: "barre", voci }], nota: "Per ognuno mancano ancora dati uguali da mettere fianco a fianco: durata, quantità, anno o tipo di spesa.", vedi: { href: "/confronti", nome: "I confronti già pubblicati" } }],
  };
}
