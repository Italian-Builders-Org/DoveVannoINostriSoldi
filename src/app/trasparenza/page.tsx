import { publicPageMetadata } from "@/lib/page-metadata";
import IntegratedDomainHub from "@/components/integrated-domain-hub";

export const metadata = publicPageMetadata({
  path: "/trasparenza",
  title: "Trasparenza e verifiche",
  description: "Documenti mancanti, URL, segnalazioni, benchmark e atti di controllo da verificare.",
});

export default function TransparencyPage() {
  return (
    <IntegratedDomainHub
      title="Documenti, segnali e verifiche"
      introduction="Problemi di trasparenza, URL catalogati, segnalazioni, benchmark, atti di controllo, enti e lotti di candidati sono esposti con lo stato probatorio dichiarato."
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
      interpretation="Documento mancante o scostamento vanno verificati e possono motivare accesso civico. Non provano da soli occultamento o spreco. Gli importi negli atti non sono automaticamente danni accertati."
      related={[
        {
          href: "/controlli/segnalazioni",
          title: "Segnalazioni da verificare",
          summary: "Domande pubbliche ordinate per priorità, tipo ed ente, tutte collegate a una fonte.",
          metric: "168 casi",
        },
        {
          href: "/corte-dei-conti",
          title: "Delibere della Corte dei conti",
          summary: "Pareri sui bilanci di Comuni, Province e aziende sanitarie dal 2020, ricercabili per ente, anno e tema.",
          metric: "2020-2026",
        },
        {
          href: "/confronti/catalogo",
          title: "Benchmark da rendere omogenei",
          summary: "Confronti di consulenze, contratti e istituzioni, con i rispettivi limiti.",
          metric: "90 benchmark",
        },
        {
          href: "/controlli/working-set",
          title: "Working set dei candidati",
          summary: "Quattro lotti contabilizzati, separati dalle segnalazioni editoriali e non etichettati come sprechi.",
          metric: "3.144 righe",
        },
      ]}
    />
  );
}
