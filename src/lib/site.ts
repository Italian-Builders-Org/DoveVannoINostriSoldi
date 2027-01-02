/**
 * Fixed addresses of the project itself, as opposed to the public sources it
 * reads. Kept in one place so a link that appears in the header, the footer
 * and the sources page cannot drift apart.
 */

export const REPO_URL = "https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi";
export const PUBLIC_SITE_URL = "https://www.dovevannoinostrisoldi.com";
/** Immersive republic map; also reachable as `/politici` on the main host. */
export const PUBLIC_POLITICI_URL = "https://politici.dovevannoinostrisoldi.com";
/** Immersive municipal footprint; also reachable as `/comuni` on the main host. */
export const PUBLIC_COMUNI_URL = "https://comuni.dovevannoinostrisoldi.com";
/** DVNS Forum, linked to the GitHub issues; its pages live under `/forum`. The code, the settings and the database still call it `os`. */
export const PUBLIC_OS_URL = "https://forum.dovevannoinostrisoldi.com";
/** Address of the forum for the links of the site, or null until it opens to everyone (DVNS_OS_OPEN=1 and a new deployment). */
export const forumUrl = () => process.env.DVNS_OS_OPEN === "1" ? PUBLIC_OS_URL : null;
/** GTFS scheduled-speed explorer on the main host (static bundle under public/). */
export const MOBILITA_MAP_PATH = "/mappe/mobilita";
export const MOBILITA_MAP_EXPLORER_PATH = "/mappe/mobilita/explorer/index.html";
export const PUBLIC_MCP_ENDPOINT = `${PUBLIC_SITE_URL}/api/mcp`;
/** Public listing of the DVNS app in ChatGPT: the same MCP data, used from a ChatGPT conversation. */
export const CHATGPT_PLUGIN_URL = "https://chatgpt.com/plugins/plugin_asdk_app_6aa2d3d35ef08191aa832313d4ca9c41";
/** Listing of the DVNS plugin in the Claude plugin directory: the same MCP data, used from a Claude conversation. */
export const CLAUDE_PLUGIN_URL = "https://claude.ai/customize/plugins/id/9431ee76-77a6-467c-a300-92131065930d%40anthropic-plugin-directory";
/** DVNS newsletter on Substack: new analyses by email and the project's community. */
export const NEWSLETTER_URL = "https://dovevannoinostrisoldi.substack.com/";
export const GOOGLE_ANALYTICS_MEASUREMENT_ID = "G-6NKJM5HWR4";

/** Direct contacts shown in the footer. The WhatsApp chat opens with a prefilled first line. */
export const SUPPORT_EMAIL = "gagliardidomenico46@gmail.com";
const CONTACT_WHATSAPP = "393793016047";
export const CONTACT_LINKS = [
  {
    id: "email",
    label: "Scrivici una email",
    href: `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Contatto dal sito DoveVannoINostriSoldi")}`,
  },
  {
    id: "whatsapp",
    label: "Scrivici su WhatsApp",
    href: `https://wa.me/${CONTACT_WHATSAPP}?text=${encodeURIComponent("Ciao, ti scrivo tramite il sito DoveVannoINostriSoldi.")}`,
  },
] as const;

export const SOCIAL_LINKS = [
  { id: "instagram", label: "Instagram", href: "https://www.instagram.com/dovevannoinostrisoldi/" },
  { id: "x", label: "X", href: "https://x.com/DVNSoldi" },
] as const;
