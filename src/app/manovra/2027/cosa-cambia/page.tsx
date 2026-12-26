import Link from "next/link";

import { Analisi, bn, carica, fonte, importo, metadati, milioni, PAROLE, pulito } from "../parti";
import { cambiamenti, confronto2026, mld, missione, pdfPage, programma, segno } from "@/lib/manovra-triennio";
import { Diverge, Unavailable } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";

const PATH = "/manovra/2027/cosa-cambia";
const title = "Manovra 2027: dove si mette di più, dove di meno";
export const metadata = metadati(PATH, title, "Che cosa cambia nel bilancio dello Stato: il 2027 a confronto con il 2026, missione per missione e per tipo di spesa, e le modifiche della Camera al testo del Governo.");

// One verified snapshot per instance, read at request time.
export const dynamic = "force-dynamic";

/** Economic categories in everyday words. */
const TIPI: Record<string, string> = {
  "TRASFERIMENTI CORRENTI AD AMMINISTRAZIONI PUBBLICHE": "Soldi a INPS, Regioni, Comuni e altri enti", "CONTRIBUTI AGLI INVESTIMENTI AD IMPRESE": "Investimenti delle imprese e bonus edilizi",
  "FONDI DA RIPARTIRE DI PARTE CORRENTE": "Riserve per le spese di ogni giorno", "INTERESSI PASSIVI E ALTRI ONERI FINANZIARI": "Interessi sul debito", "REDDITI DA LAVORO DIPENDENTE": "Stipendi",
  "INVESTIMENTI FISSI LORDI E ACQUISTI DI TERRENI": "Opere e acquisti dello Stato", "RIMBORSI E POSTE CORRETTIVE DELLE ENTRATE": "Rimborsi fiscali e vincite",
  "CONTRIBUTI AGLI INVESTIMENTI AD AMMINISTRAZIONI PUBBLICHE": "Opere di Regioni, Comuni e altri enti", "RISORSE PROPRIE UE": "Contributo all’Unione europea", "CONSUMI INTERMEDI": "Acquisti di beni e servizi",
  "FONDI DA RIPARTIRE IN CONTO CAPITALE": "Riserve per gli investimenti",
};

export default async function CosaCambiaPage() {
  const data = await carica();
  if (!data) return <Unavailable title={title} />;
  const { camera, governo } = data.totali;
  const last = data.anno2026;
  const rows = confronto2026(data);
  const up = rows.filter((r) => r.delta > 0), down = rows.filter((r) => r.delta < 0);
  const row = (code: number) => rows.find((r) => r.id === String(code))!;
  const types = data.categorieSpese
    .flatMap((r, i) => { const pair = last.categorieSpese[i]; return pair ? [{ id: `${r.titolo}-${i}`, label: TIPI[r.label.toUpperCase()] ?? maiuscola(r.label), ufficiale: TIPI[r.label.toUpperCase()] ? `${maiuscola(r.label)} · ` : "", prima: pair[0], ora: r.v[0], euro: r.v[0] - pair[0] }] : []; })
    .sort((a, b) => Math.abs(b.euro) - Math.abs(a.euro));
  const changes = cambiamenti(data, 10);
  const superbonus = programma(data, "11.9").azioni.find((a) => /efficienza energetica/iu.test(a.label))!;
  const bridge = missione(data, 14).programmi.flatMap((x) => x.azioni).find((a) => /ponte sullo stretto/iu.test(a.label))!;
  const firms = row(11), transport = row(13), school = row(22), defence = row(5), social = row(24), local = row(3), reserve = row(33);

  return (
    <Analisi data={data} path={PATH} titolo={title} fonti={["nota", "governo", "bilancio2026", "dossier"]}
      note={<p>Confrontiamo due leggi di bilancio, cioè le previsioni di inizio anno. Un fondo può passare da una missione all&apos;altra: la differenza dice quanto è cresciuta la voce, non sempre quanto è stato aggiunto o tagliato da una nuova decisione.</p>}
      intro={<>Rispetto alla legge di bilancio 2026 la spesa sale di {mld(camera.speseFinali[0] - last.speseFinali[0])} miliardi. {up.length} missioni su {rows.length} crescono, {down.length} calano.</>}>
      <section className={styles.section} id="2026" aria-labelledby="anno-title">
        <p className={styles.eyebrow}>2027 e 2026 a confronto</p>
        <h2 id="anno-title">Più soldi a Regioni, trasporti e scuola. Meno alle imprese</h2>
        <div className={styles.columns}>
          <section aria-labelledby="piu-title"><h3 id="piu-title">Dove si mette di più</h3>
            <Diverge label="Le dieci missioni che crescono di più" rows={up.slice(0, 10).map((r) => ({ id: r.id, label: r.label, euro: r.delta, detail: `da ${importo(r.prima)} a ${importo(r.ora)}` }))} />
          </section>
          <section aria-labelledby="meno-title"><h3 id="meno-title">Dove si mette di meno</h3>
            <Diverge label="Le missioni che calano" rows={down.map((r) => ({ id: r.id, label: r.label, euro: r.delta, detail: `da ${importo(r.prima)} a ${importo(r.ora)}` }))} />
          </section>
        </div>
      </section>

      <section className={styles.section} id="previsto" aria-labelledby="previsto-title">
        <p className={styles.eyebrow}>Tagli nuovi e tagli già scritti</p>
        <h2 id="previsto-title">Una parte era già decisa un anno fa</h2>
        <p className={styles.prose}>
          La legge di bilancio 2026 conteneva già una previsione per il 2027. Il calo di {bn(Math.abs(firms.delta))} delle imprese era già interamente previsto: un anno fa se ne stimava uno ancora più ampio, {bn(firms.prima - firms.previsto)} in meno sul 2026. La nuova manovra ne rimette {bn(firms.nuovo)}.
          Anche l&apos;aumento dei trasporti era previsto: ora la cifra è più bassa di {bn(Math.abs(transport.nuovo))}. Sono invece cresciute rispetto alla previsione le Regioni e i Comuni ({segno(local.nuovo, bn(local.nuovo))}), la scuola ({segno(school.nuovo, bn(school.nuovo))}), il sociale ({segno(social.nuovo, bn(social.nuovo))}) e la difesa ({segno(defence.nuovo, bn(defence.nuovo))}).
        </p>
        <p className={styles.prose}>Le riserve da assegnare durante l&apos;anno valgono {bn(reserve.ora)}, {bn(Math.abs(reserve.nuovo))} meno della previsione. Quando lo Stato le usa, passano alle altre missioni.</p>
        <div className={styles.tableScroll} role="region" aria-label="Tutte le missioni a confronto" tabIndex={0}>
          <table className={`${styles.table} ${styles.confronto}`}>
            <caption>Le 34 missioni, milioni di euro</caption>
            <thead><tr><th scope="col">Missione</th><th scope="col" className={styles.num}>2026</th><th scope="col" className={styles.num}>2027 previsto un anno fa</th><th scope="col" className={styles.num}>2027 ora</th><th scope="col" className={styles.num}>Sul 2026</th><th scope="col" className={styles.num}>Sulla previsione</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}><th scope="row">{r.label}<small>{pulito(r.ufficiale)}</small></th><td className={styles.num} data-label="2026">{milioni(r.prima)}</td><td className={styles.num} data-label="Previsto">{milioni(r.previsto)}</td><td className={styles.num} data-label="Ora"><a href={pdfPage(data, "nota", r.page)} target="_blank" rel="noreferrer" aria-label={`${milioni(r.ora)}, pagina ${r.page} della nota di variazioni`}>{milioni(r.ora)}</a></td><td className={styles.num} data-label="Sul 2026">{segno(r.delta, milioni(r.delta))}</td><td className={styles.num} data-label="Sulla previsione">{segno(r.nuovo, milioni(r.nuovo))}</td></tr>
              ))}
              <tr><th scope="row">Spese finali</th><td className={styles.num} data-label="2026"><strong>{milioni(last.speseFinali[0])}</strong></td><td className={styles.num} data-label="Previsto"><strong>{milioni(last.speseFinali[1])}</strong></td><td className={styles.num} data-label="Ora"><strong>{milioni(camera.speseFinali[0])}</strong></td><td className={styles.num} data-label="Sul 2026"><strong>{segno(camera.speseFinali[0] - last.speseFinali[0], milioni(camera.speseFinali[0] - last.speseFinali[0]))}</strong></td><td className={styles.num} data-label="Sulla previsione"><strong>{segno(camera.speseFinali[0] - last.speseFinali[1], milioni(camera.speseFinali[0] - last.speseFinali[1]))}</strong></td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.section} id="tipo" aria-labelledby="tipo-title">
        <p className={styles.eyebrow}>Per tipo di spesa</p>
        <h2 id="tipo-title">Stipendi, trasferimenti, cantieri, interessi</h2>
        <p className={styles.prose}>La stessa differenza tra 2026 e 2027, divisa per il modo in cui i soldi vengono usati.</p>
        <Diverge label="Differenza 2027 e 2026 per tipo di spesa" rows={types.slice(0, 12).map((t) => ({ ...t, detail: `${t.ufficiale}da ${bn(t.prima)} a ${bn(t.ora)}` }))} />
      </section>

      <section className={styles.section} id="camera" aria-labelledby="camera-title">
        <p className={styles.eyebrow}>Governo e Parlamento</p>
        <h2 id="camera-title">Che cosa è cambiato alla Camera</h2>
        <p className={styles.prose}>
          La spesa del 2027 è salita di {bn(camera.speseFinali[0] - governo.speseFinali[0])}. Quasi tutto l&apos;aumento viene dal superbonus: il Governo voleva dividere in dieci anni
          le rate dei crediti del 2023, la Camera ha tolto la norma. Così {mld(superbonus.v[0] - superbonus.governo[0])} miliardi pesano tutti sul 2027, mentre nel 2028 e nel 2029 il conto scende di circa 2 miliardi l&apos;anno
          {" "}(<a href={`${fonte(data, "dossier").url}#page=22`} target="_blank" rel="noreferrer">dossier, p. 22</a>).
        </p>
        <Diverge label="Differenza 2027 tra il testo della Camera e quello del Governo" rows={changes.map((c) => ({
          id: c.id, label: PAROLE[c.id] ?? pulito(c.label), euro: c.delta[0],
          detail: <>{PAROLE[c.id] ? pulito(c.label) : c.contesto} · ora {bn(c.v[0])} · <a href={pdfPage(data, "nota", c.page)} target="_blank" rel="noreferrer">p. {c.page}</a></>,
        }))} />
        <p className={styles.prose}>
          Il Ponte sullo Stretto perde {milioni(bridge.governo[0] - bridge.v[0])} milioni nel 2027: ne restano {milioni(bridge.v[0])}, poi {milioni(bridge.v[1])} nel 2028 e {milioni(bridge.v[2])} nel 2029.
        </p>
      </section>
      <p className={styles.links}><Link href="/parlamento/emendamenti" prefetch={false}>Gli emendamenti presentati in Commissione</Link><Link href="/manovra/2027/testo-governo" prefetch={false}>Il testo del Governo di ottobre</Link><Link href="/studi/manovra-2027-2029#opzione-donna" prefetch={false}>Opzione donna: il voto della Camera</Link></p>
    </Analisi>
  );
}

/** The tables write the lines in capitals. */
function maiuscola(text: string) {
  const lower = pulito(text.toLowerCase());
  return lower.charAt(0).toUpperCase() + lower.slice(1).replace(/\bue\b/u, "UE");
}
