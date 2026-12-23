import type { Metadata } from "next";

import { listDvnsLawFeaturedCodici, loadDvnsLawFeaturedAct } from "@/lib/dvns-law-versioning";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { NORMATIVA_PATH } from "../../shared";
import { NormativaShell } from "../normativa-shell";

export const revalidate = 86_400;

type Params = Promise<{ codice: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { codice } = await params;
  const decoded = decodeURIComponent(codice);
  const act = loadDvnsLawFeaturedAct(decoded);
  const title = act ? act.titolo : `Atto ${decoded}`;
  const description = act
    ? `Timeline, testo vigente e diff per ${act.titolo} (${act.codice}) nell'archivio DVNS Law.`
    : `Scheda normativa ${decoded} nella vetrina DVNS Law.`;
  const url = `${PUBLIC_SITE_URL}${NORMATIVA_PATH}/${encodeURIComponent(decoded)}`;
  return {
    title: `DVNS Law · ${title}`,
    description,
    alternates: { canonical: url },
    openGraph: { type: "article", title: `DVNS Law · ${title}`, description, url, locale: "it_IT" },
  };
}

export function generateStaticParams() {
  return listDvnsLawFeaturedCodici().map((codice) => ({ codice }));
}

export default async function NormativaActPage({ params }: { params: Params }) {
  const { codice } = await params;
  const decoded = decodeURIComponent(codice);
  return <NormativaShell selectedCodice={decoded} />;
}