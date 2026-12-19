"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { FOOTER_SITEMAP_GROUPS, siteMapLinkLabel } from "@/lib/site-navigation";
import { IMMERSIVE_MAPS } from "@/lib/immersive-maps";
import { filterDirectory } from "@/lib/frontend-exploration";
import { Icon } from "@/components/icons";
import styles from "./site-directory.module.css";

// The maps already belong to their topics. Keep "mappe" searchable without
// counting the same pages again in a separate group.
const mapPaths = new Set(IMMERSIVE_MAPS.map((map) => map.href));
const directory = FOOTER_SITEMAP_GROUPS.map((group) => ({
  ...group,
  links: group.links.map((link) => mapPaths.has(link.href) ? { ...link, keywords: "mappe" } : link),
}));

const directorySize = directory.reduce((total, group) => total + group.links.length, 0);

export function SiteDirectory() {
  const [query, setQuery] = useState("");
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const topicsRef = useRef<HTMLDetailsElement>(null);
  const groups = filterDirectory(directory, query);
  const count = groups.reduce((total, group) => total + group.links.length, 0);
  const filtering = query.trim().length > 0;

  // Next's client navigation scrolls to a fragment without revealing closed details.
  useEffect(() => {
    const topics = topicsRef.current;
    if (topics && window.location.hash === "#esplora") {
      topics.open = true;
      topics.scrollIntoView({ block: "start" });
    }
  }, []);

  return (
    <details className={styles.topics} ref={topicsRef}>
      <summary><Icon name="search" size={20} /> Cerca tra {directorySize} pagine</summary>
      <nav id="esplora" className={styles.directory} aria-label="Mappa dei dati">
        <div className={styles.filter} role="search" aria-label="Filtra la mappa dei dati">
          <label className="sr-only" htmlFor={inputId}>Filtra le pagine per argomento</label>
          <div className={styles.filterRow}>
            <Icon name="search" size={20} />
            <input ref={inputRef} id={inputId} type="search" value={query} maxLength={120} autoComplete="off"
              placeholder="Cerca per argomento" onChange={(event) => setQuery(event.target.value)} />
            {query ? <button type="button" aria-label="Cancella filtro" onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}><Icon name="close" size={18} /></button> : null}
          </div>
          <p className={styles.resultCount} role="status">{filtering ? `${count} ${count === 1 ? "pagina trovata" : "pagine trovate"}` : `${count} pagine disponibili`}</p>
        </div>
        <div className={styles.columns}>
          {groups.map((group) => (
            <details key={`${group.title}:${filtering}`} className={styles.group} open={filtering}>
              <summary>
                <h3>{group.title}</h3>
                <span className={styles.count}>{group.links.length}</span>
              </summary>
              <ul>
                {group.links.map((link) => (
                  <li key={link.href}>
                    <Link prefetch={false} href={link.href}>{siteMapLinkLabel(link)}</Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
        {!count && <div className={styles.empty}>
          <p>Nessuna pagina corrisponde a «{query.trim()}».</p>
          <Link prefetch={false} href={`/cerca?q=${encodeURIComponent(query.trim())}`} className="link-arrow">Cerca anche nei dati e nei documenti</Link>
        </div>}
      </nav>
    </details>
  );
}
