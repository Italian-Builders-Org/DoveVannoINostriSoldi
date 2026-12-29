import Link from "next/link";

import dossier from "@/components/dossier/dossier.module.css";
import { importo, pct } from "@/components/dossier/formato";
import { Fonti, Sezione } from "@/components/dossier/parti";
import type { BdapDataset } from "@/lib/bdap-payments";
import { readable } from "@/lib/bilancio-stato";
import { isStateAnnualAccount } from "@/lib/data/state-annual-account";
import { longDate } from "@/lib/format";

/** The source prints ministries in capitals. */
export function nomeAmministrazione(nome: string): string {
  if (nome !== nome.toUpperCase()) return readable(nome);
  const testo = readable(nome.toLowerCase()).replace("made in italy", "made in Italy");
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}

export type Voce = Readonly<{ code: string | null; label: string; value: number; href?: string }>;

/** Bars from zero, all on the scale of the largest item; the share is on `totale`. */
export function Voci({ voci, totale, mostra = 12, altre }: Readonly<{ voci: readonly Voce[]; totale: number; mostra?: number; altre?: string }>) {
  const massimo = Math.max(...voci.map((v) => v.value), 1);
  const riga = (v: Voce) => (
    <li key={v.code ?? v.label}>
      <span>{v.href ? <Link prefetch={false} href={v.href}>{nomeAmministrazione(v.label)}</Link> : nomeAmministrazione(v.label)}</span>
      <strong>{importo(v.value * 100)}</strong>
      <i aria-hidden="true"><b style={{ width: `${Math.max(0, (100 * v.value) / massimo)}%` }} /></i>
      <small>{pct(v.value, totale)} del totale</small>
    </li>
  );
  const resto = voci.slice(mostra);
  return (
    <>
      <ol className={dossier.barre}>{voci.slice(0, mostra).map(riga)}</ol>
      {resto.length > 0 && <details className="table-details"><summary>{altre ?? `Mostra le altre ${resto.length}`}</summary><ol className={dossier.barre}>{resto.map(riga)}</ol></details>}
    </>
  );
}

const NOMI = { mission: "Pagamenti per missione", missionAdministration: "Pagamenti per missione e amministrazione", administrationEconomic: "Pagamenti per amministrazione e tipo di spesa" };

export function FontiRilascio({ dati, periodo, letto }: Readonly<{ dati: readonly (BdapDataset | null)[]; periodo: string; letto: string }>) {
  const rilasci = dati.filter((d): d is BdapDataset => d !== null);
  const annuale = rilasci.some(isStateAnnualAccount);
  return (
    <Sezione id="fonti" titolo="Fonti">
      <Fonti
        fonti={(annuale ? rilasci.slice(0, 1) : rilasci).map((d) => ({
          id: d.packageId,
          nome: annuale ? "Rendiconto dello Stato, spese per capitolo" : NOMI[d.dimension as keyof typeof NOMI] ?? d.title,
          ente: "Ragioneria generale dello Stato, OpenBDAP",
          url: annuale ? d.apiUrl : d.csvUrl,
          periodo: d.metadataModified ? `${periodo}, pubblicato il ${longDate(d.metadataModified)}` : periodo,
        }))}
        aggiornato={letto}
      />
    </Sezione>
  );
}

/** Shown only when the page answers with a stored copy. */
export function Avviso({ annuale, anno, data }: Readonly<{ annuale: boolean; anno: number; data: string }>) {
  return (
    <p className={dossier.nota} role="status" data-copia>
      {annuale
        ? `Il portale della Ragioneria in questo momento non risponde: questi sono i conti definitivi del ${anno}, scaricati il ${longDate(data)}. I pagamenti dei mesi più recenti torneranno quando il portale sarà di nuovo raggiungibile.`
        : `Il portale della Ragioneria in questo momento non risponde: questi sono gli ultimi dati letti, il ${longDate(data)}.`}
    </p>
  );
}
