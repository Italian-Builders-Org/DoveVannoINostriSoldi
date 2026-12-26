import Link from "next/link";
import { isSort, isTopic, PAGE_SIZE, SORTS, TOPICS, type Sort, type Topic } from "@/lib/os/model";
import { MAX_PAGES, visitorList } from "@/lib/os/public";
import { readAccess } from "@/lib/os/session";
import { store } from "@/lib/os/store";
import { Finder } from "./interazioni";
import { DiscussionList } from "./pezzi";
import s from "./os.module.css";

type Query = Promise<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function DiscussionsPage({ searchParams }: { searchParams: Query }) {
  const query = await searchParams;
  const sort: Sort = isSort(query.ordine) ? query.ordine : "evidenza";
  const topic: Topic | null = isTopic(query.argomento) ? query.argomento : null;
  const search = one(query.cerca).normalize("NFC").trim().slice(0, 80);
  const page = Math.min(MAX_PAGES, Math.max(1, Math.floor(Number(one(query.pagina))) || 1));
  const { session, viewer } = await readAccess();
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
    return params.size ? `/os?${params}` : "/os";
  };
  const filtered = Boolean(search || topic);
  return (
    <div className={s.stack}>
      {viewer ? <h1 className={s.hidden}>Discussioni</h1> : (
        <div className={s.stackTight}>
          <h1>Come far funzionare meglio i servizi pubblici?</h1>
          <p>Se ne parla qui. <Link href="/os/come-funziona">Come funziona</Link></p>
        </div>
      )}
      <Finder key={`${topic} ${search}`} filtered={filtered}
        tabs={(
          <nav className={s.tabs} aria-label="Ordina">
            {(Object.keys(SORTS) as Sort[]).map((value) => <Link key={value} href={link({ ordine: value })} aria-current={value === sort ? "true" : undefined} prefetch={false}>{SORTS[value]}</Link>)}
          </nav>
        )}>
        <form className={s.filter} action="/os" role="search">
          {sort !== "evidenza" && <input type="hidden" name="ordine" value={sort} />}
          <input type="search" name="cerca" defaultValue={search} aria-label="Cerca una discussione" maxLength={80} />
          <select name="argomento" defaultValue={topic ?? ""} aria-label="Argomento">
            <option value="">Tutti gli argomenti</option>
            {Object.entries(TOPICS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <button className={`${s.button} ${s.quiet}`}>Cerca</button>
        </form>
      </Finder>
      <DiscussionList items={found.slice(0, PAGE_SIZE)} viewer={viewer} now={new Date().getTime()}
        empty={filtered ? "Nessuna discussione trovata." : "Ancora nessuna discussione."} />
      {(page > 1 || (found.length > PAGE_SIZE && page < MAX_PAGES)) && (
        <nav className={s.buttons} aria-label="Pagine">
          {page > 1 && <Link className={`${s.button} ${s.quiet}`} href={link({ pagina: page - 1 })} prefetch={false}>Precedenti</Link>}
          {found.length > PAGE_SIZE && page < MAX_PAGES && <Link className={`${s.button} ${s.quiet}`} href={link({ pagina: page + 1 })} prefetch={false}>Successive</Link>}
        </nav>
      )}
    </div>
  );
}
