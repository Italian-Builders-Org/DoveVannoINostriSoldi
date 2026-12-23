import type { Metadata } from "next";

import { PUBLIC_SITE_URL } from "@/lib/site";

import { NORMATIVA_PATH } from "../shared";
import { NormativaShell } from "./normativa-shell";

const title = "Normativa versionata";
const description =
  "Archivio storico della normativa italiana da Normattiva: statistiche su oltre 205 mila atti ed esploratore delle leggi simbolo.";

export const revalidate = 86_400;

export const metadata: Metadata = {
  title: `DVNS Law · ${title}`,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${NORMATIVA_PATH}` },
  openGraph: { type: "article", title: `DVNS Law · ${title}`, description, url: `${PUBLIC_SITE_URL}${NORMATIVA_PATH}`, locale: "it_IT" },
};

export default function NormativaPage() {
  return <NormativaShell selectedCodice={null} />;
}