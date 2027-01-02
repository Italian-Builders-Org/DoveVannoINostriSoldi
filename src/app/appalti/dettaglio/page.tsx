import { publicPageMetadata } from "@/lib/page-metadata";
import IntegratedDomainHub from "@/components/integrated-domain-hub";

export const metadata = publicPageMetadata({
  path: "/appalti/dettaglio",
  title: "Appalti e fornitori · dati di dettaglio",
  description: "Affidamenti, CIG, fornitori, rinnovi, Consip e concentrazione contrattuale.",
});

export default function ProcurementDetailPage() {
  return (
    <IntegratedDomainHub
      title="Appalti, fornitori e rinnovi"
      introduction="Affidamenti diretti, fornitori, rinnovi, proroghe e acquisti Consip, con i documenti raccolti ente per ente. Gli elenchi sono parziali."
      domains={["procurement"]}
      editorialSection="appalti"
      interpretation="Due prezzi si possono confrontare solo quando il prodotto è lo stesso. Dove il modello non è indicato, qui trovi l'importo senza confronto."
      related={[
        {
          href: "/appalti/procedure",
          title: "Tutti gli appalti del 2025",
          summary: "Quanti sono, quanto valgono e con quale procedura sono stati affidati.",
          metric: "1.453.918",
          unit: "contratti",
        },
      ]}
    />
  );
}
