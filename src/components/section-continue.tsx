"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useId } from "react";
import { sectionContinuation } from "@/lib/site-navigation";
import { publicSurfacePath } from "@/lib/snapshot-routing";
import styles from "./section-continue.module.css";

/** The same "where next" ending on every section page, built from the header menu. */
export function SectionContinue() {
  const pathname = publicSurfacePath(usePathname());
  return (
    <Suspense fallback={<SectionContinueContent pathname={pathname} search="" />}>
      <SectionContinueWithSearch pathname={pathname} />
    </Suspense>
  );
}

function SectionContinueWithSearch({ pathname }: Readonly<{ pathname: string }>) {
  const search = useSearchParams();
  return <SectionContinueContent pathname={pathname} search={search.toString()} />;
}

function SectionContinueContent({ pathname, search }: Readonly<{ pathname: string; search: string }>) {
  const titleId = useId();
  const next = sectionContinuation(pathname, search);
  if (!next || next.links.length === 0) return null;
  return (
    <nav className={`shell ${styles.continue}`} aria-labelledby={titleId} data-section-continue="">
      <h2 id={titleId} className={styles.title}>Altro in {next.section.label}</h2>
      {/* No prefetch: a section can list twenty pages, each with its own data. */}
      <ul className={styles.links}>
        {next.links.map((link) => (
          <li key={link.href}><Link prefetch={false} href={link.href}>{link.label}</Link></li>
        ))}
      </ul>
      <div className={styles.sections}>
        <h3 className={styles.sectionsTitle}>Altre sezioni</h3>
        <ul>
          {next.sections.map((section) => (
            <li key={section.href}><Link prefetch={false} href={section.href}>{section.label}</Link></li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
