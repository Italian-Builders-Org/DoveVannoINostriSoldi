import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { numero, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { Andamento, conSegno, Righe, Tabella } from "@/components/economia/grafici";
import { getInflationView, ISTAT_CONSUMER_PRICE_2026_URL } from "@/lib/inflation";
import { getInflationHistory } from "@/lib/inflation-annual";
import { publicPageMetadata } from "@/lib/page-metadata";

import styles from "./inflazione.module.css";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/inflazione",
  title: "Inflazione in Italia: prezzi mese per mese, spese e confronto europeo",
  description:
    "Quanto aumentano i prezzi in Italia: l'inflazione mese per mese e anno per anno dal 1997, le voci di spesa che rincarano di più e il confronto con Unione europea e area euro.",
  alternates: { canonical: "/inflazione" },
});

const due = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const minuscola = (testo: string) => testo.charAt(0).toLowerCase() + testo.slice(1);
const NOMI_FONTI: Readonly<Record<string, string>> = {
  comparison: "Confronto con Unione europea e area euro",
  divisions: "Prezzi per voce di spesa",
  "italy-total": "Prezzi in Italia, mese per mese",
  weights: "Peso delle voci di spesa",
};

export default function InflationPage() {
  const view = getInflationView();
  const storia = getInflationHistory();
  const { latest, trend, comparison, divisionsByRate: voci, currentWeightYear } = view;
  const primo = trend[0];
  const recenti = trend.slice(-13);
  const picco = trend.reduce((m, r) => (r.annualRate > m.annualRate ? r : m));
  const annuali = storia.anni.filter((r) => r.tasso !== null);
  const ultimoAnno = storia.ultimo;
  const massimoVoci = Math.max(...voci.map((v) => Math.abs(v.annualRate))) || 1;
  const [piu, meno] = [voci[0], voci.at(-1)!];
  const ue = comparison.find((r) => r.geo === "EU27_2020")!;
  const { source } = view.metadata;

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto aumentano i prezzi</h1>
        <p>L&apos;inflazione in Italia mese per mese e anno per anno, le spese che rincarano di più e il confronto con il resto d&apos;Europa.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>Inflazione</dt><dd data-testid="hicp-annual-rate">{conSegno(latest.annualRate)}</dd><span className="stat-note">{latest.periodLabel}, su un anno prima{latest.estimated ? ", dato stimato" : ""}</span></div>
        <div><dt>Sul mese precedente</dt><dd>{conSegno(latest.monthlyRate)}</dd><span className="stat-note">{latest.periodLabel}</span></div>
        <div><dt>Unione europea</dt><dd>{conSegno(ue.annualRate)}</dd><span className="stat-note">{ue.periodLabel}, su un anno prima</span></div>
        <div><dt>Media del {ultimoAnno.anno}</dt><dd>{conSegno(ultimoAnno.tasso!)}</dd><span className="stat-note">sull&apos;anno prima</span></div>
      </dl>
      <Indice voci={[["mesi", "Mesi"], ["anni", "Anni"], ["voci", "Voci di spesa"], ["europa", "Europa"], ["metodo", "Fonti"]]} />

      <Sezione id="mesi" titolo="Gli ultimi mesi">
        <p>Di quanto sono cambiati i prezzi rispetto allo stesso mese dell&apos;anno prima.</p>
        <Andamento etichetta="Inflazione, ultimi tredici mesi" scrivi={conSegno} cifra={(n) => uno(n).replace("-", "−")} punti={recenti.map((r, i) => ({ id: r.period, nome: r.label, sotto: `${r.shortLabel.slice(0, 3)}${i === 0 || r.period.endsWith("-01") ? `\n${r.period.slice(0, 4)}` : ""}`, valore: r.annualRate }))} />
        <p className={dossier.nota}>Variazione percentuale su un anno prima.</p>
        <h3>Da {primo.label}</h3>
        <p>Il massimo è di {picco.label}: {conSegno(picco.annualRate)}. Fra {primo.label} e {latest.periodLabel} i prezzi sono saliti in tutto del {uno(100 * (latest.index / primo.index - 1))}%.</p>
        <Andamento cifre="mai" basso etichetta={`Inflazione da ${primo.label}`} scrivi={conSegno} punti={trend.map((r) => ({ id: r.period, nome: r.label, sotto: r.period.endsWith("-01") ? r.period.slice(0, 4) : undefined, valore: r.annualRate }))} />
        <Tabella
          titolo="Tutti i mesi" etichetta="Inflazione in Italia, mese per mese"
          colonne={["Mese", "Su un anno prima", "Sul mese precedente", "Indice dei prezzi, 2025 = 100"]}
          righe={trend.map((r) => [`${r.label}${r.estimated ? " (stima)" : ""}`, conSegno(r.annualRate), conSegno(r.monthlyRate), due.format(r.index)]).reverse()}
        />
      </Sezione>

      <Sezione id="anni" titolo={`Anno per anno dal ${annuali[0].anno}`}>
        <Andamento cifre="largo" etichetta="Inflazione media annua" scrivi={conSegno} cifra={(n) => uno(n).replace("-", "−")} punti={annuali.map((r) => ({ id: String(r.anno), nome: String(r.anno), sotto: r.anno % 5 === 0 ? String(r.anno) : undefined, valore: r.tasso }))} />
        <p className={dossier.nota}>Variazione percentuale dei prezzi medi dell&apos;anno su quelli dell&apos;anno prima.</p>
        <h3>Quanto costa ciò che costava 100 euro</h3>
        <p>Euro necessari nel {ultimoAnno.anno} per le stesse cose che in passato si compravano con 100 euro.</p>
        <Righe etichetta={`Euro del ${ultimoAnno.anno} equivalenti a 100 euro del passato`} righe={storia.cento.map((r) => ({ id: String(r.anno), nome: `100 € del ${r.anno}`, valore: r.euro, testo: `${numero(r.euro)} €` }))} />
        <Tabella
          titolo="Tutti gli anni" etichetta="Prezzi medi annui in Italia"
          colonne={["Anno", "Inflazione media", "Indice dei prezzi, 2025 = 100"]}
          righe={storia.anni.map((r) => [String(r.anno), r.tasso === null ? "primo anno della serie" : conSegno(r.tasso), uno(r.indice)]).reverse()}
        />
      </Sezione>

      <Sezione id="voci" titolo="Che cosa rincara di più">
        <p>
          A {latest.periodLabel} l&apos;aumento più alto riguarda {minuscola(piu.label)} ({conSegno(piu.annualRate)}), il più basso {minuscola(meno.label)} ({conSegno(meno.annualRate)}).
          Sotto ogni voce c&apos;è quanto pesa sulla spesa delle famiglie.
        </p>
        <ul className={dossier.barre}>
          {voci.map((v) => (
            <li key={v.code} data-voce={v.code}><span>{v.label}</span><strong>{conSegno(v.annualRate)}</strong><i><b data-segno={v.annualRate < 0 ? "meno" : undefined} className={styles.barra} style={{ width: `${(100 * Math.abs(v.annualRate)) / massimoVoci}%` }} /></i><small>{uno(v.weightPercent)}% della spesa</small></li>
          ))}
        </ul>
        <p className={dossier.nota}>Variazione su un anno prima. Il peso è quello usato per il {currentWeightYear}.</p>
        <Tabella
          titolo="Tutte le voci" etichetta="Voci di spesa: variazione dei prezzi e peso"
          colonne={["Voce di spesa", "Su un anno prima", `Peso nel ${currentWeightYear}`]}
          righe={view.divisions.map((v) => [v.label, conSegno(v.annualRate), `${due.format(v.weightPercent)}%`])}
        />
      </Sezione>

      <Sezione id="europa" titolo="Italia, area euro, Unione europea">
        <p>Inflazione di {comparison[0].periodLabel} su un anno prima, calcolata ovunque con lo stesso metodo.</p>
        <Righe etichetta={`Inflazione di ${comparison[0].periodLabel}`} righe={comparison.toSorted((a, b) => b.annualRate - a.annualRate).map((r) => ({ id: r.geo, nome: r.geo === "EU27_2020" ? "Unione europea" : r.geo === "EA21" ? "Area euro" : r.label, valore: r.annualRate, testo: conSegno(r.annualRate), scelto: r.geo === "IT" }))} />
        <p className={dossier.nota}>I dati dell&apos;area euro e dell&apos;Unione europea comprendono l&apos;Italia.</p>
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <dl className={dossier.glossario}>
          <div><dt>Indice dei prezzi</dt><dd>Riassume in un numero i prezzi di beni e servizi acquistati dalle famiglie. La media del 2025 vale 100.</dd></div>
          <div><dt>Variazione su un anno prima</dt><dd>Confronta un mese con lo stesso mese dell&apos;anno precedente. È il numero che di solito si chiama inflazione.</dd></div>
          <div><dt>Variazione sul mese prima</dt><dd>Risente di saldi, stagioni e tariffe, quindi può cambiare molto da un mese all&apos;altro.</dd></div>
          <div><dt>Altri indici italiani</dt><dd>Qui c&apos;è l&apos;indice europeo IPCA. L&apos;ISTAT pubblica anche NIC e FOI, con regole diverse: <a href={ISTAT_CONSUMER_PRICE_2026_URL}>le differenze</a>.</dd></div>
        </dl>
        <p>L&apos;inflazione durante i diversi governi è nella <Link href="/governi" prefetch={false}>pagella dei governi</Link>, la crescita dell&apos;economia è nella pagina <Link href="/pil" prefetch={false}>PIL</Link>.</p>
        <Fonti
          aggiornato={source.acquisition.checkedAt}
          fonti={[
            ...Object.entries(source.assets).map(([id, asset]) => ({ id, nome: NOMI_FONTI[id] ?? asset.datasetCode, ente: "Eurostat", url: id === "weights" ? source.weightsLandingUrl : source.landingUrl, periodo: id === "italy-total" ? `${primo.label} - ${latest.periodLabel}` : id === "weights" ? String(currentWeightYear) : latest.periodLabel })),
            { id: "annuale", nome: "Prezzi medi annui in Italia", ente: "Eurostat", url: storia.fonte.landingUrl, periodo: `${storia.anni[0].anno}-${ultimoAnno.anno}` },
          ]}
        />
      </Sezione>
    </main>
  );
}
