import { Icon } from "@/components/icons";
import { NEWSLETTER_URL } from "@/lib/site";
import styles from "./study-newsletter-cta.module.css";

/**
 * Closing call to action of every study (tests/study-newsletter-cta.test.mjs checks the
 * pages listed in the /studi archive). Some studies are published in full only in the
 * newsletter, so the end of each study points readers there.
 */
type StudyNewsletterCtaProps = {
  title?: string;
  text?: string;
};

export function StudyNewsletterCta({
  title = "Gli studi completi arrivano nella newsletter",
  text = "Alcuni studi di DVNS escono per intero solo nella newsletter. Iscriviti per riceverli via email, insieme alle nuove analisi sui soldi pubblici.",
}: StudyNewsletterCtaProps = {}) {
  return (
    <aside className={styles.cta} aria-labelledby="study-newsletter-title" data-study-newsletter>
      <Icon name="mail" size={24} className={styles.icon} />
      <div className={styles.copy}>
        <h2 id="study-newsletter-title" className={styles.title}>{title}</h2>
        <p className={styles.text}>{text}</p>
        <a className={styles.action} href={NEWSLETTER_URL} target="_blank" rel="noopener noreferrer">
          Iscriviti alla newsletter <Icon name="arrow-right" size={18} />
          <span className="sr-only"> (nuova scheda)</span>
        </a>
      </div>
    </aside>
  );
}
