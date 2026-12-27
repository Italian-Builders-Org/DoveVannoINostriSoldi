import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { accessPath } from "@/lib/os/access";
import { commentTree, discussionPath, plural } from "@/lib/os/model";
import { visitorDiscussion } from "@/lib/os/public";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { REPO_URL } from "@/lib/site";
import { WithSide } from "../../colonna";
import { CommentForm } from "../../interazioni";
import { Markdown } from "../../markdown";
import { canTakePart, CommentTree, DiscussionActions, Figure, Meta } from "../../pezzi";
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
  return (
    <WithSide except={item.id}><article className={s.stackWide}>
      <div className={s.stack}>
        <Meta item={item} now={now} />
        <h1>{item.titolo}</h1>
        <div className={`${s.prose} ${s.lead}`}><Markdown source={item.testo} /></div>
        <Figure picture={item.immagine} first />
        {item.motivo && <p className={s.box}><span><strong>Motivo:</strong> {item.motivo}</span></p>}
        {item.stato === "in_attesa" && (viewer?.ruolo === "admin"
          ? <div><Link className={s.button} href="/forum/amministrazione">Decidi</Link></div>
          : <p className={s.box}>Per ora la vedono solo gli iscritti.</p>)}
        <DiscussionActions item={item} viewer={viewer} />
      </div>
      {live && (member ? <CommentForm discussion={item.id} /> : !viewer && <div><Link className={s.button} href={accessPath("iscriviti", discussionPath(item.id))}>Iscriviti per commentare</Link></div>)}
      {tree.length > 0 && (
        <section className={s.stackTight} aria-labelledby="commenti">
          <div className={s.between}>
            <h2 id="commenti">{plural(item.commenti, "commento", "commenti")}</h2>
            {tree.length > 4 && (
              <nav className={s.tabs} aria-label="Ordina i commenti">
                <Link href={discussionPath(item.id)} aria-current={sort === "votati" ? "true" : undefined} prefetch={false} scroll={false}>Più votati</Link>
                <Link href={`${discussionPath(item.id)}?commenti=nuovi`} aria-current={sort === "nuovi" ? "true" : undefined} prefetch={false} scroll={false}>Nuovi</Link>
              </nav>
            )}
          </div>
          <CommentTree items={tree} viewer={viewer} now={now} open={open} />
          {item.elenco.length >= 1_000 && item.numero !== null && <p>Qui ci sono i primi mille commenti. <a href={`${REPO_URL}/issues/${item.numero}`}>Leggi gli altri su GitHub</a>.</p>}
        </section>
      )}
    </article></WithSide>
  );
}
