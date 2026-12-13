import type { Metadata } from "next";
import Link from "next/link";

import { PUBLIC_SITE_URL } from "@/lib/site";

const PATH = "/simulatori";
const title = "Simulatori";
const description =
  "Strumenti per esplorare l'effetto di misure fiscali e di spesa: parametri, fonti e scenari dichiarati. Non sostituiscono la norma o i documenti ufficiali.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  robots: { index: false, follow: true },
};

const Misure = [
  {
    href: "/simulatori/superbollo",
    titolo: "Superbollo auto",
    stato: "In vigore (con proposta 2027 in esame)",
    testo:
      "Addizionale erariale sopra 185 kW: costo statico dello sconto per la fascia 185-200 kW e " +
      "confronto con IVA, IPT e bollo da nuove immatricolazioni in scenari di abolizione.",
  },
];

export default function SimulatoriIndexPage() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <h1>{title}</h1>
        <p>{description}</p>
        <p style={{ fontSize: "0.95rem", color: "#444" }}>
          Il simulatore della Legge di Bilancio per missione resta su{" "}
          <Link href="/spese/legge-di-bilancio">Legge di Bilancio</Link>: lavora sugli stanziamenti
          OpenBDAP, non su singole tasse.
        </p>
      </div>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: "1rem", maxWidth: "40rem" }}>
        {Misure.map((m) => (
          <li key={m.href} style={{ border: "1px solid #ddd", padding: "1rem" }}>
            <h2 style={{ margin: "0 0 0.35rem", fontSize: "1.1rem" }}>
              <Link href={m.href}>{m.titolo}</Link>
            </h2>
            <p style={{ margin: "0 0 0.35rem", fontSize: "0.85rem", color: "#666" }}>{m.stato}</p>
            <p style={{ margin: 0, fontSize: "0.95rem" }}>{m.testo}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}