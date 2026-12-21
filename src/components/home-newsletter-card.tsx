import { Icon } from "@/components/icons";
import { NEWSLETTER_URL } from "@/lib/site";
import styles from "./home-newsletter-card.module.css";

export function HomeNewsletterCard() {
  return (
    <aside className={styles.card} aria-labelledby="home-newsletter-title">
      <Icon name="mail" size={28} className={styles.icon} aria-hidden="true" />
      <div className={styles.copy}>
        <h2 id="home-newsletter-title" className={styles.title}>
          Vuoi ricevere 1 dato interessante sull&apos;Italia o sul tuo Comune a settimana?
        </h2>
        <p className={styles.text}>Iscriviti alla newsletter: analisi brevi, fonti verificabili, zero spam.</p>
        <a className={styles.action} href={NEWSLETTER_URL} target="_blank" rel="noopener noreferrer">
          Iscriviti alla newsletter <Icon name="arrow-right" size={20} />
          <span className="sr-only"> (nuova scheda)</span>
        </a>
      </div>
    </aside>
  );
}