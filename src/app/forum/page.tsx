import Link from "next/link";
import { isSort, PAGE_SIZE, SORTS, type Sort } from "@/lib/os/model";
import { MAX_PAGES, topicList, visitorList } from "@/lib/os/public";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { Welcome } from "./benvenuto";
import { WithSide } from "./colonna";
import { Icon, Tile, TopicStrip } from "./interazioni";
import { canTakePart, Compose, DiscussionList, SiteData } from "./pezzi";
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
  const items = found.slice(0, PAGE_SIZE);
  const member = canTakePart(viewer);
  // Only on the first page people see: from there on they already know where they are.
  const welcome = !viewer && !filtered && sort === "evidenza" && page === 1;
  return (
    // The first ones are on the screen together with the column on the right.
    <WithSide seen={items.slice(0, 6).map(({ id }) => id)}>
      {topic && !search && <TopicStrip current={topic} />}
      {welcome ? <Welcome /> : <h1 className={filtered ? s.listTitle : s.hidden}>{entry && !search && <Tile icon={entry.icona} color={entry.colore} group={entry.gruppo} />}{search ? `«${search}»` : entry?.nome ?? "Discussioni"}</h1>}
      {entry?.descrizione && !search && <p className={s.listNote}>{entry.descrizione}</p>}
      {entry && !search && <SiteData topics={[entry.id]} />}
      {!topic && !search && <TopicStrip current={null} />}
      {member && !search && <Compose viewer={viewer!} topic={topic} />}
      {/* On large screens the menu on the left has the same choices, except inside a topic or a search. */}
      <nav className={filtered ? s.tabs : `${s.tabs} ${s.narrow}`} aria-label="Ordina">
        {(Object.keys(SORTS) as Sort[]).map((value) => <Link key={value} href={link({ ordine: value })} aria-current={value === sort ? "true" : undefined} prefetch={false}>{SORTS[value]}</Link>)}
      </nav>
      <DiscussionList items={items} viewer={viewer} now={new Date().getTime()} topic={topic} empty={<>
        <p>{filtered ? "Nessuna discussione trovata." : "Ancora nessuna discussione."}</p>
        <div className={s.buttons}>
          {member && <Link className={s.button} href={topic ? `/forum/nuova?argomento=${topic}` : "/forum/nuova"} prefetch={false}><Icon sign="plus" />Apri la prima</Link>}
          {filtered && <Link className={`${s.button} ${s.quiet}`} href="/forum" prefetch={false}>Tutte le discussioni</Link>}
        </div>
      </>} />
      {(page > 1 || (found.length > PAGE_SIZE && page < MAX_PAGES)) && (
        <nav className={s.buttons} aria-label="Pagine">
          {page > 1 && <Link className={`${s.button} ${s.quiet}`} href={link({ pagina: page - 1 })} prefetch={false}>Precedenti</Link>}
          {found.length > PAGE_SIZE && page < MAX_PAGES && <Link className={`${s.button} ${s.quiet}`} href={link({ pagina: page + 1 })} prefetch={false}>Successive</Link>}
        </nav>
      )}
    </WithSide>
  );
}
