"use client";

import { Fragment, useId, useState, type MouseEvent, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import styles from "@/components/accesso-civico/accesso-civico.module.css";
import {
  buildRequestText,
  DEFAULT_OFFICE,
  mailtoHref,
  missingFields,
  previewSegments,
  type Identification,
  type RequiredField,
  type Segment,
} from "@/lib/accesso-civico/request";

export type Recipient = Readonly<{ tipo: "PEC" | "Email" | "Online"; valore: string; ufficio: string }>;

type Props = Readonly<{
  code: string;
  entityName: string;
  recipients: readonly Recipient[];
  others: readonly Recipient[];
  preferred: string;
  documento: string | null;
  channelNote: ReactNode;
}>;

type TextField = "ente" | "ufficio" | "nome" | "cognome" | "recapito" | "natoA" | "natoIl" | "residenza";

const LABELS: Record<RequiredField, string> = { documenti: "Cosa chiedi", nome: "Nome", cognome: "Cognome", recapito: "Email o PEC" };
const SIGNATURES: readonly (readonly [Identification, string])[] = [["documento", "Documento"], ["firma-digitale", "Firma digitale"], ["pec", "PEC personale"]];

const italianDate = (value: string) => value.split("-").reverse().join("/");

function splitLetter(segments: readonly Segment[]): [Segment[], Segment[]] {
  const head: Segment[] = [];
  const body: Segment[] = [];
  let split = false;
  for (const segment of segments) {
    const at = split || segment.blank ? -1 : segment.text.indexOf("\n\n");
    if (split) body.push(segment);
    else if (at < 0) head.push(segment);
    else {
      head.push({ text: segment.text.slice(0, at), blank: false });
      body.push({ text: segment.text.slice(at + 2), blank: false });
      split = true;
    }
  }
  return [head, body];
}

const render = (segments: readonly Segment[]) => segments.map((segment, index) => {
  if (segment.blank) return <mark key={index} className={styles.blank}>{segment.text}</mark>;
  return segment.text.split(/(Oggetto: [^\n]*)/u).map((part, at) => at % 2 ? <strong key={`${index}-${at}`}>{part}</strong> : part);
});

export function Composer({ code, entityName, recipients, others, preferred, documento, channelNote }: Props) {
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
  const [head, body] = splitLetter(previewSegments(request));
  const recipient = [...recipients, ...others].find((item) => item.valore === values.destinatario);
  const email = recipient && recipient.tipo !== "Online" ? mailtoHref(recipient.valore) : null;
  const online = recipient?.tipo === "Online" ? recipient.valore : null;
  const incomplete = checked && missing.length > 0;

  const update = (key: keyof typeof values, value: string) => {
    setCopied(false);
    setValues((current) => ({ ...current, [key]: value }));
  };

  const complete = () => {
    setChecked(true);
    if (missing.length === 0) return true;
    document.getElementById(`${prefix}${missing[0]}`)?.focus();
    return false;
  };

  const write = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      const letter = document.getElementById(`${prefix}lettera`);
      if (letter) window.getSelection()?.selectAllChildren(letter);
    }
  };

  const copy = () => {
    if (complete()) void write();
  };

  const openEmail = (event: MouseEvent) => {
    if (complete()) void write();
    else event.preventDefault();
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
          onChange={(event) => update(key, event.target.value)}
          required={required}
          aria-invalid={incomplete && missing.includes(key as RequiredField) ? true : undefined}
        />
      </label>
    );
  };

  const option = (item: Recipient) => (
    <label key={item.valore} className={styles.option}>
      <input
        type="radio"
        name={`${prefix}destinatario`}
        value={item.valore}
        checked={values.destinatario === item.valore}
        onChange={() => update("destinatario", item.valore)}
      />
      <span>
        <strong>{item.ufficio}</strong>
        {item.tipo === "Online" ? null : <small>{item.valore}</small>}
      </span>
      {item.tipo === "Online" ? null : <span className="tag tag-neutral">{item.tipo}</span>}
    </label>
  );

  return (
    <div className={styles.workspace}>
      <div className={styles.steps}>
        <section aria-labelledby={`${prefix}passo1`}>
          <h2 className={styles.stepTitle} id={`${prefix}passo1`}><span aria-hidden="true">1</span>A chi</h2>
          {channelNote}
          {recipients.length ? (
            <div className={styles.options} role="radiogroup" aria-labelledby={`${prefix}passo1`}>{recipients.map(option)}</div>
          ) : null}
          {others.length ? (
            <details className={styles.more}>
              <summary>Altri recapiti ({others.length})</summary>
              <div className={styles.options} role="radiogroup" aria-label="Altri recapiti">{others.map(option)}</div>
            </details>
          ) : null}
          <div className={styles.fields}>
            {entityName ? null : field("ente", "Ente", { wide: true })}
            {field("ufficio", "Ufficio", { wide: true })}
          </div>
        </section>

        <section aria-labelledby={`${prefix}passo2`}>
          <h2 className={styles.stepTitle} id={`${prefix}passo2`}><span aria-hidden="true">2</span>Cosa</h2>
          <textarea
            className="input"
            id={`${prefix}documenti`}
            aria-label={LABELS.documenti}
            value={values.documenti}
            onChange={(event) => update("documenti", event.target.value)}
            placeholder="Documento, ufficio, periodo"
            required
            aria-invalid={incomplete && missing.includes("documenti") ? true : undefined}
          />
        </section>

        <section aria-labelledby={`${prefix}passo3`}>
          <h2 className={styles.stepTitle} id={`${prefix}passo3`}><span aria-hidden="true">3</span>Chi sei</h2>
          <div className={styles.fields}>
            {field("nome", LABELS.nome, { autoComplete: "given-name" })}
            {field("cognome", LABELS.cognome, { autoComplete: "family-name" })}
            {field("recapito", LABELS.recapito, { type: "email", autoComplete: "email", wide: true })}
          </div>
          <div className={styles.signature}>
            <div className="segmented" role="group" aria-label="Identificazione">
              {SIGNATURES.map(([value, label]) => (
                <button key={value} type="button" aria-pressed={values.identificazione === value} onClick={() => update("identificazione", value)}>{label}</button>
              ))}
            </div>
            {documento === "Sempre" ? <span className="tag tag-accent">Documento obbligatorio</span> : null}
          </div>
          <details className={styles.more}>
            <summary>Nascita e residenza</summary>
            <div className={styles.fields}>
              {field("natoA", "Nato a")}
              {field("natoIl", "Data di nascita", { type: "date", autoComplete: "bday" })}
              {field("residenza", "Residenza", { autoComplete: "street-address", wide: true })}
            </div>
          </details>
        </section>
      </div>

      <section className={styles.sheet} aria-label="Richiesta">
        <div className={styles.sheetHead}>
          <span className={styles.local}><Icon name="check" size={16} />Resta nel browser</span>
        </div>
        <div className={styles.letter} id={`${prefix}lettera`} tabIndex={0} role="document" aria-label="Testo">
          <p className={styles.addressee} lang="it" translate="no">{render(head)}</p>
          <p lang="it" translate="no">{render(body)}</p>
        </div>
        <div className={styles.bar}>
          {email ? <a className="btn btn-primary" href={email} onClick={openEmail}><Icon name="mail" size={18} />Apri email</a> : null}
          {online ? <a className="btn btn-primary" href={online} target="_blank" rel="noreferrer" onClick={() => { if (missing.length === 0) void write(); }}><Icon name="arrow-up-right" size={18} />Apri modulo</a> : null}
          <button type="button" className={email || online ? "btn btn-secondary" : "btn btn-primary"} onClick={copy} aria-label="Copia"><Icon name="copy" size={18} /><span>Copia</span></button>
          <button type="button" className="btn btn-secondary" onClick={download} aria-label="Scarica"><Icon name="download" size={18} /><span>Scarica</span></button>
          <p className={styles.status} role="status">
            {incomplete ? <>Mancano: {missing.map((key, index) => <Fragment key={key}>{index ? ", " : null}<span>{LABELS[key]}</span></Fragment>)}</> : copied ? "Testo copiato" : ""}
          </p>
        </div>
      </section>
    </div>
  );
}
