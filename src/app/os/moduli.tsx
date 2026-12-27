"use client";

import Link from "next/link";
import { createContext, useContext, useState, type ReactNode } from "react";
import { AVATAR_PARTS, avatarLayers } from "@/lib/os/avatar";
import { TOPICS } from "@/lib/os/model";
import {
  cancellaAccount, caricaIssue, conferma, entra, iscriviti, mandaFeedback, proponi, riprovaGitHub, salvaProfilo, type FormState,
} from "./azioni";
import { Area, Choice, ErrorText, Field, PictureField, useOsForm } from "./interazioni";
import s from "./os.module.css";

const Trap = () => <div className={s.trap} aria-hidden="true"><label>Lascia vuoto questo campo<input name="sito" tabIndex={-1} autoComplete="off" /></label></div>;

function CodeStep({ request, email, back, next }: { request: string; email: string; back: () => void; next?: string }) {
  const { state, pending, form } = useOsForm(conferma);
  return (
    <form {...form} className={s.form}>
      <p role="status">Abbiamo mandato un codice a <strong>{email}</strong>.</p>
      <input type="hidden" name="richiesta" value={request} />
      {next && <input type="hidden" name="poi" value={next} />}
      <div><Field name="codice" label="Codice" hint="Vale 15 minuti. Guarda anche nella posta indesiderata." inputMode="numeric" autoComplete="one-time-code" max={12} state={state} /></div>
      <ErrorText state={state} />
      <div className={s.buttons}>
        <button className={s.button} disabled={pending}>Conferma</button>
        <button type="button" className={s.plain} onClick={back}>Cambia email</button>
      </div>
    </form>
  );
}

/** Email first, then the code. Going back starts again from the form. */
function WithCode({ children, next }: { children: (done: (state: FormState) => void) => ReactNode; next?: string }) {
  const [step, setStep] = useState<{ request: string; email: string } | null>(null);
  if (step) return <CodeStep {...step} next={next} back={() => setStep(null)} />;
  return children((state) => { if (state.request && state.email) setStep({ request: state.request, email: state.email }); });
}

export function SignUpForm({ openedAt }: { openedAt: number }) {
  return <WithCode>{(done) => <SignUpFields openedAt={openedAt} done={done} />}</WithCode>;
}
function SignUpFields({ openedAt, done }: { openedAt: number; done: (state: FormState) => void }) {
  const { state, pending, form } = useOsForm(async (previous, data) => {
    const reply = await iscriviti(previous, data);
    done(reply);
    return reply;
  });
  return (
    <form {...form} className={s.form}>
      <input type="hidden" name="aperto" value={openedAt} />
      <Trap />
      <Field name="nome" label="Nome" hint="Anche inventato. Lo vedono tutti." autoComplete="nickname" max={30} state={state} />
      <Field name="email" type="email" label="Email" hint="Non si vede." autoComplete="email" max={254} state={state} />
      <Area name="motivo" label="Perché vuoi partecipare?" rows={3} max={500} state={state} />
      <label className={s.option}>
        <input type="checkbox" name="consenso" value="si" />
        <span>Ho letto la <Link href="/os/privacy" target="_blank">privacy</Link> e rispetto le <Link href="/os/regole" target="_blank">regole</Link>. Quello che scrivo è pubblico, anche su GitHub, e chiunque può riusarlo citando la fonte (CC BY 4.0).</span>
      </label>
      <ErrorText state={state} />
      <div><button className={s.button} disabled={pending}>{pending ? "Invio…" : "Manda la richiesta"}</button></div>
    </form>
  );
}

/** `next`: the page that asked to sign in, when it is not the list. */
export function SignInForm({ next }: { next?: string }) {
  return <WithCode next={next}>{(done) => <SignInFields done={done} />}</WithCode>;
}
function SignInFields({ done }: { done: (state: FormState) => void }) {
  const { state, pending, form } = useOsForm(async (previous, data) => {
    const reply = await entra(previous, data);
    done(reply);
    return reply;
  });
  return (
    <form {...form} className={s.form}>
      <Field name="email" type="email" label="Email" autoComplete="email" max={254} state={state} />
      <ErrorText state={state} />
      <div><button className={s.button} disabled={pending}>{pending ? "Invio…" : "Mandami il codice"}</button></div>
    </form>
  );
}

export function DiscussionForm() {
  const { state, pending, form } = useOsForm(proponi);
  return (
    <form {...form} className={s.form}>
      <Field name="titolo" label="Titolo" max={140} state={state} />
      <Choice name="argomento" label="Argomento" options={TOPICS} first="Scegli" state={state} />
      <Area name="testo" label="Testo" hint="Se citi un dato, metti il link alla fonte." rows={8} max={5_000} state={state} />
      <PictureField />
      <ErrorText state={state} />
      <div><button className={s.button} disabled={pending}>{pending ? "Invio…" : "Proponi"}</button></div>
      <p className={`${s.small} ${s.mute}`}>Diventa pubblica dopo l&apos;approvazione. <Link href="/os/regole" target="_blank">Regole</Link></p>
    </form>
  );
}

function Face({ value }: { value: readonly number[] }) {
  return <svg className={s.avatar} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">{avatarLayers(value).map((layer, index) => <path key={index} d={layer.d} fill={layer.fill} />)}</svg>;
}

export function ProfileForm({ avatar, bio }: { avatar: readonly number[]; bio: string }) {
  const { state, pending, form } = useOsForm(salvaProfilo);
  const [value, setValue] = useState(avatar);
  const [shown, setShown] = useState(0);
  const part = AVATAR_PARTS[shown];
  return (
    <form {...form} className={s.editor}>
      <input type="hidden" name="avatar" value={value.join(",")} />
      <div className={s.editorFace}>
        <Face value={value} />
        <button type="button" className={s.plain} onClick={() => setValue(AVATAR_PARTS.map((one) => Math.floor(Math.random() * one.names.length)))}>Scegli a caso</button>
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
        <ErrorText state={state} />
        <div className={s.buttons}>
          <button className={s.button} disabled={pending}>Salva</button>
          <Link className={s.plain} href="/os/profilo">Annulla</Link>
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
        <div><button className={`${s.button} ${s.quiet}`} disabled={pending}>Cancella l&apos;account</button></div>
      </form>
    </details>
  );
}

export function FeedbackForm({ visitor }: { visitor: boolean }) {
  const { state, pending, form } = useOsForm(mandaFeedback);
  if (state.done) return <div className={s.form} role="status"><p>{state.done} Grazie.</p><div><Link className={s.button} href="/os">Torna alle discussioni</Link></div></div>;
  return (
    <form {...form} className={s.form}>
      <Trap />
      <Area name="testo" label="Cosa manca o non funziona?" hint="Lo legge solo chi gestisce DVNS OS." rows={6} max={2_000} state={state} />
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

/** Every decision needs a reason. The form says when the person concerned reads it. */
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
        <button className={s.button} name="scelta" value="si" disabled={pending}>{yes}</button>
        {no && <button className={`${s.button} ${s.quiet}`} name="scelta" value="no" disabled={pending}>{no}</button>}
      </div>
    </form>
  );
}

export function GitHubTools({ waiting }: { waiting: boolean }) {
  const load = useOsForm(caricaIssue);
  const retry = useOsForm(riprovaGitHub);
  return (
    <div className={s.stackTight}>
      <div className={s.buttons}>
        <form {...load.form}><button className={`${s.button} ${s.quiet}`} disabled={load.pending}>{load.pending ? "Lettura…" : "Carica le issue aperte"}</button></form>
        {waiting && <form {...retry.form}><button className={`${s.button} ${s.quiet}`} disabled={retry.pending}>{retry.pending ? "Invio…" : "Invia di nuovo a GitHub"}</button></form>}
      </div>
      {[load.state, retry.state].map((state, index) => state.done ? <p key={index} role="status">{state.done}</p> : <ErrorText key={index} state={state} />)}
    </div>
  );
}
