import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { buildComuniListRows, type TaxAggregate, type VoceTributo } from "@/lib/comuni-riscossione-contract";
import { ComuniRiscossioneUnavailableError, loadComuniRiscossione } from "@/lib/comuni-riscossione-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { ComuniRiscossioneList } from "./comuni-list";
import styles from "../dissesto/dissesto.module.css";
import { StudyNewsletterCta } from "@/components/study-newsletter-cta";

const PATH = "/comuni/riscossione";
const title = "IMU, TARI e multe: quanto riescono a riscuotere i Comuni";
const description =
  "Tassi di riscossione su accertamenti 2023-2025 da OpenBDAP per 7.894 Comuni, incrociati con Comuni in dissesto o riequilibrio secondo la Corte dei conti.";

export const metadata = publicPageMetadata({
  path: PATH,
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: { type: "article", title, description, url: `${PUBLIC_SITE_URL}${PATH}`, locale: "it_IT" },
});

export const dynamic = "force-dynamic";

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const pct = (value: number | null, digits = 1) =>
  value === null ? "n.d." : `${value.toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: digits })}%`;
const euro = (value: number | null) => (value === null ? "n.d." : `${integer.format(Math.round(value))} €`);
const miliardi = (value: number) => `${one.format(value / 1e9)} miliardi`;

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Comuni</p>
        <h1>Riscossione tributi locali</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo numeri.</p>
      </div>
    </main>
  );
}

function StatRow({ label, row }: { label: string; row: TaxAggregate }) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td className={styles.num}>{euro(row.accertato)}</td>
      <td className={styles.num}>{euro(row.riscossoComp)}</td>
      <td className={styles.num}>{euro(row.nonRiscossoComp)}</td>
      <td className={styles.num}>{pct(row.tassoCompPonderato)}</td>
      <td className={styles.num}>{pct(row.tassoCompMediano)}</td>
    </tr>
  );
}

function HistoryBars({
  years,
  byYear,
  voce,
}: {
  years: number[];
  byYear: Record<string, Record<VoceTributo, TaxAggregate>>;
  voce: VoceTributo;
}) {
  const rows = years.map((year) => byYear[String(year)]?.[voce]).filter((row): row is TaxAggregate => Boolean(row));
  const max = Math.max(...rows.map((row) => row.tassoCompPonderato ?? 0), 1);
  const label = voce === "totale3" ? "IMU + TARI + multe" : voce.toUpperCase();
  return (
    <figure className={styles.figure} aria-labelledby={`storico-${voce}`}>
      <figcaption id={`storico-${voce}`}>
        <strong>Tasso di riscossione ponderato nazionale · {label}</strong>
        <span>riscosso in conto competenza / accertato</span>
      </figcaption>
      <div className={styles.bars}>
        {years.map((year) => {
          const row = byYear[String(year)]?.[voce];
          const rate = row?.tassoCompPonderato ?? null;
          return (
            <div className={styles.barRow} key={year}>
              <span>{year}</span>
              <strong>{pct(rate)}</strong>
              <span className={styles.track} aria-hidden="true">
                <span className={styles.trackHigh} style={{ width: `${((rate ?? 0) / max) * 100}%` }} />
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

export default async function ComuniRiscossionePage() {
  let data;
  try {
    data = await loadComuniRiscossione();
  } catch (error) {
    if (error instanceof ComuniRiscossioneUnavailableError) return <Unavailable />;
    throw error;
  }

  const latest = data.nationalSummary.latest;
  const years = [...data.metadata.years].sort((a, b) => a - b);
  const crisis = data.crisisComparison.latest;
  const ord = crisis.ordinario;
  const rieq = crisis.riequilibrio;
  const diss = crisis.dissesto;
  const dissMissingShare = diss.comuniTotali ? (diss.rendicontoMancanti / diss.comuniTotali) * 100 : null;
  const ordMissingShare = ord.comuniTotali ? (ord.rendicontoMancanti / ord.comuniTotali) * 100 : null;

  const listRows = buildComuniListRows(data);
  const regions = [...new Set(listRows.map((row) => row.regione))].sort((a, b) => a.localeCompare(b, "it"));
  const macroAreas = [...new Set(listRows.map((row) => row.macroArea))].sort((a, b) => a.localeCompare(b, "it"));
  const fasce = [...new Set(listRows.map((row) => row.fasciaPop))].sort((a, b) => a.localeCompare(b, "it"));

  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>
          <Link href="/studi">Studi</Link> · OpenBDAP · rendiconti {years[0]}-{years.at(-1)}
        </p>
        <h1>
          Nel {data.nationalSummary.latestYear} i Comuni riscuotono il {pct(latest.totale3.tassoCompPonderato, 0)} di IMU, TARI e multe accertate
        </h1>
        <p className={styles.dek}>
          Dati da rendiconti ufficiali (MEF-RGS), stato di crisi da Corte dei conti al 31 dicembre 2025. Il tasso è riscosso in conto
          competenza diviso accertato: «n.d.» indica voce assente nel rendiconto, non zero.
        </p>
      </header>

      <section id="sintesi" className={styles.section} aria-labelledby="sintesi-title">
        <p className={styles.eyebrow}>Sintesi {data.nationalSummary.latestYear}</p>
        <h2 id="sintesi-title">Accertato, riscosso e credito non riscosso</h2>
        <dl className={styles.stats}>
          <div>
            <dt>Accertato (3 voci)</dt>
            <dd>{miliardi(latest.totale3.accertato)}</dd>
            <span>{integer.format(latest.totale3.comuniCount)} Comuni con dato</span>
          </div>
          <div>
            <dt>Riscosso in competenza</dt>
            <dd>{miliardi(latest.totale3.riscossoComp)}</dd>
            <span>tasso ponderato {pct(latest.totale3.tassoCompPonderato)}</span>
          </div>
          <div>
            <dt>Non riscosso in competenza</dt>
            <dd>{miliardi(latest.totale3.nonRiscossoComp)}</dd>
            <span>residuo di competenza a parte</span>
          </div>
          <div>
            <dt>Mediana nazionale</dt>
            <dd>{pct(latest.totale3.tassoCompMediano)}</dd>
            <span>sui Comuni con tutte e tre le voci</span>
          </div>
        </dl>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="nazionale-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.signalTable}`}>
            <caption id="nazionale-tabella">Rendiconto nazionale aggregato, anno {data.nationalSummary.latestYear}</caption>
            <thead>
              <tr>
                <th scope="col">Voce</th>
                <th scope="col" className={styles.num}>Accertato</th>
                <th scope="col" className={styles.num}>Riscosso competenza</th>
                <th scope="col" className={styles.num}>Non riscosso competenza</th>
                <th scope="col" className={styles.num}>Tasso ponderato</th>
                <th scope="col" className={styles.num}>Tasso mediano</th>
              </tr>
            </thead>
            <tbody>
              <StatRow label="IMU" row={latest.imu} />
              <StatRow label="TARI" row={latest.tari} />
              <StatRow label="Multe Codice della strada" row={latest.multe} />
              <StatRow label="Totale 3 voci" row={latest.totale3} />
            </tbody>
          </table>
        </div>
        <HistoryBars years={years} byYear={data.nationalSummary.byYear} voce="totale3" />
        <details className={styles.details}>
          <summary>Serie storica per singola voce</summary>
          <HistoryBars years={years} byYear={data.nationalSummary.byYear} voce="imu" />
          <HistoryBars years={years} byYear={data.nationalSummary.byYear} voce="tari" />
          <HistoryBars years={years} byYear={data.nationalSummary.byYear} voce="multe" />
        </details>
      </section>

      <section id="crisi" className={styles.section} aria-labelledby="crisi-title">
        <p className={styles.eyebrow}>Dissesto e riequilibrio</p>
        <h2 id="crisi-title">La riscossione peggiora dove la cassa è in crisi, ma manca il rendiconto per molti Comuni in dissesto</h2>
        <div className={styles.prose}>
          <p>
            Nel {data.crisisComparison.latestYear} i Comuni in <strong>dissesto</strong> riscuotono il {pct(diss.totale3.tassoCompPonderato)}{" "}
            del loro accertato sulle tre voci, contro il {pct(ord.totale3.tassoCompPonderato)} degli ordinari. Sulle multe il divario è ancora
            più ampio ({pct(diss.multe.tassoCompPonderato)} contro {pct(ord.multe.tassoCompPonderato)}).
          </p>
          <p>
            Per il {pct(dissMissingShare, 0)} dei Comuni in dissesto ({integer.format(diss.rendicontoMancanti)} su {integer.format(diss.comuniTotali)})
            non risulta il rendiconto BDAP {data.nationalSummary.latestYear}, contro l&apos;{pct(ordMissingShare, 1)} degli ordinari (
            {integer.format(ord.rendicontoMancanti)} su {integer.format(ord.comuniTotali)}). Senza rendiconto non mostriamo percentuali nel
            dettaglio Comune per Comune.
          </p>
        </div>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="crisi-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.signalTable}`}>
            <caption id="crisi-tabella">Confronto per stato di crisi finanziaria (Corte dei conti)</caption>
            <thead>
              <tr>
                <th scope="col">Stato</th>
                <th scope="col" className={styles.num}>Comuni</th>
                <th scope="col" className={styles.num}>Senza rendiconto</th>
                <th scope="col" className={styles.num}>IMU ponderato</th>
                <th scope="col" className={styles.num}>TARI ponderato</th>
                <th scope="col" className={styles.num}>Multe ponderato</th>
                <th scope="col" className={styles.num}>Totale 3 voci</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ["Ordinario", ord],
                  ["Riequilibrio", rieq],
                  ["Dissesto", diss],
                ] as const
              ).map(([label, block]) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td className={styles.num}>{integer.format(block.comuniTotali)}</td>
                  <td className={styles.num}>
                    {integer.format(block.rendicontoMancanti)} ({pct((block.rendicontoMancanti / block.comuniTotali) * 100, 0)})
                  </td>
                  <td className={styles.num}>{pct(block.imu.tassoCompPonderato)}</td>
                  <td className={styles.num}>{pct(block.tari.tassoCompPonderato)}</td>
                  <td className={styles.num}>{pct(block.multe.tassoCompPonderato)}</td>
                  <td className={styles.num}>{pct(block.totale3.tassoCompPonderato)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={styles.note}>
          Lo stato di crisi viene dall&apos;elenco ufficiale Corte dei conti usato anche nello{" "}
          <Link href="/comuni/dissesto" prefetch={false}>studio dissesto e riequilibrio</Link>. Correlazione descrittiva, non una previsione.
        </p>
        <details className={styles.details}>
          <summary>Controllo per macro-area e fascia demografica (TARI ponderata)</summary>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="macro-controllo" tabIndex={0}>
            <table className={`${styles.table} ${styles.areaTable}`}>
              <caption id="macro-controllo">Stessa macro-area: ordinari vs in dissesto o riequilibrio</caption>
              <thead>
                <tr>
                  <th scope="col">Macro-area</th>
                  <th scope="col" className={styles.num}>TARI ordinari</th>
                  <th scope="col" className={styles.num}>TARI in dissesto</th>
                  <th scope="col" className={styles.num}>TARI in riequilibrio</th>
                </tr>
              </thead>
              <tbody>
                {data.crisisComparison.controlledByMacroArea.map((row) => (
                  <tr key={row.gruppo}>
                    <th scope="row">{row.gruppo}</th>
                    <td className={styles.num}>{pct(row.stati.ordinario.tari.tassoCompPonderato)}</td>
                    <td className={styles.num}>{pct(row.stati.dissesto.tari.tassoCompPonderato)}</td>
                    <td className={styles.num}>{pct(row.stati.riequilibrio.tari.tassoCompPonderato)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="fascia-controllo" tabIndex={0}>
            <table className={`${styles.table} ${styles.areaTable}`}>
              <caption id="fascia-controllo">Stessa fascia demografica</caption>
              <thead>
                <tr>
                  <th scope="col">Fascia abitanti</th>
                  <th scope="col" className={styles.num}>TARI ordinari</th>
                  <th scope="col" className={styles.num}>TARI in dissesto</th>
                  <th scope="col" className={styles.num}>TARI in riequilibrio</th>
                </tr>
              </thead>
              <tbody>
                {data.crisisComparison.controlledByPopulationBand.map((row) => (
                  <tr key={row.gruppo}>
                    <th scope="row">{row.gruppo}</th>
                    <td className={styles.num}>{pct(row.stati.ordinario.tari.tassoCompPonderato)}</td>
                    <td className={styles.num}>{pct(row.stati.dissesto.tari.tassoCompPonderato)}</td>
                    <td className={styles.num}>{pct(row.stati.riequilibrio.tari.tassoCompPonderato)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section id="territorio" className={styles.section} aria-labelledby="territorio-title">
        <p className={styles.eyebrow}>Distribuzione</p>
        <h2 id="territorio-title">Dove cambia il tasso di riscossione</h2>
        <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby="regioni-tabella" tabIndex={0}>
          <table className={`${styles.table} ${styles.regionTable}`}>
            <caption id="regioni-tabella">Tasso ponderato {data.breakdowns.latestYear} per Regione (totale 3 voci)</caption>
            <thead>
              <tr>
                <th scope="col">Regione</th>
                <th scope="col" className={styles.num}>Comuni</th>
                <th scope="col" className={styles.num}>In crisi</th>
                <th scope="col" className={styles.num}>Tasso totale</th>
                <th scope="col" className={styles.num}>TARI</th>
              </tr>
            </thead>
            <tbody>
              {[...data.breakdowns.byRegion]
                .map((row) => {
                  const totale = row.totale3 as TaxAggregate | undefined;
                  const tari = row.tari as TaxAggregate | undefined;
                  return {
                    regione: String(row.regione ?? row.regioneCodice ?? ""),
                    comuni: Number(row.comuniTotali ?? 0),
                    crisi: Number(row.comuniInCrisi ?? 0),
                    tasso: totale?.tassoCompPonderato ?? null,
                    tari: tari?.tassoCompPonderato ?? null,
                  };
                })
                .sort((a, b) => (b.tasso ?? -1) - (a.tasso ?? -1))
                .map((row) => (
                  <tr key={row.regione}>
                    <th scope="row">{row.regione}</th>
                    <td className={styles.num}>{integer.format(row.comuni)}</td>
                    <td className={styles.num}>{integer.format(row.crisi)}</td>
                    <td className={styles.num}>{pct(row.tasso)}</td>
                    <td className={styles.num}>{pct(row.tari)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      <section id="cerca" className={styles.section} aria-labelledby="cerca-title">
        <p className={styles.eyebrow}>Dettaglio Comune per Comune</p>
        <h2 id="cerca-title">Cerca tra tutti i {integer.format(data.metadata.totalComuni)} Comuni</h2>
        <ComuniRiscossioneList rows={listRows} regions={regions} macroAreas={macroAreas} fasce={fasce} />
      </section>

      <section id="metodo" className={styles.section} aria-labelledby="metodo-title">
        <p className={styles.eyebrow}>Metodo e limiti</p>
        <h2 id="metodo-title">Come leggere i dati</h2>
        <div className={styles.prose}>
          <p>{data.metadata.methodology}</p>
          <ul>
            <li>
              Fonti ufficiali: rendiconti Comuni su OpenBDAP (MEF-RGS), aggiornati al 15 dicembre 2026 per gli anni {years.join(", ")};
              stato di crisi da Corte dei conti (Delib. 15/SEZAUT/2026/FRG, dati al 31/12/2025); popolazione ISTAT.
            </li>
            <li>
              IMU, TARI e multe sono le voci Titolo I e sanzioni che pubblichiamo in modo omogeneo; in Trentino-Alto Adige alcune voci IMU/TARI
              restano «n.d.» per disciplina autonomica (IMIS/IMI, TARIP).
            </li>
            <li>
              Due Comuni hanno un tasso di riscossione IMU o TARI sopra il 100% nel 2024 (revisioni contabili o conguagli): li segnaliamo senza
              correggere il dato.
            </li>
            {data.anomalies.map((row) => (
              <li key={`${row.istat}-${row.voce}-${row.anno}`}>
                {row.nome} ({row.regione}), {row.voce.toUpperCase()} {row.anno}: tasso {pct(row.tassoComp)} su accertato{" "}
                {euro(row.accertato)}.
              </li>
            ))}
          </ul>
        </div>
        <h3 className={styles.subtitle}>Fonti</h3>
        <ul className={styles.sources}>
          {data.metadata.sources.map((source) => (
            <li key={source.id}>
              <a href={source.url} target="_blank" rel="noreferrer">{source.label}</a> · {source.owner} · {source.license}
            </li>
          ))}
        </ul>
        <p className={styles.note}>
          Versione {data.version} dello studio. Anche lo{" "}
          <Link href="/comuni/dissesto" prefetch={false}>studio su dissesto e riequilibrio</Link> usa lo stesso elenco Corte dei conti.
        </p>
      </section>
      <StudyNewsletterCta />
    </main>
  );
}