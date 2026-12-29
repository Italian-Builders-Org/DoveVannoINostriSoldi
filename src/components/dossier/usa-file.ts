"use client";

import { useEffect, useState } from "react";

const richieste = new Map<string, Promise<unknown>>();
function scarica<T>(url: string): Promise<T> {
  const richiesta = richieste.get(url) ?? fetch(url).then((r) => {
    if (!r.ok) throw new Error(String(r.status));
    return r.json() as Promise<unknown>;
  }).catch((error: unknown) => { richieste.delete(url); throw error; });
  richieste.set(url, richiesta);
  return richiesta as Promise<T>;
}

/** A static data file, downloaded once and only when a reader opens a part of the page that needs it. */
export function useFile<T>(url: string, serve: boolean) {
  const [dati, setDati] = useState<T | null>(null);
  const [errore, setErrore] = useState(false);
  const [prova, setProva] = useState(0);
  useEffect(() => {
    if (!serve || dati) return;
    let vivo = true;
    scarica<T>(url).then((d) => { if (vivo) { setDati(d); setErrore(false); } }, () => { if (vivo) setErrore(true); });
    return () => { vivo = false; };
  }, [serve, dati, prova, url]);
  return { dati, errore, riprova: () => { setErrore(false); setProva((n) => n + 1); } };
}
