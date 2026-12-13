import type { Metadata } from "next";
import Link from "next/link";

import { SuperbolloClient } from "@/app/simulatori/superbollo/SuperbolloClient";
import {
  loadSimulatoriSuperbollo,
  SimulatoriSuperbolloUnavailableError,
} from "@/lib/simulatori/superbollo-store";
import { PUBLIC_SITE_URL } from "@/lib/site";

const PATH = "/simulatori/superbollo";
const title = "Simulatore superbollo";
const description =
  "Stima illustrativa del costo dello sconto 185-200 kW e dell'abolizione del superbollo, con gettito indotto da nuove immatricolazioni. Dati con fonti, ipotesi esplicite.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: `${PUBLIC_SITE_URL}${PATH}` },
  robots: { index: false, follow: true },
};

export const dynamic = "force-dynamic";

function Unavailable() {
  return (
    <main className="shell page">
      <div className="page-intro">
        <h1>{title}</h1>
        <p>
          Dati temporaneamente non disponibili. Senza lo snapshot verificato non mostriamo numeri nel
          simulatore.
        </p>
        <p>
          <Link href="/simulatori">Torna all&apos;indice Simulatori</Link>
        </p>
      </div>
    </main>
  );
}

export default async function SuperbolloSimulatorePage() {
  let snapshot;
  try {
    snapshot = await loadSimulatoriSuperbollo();
  } catch (error) {
    if (error instanceof SimulatoriSuperbolloUnavailableError) return <Unavailable />;
    throw error;
  }

  const misura = snapshot.misure.find((m) => m.id === "superbollo");

  return (
    <main className="shell page">
      <div className="page-intro">
        <p style={{ margin: 0 }}>
          <Link href="/simulatori">Simulatori</Link>
        </p>
        <h1>{misura?.titolo ?? title}</h1>
        <p>{misura?.descrizione}</p>
        {misura?.normaAttuale && (
          <p style={{ fontSize: "0.95rem", color: "#444" }}>
            <strong>Norma di riferimento:</strong> {misura.normaAttuale}
          </p>
        )}
      </div>
      <SuperbolloClient snapshot={snapshot} />
    </main>
  );
}