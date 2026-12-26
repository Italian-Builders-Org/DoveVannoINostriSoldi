import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { avatarLayers } from "@/lib/os/avatar";
import { plainText } from "@/lib/os/github-text";
import { topicIconPath } from "@/lib/os/icons";
import {
  discussionPath, picturePath, plural, profilePath, timeAgo, TOPICS,
  type Author, type Comment, type CommentNode, type Discussion, type Picture, type Topic, type Viewer,
} from "@/lib/os/model";
import { REPO_URL } from "@/lib/site";
import { CommentForm, Fold, More, Save, Share, Vote } from "./interazioni";
import { Markdown } from "./markdown";
import s from "./os.module.css";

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

export function TopicName({ topic }: { topic: Topic }) {
  return (
    <span className={s.topic}>
      <svg className={s.icon} viewBox="0 0 109 109" aria-hidden="true"><path d={topicIconPath(topic)} /></svg>
      {TOPICS[topic]}
    </span>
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

export function Meta({ item, now }: { item: Discussion; now: number }) {
  const state = STATES[item.stato];
  return (
    <div className={s.meta}>
      <TopicName topic={item.argomento} />
      <Byline author={item.autore} />
      <time dateTime={item.creata}>{timeAgo(item.creata, now)}</time>
      {state && <span className={`${s.tag} ${s.tagStrong}`}>{state}</span>}
      {item.numero !== null && (
        <a className={s.tag} href={`${REPO_URL}/issues/${item.numero}`} target="_blank" rel="noopener">
          GitHub #{item.numero}{!item.aperta && ", chiusa"}
        </a>
      )}
    </div>
  );
}

export const canTakePart = (viewer: Viewer | null) => viewer?.stato === "attivo";
const commentCount = (count: number) => count === 0 ? "Nessun commento" : plural(count, "commento", "commenti");

export function DiscussionRow({ item, viewer, now }: { item: Discussion; viewer: Viewer | null; now: number }) {
  return (
    <li className={item.immagine ? `${s.row} ${s.rowPicture}` : s.row}>
      <Vote kind="discussione" id={item.id} total={item.voti} mine={item.mioVoto} own={item.mia} member={canTakePart(viewer)} />
      <div className={s.stackTight}>
        <Meta item={item} now={now} />
        <h2 className={s.rowTitle}><Link href={discussionPath(item.id)} prefetch={false}>{item.titolo}</Link></h2>
        <p className={s.excerpt}>{plainText(item.testo).slice(0, 260)}</p>
        <div className={s.actions}>
          <Link className={s.small} href={discussionPath(item.id)} prefetch={false}>{commentCount(item.commenti)}</Link>
          {item.stato === "pubblica" && <Share path={discussionPath(item.id)} title={item.titolo} />}
        </div>
      </div>
      <Figure picture={item.immagine} small />
    </li>
  );
}

export function DiscussionList({ items, viewer, now, empty }: { items: readonly Discussion[]; viewer: Viewer | null; now: number; empty: ReactNode }) {
  if (items.length === 0) return <p className={s.empty}>{empty}</p>;
  return <ul className={s.list}>{items.map((item) => <DiscussionRow key={item.id} item={item} viewer={viewer} now={now} />)}</ul>;
}

function CommentItem({ item, viewer, now, open, depth }: { item: CommentNode; viewer: Viewer | null; now: number; open: boolean; depth: number }) {
  const replies = item.risposte.length > 0 && (
    <ul className={depth < 5 ? s.replies : s.repliesFlat}>
      {item.risposte.map((reply) => <CommentItem key={reply.id} item={reply} viewer={viewer} now={now} open={open} depth={depth + 1} />)}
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
          <time dateTime={item.creato}>{timeAgo(item.creato, now)}</time>
          {item.origine === "github" && <span className={s.tag}>da GitHub</span>}
        </div>}
        answers={item.risposte.length}
        replies={replies}
        actions={<>
          <Vote kind="commento" id={item.id} total={item.voti} mine={item.mioVoto} own={item.mio} member={member} flat />
          {open && <Share path={discussionPath(item.discussione, item.id)} title="Un commento su DVNS OS" />}
          {member && <More kind="commento" id={item.id} own={item.mio} fromHere={item.origine === "os"} admin={viewer?.ruolo === "admin"} />}
        </>}
        reply={member ? <CommentForm discussion={item.discussione} parent={item.id} /> : null}
      >
        <div className={s.prose}><Markdown source={item.testo} /></div>
        <Figure picture={item.immagine} />
      </Fold>
    </li>
  );
}

export function CommentTree({ items, viewer, now, open }: { items: readonly CommentNode[]; viewer: Viewer | null; now: number; open: boolean }) {
  return <ul className={s.comments}>{items.map((item) => <CommentItem key={item.id} item={item} viewer={viewer} now={now} open={open} depth={0} />)}</ul>;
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
      {live && <Vote kind="discussione" id={item.id} total={item.voti} mine={item.mioVoto} own={item.mia} member={member} flat />}
      {item.stato === "pubblica" && <Share path={discussionPath(item.id)} title={item.titolo} />}
      {member && live && <Save id={item.id} saved={item.salvata} />}
      {member && <More kind="discussione" id={item.id} own={item.mia} fromHere={item.origine === "os"} admin={viewer?.ruolo === "admin" && live} />}
    </div>
  );
}
