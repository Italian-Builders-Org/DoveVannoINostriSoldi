import { Icon } from "@/components/icons";
import { NEWSLETTER_URL } from "@/lib/site";
import styles from "./home-newsletter-card.module.css";

export function HomeNewsletterCard() {
  return (
    <aside className={styles.card} aria-labelledby="home-newsletter-title">
      <Icon name="mail" size={20} className={styles.icon} aria-hidden="true" />
      <p className={styles.copy}>
        <strong id="home-newsletter-title">Newsletter</strong>{" "}
        <span>Le nuove analisi di DVNS, una volta a settimana.</span>
      </p>
      <a className={styles.action} href={NEWSLETTER_URL} target="_blank" rel="noopener noreferrer">
        Iscriviti <Icon name="arrow-up-right" size={18} />
        <span className="sr-only"> alla newsletter (nuova scheda)</span>
      </a>
    </aside>
  );
}
