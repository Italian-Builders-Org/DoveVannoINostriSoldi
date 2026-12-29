import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { accessPath } from "@/lib/os/access";
import { commentTree, discussionPath, mainTopic, plural, type Author } from "@/lib/os/model";
import { topicList, visitorDiscussion, visitorList } from "@/lib/os/public";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { REPO_URL } from "@/lib/site";
import { People, WithSide } from "../../colonna";
import { CommentForm, TopicNames } from "../../interazioni";
import { Markdown, wordsWith } from "../../markdown";
import { canTakePart, CommentTree, OnGitHubNote, DiscussionActions, Figure, Meta, SiteData, Titles } from "../../pezzi";
import s from "../../forum.module.css";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const load = cache(async (raw: string) => {
  const { session } = await readAccess();
  if (!/^[1-9]\d{0,8}$/u.test(raw)) notFound();
  const item = await (session ? store.discussion(session, Number(raw)) : visitorDiscussion(Number(raw)));
  if (!item) notFound();
  return item;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const item = await load((await params).id);
  return { title: item.titolo };
}

export default async function DiscussionPage({ params, searchParams }: Props) {
  const item = await load((await params).id);
  const { viewer } = await readAccess();
  const sort = (await searchParams).commenti === "nuovi" ? "nuovi" : "votati";
  const tree = commentTree(item.elenco, sort);
  const now = new Date().getTime();
  const open = item.stato === "pubblica";
  const live = open || item.stato === "in_attesa";
  const member = canTakePart(viewer);
  // One list only, however many topics it has: each is one more read for every visit.
  const topic = mainTopic(item.argomenti, await topicList());
  const more = (topic ? await visitorList("evidenza", topic.id, 1) : []).filter(({ id }) => id !== item.id).slice(0, 4);
  // Whoever opened it first, then in the order they wrote.
  const people = [...new Map([item.autore, ...item.elenco.map((comment) => comment.autore)].filter((one): one is Author => one !== null).map((one) => [one.nome, one])).values()];
  const words = wordsWith(people.map(({ nome }) => nome));
  return (
    <WithSide seen={[item.id, ...more.map(({ id }) => id)]} first={<People people={people} />}><article className={s.stackWide}>
      <div className={s.stack}>
        <TopicNames ids={item.argomenti} />
        <h1>{item.titolo}</h1>
        <Meta item={item} now={now} />
        <div className={`${s.prose} ${s.lead}`}><Markdown source={item.testo} words={words} github={item.origine === "github"} /></div>
        <Figure picture={item.immagine} first />
        {item.motivo && <p className={s.box}><span><strong>Motivo:</strong> {item.motivo}</span></p>}
        {item.stato === "in_attesa" && (viewer?.ruolo === "admin"
          ? <div><Link className={s.button} href="/forum/amministrazione">Decidi</Link></div>
          : <p className={s.box}>Per ora la vedono solo gli iscritti.</p>)}
        <DiscussionActions item={item} viewer={viewer} />
        <OnGitHubNote item={item} />
      </div>
      {(live || tree.length > 0) && (
        <section className={s.stack} aria-labelledby="commenti">
          <div className={s.between}>
            <h2 id="commenti">{item.commenti > 0 ? plural(item.commenti, "commento", "commenti") : "Ancora nessun commento"}</h2>
            {tree.length > 4 && (
              <nav className={s.tabs} aria-label="Ordina i commenti">
                <Link href={discussionPath(item.id)} aria-current={sort === "votati" ? "true" : undefined} prefetch={false} scroll={false}>Più votati</Link>
                <Link href={`${discussionPath(item.id)}?commenti=nuovi`} aria-current={sort === "nuovi" ? "true" : undefined} prefetch={false} scroll={false}>Nuovi</Link>
              </nav>
            )}
          </div>
          {live && (member ? <CommentForm discussion={item.id} /> : !viewer && <div><Link className={s.button} href={accessPath("iscriviti", discussionPath(item.id))}>Iscriviti per commentare</Link></div>)}
          {tree.length > 0 && <CommentTree items={tree} viewer={viewer} now={now} open={open} author={item.autore?.nome ?? null} words={words} />}
          {item.elenco.length >= 1_000 && item.numero !== null && <p>Qui ci sono i primi mille commenti. <a href={`${REPO_URL}/issues/${item.numero}`}>Leggi gli altri su GitHub</a>.</p>}
        </section>
      )}
      <footer className={s.stack}>
        {topic && more.length > 0 && (
          <section className={s.side}>
            <div className={s.between}><h2>Altre su {topic.nome}</h2><Link className={s.plain} href={`/forum?argomento=${topic.id}`} prefetch={false}>Vedi tutte</Link></div>
            <Titles items={more} now={now} topics={false} />
          </section>
        )}
        <SiteData topics={item.argomenti} />
      </footer>
    </article></WithSide>
  );
}
