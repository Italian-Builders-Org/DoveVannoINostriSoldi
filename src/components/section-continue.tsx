"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useId } from "react";
import { Icon } from "@/components/icons";
import { SECTION_HUES } from "@/lib/section-hues";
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
  if (!next) return null;
  const pages = next.section && next.links.length > 0;
  return (
    <nav className={`shell ${styles.continue}`} aria-labelledby={titleId} data-section-continue="">
      <h2 id={titleId} className={styles.title}>
        {pages ? <Icon name={next.section!.icon} size={20} style={{ color: SECTION_HUES[next.section!.icon] }} /> : null}
        {pages ? `Altro in ${next.section!.label}` : "Continua a esplorare"}
      </h2>
      {/* No prefetch: a section can list twenty pages, each with its own data. */}
      {pages ? <ul className={styles.links}>
        {next.links.map((link) => (
          <li key={link.href}><Link prefetch={false} href={link.href}>{link.label}</Link></li>
        ))}
      </ul> : null}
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
