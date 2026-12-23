"use client";

import { useRef, useState, type FormEvent } from "react";

import { WAITLIST_ENDPOINT, WAITLIST_INTEREST_MAX, WAITLIST_PROFILES } from "@/lib/dvns-law-waitlist";

import styles from "./normativa.module.css";

type State = { status: "idle" | "sending" | "done" } | { status: "error"; message: string };
const OFFLINE = "Non siamo riusciti a salvare il tuo contatto. Riprova tra qualche minuto.";

export function WaitlistForm() {
  const [state, setState] = useState<State>({ status: "idle" });
  const done = useRef<HTMLParagraphElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.status === "sending") return;
    const form = new FormData(event.currentTarget);
    setState({ status: "sending" });
    try {
      const response = await fetch(WAITLIST_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: form.get("email"),
          profile: form.get("profile"),
          interest: form.get("interest"),
          consent: form.get("consent") === "on",
          website: form.get("website"),
        }),
        signal: AbortSignal.timeout(12_000),
      });
      const result = (await response.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      if (!response.ok || !result?.ok) return setState({ status: "error", message: result?.message ?? OFFLINE });
      setState({ status: "done" });
      requestAnimationFrame(() => done.current?.focus());
    } catch {
      setState({ status: "error", message: OFFLINE });
    }
  }

  if (state.status === "done") {
    return <p ref={done} tabIndex={-1} className={styles.done}><strong>Grazie.</strong> Abbiamo ricevuto il tuo contatto.</p>;
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label>
        <span>La tua email</span>
        <input name="email" type="email" autoComplete="email" maxLength={254} required placeholder="nome@studio.it" />
      </label>
      <label>
        <span>Chi sei</span>
        <select name="profile" required defaultValue="">
          <option value="" disabled>Scegli un profilo</option>
          {WAITLIST_PROFILES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label>
        <span>Che cosa ti interessa di questo lavoro? <small>Facoltativo</small></span>
        <textarea name="interest" rows={3} maxLength={WAITLIST_INTEREST_MAX} />
      </label>
      <label className={styles.trap} aria-hidden="true">
        Lascia vuoto questo campo
        <input name="website" type="text" tabIndex={-1} autoComplete="off" />
      </label>
      <label className={styles.consent}>
        <input name="consent" type="checkbox" required />
        <span>Potete scrivermi su questo studio e sui progetti che ne nasceranno. Ho letto l&apos;<a href="/privacy#contatti-dvns-law">informativa privacy</a>.</span>
      </label>
      <button type="submit" className="btn btn-primary" disabled={state.status === "sending"}>
        {state.status === "sending" ? "Invio in corso" : "Invia"}
      </button>
      <p role="alert" className={styles.error}>{state.status === "error" ? state.message : ""}</p>
    </form>
  );
}
