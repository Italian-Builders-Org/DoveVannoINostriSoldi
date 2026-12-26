import Image from "next/image";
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
          <li key={update.id}>
            <Link prefetch={false} href={update.href} className={styles.card}>
              <span className={styles.media}>
                <Image src={`/home/novita/${update.id}.webp`} alt="" width={1280} height={800} sizes="(max-width: 760px) 132px, 400px" />
              </span>
              <span className={styles.body}>
                <span className={styles.meta}>
                  <span className={styles.kind}>{update.kind}</span>
                  <time dateTime={update.date}>{DAY.format(new Date(`${update.date}T00:00:00Z`))}</time>
                </span>
                <strong className={styles.title}>{update.title}</strong>
                <span className={styles.summary}>{update.summary}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
