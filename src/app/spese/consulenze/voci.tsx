"use client";

import { useId, useState } from "react";

import { Colonne } from "@/components/dossier/colonne";
import dossier from "@/components/dossier/dossier.module.css";
import { euro, importo, numero, semplice } from "@/components/dossier/formato";
import type { VoceConsulenza } from "@/lib/consulenze-voci";

const PASSO = 10;

export function VociConsulenza({ anni, voci, ministeri }: Readonly<{ anni: readonly number[]; voci: readonly VoceConsulenza[]; ministeri: readonly string[] }>) {
  const id = useId();
  const [testo, setTesto] = useState("");
  const [ministero, setMinistero] = useState("");
  const [quante, setQuante] = useState(PASSO);
  const [aperta, setAperta] = useState<string | null>(null);
  const parole = semplice(testo).split(/\s+/u).filter(Boolean);
  const trovate = voci.filter((v) => (!ministero || v.ministero === ministero) && parole.every((p) => semplice(`${v.nome} ${v.ufficio}`).includes(p)));
  const ultimo = anni.at(-1)!;
  const cambia = (f: () => void) => { f(); setQuante(PASSO); setAperta(null); };
  return (
    <div data-cerca-voci>
      <div className={dossier.filtri}>
        <p><label htmlFor={`${id}t`}>Cerca nelle voci di spesa</label>
          <input id={`${id}t`} type="search" value={testo} maxLength={60} placeholder="Per esempio PNRR, traffico, prezzi" autoComplete="off" onChange={(e) => cambia(() => setTesto(e.target.value))} /></p>
        <p><label htmlFor={`${id}m`}>Ministero</label>
          <select id={`${id}m`} value={ministero} onChange={(e) => cambia(() => setMinistero(e.target.value))}>
            <option value="">Tutti</option>
            {ministeri.map((m) => <option key={m}>{m}</option>)}
          </select></p>
      </div>
      <p role="status" className={dossier.nota}>
        {trovate.length === 0 ? "Nessuna voce trovata." : `${numero(trovate.length)} ${trovate.length === 1 ? "voce" : "voci"}, dalla più pagata nel ${ultimo}`}
      </p>
      <ol className={dossier.voci}>
        {trovate.slice(0, quante).map((v) => {
          const aperto = aperta === v.id;
          const valore = v.pagato.at(-1)!;
          return (
            <li key={v.id} data-voce={v.id}>
              <button type="button" aria-expanded={aperto} onClick={() => setAperta(aperto ? null : v.id)}>
                <span><small>{v.ministero} · {v.tipo === "studi" ? "consulenze e studi" : "collaborazioni"}</small><span className={aperto ? undefined : dossier.breve}>{v.nome}</span></span>
                <strong>{valore === null ? <>Assente<small>non è nel Rendiconto {ultimo}</small></> : <>{importo(valore)}<small>pagati nel {ultimo}</small></>}</strong>
              </button>
              <Colonne anni={anni} valori={v.pagato} nome={v.nome} />
              {aperto && (
                <div className={dossier.storia}>
                  <p className={dossier.nota}>{v.ufficio}, capitolo {v.capitolo}, piano di gestione {v.piano}.</p>
                  <p>{anni.map((y, i) => `${y}: ${v.pagato[i] === null ? "voce assente" : euro(v.pagato[i]!)}`).join(" · ")}</p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {trovate.length > quante && <button type="button" className={dossier.altre} onClick={() => setQuante(quante + 20)}>Mostra altre voci</button>}
    </div>
  );
}
