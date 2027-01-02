import type { ReactNode } from "react";
import type { Author, Discussion } from "@/lib/os/model";
import { visitorList } from "@/lib/os/public";
import { Byline, Titles } from "./pezzi";
import s from "./forum.module.css";

const SHOWN = 5;

function Box({ title, items, now }: { title: string; items: readonly Discussion[]; now: number }) {
  if (items.length === 0) return null;
  return <section className={s.side}><h2>{title}</h2><Titles items={items} now={now} /></section>;
}

/** Who has written in a discussion, each with a link to what else they wrote. */
export function People({ people }: { people: readonly Author[] }) {
  if (people.length < 2) return null;
  const shown = people.slice(0, 12);
  return (
    <section className={s.side}>
      <h2>Chi partecipa</h2>
      <div className={s.people}>{shown.map((one) => <Byline key={one.nome} author={one} />)}{people.length > shown.length && <span className={s.mute}>e altri {people.length - shown.length}</span>}</div>
    </section>
  );
}

/**
 * Puts the recent and the popular discussions next to a page. Same reads as the visitors' lists,
 * shared for a minute. `seen`: discussions already on the page, which are not repeated here.
 */
export async function WithSide({ children, seen = [], first }: { children: ReactNode; seen?: readonly number[]; first?: ReactNode }) {
  const [recent, popular] = await Promise.all([visitorList("nuove", null, 1), visitorList("votate", null, 1)]);
  const now = new Date().getTime();
  const taken = new Set(seen);
  const pick = (items: readonly Discussion[]) => items.filter((item) => !taken.has(item.id)).slice(0, SHOWN);
  const latest = pick(recent);
  for (const item of latest) taken.add(item.id);
  return (
    <div className={s.columns}>
      <div>{children}</div>
      <aside className={s.right} aria-label="Altre discussioni">
        {first}
        <Box title="Post recenti" items={latest} now={now} />
        <Box title="Più popolari" items={pick(popular.filter((item) => item.voti > 0))} now={now} />
      </aside>
    </div>
  );
}
