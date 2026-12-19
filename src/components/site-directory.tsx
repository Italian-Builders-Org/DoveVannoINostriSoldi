"use client";

import Link from "next/link";
import { useState } from "react";
import { FOOTER_SITEMAP_GROUPS, siteMapLinkLabel } from "@/lib/site-navigation";
import styles from "./site-directory.module.css";

function DirectoryGroup({ group }: Readonly<{ group: (typeof FOOTER_SITEMAP_GROUPS)[number] }>) {
  const [open, setOpen] = useState(false);
  return <details className={styles.group} open={open}>
    <summary onClick={(event) => { event.preventDefault(); setOpen(!open); }}>
      <h3>{group.title}</h3>
      <span className={styles.count}>{group.links.length}</span>
    </summary>
    <ul>{group.links.map((link) => <li key={link.href}>
      <Link prefetch={false} href={link.href}>{siteMapLinkLabel(link)}</Link>
    </li>)}</ul>
  </details>;
}

/**
 * Full index of the site: every category is visible, each one opens its pages.
 * Search lives in the header and the maps have their own preview tiles above.
 */
export function SiteDirectory() {
  return <nav className={styles.directory} aria-label="Mappa dei dati">
    <div className={styles.columns}>
      {FOOTER_SITEMAP_GROUPS.map((group) => <DirectoryGroup key={group.title} group={group} />)}
    </div>
  </nav>;
}
