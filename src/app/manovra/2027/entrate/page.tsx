import { Analisi, bn, carica, diff, FiscoTable, Measures, importo, metadati, milioni } from "../parti";
import { categoria, mld, mln, nomeImposta, pdfPage, segno } from "@/lib/manovra-triennio";
import { ANNI, Bars, Colonne, Diverge, Unavailable } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";

const PATH = "/manovra/2027/entrate";
const title = "Da dove arrivano i soldi della manovra 2027";
export const metadata = metadati(PATH, title, "Le entrate dello Stato nel 2027 imposta per imposta: IRPEF, IVA, IRES, accise, giochi. Il confronto con il 2026, i contributi all’INPS e le tasse che cambiano, comma per comma.");

// One verified snapshot per instance, read at request time.
export const dynamic = "force-dynamic";

const FISCO = [["meno", "Chi paga di meno"], ["piu", "Chi paga di più"], ["regole", "Regole nuove e sanatorie"], ["tolte", "Proposte del Governo cancellate dalla Camera"]] as const;

export default async function EntratePage() {
  const data = await carica();
  if (!data) return <Unavailable title={title} />;
  const { camera } = data.totali;
  const last = data.anno2026;
  const taxes = data.imposte.map((t) => ({ ...t, nome: nomeImposta(t), prima: last.imposte[t.id][0], delta: t.camera[0] - last.imposte[t.id][0] })).sort((a, b) => b.camera[0] - a.camera[0]);
  const tax = (id: string) => taxes.find((r) => r.id === id)!;
  const totalTaxes = taxes.reduce((a, t) => a + t.camera[0], 0);
  const top = taxes.slice(0, 4);
  const others = categoria(data, "TOTALE ENTRATE FINALI").v[0] - totalTaxes;
  const pa = (key: string) => data.contoPa.mln[key];
  const gap = [last.speseFinali[0] - last.entrateFinali[0], ...camera.speseFinali.map((v, i) => v - camera.entrateFinali[i])];
  const gapGoverno = data.totali.governo.speseFinali[0] - data.totali.governo.entrateFinali[0];

  return (
    <Analisi data={data} path={PATH} titolo={title} fonti={["nota", "governo", "testo", "dossier", "bilancio2026", "dpfp"]} note={<p>Le entrate sono previsioni di competenza. Quanto lo Stato incassa davvero si sa solo a consuntivo.</p>}
      intro={<>Lo Stato conta di incassare {mld(camera.entrateFinali[0])} miliardi nel 2027, {mld(camera.entrateFinali[0] - last.entrateFinali[0])} più della previsione per il 2026. {mld(totalTaxes)} arrivano dalle tasse.</>}>
      <section className={styles.section} id="imposte" aria-labelledby="imposte-title">
        <h2 id="imposte-title">Quattro imposte fanno {mln(Math.round((100 * top.reduce((a, t) => a + t.camera[0], 0)) / totalTaxes))} euro ogni 100 di tasse</h2>
        <Bars label="Entrate tributarie del 2027 per imposta" rows={[...taxes.slice(0, 10).map((t) => ({ id: t.id, label: t.nome, value: t.camera[0], text: bn(t.camera[0]), detail: `${bn(t.prima)} nel 2026` })),
          { id: "altre", label: "Altre sei imposte", value: taxes.slice(10).reduce((a, t) => a + t.camera[0], 0), text: bn(taxes.slice(10).reduce((a, t) => a + t.camera[0], 0)) },
          { id: "extra", label: "Entrate che non sono tasse", detail: "Multe, giochi del lotto, dividendi, contributi e rimborsi versati allo Stato", value: others, text: bn(others) }]} />
      </section>

      <section className={styles.section} id="tasse" aria-labelledby="tasse-title">
        <p className={styles.eyebrow}>Dal 2027</p>
        <h2 id="tasse-title">Chi paga di meno e chi paga di più</h2>
        <p className={styles.prose}>Con il nuovo scaglione IRPEF chi ha un reddito di almeno 55.000 euro risparmia al massimo 500 euro: il 10% di 5.000. Dove c&apos;è una stima degli incassi la riportiamo, altrimenti non la calcoliamo noi.</p>
        {FISCO.map(([gruppo, titolo]) => {
          const rows = data.fisco.filter((f) => f.gruppo === gruppo);
          return <section key={gruppo} id={`tasse-${gruppo}`} className={styles.fiscoGruppo} aria-labelledby={`tasse-${gruppo}-title`}><h3 id={`tasse-${gruppo}-title`}>{titolo}</h3><FiscoTable data={data} rows={rows} caption={`${rows.length} voci`} label={titolo} /></section>;
        })}
      </section>

      <section className={styles.section} id="differenze" aria-labelledby="differenze-title">
        <p className={styles.eyebrow}>2027 e 2026 a confronto</p>
        <h2 id="differenze-title">Quanto si prevede di incassare in più</h2>
        <p className={styles.prose}>Un incasso più alto non vuol dire per forza una tassa più alta: gli incassi crescono anche con i redditi e con i prezzi.</p>
        <Diverge label="Differenza tra 2027 e 2026 per imposta" rows={[...taxes].filter((t) => Math.abs(t.delta) >= 1e8).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).map((t) => ({ id: t.id, label: t.nome, euro: t.delta, detail: `da ${importo(t.prima)} a ${importo(t.camera[0])}` }))} />
      </section>

      <section className={styles.section} id="camera" aria-labelledby="camera-title">
        <p className={styles.eyebrow}>Governo e Camera</p>
        <h2 id="camera-title">Le tasse cambiate dal Parlamento</h2>
        <p className={styles.prose}>La Camera prevede {milioni(tax("1.1.12").camera[0] - tax("1.1.12").governo[0])} milioni di IRES in più rispetto al testo del Governo. Ha tolto i 3 punti in più chiesti a banche e assicurazioni e ha riscritto le regole su quali costi possono scalare dalle tasse (<a href={pdfPage(data, "dossier", 32)} target="_blank" rel="noreferrer">dossier, p. 32</a>). I documenti non dicono quanto vale ogni singola norma.</p>
        <div className={styles.tableScroll} role="region" aria-label="Imposte nei tre anni" tabIndex={0}>
          <table className={styles.table}>
            <caption>Le 16 imposte, milioni di euro</caption>
            <thead><tr><th scope="col">Imposta</th>{ANNI.map((y) => <th key={y} scope="col" className={styles.num}>{y}</th>)}<th scope="col" className={styles.num}>Dal Governo, 2027</th></tr></thead>
            <tbody>{taxes.map((t) => <tr key={t.id}><th scope="row">{t.nome}</th>{t.camera.map((v, i) => <td key={ANNI[i]} className={styles.num}>{milioni(v)}</td>)}<td className={styles.num}>{diff(t.camera, t.governo)}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      <section className={styles.section} id="misure" aria-labelledby="misure-title">
        <h2 id="misure-title">Bollo auto e giochi: che cosa dice la legge</h2>
        <Measures data={data} tema="entrate" caption="Misure sulle entrate" />
      </section>

      <section className={styles.section} id="contributi" aria-labelledby="contributi-title">
        <h2 id="contributi-title">I contributi per le pensioni</h2>
        <p className={styles.prose}>I contributi li incassa l&apos;INPS, non lo Stato. Nel 2027 sono previsti {mln(pa("contributi")[2] / 1000)} miliardi, contro {mln(pa("contributi")[1] / 1000)} nel 2026.</p>
        <Colonne label="Contributi sociali, tutta la pubblica amministrazione, miliardi di euro" anni={data.contoPa.anni} valori={pa("contributi").map((v) => v / 1000)} testo={(v) => mln(Math.round(v * 10) / 10)} />
        <p className={styles.note}>Miliardi di euro. Previsione di ottobre, prima della manovra (<a href={pdfPage(data, "dpfp", 52)} target="_blank" rel="noreferrer">dossier, p. 52</a>).</p>
      </section>

      <section className={styles.section} id="disavanzo" aria-labelledby="disavanzo-title">
        <h2 id="disavanzo-title">Quanto manca per pagare tutte le spese</h2>
        <p className={styles.prose}>Nel 2027 le spese superano le entrate di {mld(gap[1])} miliardi. Nella legge di bilancio 2026 la differenza era di {mld(gap[0])}: {segno(gap[1] - gap[0], bn(Math.abs(gap[1] - gap[0])))}. Si copre chiedendo soldi in prestito.</p>
        <p className={styles.prose}>Nel testo del Governo mancavano {mld(gapGoverno)} miliardi. La differenza viene quasi tutta dai crediti del superbonus: la Camera ha tolto la norma che li divideva in dieci anni, e nel 2027 costano 18,4 miliardi in più (<a href={pdfPage(data, "dossier", 22)} target="_blank" rel="noreferrer">dossier, p. 22</a>).</p>
        <Colonne label="Spese finali meno entrate finali, miliardi di euro" anni={[2026, ...ANNI]} valori={gap.map((v) => v / 1e9)} testo={(v) => mld(v * 1e9)} />
      </section>
    </Analisi>
  );
}
