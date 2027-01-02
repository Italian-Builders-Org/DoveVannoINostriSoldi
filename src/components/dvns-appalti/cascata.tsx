import type { Kpi } from "@/lib/dvns-appalti/modello";
import { euro, intero } from "@/lib/dvns-appalti/testo";

import s from "./appalti.module.css";

/** Dal valore dichiarato a quello che usiamo, un passaggio alla volta. */
export function Cascata({ k }: { k: Kpi }) {
  const w = (v: number) => `${Math.max(0, (100 * v) / (k.dichiarato || 1))}%`;
  const passi = [
    { nome: "Valore dichiarato", nota: "La somma di tutti gli importi, così come sono nella fonte", da: 0, v: k.dichiarato, tipo: "totale" },
    { nome: "Importi non attendibili", nota: `${intero(k.anomali)} contratti con errori evidenti o tetti ricopiati`, da: k.valore, v: k.dichiarato - k.valore, tipo: "meno" },
    { nome: "Valore che usiamo", nota: "È la base di tutte le cifre di DVNS Appalti", da: 0, v: k.valore, tipo: "pieno" },
    { nome: "Tetti degli accordi quadro", nota: `${intero(k.accordiQuadro)} accordi: massimali, non ordini`, da: k.valoreSenzaQuadri, v: k.valoreQuadri, tipo: "meno" },
    { nome: "Senza gli accordi quadro", nota: "Restano i contratti e i singoli ordini", da: 0, v: k.valoreSenzaQuadri, tipo: "totale" },
  ];
  return (
    <ol className={s.cascata} aria-label="Dal valore dichiarato al valore che usiamo">
      {passi.map((p) => (
        <li key={p.nome} data-tipo={p.tipo}>
          <span><b>{p.nome}</b><small>{p.nota}</small></span>
          <strong>{p.tipo === "meno" ? "−" : ""}{euro(p.v, k.dichiarato)}</strong>
          <i aria-hidden="true"><b style={{ marginLeft: w(p.da), width: w(p.v) }} /></i>
        </li>
      ))}
    </ol>
  );
}
