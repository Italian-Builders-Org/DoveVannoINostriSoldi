import Link from "next/link";

import { BarreSoldi, Legenda } from "@/components/barre-soldi";
import { loadBeneficiari } from "@/lib/editoria-beneficiari-store";
import { presenti, vociClassifica } from "@/lib/editoria-beneficiari";
import { MANOVRA_2027_PATH } from "@/lib/manovra-pagine";
import { confronto, type Editoria, type Gruppo, type Serie, type Voce } from "@/lib/manovra-editoria";
import { loadEditoria } from "@/lib/manovra-editoria-store";

import { Altre, metadati } from "../parti";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";
import shared from "@/components/editoria.module.css";
import own from "./editoria.module.css";

const PATH = "/manovra/2027/editoria";
const title = "Editoria, TV e Rai nella manovra 2027";
export const metadata = metadati(PATH, title, "Quanto stanzia la legge di bilancio 2027 per giornali, emittenti locali e Rai, il confronto con il 2022-2026 e quanto è stato speso dal 2022 al 2025.");

const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const N2 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

const mln = (euro: number) => (euro === 0 ? "0" : Math.abs(euro) < 50_000 ? "<0,1" : N1.format(euro / 1e6));
const segno = (euro: number) => (Math.abs(euro) < 50_000 ? "0" : `${euro > 0 ? "+" : "−"}${mln(Math.abs(euro))}`);
const somma = (rows: readonly number[]) => rows.reduce((a, v) => a + v, 0);

const NOMI: Record<Gruppo, string> = { editoria: "Editoria", emittenti: "Emittenti", rai: "Rai" };
const ETICHETTE: Record<string, string> = { canone: "Canone (con Santa Cecilia)" };
const UNITI = ["editoria", "emittenti"] as const;

function Importo({ value }: Readonly<{ value: number | null }>) {
  return value === null ? <span className={styles.missing}>assente</span> : <>{mln(value)}</>;
}

function Variazione({ delta }: Readonly<{ delta: number | null }>) {
  if (delta === null) return <em className={shared.chip}>nuovo</em>;
  if (Math.abs(delta) < 50_000) return <em className={shared.chip}>stabile</em>;
  return <em className={shared.chip} data-segno={delta > 0 ? "su" : "giu"}>{delta > 0 ? "▲" : "▼"} {mln(Math.abs(delta))}</em>;
}

function Numero({ nome, valore, delta, serie }: Readonly<{ nome: string; valore: string; delta: number; serie: readonly number[] }>) {
  const max = Math.max(...serie);
  return (
    <div>
      <dt>{nome}</dt>
      <dd>{valore}</dd>
      <small>{segno(delta)} mln sul 2026</small>
      <span className={shared.tendenza} aria-hidden="true">{serie.map((v, i) => <i key={i} style={{ height: `${(100 * v) / max}%` }} />)}</span>
    </div>
  );
}

function DoveVa({ data }: Readonly<{ data: Editoria }>) {
  const righe = UNITI.flatMap((gruppo) => data.gruppi[gruppo].voci.map((v) => ({ gruppo, id: v.id, nome: v.nome, ora: v.valori.at(-1), prima: v.valori.at(-2) ?? null })))
    .filter((v): v is typeof v & { ora: number } => !!v.ora)
    .sort((a, b) => b.ora - a.ora);
  const max = righe[0].ora;
  return (
    <>
      <ul className={own.legenda}>{UNITI.map((g) => <li key={g}><i data-gruppo={g} />{NOMI[g]}</li>)}</ul>
      <ol className={own.barre}>
        {righe.map((v) => (
          <li key={v.id}>
            <span>{v.nome}</span>
            <strong>{mln(v.ora)}</strong>
            <Variazione delta={v.prima === null ? null : v.ora - v.prima} />
            <i aria-hidden="true"><b data-gruppo={v.gruppo} style={{ width: `${(100 * v.ora) / max}%` }} /></i>
          </li>
        ))}
      </ol>
    </>
  );
}

function Cascata({ data, totale }: Readonly<{ data: Editoria; totale: number }>) {
  const passo = (key: "leggeVigente" | "governo" | "camera") => somma(UNITI.map((g) => data.bilancio2027[g][key]));
  const base = passo("leggeVigente");
  const righe = [
    { nome: "Già previsto", da: 0, a: base, testo: mln(base), tipo: "base" },
    { nome: "Governo", da: base, a: base + passo("governo"), testo: segno(passo("governo")), tipo: "passo" },
    { nome: "Camera", da: base + passo("governo"), a: totale, testo: segno(passo("camera")), tipo: "passo" },
    { nome: "Legge", da: 0, a: totale, testo: mln(totale), tipo: "legge" },
  ];
  const max = Math.max(...righe.flatMap((r) => [r.da, r.a]));
  return (
    <ol className={own.cascata} aria-label="Da quanto era già previsto a quanto dice la legge, milioni di euro">
      {righe.map((r) => (
        <li key={r.nome}>
          <span>{r.nome}</span>
          <i aria-hidden="true"><b data-tipo={r.a < r.da ? "meno" : r.tipo} style={{ marginLeft: `${(100 * Math.min(r.da, r.a)) / max}%`, width: `${(100 * Math.abs(r.a - r.da)) / max}%` }} /></i>
          <strong>{r.testo}</strong>
        </li>
      ))}
    </ol>
  );
}

function Colonne({ titolo, anni, parti, previsti, testo }: Readonly<{ titolo: string; anni: readonly number[]; parti: readonly Readonly<{ gruppo: Gruppo; valori: readonly number[] }>[]; previsti: number; testo: (value: number) => string }>) {
  const totali = anni.map((_, i) => somma(parti.map((p) => p.valori[i])));
  const max = Math.max(...totali);
  return (
    <figure className={own.colonne}>
      <figcaption>{titolo}</figcaption>
      <ol>
        {anni.map((anno, i) => (
          <li key={anno} data-previsto={i >= anni.length - previsti || undefined} title={parti.map((p) => `${NOMI[p.gruppo]} ${mln(p.valori[i])} mln`).join(" · ")}>
            <strong>{testo(totali[i])}</strong>
            <span aria-hidden="true">{[...parti].reverse().map((p) => <b key={p.gruppo} data-gruppo={p.gruppo} style={{ height: `${(100 * p.valori[i]) / max}%` }} />)}</span>
            <small>{anno}</small>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Speso({ data, gruppi, nome }: Readonly<{ data: Editoria; gruppi: readonly Gruppo[]; nome: string }>) {
  const voci = [...new Set(data.consuntivo.map((r) => r.anno))].map((anno) => {
    const rows = data.consuntivo.filter((r) => r.anno === anno && gruppi.includes(r.gruppo));
    const arretrati = somma(rows.map((r) => r.arretratiCent));
    return {
      id: `${anno}`, nome: `${anno}`,
      finanziato: somma(rows.map((r) => r.definitivoCent)), pagato: somma(rows.map((r) => r.pagatoCent)),
      nota: `in legge ${mln(somma(rows.map((r) => r.inizialeCent)) / 100)} mln${arretrati >= 5e7 ? `, più ${mln(arretrati / 100)} mln di anni prima` : ""}`,
    };
  });
  return (
    <div>
      <h3>{nome}</h3>
      <BarreSoldi voci={voci} etichetta={`${nome}: stanziato e pagato per anno`} />
    </div>
  );
}

function Voci({ caption, anni, voci, totale }: Readonly<{ caption: string; anni: readonly number[]; voci: readonly Voce[]; totale?: Serie }>) {
  return (
    <div className={styles.tableScroll} role="region" aria-label={caption} tabIndex={0}>
      <table className={`${styles.table} ${own.voci}`}>
        <caption>{caption}</caption>
        <thead><tr><th scope="col">Voce</th>{anni.map((y) => <th scope="col" key={y} className={styles.num}>{y}</th>)}</tr></thead>
        <tbody>
          {voci.map((v) => (
            <tr key={v.id}>
              <th scope="row">{ETICHETTE[v.id] ?? v.nome}{v.capitolo && <small>cap. {v.capitolo}</small>}</th>
              {v.valori.map((value, i) => <td key={anni[i]} className={styles.num}><Importo value={value} /></td>)}
            </tr>
          ))}
        </tbody>
        {totale && <tfoot><tr><th scope="row">Totale</th>{totale.map((value, i) => <td key={anni[i]} className={styles.num}><Importo value={value} /></td>)}</tr></tfoot>}
      </table>
    </div>
  );
}

function importoNorma(importi: Readonly<Record<string, number>>): Readonly<{ valore: string; quando: string }> | null {
  const entries = Object.entries(importi);
  if (!entries.length) return null;
  const [primo, ultimo] = [entries[0][0], entries.at(-1)![0]];
  const uguali = new Set(entries.map(([, v]) => v)).size === 1 && entries.length > 2;
  if (uguali) return { valore: `${mln(entries[0][1])} mln l’anno`, quando: `${primo}-${ultimo}` };
  return { valore: `${mln(entries[0][1])} mln`, quando: entries.slice(1).map(([year, v]) => `${primo} · ${mln(v)} mln nel ${year}`)[0] ?? primo };
}

export default function EditoriaPage() {
  const data = loadEditoria();
  const beneficiari = loadBeneficiari();
  const { anni, gruppi, legge } = data;
  const uniti = confronto(data, UNITI), rai = confronto(data, ["rai"]);
  const futuri = [2028, 2029] as const;
  const tuttiAnni = [...anni, ...futuri];
  const serie = (gruppo: Gruppo) => [...gruppi[gruppo].totale, ...futuri.map((y) => gruppi[gruppo].successivi[`${y}`])];
  const serieUniti = anni.map((_, i) => somma(UNITI.map((g) => gruppi[g].totale[i])));
  const webTax = gruppi.editoria.voci.find((v) => v.id === "web-tax")!.valori.at(-1)!;
  const ultimoAnno = beneficiari.diretti.anni.length - 1;
  const primi = presenti(vociClassifica(beneficiari, "testate"), ultimoAnno).slice(0, 3);
  const raiManovra = data.bilancio2027.rai.governo + data.bilancio2027.rai.camera;
  const fonte = (id: string) => data.fonti.find((f) => f.id === id)!;
  const link = (id: string, label: string) => <a href={fonte(id).url} target="_blank" rel="noreferrer" aria-label={fonte(id).label}>{label}</a>;

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso">
        <Link href="/manovra" prefetch={false}>Manovra</Link> <span aria-hidden="true">/</span> <Link href={MANOVRA_2027_PATH} prefetch={false}>2027</Link> <span aria-hidden="true">/</span> <span>Editoria</span>
      </nav>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Manovra 2027 · <a href={legge.url} target="_blank" rel="noreferrer">{legge.id}</a></p>
        <h1>Editoria e media</h1>
        <dl className={shared.numeri} aria-label="Stanziato nel 2027">
          <Numero nome="Editoria ed emittenti" valore={`${N1.format(uniti.ora / 1e6)} mln €`} delta={uniti.ora - uniti.prima} serie={serieUniti} />
          <Numero nome="Rai" valore={`${N2.format(rai.ora / 1e9)} mld €`} delta={rai.ora - rai.prima} serie={gruppi.rai.totale} />
        </dl>
        <p className={styles.note}>Stanziato {anni.at(-1)}</p>
      </header>

      <section className={styles.section} id="dove" aria-labelledby="dove-title">
        <h2 id="dove-title">Dove va</h2>
        <p className={styles.note}>2027, mln € e variazione sul 2026. Il Fondo pluralismo finanzia anche radio e TV locali.</p>
        <DoveVa data={data} />
      </section>

      <section className={styles.section} id="manovra" aria-labelledby="manovra-title">
        <h2 id="manovra-title">Effetto manovra</h2>
        <Cascata data={data} totale={uniti.ora} />
        <p className={styles.note}>Rai: {Math.abs(raiManovra) < 50_000 ? "nessuna modifica" : `${segno(raiManovra)} mln`}</p>
      </section>

      <section className={styles.section} id="anni" aria-labelledby="anni-title">
        <h2 id="anni-title">Dal {anni[0]}</h2>
        <ul className={own.legenda}>{UNITI.map((g) => <li key={g}><i data-gruppo={g} />{NOMI[g]}</li>)}<li><i data-previsto />Previsto</li></ul>
        <div className={own.grafici}>
          <Colonne titolo="Editoria ed emittenti, mln €" anni={tuttiAnni} parti={UNITI.map((g) => ({ gruppo: g, valori: serie(g) }))} previsti={futuri.length} testo={(v) => N0.format(v / 1e6)} />
          <Colonne titolo="Rai, mld €" anni={tuttiAnni} parti={[{ gruppo: "rai", valori: serie("rai") }]} previsti={futuri.length} testo={(v) => N2.format(v / 1e9)} />
        </div>
      </section>

      <section className={`${styles.section} ${own.speso}`} id="speso" aria-labelledby="speso-title">
        <h2 id="speso-title">Speso</h2>
        <Legenda resto="Non pagato nell’anno" />
        <Speso data={data} gruppi={UNITI} nome="Editoria ed emittenti" />
        <Speso data={data} gruppi={["rai"]} nome="Rai" />
        <p className={styles.note}>Pagamenti dello Stato. Lunghezza: stanziamento a fine anno.</p>
      </section>

      <section className={styles.section} id="norme" aria-labelledby="norme-title">
        <h2 id="norme-title">Altre norme</h2>
        <ul className={own.norme}>
          {data.norme.map((n) => {
            const importo = importoNorma(n.comma === "289" ? { "2027": webTax } : n.importi);
            return (
              <li key={n.comma}>
                <h3>{n.nome}</h3>
                <p>{importo ? <><strong>{importo.valore}</strong><small>{importo.quando}</small></> : <small>Importo non scritto</small>}</p>
                <footer>
                  <a href={legge.url} target="_blank" rel="noreferrer">Comma {n.comma}</a>
                  {importo && <span data-dentro={n.dentro || undefined}>{n.dentro ? "Nel totale" : "Fuori totale"}</span>}
                </footer>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={styles.section} id="chi" aria-labelledby="chi-title">
        <h2 id="chi-title">Chi riceve</h2>
        <Link className={shared.rinvio} href="/editoria" prefetch={false}>
          <strong translate="no">{primi.map((p) => p.nome).join(" · ")}</strong>
          <span>Classifica di testate, radio e TV</span>
          <b aria-hidden="true">→</b>
        </Link>
      </section>

      <section className={styles.section} id="voci" aria-labelledby="voci-title">
        <h2 id="voci-title">Dettaglio</h2>
        <details className={shared.piega}>
          <summary>Voce per voce</summary>
          {(Object.keys(NOMI) as Gruppo[]).map((group) => <Voci key={group} caption={`${NOMI[group]}, mln €`} anni={anni} voci={gruppi[group].voci} totale={gruppi[group].totale} />)}
          <p className={styles.note}>Legge di bilancio, senza decreti in corso d’anno</p>
        </details>
        <details className={shared.piega}>
          <summary>Fuori totale</summary>
          <Voci caption="Fuori totale, mln €" anni={anni} voci={data.fuori} />
        </details>
      </section>

      <section className={styles.section} id="fonti" aria-labelledby="fonti-title">
        <h2 id="fonti-title">Fonti</h2>
        <ul className={styles.sources}>
          <li>{link("legge", "Legge in Gazzetta Ufficiale")}</li>
          <li>{link("nota", "Nota di variazioni")}</li>
        </ul>
        <details className={shared.piega}>
          <summary>Documenti per anno</summary>
          <div className={styles.tableScroll} role="region" aria-label="Documenti per anno" tabIndex={0}>
            <table className={styles.table}>
              <thead><tr><th scope="col">Anno</th><th scope="col">Stanziato</th><th scope="col">Speso</th></tr></thead>
              <tbody>
                {anni.map((y) => {
                  const stanziato = y === anni.at(-1) ? "dlb2027" : `lb${y}`;
                  const speso = data.consuntivo.some((r) => r.anno === y);
                  return (
                    <tr key={y}>
                      <th scope="row">{y}</th>
                      <td>{link(`${stanziato}-mef`, "MEF")} · {link(`${stanziato}-imprese`, "Imprese")}</td>
                      <td>{speso ? <>{link(`consuntivo${y}-mef`, "MEF")} · {link(`consuntivo${y}-imprese`, "Imprese")}</> : <span className={styles.missing}>non ancora chiuso</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <Altre path={PATH} />
    </main>
  );
}
