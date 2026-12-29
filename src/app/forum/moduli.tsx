"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { accessPath } from "@/lib/os/access";
import { AVATAR_PARTS, avatarLayers } from "@/lib/os/avatar";
import { discussionPath, plural } from "@/lib/os/model";
import {
  aggiungiIssue, cancellaAccount, conferma, entra, iscriviti, mandaFeedback, proponi, riprovaGitHub, salvaProfilo, simili, type FormState, type Similarity,
} from "./azioni";
import { Area, ErrorText, Field, Icon, PictureField, TopicChoice, useOsForm } from "./interazioni";
import s from "./forum.module.css";

const Trap = () => <div className={s.trap} aria-hidden="true"><label>Lascia vuoto questo campo<input name="sito" tabIndex={-1} autoComplete="off" /></label></div>;

type Step = Readonly<{ request: string; email: string | null; again: (() => Promise<FormState>) | null }>;

function CodeStep({ step, next, signUp, back, renew }: { step: Step; next?: string | null; signUp: boolean; back: () => void; renew: (state: FormState) => void }) {
  const { state, pending, form } = useOsForm(conferma);
  const [sending, start] = useTransition();
  const [note, setNote] = useState<FormState>({});
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => { field.current?.querySelector("input")?.focus(); }, []);
  return (
    <form {...form} className={s.form}>
      <Heading step={signUp ? 2 : null}>Controlla la tua email</Heading>
      <p role="status">Abbiamo mandato un codice di sei cifre {step.email ? <>a <strong>{step.email}</strong></> : "al tuo indirizzo"}.</p>
      <input type="hidden" name="richiesta" value={step.request} />
      {next && <input type="hidden" name="poi" value={next} />}
      <div ref={field} className={s.code}><Field name="codice" label="Codice" hint="Vale 15 minuti. Se non arriva, guarda nello spam." inputMode="numeric" autoComplete="one-time-code" max={12} state={state} /></div>
      <ErrorText state={state} />
      <div className={s.buttons}><button className={s.button} disabled={pending}>{pending ? "Controllo…" : "Conferma"}</button></div>
      <div className={s.buttons}>
        {step.again && <button type="button" className={s.plain} disabled={sending} onClick={() => start(async () => {
          const reply = await step.again!();
          setNote(reply.error ? reply : { done: "Codice inviato. È valido solo l'ultimo ricevuto." });
          renew(reply);
        })}><Icon sign="letter" />{sending ? "Invio…" : "Rimanda il codice"}</button>}
        <button type="button" className={s.plain} onClick={back}><Icon sign="back" />{step.email ? "Cambia email" : "Ricomincia"}</button>
      </div>
      <ErrorText state={note} />
      {note.done && <p role="status">{note.done}</p>}
    </form>
  );
}

const Heading = ({ step, children }: { step?: number | null; children: ReactNode }) => (
  <div className={s.stackTight}>
    {step && <p className={s.mute}>Passo {step} di 3</p>}
    <h1>{children}</h1>
  </div>
);

type Send = (data: FormData) => Promise<FormState>;
type Submit = (previous: FormState, data: FormData) => Promise<FormState>;
type Typed = (name: string) => string;
/**
 * The form first, then the code. The number of the request goes in the address,
 * so the second step is still there if the phone reloads the page.
 */
function WithCode({ send, signUp = false, next, request, keep = true, children }:
  { send: Send; signUp?: boolean; next?: string | null; request?: string | null; keep?: boolean; children: (submit: Submit, typed: Typed) => ReactNode }) {
  // What was typed comes back with "Cambia email".
  const [sent, setSent] = useState<FormData | null>(null);
  const [step, setStep] = useState<Step | null>(request ? { request, email: null, again: null } : null);
  const show = (value: Step | null) => {
    setStep(value);
    if (!keep) return;
    const address = new URL(window.location.href);
    if (value) address.searchParams.set("richiesta", value.request);
    else address.searchParams.delete("richiesta");
    window.history.replaceState(null, "", address);
  };
  if (step) return <CodeStep step={step} next={next} signUp={signUp} back={() => show(null)} renew={(reply) => { if (reply.request) show({ ...step, request: reply.request }); }} />;
  return children(async (_previous, data) => {
    const reply = await send(data);
    if (reply.request && reply.email) {
      setSent(data);
      show({ request: reply.request, email: reply.email, again: () => send(data) });
    }
    return reply;
  }, (name) => String(sent?.get(name) ?? ""));
}

type AccessProps = Readonly<{ next?: string | null; request?: string | null }>;

export function SignUpForm({ openedAt, face, next, request }: AccessProps & { openedAt: number; face: readonly number[] }) {
  return <WithCode signUp send={(data) => iscriviti({}, data)} next={next} request={request}>{(submit, typed) => <SignUpFields openedAt={openedAt} first={typed("avatar") ? typed("avatar").split(",").map(Number) : face} next={next} submit={submit} typed={typed} />}</WithCode>;
}
const randomFace = () => AVATAR_PARTS.map((one) => Math.floor(Math.random() * one.names.length));

function SignUpFields({ openedAt, first, next, submit, typed }: { openedAt: number; first: readonly number[]; next?: string | null; submit: Submit; typed: Typed }) {
  const { state, pending, form } = useOsForm(submit);
  const [face, setFace] = useState(first);
  return (
    <form {...form} className={s.form}>
      <Heading step={1}>Iscriviti</Heading>
      <input type="hidden" name="aperto" value={openedAt} />
      <input type="hidden" name="avatar" value={face.join(",")} />
      <Trap />
      <div className={s.newFace}>
        <Face value={face} />
        <div>
          <p>Il tuo avatar. Puoi cambiarlo anche dopo.</p>
          <button type="button" className={s.plain} onClick={() => setFace(randomFace())}><Icon sign="dice" />Cambia avatar</button>
        </div>
      </div>
      <Field name="nome" label="Nome" hint="Può essere inventato. Lo vedono tutti." autoComplete="nickname" max={30} defaultValue={typed("nome")} state={state} />
      <Field name="email" type="email" label="Email" hint="Non sarà visibile a nessuno. Serve per inviarti il codice." autoComplete="email" max={254} defaultValue={typed("email")} state={state} />
      <Area name="motivo" label="Perché vuoi partecipare?" hint="Lo leggono solo gli amministratori." rows={3} max={500} defaultValue={typed("motivo")} state={state} />
      <div className={s.stackTight}>
        <Field name="link" label="Un tuo profilo pubblico" hint="X, LinkedIn, GitHub, Instagram o un tuo sito. Lo leggono solo gli amministratori per valutare la richiesta, poi viene cancellato." autoComplete="off" max={1000} defaultValue={typed("link")} state={state} />
        <label className={s.option}>
          <input type="checkbox" name="mostra" value="si" defaultChecked={typed("mostra") === "si"} />
          <span>Mostralo nel mio profilo del forum.</span>
        </label>
      </div>
      <label className={s.option}>
        <input type="checkbox" name="consenso" value="si" defaultChecked={typed("consenso") === "si"} />
        <span>Ho almeno 14 anni, ho letto la <Link href="/forum/privacy" target="_blank">privacy</Link> e rispetto le <Link href="/forum/regole" target="_blank">regole</Link>. Quello che scrivo è pubblico, anche su GitHub, e chiunque può riusarlo citando la fonte (CC BY 4.0).</span>
      </label>
      <ErrorText state={state} />
      <div><button className={s.button} disabled={pending}>{pending ? "Invio…" : "Manda la richiesta"}</button></div>
      <p>Hai già un account? <Link href={accessPath("entra", next)}>Entra</Link></p>
    </form>
  );
}

/** `keep`: whether the address of the page can remember the request. The page that connects an agent accepts only its own. */
export function SignInForm({ title = "Entra", next, request, keep }: AccessProps & { title?: string; keep?: boolean }) {
  return <WithCode send={(data) => entra({}, data)} next={next} request={request} keep={keep}>{(submit, typed) => <SignInFields title={title} next={next} submit={submit} typed={typed} />}</WithCode>;
}
function SignInFields({ title, next, submit, typed }: { title: string; next?: string | null; submit: Submit; typed: Typed }) {
  const { state, pending, form } = useOsForm(submit);
  return (
    <form {...form} className={s.form}>
      <Heading>{title}</Heading>
      <Field name="email" type="email" label="Email" hint="Ti mandiamo un codice per entrare." autoComplete="email" max={254} defaultValue={typed("email")} state={state} />
      <ErrorText state={state} />
      <div><button className={s.button} disabled={pending}>{pending ? "Invio…" : "Mandami il codice"}</button></div>
      <p>Non hai un account? <Link href={accessPath("iscriviti", next)}>Iscriviti</Link></p>
    </form>
  );
}

/** While someone writes the title: the discussions that may already say the same. */
function Similar({ title }: { title: string }) {
  const [found, setFound] = useState<readonly Similarity[]>([]);
  useEffect(() => {
    let current = true;
    const wait = setTimeout(() => void simili(title).catch(() => []).then((items) => { if (current) setFound(items); }), title.length < 10 ? 0 : 700);
    return () => { current = false; clearTimeout(wait); };
  }, [title]);
  return (
    <div aria-live="polite">
      {title.length >= 10 && found.length > 0 && (
        <div className={s.side}>
          <h2>Forse se ne parla già qui</h2>
          <ul className={s.list}>{found.map((item) => (
            <li key={item.id}><div>
              <Link href={discussionPath(item.id)} target="_blank" prefetch={false}>{item.titolo}<span className={s.hidden}> (nuova scheda)</span></Link>
              <p className={s.meta}><span>{plural(item.voti, "voto", "voti")}</span><span>{plural(item.commenti, "commento", "commenti")}</span></p>
            </div></li>
          ))}</ul>
        </div>
      )}
    </div>
  );
}

export function DiscussionForm({ topics }: { topics: readonly string[] }) {
  const { state, pending, form } = useOsForm(proponi);
  const [title, setTitle] = useState("");
  return (
    <form {...form} className={s.form} onChange={(event) => { if (event.target instanceof HTMLInputElement && event.target.name === "titolo") setTitle(event.target.value.trim()); }}>
      <div className={s.stackTight}>
        <Field name="titolo" label="Titolo" max={140} state={state} />
        <Similar title={title} />
      </div>
      <Area name="testo" label="Testo" hint="Scrivi che cosa succede, dove e quando. Se citi un dato, metti il link alla fonte." rows={8} max={5_000} state={state} />
      <TopicChoice state={state} defaultValue={topics} />
      <PictureField />
      <ErrorText state={state} />
      <div><button className={s.button} disabled={pending}>{pending ? "Invio…" : "Proponi"}</button></div>
      <p className={`${s.small} ${s.mute}`}>Sarà pubblica dopo l&apos;approvazione. <Link href="/forum/regole" target="_blank">Regole</Link></p>
    </form>
  );
}

function Face({ value }: { value: readonly number[] }) {
  return <svg className={s.avatar} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">{avatarLayers(value).map((layer, index) => <path key={index} d={layer.d} fill={layer.fill} />)}</svg>;
}

export function ProfileForm({ avatar, bio, link }: { avatar: readonly number[]; bio: string; link: string | null }) {
  const { state, pending, form } = useOsForm(salvaProfilo);
  const [value, setValue] = useState(avatar);
  const [shown, setShown] = useState(0);
  const part = AVATAR_PARTS[shown];
  return (
    <form {...form} className={s.editor}>
      <input type="hidden" name="avatar" value={value.join(",")} />
      <div className={s.editorFace}>
        <Face value={value} />
        <button type="button" className={s.plain} onClick={() => setValue(randomFace())}><Icon sign="dice" />Scegli a caso</button>
      </div>
      <div className={s.form}>
        <div className={s.stackTight}>
          <div className={s.tabs} role="group" aria-label="Parte da cambiare">
            {AVATAR_PARTS.map((one, index) => <button key={one.label} type="button" aria-pressed={index === shown} onClick={() => setShown(index)}>{one.label}</button>)}
          </div>
          <div className={s.swatches} role="group" aria-label={part.label}>
            {part.names.map((name, choice) => (
              <button key={name} type="button" title={name} aria-label={name} aria-pressed={value[shown] === choice}
                onClick={() => setValue(value.map((current, i) => i === shown ? choice : current))}>
                {part.colors ? <span style={{ background: part.colors[choice] }} /> : <Face value={value.map((current, i) => i === shown ? choice : current)} />}
              </button>
            ))}
          </div>
        </div>
        <Area name="bio" label="Due righe su di te" rows={2} max={160} defaultValue={bio} state={state} />
        <Field name="link" label="Link" hint="Il tuo sito o un tuo profilo. Lo vedono tutti. Puoi lasciarlo vuoto." autoComplete="off" max={1000} defaultValue={link ?? ""} state={state} />
        <ErrorText state={state} />
        <div className={s.buttons}>
          <button className={s.button} disabled={pending}>Salva</button>
          <Link className={s.plain} href="/forum/profilo">Annulla</Link>
        </div>
      </div>
    </form>
  );
}

export function DeleteAccountForm() {
  const { state, pending, form } = useOsForm(cancellaAccount);
  return (
    <details className={s.danger}>
      <summary>Cancella il tuo account</summary>
      <form {...form} className={s.stackTight}>
        <label className={s.option}><input type="checkbox" name="conferma" value="si" /><span>Cancella tutto quello che ho scritto, anche su GitHub. Non si può tornare indietro.</span></label>
        <ErrorText state={state} />
        <div><button className={`${s.button} ${s.quiet}`} disabled={pending}><Icon sign="trash" />Cancella l&apos;account</button></div>
      </form>
    </details>
  );
}

export function FeedbackForm({ visitor }: { visitor: boolean }) {
  const { state, pending, form } = useOsForm(mandaFeedback);
  if (state.done) return <div className={s.form} role="status"><p>{state.done} Grazie.</p><div><Link className={s.button} href="/forum">Torna alle discussioni</Link></div></div>;
  return (
    <form {...form} className={s.form}>
      <Trap />
      <Area name="testo" label="Cosa manca o non funziona?" hint="Lo leggono solo gli amministratori." rows={6} max={2_000} state={state} />
      {visitor && <Field name="email" type="email" label="Email" hint="Solo se vuoi una risposta." autoComplete="email" max={254} state={state} />}
      <ErrorText state={state} />
      <div><button className={s.button} disabled={pending}>{pending ? "Invio…" : "Manda"}</button></div>
    </form>
  );
}

const Announce = createContext<(text: string) => void>(() => undefined);
/** What was decided leaves the page together with its form: the outcome is said up here. */
export function Decisions({ children }: { children: ReactNode }) {
  const [outcome, setOutcome] = useState("");
  return <Announce value={setOutcome}><p className={outcome ? s.box : s.hidden} role="status">{outcome}</p>{children}</Announce>;
}

/** Every decision needs a reason, except accepting a sign-up. The form says when the person concerned reads it. */
export function DecisionForm({ action, hidden, yes, no, hint }: {
  action: (state: FormState, form: FormData) => Promise<FormState>; hidden: Readonly<Record<string, string | number>>; yes: string; no?: string; hint?: string;
}) {
  const announce = useContext(Announce);
  const { state, pending, form } = useOsForm(async (previous, data) => {
    const reply = await action(previous, data);
    announce(reply.done ?? "");
    return reply;
  });
  if (state.done) return <p className={s.box} role="status">{state.done}</p>;
  return (
    <form {...form} className={s.stackTight}>
      {Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <Area name="motivo" label="Motivo" hint={hint} rows={2} max={500} state={state} />
      <ErrorText state={state} />
      <div className={s.buttons}>
        <button className={s.button} name="scelta" value="si" disabled={pending}><Icon sign="check" />{yes}</button>
        {no && <button className={`${s.button} ${s.quiet}`} name="scelta" value="no" disabled={pending}><Icon sign="close" />{no}</button>}
      </div>
    </form>
  );
}

export function GitHubTools({ waiting }: { waiting: boolean }) {
  const add = useOsForm(aggiungiIssue);
  const retry = useOsForm(riprovaGitHub);
  return (
    <div className={s.stack}>
      {waiting && <form {...retry.form} className={s.stackTight}>
        <div className={s.buttons}><button className={`${s.button} ${s.quiet}`} disabled={retry.pending}>{retry.pending ? "Invio…" : "Invia di nuovo a GitHub"}</button></div>
        <ErrorText state={retry.state} />
      </form>}
      {retry.state.done && <p role="status">{retry.state.done}</p>}
      <form {...add.form} className={s.stackTight}>
        <Field name="numero" label="Aggiungi una issue al forum" hint="Scrivi il suo numero su GitHub, per esempio 104. Le issue nuove si aggiungono da sole." autoComplete="off" max={200} state={add.state} />
        <ErrorText state={add.state} />
        {add.state.done && <p role="status">{add.state.done}</p>}
        <div className={s.buttons}><button className={`${s.button} ${s.quiet}`} disabled={add.pending}>{add.pending ? "Lettura…" : "Aggiungi"}</button></div>
      </form>
    </div>
  );
}
