import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { FEATURED_STUDIES } from "@/lib/home-studies";
import styles from "./home-studies.module.css";

export function HomeStudies() {
  return (
    <section className={styles.studies} aria-labelledby="home-studies-title" data-home-studies>
      <div className={styles.head}>
        <h2 id="home-studies-title">Studi in evidenza</h2>
        <Link prefetch={false} href="/studi">
          Tutti gli studi <Icon name="chevron-right" size={16} />
        </Link>
      </div>
      <ul className={styles.list}>
        {FEATURED_STUDIES.map((study, index) => (
          <li key={study.id} data-home-study={study.id}>
            <Link prefetch={false} href={study.href}>
              {index === 0 && (
                <Image src={`/home/studi/${study.id}.webp`} alt={study.imageAlt ?? ""} width={1280} height={800}
                  sizes="(max-width: 680px) 100vw, (max-width: 1040px) 50vw, 440px" />
              )}
              <span>
                <strong>{study.title}</strong>
                {index === 0 && study.summary && <span className={styles.summary}>{study.summary}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
