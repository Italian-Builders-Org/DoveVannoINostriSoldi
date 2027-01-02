/** School spending per pupil and INVALSI results by region (scripts/etl/scuola_risultati.py). */
export const SPESE = ["totale", "stato", "locali", "statali"] as const;
export type Spesa = (typeof SPESE)[number];
export const MATERIE = ["matematica", "italiano"] as const;
export type Materia = (typeof MATERIE)[number];
export type Grado = 8 | 13;
export type Risultato = Readonly<{ punteggio: number; quota: number; escs: number }>;
/** Keys are `${anno}-${grado}-${materia}`. */
export type Risultati = Readonly<Record<string, Risultato>>;
export const chiaveProva = (anno: number, grado: Grado, materia: Materia) => `${anno}-${grado}-${materia}`;
/** Euro per pupil in one calendar year. «statali» divides the State schools' staff and goods by their own pupils. */
export type PerAlunno = Readonly<Record<Spesa, number> & { regione: number; investimenti: number }>;
export type Regione = Readonly<{ id: string; nome: string; alunni: number; spesa: Readonly<Record<number, PerAlunno>>; prove: Risultati }>;
export type Autonoma = Readonly<{ id: string; nome: string; spesaCpt: number; prove: Risultati }>;
export type Misura = readonly [valore: number, errore: number];
export type AreaPisa = Readonly<{ nome: string; regioni: readonly string[]; spesa: number; matematica: Misura; lettura: Misura; scienze: Misura }>;
export type Fonte = Readonly<{ id: string; nome: string; ente: string; url: string; periodo: string; licenza: string }>;
export type ScuolaRisultati = Readonly<{
  observedAt: string;
  anno: number;
  anniSpesa: readonly number[];
  anniProve: readonly number[];
  regioni: readonly Regione[];
  autonome: readonly Autonoma[];
  italia: Risultati;
  /** The 18 regions together: total spending over total pupils, never the mean of the regions. */
  media: Readonly<Record<number, PerAlunno>>;
  pisa: Readonly<{ anno: number; aree: readonly AreaPisa[] }>;
  fonti: readonly Fonte[];
}>;

const COLONNE = {
  spesa: "anno,regione,statoScuole,statoAltro,comuni,province,investimentiLocali,regioneCpt",
  alunni: "annoScolastico,regione,alunni,alunniStatali",
  risultati: "anno,grado,materia,territorio,punteggio,quotaAdeguata,escs",
};
const fail = (message: string): never => { throw new Error(`scuola-risultati: ${message}`); };
const numero = (value: unknown, where: string): number => (typeof value === "number" && Number.isFinite(value) ? value : fail(`${where}: valore non numerico`));

type Tabella = { columns: unknown[]; rows: unknown[][] };
type File = {
  schemaVersion?: number; datasetId?: string; observedAt?: string; anniSpesa: number[]; anniProve: number[];
  regioni: { id: string; nome: string }[]; autonome: { id: string; nome: string; spesaCpt: number }[];
  spesa: Tabella; alunni: Tabella; risultati: Tabella;
  pisa: { anno: number; aree: { nome: string; regioni: string[]; matematica: Misura; lettura: Misura; scienze: Misura }[] }; fonti: Fonte[];
};
/** Amounts in millions of euro and pupils of the calendar year, before the division. */
type Conto = { statoScuole: number; statoAltro: number; comuni: number; province: number; investimenti: number; regione: number; alunni: number; alunniStatali: number };

const perAlunno = (c: Conto): PerAlunno => {
  const euro = (milioni: number, alunni = c.alunni) => (milioni * 1e6) / alunni;
  const stato = euro(c.statoScuole + c.statoAltro), locali = euro(c.comuni + c.province);
  return { totale: stato + locali, stato, locali, statali: euro(c.statoScuole, c.alunniStatali), regione: euro(c.regione), investimenti: euro(c.investimenti) };
};
const insieme = (conti: readonly Conto[]): PerAlunno => perAlunno(conti.reduce((a, b) => Object.fromEntries(Object.entries(a).map(([k, n]) => [k, n + b[k as keyof Conto]])) as Conto));

export function assertScuolaRisultati(value: unknown): ScuolaRisultati {
  const root = value as File;
  if (root?.schemaVersion !== 1 || root.datasetId !== "scuola-risultati" || !root.fonti?.length) return fail("formato non riconosciuto");
  for (const nome of ["spesa", "alunni", "risultati"] as const) if (root[nome]?.columns.join() !== COLONNE[nome]) fail(`${nome}: colonne diverse da quelle attese`);
  if (root.regioni.length !== 18 || root.autonome.length !== 3) fail("servono 18 regioni e 3 territori a parte");
  const indice = (tabella: Tabella, chiavi: number) => {
    const righe = new Map(tabella.rows.map((row) => [row.slice(0, chiavi).join("-"), row.slice(chiavi).map((cell) => numero(cell, row.slice(0, chiavi).join(" ")))]));
    return righe.size === tabella.rows.length ? (chiave: string) => righe.get(chiave) ?? fail(`${chiave}: riga mancante`) : fail("righe ripetute");
  };
  const spesa = indice(root.spesa, 2), alunni = indice(root.alunni, 2), risultati = indice(root.risultati, 4);
  const conto = (anno: number, id: string): Conto => {
    const [statoScuole, statoAltro, comuni, province, investimenti, regione] = spesa(`${anno}-${id}`);
    const prima = alunni(`${anno - 1}-${id}`), dopo = alunni(`${anno}-${id}`);
    // Eight months of the year belong to the school year that ends, four to the one that starts.
    const media = (i: number) => (2 * prima[i] + dopo[i]) / 3;
    if (media(0) < media(1) || media(1) <= 0) fail(`${anno} ${id}: alunni statali più del totale`);
    return { statoScuole, statoAltro, comuni, province, investimenti, regione, alunni: media(0), alunniStatali: media(1) };
  };
  const prove = (id: string): Risultati => Object.fromEntries(root.anniProve.flatMap((anno) => ([8, 13] as const).flatMap((grado) => MATERIE.map((materia) => {
    const [punteggio, quota, escs] = risultati(`${anno}-${grado}-${materia}-${id}`);
    if (!(punteggio > 100 && punteggio < 300 && quota > 0 && quota < 100)) fail(`${anno} ${id}: risultato fuori scala`);
    return [chiaveProva(anno, grado, materia), { punteggio, quota, escs }];
  }))));
  const anno = Math.max(...root.anniSpesa);
  const regioni = root.regioni.map(({ id, nome }) => {
    const valori = Object.fromEntries(root.anniSpesa.map((a) => [a, perAlunno(conto(a, id))]));
    for (const v of Object.values(valori)) if (!(v.totale > 3000 && v.totale < 12000)) fail(`${nome}: spesa per alunno fuori scala`);
    return { id, nome, alunni: conto(anno, id).alunni, spesa: valori, prove: prove(id) };
  });
  const note = new Set(root.regioni.map((r) => r.id));
  const aree = root.pisa.aree.map((area) => ({ ...area, spesa: insieme(area.regioni.filter((id) => note.has(id)).map((id) => conto(anno, id))).totale }));
  const coperti = aree.flatMap((a) => a.regioni);
  if (new Set(coperti).size !== 21 || coperti.length !== 21) fail("PISA: ogni territorio deve stare in una sola area");
  if (root.fonti.some((f) => !f.url.startsWith("https://"))) fail("fonte senza indirizzo");
  return {
    observedAt: String(root.observedAt), anno, anniSpesa: root.anniSpesa, anniProve: root.anniProve, regioni, fonti: root.fonti,
    autonome: root.autonome.map((t) => ({ ...t, prove: prove(t.id) })), italia: prove("IT"),
    media: Object.fromEntries(root.anniSpesa.map((a) => [a, insieme(root.regioni.map((r) => conto(a, r.id)))])),
    pisa: { anno: root.pisa.anno, aree },
  };
}

/** Linear correlation: 1 when the two grow together on a line, −1 when one falls as the other grows, 0 with no line. */
export function correlazione(coppie: readonly (readonly [number, number])[]): number {
  const media = (i: 0 | 1) => coppie.reduce((n, c) => n + c[i], 0) / coppie.length;
  const [mx, my] = [media(0), media(1)];
  const somma = (f: (x: number, y: number) => number) => coppie.reduce((n, [x, y]) => n + f(x - mx, y - my), 0);
  return somma((x, y) => x * y) / Math.sqrt(somma((x) => x * x) * somma((_, y) => y * y));
}

export type Legame = Readonly<{ spesa: Spesa; grado: Grado; materia: Materia; anno: number; valore: number; senzaUna: readonly [number, number] }>;
/** One link for every kind of spending, grade and subject; `senzaUna` is its range when any one region is left out. */
export function legami({ regioni }: ScuolaRisultati, anno: number): Legame[] {
  return SPESE.flatMap((spesa) => ([8, 13] as const).flatMap((grado) => MATERIE.map((materia) => {
    const coppie = regioni.map((r) => [r.spesa[anno][spesa], r.prove[chiaveProva(anno, grado, materia)].quota] as const);
    const senza = coppie.map((_, i) => correlazione(coppie.filter((__, j) => j !== i)));
    return { spesa, grado, materia, anno, valore: correlazione(coppie), senzaUna: [Math.min(...senza), Math.max(...senza)] as const };
  })));
}

export const zona = (id: string): "nord" | "centro" | "mezzogiorno" => (/^IT[CD]/u.test(id) ? "nord" : id.startsWith("ITE") ? "centro" : "mezzogiorno");

/** The comparisons written in words on the page; tests/scuola-risultati.test.mjs pins the names and the signs. */
export function riassunto(dati: ScuolaRisultati) {
  const { anno, regioni } = dati, prova = chiaveProva(anno, 8, "matematica");
  const estremi = (leggi: (r: Regione) => number) => {
    const ordinate = [...regioni].sort((a, b) => leggi(a) - leggi(b));
    return { min: ordinate[0], max: ordinate.at(-1)! };
  };
  return {
    prova,
    totale: estremi((r) => r.spesa[anno].totale), stato: estremi((r) => r.spesa[anno].stato), locali: estremi((r) => r.spesa[anno].locali),
    quota: estremi((r) => r.prove[prova].quota),
    regione: [...regioni].sort((a, b) => b.spesa[anno].regione - a.spesa[anno].regione),
    legami: legami(dati, anno),
  };
}
