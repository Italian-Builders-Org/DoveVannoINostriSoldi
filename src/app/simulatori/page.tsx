import { publicPageMetadata } from "@/lib/page-metadata";
import { DossierLink } from "@/components/dossier-link";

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
    icon: "simulators",
    title: "Superbollo auto",
    period: "Sconto 2027 in discussione alla Camera",
    description: "Quanto paga la tua auto, quanto costerebbe abolirlo e quante auto in più servirebbero per ripagarlo.",
  },
  {
    href: "/simulatori/come-si-potevano-spendere",
    icon: "simulators",
    title: "Come si potevano spendere",
    period: "Equivalenze con costi pubblici di riferimento",
    description: "Rendi concreto un importo con asili, strade, borse di studio e altri benchmark ufficiali. Sono ordini di grandezza, non giudizi.",
  },
] as const;

export default function SimulatoriIndexPage() {
  return (
    <main className="shell page">
      <header className="page-intro">
        <h1>{title}</h1>
        <p>{description}</p>
      </header>
      <ul className={styles.cards}>
        {MISURE.map((measure) => (
          <li key={measure.href}>
            <DossierLink dossier={measure} section="simulators" />
          </li>
        ))}
      </ul>
    </main>
  );
}
