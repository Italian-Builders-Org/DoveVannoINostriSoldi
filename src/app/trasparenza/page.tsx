import { publicPageMetadata } from "@/lib/page-metadata";
import IntegratedDomainHub from "@/components/integrated-domain-hub";

export const metadata = publicPageMetadata({
  path: "/trasparenza",
  title: "Trasparenza e verifiche",
  description: "Documenti pubblici che non si trovano, segnalazioni, confronti e atti di controllo.",
});

export default function TransparencyPage() {
  return (
    <IntegratedDomainHub
      title="Documenti, segnali e verifiche"
      introduction="Documenti pubblici che non si trovano, segnalazioni, confronti fra enti e atti di controllo."
      domains={[
        "transparency",
        "evidence",
        "oversight",
        "sources",
        "entities",
        "benchmarks",
        "candidate-batches",
      ]}
      editorialSection="trasparenza"
      interpretation="Un documento che manca può avere molte spiegazioni e si può chiedere all'ente con l'accesso civico. Gli importi citati negli atti di controllo sono danni solo quando una sentenza li accerta."
      related={[
        {
          href: "/controlli/segnalazioni",
          title: "Segnalazioni da verificare",
          summary: "Domande agli enti, ordinate per priorità, con la fonte di ognuna.",
          metric: "168",
          unit: "domande aperte",
        },
        {
          href: "/corte-dei-conti",
          title: "Delibere della Corte dei conti",
          summary: "Pareri sui bilanci di Comuni, Province e aziende sanitarie dal 2020, ricercabili per ente, anno e tema.",
          metric: "2020-2026",
          unit: "ente per ente",
        },
        {
          href: "/confronti/catalogo",
          title: "Confronti fra enti",
          summary: "Consulenze, contratti e istituzioni messi a confronto, con i limiti di ogni confronto.",
          metric: "90",
          unit: "confronti",
        },
        {
          href: "/controlli/working-set",
          title: "Casi da verificare",
          summary: "Elenco dei casi raccolti e ancora da esaminare.",
          metric: "3.144",
          unit: "casi raccolti",
        },
      ]}
    />
  );
}
