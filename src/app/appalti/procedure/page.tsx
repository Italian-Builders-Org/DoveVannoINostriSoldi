import { appaltiConfigurati } from "@/lib/dvns-appalti-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { QuadroProcedure } from "../quadro-procedure";

export const metadata = publicPageMetadata({
  path: "/appalti/procedure",
  title: "Appalti pubblici: tutte le procedure",
  description:
    "Quanti contratti pubblici sono stati avviati nel 2025, quanto valgono, quanti sono stati assegnati senza gara e quanti si fermano appena sotto le soglie di legge.",
});

export default function ProcedurePage() {
  return <QuadroProcedure conRimando={appaltiConfigurati()} />;
}
