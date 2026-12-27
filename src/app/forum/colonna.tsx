import Link from "next/link";
import type { ReactNode } from "react";
import { discussionPath, plural, timeAgo, type Discussion } from "@/lib/os/model";
import { visitorList } from "@/lib/os/public";
import { TopicName } from "./interazioni";
import { Figure } from "./pezzi";
import s from "./forum.module.css";

const SHOWN = 5;

function Box({ title, items, now }: { title: string; items: readonly Discussion[]; now: number }) {
  if (items.length === 0) return null;
  return (
    <section className={s.side}>
      <h2>{title}</h2>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <div>
              <div className={s.meta}><TopicName topic={item.argomento} /><time dateTime={item.creata}>{timeAgo(item.creata, now)}</time></div>
              <Link href={discussionPath(item.id)} prefetch={false}>{item.titolo}</Link>
              <p className={s.meta}><span>{plural(item.voti, "voto", "voti")}</span><span>{plural(item.commenti, "commento", "commenti")}</span></p>
            </div>
            <Figure picture={item.immagine} small />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Puts the recent and the popular discussions next to a page. Same reads as the visitors' lists, shared for a minute. */
export async function WithSide({ children, except }: { children: ReactNode; except?: number }) {
  const [recent, popular] = await Promise.all([visitorList("nuove", null, 1), visitorList("votate", null, 1)]);
  const now = new Date().getTime();
  const pick = (items: readonly Discussion[]) => items.filter((item) => item.id !== except).slice(0, SHOWN);
  return (
    <div className={s.columns}>
      <div>{children}</div>
      <aside className={s.right} aria-label="Altre discussioni">
        <Box title="Post recenti" items={pick(recent)} now={now} />
        <Box title="Più popolari" items={pick(popular.filter((item) => item.voti > 0))} now={now} />
      </aside>
    </div>
  );
}
