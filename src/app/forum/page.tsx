import Link from "next/link";
import { isSort, PAGE_SIZE, SORTS, type Sort } from "@/lib/os/model";
import { MAX_PAGES, topicList, visitorList } from "@/lib/os/public";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { WithSide } from "./colonna";
import { Tile } from "./interazioni";
import { DiscussionList } from "./pezzi";
import s from "./forum.module.css";

type Query = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function DiscussionsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const sort: Sort = isSort(query.ordine) ? query.ordine : "evidenza";
  const search = one(query.cerca).normalize("NFC").trim().slice(0, 80);
  const page = Math.min(MAX_PAGES, Math.max(1, Math.floor(Number(one(query.pagina))) || 1));
  const { session, viewer } = await readAccess();
  // Only topics that exist: any other value would be one more address to keep in the cache.
  const entry = (await topicList()).find(({ id }) => id === query.argomento);
  const topic = entry?.id ?? null;
  const found = search || session
    ? await store.list(session, { sort, topic, search: search || null, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE })
    : await visitorList(sort, topic, page);
  const link = (change: { ordine?: Sort; pagina?: number }) => {
    const next = { ordine: sort, argomento: topic, cerca: search, pagina: 1, ...change };
    const params = new URLSearchParams();
    if (next.ordine !== "evidenza") params.set("ordine", next.ordine);
    if (next.argomento) params.set("argomento", next.argomento);
    if (next.cerca) params.set("cerca", next.cerca);
    if (next.pagina > 1) params.set("pagina", String(next.pagina));
    return params.size ? `/forum?${params}` : "/forum";
  };
  const filtered = Boolean(search || topic);
  return (
    <WithSide>
      <h1 className={filtered ? s.listTitle : s.hidden}>{entry && !search && <Tile icon={entry.icona} color={entry.colore} />}{search ? `«${search}»` : entry?.nome ?? "Discussioni"}</h1>
      {/* On large screens the menu on the left has the same choices, except inside a topic or a search. */}
      <nav className={filtered ? s.tabs : `${s.tabs} ${s.narrow}`} aria-label="Ordina">
        {(Object.keys(SORTS) as Sort[]).map((value) => <Link key={value} href={link({ ordine: value })} aria-current={value === sort ? "true" : undefined} prefetch={false}>{SORTS[value]}</Link>)}
      </nav>
      <DiscussionList items={found.slice(0, PAGE_SIZE)} viewer={viewer} now={new Date().getTime()}
        empty={filtered ? "Nessuna discussione trovata." : "Ancora nessuna discussione."} />
      {(page > 1 || (found.length > PAGE_SIZE && page < MAX_PAGES)) && (
        <nav className={s.buttons} aria-label="Pagine">
          {page > 1 && <Link className={`${s.button} ${s.quiet}`} href={link({ pagina: page - 1 })} prefetch={false}>Precedenti</Link>}
          {found.length > PAGE_SIZE && page < MAX_PAGES && <Link className={`${s.button} ${s.quiet}`} href={link({ pagina: page + 1 })} prefetch={false}>Successive</Link>}
        </nav>
      )}
    </WithSide>
  );
}
