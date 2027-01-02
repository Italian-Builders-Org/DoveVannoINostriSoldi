import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { metadati, VistaAppalti } from "@/components/dvns-appalti/viste";
import { ANNO_PREDEFINITO, annoPubblicato, isVista, percorso } from "@/lib/dvns-appalti/anni";
import type { Parametri } from "@/lib/dvns-appalti/ricerca";

export const maxDuration = 15;
type Props = { params: Promise<{ anno: string; vista?: string[] }>; searchParams: Promise<Parametri> };

async function leggi(params: Props["params"]) {
  const p = await params, anno = annoPubblicato(p.anno), [vista, ...resto] = p.vista ?? [];
  if (!anno || resto.length || (vista !== undefined && !isVista(vista))) notFound();
  return { anno, vista: vista !== undefined && isVista(vista) ? vista : undefined };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { anno, vista } = await leggi(params);
  return metadati(vista, anno);
}

export default async function Page({ params, searchParams }: Props) {
  const { anno, vista } = await leggi(params);
  if (anno === ANNO_PREDEFINITO) permanentRedirect(percorso(anno, vista));
  return <VistaAppalti vista={vista} anno={anno} sp={await searchParams} />;
}
