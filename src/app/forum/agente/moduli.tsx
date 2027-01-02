"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { discussionPath, type Draft } from "@/lib/os/model";
import { Area, ErrorText, Field, Icon, TopicChoice, useOsForm } from "../interazioni";
import s from "../forum.module.css";
import { decidiBozza, rispondiAgente, scollega } from "./azioni";

export function ConsentForm({ request }: { request: string }) {
  const { state, pending, form } = useOsForm(rispondiAgente);
  useEffect(() => { if (state.done) window.location.assign(state.done); }, [state.done]);
  // A program on the computer may open without replacing this page.
  if (state.done) return <p role="status">Fatto. Torna al tuo assistente.</p>;
  return (
    <form {...form} className={s.stackTight}>
      <input type="hidden" name="richiesta" value={request} />
      <ErrorText state={state} />
      <div className={s.buttons}>
        <button className={s.button} name="scelta" value="si" disabled={pending}>Collega</button>
        <button className={`${s.button} ${s.quiet}`} name="scelta" value="no" disabled={pending}>Annulla</button>
      </div>
    </form>
  );
}

export function DisconnectForm({ id, name }: { id: string; name: string }) {
  const { state, pending, form } = useOsForm(scollega);
  return (
    <form {...form}>
      <input type="hidden" name="id" value={id} />
      <button className={s.plain} disabled={pending} aria-label={`Scollega ${name}`}><Icon sign="close" />Scollega</button>
      <ErrorText state={state} />
    </form>
  );
}

export function CopyAddress({ value, what, block = false }: { value: string; what: string; block?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={s.buttons}>
      {block ? <pre><code>{value}</code></pre> : <code>{value}</code>}
      <button type="button" className={`${s.button} ${s.quiet}`} aria-label={`${copied ? "Copiato" : "Copia"}: ${what}`} onClick={async () => {
        try { await navigator.clipboard.writeText(value); setCopied(true); } catch { /* the address is there to select */ }
      }}><Icon sign={copied ? "check" : "copy"} />{copied ? "Copiato" : "Copia"}</button>
    </div>
  );
}

const PUBLISH = { discussione: "Proponi", commento: "Pubblica", issue: "Manda la richiesta" } as const;
const MAX = { discussione: 5_000, commento: 3_000, issue: 500 } as const;

export function DraftForm({ draft }: { draft: Draft }) {
  const { state, pending, form } = useOsForm(decidiBozza);
  const where = draft.discussione !== null && <Link href={discussionPath(draft.discussione, draft.commento ?? undefined)}>{draft.titoloDiscussione}</Link>;
  return (
    <li id={`b${draft.id}`} className={s.rowPlain}>
      <form {...form} className={s.form}>
        <input type="hidden" name="id" value={draft.id} />
        <input type="hidden" name="tipo" value={draft.tipo} />
        <h3>{draft.tipo === "discussione" ? "Nuova discussione" : draft.tipo === "commento" ? <>Commento in «{where}»</> : <>Issue per «{where}»</>}</h3>
        {draft.rispondeA && <p className={s.excerpt}>Risponde a: {draft.rispondeA}</p>}
        {draft.tipo === "discussione" && <Field name="titolo" label="Titolo" max={140} defaultValue={draft.titolo ?? ""} state={state} />}
        <Area name="testo" label={draft.tipo === "issue" ? "Cosa c'è da fare?" : "Testo"} rows={draft.tipo === "discussione" ? 8 : 4} max={MAX[draft.tipo]} defaultValue={draft.testo} state={state} />
        {draft.tipo === "discussione" && <TopicChoice defaultValue={draft.argomenti ?? []} state={state} />}
        <ErrorText state={state} />
        <div className={s.buttons}>
          <button className={s.button} name="scelta" value="si" disabled={pending}>{PUBLISH[draft.tipo]}</button>
          <button className={`${s.button} ${s.quiet}`} name="scelta" value="no" disabled={pending}><Icon sign="trash" />Elimina</button>
        </div>
      </form>
    </li>
  );
}
