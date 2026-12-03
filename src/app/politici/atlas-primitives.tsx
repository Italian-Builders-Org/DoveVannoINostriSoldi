"use client";

import type { ReactNode } from "react";
import { Icon as SiteIcon, type IconName } from "@/components/icons";
import { AtlasImage } from "./atlas-image";
import type { RepublicMapPerson } from "@/lib/politici-repubblica";
import { initialsOf, isSafeExternalUrl } from "./atlas-model";
import styles from "./politici.module.css";
import extra from "./atlas-enhancements.module.css";

// The atlas keeps its short icon names; the drawings are the site set (icon-paths.ts).
const ATLAS_ICONS = {
  search: "search",
  arrow: "chevron-right",
  close: "close",
  plus: "plus",
  minus: "minus",
  reset: "refresh",
  filter: "filter",
  list: "list",
  map: "hemicycle",
  external: "arrow-up-right",
  back: "chevron-left",
  info: "info",
} as const satisfies Record<string, IconName>;

export function Icon({ name, size = 20 }: { name: keyof typeof ATLAS_ICONS; size?: number }) {
  return <SiteIcon name={ATLAS_ICONS[name]} size={size} />;
}

export function Portrait({ person, size = 48, eager = false }: { person: Pick<RepublicMapPerson, "id" | "name" | "photo">; size?: number; eager?: boolean; }) {
  return <AtlasImage
    src={person.photo ? `/politici/foto/${encodeURIComponent(person.id)}` : null}
    fallback={initialsOf(person.name)}
    size={size}
    eager={eager}
    className={`${styles.portrait} ${extra.portrait}`} />;
}

export function SourceLink({ href, children, className }: { href: string; children: ReactNode; className?: string; }) {
  return isSafeExternalUrl(href) ? <a href={href} className={className ?? styles.sourceLink} target="_blank" rel="noopener noreferrer">
    {children}
    <Icon name="external" size={13} />
    <span className={styles.srOnly}> (nuova scheda)</span>
  </a> : <span>
    {children}
  </span>;
}

export function Status({ kind = "empty", title, children, onRetry }: { kind?: "loading" | "error" | "empty"; title: string; children?: ReactNode; onRetry?: () => void; }) {
  return <div className={styles.status} data-state={kind} role={kind === "error" ? "alert" : "status"}>
    <span className={styles.statusSymbol} aria-hidden="true">
      <Icon name={kind === "error" ? "info" : "search"} />
    </span>
    <strong>
      {title}
    </strong>
    {children ? <div className={extra.statusContent}>
      {children}
    </div> : null}
    {onRetry ? <button type="button" className={styles.secondaryButton} onClick={onRetry}>Riprova</button> : null}
  </div>;
}

export function PersonRow({ person, detail, onSelect, selected = false }: { person: RepublicMapPerson; detail?: string; onSelect: (id: string) => void; selected?: boolean; }) {
  return <button
    type="button"
    className={styles.personRow}
    data-person-row={person.id}
    aria-pressed={selected}
    onClick={() => onSelect(person.id)}>
    <Portrait person={person} size={40} />
    <span className={styles.personRowText}>
      <strong>
        {person.name}
      </strong>
      <span>
        {detail ?? person.roleLabel}
      </span>
    </span>
    <Icon name="arrow" size={16} />
  </button>;
}
