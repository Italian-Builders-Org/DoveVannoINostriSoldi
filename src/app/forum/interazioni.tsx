"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useActionState, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, useTransition, type FormEvent, type ReactNode } from "react";
import { accessPath } from "@/lib/os/access";
import { DOTS, signPath, topicIconPath, type Sign } from "@/lib/os/icons";
import { MAX_TOPICS, REPORT_REASONS, TOPIC_GROUPS, type Target, type Topic, type TopicEntry, type TopicGroup, type VoteValue } from "@/lib/os/model";
import { PICTURE_MAX_BYTES } from "@/lib/os/jpeg-limit";
import { NEWSLETTER_URL, PUBLIC_SITE_URL } from "@/lib/site";
import { getTheme, setTheme, subscribeToTheme } from "@/lib/theme";
import { chiediIssue, commenta, decidiSegnalazione, elimina, salva, segnala, segnaLette, vota, type FormState } from "./azioni";
import s from "./forum.module.css";

const NOTHING: FormState = {};

export const Icon = ({ sign }: { sign: Sign | "dots" }) => <svg className={s.icon} viewBox="0 0 109 109" aria-hidden="true"><path d={sign === "dots" ? DOTS : signPath(sign)} /></svg>;

/** The topics of the forum, read once by the layout. */
const Topics = createContext<readonly TopicEntry[]>([]);
export const TopicsProvider = ({ topics, children }: { topics: readonly TopicEntry[]; children: ReactNode }) => <Topics value={topics}>{children}</Topics>;

/** A topic is a dark drawing on its colour, a category the other way round. */
export const Tile = ({ icon, color, group = "argomento" }: { icon: string; color: string; group?: TopicGroup }) => <svg className={s.tile} style={group === "categoria" ? { background: "#0b0c0c", color } : { background: color }} viewBox="0 0 109 109" aria-hidden="true"><path d={topicIconPath(icon)} /></svg>;

/** `except`: the one of the page people are already on. `max`: how many before "+2". */
export function TopicNames({ ids, except = null, max = MAX_TOPICS }: { ids: readonly Topic[]; except?: Topic | null; max?: number }) {
  const topics = useContext(Topics);
  const shown = ids.flatMap((id) => id === except ? [] : topics.filter((topic) => topic.id === id));
  if (shown.length === 0) return null;
  return <div className={s.topics}>
    {shown.slice(0, max).map(({ id, nome, icona, colore, gruppo }) => <Link key={id} className={s.topic} href={`/forum?argomento=${id}`} prefetch={false}><Tile icon={icona} color={colore} group={gruppo} />{nome}</Link>)}
    {max < shown.length && <span title={shown.slice(max).map(({ nome }) => nome).join(", ")}>+{shown.length - max}<span className={s.hidden}> tra categorie e argomenti</span></span>}
  </div>;
}

const QUESTIONS = { categoria: "Che tipo di discussione è?", argomento: "Di che cosa parla?" } as const;

/** Two menus, one for each kind: opening one closes the other. They stay open while choosing, one or more up to the limit. */
export function TopicChoice({ state, defaultValue = [] }: { state: FormState; defaultValue?: readonly Topic[] }) {
  const topics = useContext(Topics);
  const [chosen, setChosen] = useState(defaultValue);
  const id = useId();
  const full = chosen.length >= MAX_TOPICS;
  const wrong = state.error && state.field === "argomenti" ? true : undefined;
  return (
    <div className={s.stack}>
      {(Object.keys(QUESTIONS) as TopicGroup[]).map((group, first) => {
        const all = topics.filter(({ gruppo }) => gruppo === group);
        const picked = all.filter((topic) => chosen.includes(topic.id));
        return (
          <div key={group} role="group" aria-labelledby={`${id}${group}`} aria-describedby={`${id}h`}>
            <span id={`${id}${group}`} className={s.label}>{QUESTIONS[group]}</span>
            {first === 0 && <p id={`${id}h`} className={s.hint} role="status">{full ? `Hai scelto ${MAX_TOPICS} voci, il massimo.` : `Puoi sceglierne più di una, fino a ${MAX_TOPICS} in tutto.`}</p>}
            <details className={s.menu} name={id} data-group={group}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.currentTarget.open = false;
                event.currentTarget.querySelector("summary")?.focus();
              }}>
              <summary aria-labelledby={`${id}${group} ${id}${group}v`} data-wrong={wrong}>
                <span id={`${id}${group}v`}>{picked.length === 0 ? "Scegli" : picked.map(({ id: one, nome, icona, colore }) => <span key={one}><Tile icon={icona} color={colore} group={group} />{nome} </span>)}</span>
              </summary>
              <div className={s.picks}>
                {all.map(({ id: one, nome, icona, colore, descrizione }) => (
                  <label key={one} className={s.pick}>
                    <input type="checkbox" name="argomenti" value={one} checked={chosen.includes(one)} disabled={full && !chosen.includes(one)} aria-invalid={wrong}
                      onChange={(event) => setChosen(event.target.checked ? [...chosen, one] : chosen.filter((other) => other !== one))} />
                    <Tile icon={icona} color={colore} group={group} />
                    <span>{nome}{descrizione && <small>{descrizione}</small>}</span>
                  </label>
                ))}
              </div>
            </details>
          </div>
        );
      })}
    </div>
  );
}

export function NavLink({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  const pathname = usePathname();
  const here = pathname === href || pathname.startsWith(`${href}/`);
  return <Link href={href} aria-label={label} title={label} aria-current={here ? "page" : undefined}>{children}</Link>;
}

/** A button that leads to a page is not repeated on that page. */
export const NotOn = ({ page, children }: { page: string; children: ReactNode }) => usePathname().endsWith(`/${page}`) ? null : children;

/** The two ways in, for visitors. After signing in they come back to the discussion they were reading. */
export function EnterLinks() {
  const pathname = usePathname();
  return <><Link className={s.enter} href={accessPath("entra", pathname)}><span className={s.wide}><Icon sign="enter" /></span>Entra</Link><Link className={s.button} href={accessPath("iscriviti", pathname)}><span className={s.wide}><Icon sign="person" /></span>Iscriviti</Link></>;
}

/** The rest of the project, outside the forum. */
export const ProjectLinks = () => <>
  <a href={PUBLIC_SITE_URL}><Icon sign="globe" />Dove vanno i nostri soldi</a>
  <a href={NEWSLETTER_URL} target="_blank" rel="noopener noreferrer"><Icon sign="letter" />Newsletter<span className={s.hidden}> (nuova scheda)</span></a>
</>;

/** Places on the left: ways to read the discussions, then the topics, then the rest of the project. */
export function Places({ member, waiting }: { member: boolean; waiting: number | null }) {
  const topics = useContext(Topics);
  const pathname = usePathname();
  const query = useSearchParams();
  const list = pathname === "/forum" || pathname === "/";
  const sort = query.get("ordine");
  const topic = query.get("argomento");
  const plain = list && !topic && !query.get("cerca");
  const place = (href: string, icon: ReactNode, name: string, here: boolean, extra?: ReactNode) => (
    <li key={href}><Link href={href} prefetch={false} aria-current={here ? "page" : undefined}>{icon}{name}{extra}</Link></li>
  );
  return (
    <>
      <ul>
        {place("/forum", <Icon sign="home" />, "Home", plain && !sort)}
        {place("/forum?ordine=votate", <Icon sign="popular" />, "Popolari", plain && sort === "votate")}
        {place("/forum?ordine=nuove", <Icon sign="recent" />, "Nuove", plain && sort === "nuove")}
        {member && place("/forum/profilo?vista=salvati", <Icon sign="bookmark" />, "Salvate", pathname === "/forum/profilo" && query.get("vista") === "salvati")}
        {waiting !== null && place("/forum/amministrazione", <Icon sign="desk" />, "Amministrazione", pathname === "/forum/amministrazione",
          waiting > 0 && <span className={s.count}>{waiting}<span className={s.hidden}> da decidere</span></span>)}
      </ul>
      {(Object.keys(TOPIC_GROUPS) as TopicGroup[]).map((group) => {
        const all = topics.filter(({ gruppo }) => gruppo === group);
        // The topics are many: closed, unless people are on one of them.
        const open = group === "categoria" || (list && all.some(({ id }) => id === topic));
        return (
          <details key={`${group}${open}`} open={open}>
            <summary>{TOPIC_GROUPS[group]}</summary>
            <ul>{all.map(({ id, nome, icona, colore }) => place(`/forum?argomento=${id}`, <Tile icon={icona} color={colore} group={group} />, nome, list && topic === id))}</ul>
          </details>
        );
      })}
      <ul className={s.apart}>{place("/forum/app", <Icon sign="install" />, "App e notifiche", pathname === "/forum/app")}</ul>
      <h2>Il progetto</h2>
      <div className={s.project}><ProjectLinks /></div>
    </>
  );
}

/** On small screens the categories are also above the list, in one row that scrolls. The topics are in the menu. */
export function TopicStrip({ current }: { current: Topic | null }) {
  const topics = useContext(Topics);
  const here = useRef<HTMLAnchorElement>(null);
  useEffect(() => { here.current?.scrollIntoView({ block: "nearest", inline: "center" }); }, [current]);
  return (
    <nav className={`${s.strip} ${s.narrow}`} aria-label="Categorie e argomenti">
      {topics.filter((topic) => topic.gruppo === "categoria" || topic.id === current).map(({ id, nome, icona, colore, gruppo }) => (
        <Link key={id} ref={id === current ? here : undefined} href={`/forum?argomento=${id}`} prefetch={false} aria-current={id === current ? "true" : undefined}>
          <Tile icon={icona} color={colore} group={gruppo} />{nome}
        </Link>
      ))}
    </nav>
  );
}

/** On small screens the places open over the page. */
export function MenuButton(places: { member: boolean; waiting: number | null }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) box.current?.showModal(); }, [open]);
  return (
    <>
      <button type="button" className={`${s.sign} ${s.narrow}`} aria-label="Menu" aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon sign="menu" /></button>
      {open && (
        <dialog ref={box} className={s.drawer} aria-label="Menu" onClose={() => setOpen(false)}
          onClick={(event) => { if (event.target === box.current || (event.target as Element).closest("a")) box.current?.close(); }}>
          <nav className={s.places} aria-label="Discussioni">
            <button type="button" className={s.sign} aria-label="Chiudi il menu" onClick={() => box.current?.close()}><Icon sign="close" /></button>
            <Places {...places} />
          </nav>
        </dialog>
      )}
    </>
  );
}

/** Always open on large screens; on small ones it takes the place of the other commands. */
export function Search() {
  const current = useSearchParams().get("cerca") ?? "";
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) field.current?.focus(); }, [open]);
  return (
    <>
      <button type="button" className={`${s.sign} ${s.narrow}`} aria-label="Cerca" aria-expanded={open} onClick={() => setOpen(true)}><Icon sign="search" /></button>
      <form className={open ? `${s.search} ${s.searchOpen}` : s.search} action="/forum" role="search" onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}>
        <Icon sign="search" />
        <input key={current} ref={field} type="search" name="cerca" defaultValue={current} placeholder="Cerca" aria-label="Cerca una discussione" maxLength={80} />
        <button type="button" className={`${s.sign} ${s.narrow}`} aria-label="Chiudi la ricerca" onClick={() => setOpen(false)}><Icon sign="close" /></button>
      </form>
    </>
  );
}

export function ThemeButton() {
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, () => "light");
  return <button type="button" className={s.plain} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}><Icon sign={theme === "dark" ? "sun" : "moon"} />{theme === "dark" ? "Tema chiaro" : "Tema scuro"}</button>;
}

/** Opening the page is what marks the notices as read. */
export function MarkRead({ unread }: { unread: boolean }) {
  useEffect(() => { if (unread) void segnaLette(); }, [unread]);
  return null;
}

// Forms ------------------------------------------------------------------------

/**
 * Sends a form without the automatic reset React does after an action: when
 * something is wrong people must find what they wrote. Puts the focus on the
 * field to correct.
 */
export function useOsForm(action: (state: FormState, form: FormData) => Promise<FormState>) {
  const [state, send, pending] = useActionState(action, NOTHING);
  const [, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state.error) return;
    const field = state.field && form.current?.elements.namedItem(state.field);
    const target = field instanceof RadioNodeList ? field[0] : field;
    if (!(target instanceof HTMLElement)) return;
    // What is inside a closed menu cannot take the focus: its button does.
    const menu = target.closest("details:not([open])");
    (menu?.querySelector("summary") ?? target).focus();
  }, [state]);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    // The button that was pressed carries the choice between yes and no.
    const { submitter } = event.nativeEvent as SubmitEvent;
    if (submitter instanceof HTMLButtonElement && submitter.name) data.append(submitter.name, submitter.value);
    start(() => send(data));
  };
  return { state, pending, form: { ref: form, action: send, onSubmit, noValidate: true } as const };
}

export function ErrorText({ state, id }: { state: FormState; id?: string }) {
  return state.error ? <p id={id} className={s.error} role="alert">{state.error}</p> : null;
}

type FieldProps = Readonly<{ name: string; label: string; hint?: string; state?: FormState; max?: number }>;
function useField({ name, hint, state }: FieldProps) {
  const id = useId();
  return {
    id,
    props: {
      id, name,
      "aria-describedby": hint ? `${id}-h` : undefined,
      "aria-invalid": state?.error && state.field === name ? true : undefined,
    } as const,
  };
}
const Label = ({ id, label, hint }: { id: string; label: string; hint?: string }) => (
  <>
    <label className={s.label} htmlFor={id}>{label}</label>
    {hint && <span className={s.hint} id={`${id}-h`}>{hint}</span>}
  </>
);

export function Field({ type = "text", autoComplete, inputMode, defaultValue, ...rest }: FieldProps & { type?: string; autoComplete?: string; inputMode?: "numeric"; defaultValue?: string }) {
  const { id, props } = useField(rest);
  return <div><Label id={id} label={rest.label} hint={rest.hint} /><input {...props} type={type} autoComplete={autoComplete} inputMode={inputMode} maxLength={rest.max} defaultValue={defaultValue} /></div>;
}
export function Area({ defaultValue, rows, ...rest }: FieldProps & { defaultValue?: string; rows?: number }) {
  const { id, props } = useField(rest);
  return <div><Label id={id} label={rest.label} hint={rest.hint} /><textarea {...props} maxLength={rest.max} rows={rows ?? 5} defaultValue={defaultValue} /></div>;
}
export function Choice({ options, first, defaultValue = "", ...rest }: FieldProps & { options: Readonly<Record<string, string>>; first?: string; defaultValue?: string }) {
  const { id, props } = useField(rest);
  return (
    <div>
      <Label id={id} label={rest.label} hint={rest.hint} />
      <select {...props} defaultValue={defaultValue}>{first && <option value="">{first}</option>}{Object.entries(options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
    </div>
  );
}

/** Shrinks the picture in the browser. Drawing it again also leaves position and device behind. */
async function shrink(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  for (const side of [1_600, 1_200, 800]) {
    const ratio = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (blob && blob.size <= PICTURE_MAX_BYTES) return new File([blob], "immagine.jpg", { type: "image/jpeg" });
  }
  throw new Error("Immagine troppo grande");
}

export function PictureField({ children }: { children?: ReactNode }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const clear = () => {
    if (input.current) input.current.value = "";
    setPreview(null);
  };
  const choose = async () => {
    const file = input.current?.files?.[0];
    if (!file) return clear();
    setProblem(null);
    try {
      const small = await shrink(file);
      const list = new DataTransfer();
      list.items.add(small);
      input.current!.files = list.files;
      setPreview(URL.createObjectURL(small));
    } catch {
      clear();
      setProblem("Questa immagine non si apre. Prova con un'altra.");
    }
  };
  return (
    <div className={s.stackTight}>
      <div className={s.buttons}>
        {children}
        <label className={`${s.plain} ${s.upload}`} hidden={preview !== null}>
          <Icon sign="picture" />Aggiungi un&apos;immagine
          <input ref={input} type="file" name="immagine" accept="image/*" onChange={() => void choose()} />
        </label>
        {preview && <button type="button" className={s.plain} onClick={clear}><Icon sign="close" />Togli l&apos;immagine</button>}
      </div>
      {problem && <p className={s.error} role="alert">{problem}</p>}
      {preview && (
        <>
          {/* Local preview of the file just chosen: there is nothing to optimize. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={`${s.picture} ${s.preview}`} src={preview} alt="Anteprima" />
          <Field name="descrizione" label="Descrivi l'immagine per chi non può vederla" max={200} />
          <p className={`${s.small} ${s.mute}`}>Controlla che non si vedano nomi, volti o documenti.</p>
        </>
      )}
    </div>
  );
}

export function CommentForm({ discussion, parent, onDone }: { discussion: number; parent?: number; onDone?: () => void }) {
  const [round, setRound] = useState(0);
  return (
    <CommentFields key={round} discussion={discussion} parent={parent}
      onDone={() => { setRound((value) => value + 1); onDone?.(); }} />
  );
}
function CommentFields({ discussion, parent, onDone }: { discussion: number; parent?: number; onDone: () => void }) {
  const { state, pending, form } = useOsForm(commenta);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => { if (state.done) done.current(); }, [state.done]);
  return (
    <form {...form} className={s.stackTight}>
      <input type="hidden" name="discussione" value={discussion} />
      <input type="hidden" name="padre" value={parent ?? ""} />
      <Area name="testo" label={parent ? "La tua risposta" : "Scrivi un commento"} max={3_000} rows={3} state={state} />
      <ErrorText state={state} />
      <PictureField>
        <button className={s.button} disabled={pending}>{pending ? "Invio…" : parent ? "Rispondi" : "Commenta"}</button>
      </PictureField>
    </form>
  );
}

/** A comment, the form to answer it, and answers people can fold away. */
export function Fold({ head, children, actions, more, reply, answers, replies }: {
  head: ReactNode; children: ReactNode; actions: ReactNode; more: ReactNode; reply: ReactNode; answers: number; replies: ReactNode;
}) {
  const [folded, setFolded] = useState(false);
  const [replying, setReplying] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (replying) box.current?.querySelector("textarea")?.focus(); }, [replying]);
  // The form disappears once the answer arrives in the list.
  const [seen, setSeen] = useState(answers);
  if (answers !== seen) {
    setSeen(answers);
    if (answers > seen) setReplying(false);
  }
  return (
    <>
      {head}
      <div>{children}</div>
      <div className={s.actions}>
        {actions}
        {reply && <button type="button" className={s.plain} aria-expanded={replying} onClick={() => setReplying(!replying)}><Icon sign={replying ? "close" : "reply"} />{replying ? "Annulla" : "Rispondi"}</button>}
        {answers > 0 && <button type="button" className={s.plain} aria-expanded={!folded} onClick={() => setFolded(!folded)}>{folded ? "Mostra" : "Nascondi"}<span className={s.hidden}> risposte</span></button>}
        {more}
      </div>
      {replying && <div ref={box} className={s.panel}>{reply}</div>}
      <div hidden={folded}>{replies}</div>
    </>
  );
}

// Actions ------------------------------------------------------------------------

export function Vote({ kind, id, total, mine, own, member, pill }: {
  kind: Target; id: number; total: number; mine: VoteValue; own: boolean; member: boolean; pill?: boolean;
}) {
  const [vote, setVote] = useState({ total, mine });
  const pathname = usePathname();
  const [server, setServer] = useState({ total, mine });
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // A new answer from the server replaces what is shown here.
  if (server.total !== total || server.mine !== mine) {
    setServer({ total, mine });
    setVote({ total, mine });
  }
  const cast = (value: 1 | -1) => {
    if (pending) return;
    const next: VoteValue = vote.mine === value ? 0 : value;
    const before = vote;
    setVote({ total: vote.total + next - vote.mine, mine: next });
    setProblem(null);
    start(async () => {
      const reply = await vota(kind, id, next).catch(() => ({ error: "Il voto non è stato registrato. Riprova." }));
      if ("error" in reply) {
        setVote(before);
        setProblem(reply.error);
      } else setVote({ total: reply.total, mine: next });
    });
  };
  const arrow = (value: 1 | -1) => {
    const label = value === 1 ? "Vota a favore" : "Vota contro";
    const shape = <svg viewBox="0 0 18 12" aria-hidden="true"><path d={value === 1 ? "M9 0l9 12H0z" : "M9 12L0 0h18z"} /></svg>;
    if (!member) return <Link className={s.arrow} href={accessPath("iscriviti", pathname)} prefetch={false} aria-label={`${label}: serve un account`}>{shape}</Link>;
    return (
      <button type="button" className={`${s.arrow} ${value === 1 ? s.up : s.down}`} aria-label={label} aria-pressed={vote.mine === value}
        disabled={own} title={own ? "Non puoi votare quello che scrivi tu" : undefined} onClick={() => cast(value)}>{shape}</button>
    );
  };
  return (
    <div className={pill ? `${s.vote} ${s.pill}` : s.vote}>
      {arrow(1)}
      <strong aria-live="polite">{vote.total}<span className={s.hidden}> {vote.total === 1 ? "voto" : "voti"}</span></strong>
      {arrow(-1)}
      {problem && <span className={s.error} role="alert">{problem}</span>}
    </div>
  );
}

export function Save({ id, saved }: { id: number; saved: boolean }) {
  const [keep, setKeep] = useState(saved);
  const [pending, start] = useTransition();
  return (
    <button type="button" className={`${s.pill} ${s.square}`} aria-label={keep ? "Salvata" : "Salva"} title={keep ? "Salvata" : "Salva"} aria-pressed={keep} disabled={pending} onClick={() => start(async () => {
      const reply = await salva(id, !keep).catch(() => ({ error: "" }));
      if (reply.error === undefined) setKeep(!keep);
    })}><Icon sign={keep ? "bookmarked" : "bookmark"} /></button>
  );
}

export function Share({ path, title, pill }: { path: string; title: string; pill?: boolean }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const url = () => new URL(path, window.location.origin).href;
  const share = async () => {
    // Phones have their own sharing panel.
    if (window.matchMedia("(pointer: coarse)").matches && typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url: url() });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    setCopied(false);
    setOpen(!open);
  };
  useEffect(() => { if (open) field.current?.select(); }, [open]);
  const copy = async () => {
    field.current?.select();
    try {
      await navigator.clipboard.writeText(url());
      setCopied(true);
    } catch { /* The text stays selected, ready to be copied by hand. */ }
  };
  return (
    <>
      <button type="button" className={pill ? s.pill : s.plain} aria-expanded={open} onClick={() => void share()}><Icon sign="share" />Condividi</button>
      {open && (
        <span className={s.panelRow}>
          <input ref={field} readOnly aria-label="Link da condividere" value={url()} />
          <button type="button" className={`${s.button} ${s.quiet}`} onClick={() => void copy()}><Icon sign={copied ? "check" : "copy"} />{copied ? "Copiato" : "Copia link"}</button>
        </span>
      )}
    </>
  );
}

/** Everything rarer than a vote, behind one button: what appears depends on who is looking. */
export function More({ kind, id, own, fromHere, admin, pill, issue, children }: {
  kind: Target; id: number; own: boolean; fromHere: boolean; admin: boolean; pill?: boolean; issue?: boolean; children?: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState<"issue" | "report" | "delete" | "down" | null>(null);
  if (own && !fromHere && !children) return null;
  const all = <button type="button" className={pill ? `${s.pill} ${s.square}` : s.sign} aria-label="Altro" title="Altro" aria-expanded={shown} onClick={() => { setShown(!shown); setOpen(null); }}><Icon sign="dots" /></button>;
  if (!shown) return all;
  const choice = (name: "issue" | "report" | "delete" | "down", sign: Sign, label: string) => (
    <button type="button" className={s.plain} aria-expanded={open === name} onClick={() => setOpen(open === name ? null : name)}><Icon sign={sign} />{label}</button>
  );
  return (
    <>
      {all}
      <span className={s.more}>
        {children}
        {(issue || open === "issue") && choice("issue", "issue", admin ? "Apri una issue su GitHub" : "Chiedi una issue su GitHub")}
        {!own && choice("report", "flag", "Segnala")}
        {own && fromHere && choice("delete", "trash", "Elimina")}
        {admin && !own && choice("down", "trash", "Togli dal forum")}
      </span>
      {open === "issue" && <IssueForm id={id} admin={admin} />}
      {open === "report" && <ReportForm kind={kind} id={id} />}
      {open === "delete" && <DeleteForm kind={kind} id={id} />}
      {open === "down" && <TakeDownForm kind={kind} id={id} />}
    </>
  );
}
const TargetFields = ({ kind, id }: { kind: Target; id: number }) => <><input type="hidden" name="tipo" value={kind} /><input type="hidden" name="id" value={id} /></>;

function IssueForm({ id, admin }: { id: number; admin: boolean }) {
  const { state, pending, form } = useOsForm(chiediIssue);
  if (state.done) return <p className={s.panel} role="status">{state.done}</p>;
  return (
    <form {...form} className={`${s.panel} ${s.stackTight}`}>
      <input type="hidden" name="id" value={id} />
      <Area name="cosa" label="Cosa c'è da fare?" hint={admin ? undefined : "Una issue è una cosa da fare, scritta su GitHub per chi lavora al progetto. Un amministratore leggerà la richiesta."} rows={2} max={500} state={state} />
      <ErrorText state={state} />
      <div><button className={s.button} disabled={pending}>{admin ? "Apri la issue" : "Manda la richiesta"}</button></div>
    </form>
  );
}
function ReportForm({ kind, id }: { kind: Target; id: number }) {
  const { state, pending, form } = useOsForm(segnala);
  if (state.done) return <p className={s.panel} role="status">{state.done}</p>;
  return (
    <form {...form} className={s.panel}>
      <TargetFields kind={kind} id={id} />
      <ErrorText state={state} />
      <span className={s.panelRow}>
        <select name="motivo" aria-label="Perché lo segnali?" autoFocus>{Object.entries(REPORT_REASONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <button className={`${s.button} ${s.quiet}`} disabled={pending}>Manda</button>
      </span>
    </form>
  );
}
function DeleteForm({ kind, id }: { kind: Target; id: number }) {
  const { state, pending, form } = useOsForm(elimina);
  return (
    <form {...form} className={`${s.panel} ${s.stackTight}`}>
      <TargetFields kind={kind} id={id} />
      <p>{kind === "discussione" ? "Vuoi eliminare questa discussione?" : "Vuoi eliminare questo commento?"} Non si può tornare indietro.</p>
      <ErrorText state={state} />
      <div><button className={`${s.button} ${s.quiet}`} disabled={pending} autoFocus>Sì, elimina</button></div>
    </form>
  );
}
function TakeDownForm({ kind, id }: { kind: Target; id: number }) {
  const { state, pending, form } = useOsForm(decidiSegnalazione);
  return (
    <form {...form} className={`${s.panel} ${s.stackTight}`}>
      <TargetFields kind={kind} id={id} />
      <input type="hidden" name="scelta" value="si" />
      <Area name="motivo" label="Motivo" rows={2} max={500} state={state} />
      <ErrorText state={state} />
      <div><button className={`${s.button} ${s.quiet}`} disabled={pending}>Togli dal forum</button></div>
    </form>
  );
}
