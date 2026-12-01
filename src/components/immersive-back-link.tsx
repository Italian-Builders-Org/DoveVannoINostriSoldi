import { Icon } from "@/components/icons";
import { SitePageLink } from "@/components/site-page-link";

/**
 * The way back from every full-screen tool (Atlante, Comuni, Mobilità): the
 * site's outlined action with the chevron, «Torna al sito» on wide screens and
 * «Sito» on phones. It sits after the tool's own actions, before the theme.
 */
export function ImmersiveBackLink() {
  return (
    <SitePageLink className={`header-action immersive-back`} href="/" aria-label="Torna al sito DoveVannoINostriSoldi">
      <Icon name="chevron-left" size={18} />
      <span className="immersive-back-label">Torna al sito</span>
      <span className="immersive-back-short" aria-hidden="true">Sito</span>
    </SitePageLink>
  );
}
