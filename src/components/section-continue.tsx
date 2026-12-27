"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useId } from "react";
import { Icon } from "@/components/icons";
import { topicOfPage } from "@/lib/os/links";
import { SECTION_HUES } from "@/lib/section-hues";
import { sectionContinuation, type NavLink } from "@/lib/site-navigation";
import { publicSurfacePath } from "@/lib/snapshot-routing";
import styles from "./section-continue.module.css";

/** The same "where next" ending on every section page, built from the header menu. */
export function SectionContinue({ forum }: Readonly<{ forum: string | null }>) {
  const pathname = publicSurfacePath(usePathname());
  return (
    <Suspense fallback={<SectionContinueContent pathname={pathname} search="" forum={forum} />}>
      <SectionContinueWithSearch pathname={pathname} forum={forum} />
    </Suspense>
  );
}

function SectionContinueWithSearch({ pathname, forum }: Readonly<{ pathname: string; forum: string | null }>) {
  const search = useSearchParams();
  return <SectionContinueContent pathname={pathname} search={search.toString()} forum={forum} />;
}

/** Consecutive links that share a theme heading (studies and the grouped sections). */
function linkRuns(links: readonly NavLink[]): { group?: string; links: NavLink[] }[] {
  const runs: { group?: string; links: NavLink[] }[] = [];
  for (const link of links) {
    const last = runs.at(-1);
    if (last && last.group === link.group) last.links.push(link);
    else runs.push({ group: link.group, links: [link] });
  }
  return runs;
}

function SectionContinueContent({ pathname, search, forum }: Readonly<{ pathname: string; search: string; forum: string | null }>) {
  const titleId = useId();
  const next = sectionContinuation(pathname, search);
  if (!next) return null;
  const repeatsOnlySimulator = pathname === "/simulatori" && next.links.length === 1;
  const pages = next.section && next.links.length > 0 && !repeatsOnlySimulator;
  const topic = forum ? topicOfPage(pathname) : null;
  const runs = linkRuns(next.links);
  const grouped = runs.some((run) => run.group);
  // Links outside every theme (the archive) sit next to the title.
  const ungrouped = grouped ? runs.filter((run) => !run.group).flatMap((run) => run.links) : [];
  return (
    <nav className={`shell ${styles.continue}`} aria-labelledby={titleId} data-section-continue="">
      {topic ? (
        <p className={styles.forum}>
          <Icon name="chat" size={20} />
          <span>Hai una domanda o una proposta su questi dati? <a href={`${forum}/forum?argomento=${topic.id}`}>Parlane nel forum, in {topic.name}</a></span>
        </p>
      ) : null}
      <h2 id={titleId} className={styles.title}>
        {pages ? <Icon name={next.section!.icon} size={20} style={{ color: SECTION_HUES[next.section!.icon] }} /> : null}
        {pages ? `Altro in ${next.section!.label}` : "Continua a esplorare"}
      </h2>
      {ungrouped.length ? (
        <p className={styles.extra}>
          {ungrouped.map((link) => <Link key={link.href} prefetch={false} href={link.href}>{link.label}</Link>)}
        </p>
      ) : null}
      {/* No prefetch: a section can list twenty pages, each with its own data. */}
      {pages && grouped ? (
        // Themed sections (Studi, Soldi, ...): one column per theme, so short and long runs line up.
        <div className={styles.groups}>
          {runs.filter((run) => run.group).map((run) => (
            <section key={run.group} className={styles.group} aria-label={run.group}>
              <h3 className={styles.groupTitle}>{run.group}</h3>
              <ul className={styles.groupLinks}>
                {run.links.map((link) => (
                  <li key={link.href}><Link prefetch={false} href={link.href}>{link.label}</Link></li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : pages ? (
        <ul className={styles.links}>
          {next.links.map((link) => (
            <li key={link.href}><Link prefetch={false} href={link.href}>{link.label}</Link></li>
          ))}
        </ul>
      ) : null}
      <div className={styles.sections}>
        {pages ? <h3 className={styles.sectionsTitle}>Altre sezioni</h3> : null}
        <ul>
          {next.sections.map((section) => (
            <li key={section.href}>
              <Link prefetch={false} href={section.href}>
                <Icon name={section.icon} size={18} style={{ color: SECTION_HUES[section.icon] }} />
                {section.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
