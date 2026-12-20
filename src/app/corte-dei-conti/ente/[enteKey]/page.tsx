import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CorteDeiContiEnteScheda } from "@/components/corte-dei-conti/ente-scheda";
import styles from "@/components/corte-dei-conti/corte-dei-conti.module.css";
import { DATA_PATH } from "@/lib/corte-dei-conti";
import { CorteDeiContiUnavailableError, loadCorteDeiContiEnte } from "@/lib/corte-dei-conti-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ enteKey: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { enteKey } = await params;
  const decoded = decodeURIComponent(enteKey);
  try {
    const view = await loadCorteDeiContiEnte(decoded);
    if (!view) return {};
    const title = `${view.ente.enteNormalizzato}: delibere Corte dei conti`;
    const description = `Dal ${view.ente.primoAnno} al ${view.ente.ultimoAnno}: ${view.ente.totalePrimarie} delibere primarie, ${view.ente.criticheG4Plus} con criticità elevata.`;
    const path = `${DATA_PATH}/ente/${encodeURIComponent(decoded)}`;
    return {
      title,
      description,
      alternates: { canonical: `${PUBLIC_SITE_URL}${path}` },
      openGraph: { type: "website", title, description, url: `${PUBLIC_SITE_URL}${path}`, locale: "it_IT" },
    };
  } catch {
    return {};
  }
}

export default async function CorteDeiContiEntePage({ params }: Props) {
  const { enteKey } = await params;
  const decoded = decodeURIComponent(enteKey);
  let view;
  try {
    view = await loadCorteDeiContiEnte(decoded);
  } catch (error) {
    if (error instanceof CorteDeiContiUnavailableError) notFound();
    throw error;
  }
  if (!view) notFound();
  return (
    <main className={`shell ${styles.report}`}>
      <CorteDeiContiEnteScheda ente={view.ente} delibere={view.delibere} />
    </main>
  );
}