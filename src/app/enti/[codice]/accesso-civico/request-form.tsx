"use client";

import { useId, useState } from "react";
import {
  buildRequestText,
  DEFAULT_OFFICE,
  mailtoHref,
  missingFields,
  type Identification,
  type RequiredField,
} from "@/lib/accesso-civico/request";
import styles from "./accesso-civico.module.css";

export type Recipient = Readonly<{ tipo: "PEC" | "Email" | "Online"; valore: string; ufficio: string }>;

type Props = Readonly<{ code: string; entityName: string; recipients: readonly Recipient[]; preferred: string }>;

type TextField = "ente" | "ufficio" | "nome" | "cognome" | "recapito" | "natoA" | "natoIl" | "residenza";

const LABELS: Record<RequiredField, string> = { documenti: "Cosa chiedi", nome: "Nome", cognome: "Cognome", recapito: "Email o PEC" };

const italianDate = (value: string) => value.split("-").reverse().join("/");

export function RequestForm({ code, entityName, recipients, preferred }: Props) {
  const prefix = useId();
  const [values, setValues] = useState({
    destinatario: preferred, ente: entityName, ufficio: DEFAULT_OFFICE, documenti: "", nome: "", cognome: "",
    recapito: "", natoA: "", natoIl: "", residenza: "", identificazione: "documento" as Identification,
  });
  const [checked, setChecked] = useState(false);
  const [copied, setCopied] = useState(false);

  const request = { ...values, natoIl: values.natoIl ? italianDate(values.natoIl) : "" };
  const missing = missingFields(request);
  const text = buildRequestText(request);
  const recipient = recipients.find((item) => item.valore === values.destinatario);
  const email = recipient && recipient.tipo !== "Online" ? mailtoHref(recipient.valore) : null;
  const incomplete = checked && missing.length > 0;

  const set = (key: keyof typeof values) => (event: { target: { value: string } }) => {
    setCopied(false);
    setValues((current) => ({ ...current, [key]: event.target.value }));
  };

  const complete = () => {
    setChecked(true);
    if (missing.length === 0) return true;
    document.getElementById(`${prefix}${missing[0]}`)?.focus();
    return false;
  };

  const copy = async () => {
    if (!complete()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      (document.getElementById(`${prefix}testo`) as HTMLTextAreaElement | null)?.select();
    }
  };

  const download = () => {
    if (!complete()) return;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `accesso-civico-${code}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const field = (key: TextField, label: string, { type = "text", autoComplete = "off", wide = false } = {}) => {
    const required = key in LABELS;
    return (
      <label className={wide ? `${styles.field} ${styles.wide}` : styles.field} htmlFor={`${prefix}${key}`}>
        <span>{label}</span>
        <input
          className="input"
          id={`${prefix}${key}`}
          type={type}
          autoComplete={autoComplete}
          value={values[key]}
          onChange={set(key)}
          required={required}
          aria-invalid={incomplete && missing.includes(key as RequiredField) ? true : undefined}
        />
      </label>
    );
  };

  return (
    <section className="panel" aria-labelledby={`${prefix}titolo`}>
      <div className={styles.formHead}>
        <h2 className="panel-title" id={`${prefix}titolo`}>Richiesta</h2>
        <span className="tag tag-neutral">Resta nel browser</span>
      </div>

      <div className={styles.form}>
        <label className={`${styles.field} ${styles.wide}`} htmlFor={`${prefix}destinatario`}>
          <span>Invia a</span>
          <select className="input" id={`${prefix}destinatario`} value={values.destinatario} onChange={set("destinatario")}>
            <option value="">Scegli</option>
            {recipients.map((item) => (
              <option key={item.valore} value={item.valore}>
                {item.tipo === "Online" ? `Online · ${item.ufficio}` : `${item.tipo} · ${item.ufficio} · ${item.valore}`}
              </option>
            ))}
          </select>
        </label>
        {field("ente", "Ente")}
        {field("ufficio", "Ufficio")}
        <label className={`${styles.field} ${styles.wide}`} htmlFor={`${prefix}documenti`}>
          <span>{LABELS.documenti}</span>
          <textarea
            className="input"
            id={`${prefix}documenti`}
            value={values.documenti}
            onChange={set("documenti")}
            placeholder="Documento, ufficio, periodo"
            required
            aria-invalid={incomplete && missing.includes("documenti") ? true : undefined}
          />
        </label>
        {field("nome", LABELS.nome, { autoComplete: "given-name" })}
        {field("cognome", LABELS.cognome, { autoComplete: "family-name" })}
        {field("recapito", LABELS.recapito, { type: "email", autoComplete: "email" })}
        <label className={styles.field} htmlFor={`${prefix}identificazione`}>
          <span>Identificazione</span>
          <select className="input" id={`${prefix}identificazione`} value={values.identificazione} onChange={set("identificazione")}>
            <option value="documento">Documento allegato</option>
            <option value="firma-digitale">Firma digitale</option>
            <option value="pec">PEC personale</option>
          </select>
        </label>
        {field("natoA", "Nato a")}
        {field("natoIl", "Data di nascita", { type: "date", autoComplete: "bday" })}
        {field("residenza", "Residenza", { autoComplete: "street-address", wide: true })}
      </div>

      <label className={styles.field} htmlFor={`${prefix}testo`}>
        <span>Testo</span>
        <textarea className={`input ${styles.preview}`} id={`${prefix}testo`} value={text} readOnly />
      </label>

      <div className={styles.actions}>
        <button type="button" className="btn btn-primary" onClick={copy}>Copia</button>
        <button type="button" className="btn btn-secondary" onClick={download}>Scarica</button>
        {email ? <a className="btn btn-secondary" href={email} onClick={(event) => { if (!complete()) event.preventDefault(); }}>Apri email</a> : null}
        {recipient?.tipo === "Online" ? <a className="btn btn-secondary link-external" href={recipient.valore} target="_blank" rel="noreferrer">Apri modulo</a> : null}
      </div>
      <p className={styles.status} role="status">
        {incomplete ? `Mancano: ${missing.map((key) => LABELS[key]).join(", ")}` : copied ? "Copiata" : ""}
      </p>
    </section>
  );
}
