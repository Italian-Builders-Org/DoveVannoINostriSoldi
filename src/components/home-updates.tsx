import Link from "next/link";

import type { HomeUpdate } from "@/lib/home-updates";

import styles from "./home-updates.module.css";

const DAY = new Intl.DateTimeFormat("it-IT", { day: "numeric", month: "long", timeZone: "UTC" });

export function HomeUpdates({ updates }: Readonly<{ updates: readonly HomeUpdate[] }>) {
  return (
    <section className={styles.updates} aria-labelledby="home-updates-title" data-home-updates>
      <h2 id="home-updates-title">Ultime novità</h2>
      <ul>
        {updates.map((update) => (
          <li key={update.href}>
            <Link prefetch={false} href={update.href}>
              <span className={styles.meta}><span>{update.kind}</span> <time dateTime={update.date}>{DAY.format(new Date(`${update.date}T00:00:00Z`))}</time></span>
              <strong>{update.title}</strong>
              <span className={styles.summary}>{update.summary}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
