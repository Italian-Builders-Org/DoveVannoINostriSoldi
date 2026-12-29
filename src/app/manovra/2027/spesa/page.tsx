import { Analisi, add, bn, carica, fonte, importo, metadati, pulito } from "../parti";
import { categoria, cento, confronto2026, mln, mld, pdfPage, rimborso, segno, spesaFinale } from "@/lib/manovra-triennio";
import { ANNI, Bars, Colonne, Unavailable } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";

const PATH = "/manovra/2027/spesa";
const title = "Come si divide la spesa della manovra 2027";
export const metadata = metadati(PATH, title, "Su 100 euro di spesa dello Stato nel 2027, dove vanno e chi li riceve. Le 34 missioni del bilancio con tutti i programmi, dal 2026 al 2029.");

// One verified snapshot per instance, read at request time.
export const dynamic = "force-dynamic";

export default async function SpesaPage() {
  const data = await carica();
  if (!data) return <Unavailable title={title} />;
  const { camera } = data.totali;
  const slices = cento(data);
  const cat = (label: string) => categoria(data, label);
  const pa = (key: string) => data.contoPa.mln[key][2];
  const interest = cat("Interessi passivi e altri oneri finanziari");
  const toPa = add(cat("Trasferimenti correnti ad amministrazioni pubbliche").v, cat("Contributi agli investimenti ad amministrazioni pubbliche").v);
  const toFirms = add(cat("Trasferimenti correnti a imprese").v, cat("Contributi agli investimenti ad imprese").v);
  const toFamilies = add(cat("Trasferimenti correnti a famiglie e istituzioni sociali private").v, cat("Contributi agli investimenti a famiglie e istituzioni sociali private").v);
  const receivers: [string, string, string, number][] = [
    ["pa", "Altri enti pubblici", "INPS, Regioni, Comuni, università, scuole", toPa[0]],
    ["personale", "Dipendenti dello Stato", "Stipendi e contributi, scuola e forze armate comprese", cat("Redditi da lavoro dipendente").v[0]],
    ["interessi", "Chi ha prestato soldi allo Stato", "Interessi e oneri sul debito", interest.v[0]],
    ["rimborsi", "Contribuenti e giocatori", "Rimborsi fiscali, vincite e altre restituzioni", cat("Rimborsi e poste correttive delle entrate").v[0]],
    ["imprese", "Imprese", "Aiuti, investimenti e crediti d’imposta, bonus edilizi compresi", toFirms[0]],
    ["ue", "Unione europea", "Risorse proprie versate al bilancio europeo", cat("Risorse proprie UE").v[0]],
    ["fornitori", "Fornitori e opere dello Stato", "Acquisti di beni e servizi, cantieri, armamenti", cat("Consumi intermedi").v[0] + cat("Investimenti fissi lordi e acquisti di terreni").v[0]],
    ["famiglie", "Famiglie e associazioni", "Somme pagate direttamente dallo Stato, senza passare dall’INPS", toFamilies[0]],
  ];
  receivers.sort((a, b) => b[3] - a[3]);
  const otherReceivers = camera.speseFinali[0] - receivers.reduce((a, r) => a + r[3], 0);
  const prima = new Map(confronto2026(data).map((r) => [Number(r.id), r]));
  const missions = [...data.missioni].sort((a, b) => prima.get(b.code)!.ora - prima.get(a.code)!.ora);

  return (
    <Analisi data={data} path={PATH} titolo={title} fonti={["nota", "bilancio2026", "dpfp"]} note={<p>Sono stanziamenti di competenza: quanto lo Stato può impegnare, non quanto ha già pagato. Il 2026 è la legge di bilancio approvata un anno fa, senza le variazioni decise dopo.</p>}
      intro={<>Nel 2027 lo Stato prevede di spendere {mld(camera.speseFinali[0])} miliardi, {mld(camera.speseFinali[0] - data.anno2026.speseFinali[0])} in più di quanto scritto nella legge di bilancio 2026. Ecco in quali settori vanno e chi li riceve.</>}>
      <section className={styles.section} id="anni" aria-labelledby="anni-title">
        <h2 id="anni-title">La spesa sale nel 2027, poi scende</h2>
        <Colonne label="Spese finali dello Stato, miliardi di euro" anni={[2026, ...ANNI]} valori={[data.anno2026.speseFinali[0], ...camera.speseFinali].map((v) => v / 1e9)} testo={(v) => mld(v * 1e9)} />
        <p className={styles.note}>Miliardi di euro, prestiti restituiti esclusi. Il 2028 e il 2029 sono previsioni: ogni anno una nuova legge di bilancio le cambia.</p>
      </section>
      <section className={styles.section} id="cento" aria-labelledby="cento-title">
        <p className={styles.eyebrow}>Il quadro</p>
        <h2 id="cento-title">Se lo Stato spendesse 100 euro</h2>
        <p className={styles.prose}>Ecco come si dividono le spese finali del 2027. I prestiti che lo Stato restituisce non ci sono, perché li ripaga con altri prestiti.</p>
        <Bars label="Spese finali 2027 su 100 euro" rows={slices.map((s) => ({ id: s.id, label: s.label, detail: `${s.detail} · ${bn(s.euro)}`, value: s.su100, text: `${s.su100.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} €` }))} />
        <p className={styles.note}>
          È il bilancio dello Stato. Le pensioni e la sanità costano di più, perché una parte è pagata dai contributi all&apos;INPS e dalle tasse regionali.
          Per tutta la pubblica amministrazione, prima della manovra, il 2027 vale {mln(pa("spese") / 1000)} miliardi: {mln(pa("pensioni") / 1000)} di pensioni e {mln(pa("sanita") / 1000)} di sanità
          {" "}(<a href={`${fonte(data, "dpfp").url}#page=52`} target="_blank" rel="noreferrer">dossier di ottobre, p. 52</a>).
        </p>
      </section>

      <section className={styles.section} id="a-chi" aria-labelledby="a-chi-title">
        <p className={styles.eyebrow}>I destinatari</p>
        <h2 id="a-chi-title">A chi vanno i soldi</h2>
        <p className={styles.prose}>Le stesse spese, divise per chi riceve il pagamento. Più di quattro euro su dieci passano ad altri enti pubblici, che poi pagano pensioni, ospedali e servizi.</p>
        <Bars label="Spese finali 2027 per destinatario" rows={[
          ...receivers.map(([id, label, detail, euro]) => ({ id, label, detail, value: euro, text: bn(euro) })),
          { id: "altro", label: "Altro", detail: "Fondi da assegnare, imposte, estero, altre uscite e partecipazioni", value: otherReceivers, text: bn(otherReceivers) },
        ]} />
      </section>

      <section className={styles.section} id="missioni" aria-labelledby="missioni-title">
        <h2 id="missioni-title">Tutte le 34 missioni, voce per voce</h2>
        <p className={styles.prose}>Una missione è un settore di spesa. Apri una riga per vedere i suoi programmi, in milioni di euro.</p>
        <div className={styles.missions}>
          {missions.map((mission) => {
            const row = prima.get(mission.code)!, loans = rimborso(mission);
            return (
              <details key={mission.code}>
                <summary><span>{row.label}<small>{importo(row.prima)} nel 2026, {segno(row.delta, importo(Math.abs(row.delta)))}</small></span><strong>{importo(row.ora)}</strong></summary>
                <div className={styles.tableScroll} role="region" aria-label={`Programmi: ${pulito(mission.label)}`} tabIndex={0}>
                  <table className={styles.table}>
                    <caption>Missione {mission.code}, {pulito(mission.label)}</caption>
                    <thead><tr><th scope="col">Programma</th>{ANNI.map((y) => <th key={y} scope="col" className={styles.num}>{y}</th>)}<th scope="col" className={styles.num}>Dal Governo, 2027</th></tr></thead>
                    <tbody>
                      {[...mission.programmi].sort((a, b) => b.v[0] - a.v[0]).map((x) => (
                        <tr key={x.code}><th scope="row">{pulito(x.label)}<small><a href={pdfPage(data, "nota", x.page)} target="_blank" rel="noreferrer">{x.code}, p. {x.page}</a></small></th>{x.v.map((v, i) => <td key={ANNI[i]} className={styles.num}>{mln(Math.round(v / 1e5) / 10)}</td>)}<td className={styles.num}>{segno(x.v[0] - x.governo[0], mln(Math.round(Math.abs(x.v[0] - x.governo[0]) / 1e5) / 10))}</td></tr>
                      ))}
                      {loans.some((v) => v > 0) && <tr data-prestiti=""><th scope="row">Prestiti restituiti<small>nei programmi ci sono, nel totale no ({mission.programmi.filter((x) => x.rimborsoPagina).map((x, i) => <span key={x.code}>{i > 0 && ", "}<a href={pdfPage(data, "nota", x.rimborsoPagina!)} target="_blank" rel="noreferrer">{x.code}, p. {x.rimborsoPagina}</a></span>)})</small></th>{loans.map((v, i) => <td key={ANNI[i]} className={styles.num}>{segno(-v, mln(Math.round(v / 1e5) / 10))}</td>)}<td className={styles.num}>0</td></tr>}
                      <tr><th scope="row">Totale</th>{spesaFinale(mission).map((v, i) => <td key={ANNI[i]} className={styles.num}><strong>{mln(Math.round(v / 1e5) / 10)}</strong></td>)}<td className={styles.num}>{segno(mission.v[0] - mission.governo[0], mln(Math.round(Math.abs(mission.v[0] - mission.governo[0]) / 1e5) / 10))}</td></tr>
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}
        </div>
      </section>
    </Analisi>
  );
}
