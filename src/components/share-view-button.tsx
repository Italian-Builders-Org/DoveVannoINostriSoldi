"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { shareableViewUrl } from "@/lib/frontend-exploration";
import styles from "./share-view-button.module.css";

export function ShareViewButton() {
  const [status, setStatus] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => { if (manualUrl) { input.current?.focus(); input.current?.select(); } }, [manualUrl]);

  async function copyView() {
    const url = shareableViewUrl(window.location.href);
    // Phones and tablets open the system sheet (WhatsApp, Telegram, Instagram); a mouse keeps the plain copy.
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: document.title, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setManualUrl("");
      setStatus("Link copiato, con i filtri selezionati.");
    } catch {
      setManualUrl(url);
      setStatus("Copia il link dal campo qui sotto.");
    }
  }
  function close() { setManualUrl(""); setStatus(""); trigger.current?.focus(); }

  return <div className={styles.share}>
    <button ref={trigger} type="button" className={styles.trigger} onClick={copyView}><span className={styles.triggerText}>Condividi<span className={styles.triggerExtra}> questa vista</span></span> <Icon name="share" size={16} /></button>
    {status ? <span role="status" className={styles.status}>{status}</span> : null}
    {manualUrl ? <div className={styles.fallback} onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
      <label htmlFor={id}>Link alla vista corrente</label>
      <input ref={input} id={id} value={manualUrl} readOnly onFocus={(event) => event.target.select()} />
      <button type="button" onClick={close}>Chiudi</button>
    </div> : null}
  </div>;
}
