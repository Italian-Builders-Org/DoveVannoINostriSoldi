import { publicPageMetadata } from "@/lib/page-metadata";
import IntegratedDomainHub from "@/components/integrated-domain-hub";

export const metadata = publicPageMetadata({
  path: "/spese/operative",
  title: "Spese operative · dati di dettaglio",
  description: "Affitti, auto, eventi, campagne, missioni, rimborsi, conti statali e progetti.",
});

export default function OperatingSpendingPage() {
  return (
    <IntegratedDomainHub
      title="Immobili, missioni, eventi e altre spese"
      introduction="Affitti, auto, trasferte, rimborsi, eventi e campagne pubblicitarie degli enti pubblici, con i documenti disponibili."
      domains={["operations", "state-accounts", "projects"]}
      editorialSection="spese"
      interpretation="Alcuni importi sono pagamenti, altri previsioni o tetti di spesa: la pagina di ogni argomento lo specifica. I dati sulle trasferte sono totali dei ministeri, senza il dettaglio dei singoli viaggi."
      related={[
        {
          href: "/spese/consulenze",
          title: "Consulenze dei ministeri",
          summary: "Pagamenti 2024 e 2025 per consulenze e collaborazioni.",
          metric: "2024-2025",
          unit: "ministero per ministero",
        },
        {
          href: "/spese/territoriale",
          title: "Quanto spende lo Stato in ogni regione",
          summary: "Importi per regione, per abitante e per tipo di spesa.",
          metric: "2023",
          unit: "Regione per Regione",
        },
      ]}
    />
  );
}
