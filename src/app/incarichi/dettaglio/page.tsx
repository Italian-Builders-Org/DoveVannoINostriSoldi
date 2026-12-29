import { publicPageMetadata } from "@/lib/page-metadata";
import IntegratedDomainHub from "@/components/integrated-domain-hub";

export const metadata = publicPageMetadata({
  path: "/incarichi/dettaglio",
  title: "Incarichi, consulenze e personale · dati di dettaglio",
  description: "Incarichi nominativi, consulenze, personale, organi e confronti di esperienza.",
});

export default function AppointmentsDetailPage() {
  return (
    <IntegratedDomainHub
      title="Incarichi, consulenze e personale"
      introduction="Consulenze legali e PNRR, collaboratori, personale, staff e indennità, con i documenti raccolti ente per ente."
      domains={["appointments", "consultancies", "personnel"]}
      editorialSection="incarichi"
      interpretation="I compensi delle persone e i totali di bilancio delle consulenze vengono da fonti diverse e non vanno sommati."
      related={[
        {
          href: "/incarichi",
          title: "Gli incarichi in tutta Italia",
          summary: "Quanti sono e quanto valgono gli incarichi a persone esterne e a dipendenti pubblici.",
          metric: "2023-2026",
          unit: "tutte le amministrazioni",
        },
        {
          href: "/pnrr/incarichi",
          title: "Incarichi PNRR di INDIRE",
          summary: "Contratti e compensi, uno per uno.",
          metric: "88",
          unit: "incarichi",
        },
      ]}
    />
  );
}
