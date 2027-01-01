import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { euro, miliardi, uno } from "@/components/dossier/formato";
import { Fonti, Indice, Sezione } from "@/components/dossier/parti";
import { getGdpView } from "@/lib/gdp";
import { publicPageMetadata } from "@/lib/page-metadata";

import styles from "./pil.module.css";

// Static page: the data are read once, during the build. A visit reads nothing.
export const dynamic = "force-static";

export const metadata = publicPageMetadata({
  path: "/pil",
  title: "PIL italiano: crescita, composizione e confronto europeo",
  description:
    "Il PIL italiano dal 2015 a oggi: valore, crescita anno per anno e trimestre per trimestre, consumi, investimenti ed esportazioni, confronto con Francia, Germania e Spagna.",
  alternates: { canonical: "/pil" },
});

const ORDINALI = ["primo", "secondo", "terzo", "quarto"];
const trimestre = (periodo: string) => `${ORDINALI[Number(periodo.slice(6)) - 1]} trimestre ${periodo.slice(0, 4)}`;
const breve = (periodo: string) => `T${periodo.slice(6)}${periodo.endsWith("Q1") ? `\n${periodo.slice(0, 4)}` : ""}`;
/** The year is written once, under its first quarter. */
const soloAnno = (periodo: string) => (periodo.endsWith("Q1") ? periodo.slice(0, 4) : "");
const crescita = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${uno(Math.abs(n))}%`;
const cents = (millionEuro: number) => Math.round(millionEuro * 1e8);

type Punto = Readonly<{ id: string; nome: string; sotto: string; valore: number }>;

/** Growth columns around a zero line: falls hang below it. */
function Crescita({ punti, massimo, cifre = true, etichetta }: Readonly<{ punti: readonly Punto[]; massimo: Readonly<[number, number]>; cifre?: boolean; etichetta: string }>) {
  const [su, giu] = massimo;
  const totale = su + giu;
  return (
    <div className={styles.crescita} data-cifre={cifre || undefined} data-cali={giu > 0 || undefined} role="img" aria-label={`${etichetta}: ${punti.map((p) => `${p.nome} ${crescita(p.valore)}`).join("; ")}`}>
      {punti.map((p, i) => (
        <span key={p.id} title={`${p.nome}: ${crescita(p.valore)}`} aria-hidden="true">
          <i>
            <b data-segno={p.valore < 0 ? "meno" : "piu"} style={{ top: `${(100 * (su - Math.max(p.valore, 0))) / totale}%`, height: `${(100 * Math.abs(p.valore)) / totale}%` }} />
            <u style={{ top: `${(100 * su) / totale}%` }} />
            {cifre && <small style={p.valore < 0 ? { top: `${(100 * (su - p.valore)) / totale}%` } : { bottom: `${(100 * (giu + p.valore)) / totale}%` }}>{uno(p.valore).replace("-", "−")}</small>}
          </i>
          <em style={cifre ? undefined : { width: `${100 * Math.min(4, punti.length - i)}%` }}>{p.sotto}</em>
        </span>
      ))}
    </div>
  );
}

const estremi = (valori: readonly number[]): [number, number] => [Math.max(0, ...valori), Math.max(0, ...valori.map((v) => -v))];

export default function GdpPage() {
  const view = getGdpView();
  const { annual, latestAnnual, latestQuarter, quarterly } = view;
  const primo = annual[0];
  const massimo = Math.max(...annual.map((r) => r.nominalMillionEuro));
  // Shorter window than the full series: 2020 and 2021 would flatten every other quarter.
  const recenti = quarterly.slice(-14);
  const lungo = estremi(quarterly.map((r) => r.yoyGrowth));
  const paesi = view.peerSeries.map((p) => ({ ...p, serie: p.serie.filter((r) => r.period >= recenti[0].period) }));
  const scalaPaesi = estremi(paesi.flatMap((p) => p.serie.map((r) => r.yoyGrowth)));
  const fonti = Object.entries(view.metadata.source.assets);

  return (
    <main className={`shell page ${dossier.pagina}`}>
      <header className="page-intro">
        <h1>Quanto produce l&apos;Italia</h1>
        <p>Il prodotto interno lordo dal {primo.period} a oggi: quanto vale, quanto cresce, da che cosa è composto e come va negli altri grandi paesi dell&apos;euro.</p>
      </header>
      <dl className="stat-strip">
        <div><dt>PIL {latestAnnual.period}</dt><dd>{miliardi(cents(latestAnnual.nominalMillionEuro))}</dd><span className="stat-note">a prezzi correnti</span></div>
        <div><dt>Crescita {latestAnnual.period}</dt><dd>{crescita(latestAnnual.yoyGrowth)}</dd><span className="stat-note">al netto dell&apos;aumento dei prezzi</span></div>
        <div><dt>Ultimo trimestre</dt><dd data-testid="gdp-yoy">{crescita(latestQuarter.yoyGrowth)}</dd><span className="stat-note">{trimestre(latestQuarter.period)}, su un anno prima</span></div>
        <div><dt>Sul trimestre precedente</dt><dd>{crescita(latestQuarter.qoqGrowth)}</dd><span className="stat-note">{trimestre(latestQuarter.period)}</span></div>
      </dl>
      <Indice voci={[["valore", "Valore"], ["crescita", "Crescita"], ["trimestri", "Trimestri"], ["composizione", "Composizione"], ["europa", "Europa"], ["metodo", "Fonti"]]} />

      <Sezione id="valore" titolo={`Dal ${primo.period} al ${latestAnnual.period}`}>
        <p>
          Il PIL è passato da {miliardi(cents(primo.nominalMillionEuro))} a {miliardi(cents(latestAnnual.nominalMillionEuro))}, il {uno(100 * (latestAnnual.nominalMillionEuro / primo.nominalMillionEuro - 1))}% in più.
          Una parte dell&apos;aumento viene dai prezzi: al netto di questi la crescita è del {uno(100 * (latestAnnual.realMillionEuro / primo.realMillionEuro - 1))}%.
        </p>
        <div className={styles.livelli} role="img" aria-label={`PIL a prezzi correnti: ${annual.map((r) => `${r.period} ${miliardi(cents(r.nominalMillionEuro))}`).join("; ")}`}>
          {annual.map((r) => (
            <span key={r.period} aria-hidden="true"><small>{Math.round(r.nominalMillionEuro / 1000).toLocaleString("it-IT", { useGrouping: "always" })}</small><b style={{ height: `${(76 * r.nominalMillionEuro) / massimo}%` }} /><em>{r.period}</em></span>
          ))}
        </div>
        <p className={dossier.nota}>Miliardi di euro a prezzi correnti.</p>
      </Sezione>

      <Sezione id="crescita" titolo="La crescita anno per anno">
        <Crescita etichetta="Crescita annua del PIL" massimo={estremi(annual.map((r) => r.yoyGrowth))} punti={annual.map((r) => ({ id: r.period, nome: r.period, sotto: r.period, valore: r.yoyGrowth }))} />
        <p className={dossier.nota}>Variazione percentuale sull&apos;anno precedente, al netto dell&apos;aumento dei prezzi. Il calo del 2020 e il recupero del 2021 seguono la pandemia.</p>
        <details className="data-details">
          <summary>Tutti gli importi</summary>
          <div className="table-scroll" role="region" aria-label="PIL annuale dell'Italia" tabIndex={0}>
            <table className="table">
              <thead><tr><th scope="col">Anno</th><th scope="col" className="num">Prezzi correnti</th><th scope="col" className="num">Prezzi del 2020</th><th scope="col" className="num">Crescita</th></tr></thead>
              <tbody>
                {annual.map((r) => <tr key={r.period}><th scope="row">{r.period}</th><td className="num">{euro(cents(r.nominalMillionEuro))}</td><td className="num">{euro(cents(r.realMillionEuro))}</td><td className="num">{crescita(r.yoyGrowth)}</td></tr>).reverse()}
              </tbody>
            </table>
          </div>
        </details>
      </Sezione>

      <Sezione id="trimestri" titolo="Gli ultimi trimestri">
        <p>
          La crescita del {trimestre(latestQuarter.period)} è pari al {uno(latestQuarter.yoyGrowth)}% su un anno prima e al {uno(latestQuarter.qoqGrowth)}% sul trimestre precedente.
        </p>
        <Crescita etichetta="Crescita su un anno prima" massimo={estremi(recenti.map((r) => r.yoyGrowth))} punti={recenti.map((r) => ({ id: r.period, nome: trimestre(r.period), sotto: breve(r.period), valore: r.yoyGrowth }))} />
        <p className={dossier.nota}>Variazione percentuale sullo stesso trimestre dell&apos;anno precedente. T1 indica il primo trimestre.</p>
        <h3>Tutti i trimestri dal {quarterly[0].period.slice(0, 4)}</h3>
        <div className={styles.lunga}><Crescita cifre={false} etichetta="Crescita su un anno prima" massimo={lungo} punti={quarterly.map((r) => ({ id: r.period, nome: trimestre(r.period), sotto: soloAnno(r.period), valore: r.yoyGrowth }))} /></div>
        <p className={dossier.nota}>Il minimo è {crescita(-lungo[1])}, il massimo {crescita(lungo[0])}.</p>
      </Sezione>

      <Sezione id="composizione" titolo="Da che cosa è composto">
        <p>Su 100 euro di PIL nel {trimestre(latestQuarter.period)}. Le importazioni si sottraggono, perché sono beni e servizi prodotti altrove.</p>
        <ul className={dossier.barre}>
          {view.components.map((c) => (
            <li key={c.key}><span>{c.label}</span><strong>{uno(c.value)} €</strong><i><b data-voce={c.key} style={{ width: `${c.value}%` }} /></i><small>{c.note}</small></li>
          ))}
        </ul>
        <p className={dossier.nota}>Le voci non danno 100: mancano le scorte e altre voci minori. Esportazioni meno importazioni fa {uno(latestQuarter.netExportsShare)} euro.</p>
      </Sezione>

      <Sezione id="europa" titolo="Francia, Germania e Spagna">
        <p>Crescita su un anno prima, stessa scala per tutti. A fianco del paese c&apos;è il dato del {trimestre(latestQuarter.period)}.</p>
        <div className={styles.paesi}>
          {paesi.map((p) => (
            <figure key={p.geo} data-paese={p.geo}>
              <figcaption>{p.label}<strong>{crescita(p.serie.at(-1)!.yoyGrowth)}</strong></figcaption>
              <Crescita cifre={false} etichetta={p.label} massimo={scalaPaesi} punti={p.serie.map((r) => ({ id: r.period, nome: trimestre(r.period), sotto: soloAnno(r.period), valore: r.yoyGrowth }))} />
            </figure>
          ))}
        </div>
        {view.peers.some((p) => p.provisional) && <p className={dossier.nota}>Dato provvisorio per {view.peers.filter((p) => p.provisional).map((p) => p.label).join(" e ")}.</p>}
      </Sezione>

      <Sezione id="metodo" titolo="Come leggere i numeri">
        <p>
          Il PIL misura il valore dei beni e dei servizi prodotti in un paese. I trimestri sono corretti per la stagione e per i giorni lavorativi.
          I dati vengono rivisti nel tempo e una variazione, da sola, non dice da che cosa dipende.
        </p>
        <p>
          Altri indicatori: <Link href="/economia" prefetch={false}>economia</Link>, <Link href="/inflazione" prefetch={false}>inflazione</Link> e <Link href="/governi" prefetch={false}>pagella dei governi</Link>.
        </p>
        <Fonti
          aggiornato={view.metadata.source.acquisition.checkedAt}
          fonti={fonti.map(([id, asset]) => ({ id, nome: NOMI_FONTI[id] ?? asset.datasetCode, ente: "Eurostat", url: asset.url, periodo: asset.datasetCode }))}
        />
      </Sezione>
    </main>
  );
}

const NOMI_FONTI: Readonly<Record<string, string>> = {
  "italy-annual": "PIL annuale dell'Italia",
  "italy-components": "Composizione del PIL",
  "italy-growth": "Crescita trimestrale dell'Italia",
  "italy-levels": "PIL trimestrale dell'Italia",
  "peers-growth": "Crescita trimestrale nei quattro paesi",
};
