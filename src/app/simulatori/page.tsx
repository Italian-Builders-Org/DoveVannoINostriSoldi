import type { Metadata } from "next";
import Link from "next/link";

import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./simulatori.module.css";

const PATH = "/simulatori";
const title = "Simulatori";
const description =
  "Strumenti per provare l'effetto di una misura fiscale: dati con fonte, ipotesi dichiarate e scenari che puoi cambiare. Non sostituiscono la norma né le relazioni tecniche ufficiali.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
};

const MISURE = [
  {
    href: "/simulatori/superbollo",
    titolo: "Superbollo auto",
    stato: "In vigore · sconto per il 2027 in esame alla Camera",
    testo:
      "Quanto costano allo Stato lo sconto per le auto tra 185 e 200 kW o l'abolizione, e quante auto in più servirebbero per coprire il costo, con la ripartizione tra Stato, Regioni e Province.",
  },
];

export default function SimulatoriIndexPage() {
  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <p className={styles.eyebrow}>Simulatori</p>
        <h1>{title}</h1>
        <p className={styles.dek}>{description}</p>
        <p className={styles.note}>
          Il simulatore della <Link href="/spese/legge-di-bilancio">Legge di Bilancio</Link> resta separato: lavora sugli
          stanziamenti per missione, non sulle singole tasse.
        </p>
      </header>
      <ul className={styles.cards}>
        {MISURE.map((m) => (
          <li key={m.href} className={styles.card}>
            <p className={styles.eyebrow}>{m.stato}</p>
            <h2>
              <Link href={m.href}>{m.titolo}</Link>
            </h2>
            <p>{m.testo}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
