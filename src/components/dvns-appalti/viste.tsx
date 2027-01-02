import { JsonLd } from "@/components/json-ld";
import { ANNO_PREDEFINITO, percorso, type Vista } from "@/lib/dvns-appalti/anni";
import { leggiFiltri, leggiRipetuti, type Parametri } from "@/lib/dvns-appalti/ricerca";
import { appalti, facoltativo, perPaginaInCache } from "@/lib/dvns-appalti-store";
import { breadcrumbStructuredData, publicPageMetadata } from "@/lib/page-metadata";

import { Anomalie, Concentrazione, OffertaUnica } from "./analisi";
import { Metodo } from "./metodo";
import { DESCRIZIONE_HUB, Panoramica, TITOLO_HUB } from "./panoramica";
import { NonDisponibile } from "./parti";
import { Ripetuti } from "./ripetuti";

const TESTI: Record<Vista | "hub", [string, string]> = {
  hub: [TITOLO_HUB, DESCRIZIONE_HUB],
  "affidamenti-ripetuti": ["Affidamenti diretti ripetuti negli appalti pubblici", "I casi in cui un ente affida più volte senza gara alla stessa impresa contratti simili. Segnali statistici da verificare, con le soglie di legge spiegate."],
  concentrazione: ["Quanto pesano i primi fornitori negli appalti pubblici", "La quota di valore che ogni ente affida alle sue prime tre imprese, per tipo di ente e per Regione."],
  "offerta-unica": ["Gare pubbliche con una sola offerta", "Quante gare d'appalto ricevono una sola offerta, per tipo di contratto, importo e Regione. Dati ANAC e della Gazzetta europea."],
  "importi-anomali": ["Gli importi anomali negli appalti pubblici", "Errori di battitura e tetti ricopiati gonfiano il valore degli appalti. Quali importi escludiamo dai totali e perché."],
  metodo: ["DVNS Appalti: metodo e fonti", "Fonti, licenze, date di aggiornamento e regole di calcolo dei dati sui contratti pubblici."],
};

export function metadati(vista?: Vista, anno = ANNO_PREDEFINITO) {
  const [title, description] = TESTI[vista ?? "hub"];
  return publicPageMetadata({
    path: percorso(anno, vista), title: anno === ANNO_PREDEFINITO ? title : `${title} (${anno})`, description, image: "/og/dvns-appalti.jpg",
    ...(anno === ANNO_PREDEFINITO ? {} : { robots: { index: false, follow: false } }),
  });
}

async function contenuto(anno: number, vista: Vista | undefined, sp: Parametri) {
  const quadro = appalti.quadro(anno);
  switch (vista) {
    case "affidamenti-ripetuti": {
      const f = leggiRipetuti(sp);
      const [q, d, n] = await Promise.all([quadro, appalti.ripetuti(anno, f), appalti.nomi(leggiFiltri({ ...sp, anno: String(anno) }))]);
      return <Ripetuti q={q} d={d} f={f} nomi={{ ente: n.ente?.nome ?? null, impresa: n.impresa?.nome ?? null }} />;
    }
    case "concentrazione": { const [q, d, c] = await Promise.all([quadro, appalti.concentrazione(anno), appalti.classifiche(anno)]); return <Concentrazione q={q} d={d} c={c} />; }
    case "offerta-unica": { const [q, d] = await Promise.all([quadro, appalti.offerte(anno)]); return <OffertaUnica q={q} d={d} />; }
    case "importi-anomali": { const [q, c] = await Promise.all([quadro, appalti.classifiche(anno)]); return <Anomalie q={q} c={c} />; }
    case "metodo": { const [q, c] = await Promise.all([quadro, appalti.classifiche(anno)]); return <Metodo q={q} grandi={c.grandi} />; }
    default: { const [q, c] = await Promise.all([quadro, appalti.classifiche(anno)]); return <Panoramica q={q} c={c} />; }
  }
}

/** Con `sp` la pagina è dinamica e mostra l'errore; senza, vive in cache e conserva l'ultima versione buona. */
export async function VistaAppalti({ vista, anno = ANNO_PREDEFINITO, sp }: { vista?: Vista; anno?: number; sp?: Parametri }) {
  const carica = () => contenuto(anno, vista, sp ?? {});
  const pagina = await (sp ? facoltativo(carica) : perPaginaInCache(carica));
  const titolo = TESTI[vista ?? "hub"][0];
  if (!pagina) return <NonDisponibile titolo={titolo} href={percorso(anno, vista)} />;
  return (
    <>
      {vista ? <JsonLd data={breadcrumbStructuredData([{ name: "Home", path: "/" }, { name: "DVNS Appalti", path: percorso(anno) }, { name: titolo, path: percorso(anno, vista) }])} /> : null}
      {pagina}
    </>
  );
}
