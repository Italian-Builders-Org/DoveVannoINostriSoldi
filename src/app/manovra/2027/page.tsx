import Link from "next/link";
import type { ReactNode } from "react";

import { FondoMap } from "@/app/studi/manovra-2027-2029/fondo-map";
import { ANNI, Bars, Colonne, Diverge, euroBreve, Unavailable } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";
import type { Manovra2027Snapshot } from "@/lib/manovra-2027";
import { loadManovra2027, Manovra2027UnavailableError } from "@/lib/manovra-2027-store";
import { MANOVRA_2027_PAGINE, MANOVRA_2027_PATH } from "@/lib/manovra-pagine";
import { loadPopolazione } from "@/lib/manovra-pro-capite-store";
import { ITALY_REGION_NAMES } from "@/lib/manovra-regioni";
import { biennio, cambiamenti, CATEGORIA_LABELS, categoria, cento, confronto2026, missione, mld, nomeImposta, programma, raggruppa, segno, spesaFinale, type Categoria } from "@/lib/manovra-triennio";

import { bn, carica, metadati, PAROLE, pulito, Stato } from "./parti";

const PATH = MANOVRA_2027_PATH;
const title = "Manovra 2027: dove vanno i soldi";
export const metadata = metadati(PATH, title, "La legge di bilancio 2027-2029 in una pagina: quanto spende e incassa lo Stato, dove mette di più e di meno, bonus, contributi, voci insolite e previsioni. Ogni parte ha la sua analisi completa.");

// Verified snapshots, one per instance, read at request time.
export const dynamic = "force-dynamic";

const N1 = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** One part of the budget: what it says in short on the left, the picture on the right, the full analysis one click away. */
function Parte({ id, href, titolo, numero, unita, testo, azione, children }: Readonly<{ id: string; href: string; titolo: string; numero: string; unita: string; testo: ReactNode; azione: string; children: ReactNode }>) {
  return (
    <section className={styles.theme} id={id} aria-labelledby={`${id}-title`}>
      <div className={styles.themeSide}>
        <h2 id={`${id}-title`}>{titolo}</h2>
        <p className={styles.big}><strong>{numero}</strong> {unita}</p>
        <p className={styles.note}>{testo}</p>
        <p><Link className="btn btn-secondary" href={href} prefetch={false}>{azione}</Link></p>
      </div>
      <div className={styles.themeBody}>{children}</div>
    </section>
  );
}

async function quadroMacro(): Promise<Manovra2027Snapshot | null> {
  try {
    return await loadManovra2027();
  } catch (error) {
    if (error instanceof Manovra2027UnavailableError) return null;
    throw error;
  }
}

export default async function Manovra2027Page() {
  const [data, quadro] = await Promise.all([carica(), quadroMacro()]);
  if (!data) return <Unavailable title={title} />;
  const { camera, governo } = data.totali;
  const last = data.anno2026;
  const slices = cento(data);
  const rows = confronto2026(data);
  const interest = categoria(data, "Interessi passivi e altri oneri finanziari");
  const taxes = [...data.imposte].sort((a, b) => b.camera[0] - a.camera[0]);
  const deficit = (i: number) => camera.speseFinali[i] - camera.entrateFinali[i];
  const more = rows.filter((r) => r.delta > 0).slice(0, 4), less = rows.filter((r) => r.delta < 0).slice(0, 3);
  const debt = quadro?.series.find((s) => s.id === "debitoPil")?.points;
  const growth = quadro?.series.find((s) => s.id === "crescitaProgrammatica")?.points;

  const assigned = data.beneficiari.reduce((a, b) => a + biennio(b), 0);
  const purposes = raggruppa(data.beneficiari, (b) => b.categoria);
  const orders = [...data.ordini].sort((a, b) => b.cent[0] + b.cent[1] - a.cent[0] - a.cent[1]);
  const byRegion = new Map(raggruppa(data.beneficiari, (b) => b.regione).map((g) => [g.key, g]));
  const regions = Object.entries(data.popolazione).map(([code, people]) => {
    const g = byRegion.get(code), euro = (g?.cent ?? 0) / 100;
    const overtime = data.sanitaRegioni.filter((r) => r.regione === code).reduce((a, r) => a + r.medici + r.comparto, 0);
    return { code, name: ITALY_REGION_NAMES[code], euro, perAbitante: euro / people, righe: g?.righe ?? 0, straordinari: overtime };
  });
  const changes = cambiamenti(data, 5);
  const m = (code: number) => spesaFinale(missione(data, code))[0];
  const temi: [string, string, number][] = [
    ["pensioni", "Pensioni", m(25)], ["sanita", "Sanità", programma(data, "3.6").v[0] + m(20)], ["scuola", "Scuola, università e ricerca", m(22) + m(23) + m(17)],
    ["difesa", "Difesa, sicurezza e giustizia", m(5) + m(7) + m(6)], ["investimenti", "Investimenti", categoria(data, "Investimenti fissi lordi e acquisti di terreni").v[0] + categoria(data, "Contributi agli investimenti ad amministrazioni pubbliche").v[0]],
    ["debito", "Interessi sul debito", interest.v[0]], ["territori", "Regioni e Comuni", m(3)],
  ];
  temi.sort((a, b) => b[2] - a[2]);
  const curiosity = data.curiosita.slice(0, 6);

  return (
    <main className={`shell ${styles.report}`}>
      <nav className={styles.breadcrumb} aria-label="Percorso"><Link href="/manovra" prefetch={false}>Manovra</Link> <span aria-hidden="true">/</span> <span>2027</span></nav>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Legge di bilancio 2027-2029 · {data.act.legge.id}</p>
        <h1>{title}</h1>
        <p className={styles.dek}>La manovra decide quanto lo Stato spende e incassa nei prossimi tre anni. Qui trovi il quadro completo, una parte alla volta. Da ognuna puoi aprire l&apos;analisi con tutti i numeri.</p>
        <Stato data={data} />
        <dl className={styles.stats}>
          <div><dt>Lo Stato spende nel 2027</dt><dd>{bn(camera.speseFinali[0])}</dd><span>{segno(1, bn(camera.speseFinali[0] - last.speseFinali[0]))} sulla legge di bilancio 2026</span></div>
          <div><dt>Lo Stato incassa</dt><dd>{bn(camera.entrateFinali[0])}</dd><span>{segno(1, bn(camera.entrateFinali[0] - last.entrateFinali[0]))} sulla legge di bilancio 2026</span></div>
          <div><dt>Quanto manca</dt><dd>{bn(deficit(0))}</dd><span>si copre con nuovi prestiti</span></div>
          <div><dt>Interessi sul debito</dt><dd>{bn(interest.v[0])}</dd><span>{mld(interest.v[2])} miliardi nel 2029</span></div>
        </dl>
      </header>

      <nav className={styles.toc} aria-label="Contenuti">
        {[["spesa", "Spesa"], ["cosa-cambia", "Più e meno"], ["entrate", "Entrate"], ["previsioni", "Previsioni"], ["temi", "Temi"], ["bonus", "Bonus"], ["finanziamenti", "Finanziamenti"], ["contributi", "Mappa"], ["voci-insolite", "Voci insolite"], ["emendamenti", "Emendamenti"], ["pagine", "Tutte le pagine"]].map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
      </nav>

      <Parte id="spesa" href="/manovra/2027/spesa" titolo="Come si divide la spesa" numero={mld(camera.speseFinali[0])} unita="miliardi nel 2027" testo="Quanto va a ogni settore, su 100 euro spesi dallo Stato. I prestiti restituiti non sono contati." azione="Vedi tutta la spesa">
        <Bars label="Spese finali 2027 su 100 euro" rows={slices.map((s) => ({ id: s.id, label: s.label, detail: bn(s.euro), value: s.su100, text: `${N1.format(s.su100)} €` }))} />
      </Parte>

      <Parte id="cosa-cambia" href="/manovra/2027/cosa-cambia" titolo="Dove si mette di più, dove di meno" numero={segno(1, mld(camera.speseFinali[0] - last.speseFinali[0]))} unita="miliardi di spesa rispetto al 2026" testo="Le variazioni più grandi tra la legge di bilancio 2026 e il 2027. Una parte era già prevista un anno fa." azione="Vedi cosa cambia">
        <Diverge label="Le variazioni più grandi tra 2026 e 2027" rows={[...more, ...less].map((r) => ({ id: r.id, label: r.label, euro: r.delta, detail: `da ${bn(r.prima)} a ${bn(r.ora)}` }))} />
      </Parte>

      <Parte id="entrate" href="/manovra/2027/entrate" titolo="Da dove arrivano i soldi" numero={mld(camera.entrateFinali[0])} unita="miliardi di entrate nel 2027" testo="Le imposte che portano di più nelle casse dello Stato." azione="Vedi tutte le entrate">
        <Bars label="Le prime sei imposte del 2027" rows={taxes.slice(0, 6).map((t) => ({ id: t.id, label: nomeImposta(t), value: t.camera[0], text: bn(t.camera[0]), detail: `${bn(last.imposte[t.id][0])} nel 2026` }))} />
      </Parte>

      <Parte id="previsioni" href="/manovra/2027/previsioni" titolo="Che cosa si prevede fino al 2029" numero={growth ? `${segno(1, N1.format(growth.find((p) => p.year === 2027)!.value))}%` : mld(deficit(2))} unita={growth ? "la crescita prevista nel 2027" : "miliardi di differenza tra spese ed entrate nel 2029"} testo="Le previsioni del Governo su crescita e debito sono di ottobre 2026." azione="Vedi le previsioni">
        <div className={styles.columns}>
          <Colonne titolo="Quanto manca allo Stato, miliardi di euro" label="Spese finali meno entrate finali, miliardi di euro" anni={[2026, ...ANNI]} valori={[last.speseFinali[0] - last.entrateFinali[0], deficit(0), deficit(1), deficit(2)].map((v) => v / 1e9)} testo={(v) => mld(v * 1e9)} />
          {debt && <Colonne titolo="Debito pubblico, in percentuale del PIL" label="Debito in percentuale del PIL" anni={debt.map((p) => p.year)} valori={debt.map((p) => p.value)} testo={(v) => `${N1.format(v)}%`} />}
        </div>
      </Parte>

      <Parte id="temi" href="/studi/manovra-2027-2029" titolo="Sanità, pensioni, scuola: tema per tema" numero={String(data.misure.length)} unita="misure con il loro importo, anno per anno" testo="Alcune cifre si sovrappongono: la sanità, per esempio, passa in gran parte dalle Regioni." azione="Leggi lo studio">
        <Bars label="Spesa 2027 per tema" rows={temi.map(([id, label, euro]) => ({ id, label: <Link href={`/studi/manovra-2027-2029#${id}`} prefetch={false}>{label}</Link>, value: euro, text: bn(euro) }))} />
      </Parte>

      <Parte id="bonus" href="/manovra/2027/bonus" titolo="Bonus e aiuti" numero={String(data.bonus.length)} unita="tra bonus e aiuti" testo="Metà per persone, famiglie e associazioni, metà per le imprese." azione="Vedi tutti i bonus">
        <ul className={styles.people}>
          {data.bonus.filter((b) => b.valore).slice(0, 7).map((b) => <li key={b.nome}><span><strong>{b.nome}</strong><small>{b.chi}</small></span><span className={styles.valore}>{b.valore}</span></li>)}
        </ul>
      </Parte>

      <Parte id="finanziamenti" href="/manovra/2027/finanziamenti" titolo="I soldi assegnati per nome" numero={euroBreve(assigned / 100)} unita="indicati dai deputati per 2027 e 2028" testo={<>I sei ordini del giorno più ricchi. Altri {data.nominati.length} enti, città ed eventi sono scritti direttamente nella legge.</>} azione="Vedi chi li riceve">
        <Bars label="Importo 2027 e 2028 per ordine del giorno" rows={orders.slice(0, 6).map((o) => ({ id: String(o.numero), label: `${o.gruppo}, n. ${o.numero}`, detail: `${o.righe} ${o.righe === 1 ? "contributo" : "contributi"}`, value: o.cent[0] + o.cent[1], text: euroBreve((o.cent[0] + o.cent[1]) / 100) }))} />
      </Parte>

      <section className={styles.section} id="contributi" aria-labelledby="contributi-title">
        <h2 id="contributi-title">I {data.beneficiari.length} contributi, Regione per Regione</h2>
        <p className={styles.prose}>Feste, chiese, campi sportivi, strade. Tocca una Regione per vedere quanto riceve, poi apri la mappa dei Comuni per leggere ogni contributo.</p>
        <FondoMap regioni={regions} anno={loadPopolazione().anno} />
        <h3>Per che cosa</h3>
        <ul className={styles.etichette}>{purposes.map((g) => <li key={g.key}><Link href={`/manovra/2027/contributi?categoria=${g.key}#elenco`} prefetch={false}>{CATEGORIA_LABELS[g.key as Categoria]} <strong>{euroBreve(g.cent / 100)}</strong></Link></li>)}</ul>
        <p className={styles.links}><Link className="btn btn-primary" href="/manovra/2027/contributi" prefetch={false}>Apri la mappa dei Comuni</Link></p>
      </section>

      <section className={styles.section} id="voci-insolite" aria-labelledby="insolite-title">
        <h2 id="insolite-title">Le voci più insolite</h2>
        <p className={styles.prose}>Una voce insolita non è per forza uno spreco. Queste sono sei delle {data.curiosita.length} scritte nella legge.</p>
        <ul className={styles.cards}>{curiosity.map((c) => <li key={c.id}><strong className={styles.cardFigure}>{c.importo}</strong><h3>{c.titolo}</h3><p>{c.testo}</p></li>)}</ul>
        <p className={styles.links}><Link className="btn btn-secondary" href="/manovra/2027/voci-insolite" prefetch={false}>Vedi tutte le voci insolite</Link></p>
      </section>

      <Parte id="emendamenti" href="/parlamento/emendamenti" titolo="Che cosa ha cambiato il Parlamento" numero={segno(1, mld(camera.speseFinali[0] - governo.speseFinali[0]))} unita="miliardi nel 2027 rispetto al testo del Governo" testo="Quasi tutto l’aumento viene dal superbonus." azione="Vedi gli emendamenti">
        <Diverge label="Differenza 2027 tra il testo della Camera e quello del Governo" rows={changes.map((c) => ({ id: c.id, label: PAROLE[c.id] ?? pulito(c.label), euro: c.delta[0], detail: `ora ${bn(c.v[0])}` }))} />
        <p className={styles.links}><Link href="/manovra/2027/cosa-cambia#camera" prefetch={false}>Tutte le modifiche della Camera</Link><Link href="/manovra/2027/testo-governo" prefetch={false}>Il testo del Governo di ottobre</Link></p>
      </Parte>

      <section className={styles.section} id="pagine" aria-labelledby="pagine-title">
        <h2 id="pagine-title">Tutte le pagine sulla manovra</h2>
        <ul className={styles.altre}>{MANOVRA_2027_PAGINE.map((p) => <li key={p.href}><Link href={p.href} prefetch={false}><strong>{p.titolo}</strong><span>{p.sommario}</span></Link></li>)}</ul>
      </section>

      <section className={styles.section} id="fonti" aria-labelledby="fonti-title">
        <h2 id="fonti-title">Fonti</h2>
        <p className={styles.note}>Gli importi sono stanziamenti di competenza: quanto lo Stato può impegnare, non quanto ha già pagato. I numeri vengono dal testo votato dalla Camera e dal Senato, gli stessi della legge pubblicata in Gazzetta Ufficiale.</p>
        <ul className={styles.sources}>{data.sources.map((s) => <li key={s.id}><a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></li>)}</ul>
      </section>
    </main>
  );
}
