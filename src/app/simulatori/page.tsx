import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";

import { PUBLIC_SITE_URL } from "@/lib/site";

import styles from "./simulatori.module.css";

const PATH = "/simulatori";
const title = "Simulatori";
const description = "Quanto paghi per una tassa e quanto costa allo Stato cambiarla.";

export const metadata = publicPageMetadata({
  path: "/simulatori",
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
});

const MISURE = [
  {
    href: "/simulatori/superbollo",
    titolo: "Superbollo auto",
    stato: "Sconto 2027 in discussione alla Camera",
    testo: "Quanto paga la tua auto, quanto costerebbe abolirlo e quante auto in più servirebbero per ripagarlo.",
  },
];

export default function SimulatoriIndexPage() {
  return (
    <main className={`shell ${styles.report}`}>
      <header className={styles.hero}>
        <h1>{title}</h1>
        <p className={styles.dek}>{description}</p>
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
