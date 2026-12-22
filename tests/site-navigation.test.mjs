import assert from "node:assert/strict";
import fs from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

const navigationSource = fs.readFileSync(
  new URL("../src/lib/site-navigation.ts", import.meta.url),
  "utf8",
);
const browserCoreSource = fs.readFileSync(new URL("../scripts/browser/core.mjs", import.meta.url), "utf8");
const layoutSource = fs.readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
const directoryCss = fs.readFileSync(new URL("../src/components/site-directory.module.css", import.meta.url), "utf8");
const globalsCss = fs.readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");

const { activeNavSection, flattenNavLinks, isNavChildActive, isNavSectionActive, PRIMARY_NAV, SITE_MAP_GROUPS, siteMapLinkLabel } = await import("../src/lib/site-navigation.ts");

test("site navigation exposes coesione asili in primary navigation and home directory", () => {
  assert.match(navigationSource, /href: "\/coesione\/asili", label: "Asili e prima infanzia"/);
  assert.match(
    navigationSource,
    /href: "\/coesione\/logistica-mercati", label: "Logistica mercati agroalimentari"/,
  );
  assert.match(navigationSource, /href: "\/opere", label: "Opere pubbliche"/);
  assert.ok(SITE_MAP_GROUPS.some((group) => group.title === "Fondi e progetti"));
  assert.match(navigationSource, /FOOTER_SITEMAP_GROUPS/);
  assert.match(navigationSource, /FOOTER_SITEMAP_COLUMNS = 4/);
  assert.match(layoutSource, /SiteFooter/);
  assert.match(layoutSource, /GoogleAnalytics/);
  assert.match(globalsCss, /\.nav-submenu \{/);
  assert.doesNotMatch(globalsCss, /\.subnav-row \{/);
  assert.match(directoryCss, /column-count: 4/);
  assert.match(directoryCss, /break-inside: avoid/);
  assert.doesNotMatch(globalsCss, /\.footer-sitemap-rows \{/);
  assert.doesNotMatch(globalsCss, /var\(--space-5\)/);
});

test("browser copy guard matches limit and offset as whole words", () => {
  assert.match(
    browserCoreSource,
    /assert\.doesNotMatch\(text, \/API struttura\|Dataset UO\|Dataset AOO\|\\blimit\\b\|\\boffset\\b\/i\)/,
  );
});

test("every page offers the rest of its section without the header menu", async () => {
  const [component, layout, css] = await Promise.all([
    readFile(new URL("../src/components/section-nav.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/section-nav.module.css", import.meta.url), "utf8"),
  ]);
  assert.match(layout, /<SectionNav \/>/);
  assert.match(component, /activeNavSection/);
  // The current page comes from the shared helper (behaviour in tests/section-continue.test.mjs).
  assert.match(component, /currentNavHref/);
  // The home and the assistant keep the viewport free of section chrome.
  assert.match(component, /if \(pathname === "\/"\) return null;/);
  assert.match(component, /pathname === "\/assistente"/);
  assert.match(component, /aria-label="Percorso della pagina"/);
  assert.match(component, /ShareViewButton/);
  // Sibling pages stay in a compact dropdown instead of a chip cloud.
  assert.match(component, /<select/);
  assert.match(component, /router\.push/);
  assert.doesNotMatch(component, /subnav-row|nav\.subnav/);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /\.select \{[\s\S]*?border-radius: 0;/);
});

test("the search page breadcrumb names the search, and an empty search has nothing to share", async () => {
  const component = await readFile(new URL("../src/components/section-nav.tsx", import.meta.url), "utf8");
  assert.match(component, /pathname === "\/cerca" && !new URLSearchParams\(currentSearch \?\? ""\)\.get\("q"\)/);
  assert.match(component, /standaloneCrumb\(pathname\)/);
});

test("pages outside every section get their own breadcrumb instead of the generic fallback", async () => {
  const { standaloneCrumb } = await import("../src/lib/site-navigation.ts");
  // The current page is plain text; a parent page stays a link.
  assert.deepEqual(standaloneCrumb("/cerca"), { label: "Cerca", href: null });
  assert.deepEqual(standaloneCrumb("/dvns-index"), { label: "DVNS Index", href: null });
  assert.deepEqual(standaloneCrumb("/dvns-index/metodo"), { label: "DVNS Index", href: "/dvns-index" });
  // A lookalike prefix is not the index.
  assert.deepEqual(standaloneCrumb("/dvns-indexes"), { label: "Esplora i dati", href: "/#esplora" });
  assert.deepEqual(standaloneCrumb("/pagina-sconosciuta"), { label: "Esplora i dati", href: "/#esplora" });
  // DVNS Index is not swallowed by a section that would win over it.
  assert.equal(activeNavSection("/dvns-index"), null);
});

test("public legal pages expose only the authorized support mailbox", async () => {
  const files = await Promise.all([
    readFile(new URL("../src/app/privacy/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/supporto/page.tsx", import.meta.url), "utf8"),
  ]);
  // The footer's direct contacts (CONTACT_LINKS in site.ts) are asked for by the
  // project owner and covered by "footer contacts open a prefilled email…".
  for (const source of files) {
    const mailtoLinks = [...source.matchAll(/mailto:([^"\s]+)/gi)].map((match) => match[1]);
    assert.ok(mailtoLinks.length > 0);
    assert.ok(mailtoLinks.every((address) => address === "gagliardidomenico46@gmail.com"));
    assert.doesNotMatch(source, /info@mantoventure\.com/);
  }
  assert.doesNotMatch(files[0], /panel-title">Titolare/i);
  assert.doesNotMatch(files.join("\n"), /\/consulenza/);
  assert.match(files[0], /Google Analytics 4/);
});

test("supporters page lists the current acknowledgements", async () => {
  const [page, supporters, footer, site, globals] = await Promise.all([
    readFile(new URL("../src/app/supporter/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/supporters.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/components/site-footer.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/site.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/globals.css", import.meta.url), "utf8"),
  ]);
  // Plain substring checks on page source (not URL matching).
  for (const host of ["regolo.ai", "mantoventure.com", "italianbuilders.co"]) assert.ok(supporters.includes(host), host);
  assert.match(supporters, /modello GLM/);
  assert.match(supporters, /INDIVIDUAL_SUPPORTERS/);
  assert.match(page, /SITE_SUPPORTERS/);
  assert.match(page, /INDIVIDUAL_SUPPORTERS/);
  assert.match(page, /unità compute acquistate, non importi/);
  assert.match(page, /non è[\s\S]*una verifica dell&apos;identità reale/);
  assert.match(page, /Mostriamo solo[\s\S]*nomi e messaggi pubblici/);
  assert.match(page, /BUY_ME_A_COFFEE_URL/);
  assert.match(page, /supporter\.href \?/);
  assert.match(footer, /href="\/supporter">Chi ci sostiene<\/Link>/);
  assert.doesNotMatch(footer, /BUY_ME_A_COFFEE_URL|buymeacoffee\.com/);
  assert.match(footer, /La newsletter di DVNS/);
  assert.doesNotMatch(footer, /SITE_SUPPORTERS/);
  assert.doesNotMatch(footer, /Con il supporto di/);
  assert.doesNotMatch(footer, /MANTO_VENTURE\.href/);
  assert.match(footer, /footer-disclaimer/);
  assert.match(footer, /Usiamo anche l’AI/);
  assert.match(footer, /possibili errori/);
  assert.match(globals, /\.footer-disclaimer \{/);
  assert.match(supporters, /href: "https:\/\/mantoventure\.com"/);
  assert.match(site, /BUY_ME_A_COFFEE_URL = /);
  assert.match(footer, /SOCIAL_LINKS/);
  assert.match(footer, /footer-social/);
  assert.match(footer, /canali social/i);
  assert.match(globals, /\.footer-support \{/);
  assert.match(globals, /\.footer-support-action \{/);
  assert.match(globals, /\.footer-social ul \{/);
  assert.match(globals, /\.footer-social \.footer-link \{[\s\S]*?min-height:\s*44px/);
  // No third-party widget script in the footer (the Buy Me a Coffee host is already excluded above).
  assert.doesNotMatch(footer, /<script\b|next\/script/, "no widget script in the footer");
  assert.match(navigationSource, /href: "\/supporter", label: "Chi ci sostiene"/);
});

test("site.ts exports only the Instagram and X pages, plus the coffee URL", async () => {
  const { BUY_ME_A_COFFEE_URL, SOCIAL_LINKS } = await import("../src/lib/site.ts");
  assert.equal(BUY_ME_A_COFFEE_URL, "https://www.buymeacoffee.com/dovevannoinostrisoldi");
  assert.deepEqual(
    SOCIAL_LINKS.map((link) => [link.id, link.href]),
    [
      ["instagram", "https://www.instagram.com/dovevannoinostrisoldi/"],
      ["x", "https://x.com/DVNSoldi"],
    ],
  );
});

test("footer contacts open a prefilled email and WhatsApp chat", async () => {
  const { CONTACT_LINKS } = await import("../src/lib/site.ts");
  const footer = await readFile(new URL("../src/components/site-footer.tsx", import.meta.url), "utf8");
  assert.deepEqual(CONTACT_LINKS.map((link) => link.id), ["email", "whatsapp"]);
  const [email, whatsapp] = CONTACT_LINKS.map((link) => new URL(link.href));
  assert.equal(email.protocol, "mailto:");
  assert.equal(email.pathname, "gagliardidomenico46@gmail.com");
  assert.match(email.searchParams.get("subject") ?? "", /DoveVannoINostriSoldi/);
  // wa.me wants the number in international form, digits only.
  assert.equal(`${whatsapp.origin}${whatsapp.pathname}`, "https://wa.me/393793016047");
  assert.equal(whatsapp.searchParams.get("text"), "Ciao, ti scrivo tramite il sito DoveVannoINostriSoldi.");
  for (const link of CONTACT_LINKS) assert.ok(link.label.length > 0);
  assert.match(footer, /CONTACT_LINKS\.map/);
  assert.match(footer, /aria-label="Contatti e canali social"/);
});

test("Google Analytics loads only on the public site hostname", async () => {
  const [analytics, site] = await Promise.all([
    readFile(new URL("../src/components/google-analytics.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/site.ts", import.meta.url), "utf8"),
  ]);
  assert.match(site, /GOOGLE_ANALYTICS_MEASUREMENT_ID = "G-6NKJM5HWR4"/);
  assert.match(analytics, /next\/script/);
  assert.match(analytics, /strategy="afterInteractive"/);
  assert.match(analytics, /PUBLIC_SITE_URL/);
  assert.match(analytics, /window\.location\.hostname ===/);
  assert.match(analytics, /document\.createElement\('script'\)/);
  assert.match(analytics, /document\.head\.appendChild\(analyticsScript\)/);
  assert.doesNotMatch(analytics, /<Script\s+src=/);
  assert.match(analytics, /gtag\('config'/);
});

test("primary nav disclosure ids key off section href, not shared icons", async () => {
  const hrefs = PRIMARY_NAV.map((item) => item.href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  const economia = PRIMARY_NAV.find((item) => item.href === "/economia");
  const territori = PRIMARY_NAV.find((item) => item.href === "/territori");
  assert.equal(economia?.icon, "economy");
  assert.equal(territori?.icon, "map");
  // DVNS Index shares the map icon with Territori: the disclosure id must still differ.
  assert.equal(PRIMARY_NAV.find((item) => item.href === "/dvns-index")?.icon, territori?.icon);
  const navigationComponent = await readFile(
    new URL("../src/components/navigation.tsx", import.meta.url),
    "utf8",
  );
  assert.match(navigationComponent, /menuKey = item\.href\.replace/);
  assert.doesNotMatch(navigationComponent, /menuId = `\$\{id\}-\$\{item\.icon\}`/);
});

test("activeNavSection resolves nested routes to the parent menu", () => {
  const coesione = activeNavSection("/coesione/asili");
  assert.equal(coesione?.href, "/coesione");
  assert.ok(
    flattenNavLinks(coesione?.children ?? []).some((child) => child.href === "/coesione/asili"),
  );

  // Enti e società now sits in Istituzioni; Imprese, Istruzione and Povertà in Economia e società.
  assert.equal(activeNavSection("/enti/c_a783")?.href, "/istituzioni");
  assert.equal(activeNavSection("/partecipazioni")?.href, "/istituzioni");
  for (const path of ["/imprese", "/istruzione/universita-ricerca", "/poverta"]) {
    assert.equal(activeNavSection(path)?.href, "/economia", path);
  }
  assert.equal(activeNavSection("/comuni/dissesto")?.href, "/territori");

  const appalti = activeNavSection("/appalti");
  assert.equal(appalti?.href, "/controlli");
  assert.equal(isNavChildActive("/appalti", "/appalti", appalti.children), true);
  assert.deepEqual(
    appalti?.children?.map((child) => child.label),
    ["Panoramica", "Sintesi", "Segnalazioni da spiegare", "Casi da verificare", "Delibere Corte dei conti", "Atti con importi citati", "Studio sui bilanci locali", "Appalti", "Incarichi", "Trasparenza e verifiche", "Catalogo dati", "Esplora relazioni", "Confronta serie ufficiali"],
  );
  assert.ok(
    appalti?.children
      ?.find((child) => child.href === "/appalti")
      ?.children?.some((child) => child.href === "/appalti/operatori"),
  );
  assert.equal(
    isNavChildActive(
      "/appalti/operatori",
      "/appalti/operatori",
      appalti?.children?.find((child) => child.href === "/appalti")?.children ?? [],
    ),
    true,
  );

  const sintesi = activeNavSection("/controlli/sintesi");
  assert.equal(sintesi?.href, "/controlli");
  assert.equal(isNavChildActive("/controlli/sintesi", "/controlli/sintesi", sintesi.children), true);

  const series = activeNavSection("/esplora/serie");
  assert.equal(series?.href, "/controlli");
  assert.equal(isNavChildActive("/esplora/serie", "/esplora/serie", series.children), true);
  assert.equal(isNavChildActive("/esplora/serie", "/esplora", series.children), false);

  const catalog = activeNavSection("/dati/vincitori");
  assert.equal(catalog?.href, "/controlli");
  assert.equal(isNavChildActive("/dati/vincitori", "/dati", catalog.children), true);
  assert.equal(isNavChildActive("/dati/vincitori", "/controlli", catalog.children), false);

  const incarichi = activeNavSection("/incarichi");
  assert.equal(incarichi?.href, "/controlli");

  const stato = activeNavSection("/stato");
  assert.equal(stato?.href, "/spese");
  const debito = activeNavSection("/debito");
  assert.equal(debito?.href, "/spese");
  assert.ok(debito?.children?.some((child) => child.href === "/debito"));

  const coesionePages = flattenNavLinks(coesione.children ?? []);
  assert.equal(
    isNavChildActive("/coesione/asili", "/coesione/asili", coesionePages),
    true,
  );
  assert.equal(
    isNavChildActive("/coesione/asili", "/coesione", coesionePages),
    false,
  );
});

test("studies and their alias select a single dedicated primary section", () => {
  for (const path of ["/studi", "/studi/dai-fondi-ai-posti", "/paper"]) {
    assert.deepEqual(PRIMARY_NAV.filter((item) => isNavSectionActive(path, item)).map((item) => item.href), ["/studi"]);
  }
});

test("mappa della politica nav keeps same-origin /politici; homepage stays on the current preview", async () => {
  const { PUBLIC_POLITICI_URL } = await import("../src/lib/site.ts");
  const home = await readFile(new URL("../src/components/home-pathways.tsx", import.meta.url), "utf8");
  const maps = await readFile(new URL("../src/lib/immersive-maps.ts", import.meta.url), "utf8");
  const institutions = PRIMARY_NAV.find((item) => item.href === "/istituzioni");
  const mapLinks = flattenNavLinks(institutions?.children ?? []).filter((link) =>
    link.label === "Mappa della politica",
  );
  assert.equal(mapLinks.length, 1);
  assert.equal(mapLinks[0]?.href, "/politici");
  assert.match(navigationSource, /href: "\/politici", label: "Mappa della politica"/);
  // The search of a single Comune keeps its own place in the menu.
  assert.match(navigationSource, /href: "\/comuni", label: "Cerca il tuo Comune"/);
  // The home reaches the map through its "Le mappe" mosaic, fed by the maps registry.
  assert.ok(maps.includes('href: "/politici"'));
  assert.ok(!home.includes("PUBLIC_POLITICI_URL"));
  assert.equal(PUBLIC_POLITICI_URL, "https://politici.dovevannoinostrisoldi.com");
});

test("mappa dei comuni nav keeps same-origin /comuni/mappa; homepage stays on the current preview", async () => {
  const { PUBLIC_COMUNI_URL } = await import("../src/lib/site.ts");
  const home = await readFile(new URL("../src/components/home-pathways.tsx", import.meta.url), "utf8");
  const maps = await readFile(new URL("../src/lib/immersive-maps.ts", import.meta.url), "utf8");
  const territories = PRIMARY_NAV.find((item) => item.href === "/territori");
  const mapLinks = flattenNavLinks(territories?.children ?? []).filter((link) =>
    link.label === "Mappa dei Comuni",
  );
  assert.equal(mapLinks.length, 1);
  assert.equal(mapLinks[0]?.href, "/comuni/mappa");
  assert.match(navigationSource, /href: "\/comuni\/mappa", label: "Mappa dei Comuni"/);
  // The home reaches the map through its "Le mappe" mosaic, fed by the maps registry.
  assert.ok(maps.includes('href: "/comuni/mappa"'));
  assert.ok(!home.includes("PUBLIC_COMUNI_URL"));
  assert.equal(PUBLIC_COMUNI_URL, "https://comuni.dovevannoinostrisoldi.com");
});

test("ChatGPT and Claude plugin links are shared addresses, opened safely from the home ask bar and the footer", async () => {
  const [site, footer, home, css, brands] = await Promise.all([
    readFile(new URL("../src/lib/site.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/components/site-footer.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/home.module.css", import.meta.url), "utf8"),
    readFile(new URL("../src/components/brand-icons.tsx", import.meta.url), "utf8"),
  ]);
  const chatgpt = /^export const CHATGPT_PLUGIN_URL = "([^"]+)";$/m.exec(site)?.[1];
  const claude = /^export const CLAUDE_PLUGIN_URL = "([^"]+)";$/m.exec(site)?.[1];
  assert.ok(chatgpt, "CHATGPT_PLUGIN_URL mancante in site.ts");
  assert.ok(claude, "CLAUDE_PLUGIN_URL mancante in site.ts");
  // Parsed, not pattern-matched: the host and the listing path are compared whole.
  const chatgptUrl = new URL(chatgpt);
  assert.equal(chatgptUrl.origin, "https://chatgpt.com");
  assert.match(chatgptUrl.pathname, /^\/plugins\/plugin_asdk_app_[0-9a-f]{32}$/);
  const claudeUrl = new URL(claude);
  assert.equal(claudeUrl.origin, "https://claude.ai");
  // The plugin id carries an encoded "@": a decoded one would be read as userinfo by some clients.
  assert.match(claudeUrl.pathname, /^\/customize\/plugins\/id\/[0-9a-f-]{36}%40anthropic-plugin-directory$/);
  assert.equal(claudeUrl.search, "", "il link al plugin Claude non deve portare parametri di tracciamento");
  for (const [constant, label, host] of [["CHATGPT_PLUGIN_URL", "ChatGPT", chatgptUrl.hostname], ["CLAUDE_PLUGIN_URL", "Claude", claudeUrl.hostname]]) {
    for (const source of [footer, home]) {
      // The address lives in site.ts only: a copy in a component would drift when the listing changes.
      assert.equal(source.includes(host), false);
      assert.match(source, new RegExp(`<a (?:className=\\{[^}]+\\} )?href=\\{${constant}\\} target="_blank" rel="noopener noreferrer"[^>]*aria-label="[^"]*${label} \\(nuova scheda\\)"`));
    }
  }
  // The home shows the two marks without text, so each link needs its own accessible name and the Claude mark must exist.
  assert.match(brands, /\bclaude: ClaudeIcon,/);
  assert.match(home, /<BrandIcon name="chatgpt" size=\{24\} \/>/);
  assert.match(home, /<BrandIcon name="claude" size=\{24\} \/>/);
  // Touch layouts need a full-size target; the desktop row stays compact.
  assert.match(css, /@media[^{]*max-width[^{]*\{[\s\S]*?\.askApp \{[^}]*width:\s*44px;[^}]*height:\s*44px/);
});

test("the header does not stack a second search box above the /cerca form", async () => {
  const navigation = await readFile(new URL("../src/components/navigation.tsx", import.meta.url), "utf8");
  assert.match(navigation, /pathname === "\/cerca" \? null : <HeaderSearch \/>/);
});

test("the header shows the DVNS acronym next to a smaller mark at every width", async () => {
  const navigation = await readFile(new URL("../src/components/navigation.tsx", import.meta.url), "utf8");
  // One wordmark: the acronym, while the link keeps the full name for screen readers.
  assert.match(navigation, /<span className="brand-text"><strong>DVNS<\/strong><\/span>/);
  assert.match(navigation, /aria-label="DVNS, Dove vanno i nostri soldi, home"/);
  assert.doesNotMatch(navigation, /brand-short|<strong>Dove vanno i nostri soldi\?<\/strong>/);
  assert.doesNotMatch(globalsCss, /\.brand-short/);
  assert.match(navigation, /<BrandMark className="brand-mark" size=\{38\} \/>/);
  assert.match(globalsCss, /\.brand-mark \{[^}]*width: 38px;[^}]*height: 38px;/);
  assert.match(globalsCss, /@media \(max-width: 620px\) \{[\s\S]*?\.brand-mark \{ width: 34px; height: 34px; \}/);
});

test("the footer lists GitHub once, as a plain service link", async () => {
  const footer = await readFile(new URL("../src/components/site-footer.tsx", import.meta.url), "utf8");
  // Full and compact variants each expose one plain GitHub text link; only one variant renders per page.
  assert.equal(footer.match(/href=\{REPO_URL\}/g)?.length, 2);
  assert.doesNotMatch(footer, /BrandIcon name="github"/);
});

test("short pages push the footer to the bottom of the viewport", () => {
  // body and .site-content are flex columns; the content slot absorbs the
  // spare height, so the footer never floats mid-screen.
  assert.match(globalsCss, /body \{[^}]*display: flex;[^}]*flex-direction: column;/);
  assert.match(globalsCss, /\.site-content \{[^}]*flex: 1 0 auto;[^}]*display: flex;[^}]*flex-direction: column;/);
  assert.match(globalsCss, /#contenuto-principale \{ flex: 1 0 auto; \}/);
});

test("the section picker reads as an inline crumb and the share control keeps a visible label on phones", async () => {
  const [component, css, share, shareCss] = await Promise.all([
    readFile(new URL("../src/components/section-nav.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/section-nav.module.css", import.meta.url), "utf8"),
    readFile(new URL("../src/components/share-view-button.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/share-view-button.module.css", import.meta.url), "utf8"),
  ]);
  // Text + chevron, not a form field.
  assert.match(css, /\.select \{[\s\S]*?border: 0;[\s\S]*?background-color: transparent;/);
  // DOM order is breadcrumb, picker, share: phones must not lift the share
  // control onto the row above the picker (tab order would jump back).
  assert.ok(component.indexOf("styles.pickerNav") < component.indexOf("ShareViewButton key"));
  assert.doesNotMatch(css, /\.shareSlot \{[^}]*grid-row: 1;/);
  assert.doesNotMatch(css, /\.pickerNav \{[^}]*grid-row: 2;/);
  // "Condividi" stays visible on phones; only " questa vista" collapses.
  assert.match(share, /Condividi<span className=\{styles\.triggerExtra\}> questa vista<\/span>/);
  assert.doesNotMatch(shareCss, /\.triggerText \{[^}]*clip-path/);
  assert.match(shareCss, /\.triggerExtra \{[^}]*clip-path: inset\(50%\)/);
});

test("phones reach GitHub from the menu instead of a header slot", async () => {
  const navigation = await readFile(new URL("../src/components/navigation.tsx", import.meta.url), "utf8");
  const tools = navigation.slice(navigation.indexOf('className="navigation-tools"'));
  assert.match(tools, /href=\{REPO_URL\}[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
  assert.doesNotMatch(navigation, /header-action-repo/);
});

test("phone breadcrumbs never leave a dangling separator at the end of a line", async () => {
  // Regression (/enti at 390px): "Home / Enti e società /" wrapped, then
  // "Registro enti" alone on the next line. The separator before the picker
  // belongs to the picker, and phones keep one line, truncating the middle crumb.
  const [component, css] = await Promise.all([
    readFile(new URL("../src/components/section-nav.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/section-nav.module.css", import.meta.url), "utf8"),
  ]);
  const breadcrumb = component.match(/<nav className=\{styles\.breadcrumb\}[\s\S]*?<\/nav>/)[0];
  assert.doesNotMatch(breadcrumb, /trailSeparator/);
  assert.match(component, /<nav className=\{styles\.pickerNav\}[^>]*>\s*<span className=\{styles\.trailSeparator\} aria-hidden="true">\/<\/span>/);
  const phone = css.match(/@media \(max-width: 620px\) \{([\s\S]*?)\n\}/)[1];
  assert.match(phone, /\.trail \{[^}]*flex-wrap: nowrap;/);
  assert.match(phone, /\.crumbTruncate \{[^}]*text-overflow: ellipsis;/);
});

test("every indexable public page is in the menu, or in the site map when it is a service page", async () => {
  const { PUBLIC_INDEXABLE_PATHS } = await import("../src/lib/public-discovery.ts");
  const { NAV_INNER_PAGES, NAV_SERVICE_PATHS } = await import("../src/lib/site-navigation.ts");
  const paths = (links) => flattenNavLinks(links).map((link) => link.href.split("?")[0]);
  const inMenu = new Set(paths(PRIMARY_NAV));
  // A menu entry without a section (DVNS Index) reaches its sub-pages from its own page and trail.
  const standalone = PRIMARY_NAV.filter((item) => item.href !== "/" && !item.children?.length).map((item) => item.href);
  const reachable = (path) => inMenu.has(path) || standalone.some((root) => path.startsWith(`${root}/`));
  const inSiteMap = new Set(SITE_MAP_GROUPS.flatMap((group) => paths(group.links)));
  const service = new Set(NAV_SERVICE_PATHS);
  // An inner page is allowed only while the page it belongs to is in the menu and links to it.
  for (const { path, from, linkedIn } of NAV_INNER_PAGES) {
    assert.ok(inMenu.has(from), `${from}: la pagina da cui si apre ${path} non è nel menu`);
    assert.ok(fs.readFileSync(new URL(`../${linkedIn}`, import.meta.url), "utf8").includes(path), `${linkedIn}: manca il collegamento a ${path}`);
    assert.ok(!inSiteMap.has(path), `${path}: si apre solo da ${from}`);
  }
  const pages = PUBLIC_INDEXABLE_PATHS.filter((path) => !NAV_INNER_PAGES.some((page) => page.path === path));
  // A new page that is only in the sitemap is unreachable for a person browsing the site.
  const orphans = pages.filter((path) => !reachable(path) && !service.has(path));
  assert.deepEqual(orphans, [], "aggiungi la pagina alla sua sezione in PRIMARY_NAV (src/lib/site-navigation.ts)");
  assert.deepEqual(pages.filter((path) => !inSiteMap.has(path)), [], "pagine assenti dalla mappa del sito");
  for (const path of service) assert.ok(PUBLIC_INDEXABLE_PATHS.includes(path), `${path}: pagina di servizio non pubblica`);
  assert.ok(inMenu.has("/pnrr/studentati"));
});

test("the site map is built from the menu, so a page added to a section reaches the footer and search", () => {
  for (const section of PRIMARY_NAV.filter((item) => item.children?.length)) {
    const group = SITE_MAP_GROUPS.find((candidate) => candidate.title === (section.href === "/fonti" ? "Fonti e metodo" : section.label));
    assert.ok(group, `${section.label}: gruppo assente dalla mappa del sito`);
    assert.deepEqual(group.links.map((link) => link.href), flattenNavLinks(section.children).map((link) => link.href));
  }
  const fondi = SITE_MAP_GROUPS.find((group) => group.title === "Fondi e progetti");
  // Nested pages name their parent, so a flat list stays readable.
  const studentati = fondi.links.find((link) => link.href === "/pnrr/studentati");
  assert.deepEqual(studentati, { href: "/pnrr/studentati", label: "Studentati universitari", parent: "Coesione e PNRR" });
  assert.equal(siteMapLinkLabel(studentati), "Coesione e PNRR · Studentati universitari");
  assert.equal(new Set(SITE_MAP_GROUPS.map((group) => group.title)).size, SITE_MAP_GROUPS.length);
});

test("studies menu follows the archive groups, monthly reports last", async () => {
  const { sectionContinuation } = await import("../src/lib/site-navigation.ts");
  const studi = PRIMARY_NAV.find((item) => item.href === "/studi");
  const [archive, ...studies] = studi.children;
  assert.equal(archive.href, "/studi");
  assert.equal(archive.group, undefined);
  const groups = [...new Set(studies.map((link) => link.group))];
  assert.deepEqual(groups, [
    "Fisco e tasse",
    "Welfare, scuola e territori",
    "Conti dello Stato, imprese e sprechi",
    "Leggi e istituzioni",
    "Altri paper",
    "Il mese dei soldi pubblici",
  ]);
  // Each group is contiguous: a heading never appears twice.
  for (const group of groups) {
    const positions = studies.flatMap((link, index) => (link.group === group ? [index] : []));
    assert.equal(positions.at(-1) - positions[0] + 1, positions.length, group);
  }
  // The page footer keeps the groups in order.
  const footer = sectionContinuation("/studi/exit-tax");
  assert.equal(footer.section.href, "/studi");
  assert.equal(footer.links.find((link) => link.href === "/studi/patrimoniale").group, "Fisco e tasse");
  assert.equal(footer.links.at(-1).group, "Il mese dei soldi pubblici");
  assert.equal(activeNavSection("/studi/dvns-law").href, "/studi");
  const footerGroups = footer.links.map((link) => link.group ?? "");
  assert.deepEqual(footerGroups.filter((group, index) => group !== footerGroups[index - 1]), ["", ...groups]);
});

test("the home quick bar lists only sections that exist in the menu", async () => {
  const { PRIMARY_NAV } = await import("../src/lib/site-navigation.ts");
  const source = await readFile(new URL("../src/components/navigation.tsx", import.meta.url), "utf8");
  const quick = JSON.parse(source.match(/const QUICK_SECTIONS = PRIMARY_NAV\.filter\(\(\{ href \}\) =>\s*(\[[^\]]+\])/)[1]);
  const top = new Set(PRIMARY_NAV.map((item) => item.href));
  // A href that is no longer a top-level section would silently drop out of the bar.
  for (const href of quick) assert.ok(top.has(href), `sezione rapida fuori dal menu: ${href}`);
  assert.equal(quick.length, 9);
  // "Tutte" opens the full menu: a second, shorter list of sections would contradict its name.
  assert.match(source, /aria-controls="mobile-navigation"[^>]*\n?[^>]*onClick=\{onOpenAll\}/);
  assert.doesNotMatch(source, /quick-sections/);
});
