import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { inspectNavigationPrefetch } from "./navigation-prefetch.mjs";
import { verifyExternalIconLinks } from "./external-icon-links.mjs";
import { PRIMARY_NAV, FOOTER_SITEMAP_GROUPS, flattenNavLinks } from "../../src/lib/site-navigation.ts";
import { NEWSLETTER_URL } from "../../src/lib/site.ts";
import { closeBrowser, defaultBaseUrl, launchBrowser, runScenario, waitForServer } from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const primaryHrefs = new Set(PRIMARY_NAV.flatMap((item) => [
  item.href,
  ...flattenNavLinks(item.children ?? []).map((child) => child.href),
]));
const directoryPaths = FOOTER_SITEMAP_GROUPS.flatMap((group) => group.links.map((link) => link.href));
const destinations = new Set([...primaryHrefs, ...directoryPaths]);
mkdirSync("artifacts/browser", { recursive: true });
await waitForServer(baseUrl);
const linkResults = [];
// These pages allow their OpenBDAP adapters 50 seconds before fallback/error UI.
// Give serialization time to complete; all other destinations retain 30 seconds.
const historyDestinations = new Set(['/spese/sanita/storico']);
for (const href of destinations) {
  if (/^https?:\/\//i.test(href)) {
    // External menu targets (other hosts) are not served by this Next process.
    continue;
  }
  try {
    const bypass = process.env.DVNS_VERCEL_PROTECTION_BYPASS?.trim();
    const target = new URL(href, baseUrl);
    if (bypass) target.searchParams.set("x-vercel-protection-bypass", bypass);
    const response = await fetch(target, {
      signal: AbortSignal.timeout(historyDestinations.has(href) ? 60_000 : 30_000),
    });
    assert.equal(response.status, 200, `Destinazione non disponibile: ${href}`);
    await response.arrayBuffer();
  } catch (cause) {
    throw new Error(`Verifica della destinazione fallita: ${href}`, { cause });
  }
  // Record the expected status only after the response has passed the assertion.
  linkResults.push({ href, status: 200 });
}
writeFileSync("artifacts/browser/navigation-links.json", JSON.stringify(linkResults, null, 2));

async function tap(page, selector) {
  const element = await page.$(selector);
  assert.ok(element, `Controllo assente: ${selector}`);
  await element.scrollIntoView();
  const box = await element.boundingBox();
  assert.ok(box && box.width >= 44 && box.height >= 44, `Target touch troppo piccolo: ${selector}`);
  if (page.viewport()?.hasTouch) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

async function openMenu(page) {
  // Heavy client pages (charts) can still be hydrating when the scenario starts;
  // a pre-hydration tap is a no-op. Retry like report.mjs already does.
  for (let attempt = 0; attempt < 5; attempt++) {
    await tap(page, '.mobile-menu-trigger');
    // Opening is deferred one macrotask so the trigger click cannot dismiss the dialog.
    const opened = await page
      .waitForSelector('#mobile-navigation:modal .primary-nav', { visible: true, timeout: 3_000 })
      .then(() => true)
      .catch(() => false);
    if (opened) break;
    if (attempt === 4) {
      await page.waitForSelector('#mobile-navigation:modal .primary-nav', { visible: true, timeout: 15_000 });
    }
  }
  await page.waitForFunction(
    () => document.querySelector('.mobile-menu-trigger')?.getAttribute('aria-expanded') === 'true',
  );
  assert.equal(await page.$eval('.mobile-menu-trigger', (button) => button.getAttribute('aria-expanded')), 'true');
}

async function assertFits(page) {
  const geometry = await page.evaluate(() => ({
    width: innerWidth,
    root: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    main: document.querySelector('.site-content').getBoundingClientRect().toJSON(),
    search: document.querySelector(innerWidth < 1100 ? '.header-search-trigger' : '#global-site-search').getBoundingClientRect().toJSON(),
  }));
  assert.ok(geometry.root <= geometry.width + 1 && geometry.body <= geometry.width + 1, JSON.stringify(geometry));
  assert.ok(geometry.main.left >= 0 && geometry.main.right <= geometry.width + 1, JSON.stringify(geometry));
  assert.ok(geometry.search.width > 0 && geometry.search.left >= 0 && geometry.search.right <= geometry.width + 1, 'Ricerca sempre visibile');
  const header = await page.evaluate(() => {
    const shell = document.querySelector('.header-inner').getBoundingClientRect();
    const main = document.querySelector('main').getBoundingClientRect();
    const controls = [...document.querySelectorAll('.header-inner > *')].filter((node) => node.getClientRects().length).map((node) => {
      const box = node.getBoundingClientRect();
      return { left: box.left, right: box.right };
    });
    return { pathname: location.pathname, left: shell.left, right: shell.right, mainLeft: main.left, mainRight: main.right, controls };
  });
  if (['/', '/spese', '/spese/panoramica'].includes(header.pathname)) {
    assert.ok(Math.abs(header.left - header.mainLeft) < 2 && Math.abs(header.right - header.mainRight) < 2, 'Header e pagina condividono la stessa larghezza');
  }
  assert.ok(header.controls.every((box) => box.left >= header.left && box.right <= header.right + 1), 'Tutte le azioni dell’header rientrano nel contenitore');

}

async function headerAnchors(page) {
  return page.evaluate(() => Object.fromEntries(
    ['.mobile-menu-trigger', '.brand-mark'].map(selector => {
      const box = document.querySelector(selector).getBoundingClientRect();
      return [selector, {left: box.left, top: box.top, width: box.width, height: box.height}];
    }),
  ));
}

function assertSameHeader(expected, actual, route) {
  for (const selector of Object.keys(expected)) for (const key of ['left', 'top', 'width', 'height']) {
    assert.ok(Math.abs(expected[selector][key] - actual[selector][key]) < 2,
      `${route}: ${selector} ${key} cambia tra home e sezione`);
  }
}

const browser = await launchBrowser();
try {
  await verifyExternalIconLinks(browser, baseUrl);
  await inspectNavigationPrefetch(browser, baseUrl);
  for (const width of [320, 390, 768, 1024, 1099, 1100, 1280, 1440, 1600, 1920]) {
    await runScenario(browser, {
      label: `Menu ${width}px`, pathname: '/imprese?metric=employees', width, touch: width < 1100, suite: 'navigation',
      validate: async (page) => {
        await assertFits(page);
        assert.equal(await page.$('.desktop-sidebar'), null);
        assert.equal(await page.$eval('.site-content', (node) => node.getBoundingClientRect().left), 0);
        await openMenu(page);
        const root = '#mobile-navigation-links';
        const hrefs = await page.$$eval('#mobile-navigation a[href^="/"]', (links) => links.map((link) => link.getAttribute('href')));
        const menuPaths = new Set(hrefs);
        assert.deepEqual(menuPaths, destinations, 'Il menu comprende ogni pagina di Esplora i dati');
        assert.deepEqual([...menuPaths].filter((path) => primaryHrefs.has(path)), [...primaryHrefs], 'Ordine della navigazione principale');
        await page.focus(`${root} a[href="/dvns-index"]`);
        await page.keyboard.press('Tab');
        assert.ok(await page.$(`${root} a[href="/dvns-index/metodo"]:focus`), 'Metodo segue DVNS Index da tastiera');
        assert.deepEqual(await page.$$eval(`${root} .nav-project a`, (links) => links.map((a) => a.getAttribute('href'))),
          ['/supporto'], 'Il progetto raccoglie il collegamento di supporto');
        const names = await page.$$eval(`${root} .nav-item > a`, (links) => links.map((link) => link.textContent.trim()));
        assert.deepEqual(names, PRIMARY_NAV.map((item) => item.label));
        assert.equal(await page.$$eval(`${root} .nav-item > a > svg`, (icons) => icons.length), PRIMARY_NAV.length);
        assert.deepEqual(await page.$$eval(`${root} .nav-submenu:not([hidden]) a[aria-current="page"]`, (links) => links.map((link) => link.textContent.trim())), ['Addetti']);
        // Every disclosure is reachable by keyboard and stays exclusive.
        for (const item of PRIMARY_NAV.filter((entry) => entry.children?.length)) {
          const menuKey = item.href.replace(/^\//, "").replace(/\//g, "-") || "home";
          const selector = `${root} button[aria-controls$="-${menuKey}"]`;
          await page.focus(selector);
          if (await page.$eval(selector, (button) => button.getAttribute('aria-expanded')) !== 'true') await page.keyboard.press('Enter');
          // Exclusivity applies to top-level disclosures; a nested submenu (e.g. Imprese
          // inside Economia e società) keeps its own state for the current page.
          assert.equal(await page.$$eval(`${root} .nav-submenu:not(.nav-submenu-nested):not([hidden])`, (menus) => menus.length), 1);
          if (width >= 960) {
            const disclosure = await page.$eval(selector, (button) => {
              const links = document.getElementById(button.getAttribute('aria-controls'));
              return links.getBoundingClientRect().left >= button.getBoundingClientRect().right;
            });
            assert.ok(disclosure, `Seconda colonna per ${item.label}`);
          }
          for (const child of item.children) {
            const link = await page.$(`${root} .nav-submenu a[href="${child.href}"]`);
            await link.focus();
            assert.equal(await link.evaluate((element) => {
              const box = element.getBoundingClientRect();
              const nav = element.closest('nav').getBoundingClientRect();
              return box.width > 0 && box.left >= nav.left && box.right <= nav.right + 1 && box.top >= nav.top - 1 && box.bottom <= nav.bottom + 1;
            }), true, `Link raggiungibile con Tab/focus: ${child.href}`);
          }
          await page.focus(selector);
          await page.keyboard.press('Enter');
          assert.equal(await page.$$eval(`${root} .nav-submenu:not(.nav-submenu-nested):not([hidden])`, (menus) => menus.length), 0);
        }
        {
          await page.focus('[aria-label="Chiudi menu di navigazione"]');
          await page.screenshot({path:`artifacts/browser/menu-open-${width}.png`});
          assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflowY), 'hidden');
          await page.keyboard.down('Shift');
          await page.keyboard.press('Tab');
          await page.keyboard.up('Shift');
          assert.equal(await page.evaluate(() => !!document.activeElement?.closest('#mobile-navigation')), true, 'Focus resta nel dialogo');
          await page.keyboard.press('Tab');
          assert.equal(await page.evaluate(() => !!document.activeElement?.closest('#mobile-navigation')), true);
          await page.keyboard.press('Escape');
          await page.waitForSelector('#mobile-navigation', { hidden: true });
          assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('mobile-menu-trigger')), true, 'Escape restituisce il focus');
          assert.notEqual(await page.evaluate(() => getComputedStyle(document.body).overflowY), 'hidden');
          await openMenu(page);
          if (page.viewport()?.hasTouch) await page.touchscreen.tap(width - 15, 200);
          else await page.mouse.click(width - 15, 200);
          await page.waitForSelector('#mobile-navigation', { hidden: true });
          await openMenu(page);
          // Safari rings any element script focuses, even after a tap: a pointer
          // open marks the dialog so CSS hides the ring until the first key press.
          assert.equal(await page.$eval('#mobile-navigation', (dialog) => dialog.hasAttribute('data-pointer-open')), true, 'Apertura col tocco senza anello su Chiudi');
          await tap(page, '[aria-label="Chiudi menu di navigazione"]');
          await page.waitForSelector('#mobile-navigation', { hidden: true });
          assert.equal(await page.$eval('.mobile-menu-trigger', (button) => button.hasAttribute('data-pointer-focus')), true, 'Chiusura col tocco senza anello sul pulsante menu');
          await page.keyboard.press('Shift');
          assert.equal(await page.$eval('.mobile-menu-trigger', (button) => button.hasAttribute('data-pointer-focus')), false, 'Un tasto riporta l’anello di focus');
          // Enter on the trigger is a keyboard open: the ring on Chiudi stays.
          await page.focus('.mobile-menu-trigger');
          await page.keyboard.press('Enter');
          await page.waitForSelector('#mobile-navigation:modal', { visible: true });
          assert.equal(await page.$eval('#mobile-navigation', (dialog) => dialog.hasAttribute('data-pointer-open')), false, 'Apertura da tastiera con anello visibile');
          // Force a reopen before the browser delivers the previous close event.
          await page.$eval('#mobile-navigation', async (dialog) => {
            const closed = new Promise((resolve) => dialog.addEventListener('close', resolve, { once: true }));
            dialog.close();
            dialog.showModal();
            await closed;
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          });
          assert.equal(await page.$eval('.mobile-menu-trigger', (trigger) => trigger.ariaExpanded), 'true',
            'Una chiusura tardiva non annuncia come chiuso il menu già riaperto');
          await page.keyboard.press('Escape');
          await page.waitForSelector('#mobile-navigation', { hidden: true });
          await page.waitForSelector('.mobile-menu-trigger[aria-expanded="false"]');
        }
        // Newsletter sits in the header toolbar and in the drawer tools.
        if (width > 350) {
          const headerNewsletter = await page.$eval('.header-actions .header-action-newsletter', (link) => {
            const { width, height } = link.getBoundingClientRect();
            return { width, height, label: link.getAttribute('aria-label') };
          });
          assert.match(headerNewsletter.label, /newsletter/i);
          assert.ok(headerNewsletter.width >= 44 && headerNewsletter.height >= 44, 'Newsletter nell\'header raggiungibile al tocco');
          await openMenu(page);
          const newsletterSelector = `#mobile-navigation .navigation-tools a[href="${NEWSLETTER_URL}"]`;
          const newsletter = await page.$eval(newsletterSelector, (link) => {
            const { width, height } = link.getBoundingClientRect();
            return { width, height, text: link.innerText.trim(), label: link.getAttribute('aria-label') };
          });
          assert.match(newsletter.label, /newsletter/i);
          assert.equal(newsletter.text, 'Newsletter');
          assert.ok(newsletter.width >= 44 && newsletter.height >= 44, 'Newsletter nel menu raggiungibile al tocco');
          await page.keyboard.press('Escape');
          await page.waitForSelector('#mobile-navigation', { hidden: true });
        }
        await assertFits(page);
        await page.screenshot({path:`artifacts/browser/menu-${width}.png`});
      },
    });
  }

  await runScenario(browser, {
    label: 'Spesa in home per un anno precedente', pathname: '/?anno=2020&comuni=2025', width: 390, suite: 'navigation',
    validate: async (page) => {
      const figure = '[data-home-editorial] > header figure';
      const sections = 'nav[aria-label="Accesso rapido alle sezioni"]';
      assert.ok(await page.$(`${sections} a[href="/territori"]`), 'Accesso ai territori assente');
      assert.ok(await page.$(`${sections} a[href="/studi"]`), 'Accesso agli studi assente');
      const shares = await page.$$eval(`${figure} li`, (rows) => rows.map((row) =>
        Number(row.textContent.match(/(\d+,\d+)%/)?.[1].replace(',', '.'))));
      assert.equal(shares[0], 44, 'La prima quota deve riferirsi al 2020');
      assert.ok(Math.abs(shares.reduce((sum, share) => sum + share, 0) - 100) <= 0.25,
        'Le cinque quote arrotondate devono coprire tutta la spesa');
      assert.ok(await page.$(`${figure} a[href^="https://"]`), 'Fonte del grafico assente');
      const href = await page.$eval('[data-home-editorial] > header a[href^="/spese/panoramica"]', (a) => a.href);
      const params = new URL(href).searchParams;
      assert.equal(params.get('anno'), '2020');
      assert.equal(params.get('comuni'), '2025');
      assert.ok(await page.$(`${figure} a[href="/spese/sanita"]`), 'Manca il collegamento alla sanità');
      const years = 'nav[aria-label="Anno della spesa pubblica (Eurostat COFOG)"]';
      await page.click(`${years} a[href*="anno=2024"]`);
      await page.waitForFunction((selector) => document.querySelector(selector)?.textContent.includes('42,2%'), {}, figure);
      assert.equal(new URL(page.url()).searchParams.get('comuni'), '2025');
      assert.ok(await page.$(`${figure} a[href="/spese/sanita"]`));
      await assertFits(page);
    },
  });

  for (const width of [320, 390, 679, 680, 768, 1100, 1280, 1440, 1600, 1920]) await runScenario(browser, {
    label: `Home editoriale ${width}px`, pathname: '/', width, suite: 'navigation',
    validate: async (page) => {
      await assertFits(page);
      const sections = 'nav[aria-label="Accesso rapido alle sezioni"]';
      const paths = ['/', '/spese', '/economia', '/territori', '/coesione', '/istituzioni', '/controlli', '/fonti', '/studi'];
      assert.deepEqual(await page.$$eval(`${sections} a`, (links) => links.map((a) => a.pathname)), paths);
      const first = `${sections} a:first-child`;
      if (width > 680) {
        const rows = await page.$$eval('[data-home-editorial] > header figure li', (items) => items.map((item) => item.innerText));
        assert.equal(rows.length, 5);
        assert.ok(rows.every((row) => row.includes('%') && row.includes('mld €')));
      }
      if (width < 680) {
        await page.focus(first);
        for (const path of paths.slice(1)) {
          await page.keyboard.press('Tab');
          await page.waitForFunction((href) => {
            const link = document.activeElement;
            if (link.pathname !== href) return false;
            const box = link.getBoundingClientRect();
            const rail = link.parentElement.getBoundingClientRect();
            return box.left >= rail.left - 1 && box.right <= rail.right + 1;
          }, { timeout: 2000 }, path);
        }
        await page.keyboard.press('Tab');
        assert.ok(await page.$(`${sections} button:focus`));
        // "Tutte" opens the one full menu, with every section: no shorter second list.
        await page.keyboard.press('Enter');
        await page.waitForSelector('#mobile-navigation[open]');
        assert.deepEqual(
          await page.$$eval('#mobile-navigation-links .nav-item > a', (links) => links.map((a) => a.textContent.trim())),
          PRIMARY_NAV.map((item) => item.label), 'Tutte apre il menu completo');
        assert.equal(await page.$('#quick-sections'), null, 'Nessun secondo elenco parziale di sezioni');
        await page.keyboard.press('Escape');
        await page.waitForSelector('#mobile-navigation', { hidden: true });
        // Focus goes back to the control that opened the menu, so a keyboard user stays where they were.
        assert.ok(await page.$(`${sections} button:focus`), 'Escape restituisce il focus al pulsante che ha aperto il menu');
        await page.focus(first);
      } else {
        assert.ok(await page.$eval(first, (link) => link.parentElement.scrollWidth <= link.parentElement.clientWidth),
          'Tutte le sezioni devono essere visibili senza scorrere la barra');
        const activeIcon = `${sections} a[aria-current] svg`;
        const selectedColors = () => page.$eval(activeIcon, (icon) => {
          const { color, backgroundColor } = getComputedStyle(icon);
          return [color, backgroundColor];
        });
        const restingColors = await selectedColors();
        await page.hover(activeIcon);
        assert.deepEqual(await selectedColors(), restingColors, 'Il passaggio del mouse mantiene il contrasto della sezione attiva');
      }
      assert.equal(await page.$('.site-header .home-header-links'), null, 'In home la barra delle sezioni sostituisce i link dell\'header');
      assert.equal(await page.$('.desktop-sidebar'), null);
      assert.equal(await page.$('nav[aria-label="Argomenti della home"]'), null, 'Nessun indice intermedio');
      assert.equal(await page.$('.footer-sitemap'), null, 'Nessuna directory duplicata nel footer');
      // Newsletter and territory shortcuts follow the hero; the studies rail still opens the themed analyses.
      assert.ok(await page.$('[data-home-editorial] #home-newsletter-title'), 'Card newsletter dopo l\'hero');
      assert.ok(await page.$('#home-territory-title'), 'Collegamenti territori in home');
      const shortcuts = await page.$$eval('[data-home-shortcuts] a', (links) => links.map((link) => ({ href: link.getAttribute('href'), height: link.getBoundingClientRect().height, cut: link.scrollWidth > link.clientWidth })));
      assert.ok(shortcuts.length >= 6 && shortcuts.some(({ href }) => href === '/controlli') && shortcuts.some(({ href }) => href === '/appalti'), 'Scorciatoie in home');
      assert.ok(shortcuts.every(({ height, cut }) => height >= 44 && !cut), `Scorciatoie leggibili e toccabili ${JSON.stringify(shortcuts)}`);
      assert.equal(
        await page.$eval('#analisi', (analisi) => analisi.previousElementSibling?.hasAttribute('data-home-studies')),
        true,
        'Gli studi restano subito prima delle analisi per tema',
      );
      assert.equal(await page.$$eval('#analisi > section', (sections) => sections.length), 5);
      const topics = await page.$$('#analisi > section > details > summary');
      assert.equal(topics.length, 5, 'Le anteprime delle analisi si aprono su richiesta');
      for (const topic of topics) {
        assert.equal(await topic.evaluate((summary) => summary.parentElement.open), false);
        await topic.focus();
        await page.keyboard.press('Enter');
        assert.ok(await topic.evaluate((summary) => summary.parentElement.querySelector('a').offsetHeight > 0));
        await assertFits(page);
        await page.keyboard.press('Enter');
      }
      for (const href of ['/spese/panoramica', '/imprese', '/controlli']) {
        assert.ok(await page.$(`#analisi a[href="${href}"]`), `Accesso diretto assente: ${href}`);
      }
      assert.equal(await page.$('#quadro-dei-conti'), null, 'Nessun riquadro dei conti nella home');
      assert.equal(await page.$$eval('.site-footer a', (links) => links.some((link) => {
        try { return new URL(link.href).hostname === 'buymeacoffee.com' || new URL(link.href).hostname.endsWith('.buymeacoffee.com'); }
        catch { return false; }
      })), false);
      // Search lives in the header and the maps have preview tiles: the index carries neither.
      assert.equal(await page.$('#esplora input'), null, 'Nessun secondo campo di ricerca nella home');
      assert.equal(await page.$('#maps-title'), null, 'Le mappe compaiono una volta sola, con le anteprime');
      // Every category is visible at once, each one closed until opened.
      const groups = await page.$$('#esplora nav details');
      assert.equal(groups.length, FOOTER_SITEMAP_GROUPS.length, 'Tutte le categorie visibili');
      assert.ok(await page.$eval('#esplora nav', (nav) => [...nav.querySelectorAll('details')].every((d) => !d.open && d.offsetHeight > 0)),
        'Categorie visibili e chiuse in partenza');
      assert.equal(await page.$('#esplora nav > details'), null, 'Nessun interruttore che nasconde le categorie');
      const newsletterGap = await page.$eval('#esplora nav', (index) => {
        const newsletter = document.querySelector('.footer-support-action');
        return newsletter.getBoundingClientRect().top - index.getBoundingClientRect().bottom;
      });
      assert.ok(newsletterGap >= 0 && newsletterGap <= 48, `Distanza indice–newsletter: ${newsletterGap}px`);
      const categoryColumns = () => page.$$eval('#esplora nav summary', (items) =>
        items.map((item) => Math.round(item.getBoundingClientRect().left)));
      const closedColumns = await categoryColumns();
      await groups[0].$eval('summary', (summary) => summary.focus());
      await page.keyboard.press('Enter');
      await page.waitForSelector('#esplora nav details[open] li a', { visible: true });
      assert.deepEqual(await categoryColumns(), closedColumns, 'Aprire Studi non sposta le categorie in altre colonne');
      assert.ok(await page.$('#esplora summary:focus-visible'), 'Il focus resta sulla categoria aperta');
      assert.ok(await groups[0].$eval('summary span', (count) => getComputedStyle(count).outlineStyle !== 'none'),
        'Il numero della categoria indica il focus da tastiera');
      const linkColumns = () => page.$$eval('#esplora details[open] a', (links) =>
        new Set(links.map((link) => Math.round(link.getBoundingClientRect().left))).size);
      assert.ok(await linkColumns() >= new Set(closedColumns).size, 'Studi usa le colonne disponibili');
      await groups[1].$eval('summary', (summary) => summary.focus());
      await page.keyboard.press('Space');
      await page.waitForSelector('#esplora nav details:nth-child(2)[open] li a', { visible: true });
      assert.equal((await page.$$('#esplora details[open]')).length, 1, 'Soldi sostituisce Studi');
      assert.deepEqual(await categoryColumns(), closedColumns, 'Soldi mantiene le categorie nelle loro colonne');
      assert.ok(await linkColumns() >= new Set(closedColumns).size, 'Soldi usa le colonne disponibili');
      await page.keyboard.press('Enter');
      assert.equal(await page.$('#esplora details[open]'), null, 'Invio chiude la categoria attiva');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      assert.ok(await page.$('#esplora details[open] a:focus'), 'Tab raggiunge i link della categoria');
      await page.keyboard.press('Escape');
      assert.equal(await page.$('#esplora details[open]'), null, 'Escape chiude la lista anche da un link');
      assert.ok(await groups[1].$('summary:focus-visible'), 'Escape riporta il focus su Soldi');
      const directoryHrefs = await page.$$eval('#esplora a', (links) => links.map((link) => link.getAttribute('href')));
      assert.equal(directoryHrefs.length, new Set(directoryHrefs).size, 'Ogni pagina compare una volta sola');
      for (const group of FOOTER_SITEMAP_GROUPS) for (const link of group.links) {
        assert.ok(directoryHrefs.includes(link.href), `Mappa del sito incompleta: ${link.href}`);
      }
      assert.deepEqual(await page.$$eval('#analisi h2', (nodes) => nodes.map((node) => node.innerText.trim())), ['Analisi per tema']);
      const headings = await page.$$eval('#analisi summary h3', (nodes) => nodes.map((node) => node.innerText.trim()));
      assert.equal(headings.length, 5);
      assert.ok(headings.every((title) => !/^0?\d[ /]/.test(title)), 'Titoli senza numerazione decorativa');
      assert.equal(await page.$eval('#esplora', (node) => Boolean(document.querySelector('#controlli-analisi').compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)), true);
      await page.click('.mobile-menu-trigger');
      await page.waitForSelector('#mobile-navigation:modal .primary-nav', {visible: true});
      await page.keyboard.press('Escape');
      await page.waitForSelector('#mobile-navigation', {hidden: true});
      assert.equal(await page.$eval('.mobile-menu-trigger', (button) => document.activeElement === button), true);
      await page.screenshot({path:`artifacts/browser/home-editoriale-${width}.png`, fullPage:true});
    },
  });

  for (const width of [320, 390, 768, 1100, 1280, 1440, 1920]) await runScenario(browser, {
    label: `Home verso spesa ${width}px`, pathname: '/', width, suite: 'navigation',
    validate: async (page) => {
      const tabsBefore = (await browser.pages()).length;
      const anchors = await headerAnchors(page);
      assert.equal(await page.$('.site-header a[href="/mcp"]'), null);
      await page.click('#spesa-pubblica summary');
      await page.click('#spesa-pubblica a[href="/spese/panoramica"]');
      await page.waitForFunction(() => location.pathname === '/spese/panoramica');
      await page.waitForSelector('[data-region-map="true"]');
      assertSameHeader(anchors, await headerAnchors(page), "/spese/panoramica");
      await assertFits(page);
      await page.select('nav[aria-label="Pagine in Soldi"] select', '/spese');
      await page.waitForFunction(() => location.pathname === '/spese');
      await page.waitForSelector('main h1', { visible: true });
      assertSameHeader(anchors, await headerAnchors(page), "/spese");
      assert.equal(await page.$('.desktop-sidebar'), null);
      await assertFits(page);
      if (width <= 390) {
        const fullRow = await page.$eval('main nav[aria-label="Anno dei dati"]', (nav) => {
          const row = nav.closest('header').getBoundingClientRect();
          const choices = [...nav.querySelectorAll('a, button')];
          const column = row.width / choices.length;
          return choices.length > 0 && choices.every((choice, index) => {
            const box = choice.getBoundingClientRect();
            return Math.abs(box.left - (row.left + index * column)) < 1 &&
              Math.abs(box.width - column) < 1 && box.height >= 44;
          });
        });
        assert.ok(fullRow, 'Gli anni si dividono tutta la riga in aree di tocco uguali');
        const summary = 'main > details:has(#spese-scope-title) > summary';
        assert.ok(await page.$eval(summary, (node) => node.offsetHeight >= 44), 'Fonti raggiungibili al tocco');
        await page.click(summary);
        const widths = await page.$$eval('main .table-scroll', (tables) =>
          tables.map((table) => table.scrollWidth - table.clientWidth));
        assert.deepEqual(widths, [0, 0], 'Flusso mensile e confronto annuale leggibili senza scorrere di lato');
        await page.click(summary);
      }
      await page.select('nav[aria-label="Pagine in Soldi"] select', '/entrate');
      await page.waitForFunction(() => location.pathname === '/entrate');
      assert.equal((await browser.pages()).length, tabsBefore, 'La navigazione non apre nuove schede');
      await page.goBack();
      await page.waitForFunction(() => location.pathname === '/spese');
      await openMenu(page);
      assert.ok(await page.$('.navigation-tools a[href="/mcp"]'));
      await page.keyboard.press('Escape');
      assert.equal(await page.$eval('.mobile-menu-trigger', (button) => button === document.activeElement), true);
      if (width >= 1100) {
        await page.click('.home-header-links a[href="/#esplora"]');
        await page.waitForSelector('#esplora summary', { visible: true });
        await page.waitForFunction(() => {
          const category = document.querySelector('#esplora summary').getBoundingClientRect();
          return category.top >= document.querySelector('.site-header').getBoundingClientRect().bottom && category.bottom <= innerHeight;
        });
      }
    },
  });

  await runScenario(browser, {
    label: 'Incarichi al primo pixel sopra il layout mobile', pathname: '/incarichi', width: 621, suite: 'navigation',
    validate: async (page) => {
      await assertFits(page);
      assert.equal(await page.$$eval('nav[aria-label="Percorso della pagina"]', (nodes) => nodes.length), 1);
      assert.equal(await page.$eval('nav[aria-label="Pagine in Cosa controllare"] select', (picker) => picker.value), '/incarichi');
    },
  });

  // A letter changes a closed <select> on every platform, an arrow on Windows and Linux (CI):
  // neither may leave the page before the reader has picked an entry (WCAG 3.2.2).
  for (const key of ['p', 'ArrowDown', 'End']) await runScenario(browser, {
    label: `Menu della sezione da tastiera: ${key}`, pathname: '/spese', width: 1280, suite: 'navigation',
    validate: async (page) => {
      const picker = 'nav[aria-label="Pagine in Soldi"] select';
      await page.waitForFunction((selector) => {
        const select = document.querySelector(selector);
        return select && Object.keys(select).some((name) => name.startsWith('__reactProps'));
      }, {}, picker);
      await page.evaluate((selector) => {
        window.pickerChanges = 0;
        document.querySelector(selector).addEventListener('change', () => { window.pickerChanges += 1; });
      }, picker);
      await page.focus(picker);
      await page.keyboard.press(key);
      await new Promise((resolve) => setTimeout(resolve, 500));
      assert.deepEqual(
        await page.evaluate((selector) => [location.pathname, document.querySelector(selector)?.value, window.pickerChanges], picker),
        ['/spese', '/spese', 0],
        `${key} sul menu chiuso non deve cambiare pagina`,
      );
    },
  });

  // Route aliases, nested pages and query-backed children keep their identity.
  for (const [pathname, label] of [['/controlli','Cosa controllare'], ['/territori/irpef','Territori'], ['/appalti','Cosa controllare'], ['/parlamento','Istituzioni'], ['/debito','Soldi'], ['/paper','Studi'], ['/studi/2026-08','Studi']]) {
    for (const width of [390, 1280]) await runScenario(browser, {
      label:`Sezione attiva ${pathname} ${width}px`, pathname, width, suite:'navigation',
      validate: async(page) => {
        // Child aria-current is added by NavigationSearchSync after hydration.
        const child = `.nav-submenu a[href="${pathname}"]`;
        await openMenu(page);
        if (await page.$(child)) await page.waitForSelector(`${child}[aria-current="page"]`);
        const root = '#mobile-navigation-links';
        assert.deepEqual(await page.$$eval(`${root} .nav-item > a[data-section-active="true"]`, (links) => links.map((link) => link.textContent.trim())), [label]);
        await page.keyboard.press('Escape');
        await assertFits(page);
      },
    });
  }

  for (const width of [390, 1280]) await runScenario(browser, {
    label:`Menu navigazione query ${width}px`, pathname:'/imprese?metric=employees', width, suite:'navigation',
    validate:async(page) => {
      await openMenu(page);
      const root = '#mobile-navigation-links';
      await page.click(`${root} .nav-submenu a[href="/imprese?metric=active_local_units"]`);
      await page.waitForFunction(() => new URL(location.href).searchParams.get('metric') === 'active_local_units');
      await page.waitForSelector('#mobile-navigation', {hidden:true});
      await openMenu(page);
      await page.waitForFunction((selector) => document.querySelector(`${selector} .nav-submenu a[aria-current="page"]`)?.textContent.trim() === 'Localizzazioni attive', {}, root);
        await page.keyboard.press('Escape');
        await page.goBack();
        await page.waitForFunction(() => new URL(location.href).searchParams.get('metric') === 'employees');
        await openMenu(page);
        await page.waitForSelector(`${root} a[href="/imprese?metric=employees"][aria-current="page"]`);
        await page.keyboard.press('Escape');
      await assertFits(page);
    },
  });

  await runScenario(browser, {
    label: 'Indice dopo rotazione con movimento ridotto', pathname: '/', width: 1440, suite: 'navigation',
    validate: async (page) => {
      await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
      await page.click('#esplora details:nth-child(2) summary');
      await page.setViewport({ ...page.viewport(), width: 390, height: 844 });
      const fits = await page.$eval('#esplora nav', (nav) => {
        const groups = nav.querySelectorAll('details');
        return [...groups].every((group) => {
          group.open = true;
          const list = group.querySelector('ul').getBoundingClientRect();
          const bounds = nav.getBoundingClientRect();
          return list.left >= bounds.left - 1 && list.right <= bounds.right + 1;
        });
      });
      assert.ok(fits, 'Le liste si adattano subito alla nuova larghezza');
    },
  });

  await runScenario(browser, {
    label:'Menu rotazione e focus', pathname:'/imprese', width:390, suite:'navigation',
    validate:async(page) => {
      await openMenu(page);
      // Preserve device emulation: changing isMobile would reload the page.
      await page.setViewport({...page.viewport(),width:1280,height:900});
      await page.waitForSelector('#mobile-navigation:modal');
      assert.equal(await page.evaluate(() => !!document.activeElement?.closest('#mobile-navigation')), true);
      await page.setViewport({...page.viewport(),width:768,height:900});
      await page.waitForSelector('#mobile-navigation:modal');
      await page.keyboard.press('Escape');
    },
  });
} finally { await closeBrowser(browser); }

// Puppeteer hides scrollbars by default; the menu shift only exists with a real one.
const scrollbarBrowser = await launchBrowser({ ignoreDefaultArgs: ['--hide-scrollbars'] });
try {
  await runScenario(scrollbarBrowser, {
    label: 'Menu con barra di scorrimento 1440px', pathname: '/imprese?metric=employees', width: 1440, suite: 'navigation',
    validate: async (page) => {
      const layout = () => page.evaluate(() => {
        const main = document.querySelector('main').getBoundingClientRect();
        return { mainLeft: main.left, mainRight: main.right, headerRight: document.querySelector('.site-header').getBoundingClientRect().right };
      });
      const scrollbar = await page.evaluate(() => innerWidth - document.documentElement.clientWidth);
      if (scrollbar === 0 && !process.env.CI) {
        console.log('SKIP menu con barra di scorrimento: il browser usa barre sovrapposte');
        return;
      }
      assert.ok(scrollbar > 0, 'La pagina mostra una barra di scorrimento classica');
      const closed = await layout();
      await openMenu(page);
      const open = await layout();
      for (const key of Object.keys(closed)) {
        assert.ok(Math.abs(closed[key] - open[key]) < 1, `Il menu aperto sposta la pagina: ${key} ${closed[key]} → ${open[key]}`);
      }
      // The backdrop still reaches the right edge, where the scrollbar was.
      await page.mouse.click(1440 - 2, 200);
      await page.waitForSelector('#mobile-navigation', { hidden: true });
    },
  });
} finally { await closeBrowser(scrollbarBrowser); }
console.log(`PASS navigation: ${destinations.size} destinations, 10 widths, disclosures, focus, touch, route/query/history and resize`);
