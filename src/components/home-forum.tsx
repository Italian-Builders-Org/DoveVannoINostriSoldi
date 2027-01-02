import Image from "next/image";
import { Icon } from "@/components/icons";
import styles from "./home-forum.module.css";

/** Shown only when the forum is open to everyone: see forumUrl in src/lib/site.ts. */
export function HomeForum({ forum }: Readonly<{ forum: string }>) {
  return (
    <section className={styles.card} aria-labelledby="home-forum-title" data-home-forum>
      <div className={styles.copy}>
        <h2 id="home-forum-title">DVNS Forum</h2>
        <p>Cosa non funziona nei servizi pubblici, e come si può migliorare? Parlane con altre persone e proponi la tua idea.</p>
        <div className={styles.actions}>
          <a className={styles.enter} href={forum}>Entra nel forum <Icon name="arrow-right" size={20} /></a>
          <a className={styles.join} href={`${forum}/forum/iscriviti`}>Iscriviti al forum</a>
        </div>
      </div>
      <Image className={styles.people} src="/home/forum.webp" alt="" width={1600} height={800} sizes="(max-width: 760px) 100vw, 600px" />
    </section>
  );
}
