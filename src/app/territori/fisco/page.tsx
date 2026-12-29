import type { CSSProperties } from "react";
import Link from "next/link";

import { Colonne } from "@/components/dossier/colonne";
import dossier from "@/components/dossier/dossier.module.css";
import { miliardi, numero } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { RegionCrest, RegionCrestAttribution } from "@/components/region-crest";
import { cptRegionalFiscalSnapshot, queryCptRegionalFiscal } from "@/lib/cpt-regional-fiscal-snapshot";
import { publicPageMetadata } from "@/lib/page-metadata";

import styles from "./fisco.module.css";

export const metadata = publicPageMetadata({
  path: "/territori/fisco",
  title: "Entrate e spese pubbliche regione per regione",
  description:
    "Quanto lo Stato e gli altri enti pubblici incassano e quanto spendono in ogni regione: totale, per abitante, per chilometro quadrato e l'andamento dal 2000 al 2023.",
});

type Measure = "per-abitante" | "per-km2" | "totale";
const MISURE: readonly (readonly [Measure, string])[] = [["per-abitante", "Per abitante"], ["per-km2", "Per km²"], ["totale", "Totale"]];

function selectedMeasure(value: string | string[] | undefined): Measure {
  const scalar = Array.isArray(value) ? value[0] : value;
  return scalar === "per-km2" || scalar === "totale" ? scalar : "per-abitante";
}

function hasRegionalCrest(regionCode: string): boolean {
  // CPT pubblica Trento e Bolzano come territori separati (21/22), senza stemma:
  // il codice 04 identifica la regione combinata.
  return /^(?:0[1-9]|1\d|20)$/.test(regionCode);
}

const segno = (value: number, testo: string) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${testo}`;
const nomeBreve = (region: string) => region.split("/")[0].replace("Provincia autonoma di ", "");

// The snapshot never changes while the server runs: the yearly series are worked out once.
const anni = cptRegionalFiscalSnapshot.referenceYears;
const storia = new Map<string, number[]>();
const nazionale = anni.map(() => ({ entrate: 0, spese: 0 }));
for (const row of cptRegionalFiscalSnapshot.rows) {
  const i = anni.indexOf(row.year);
  if (!storia.has(row.regionCode)) storia.set(row.regionCode, []);
  storia.get(row.regionCode)![i] = row.balanceCents;
  nazionale[i].entrate += row.revenueCents;
  nazionale[i].spese += row.expenditureCents;
}
const inPerdita = anni.filter((_, i) => nazionale[i].entrate < nazionale[i].spese);

export default async function RegionalFiscalPage({ searchParams }: { searchParams: Promise<{ misura?: string | string[] }> }) {
  const measure = selectedMeasure((await searchParams).misura);
  const data = queryCptRegionalFiscal();
  type Row = typeof data.rows[number];
  const metricValue = (row: Row, kind: "revenue" | "expenditure" | "balance"): number | null => {
    if (measure === "totale") return row[`${kind}Cents`];
    if (measure === "per-km2") return row[`${kind}PerSquareKmCents`];
    return row[`${kind}PerCapitaCents`];
  };
  const rows = [...data.rows].sort((left, right) => {
    const leftValue = metricValue(left, "balance");
    const rightValue = metricValue(right, "balance");
    if (leftValue === null) return rightValue === null ? left.region.localeCompare(right.region, "it-IT") : 1;
    if (rightValue === null) return -1;
    return rightValue - leftValue || left.region.localeCompare(right.region, "it-IT");
  });
  const scrivi = (value: number) => (measure === "totale" ? miliardi(value) : `${numero(value / 100)} €`);
  const formatMetric = (value: number | null) => (value === null ? "Non disponibile" : scrivi(value));
  const formatBalance = (value: number | null) => (value === null ? "Non disponibile" : segno(value, scrivi(Math.abs(value))));
  const measureLabel = measure === "totale" ? "totale" : measure === "per-km2" ? "per km²" : "per abitante";
  const presenti = (values: (number | null)[]) => values.filter((v): v is number => v !== null).map(Math.abs);
  const maxBalance = Math.max(...presenti(rows.map((r) => metricValue(r, "balance"))), 1);
  const maxFlow = Math.max(...presenti(rows.flatMap((r) => [metricValue(r, "revenue"), metricValue(r, "expenditure")])), 1);
  const italia = nazionale.at(-1)!;
  const saldo = italia.entrate - italia.spese;
  const positive = data.rows.filter((r) => r.balanceCents > 0).length;

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Entrate e spese pubbliche, regione per regione</h1>
        <p>Quanto gli enti pubblici incassano e quanto spendono in ogni regione. I dati arrivano al {data.year} e contano lo Stato, l&apos;INPS, le Regioni, i Comuni e gli altri enti.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Entrate {data.year}</dt><dd>{miliardi(italia.entrate)}</dd><span className="stat-note">in tutta Italia</span></div>
        <div><dt>Spese {data.year}</dt><dd>{miliardi(italia.spese)}</dd><span className="stat-note">in tutta Italia</span></div>
        <div><dt>Differenza</dt><dd>{segno(saldo, miliardi(Math.abs(saldo)))}</dd><span className="stat-note">entrate meno spese</span></div>
        <div><dt>Entrate sopra le spese</dt><dd>{positive} territori su {data.rows.length}</dd><span className="stat-note">Trento e Bolzano contate a parte</span></div>
      </dl>
      <Indice voci={[["saldo", "Differenza"], ["confronto", "Entrate e spese"], ["storia", `Dal ${anni[0]}`], ["metodo", "Fonti"]]} />

      <Sezione id="saldo" titolo="Dove si incassa più di quanto si spende">
        <p>La differenza è uguale alle entrate raccolte in una regione meno le spese fatte nella stessa regione.</p>
        <nav className={styles.metricSelector} aria-label="Unità degli importi">
          {MISURE.map(([value, label]) => (
            <Link prefetch={false} scroll={false} key={value} href={`/territori/fisco?misura=${value}`} aria-current={measure === value ? "page" : undefined}>{label}</Link>
          ))}
        </nav>
        <ul className={dossier.legenda}>
          <li><i className={styles.positiveSwatch} />Entrate più alte</li>
          <li><i className={styles.negativeSwatch} />Spese più alte</li>
        </ul>
        <ol className={styles.balanceChart} aria-label={`Territori ordinati per differenza ${measureLabel}`}>
          {rows.map((row) => {
            const balance = metricValue(row, "balance");
            return (
              <li key={row.regionCode} id={`regione-${row.regionCode}`}>
                <span data-senza-stemma={!hasRegionalCrest(row.regionCode) || undefined}>{hasRegionalCrest(row.regionCode) && <RegionCrest regionCode={row.regionCode} decorative />}{nomeBreve(row.region)}</span>
                <span className={styles.axis} aria-hidden="true">
                  {balance !== null && <b className={balance >= 0 ? styles.positiveBar : styles.negativeBar} style={{ "--quota": Math.abs(balance) / maxBalance } as CSSProperties} />}
                </span>
                <strong>{formatBalance(balance)}</strong>
              </li>
            );
          })}
        </ol>
        <p className={dossier.nota}>{NOTE[measure]}</p>
      </Sezione>

      <Sezione id="confronto" titolo={`Entrate e spese ${measureLabel}`}>
        <ul className={dossier.legenda}>
          <li><i className={styles.entrate} />Entrate</li>
          <li><i className={styles.spese} />Spese</li>
        </ul>
        <ol className={styles.coppie} aria-label={`Entrate e spese ${measureLabel}`}>
          {rows.map((row) => (
            <li key={row.regionCode}>
              <span>{nomeBreve(row.region)}</span>
              <p>
                {(["revenue", "expenditure"] as const).map((kind) => {
                  const value = metricValue(row, kind);
                  return [
                    <i key={kind} aria-hidden="true"><b className={kind === "revenue" ? styles.entrate : styles.spese} style={{ width: `${(100 * (value ?? 0)) / maxFlow}%` }} /></i>,
                    <em key={`${kind}-n`} aria-label={`${kind === "revenue" ? "Entrate" : "Spese"} ${formatMetric(value)}`}>{formatMetric(value)}</em>,
                  ];
                })}
              </p>
            </li>
          ))}
        </ol>
        <details className="data-details">
          <summary>Tutti gli importi</summary>
          <div className="table-scroll" role="region" aria-label={`Entrate e spese per territorio, ${data.year}`} tabIndex={0}>
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Territorio</th>
                  <th scope="col" className="num">Entrate {measureLabel}</th>
                  <th scope="col" className="num">Spese {measureLabel}</th>
                  <th scope="col" className="num">Differenza {measureLabel}</th>
                  {measure !== "totale" && <><th scope="col" className="num">Entrate totali</th><th scope="col" className="num">Spese totali</th><th scope="col" className="num">Differenza totale</th></>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.regionCode}>
                    <th scope="row">{row.region}</th>
                    <td className="num">{formatMetric(metricValue(row, "revenue"))}</td>
                    <td className="num">{formatMetric(metricValue(row, "expenditure"))}</td>
                    <td className="num">{formatBalance(metricValue(row, "balance"))}</td>
                    {measure !== "totale" && <><td className="num">{miliardi(row.revenueCents)}</td><td className="num">{miliardi(row.expenditureCents)}</td><td className="num">{segno(row.balanceCents, miliardi(Math.abs(row.balanceCents)))}</td></>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="storia" titolo={`Dal ${anni[0]} al ${data.year}`}>
        <div className={dossier.due}>
          {(["entrate", "spese"] as const).map((k) => (
            <figure key={k}>
              <figcaption>{k === "entrate" ? "Entrate" : "Spese"} in tutta Italia</figcaption>
              <p className={dossier.cifra}>{miliardi(italia[k])}</p>
              <Colonne anni={anni} valori={nazionale.map((n) => n[k])} nome={k === "entrate" ? "Entrate" : "Spese"} formato={miliardi} />
            </figure>
          ))}
        </div>
        <p className={dossier.nota}>Nel {anni[0]} le entrate erano {miliardi(nazionale[0].entrate)} e le spese {miliardi(nazionale[0].spese)}. Gli importi non sono corretti per l&apos;aumento dei prezzi.</p>
        {inPerdita.length > 0 && <p>Le spese hanno superato le entrate {inPerdita.length === 1 ? "in un solo anno, il" : "in questi anni:"} {inPerdita.join(", ")}.</p>}
        <h3>La differenza in ogni territorio</h3>
        <ul className={styles.storie}>
          {data.rows.map((row) => <Storia key={row.regionCode} nome={nomeBreve(row.region)} valori={storia.get(row.regionCode)!} />)}
        </ul>
        <p className={dossier.nota}>Entrate meno spese, in totale. Ogni grafico ha la propria scala e la linea segna lo zero.</p>
        <RegionCrestAttribution />
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Sono i soldi incassati e pagati davvero nell&apos;anno. La differenza non misura le tasse pagate da una regione, la qualità dei servizi o quanto una regione dà alle altre: per il cosiddetto residuo fiscale servono altri calcoli.
        </p>
        <p>I valori per abitante ci sono solo per il {data.year}, con la popolazione di fine anno. La spesa del solo bilancio dello Stato è in <Link href="/spese/territoriale" prefetch={false}>Quanto spende lo Stato in ogni regione</Link>.</p>
        <Fonti
          aggiornato={data.provenance.observedAt}
          fonti={[
            { id: "catalogo", nome: "Conti Pubblici Territoriali", ente: "Dipartimento per le Politiche di Coesione e per il Sud", url: data.provenance.catalogUrl, periodo: "catalogo" },
            ...data.provenance.inputs.map((input) => ({
              id: input.kind,
              nome: input.kind === "revenue" ? "Entrate per regione" : input.kind === "expenditure" ? "Spese per regione" : "Popolazione per regione",
              ente: input.kind === "population" ? "ISTAT" : "Conti Pubblici Territoriali",
              url: input.resourceUrl,
              periodo: input.kind === "population" ? `31 dicembre ${data.year}` : `${anni[0]}-${data.year}`,
            })),
          ]}
        />
      </Sezione>
    </main>
  );
}

const NOTE: Readonly<Record<Measure, string>> = {
  "per-abitante": "Importi divisi per la popolazione ISTAT di fine anno.",
  "per-km2": "Importi divisi per la superficie dei Comuni di ogni territorio.",
  totale: "Importi totali: le regioni con più abitanti hanno numeri più grandi.",
};

/** Yearly differences around a zero line, on the territory's own scale. */
function Storia({ nome, valori }: Readonly<{ nome: string; valori: readonly number[] }>) {
  const su = Math.max(0, ...valori);
  const totale = su + Math.max(0, ...valori.map((v) => -v));
  const testo = (v: number) => segno(v, miliardi(Math.abs(v)));
  return (
    <li>
      <h4>{nome}</h4>
      <div role="img" aria-label={`${nome}: ${anni.map((y, i) => `${y} ${testo(valori[i])}`).join("; ")}`}>
        {valori.map((v, i) => (
          <span key={anni[i]} aria-hidden="true" title={`${anni[i]}: ${testo(v)}`}>
            <b className={v < 0 ? styles.negativeBar : styles.positiveBar} style={{ top: `${(100 * (su - Math.max(v, 0))) / totale}%`, height: `${(100 * Math.abs(v)) / totale}%` }} />
            <u style={{ top: `${(100 * su) / totale}%` }} />
          </span>
        ))}
      </div>
      <p aria-hidden="true"><span>{anni[0]}</span><span>{anni.at(-1)}</span></p>
    </li>
  );
}
