"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { REPORT_KINDS, REPORT_TEXT_MAX, reportMailto, reportMessage, type ReportKind } from "@/lib/comuni-map/report";
import { SUPPORT_EMAIL } from "@/lib/site";
import styles from "./mappa.module.css";

export type ReportSubject = Readonly<{ place: string; metric: string; year: string; value: string; link: string }>;

/** A short form that writes the email for the reader; nothing is sent or kept by the site. */
export function ReportDialog({ subject, onClose }: Readonly<{ subject: ReportSubject; onClose: () => void }>) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [kind, setKind] = useState<ReportKind>("sbagliato");
  const [text, setText] = useState("");
  const [source, setSource] = useState("");
  const [state, setState] = useState<"" | "missing" | "opened" | "copied" | "manual">("");
  useEffect(() => { const node = dialog.current; if (node && !node.open) node.showModal(); }, []);
  const report = { ...subject, kind, text, source };
  const message = reportMessage(report);

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="mappa-segnala-titolo" onClose={onClose} onClick={(event) => { if (event.target === dialog.current) dialog.current?.close(); }}>
      <form className={styles.dialogBody} onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) { setState("missing"); return; }
        window.location.href = reportMailto(report);
        setState("opened");
      }}>
        <header className={styles.dialogHead}>
          <h2 id="mappa-segnala-titolo">Segnala un errore o un dato mancante</h2>
          <button type="button" className={styles.iconButton} aria-label="Chiudi" onClick={() => dialog.current?.close()}><Icon name="close" size={20} /></button>
        </header>
        <p className={styles.dialogPlace}><strong>{subject.place}</strong><span>{subject.metric}, {subject.year}: {subject.value}</span></p>
        <fieldset className={styles.kinds}>
          <legend>Cosa vuoi segnalare</legend>
          {REPORT_KINDS.map((item) => (
            <label key={item.id}><input type="radio" name="tipo" value={item.id} checked={kind === item.id} onChange={() => setKind(item.id)} />{item.label}</label>
          ))}
        </fieldset>
        <label className={styles.field}>Descrizione
          <textarea rows={4} maxLength={REPORT_TEXT_MAX} value={text} aria-invalid={state === "missing"} aria-describedby={state === "missing" ? "mappa-segnala-stato" : undefined}
            onChange={(event) => { setText(event.target.value); if (state === "missing") setState(""); }} />
        </label>
        <label className={styles.field}>Fonte da controllare, facoltativa
          <input type="text" inputMode="url" maxLength={500} value={source} placeholder="Link a un documento o a una pagina" onChange={(event) => setSource(event.target.value)} />
        </label>
        <p className={styles.small}>Si apre il tuo programma di posta con il messaggio già scritto per {SUPPORT_EMAIL}. Il sito non lo invia e non lo conserva.</p>
        <p id="mappa-segnala-stato" className={styles.dialogState} role="status">
          {state === "missing" ? "Scrivi cosa hai notato." : state === "opened" ? "Messaggio pronto: invialo dal tuo programma di posta. Se non si è aperto, copia il testo." : state === "copied" ? "Testo copiato." : state === "manual" ? "Copia automatica non riuscita: seleziona il testo qui sotto." : ""}
        </p>
        {state === "manual" ? <textarea className={styles.manual} readOnly rows={6} aria-label="Testo della segnalazione" value={`A: ${SUPPORT_EMAIL}\nOggetto: ${message.subject}\n\n${message.body}`} onFocus={(event) => event.target.select()} /> : null}
        <div className={styles.dialogActions}>
          <button type="submit" className="btn"><Icon name="mail" size={18} />Apri l&apos;email</button>
          <button type="button" className="btn btn-secondary" onClick={() => {
            if (!text.trim()) { setState("missing"); return; }
            const copy = navigator.clipboard?.writeText(`A: ${SUPPORT_EMAIL}\nOggetto: ${message.subject}\n\n${message.body}`) ?? Promise.reject(new Error("clipboard"));
            copy.then(() => setState("copied"), () => setState("manual"));
          }}><Icon name="copy" size={18} />Copia il testo</button>
        </div>
      </form>
    </dialog>
  );
}
