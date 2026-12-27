import type { Metadata } from "next";
import { RULES } from "@/lib/os/model";
import { readAccess } from "@/lib/os/session";
import s from "../forum.module.css";

export const metadata: Metadata = { title: "Regole" };

export default async function RulesPage() {
  await readAccess();
  return (
    <div className={s.page}>
      <h1>Regole</h1>
      <ol className={s.rules}>{RULES.map(([rule, why]) => <li key={rule}><strong>{rule}</strong><p>{why}</p></li>)}</ol>
      <p>Chi trova un testo che non le rispetta può segnalarlo. Decide una persona, con un motivo scritto: il testo viene tolto e, nei casi gravi o ripetuti, l&apos;account viene sospeso.</p>
    </div>
  );
}
