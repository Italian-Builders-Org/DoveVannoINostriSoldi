import Link from "next/link";
import type { CSSProperties } from "react";

import { euroAbitante, spesaNel, spesaVoci } from "@/lib/manovra-pro-capite";
import { loadPopolazione } from "@/lib/manovra-pro-capite-store";
import { mln } from "@/lib/manovra-triennio";

import { Analisi, BonusTable, carica, metadati } from "../parti";
import { Misura } from "../misura";
import misura from "../misura.module.css";
import { Vista } from "../vista";
import { Bars, Unavailable } from "@/app/studi/manovra-2027-2029/shared";
import styles from "@/app/studi/manovra-2027-2029/studio.module.css";

const PATH = "/manovra/2027/bonus";
const title = "I bonus della manovra 2027";
export const metadata = metadati(PATH, title, "I 25 bonus e aiuti della legge di bilancio 2027: a chi spettano, quanto valgono, quanto costano in totale e per abitante e in quale comma sono scritti.");

// One verified snapshot per instance, read at request time.
export const dynamic = "force-dynamic";

const N0 = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });

function Dove({ si, children }: Readonly<{ si?: boolean; children: string }>) {
  return <span data-si={si || undefined}>{children}</span>;
}

export default async function BonusPage() {
  const data = await carica();
  if (!data) return <Unavailable title={title} />;
  const popolazione = loadPopolazione();
  const { italia, anno, fonte } = popolazione;
  const people = data.bonus.filter((b) => b.gruppo === "persone"), firms = data.bonus.filter((b) => b.gruppo === "imprese");
  const costs = data.bonus.flatMap((b) => {
    const spesa = spesaVoci(b.spesa), euro = spesaNel(spesa, 2027);
    return euro === null ? [] : [{ nome: b.nome, tetto: spesa!.tetto, euro }];
  }).sort((a, b) => b.euro - a.euro);
  const senza = data.bonus.length - costs.length;
  const placed = data.beneficiari.filter((b) => b.istat).length, regional = data.beneficiari.filter((b) => b.regione).length;
  const residenti = <a href={fonte.url} target="_blank" rel="noreferrer">ISTAT, {anno}</a>;

  return (
    <Analisi data={data} path={PATH} titolo={title} fonti={["testo"]}
      note={<>
        <p>Le cifre sono quelle scritte nella legge. Dove il comma non indica il valore o il costo lo segnaliamo, senza stimarlo.</p>
        <p>Il costo per abitante è il costo diviso per i {N0.format(italia)} residenti in Italia ({residenti}). Serve a dare una misura a cifre molto grandi. Non è quanto riceve chi ha il bonus: quello è nella colonna «Quanto vale».</p>
      </>}
      intro={<>{data.bonus.length} bonus e aiuti, dagli over 75 agli allevatori di tacchini. Per ognuno trovi chi lo può avere, quanto vale e quanto lo Stato mette da parte.</>}>
      <Misura nota={<>Per abitante vuol dire diviso per tutti i residenti in Italia, {N0.format(italia)} ({residenti}). È una media, non quello che riceve ogni persona.</>}>
        <section className={styles.section} id="costo" aria-labelledby="costo-title">
          <h2 id="costo-title">Quanto costano nel 2027, dal più caro</h2>
          <div className={misura.dueColonne} style={{ "--righe": Math.ceil(costs.length / 2) } as CSSProperties}>
            <Vista di="totale"><Bars label="Costo totale nel 2027" rows={costs.map((c) => ({ id: c.nome, label: c.nome, value: c.euro, text: `${c.tetto ? "fino a " : ""}${mln(c.euro / 1e6)} mln €` }))} /></Vista>
            <Vista di="abitante"><Bars label="Costo per abitante nel 2027" rows={costs.map((c) => ({ id: c.nome, label: c.nome, value: c.euro, text: `${c.tetto ? "fino a " : ""}${euroAbitante(c.euro / italia)}` }))} /></Vista>
          </div>
          <p className={styles.note}>Mancano {senza} bonus: il comma non scrive il costo, oppure i soldi partono dopo il 2027. L&apos;ordine è lo stesso nelle due viste, perché tutti i bonus sono divisi per gli stessi abitanti.</p>
        </section>
        <section className={styles.section} id="persone" aria-labelledby="persone-title">
          <h2 id="persone-title">Per persone, famiglie e associazioni</h2>
          <BonusTable data={data} rows={people} caption={`${people.length} bonus per le persone`} abitanti={italia} />
        </section>
        <section className={styles.section} id="imprese" aria-labelledby="imprese-title">
          <h2 id="imprese-title">Per le imprese</h2>
          <BonusTable data={data} rows={firms} caption={`${firms.length} aiuti alle imprese`} abitanti={italia} />
        </section>
      </Misura>
      <section className={styles.section} id="territorio" aria-labelledby="territorio-title">
        <h2 id="territorio-title">Che cosa si può confrontare tra Comuni e Regioni</h2>
        <div className={styles.prose}><p>I bonus hanno un costo unico per tutta Italia: la legge non dice quanto andrà a ogni Regione o Comune. Vale anche per gli aiuti riservati al Sud. Altri soldi della manovra hanno invece un territorio.</p></div>
        <div className={styles.tableScroll} role="region" aria-label="Voci della manovra con e senza un territorio" tabIndex={0}>
          <table className={`${styles.table} ${misura.territorio}`}>
            <thead><tr><th scope="col">Voce</th><th scope="col">Comune</th><th scope="col">Regione</th><th scope="col">Dove si vede</th></tr></thead>
            <tbody>
              <tr><th scope="row">{data.bonus.length} bonus e aiuti</th><td><Dove>Comune: no</Dove></td><td><Dove>Regione: no</Dove></td><td>Solo il costo nazionale, in questa pagina</td></tr>
              <tr><th scope="row">{data.beneficiari.length} contributi degli ordini del giorno</th><td><Dove si>{`Comune: ${placed}`}</Dove></td><td><Dove si>{`Regione: ${regional}`}</Dove></td><td><Link href="/manovra/2027/contributi" prefetch={false}>Mappa dei contributi</Link>, in totale e per abitante</td></tr>
              <tr><th scope="row">Straordinari in sanità</th><td><Dove>Comune: no</Dove></td><td><Dove si>Regione: tutte</Dove></td><td><Link href="/manovra/2027#contributi" prefetch={false}>Mappa della panoramica</Link>, dall&apos;allegato 4 della legge</td></tr>
              <tr><th scope="row">Spesa per missioni e programmi</th><td><Dove>Comune: no</Dove></td><td><Dove>Regione: no</Dove></td><td><Link href="/manovra/2027/spesa" prefetch={false}>Dove va la spesa</Link>, solo il totale dello Stato</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </Analisi>
  );
}
