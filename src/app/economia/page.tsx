import { publicPageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import { DossierLink } from "@/components/dossier-link";
import styles from "./economia.module.css";

export const metadata = publicPageMetadata({
  path: "/economia",
  title: "Economia: prezzi, cuneo fiscale, PIL e edilizia",
  description:
    "Indicatori economici ufficiali distinti dalla spesa pubblica: inflazione IPCA Eurostat, cuneo fiscale OECD, PIL Eurostat SEC 2010 e permessi di costruire ISTAT.",
  alternates: { canonical: "/economia" },
});

const dossiers = [
  {
    href: "/analisi/immobili-italia-2026",
    icon: "home",
    title: "Immobili in Italia · anno d’imposta 2023",
    period: "Agenzia delle Entrate · edizione 2026",
    description:
      "Prelievo IMU/TASI, stock per provincia e tabelle ufficiali del volume AdE. Non sono aliquote comunali né pagamenti SIOPE.",
  },
  {
    href: "/inflazione",
    icon: "chart-line",
    title: "Inflazione IPCA",
    period: "Eurostat HICP · prezzi al consumo",
    description:
      "Variazione dei prezzi in Italia, capitoli del paniere e confronto con UE27 e area euro. Non è spesa pubblica.",
  },
  {
    href: "/cuneo-fiscale",
    icon: "coins",
    title: "Cuneo fiscale",
    period: "OECD Taxing Wages · profilo tipo",
    description:
      "Quanto pesano IRPEF e contributi su un lavoratore tipo. Non è la busta paga di una persona reale né l’IRPEF territoriale.",
  },
  {
    href: "/busta-paga",
    icon: "receipt",
    title: "Contatore busta paga",
    period: "IRPEF 2026 · addizionali MEF · OpenBDAP",
    description:
      "Dal lordo annuo al cedolino (12/13/14): scaglioni IRPEF, addizionali per Regione e ripartizione illustrativa sulle missioni. Stima, non una busta paga reale.",
  },
  {
    href: "/pil",
    icon: "chart-column",
    title: "PIL e conti nazionali",
    period: "Eurostat SEC 2010 · trimestrale e annuale",
    description:
      "Livello, crescita e quote della domanda del prodotto interno lordo. Non è cassa SIOPE e non assegna meriti a un governo.",
  },
  {
    href: "/edilizia",
    icon: "building",
    title: "Permessi di costruire",
    period: "ISTAT · tavole a.1-a.4 · 2015-2025",
    description:
      "Autorizzazioni a costruire a livello nazionale: fabbricati, abitazioni, volumi e superfici. Mercato edilizio, non opere pubbliche MOP.",
  },
] as const;

export default function EconomiaPage() {
  return (
    <main className="shell page">
      <header className="page-intro">
        <p className="eyebrow">Contesto economico</p>
        <h1>Economia</h1>
        <p>
          Qui ci sono indicatori su prezzi, costo del lavoro e PIL. Restano fuori dalla sezione Soldi:
          non sono pagamenti, stanziamenti o debiti della pubblica amministrazione.
        </p>
      </header>

      <section aria-labelledby="percorsi-economia">
        <h2 id="percorsi-economia" className="sr-only">Esplora economia</h2>
        <div className={styles.grid}>
          {dossiers.map((dossier) => (
            <DossierLink key={dossier.href} dossier={dossier} section="economy" />
          ))}
        </div>
      </section>

      <div className="notice">
        <strong>Distinto da Soldi e Territori</strong>
        <p>
          La spesa pubblica resta in Soldi. L’IRPEF dichiarata per comune e regione resta in Territori.
          Qui si leggono solo serie ufficiali di contesto economico.
        </p>
        <p className={styles.links}>
          <Link className="link-arrow" href="/spese">Soldi</Link>
          <Link className="link-arrow" href="/territori/irpef">IRPEF territoriale</Link>
        </p>
      </div>
    </main>
  );
}
