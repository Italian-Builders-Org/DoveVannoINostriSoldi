import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { commentTree, discussionPath, plural } from "@/lib/os/model";
import { visitorDiscussion } from "@/lib/os/public";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { REPO_URL } from "@/lib/site";
import { CommentForm } from "../../interazioni";
import { Markdown } from "../../markdown";
import { canTakePart, CommentTree, DiscussionActions, Figure, Meta } from "../../pezzi";
import s from "../../os.module.css";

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
    <div className={s.columns}>
      <article className={s.stackWide}>
        <div className={s.stack}>
          <Meta item={item} now={now} />
          <h1>{item.titolo}</h1>
          <div className={`${s.prose} ${s.lead}`}><Markdown source={item.testo} /></div>
          <Figure picture={item.immagine} first />
          {item.motivo && <p className={s.box}><span><strong>Motivo:</strong> {item.motivo}</span></p>}
          <DiscussionActions item={item} viewer={viewer} />
        </div>
        {live && (member ? <CommentForm discussion={item.id} /> : !viewer && (
          <div className={s.box}>
            <p>Per commentare e votare serve un account.</p>
            <div className={s.buttons}><Link className={s.button} href="/os/iscriviti">Iscriviti</Link><Link className={`${s.button} ${s.quiet}`} href="/os/entra">Entra</Link></div>
          </div>
        ))}
        <section className={s.stackTight} aria-labelledby="commenti">
          <div className={s.between}>
            <h2 id="commenti">{item.commenti ? plural(item.commenti, "commento", "commenti") : "Nessun commento"}</h2>
            {tree.length > 1 && (
              <nav className={s.tabs} aria-label="Ordina i commenti">
                <Link href={discussionPath(item.id)} aria-current={sort === "votati" ? "true" : undefined} prefetch={false} scroll={false}>Più votati</Link>
                <Link href={`${discussionPath(item.id)}?commenti=nuovi`} aria-current={sort === "nuovi" ? "true" : undefined} prefetch={false} scroll={false}>Nuovi</Link>
              </nav>
            )}
          </div>
          <CommentTree items={tree} viewer={viewer} now={now} open={open} />
          {item.elenco.length >= 1_000 && item.numero !== null && <p>Qui ci sono i primi mille commenti. <a href={`${REPO_URL}/issues/${item.numero}`}>Leggi gli altri su GitHub</a>.</p>}
        </section>
      </article>
      <aside className={s.stack}>
        {item.numero !== null ? (
          <div className={s.box}>
            <h2>Collegata a GitHub</h2>
            <p>I commenti scritti qui compaiono nella issue #{item.numero}, e quelli scritti lì compaiono qui.</p>
            <div><a className={`${s.button} ${s.quiet}`} href={`${REPO_URL}/issues/${item.numero}`} target="_blank" rel="noopener">Apri su GitHub</a></div>
            <p className={s.small}>{item.origine === "github" ? "Questa discussione è nata su GitHub." : "Questa discussione è nata qui."}</p>
          </div>
        ) : item.stato === "in_attesa" ? (
          <div className={s.box}>
            <h2>Da approvare</h2>
            <p>Per ora la vedono solo gli iscritti. Quando viene approvata diventa pubblica e si apre la issue su GitHub.</p>
            {viewer?.ruolo === "admin" && <div><Link className={s.button} href="/os/amministrazione">Decidi</Link></div>}
          </div>
        ) : open ? (
          <div className={s.box}><h2>In arrivo su GitHub</h2><p>La issue si apre tra poco. Da quel momento i commenti compaiono in tutti e due i posti.</p></div>
        ) : (
          <div className={s.box}><h2>Non è pubblica</h2><p>Non va su GitHub e la vedi solo tu.</p></div>
        )}
      </aside>
    </div>
  );
}
