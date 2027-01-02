import { DESCRIZIONE_HUB, Panoramica, TITOLO_HUB } from "@/components/dvns-appalti/panoramica";
import { ANNO_PREDEFINITO } from "@/lib/dvns-appalti/anni";
import { appalti, perPaginaInCache } from "@/lib/dvns-appalti-store";
import { publicPageMetadata } from "@/lib/page-metadata";
import { QuadroProcedure } from "./quadro-procedure";

export const metadata = publicPageMetadata({ path: "/appalti", title: TITOLO_HUB, description: DESCRIZIONE_HUB, image: "/og/dvns-appalti.jpg" });

// I dati di un anno chiuso cambiano di rado: la pagina si rigenera al più ogni sei ore.
export const revalidate = 21_600;

export default async function AppaltiPage() {
  const dati = await perPaginaInCache(() => Promise.all([appalti.quadro(ANNO_PREDEFINITO), appalti.classifiche(ANNO_PREDEFINITO)]));
  return dati ? <Panoramica q={dati[0]} c={dati[1]} /> : <QuadroProcedure />;
}
