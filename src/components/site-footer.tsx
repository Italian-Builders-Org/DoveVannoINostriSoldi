import Link from "next/link";
import { BrandIcon } from "@/components/brand-icons";
import { Icon } from "@/components/icons";
import { CHATGPT_PLUGIN_URL, CLAUDE_PLUGIN_URL, CONTACT_LINKS, NEWSLETTER_URL, REPO_URL, SOCIAL_LINKS } from "@/lib/site";

/** The legal notices the AGPL asks an interface to show: whoever reuses the code has to keep them. */
function LegalNotice() {
  return <>© 2026 DoveVannoINostriSoldi. Codice open source con <a href={`${REPO_URL}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer" aria-label="licenza AGPL-3.0 (nuova scheda)">licenza AGPL-3.0</a>, senza garanzia.</>;
}

export function SiteFooter({ variant = "full", forum = null }: { variant?: "full" | "compact"; forum?: string | null }) {
  if (variant === "compact") {
    return (
      <footer className="site-footer site-footer-compact">
        <div className="shell footer-compact-inner">
          <nav className="footer-compact-links" aria-label="Link di servizio">
            <Link prefetch={false} href="/fonti">Fonti</Link>
            <Link prefetch={false} href="/metodologia">Metodo</Link>
            <Link prefetch={false} href="/supporto">Supporto</Link>
            {forum && <a href={forum}>Forum</a>}
            <Link prefetch={false} href="/privacy">Privacy</Link>
            <Link prefetch={false} href="/termini">Termini</Link>
            <a href={NEWSLETTER_URL} target="_blank" rel="noopener noreferrer" aria-label="Newsletter (nuova scheda)">Newsletter</a>
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" aria-label="GitHub (nuova scheda)">GitHub</a>
          </nav>
          <p className="footer-compact-note">
            Progetto di{" "}
            <a href="https://x.com/dom_gag_96" target="_blank" rel="noreferrer">@dom_gag_96</a> e{" "}
            <a href="https://x.com/fragiannicola" target="_blank" rel="noreferrer">@fragiannicola</a>
            . Verifica sempre le fonti originali. <LegalNotice />
          </p>
        </div>
      </footer>
    );
  }

  return (
    <footer className="site-footer">
      <div className="shell">
        <div className="footer-top">
          <div className="footer-support">
            <a className="footer-support-action" href={NEWSLETTER_URL} target="_blank" rel="noopener noreferrer">
              <span className="footer-support-copy">
                <strong>La newsletter di DVNS</strong>
                <span>Ricevi le analisi sulla spesa pubblica e discutine con la community.</span>
              </span>
              <span className="footer-support-label">Iscriviti su Substack <Icon name="arrow-up-right" size={20} /><span className="sr-only"> (nuova scheda)</span></span>
            </a>
            <nav className="footer-social" aria-label="Contatti e canali social">
              <ul>{CONTACT_LINKS.map((contact) => <li key={contact.id}>
                <a
                  className="footer-link"
                  href={contact.href}
                  {...(contact.id === "whatsapp" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  aria-label={contact.id === "whatsapp" ? `${contact.label} (nuova scheda)` : contact.label}
                  title={contact.label}
                >
                  {contact.id === "email" ? <Icon name="mail" size={19} /> : <BrandIcon name="whatsapp" size={19} />}
                </a>
              </li>)}
              {SOCIAL_LINKS.map((channel) => <li key={channel.id}>
                <a className="footer-link" href={channel.href} target="_blank" rel="noopener noreferrer" aria-label={`${channel.label} (nuova scheda)`} title={`${channel.label} (nuova scheda)`}>
                  <BrandIcon name={channel.id} size={19} />
                </a>
              </li>)}</ul>
            </nav>
          </div>
          <nav className="footer-actions" aria-label="Link di servizio">
            <div>
              <strong>Il progetto</strong>
              <Link prefetch={false} href="/fonti">Fonti</Link>
              <Link prefetch={false} href="/metodologia">Metodo</Link>
              {forum && <a href={forum}>Forum</a>}
            </div>
            <div>
              <strong>Strumenti</strong>
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" aria-label="GitHub (nuova scheda)">GitHub</a>
              <a href={CHATGPT_PLUGIN_URL} target="_blank" rel="noopener noreferrer" aria-label="DVNS su ChatGPT (nuova scheda)">ChatGPT</a>
              <a href={CLAUDE_PLUGIN_URL} target="_blank" rel="noopener noreferrer" aria-label="DVNS su Claude (nuova scheda)">Claude</a>
            </div>
            <div>
              <strong>Informazioni</strong>
              <Link prefetch={false} href="/supporto">Supporto</Link>
              <Link prefetch={false} href="/privacy">Privacy</Link>
              <Link prefetch={false} href="/termini">Termini</Link>
            </div>
          </nav>
        </div>
        <div className="footer-credits">
          <div className="footer-makers">
            <span>Un progetto di</span>
            <a href="https://x.com/dom_gag_96" target="_blank" rel="noreferrer">@dom_gag_96</a>
            <a href="https://x.com/fragiannicola" target="_blank" rel="noreferrer">@fragiannicola</a>
          </div>
          <p className="footer-disclaimer">
            Usiamo anche l’AI per organizzare e presentare i dati. Sono possibili errori:
            verifica le fonti originali prima di decidere. Il sito non fornisce consulenza. <LegalNotice />
          </p>
        </div>
      </div>
      <div className="footer-panorama" aria-hidden="true" />
    </footer>
  );
}
