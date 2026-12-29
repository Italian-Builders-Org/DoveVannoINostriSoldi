import { euro, importo, numero, pct } from "@/components/dossier/formato";

import { readableName } from "@/lib/readable-case";

import { anno, barreConteggio, barreImporto, centesimi, conta, fasce, maggiori, nomeEnte, oggetto, perAnno, perImporto, perRighe, presente, raggruppa, testoPulito, totale, type Celle, type Righe, type Sintesi } from "@/lib/temi/base";

const INCARICHI = ["incarico", "incarichi"] as const;
const maiuscole = (parola: string) => /^[\p{Lu}'’-]{2,}$/u.test(parola);
/** "MANGIA Gianluigi" and "MANGIA GIANLUIGI" read as "Mangia Gianluigi"; company acronyms in mixed text stay as they are. */
function persona(value: string | null | undefined): string {
  if (!presente(value)) return "Non indicato";
  const testo = readableName(testoPulito(value));
  return testo.split(" ").map((parola, i, tutte) => (maiuscole(parola) && (parola.length > 3 || (i === 0 && tutte.length < 4)) ? parola.toLocaleLowerCase("it-IT").replace(/(^|['’-])(\p{L})/gu, (_, prima: string, lettera: string) => prima + lettera.toLocaleUpperCase("it-IT")) : parola)).join(" ");
}

export async function consulenzeLegali(righe: Righe): Promise<Sintesi> {
  const tutte = await righe("consulenze-legali");
  // Rows without a year are bodies whose page lists nothing: they are not assignments.
  const incarichi = tutte.filter((r) => anno(r.anno));
  const senzaElenco = tutte.filter((r) => !anno(r.anno));
  const enti = raggruppa(incarichi, (r) => nomeEnte(r.ente), "importo");
  const somma = totale(incarichi, "importo");
  const ultimo = incarichi.map((r) => anno(r.anno)!).sort().at(-1)!;
  const primo = perImporto(enti)[0];
  return {
    cifre: [
      { nome: "Incarichi legali", valore: numero(incarichi.length), nota: `dal 2024 al ${ultimo}` },
      { nome: "Valore", valore: importo(somma.cents), nota: `${numero(somma.conImporto)} incarichi con importo` },
      { nome: "Enti che li pubblicano", valore: numero(enti.length), nota: `altri ${numero(senzaElenco.length)} non hanno un elenco` },
      { nome: "Incarico più alto", valore: importo(centesimi(maggiori(incarichi, "importo", 1)[0].importo)!), nota: nomeEnte(maggiori(incarichi, "importo", 1)[0].ente) },
    ],
    sezioni: [
      {
        id: "enti", breve: "Chi li affida", titolo: "Chi spende di più in avvocati esterni",
        testo: [`${primo.nome} da sola ha affidato ${numero(primo.righe)} incarichi per ${importo(primo.cents)}, il ${pct(primo.cents, somma.cents)} del valore conosciuto.`],
        blocchi: [
          barreImporto(enti, INCARICHI, 20),
          { tipo: "tabella", titolo: "Tutti gli enti, con gli importi esatti", colonne: [{ nome: "Ente" }, { nome: "Incarichi", num: true }, { nome: "Con importo", num: true }, { nome: "Totale", num: true }], righe: perRighe(enti).map((g) => [g.nome, numero(g.righe), numero(g.conImporto), g.conImporto ? euro(g.cents) : "Non pubblicato"]) },
        ],
        nota: "Dove manca l’importo l’ente ha pubblicato l’incarico senza dire quanto vale. Quegli incarichi restano fuori dalle somme.",
      },
      {
        id: "anni", breve: "Anni e importi", titolo: "Molti incarichi piccoli, pochi molto grandi",
        blocchi: [{ tipo: "colonne", serie: [{ titolo: "Incarichi per anno", voci: perAnno(incarichi, (r) => anno(r.anno), ultimo) }, { titolo: "Incarichi per valore, in migliaia di euro", voci: fasce(incarichi, "importo") }] }],
        nota: `* Il ${ultimo} è parziale: gli elenchi sono stati letti ad agosto.`,
      },
      {
        id: "maggiori", breve: "I più costosi", titolo: "Gli incarichi più costosi",
        blocchi: [
          { tipo: "barre", voci: maggiori(incarichi, "importo", 10).map((r) => ({ nome: persona(r.nome_studio), valore: centesimi(r.importo)!, cifra: importo(centesimi(r.importo)!), nota: `${nomeEnte(r.ente)}, ${r.anno}` })) },
          { tipo: "tabella", titolo: "Per che cosa: i primi 25", colonne: [{ nome: "Studio o avvocato" }, { nome: "Ente" }, { nome: "Oggetto" }, { nome: "Importo", num: true }], righe: maggiori(incarichi, "importo", 25).map((r) => [persona(r.nome_studio), nomeEnte(r.ente), oggetto(r.oggetto), euro(centesimi(r.importo)!)]) },
        ],
      },
      {
        id: "avvocatura", breve: "Avvocatura", titolo: "Enti che possono farsi difendere dall’Avvocatura",
        testo: [`Lo Stato ha già i suoi avvocati, quelli dell’Avvocatura dello Stato. ${numero(incarichi.filter((r) => r.vs_avvocatura === "si").length)} incarichi su ${numero(incarichi.length)} sono stati dati da enti che possono rivolgersi a loro, gli altri ${numero(incarichi.filter((r) => r.vs_avvocatura !== "si").length)} da enti che possono farlo solo in parte.`, "La legge ammette l’avvocato esterno, per esempio quando serve una competenza particolare o c’è un conflitto. Il motivo di ogni scelta va cercato nell’atto."],
        blocchi: [{ tipo: "tabella", titolo: `Enti senza un elenco leggibile: ${numero(senzaElenco.length)}`, colonne: [{ nome: "Ente" }], righe: senzaElenco.map((r) => [nomeEnte(r.ente)]) }],
        vedi: { href: "/spese/consulenze", nome: "Quanto spendono i ministeri in consulenze" },
      },
    ],
  };
}

const numeroIn = (testo: string | null, campo: string) => centesimi(new RegExp(`${campo}=(-?[\\d.]+)`, "u").exec(testo ?? "")?.[1]);

export async function incarichiPnrr(righe: Righe): Promise<Sintesi> {
  const tutte = await righe("consulenze-pnrr");
  const firmati = tutte.filter((r) => r.strato === "AT");
  // Budget lines carry year, forecast and paid amount in the text: a line paid 0.00 is a zero, not a gap.
  const bilancio = tutte.filter((r) => r.strato !== "AT").map((r) => ({ ente: r.ente, anno: anno(r.oggetto), pagato: String((numeroIn(r.oggetto, "pagato_cp") ?? NaN) / 100), previsto: String((numeroIn(r.oggetto, "previsioni_definitive_cp") ?? NaN) / 100) }));
  const enti = raggruppa(firmati, (r) => nomeEnte(r.ente), "importo");
  const somma = totale(firmati, "importo");
  const ministeri = raggruppa(bilancio, (r) => nomeEnte(r.ente), "pagato");
  const speso = totale(bilancio, "pagato");
  const per = (ente: string, a: string, campo: "pagato" | "previsto") => totale(bilancio.filter((r) => nomeEnte(r.ente) === ente && r.anno === a), campo).cents;
  const primo = perImporto(enti)[0];
  return {
    cifre: [
      { nome: "Incarichi con un nome", valore: numero(firmati.length), nota: `in ${numero(enti.length)} enti` },
      { nome: "Valore dei contratti", valore: importo(somma.cents), nota: `${numero(somma.conImporto)} incarichi con importo` },
      { nome: "Pagati dai ministeri", valore: importo(speso.cents), nota: "per esperti PNRR, 2024 e 2025" },
      { nome: "Ministeri", valore: numero(perImporto(ministeri).filter((g) => g.cents > 0).length), nota: `con pagamenti, su ${numero(ministeri.length)} con un fondo` },
    ],
    sezioni: [
      {
        id: "ministeri", breve: "Ministeri", titolo: "Quanto hanno speso i ministeri per gli esperti",
        testo: ["Sono i soldi usciti dai capitoli di bilancio per esperti e assistenza tecnica sul PNRR. Il bilancio non dice a chi sono andati."],
        blocchi: [
          barreImporto(ministeri.filter((g) => g.cents > 0), ["voce di bilancio", "voci di bilancio"], 12),
          {
            tipo: "barre", titolo: "Quanto era previsto e quanto è uscito",
            voci: ["2024", "2025"].flatMap((a) => (["previsto", "pagato"] as const).map((campo) => { const cents = totale(bilancio.filter((r) => r.anno === a), campo).cents; return { nome: `${campo === "previsto" ? "Previsto" : "Pagato"} nel ${a}`, valore: cents, cifra: importo(cents) }; })),
          },
          { tipo: "tabella", titolo: "Previsto e pagato, ministero per ministero", colonne: [{ nome: "Ministero" }, { nome: "Previsto 2024", num: true }, { nome: "Pagato 2024", num: true }, { nome: "Previsto 2025", num: true }, { nome: "Pagato 2025", num: true }], righe: [...ministeri].sort((a, b) => b.cents - a.cents).map((g) => [g.nome, ...["2024", "2025"].flatMap((a) => [euro(per(g.nome, a, "previsto")), euro(per(g.nome, a, "pagato"))])]) },
        ],
        nota: "Zero vuol dire che a fine anno non era stato pagato nulla su quella voce, anche quando i soldi erano previsti.",
      },
      {
        id: "contratti", breve: "Contratti", titolo: "Gli incarichi firmati ente per ente",
        testo: [`Qui ogni riga è una persona o una società con un contratto. ${primo.nome} ne ha ${numero(primo.righe)}, per ${importo(primo.cents)}: il ${pct(primo.cents, somma.cents)} del valore conosciuto.`],
        blocchi: [
          barreImporto(enti, INCARICHI),
          { tipo: "colonne", serie: [{ titolo: "Incarichi per valore, in migliaia di euro", voci: fasce(firmati, "importo") }] },
          { tipo: "tabella", titolo: "I 25 contratti più alti", colonne: [{ nome: "Persona o società" }, { nome: "Ente" }, { nome: "Attività" }, { nome: "Importo", num: true }], righe: maggiori(firmati, "importo", 25).map((r) => [persona(r.nome_o_ditta), nomeEnte(r.ente), oggetto(r.oggetto), euro(centesimi(r.importo)!)]) },
        ],
        nota: "I contratti e le spese dei ministeri vengono da fonti diverse e possono riguardare gli stessi soldi: non vanno sommati.",
        vedi: { href: "/pnrr/incarichi", nome: "Tutti gli incarichi di INDIRE, uno per uno" },
      },
    ],
  };
}

export async function nominativi(righe: Righe): Promise<Sintesi> {
  const [incarichi, altri] = await Promise.all([righe("nominativi-incarichi"), righe("incarichi-nominativi-shard")]);
  const enti = raggruppa(incarichi, (r) => nomeEnte(r.ente), "importo_totale");
  const somma = totale(incarichi, "importo_totale");
  const gratuiti = incarichi.filter((r) => centesimi(r.importo_totale) === 0).length;
  const nomi = new Set(incarichi.map((r) => persona(r.nome))).size;
  const consulenti = raggruppa(altri.filter((r) => r.tipo === "consulente"), (r) => nomeEnte(r.ente));
  const ultimo = incarichi.map((r) => anno(r.dal) ?? "").sort().at(-1)!;
  const conAnno = incarichi.filter((r) => anno(r.dal));
  return {
    cifre: [
      { nome: "Incarichi con un nome", valore: numero(incarichi.length), nota: `in ${numero(enti.length)} enti nazionali` },
      { nome: "Compensi previsti", valore: importo(somma.cents), nota: `su ${numero(somma.conImporto)} incarichi con importo` },
      { nome: "Persone e società", valore: numero(nomi), nota: "alcune hanno più incarichi" },
      { nome: "Incarichi gratuiti", valore: numero(gratuiti), nota: "compenso dichiarato pari a zero" },
    ],
    sezioni: [
      {
        id: "enti", breve: "Chi li affida", titolo: "Quanto valgono gli incarichi di ogni ente",
        blocchi: [
          barreImporto(enti.filter((g) => g.cents > 0), INCARICHI, 16),
          { tipo: "tabella", titolo: "Tutti gli enti", colonne: [{ nome: "Ente" }, { nome: "Incarichi", num: true }, { nome: "Con importo", num: true }, { nome: "Compensi previsti", num: true }], righe: perRighe(enti).map((g) => [g.nome, numero(g.righe), numero(g.conImporto), g.conImporto ? euro(g.cents) : "Non pubblicati"]) },
        ],
        nota: "È il compenso scritto nell’incarico, che può coprire più anni. Non è la somma già pagata.",
      },
      {
        id: "valori", breve: "Compensi", titolo: "Quanto vale un incarico",
        blocchi: [{ tipo: "colonne", serie: [{ titolo: "Incarichi per compenso, in migliaia di euro", voci: fasce(incarichi, "importo_totale", "gratis") }, { titolo: "Incarichi per anno di inizio", voci: perAnno(conAnno.filter((r) => anno(r.dal)! >= "2023"), (r) => anno(r.dal), ultimo) }] }],
        nota: `* Il ${ultimo} è parziale. Gli elenchi più vecchi spesso vengono tolti dai siti, quindi il numero minore degli anni passati non indica un aumento.`,
      },
      {
        id: "maggiori", breve: "I più alti", titolo: "I compensi più alti",
        blocchi: [{ tipo: "barre", voci: maggiori(incarichi, "importo_totale", 12).map((r) => ({ nome: persona(r.nome), valore: centesimi(r.importo_totale)!, cifra: importo(centesimi(r.importo_totale)!), nota: nomeEnte(r.ente) })) }, { tipo: "tabella", titolo: "I primi 25 incarichi", colonne: [{ nome: "Nome" }, { nome: "Ente" }, { nome: "Incarico" }, { nome: "Compenso", num: true }], righe: maggiori(incarichi, "importo_totale", 25).map((r) => [persona(r.nome), nomeEnte(r.ente), oggetto(r.oggetto), euro(centesimi(r.importo_totale)!)]) }],
      },
      {
        id: "altri", breve: "Altri elenchi", titolo: "Gli altri elenchi di consulenti che si possono consultare",
        testo: [`Alcuni enti pubblicano elenchi molto più lunghi. In un’altra raccolta ci sono ${numero(consulenti.reduce((n, g) => n + g.righe, 0))} consulenti, soprattutto di INPS e INAIL.`],
        blocchi: [barreConteggio(consulenti, 12)],
        nota: "Una parte di questi incarichi compare anche nell’elenco principale, perciò i due numeri non si sommano. Molti importi sono simbolici, come 1 o 10 euro: per questo qui contiamo gli incarichi e non i compensi.",
        vedi: { href: "/dati/incarichi-nominativi-shard", nome: "Cerca in questi elenchi" },
      },
    ],
  };
}

const SETTORI: Readonly<Record<string, string>> = {
  "Amministrazioni dello Stato": "Stato, scuola e forze armate", Sanita: "Sanità", "Enti Locali": "Comuni, Province e altri enti locali", Universita: "Università e conservatori",
  "Regioni e Province autonome": "Regioni e Province autonome", "Enti di previdenza": "INPS, INAIL e altri enti di previdenza", "Altre Amministrazioni locali": "Altri enti locali, parchi, porti, camere di commercio", "Altre Amministrazioni centrali": "Ricerca e autorità indipendenti",
};
/** Permanent staff: full and part time heads. Flexible work is measured in years worked and is not added. */
const STABILI = ["Tempo Pieno", "Part time Inf. 50%", "Part time Sup. 50%"] as const;
const teste = (r: Celle, sesso: "Donne" | "Uomini") => STABILI.reduce((n, voce) => n + Math.round(Number(r[`Numero Dipendenti ${sesso} ${voce}`] ?? 0)), 0);
const maiuscola = (testo: string) => testo.charAt(0).toLocaleUpperCase("it-IT") + testo.slice(1).toLocaleLowerCase("it-IT");

export async function personale(righe: Righe): Promise<Sintesi> {
  const [occupazione, organi] = await Promise.all([righe("rgs-conto-annuale-occupazione-tipologia-2010-2024"), righe("indennita-organi")]);
  const anni = [...new Set(occupazione.map((r) => r.Anno!))].sort();
  const ultimo = anni.at(-1)!;
  const nel = (a: string) => occupazione.filter((r) => r.Anno === a);
  const donne = nel(ultimo).reduce((n, r) => n + teste(r, "Donne"), 0);
  const persone = (a: string) => nel(a).reduce((n, r) => n + teste(r, "Donne") + teste(r, "Uomini"), 0);
  const quanti = (r: Celle) => teste(r, "Donne") + teste(r, "Uomini");
  const somma = (chiave: (r: Celle) => string) => {
    const gruppi = new Map<string, number>();
    for (const r of nel(ultimo)) gruppi.set(chiave(r), (gruppi.get(chiave(r)) ?? 0) + quanti(r));
    return [...gruppi].map(([nome, n]) => ({ nome, n })).filter((t) => t.n > 0).sort((a, b) => b.n - a.n);
  };
  const settori = somma((r) => { const chiave = testoPulito(r["Tipologia amministrazione"]).replace(/'/gu, ""); return SETTORI[chiave] ?? chiave; });
  const tipi = somma((r) => { const testo = testoPulito(r["Tipo istituzione"]); return testo === "ENTI LISTA S13" ? "Enti della lista Istat S13" : maiuscola(testo).replace(/a'(?=\s|$)/gu, "à").replace(/'/gu, "’"); });
  const prima = anni.at(-2)!;

  // One bar per office: the same pay in three yearly rows is one pay, and a ceiling is not a payment.
  const compensi = organi.filter((r) => (centesimi(r.importo_annuo_lordo_eur) ?? 0) >= 1e7 && !/aggregato/iu.test(r.ruolo ?? "") && !/massimale delibera/iu.test(r.note ?? "") && (r.ente !== "CDP" || anno(r.dal) === "2025"));
  const cariche = new Map<string, { nome: string; cents: number; persone: string[] }>();
  for (const r of compensi) {
    const cents = centesimi(r.importo_annuo_lordo_eur)!;
    const ruolo = testoPulito(r.ruolo).replace(/Commissari[ao]/u, "Commissario").replace(/Consiglier[ae]/u, "Consigliere").replace(/^Vice Diret\w+/u, "Vice direttore").toLocaleLowerCase("it-IT");
    const ente = nomeEnte(r.ente);
    const chiave = `${ente}|${ruolo}|${cents}`;
    const carica = cariche.get(chiave) ?? { nome: `${ente}, ${ruolo}`, cents, persone: [] };
    carica.persone.push(persona(r.nome));
    cariche.set(chiave, carica);
  }
  const vertici = [...cariche.values()].sort((a, b) => b.cents - a.cents || a.nome.localeCompare(b.nome, "it"));
  return {
    cifre: [
      { nome: "Dipendenti pubblici", valore: numero(persone(ultimo)), nota: `a fine ${ultimo}` },
      { nome: `Rispetto al ${prima}`, valore: `${persone(ultimo) >= persone(prima) ? "+" : "−"}${numero(Math.abs(persone(ultimo) - persone(prima)))}`, nota: `erano ${numero(persone(prima))}` },
      { nome: "Donne", valore: pct(donne, persone(ultimo)), nota: `${numero(donne)} persone` },
      { nome: "Compenso più alto", valore: importo(vertici[0].cents), nota: `lordi l’anno, ${vertici[0].nome.replace(", ", ": ")}` },
    ],
    sezioni: [
      {
        id: "dove", breve: "Dove lavorano", titolo: `Dove lavorano i dipendenti pubblici, ${ultimo}`,
        testo: [`Più di metà lavora per lo Stato: ${numero(settori[0].n)} persone, contando la scuola, le forze armate e la polizia. La sanità ne ha ${numero(settori[1].n)}.`],
        blocchi: [
          { tipo: "barre", voci: settori.map((t) => ({ nome: t.nome, valore: t.n, cifra: numero(t.n) })) },
          { tipo: "tabella", titolo: `Tutti i ${numero(tipi.length)} tipi di ente`, colonne: [{ nome: "Tipo di ente" }, { nome: "Dipendenti", num: true }, { nome: "Quota", num: true }], righe: tipi.map((t) => [t.nome, numero(t.n), pct(t.n, persone(ultimo))]) },
        ],
        vedi: { href: "/personale-pa/conto-annuale", nome: "Stipendi, età, assenze e concorsi: il conto annuale" },
      },
      {
        id: "anni", breve: "Dal 2010", titolo: `Come sono cambiati dal ${anni[0]} al ${ultimo}`,
        blocchi: [
          { tipo: "colonne", serie: [{ titolo: "Milioni di dipendenti", voci: anni.filter((_, i) => (anni.length - 1 - i) % 2 === 0).map((a) => ({ nome: a, valore: persone(a), cifra: (persone(a) / 1e6).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })) }] },
          { tipo: "tabella", titolo: "Tutti gli anni", colonne: [{ nome: "Anno" }, { nome: "Donne", num: true }, { nome: "Uomini", num: true }, { nome: "Totale", num: true }], righe: [...anni].reverse().map((a) => { const d = nel(a).reduce((n, r) => n + teste(r, "Donne"), 0); return [a, numero(d), numero(persone(a) - d), numero(persone(a))]; }) },
        ],
        nota: "Sono le persone in servizio a tempo pieno e part time. Il lavoro a termine è contato in anni di lavoro e resta fuori. Dal 2010 il conto copre più enti, come conservatori, ordini professionali e porti: una parte della crescita viene da lì.",
      },
      {
        id: "vertici", breve: "Compensi dei vertici", titolo: "Quanto prendono i vertici degli enti",
        testo: ["Compenso lordo di un anno, per ogni carica che lo pubblica. Le cariche con lo stesso compenso stanno in una sola barra."],
        blocchi: [
          { tipo: "barre", voci: vertici.map((v) => ({ nome: v.nome, valore: v.cents, cifra: importo(v.cents), nota: v.persone.length > 1 ? `${numero(v.persone.length)} persone` : undefined })) },
          { tipo: "tabella", titolo: "Nomi e importi esatti", colonne: [{ nome: "Carica" }, { nome: "Chi la ricopre" }, { nome: "Lordo annuo", num: true }], righe: vertici.map((v) => [v.nome, v.persone.join(", "), euro(v.cents)]) },
        ],
        nota: `Mostriamo i compensi da 100 mila euro in su. ${conta(organi.filter((r) => centesimi(r.importo_annuo_lordo_eur) === null).length, "carica censita non ha", "cariche censite non hanno")} un compenso pubblicato. Chi prende già una pensione pubblica può ricevere meno di un collega con la stessa carica.`,
      },
    ],
  };
}
