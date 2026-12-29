import { publicPageMetadata } from "@/lib/page-metadata";
import { ImmersiveBackLink } from "@/components/immersive-back-link";

import { ExIlvaUnavailableError, loadExIlva } from "@/lib/ex-ilva-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

import { ExIlvaImmersiveShell } from "./ex-ilva-immersive-shell";

const PATH = "/mappe/ex-ilva";

export const metadata = publicPageMetadata({
  path: "/mappe/ex-ilva",
  title: "L'ex Ilva nel tempo",
  description:
    "Modello 3D dello stabilimento di Taranto dal 1955 a oggi: impianti, eventi e soldi pubblici anno per anno, con le stesse fonti dello studio.",
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  openGraph: {
    type: "website",
    title: "L'ex Ilva nel tempo",
    description:
      "Modello 3D dello stabilimento di Taranto dal 1955 a oggi: impianti, eventi e soldi pubblici anno per anno.",
    url: `${PUBLIC_SITE_URL}${PATH}`,
    locale: "it_IT",
  },
});

export const dynamic = "force-dynamic";

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <h1>L&apos;ex Ilva nel tempo</h1>
        <p>Dati temporaneamente non disponibili: senza lo snapshot verificato non mostriamo la mappa.</p>
        <ImmersiveBackLink />
      </div>
    </main>
  );
}

export default async function ExIlvaImmersiveMapPage() {
  let data;
  try {
    data = await loadExIlva();
  } catch (error) {
    if (error instanceof ExIlvaUnavailableError) return <Unavailable />;
    throw error;
  }
  return <ExIlvaImmersiveShell byYear={data.byYear} observedYear={data.observedYear} />;
}