import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { avatarLayers } from "@/lib/os/avatar";
import { plainText } from "@/lib/os/github-text";
import {
  discussionPath, picturePath, plural, profilePath, timeAgo,
  type Author, type Comment, type CommentNode, type Discussion, type Picture, type Viewer,
} from "@/lib/os/model";
import { sitePages } from "@/lib/os/links";
import { PUBLIC_SITE_URL, REPO_URL } from "@/lib/site";
import { CommentForm, Fold, Icon, More, Save, Share, TopicNames, Vote } from "./interazioni";
import { Markdown } from "./markdown";
import s from "./forum.module.css";

/** The grey D of the site's mark stands for the name, which is still read aloud. */
export function Logo() {
  return <Link className={s.logo} href="/forum"><BrandMark size={26} mono /><span><span className={s.hidden}>DVNS </span>Forum</span></Link>;
}

export function Avatar({ value, name, big }: { value: readonly number[] | null; name: string; big?: boolean }) {
  const className = big ? `${s.avatar} ${s.avatarBig}` : s.avatar;
  if (!value) return <span className={`${className} ${s.letter}`} aria-hidden="true">{(name[0] ?? "?").toUpperCase()}</span>;
  return (
    <svg className={className} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden="true">
      {avatarLayers(value).map((layer, index) => <path key={index} d={layer.d} fill={layer.fill} />)}
    </svg>
  );
}

export function Byline({ author, strong }: { author: Author | null; strong?: boolean }) {
  if (!author) return <span>Account eliminato</span>;
  return (
    <Link className={s.byline} href={profilePath(author.nome)} prefetch={false}>
      <Avatar value={author.avatar} name={author.nome} />
      {strong ? <strong>{author.nome}</strong> : author.nome}
    </Link>
  );
}

export function Figure({ picture, small, first }: { picture: Picture | null; small?: boolean; first?: boolean }) {
  if (!picture) return null;
  return (
    <Image className={small ? `${s.picture} ${s.thumb}` : s.picture} src={picturePath(picture.id)} unoptimized loading={first ? "eager" : "lazy"}
      width={picture.larghezza} height={picture.altezza} alt={picture.descrizione || "Immagine senza descrizione"} />
  );
}

const STATES: Partial<Record<Discussion["stato"], string>> = { in_attesa: "Da approvare", non_approvata: "Non approvata", rimossa: "Rimossa" };

const State = ({ item }: { item: Discussion }) => STATES[item.stato] ? <span className={`${s.tag} ${s.tagStrong}`}>{STATES[item.stato]}</span> : null;

const OnGitHub = ({ item }: { item: Discussion }) => item.numero === null ? null : (
  <a className={s.tag} href={`${REPO_URL}/issues/${item.numero}`} target="_blank" rel="noopener">
    GitHub #{item.numero}{!item.aperta && ", chiusa"}
  </a>
);

export function Meta({ item, now }: { item: Discussion; now: number }) {
  return (
    <div className={s.meta}>
      <Byline author={item.autore} />
      <time dateTime={item.creata}>{timeAgo(item.creata, now)}</time>
      <State item={item} />
      {item.stato === "pubblica" && item.numero === null && item.issue !== "no" && <span className={s.tag}>{item.issue === "richiesta" ? "Issue richiesta" : "Issue approvata"}</span>}
      <OnGitHub item={item} />
    </div>
  );
}

/** What it means for a discussion to be on GitHub, for people who have never heard of it. */
export function OnGitHubNote({ item }: { item: Discussion }) {
  if (item.stato !== "pubblica" || (item.numero === null && item.issue === "no")) return null;
  const text = item.numero === null
    ? item.issue === "richiesta" ? "Qualcuno ha chiesto di metterla tra le cose da fare del progetto. Decide un amministratore." : "È tra le cose da fare del progetto. Tra poco comparirà anche su GitHub."
    : item.aperta ? "È tra le cose da fare del progetto, su GitHub. I commenti si leggono sia qui sia lì." : "Su GitHub questa cosa da fare è stata chiusa.";
  return <p className={s.note}><Icon sign="issue" /><span>{text} <Link href="/forum/come-funziona" prefetch={false}>Come funziona</Link></span></p>;
}

/** From the topics to the data of the site about them. */
export function SiteData({ topics }: { topics: readonly string[] }) {
  const pages = sitePages(topics);
  if (pages.length === 0) return null;
  return (
    <p className={s.siteData}>
      <Icon sign="popular" /><span>I dati sul sito:</span>
      {pages.map(([href, label]) => <a key={href} href={`${PUBLIC_SITE_URL}${href}`}>{label}</a>)}
    </p>
  );
}

/** Where members start writing: it looks like a field and opens the form, with the topic already chosen. */
export function Compose({ viewer, topic }: { viewer: Viewer; topic: string | null }) {
  return (
    <Link className={s.compose} href={topic ? `/forum/nuova?argomento=${topic}` : "/forum/nuova"} prefetch={false}>
      <Avatar value={viewer.avatar} name={viewer.nome} /><span>Di cosa vuoi parlare?</span><Icon sign="pencil" />
    </Link>
  );
}

/** Titles only, for the lists next to a page or under it. */
export function Titles({ items, now, topics = true }: { items: readonly Discussion[]; now: number; topics?: boolean }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item.id}>
          <div>
            <div className={s.meta}>{topics && <TopicNames ids={item.argomenti.slice(0, 1)} />}<time dateTime={item.creata}>{timeAgo(item.creata, now)}</time></div>
            <Link href={discussionPath(item.id)} prefetch={false}>{item.titolo}</Link>
            <p className={s.meta}><span>{plural(item.voti, "voto", "voti")}</span><span>{plural(item.commenti, "commento", "commenti")}</span></p>
          </div>
          <Figure picture={item.immagine} small />
        </li>
      ))}
    </ul>
  );
}

export const canTakePart = (viewer: Viewer | null) => viewer?.stato === "attivo";

/** A discussion in the list: the whole box leads to it, the commands stay on top. */
export function Post({ item, viewer, now, topic }: { item: Discussion; viewer: Viewer | null; now: number; topic: string | null }) {
  const text = plainText(item.testo).slice(0, 400);
  return (
    <li className={s.post}>
      <TopicNames ids={item.argomenti} except={topic} max={3} />
      <h2 className={s.postTitle}><Link href={discussionPath(item.id)} prefetch={false}>{item.titolo}</Link></h2>
      <div className={s.meta}>
        <Byline author={item.autore} />
        <time dateTime={item.creata}>{timeAgo(item.creata, now)}</time>
        <State item={item} />
        <OnGitHub item={item} />
      </div>
      {text && <p className={s.excerpt}>{text}</p>}
      <Figure picture={item.immagine} />
      <div className={s.actions}>
        <Vote kind="discussione" id={item.id} total={item.voti} mine={item.mioVoto} own={item.mia} member={canTakePart(viewer)} pill />
        <Link className={s.pill} href={`${discussionPath(item.id)}#commenti`} prefetch={false} aria-label={plural(item.commenti, "commento", "commenti")}><Icon sign="comment" />{item.commenti}</Link>
        {item.stato === "pubblica" && <Share path={discussionPath(item.id)} title={item.titolo} pill />}
        {canTakePart(viewer) && (item.stato === "pubblica" || item.stato === "in_attesa") && <Save id={item.id} saved={item.salvata} />}
      </div>
    </li>
  );
}

/** `topic`: the one every discussion here has, which is not repeated. */
export function DiscussionList({ items, viewer, now, empty, topic = null }: { items: readonly Discussion[]; viewer: Viewer | null; now: number; empty: ReactNode; topic?: string | null }) {
  if (items.length === 0) return <div className={s.empty}>{empty}</div>;
  return <ul className={s.posts}>{items.map((item) => <Post key={item.id} item={item} viewer={viewer} now={now} topic={topic} />)}</ul>;
}

/** The same for every comment of a page. `author`: who opened the discussion. */
type Thread = Readonly<{ viewer: Viewer | null; now: number; open: boolean; author: string | null; words: RegExp }>;

function CommentItem({ item, thread, depth }: { item: CommentNode; thread: Thread; depth: number }) {
  const { viewer, now, open, author, words } = thread;
  const replies = item.risposte.length > 0 && (
    <ul className={depth < 5 ? s.replies : s.repliesFlat}>
      {item.risposte.map((reply) => <CommentItem key={reply.id} item={reply} thread={thread} depth={depth + 1} />)}
    </ul>
  );
  if (item.stato !== "pubblico") {
    return <li id={`c${item.id}`} className={s.comment}><p className={s.mute}>Commento {item.stato}</p>{replies}</li>;
  }
  const member = canTakePart(viewer);
  return (
    <li id={`c${item.id}`} className={s.comment}>
      <Fold
        head={<div className={s.meta}>
          <Byline author={item.autore} strong />
          {author !== null && item.autore?.nome === author && <span className={s.tag}>Autore</span>}
          <time dateTime={item.creato}>{timeAgo(item.creato, now)}</time>
        </div>}
        answers={depth === 0 ? item.risposte.length : 0}
        replies={replies}
        actions={<>
          <Vote kind="commento" id={item.id} total={item.voti} mine={item.mioVoto} own={item.mio} member={member} />
        </>}
        more={member && (
          <More kind="commento" id={item.id} own={item.mio} fromHere={item.origine === "os"} admin={viewer?.ruolo === "admin"}>
            {open && <Share path={discussionPath(item.discussione, item.id)} title="Un commento su DVNS Forum" />}
          </More>
        )}
        reply={member ? <CommentForm discussion={item.discussione} parent={item.id} /> : null}
      >
        <div className={s.prose}><Markdown source={item.testo} words={words} github={item.origine === "github"} /></div>
        <Figure picture={item.immagine} />
      </Fold>
    </li>
  );
}

export function CommentTree({ items, ...thread }: Thread & { items: readonly CommentNode[] }) {
  return <ul className={s.comments}>{items.map((item) => <CommentItem key={item.id} item={item} thread={thread} depth={0} />)}</ul>;
}

export function CommentLines({ items, now }: { items: readonly Comment[]; now: number }) {
  return (
    <ul className={s.list}>
      {items.map((item) => (
        <li key={item.id} className={`${s.rowPlain} ${s.stackTight}`}>
          <p className={s.meta}>
            <span>In <Link href={discussionPath(item.discussione, item.id)} prefetch={false}>{item.titolo}</Link></span>
            <time dateTime={item.creato}>{timeAgo(item.creato, now)}</time>
          </p>
          <p className={s.excerpt}>{plainText(item.testo).slice(0, 260)}</p>
          <p className={`${s.small} ${s.mute}`}>{plural(item.voti, "punto", "punti")}</p>
        </li>
      ))}
    </ul>
  );
}

export function DiscussionActions({ item, viewer }: { item: Discussion; viewer: Viewer | null }) {
  const member = canTakePart(viewer);
  const live = item.stato === "pubblica" || item.stato === "in_attesa";
  return (
    <div className={s.actions}>
      {live && <Vote kind="discussione" id={item.id} total={item.voti} mine={item.mioVoto} own={item.mia} member={member} pill />}
      {item.stato === "pubblica" && <Share path={discussionPath(item.id)} title={item.titolo} pill />}
      {member && live && <Save id={item.id} saved={item.salvata} />}
      {member && <More kind="discussione" id={item.id} own={item.mia} fromHere={item.origine === "os"} admin={viewer?.ruolo === "admin" && live}
        issue={item.stato === "pubblica" && item.origine === "os" && item.issue === "no"} pill />}
    </div>
  );
}
