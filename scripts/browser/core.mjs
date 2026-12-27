import assert from "node:assert/strict";
import { inspectInequality } from "./inequality.mjs";
import { inspectContoAnnualeOccupazione } from "./conto-annuale-occupazione.mjs";
import { inspectInflation } from "./inflation.mjs";
import { inspectHomeStudiesRail } from "./home-studies.mjs";
import { inspectReceipts } from "./receipts.mjs";
import { inspectEpea } from "./epea.mjs";
import { inspectCulture, inspectCultureJourney, inspectInvalidCultureYears } from "./culture.mjs";
import { inspectOfficialSeries } from "./official-series.mjs";
import { inspectDefence } from "./defence.mjs";
import { inspectIncarichiTerritori } from "./incarichi-territori.mjs";
import { inspectHealthHistory, inspectInvalidHealthYears } from "./health-public-spending.mjs";
import { inspectInstitutionalPalette } from "./institutional-palette.mjs";
import { inspectHomeCompositionSpacing } from "./home-composition.mjs";
import { inspectPnrrProjects } from "./pnrr-projects.mjs";
import { inspectTedNotices } from "./ted-notices.mjs";
import { inspectOpenProcurement } from "./open-procurement.mjs";
import { inspectImmobiliItalia2026 } from "./immobili-italia-2026.mjs";
import { inspectAnacCpv } from "./anac-cpv.mjs";
import { inspectAnacConcentration } from "./anac-concentration.mjs";
import { inspectUniversityResearch } from "./university-research.mjs";
import { inspectPublicOrderSpending } from "./public-order-spending.mjs";
import {
  NAVIGATION_TIMEOUT_MS,
  closeBrowser,
  createPage,
  defaultBaseUrl,
  installDiagnostics,
  launchBrowser,
  navigate,
  saveFailureArtifacts,
  scenarioIdFromLabel,
  waitForServer,
} from "./harness.mjs";

const baseUrl = defaultBaseUrl();
const coreStarted = performance.now();
const coreMode = process.env.DVNS_CORE_MODE ?? "full";
if (!["full", "theme"].includes(coreMode)) {
  throw new Error("DVNS_CORE_MODE deve essere full oppure theme.");
}
const TABLE_REGION = '[role="region"][aria-label="Redditi e variabili IRPEF per territorio"]';
const ACTIVE_LEVEL = 'nav[aria-label="Livello territoriale"] a[aria-current="page"]';
const INFO_TOOLTIP_IDS = ["cash-payments-tip"];

if (!/^https?:$/.test(baseUrl.protocol)) {
  throw new Error("DVNS_BASE_URL deve usare il protocollo HTTP oppure HTTPS.");
}

async function viewportState(page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const body = document.body;
    const main = document.querySelector("main");
    const mainRect = main?.getBoundingClientRect();
    const mainStyle = main ? getComputedStyle(main) : null;

    return {
      bodyScrollWidth: body.scrollWidth,
      clientWidth: root.clientWidth,
      h1Count: document.querySelectorAll("h1").length,
      innerWidth,
      mainVisible: Boolean(
        main &&
        mainRect &&
        mainRect.width > 0 &&
        mainRect.height > 0 &&
        mainStyle?.display !== "none" &&
        mainStyle?.visibility !== "hidden",
      ),
      rootScrollWidth: root.scrollWidth,
    };
  });
}

async function assertResponsiveShell(page, label, width) {
  const state = await viewportState(page);
  assert.equal(state.clientWidth, width, `${label}: viewport inatteso`);
  assert.equal(state.h1Count, 1, `${label}: deve esserci un solo h1`);
  assert.equal(state.mainVisible, true, `${label}: il contenuto principale non è visibile`);
  assert.ok(
    state.rootScrollWidth <= state.clientWidth + 1,
    `${label}: overflow globale ${state.rootScrollWidth}px > ${state.clientWidth}px`,
  );
  assert.ok(
    state.bodyScrollWidth <= state.clientWidth + 1,
    `${label}: overflow del body ${state.bodyScrollWidth}px > ${state.clientWidth}px`,
  );

  const navigation = await page.evaluate(() => {
    const target = document.querySelector('.mobile-menu-trigger');
    const box = target?.getBoundingClientRect();
    return box ? { left: box.left, right: box.right, width: box.width } : null;
  });
  assert.ok(navigation?.width > 0, `${label}: navigazione non raggiungibile`);
  assert.ok(navigation.left >= 0 && navigation.right <= width + 1, `${label}: navigazione fuori viewport`);
}

async function assertCohesionTracePanelContrast(page, label) {
  const state = await page.evaluate(() => {
    function luminance(red, green, blue) {
      const channels = [red, green, blue]
        .map((value) => value / 255)
        .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    }
    function contrast(first, second) {
      const [lighter, darker] = [luminance(...first), luminance(...second)].sort((left, right) => right - left);
      return (lighter + 0.05) / (darker + 0.05);
    }
    function parseRgb(color) {
      const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (!match) return null;
      return [Number(match[1]), Number(match[2]), Number(match[3])];
    }

    const section = [...document.querySelectorAll("main section")].find(
      (candidate) => candidate.querySelector("h2")?.textContent?.includes("Dai fondi per gli asili alle gare"),
    );
    if (!section) return null;

    const background = parseRgb(getComputedStyle(section).backgroundColor);
    const heading = section.querySelector("h2");
    const body = section.querySelector("p");
    const kicker = section.querySelector("div > span");
    const metricValue = section.querySelector("strong");
    const metricLabel = metricValue?.nextElementSibling;

    return {
      background,
      samples: [
        ["heading", heading, 4.5],
        ["body", body, 4.5],
        ["kicker", kicker, 4.5],
        ["metric value", metricValue, 4.5],
        ["metric label", metricLabel, 4.5],
      ].map(([name, element, minimum]) => {
        const foreground = element ? parseRgb(getComputedStyle(element).color) : null;
        return {
          name,
          minimum,
          ratio: foreground && background ? contrast(foreground, background) : null,
        };
      }),
    };
  });

  assert.ok(state, `${label}: pannello traccia PNRR non trovato`);
  assert.ok(state.background, `${label}: colore del pannello traccia non misurabile`);
  for (const sample of state.samples) {
    assert.ok(sample.ratio !== null, `${label}: colore ${sample.name} non misurabile`);
    assert.ok(
      sample.ratio >= sample.minimum,
      `${label}: contrasto ${sample.name} ${sample.ratio.toFixed(2)} < ${sample.minimum}`,
    );
  }
}

async function assertCohesionStatusLayout(page, label) {
  const state = await page.$eval("main", (main) => {
    const section = [...main.querySelectorAll("section")].find(
      (candidate) => candidate.querySelector("h2")?.textContent?.trim() === "A che punto sono i progetti",
    );
    const list = section?.querySelector("ul");
    if (!section || !list) return null;

    const listRect = list.getBoundingClientRect();
    return {
      listClientWidth: list.clientWidth,
      listScrollWidth: list.scrollWidth,
      listRight: listRect.right,
      rows: [...list.querySelectorAll(":scope > li")].map((row) => {
        const value = row.lastElementChild;
        const rowRect = row.getBoundingClientRect();
        const valueRect = value?.getBoundingClientRect();
        return {
          rowClientWidth: row.clientWidth,
          rowScrollWidth: row.scrollWidth,
          rowRight: rowRect.right,
          valueClientWidth: value?.clientWidth ?? 0,
          valueScrollWidth: value?.scrollWidth ?? 0,
          valueRight: valueRect?.right ?? 0,
        };
      }),
    };
  });

  assert.ok(state, `${label}: elenco degli stati non trovato`);
  assert.equal(state.rows.length, 5, `${label}: numero di stati inatteso`);
  assert.ok(
    state.listScrollWidth <= state.listClientWidth + 1,
    `${label}: elenco stati oltre il proprio contenitore`,
  );
  for (const [index, row] of state.rows.entries()) {
    assert.ok(
      row.rowScrollWidth <= row.rowClientWidth + 1,
      `${label}: riga ${index + 1} oltre il proprio contenitore`,
    );
    assert.ok(
      row.valueScrollWidth <= row.valueClientWidth + 1,
      `${label}: valore della riga ${index + 1} tagliato o eccedente`,
    );
    assert.ok(
      row.valueRight <= row.rowRight + 1 && row.valueRight <= state.listRight + 1,
      `${label}: valore della riga ${index + 1} esce dal pannello`,
    );
  }
}

async function assertCohesionPathwayContrast(page, label) {
  const state = await page.$eval("main", (main) => {
    const heading = [...main.querySelectorAll("h2")].find((candidate) =>
      candidate.textContent?.includes("Dai fondi per gli asili alle gare"),
    );
    const panel = heading?.closest("section");
    const paragraph = panel?.querySelector("p");
    if (!panel || !heading || !paragraph) return null;

    function luminance(color) {
      const channels = color.match(/[\d.]+/g)?.slice(0, 3).map(Number);
      if (!channels || channels.length !== 3) return null;
      const linear = channels.map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    }

    function ratio(foreground, background) {
      const first = luminance(foreground);
      const second = luminance(background);
      if (first === null || second === null) return null;
      return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
    }

    const background = getComputedStyle(panel).backgroundColor;
    const headingColor = getComputedStyle(heading).color;
    const paragraphColor = getComputedStyle(paragraph).color;
    return {
      headingContrast: ratio(headingColor, background),
      paragraphContrast: ratio(paragraphColor, background),
    };
  });

  assert.ok(state, `${label}: percorso PNRR non trovato`);
  assert.ok(state.headingContrast >= 4.5, `${label}: contrasto titolo ${state.headingContrast}`);
  assert.ok(state.paragraphContrast >= 4.5, `${label}: contrasto testo ${state.paragraphContrast}`);
}

async function assertInfoTooltips(page, label) {
  for (const tooltipId of INFO_TOOLTIP_IDS) {
    const selector = `button[aria-controls="${tooltipId}"]`;
    const button = await page.$(selector);
    assert.ok(button, `${label}: trigger ${tooltipId} assente`);

    await button.focus();
    await page.waitForFunction(
      (id) => {
        const tooltip = document.getElementById(id);
        if (
          tooltip?.getAttribute("data-open") !== "true" ||
          tooltip.getAttribute("data-positioned") !== "true" ||
          getComputedStyle(tooltip).display === "none"
        ) {
          return false;
        }
        const rect = tooltip.getBoundingClientRect();
        return rect.left >= -1 && rect.right <= window.innerWidth + 1;
      },
      { timeout: 2_000 },
      tooltipId,
    );

    const openState = await page.$eval(selector, (trigger, id) => {
      const tooltip = document.getElementById(id);
      const triggerRect = trigger.getBoundingClientRect();
      const tooltipRect = tooltip?.getBoundingClientRect();
      return {
        describedBy: trigger.getAttribute("aria-describedby"),
        expanded: trigger.getAttribute("aria-expanded"),
        bodyScrollWidth: document.body.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        innerWidth: window.innerWidth,
        triggerRect: {
          left: triggerRect.left,
          right: triggerRect.right,
        },
        tooltipDisplay: tooltip ? getComputedStyle(tooltip).display : "missing",
        tooltipVisibility: tooltip ? getComputedStyle(tooltip).visibility : "missing",
        tooltipRect: tooltipRect
          ? {
              left: tooltipRect.left,
              right: tooltipRect.right,
              width: tooltipRect.width,
            }
          : null,
      };
    }, tooltipId);

    assert.equal(openState.expanded, "true", `${label}: ${tooltipId} non risulta aperto`);
    assert.equal(openState.describedBy, tooltipId, `${label}: descrizione ARIA assente`);
    assert.equal(openState.tooltipDisplay, "block", `${label}: tooltip non visibile`);
    assert.equal(openState.tooltipVisibility, "visible", `${label}: tooltip invisibile`);
    assert.ok(openState.tooltipRect, `${label}: rettangolo tooltip assente`);
    assert.ok(openState.tooltipRect.width > 0, `${label}: tooltip senza larghezza`);
    assert.ok(openState.tooltipRect.left >= -1, `${label}: tooltip ${tooltipId} esce a sinistra`);
    assert.ok(
      openState.tooltipRect.right <= openState.innerWidth + 1,
      `${label}: tooltip ${tooltipId} esce a destra`,
    );
    assert.ok(openState.triggerRect.left >= -1, `${label}: trigger ${tooltipId} esce a sinistra`);
    assert.ok(
      openState.triggerRect.right <= openState.innerWidth + 1,
      `${label}: trigger ${tooltipId} esce a destra`,
    );
    assert.ok(
      openState.bodyScrollWidth <= openState.clientWidth + 1,
      `${label}: overflow mentre ${tooltipId} è aperto`,
    );

    await page.keyboard.press("Escape");
    await page.waitForFunction(
      (id) => document.getElementById(id)?.getAttribute("data-open") === "false",
      { timeout: 2_000 },
      tooltipId,
    );
    const closedState = await page.$eval(selector, (trigger) => ({
      describedBy: trigger.getAttribute("aria-describedby"),
      expanded: trigger.getAttribute("aria-expanded"),
    }));
    assert.equal(closedState.expanded, "false", `${label}: Escape non chiude ${tooltipId}`);
    assert.equal(closedState.describedBy, null, `${label}: descrizione chiusa ancora esposta`);
    await button.dispose();
  }
}

async function assertRegionalMapSelection(page, label) {
  const mapSelector = '[data-region-map="true"]';
  const detailSelector = '[data-region-detail="true"] b';
  const regionLabels = await page.$$eval(
    'select[data-region-selector="true"] option',
    (options) => options.map((option) => option.textContent?.trim() ?? ""),
  );
  const sortedRegionLabels = [...regionLabels].sort(new Intl.Collator("it").compare);
  assert.deepEqual(regionLabels, sortedRegionLabels, `${label}: regioni non in ordine alfabetico`);

  await page.waitForSelector(mapSelector, { visible: true });
  const regionPaths = await page.$$(
    `${mapSelector} path[role="button"][aria-label]`,
  );
  assert.equal(regionPaths.length, 20, `${label}: la mappa deve esporre 20 regioni`);

  const lombardia = await page.$(`${mapSelector} path[aria-label^="Lombardia:"]`);
  const veneto = await page.$(`${mapSelector} path[aria-label^="Veneto:"]`);
  assert.ok(lombardia, `${label}: percorso Lombardia assente`);
  assert.ok(veneto, `${label}: percorso Veneto assente`);

  await lombardia.hover();
  await page.waitForFunction(
    (selector) => Boolean(document.querySelector(`${selector} path[data-hovered="true"]`)),
    { timeout: 2_000 },
    mapSelector,
  );
  const previewName = await page.$eval(detailSelector, (element) => element.textContent?.trim());
  assert.equal(previewName, "Lombardia", `${label}: hover non aggiorna l’anteprima`);

  const hoveredOutline = await page.$eval(mapSelector, (map) => {
    const outlines = [...map.querySelectorAll('path[aria-hidden="true"]')];
    return {
      outlineCount: outlines.length,
      overlayStroke: outlines.map((outline) => getComputedStyle(outline).stroke),
      overlayPointerEvents: outlines.map((outline) => getComputedStyle(outline).pointerEvents),
    };
  });
  assert.ok(
    hoveredOutline.outlineCount >= 1 && hoveredOutline.outlineCount <= 2,
    `${label}: numero inatteso di layer di contorno (${hoveredOutline.outlineCount})`,
  );
  assert.ok(
    hoveredOutline.overlayStroke.every((stroke) => stroke !== "none"),
    `${label}: contorno overlay non visibile`,
  );
  assert.ok(
    hoveredOutline.overlayPointerEvents.every((value) => value === "none"),
    `${label}: il contorno overlay intercetta il puntatore`,
  );

  await lombardia.click();
  await page.waitForFunction(
    () => document.querySelector('[data-region-detail="true"] b')?.textContent?.trim() === "Lombardia",
    { timeout: 2_000 },
  );
  const fixedName = await page.$eval(detailSelector, (element) => element.textContent?.trim());

  await veneto.hover();
  await page.waitForFunction(
    (selector) => Boolean(document.querySelector(`${selector} path[data-hovered="true"]`)),
    { timeout: 2_000 },
    mapSelector,
  );
  const afterHoverName = await page.$eval(detailSelector, (element) => element.textContent?.trim());
  assert.equal(
    afterHoverName,
    fixedName,
    `${label}: l’hover sovrascrive la regione fissata con un clic`,
  );

  await veneto.click();
  await page.waitForFunction(
    () => document.querySelector('[data-region-detail="true"] b')?.textContent?.trim() === "Veneto",
    { timeout: 2_000 },
  );
  const switchedName = await page.$eval(detailSelector, (element) => element.textContent?.trim());
  assert.equal(switchedName, "Veneto", `${label}: il clic non cambia la selezione fissata`);

  await lombardia.dispose();
  await veneto.dispose();
  for (const path of regionPaths) await path.dispose();
}

async function openHeaderSearch(page) {
  if (page.viewport().width < 1100) {
    await page.waitForSelector('.header-search-trigger', { visible: true });
    if (await page.$eval('.header-search-trigger', (button) => button.getAttribute('aria-expanded')) !== 'true') await page.click('.header-search-trigger');
    await page.waitForSelector('#global-site-search', { visible: true });
  }
}

async function assertSpendingComposition(page, label, width) {
  const selector = '[data-composition-state="ready"]';
  await page.waitForSelector(selector);
  const state = await page.$eval(selector, (root, viewportWidth) => {
    const visual = root.querySelector('[aria-label^="Composizione di"]');
    const map = document.querySelector('[data-region-map="true"]');
    const municipalityHeading = [...document.querySelectorAll("h2")].find((heading) =>
      heading.textContent?.includes("Comuni con più pagamenti per abitante"),
    );
    return {
      legendButtons: root.querySelectorAll("ol button").length,
      visualDisplay: visual ? getComputedStyle(visual).display : null,
      visualHeight: visual?.getBoundingClientRect().height ?? 0,
      hasMetadata: /Quote sul totale dei pagamenti SIOPE.*Fonte acquisita/s.test(root.textContent ?? ""),
      compositionBeforeMap: Boolean(map && (root.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING)),
      hasMunicipalityRanking: Boolean(municipalityHeading),
      // Prefer visual order: independent desktop rails may put the ranking
      // earlier in the DOM while the map still appears first on screen.
      mapBeforeMunicipalities: Boolean(
        map &&
          municipalityHeading &&
          map.getBoundingClientRect().top <= municipalityHeading.getBoundingClientRect().top + 1
      ),
      viewportWidth,
    };
  }, width);
  assert.equal(state.legendButtons, 5, `${label}: macro-voci inattese`);
  assert.equal(state.hasMetadata, true, `${label}: periodo/perimetro/fonte non vicini`);
  assert.equal(state.compositionBeforeMap, true, `${label}: composizione prima della mappa nel DOM`);
  if (state.hasMunicipalityRanking) {
    assert.equal(state.mapBeforeMunicipalities, true, `${label}: classifica Comuni anticipa la mappa`);
  }
  assert.notEqual(state.visualDisplay, "none", `${label}: composizione visibile anche su mobile`);
  assert.ok(state.visualHeight >= 250, `${label}: geometria composizione non riservata`);

  const firstLegendButton = `${selector} ol button`;
  await page.focus(firstLegendButton);
  await page.waitForSelector(`${selector} [role="tooltip"]`, { visible: true });
  const describedBy = await page.$eval(firstLegendButton, (button) => button.getAttribute("aria-describedby"));
  assert.ok(describedBy, `${label}: tooltip non collegato al controllo`);
  await page.keyboard.press("Escape");
  await page.waitForFunction((rootSelector) => !document.querySelector(`${rootSelector} [role="tooltip"]`), {}, selector);

  await page.click(`${selector} details summary`);
  const rows = await page.$$eval(`${selector} details tbody tr`, (items) => items.length);
  assert.equal(rows, 6, `${label}: tabella equivalente incompleta`);
}

async function assertTableKeyboardScroll(page, label) {
  // The SSR table is visible before its keyboard-handler bundle has loaded.
  // Wait for that load here, then keep the native keyboard assertions intact.
  await page.waitForNetworkIdle({ idleTime: 250, timeout: 10_000 });
  await page.waitForSelector(TABLE_REGION, { visible: true });
  const compact = await page.$eval(TABLE_REGION, (region) => ({
    fits: region.scrollWidth <= region.clientWidth + 1,
    headings: [...region.querySelectorAll("thead th")]
      .filter((cell) => cell.getClientRects().length)
      .map((cell) => cell.textContent.trim()),
  }));
  assert.ok(compact.fits, `${label}: importi fuori dalla vista compatta`);
  assert.deepEqual(compact.headings, ["Territorio", "Reddito complessivo", "Imposta netta dichiarata"]);
  await page.focus("#irpef-columns");
  await page.keyboard.press("Space");
  const tableState = await page.$eval(TABLE_REGION, (region) => ({
    clientWidth: region.clientWidth,
    hasTable: Boolean(region.querySelector("table")),
    scrollWidth: region.scrollWidth,
    tabIndex: region.tabIndex,
  }));
  assert.equal(tableState.hasTable, true, `${label}: tabella assente`);
  assert.equal(tableState.tabIndex, 0, `${label}: regione tabella non raggiungibile da tastiera`);
  assert.ok(
    tableState.scrollWidth > tableState.clientWidth,
    `${label}: la tabella non espone lo scroll orizzontale atteso`,
  );

  await page.$eval(TABLE_REGION, (region) => region.scrollTo({ left: 0, behavior: "auto" }));
  await page.focus(TABLE_REGION);
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(
    (selector) => document.querySelector(selector)?.scrollLeft > 0,
    { timeout: 2_000 },
    TABLE_REGION,
  );

  await page.keyboard.press("End");
  await page.waitForFunction(
    (selector) => {
      const region = document.querySelector(selector);
      return region && region.scrollLeft >= region.scrollWidth - region.clientWidth - 1;
    },
    { timeout: 2_000 },
    TABLE_REGION,
  );

  await page.keyboard.press("Home");
  await page.waitForFunction(
    (selector) => document.querySelector(selector)?.scrollLeft === 0,
    { timeout: 2_000 },
    TABLE_REGION,
  );
}

async function assertHealthSpendingTables(page, label) {
  const beds = await page.$eval("#posti-letto", (section) => section.innerText);
  assertTextMatches(beds, /212\.768 posti letto/, label);
  assertTextMatches(beds, /1° gennaio 2023/, label);
  assertTextMatches(beds, /riferiscono invece al 2024/, label);
  assertTextMatches(beds, /IODL 2\.0/, label);
  assert.equal(await page.$eval("#posti-letto details", (details) => details.open), false);
  await page.focus("#posti-letto summary");
  await page.keyboard.press("Enter");
  assert.equal(await page.$eval("#posti-letto details", (details) => details.open), true);
  assert.equal(await page.$$eval("#posti-letto tbody tr", (rows) => rows.length), 21);
  const tableText = await page.$eval("#posti-letto table", (table) => table.innerText);
  assertTextMatches(tableText, /Bolzano/, label);
  assertTextMatches(tableText, /Trento/, label);
  assert.doesNotMatch(tableText, /€/);
  assert.ok(await page.$('#posti-letto a[href="/dati/salute-posti-letto-2023"]'));
  await page.focus('[data-testid="health-annual"] summary');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector('[data-testid="health-annual"]').open);
  const selector = '[role="region"].table-scroll';
  const tableStates = await page.$$eval(selector, (regions) =>
    regions.map((region) => ({
      clientWidth: region.clientWidth,
      hasTable: Boolean(region.querySelector("table")),
      scrollWidth: region.scrollWidth,
      tabIndex: region.tabIndex,
    })),
  );

  assert.equal(tableStates.length, 5, `${label}: sono attese le quattro tabelle SSN e la serie COFOG`);
  for (const [index, state] of tableStates.entries()) {
    assert.equal(state.hasTable, true, `${label}: tabella ${index + 1} assente`);
    assert.equal(state.tabIndex, 0, `${label}: tabella ${index + 1} non raggiungibile da tastiera`);
  }

  for (const index of tableStates.keys()) {
    if (tableStates[index].scrollWidth <= tableStates[index].clientWidth) continue;
    await page.$$eval(selector, (regions, selectedIndex) => {
      const region = regions[selectedIndex];
      region.scrollTo({ left: 0, behavior: "auto" });
      region.focus();
    }, index);
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(
      (tableSelector, selectedIndex) =>
        document.querySelectorAll(tableSelector)[selectedIndex]?.scrollLeft > 0,
      { timeout: 2_000 },
      selector,
      index,
    );
  }
}

async function bodyText(page) {
  return page.$eval("body", (body) => body.innerText);
}

async function assertGovernmentChartKeyboard(page, label) {
  const selector = '[data-slide-id] svg[role="img"][tabindex="0"]';
  const chart = await page.$(selector);
  assert.ok(chart, `${label}: grafico navigabile da tastiera assente`);
  await page.$eval(selector, (element) => element.focus());
  assert.equal(
    await page.$eval(selector, (element) => document.activeElement === element),
    true,
    `${label}: il grafico non riceve il focus`,
  );
  const currentPeriod = await page.$eval('[data-slide-id] [role="status"] strong', (element) => element.textContent);
  await page.keyboard.press("ArrowLeft");
  const previousPeriod = await page.$eval('[data-slide-id] [role="status"] strong', (element) => element.textContent);
  assert.notEqual(previousPeriod, currentPeriod, `${label}: freccia sinistra non cambia il periodo letto`);
}

function assertTextMatches(text, pattern, label) {
  assert.ok(pattern.test(text), `${label}: testo atteso ${pattern} assente`);
}

async function activeLevel(page) {
  return page.$eval(ACTIVE_LEVEL, (link) => link.textContent?.trim());
}

async function stubSuccessfulHeaderSearch(page) {
  await page.setRequestInterception(true);
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/search") {
      void request.respond({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          query: "Roma",
          groups: [{
            type: "ente",
            label: "Enti",
            results: [{
              id: "entity:c_h501",
              href: "/enti/c_h501",
              title: "Roma Capitale",
              context: "Registro IPA",
              type: "ente",
              description: "Comune · c_h501",
              match: { reason: "entity", label: "Nome dell'ente" },
              score: 1900,
            }],
          }],
          total: 1,
          hasMore: false,
          staticTotal: 0,
          entityTotal: 1,
          entitiesAvailable: true,
        }),
      });
    } else {
      void request.continue();
    }
  });
}

async function runScenario(browser, {
  expectedFailure = () => false,
  label,
  mediaFeatures,
  pathname,
  themeValidation = false,
  touch = false,
  validate,
  width,
}) {
  const started = performance.now();
  const requestedUrl = new URL(pathname, baseUrl).toString();
  const page = await createPage(browser, { width });
  const { assertNoErrors, diagnostics } = installDiagnostics(page, { label, baseUrl });
  let thrown;

  try {
    if (touch) {
      await page.setViewport({
        width,
        height: 900,
        deviceScaleFactor: 1,
        hasTouch: true,
        isMobile: true,
      });
    }
    if (mediaFeatures) {
      await page.emulateMediaFeatures([
        { name: "prefers-color-scheme", value: process.env.DVNS_COLOR_SCHEME ?? "light" },
        ...mediaFeatures,
      ]);
    }
    await navigate(page, { url: requestedUrl, label });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), process.env.DVNS_COLOR_SCHEME ?? "light", `${label}: tema inatteso`);
    await assertResponsiveShell(page, label, width);
    if (coreMode === "full" || themeValidation) {
      await validate(page);
    }
    await assertNoErrors(expectedFailure);
  } catch (error) {
    thrown = error;
    await saveFailureArtifacts(page, {
      suite: "core",
      scenarioId: scenarioIdFromLabel(label),
      label,
      requestedUrl,
      finalUrl: page.url(),
      viewport: { width },
      diagnostics: diagnostics(),
    });
  } finally {
    await page.close().catch(() => {});
    const durationMs = Math.round(performance.now() - started);
    const validation = coreMode === "full" || themeValidation ? "full" : "theme";
    scenarioTimings.push({ label, durationMs, ok: !thrown, validation });
    console.log(`[${thrown ? "fail" : "ok"}] Browser core: ${label} (${validation}, ${(durationMs / 1000).toFixed(2)}s)`);
  }

  if (thrown) throw thrown;
}

await waitForServer(baseUrl);

const debtApiResponse = await fetch(new URL("/api/debito", baseUrl));
assert.equal(debtApiResponse.status, 200, "Debito API: risposta iniziale non valida");
const debtApi = await debtApiResponse.json();
const debtSourceMillions = new Intl.NumberFormat("it-IT", {
  maximumFractionDigits: 3,
  useGrouping: "always",
}).format(debtApi.stock.totalCents / 100_000_000);
const debtReferenceDate = new Intl.DateTimeFormat("it-IT", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Rome",
}).format(new Date(debtApi.stock.referenceDate));

let browser;
const completed = [];
const scenarioTimings = [];

try {
  browser = await launchBrowser();

  for (const width of [320, 390, 1440]) {
    const label = `Striscia degli studi in home ${width}px`;
    await runScenario(browser, { label, pathname: "/", width, validate: inspectHomeStudiesRail });
    completed.push(label);
  }

  for (const width of [320, 375, 390, 768, 1024, 1280, 1600]) {
    const label = `Palette istituzionale ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/spese/panoramica",
      width,
      themeValidation: true,
      touch: width === 390,
      validate: async (page) => {
        await inspectInstitutionalPalette(page, { label, width });
        await inspectHomeCompositionSpacing(page, { width });
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Pagella governi ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/governi",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        assertTextMatches(text, /Pagella politico-economica/i, label);
        assertTextMatches(text, /Meloni I/i, label);
        assertTextMatches(text, /Eurostat/i, label);
        assert.equal(
          await page.$eval("body", (element) => getComputedStyle(element).fontFamily.includes("Geist")),
          true,
          `${label}: Geist non è applicato`,
        );

        const indicatorButton = await page.$('main button[aria-pressed="false"]');
        assert.ok(indicatorButton, `${label}: selettore indicatori assente`);
        assert.ok(
          await indicatorButton.evaluate((element) => element.getBoundingClientRect().height >= 44),
          `${label}: selettore indicatori sotto i 44px`,
        );
        await indicatorButton.click();
        await assertGovernmentChartKeyboard(page, label);

        // Puppeteer's locator scrolls the link to the top edge, under the sticky header and
        // clicks the header instead (scroll-padding does not apply to its
        // scroll). A reader sees the link where it is: centre it, check nothing covers it, click it.
        const indexLink = 'main nav[aria-label="Approfondimenti della pagella"] a[href="#dati-e-fonti"]';
        await page.$eval(indexLink, (link) => link.scrollIntoView({ block: "center", behavior: "instant" }));
        assert.equal(
          await page.$eval(indexLink, (link) => {
            const rect = link.getBoundingClientRect();
            return link.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
          }),
          true,
          `${label}: il link «Scarica i dati» dell'indice è coperto`,
        );
        await page.click(indexLink);
        await page.waitForFunction(() => window.location.hash === "#dati-e-fonti");
        assert.equal(new URL(page.url()).hash, "#dati-e-fonti", `${label}: il collegamento Scarica i dati non aggiorna l'URL`);
        const downloadsPanel = await page.$("section#dati-e-fonti");
        assert.ok(downloadsPanel, `${label}: sezione Scarica i dati non raggiungibile`);
        const primaryDownloads = await page.$$eval(
          'section#dati-e-fonti > ul a[href^="/api/governi/dati/"]',
          (links) => links.map((link) => ({
            href: link.getAttribute("href"),
            height: link.getBoundingClientRect().height,
          })),
        );
        assert.deepEqual(
          primaryDownloads.map((download) => download.href),
          ["/api/governi/dati/score-data", "/api/governi/dati/page-data"],
          `${label}: i due download principali non sono immediatamente visibili`,
        );
        assert.ok(
          primaryDownloads.every((download) => download.height >= 44),
          `${label}: un download principale ha un target inferiore a 44px`,
        );
        const technicalDownloads = await downloadsPanel.$("details");
        assert.ok(technicalDownloads, `${label}: sezione dei file tecnici assente`);
        assert.equal(
          await technicalDownloads.evaluate((element) => element.hasAttribute("open")),
          false,
          `${label}: i file tecnici devono partire chiusi`,
        );
        await technicalDownloads.$eval("summary", (summary) => summary.click());
        const directDownloads = await page.$$eval(
          'a[href^="/api/governi/dati/"]',
          (links) => links.map((link) => ({
            href: link.getAttribute("href"),
            filename: link.getAttribute("download"),
            height: link.getBoundingClientRect().height,
          })),
        );
        assert.deepEqual(
          directDownloads.map((download) => download.href),
          [
            "/api/governi/dati/score-data",
            "/api/governi/dati/page-data",
            "/api/governi/dati/methodology",
            "/api/governi/dati/chronology",
            "/api/governi/dati/score-provenance",
            "/api/governi/dati/page-provenance",
          ],
          `${label}: elenco dei download diretti divergente`,
        );
        assert.ok(
          directDownloads.every((download) => download.filename),
          `${label}: un download diretto non dichiara il nome file`,
        );
        assert.ok(
          directDownloads.every((download) => download.height >= 44),
          `${label}: un download diretto ha un target inferiore a 44px`,
        );
        await page.focus('a[href="/api/governi/dati/score-data"]');
        assert.equal(
          await page.evaluate(() => document.activeElement?.getAttribute("href")),
          "/api/governi/dati/score-data",
          `${label}: il primo download diretto non riceve il focus`,
        );
        const downloadLink = await page.$('a[href="/api/governi/dati"]');
        assert.ok(downloadLink, `${label}: indice tecnico dei download assente`);
        assert.equal(
          await downloadLink.evaluate((element) => element.textContent?.trim()),
          "Indice tecnico dei download",
          `${label}: testo del link al manifest divergente`,
        );
        await downloadLink.evaluate((element) => element.focus());
        assert.equal(
          await page.evaluate(() => document.activeElement?.getAttribute("href")),
          "/api/governi/dati",
          `${label}: il link download non riceve il focus`,
        );

        await page.evaluate(() => {
          const summary = [...document.querySelectorAll("summary")].find(
            (candidate) => candidate.textContent?.trim() === "Apri la tabella equivalente",
          );
          summary?.click();
        });
        assert.equal(
          await page.$eval("details[open]", (details) => Boolean(details.querySelector("table"))),
          true,
          `${label}: i dati del grafico non sono consultabili in tabella`,
        );
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Confronto OpenCivitas ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/territori/confronto?ordine=per-km2",
      width,
      validate: async (page) => {
        const table = 'section[aria-labelledby="results-title"] table';
        await page.evaluate(() => document.fonts.ready);
        const rows = await page.$$eval(`${table} tbody tr`, (items) => items.map((row) => ({
          visible: [...row.cells].every((cell) => cell.getBoundingClientRect().right <= document.documentElement.clientWidth + 1),
          labels: [...row.querySelectorAll("td span")].filter((span) => span.offsetWidth > 0)
            .map((span) => span.textContent),
        })));
        assert.ok(rows.length > 0 && rows.every((row) => row.visible), `${label}: importi fuori schermo`);
        if (width === 390) {
          const headers = await page.$$eval(`${table} thead th`, (items) => items.slice(1).map((cell) => cell.textContent));
          assert.ok(headers.includes("Differenza per km²"));
          for (const row of rows) assert.deepEqual(row.labels, headers, `${label}: unità mancanti`);
        }
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Confronto governi ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/governi/confronta",
      width,
      validate: async (page) => {
        await page.evaluate(() => document.fonts.ready);
        const axes = await page.$$eval('main article svg[role="img"]', (plots) => plots.map((plot) => {
          const bounds = plot.getBoundingClientRect();
          const dates = [...plot.querySelectorAll(":scope > text")];
          return {
            count: dates.length,
            clipped: [...plot.querySelectorAll("text")].some((tick) => {
              const rect = tick.getBoundingClientRect();
              return rect.left < bounds.left - 1 || rect.right > bounds.right + 1;
            }),
            overlap: dates.some((tick, index) => index > 0 &&
              dates[index - 1].getBoundingClientRect().right >= tick.getBoundingClientRect().left),
          };
        }));
        assert.ok(axes.length > 0, `${label}: grafico assente`);
        for (const axis of axes) {
          assert.ok(axis.count >= 2 && !axis.clipped && !axis.overlap, `${label}: assi illeggibili ${JSON.stringify(axis)}`);
        }
        const summary = "main article details summary";
        await page.focus(summary);
        await page.keyboard.press("Enter");
        await page.waitForSelector("main article details[open] table", { visible: true });
        await assertResponsiveShell(page, `${label} con tabella aperta`, width);
        await page.select('select[name="sinistra"]', "prodi-i");
        await page.select('select[name="destra"]', "meloni-i");
        await Promise.all([
          page.waitForNavigation({ waitUntil: "domcontentloaded" }),
          page.click('main button[type="submit"]'),
        ]);
        assert.equal(new URL(page.url()).searchParams.get("sinistra"), "prodi-i");
        assert.equal(new URL(page.url()).searchParams.get("destra"), "meloni-i");
        const text = await bodyText(page);
        assertTextMatches(text, /Prodi I/i, label);
        assertTextMatches(text, /Meloni I/i, label);
        assert.equal(
          await page.$("[data-higher-result]"),
          null,
          `${label}: evidenza da vincitore ancora presente`,
        );
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Indennità deputati e salari ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/parlamento/indennita",
      width,
      validate: async (page) => {
        assert.equal(
          await page.$eval("main h1", (element) => element.textContent?.trim()),
          "Indennità dei deputati e salari degli italiani, dal 2005 al 2025",
          `${label}: H1 assente`,
        );
        // Intl puts a no-break space before the euro sign.
        const stats = await page.$$eval("main .stat-strip dd", (items) => items.map((item) => item.textContent?.replace(/\u00a0/g, " ").trim()));
        assert.deepEqual(stats, ["10.435 €", "−0,4%", "−41,4%", "+43,3%"], `${label}: valori di sintesi inattesi`);
        const mainText = await page.$eval("main", (element) => element.innerText);
        assertTextMatches(mainText, /non è la busta paga/i, label);
        assert.doesNotMatch(mainText, /\b(ranking|vincitor[ei]|classifica)\b/i, `${label}: linguaggio da classifica`);

        // Real terms are the default view; nominal is one keypress away.
        await page.waitForSelector('[data-chart-mode="real"] svg');
        assert.match(
          await page.$eval('[data-chart-mode="real"]', (element) => element.getAttribute("aria-label") ?? ""),
          /al netto dei prezzi/i,
          `${label}: descrizione del grafico reale assente`,
        );
        const nominalButton = await page.$('[role="group"][aria-label="Valori del grafico"] button[aria-pressed="false"]');
        assert.ok(nominalButton, `${label}: pulsante "Valori nominali" assente`);
        assert.ok(
          await nominalButton.evaluate((element) => element.getBoundingClientRect().height >= 44),
          `${label}: pulsante del grafico sotto i 44px`,
        );
        await nominalButton.focus();
        await page.keyboard.press("Enter");
        await page.waitForSelector('[data-chart-mode="nominal"] svg');
        assert.match(
          await page.$eval("details.chart-data caption", (element) => element.textContent ?? ""),
          /Indici nominali/i,
          `${label}: tabella del grafico non aggiornata`,
        );

        assert.equal(
          await page.$$eval('[data-step="indennita-parlamentare-lordo"]', (rows) => rows.length),
          4,
          `${label}: gradini dell'indennità incompleti`,
        );
        assert.ok(
          await page.$$eval('[data-component] td', (cells) => cells.some((cell) => cell.textContent?.includes("Trattenuta"))),
          `${label}: trattenute non distinte`,
        );
        const sources = await page.$$eval("[data-source] a", (links) => links.map((link) => link.getAttribute("href") ?? ""));
        assert.equal(sources.length, 6, `${label}: fonti incomplete`);
        assert.ok(sources.every((href) => href.startsWith("https://")), `${label}: fonte senza https`);

        // Public tops: comparable series from 2010, three groups, real terms first, no euro amounts side by side.
        const tops = 'section[data-section="vertici"]';
        assert.equal(
          await page.$eval(`${tops} h2`, (element) => element.textContent?.trim()),
          "Indennità e vertici pubblici, dal 2010 al 2024",
          `${label}: titolo della sezione sui vertici inatteso`,
        );
        await page.waitForSelector(`${tops} [data-chart-mode="real"] svg`);
        const topsSummary = await page.$eval(`${tops} [data-chart-mode="real"]`, (element) => element.getAttribute("aria-label") ?? "");
        for (const group of [/al netto dei prezzi/, /magistrature e Avvocatura dello Stato/i, /carriera prefettizia/i, /carriera diplomatica/i]) {
          assert.match(topsSummary, group, `${label}: descrizione del grafico sui vertici incompleta`);
        }
        assert.equal(await page.$$eval(`${tops} .recharts-legend-item`, (items) => items.length), 4, `${label}: legenda dei vertici incompleta`);
        const topsNominal = await page.$(`${tops} [role="group"] button[aria-pressed="false"]`);
        await topsNominal.focus();
        await page.keyboard.press("Enter");
        await page.waitForSelector(`${tops} [data-chart-mode="nominal"] svg`);
        assert.equal(
          (await page.$eval(`${tops} details.chart-data caption`, (element) => element.textContent ?? "")).trim(),
          "Indici nominali, 2010 = 100",
          `${label}: tabella dei vertici non aggiornata`,
        );
        const topsText = await page.$eval(tops, (element) => element.innerText);
        assertTextMatches(topsText, /base 2010/, label);
        assertTextMatches(topsText, /2009-2010/, label);
        assertTextMatches(topsText, /indennit[aà] integrativa speciale/i, label);
        assertTextMatches(topsText, /servizio all.estero/, label);
        assertTextMatches(topsText, /poco confrontabili/, label);
        assert.doesNotMatch(topsText, /€/, `${label}: importi in euro affiancati nella sezione sui vertici`);
        const method = await page.$eval(`${tops} a.link-external`, (link) => link.getAttribute("href") ?? "");
        assert.match(method, /^https:\/\/contoannuale\.rgs\.mef\.gov\.it\//, `${label}: nota metodologica RGS assente`);
        assert.ok(
          await page.$eval(`${tops} figure`, (figure) => figure.getBoundingClientRect().right <= document.documentElement.clientWidth + 1),
          `${label}: il grafico dei vertici esce dalla pagina`,
        );

        const regionFits = await page.$eval("section[aria-labelledby=\"gradini\"] [role=\"region\"]", (region) => region.getBoundingClientRect().right <= document.documentElement.clientWidth + 1);
        assert.ok(regionFits, `${label}: la tabella esce dalla pagina invece di scorrere`);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Parlamento verso indennità ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/parlamento",
      width,
      validate: async (page) => {
        await Promise.all([
          page.waitForNavigation({ waitUntil: "domcontentloaded" }),
          page.click('main .page-intro a[href="/parlamento/indennita"]'),
        ]);
        assert.equal(new URL(page.url()).pathname, "/parlamento/indennita", `${label}: link alla pagina dell'indennità errato`);
      },
    });
    completed.push(label);
  }

  for (const width of [390]) {
    const label = `Comune: distanza dalla mediana ${width}px`;
    await runScenario(browser, {
      label,
      // The Comune dossier is immersive (no site header): start from a section page.
      pathname: "/territori",
      width,
      validate: async (page) => {
        await page.goto(new URL("/comuni?ente=c_f205", page.url()).href, { waitUntil: "networkidle0" });
        // Indices read like every other number on the site (decimal comma), and the radar
        // names stay legible once the drawing shrinks on a phone.
        const indices = await page.$$eval('#comuni-distanza [class*="statusText"]', (items) => items.map((item) => item.textContent ?? ""));
        assert.ok(indices.length > 0, `${label}: indici assenti`);
        assert.deepEqual(indices.filter((text) => /\d\.\d/.test(text)), [], `${label}: indice con il punto decimale`);
        const smallest = await page.$$eval('[class*="radarAxisLabel"] strong', (items) => Math.min(...items.map((item) => item.getBoundingClientRect().height)));
        assert.ok(smallest >= 12, `${label}: nomi del radar alti ${smallest.toFixed(1)}px`);
        const cut = await page.$$eval('[class*="radarAxisLabel"]', (items) => items.filter((item) => item.scrollWidth > item.clientWidth + 1).map((item) => item.textContent?.trim()));
        assert.deepEqual(cut, [], `${label}: etichette del radar tagliate`);
      },
    });
    completed.push(label);
  }

  for (const width of [390]) {
    const label = `Pagella dei governi ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/governi",
      width,
      validate: async (page) => {
        // The same page header as every other route: eyebrow and H1 outside the scorecard card.
        const header = await page.$eval("main .page-intro", (intro) => ({ h1: intro.querySelector("h1")?.textContent?.trim(), inCard: Boolean(intro.closest('[class*="hero"]')) }));
        assert.ok(header.h1, `${label}: H1 assente nella testata`);
        assert.equal(header.inCard, false, `${label}: H1 dentro la card`);
        await page.waitForSelector('[class*="chartAxisLabel"]');
        const smallest = await page.$$eval('[class*="chartAxisLabel"]', (items) => Math.min(...items.filter((item) => item.getBoundingClientRect().height > 0).map((item) => item.getBoundingClientRect().height)));
        assert.ok(smallest >= 10, `${label}: etichette degli assi alte ${smallest.toFixed(1)}px`);
        // Tick labels stay whole: none is clipped by the chart box or its card.
        const clipped = await page.$$eval('[class*="chartAxisLabel"]', (items) => items.filter((item) => {
          const box = item.getBoundingClientRect();
          // Any clipping ancestor counts, not only the card.
          let card = item.parentElement;
          while (card && card !== document.body && getComputedStyle(card).overflow === "visible") card = card.parentElement;
          card ??= document.body;
          const frame = card.getBoundingClientRect();
          return box.width > 0 && (box.left < frame.left - 1 || box.right > frame.right + 1);
        }).map((item) => item.textContent));
        assert.deepEqual(clipped, [], `${label}: etichette degli assi tagliate`);
        // Chart pages are named on phones too, each a 44px target.
        const indicators = await page.$$eval('[class*="carouselIndicators"] button', (items) => items.map((item) => ({ text: item.textContent?.trim() ?? "", height: item.getBoundingClientRect().height })));
        assert.ok(indicators.length > 0 && indicators.every((item) => item.text.length > 1 && item.height >= 44), `${label}: selettori dei grafici ${JSON.stringify(indicators.slice(0, 3))}`);
      },
    });
    completed.push(label);
  }

  for (const width of [1280]) {
    const label = `Eyebrow uguali tra le pagine ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/dati",
      width,
      validate: async (page) => {
        // The label above the page title looks and sits the same on every route.
        const measure = () => page.evaluate(() => {
          const title = document.querySelector("main h1");
          const eyebrow = title?.previousElementSibling;
          if (!eyebrow) return null;
          const style = getComputedStyle(eyebrow);
          return { size: style.fontSize, weight: style.fontWeight, color: style.color, caps: style.textTransform, gap: Math.round(title.getBoundingClientRect().top - eyebrow.getBoundingClientRect().bottom) };
        });
        const seen = { "/dati": await measure() };
        for (const path of ["/debito", "/economia", "/appalti", "/pnrr", "/studi", "/governi", "/controlli", "/spese/panoramica", "/imprese", "/manovra"]) {
          await page.goto(new URL(path, page.url()).href, { waitUntil: "domcontentloaded" });
          seen[path] = await measure();
        }
        const reference = seen["/debito"];
        assert.ok(reference, `${label}: eyebrow di riferimento assente`);
        for (const [path, value] of Object.entries(seen)) {
          assert.deepEqual(value, reference, `${label}: ${path} diverso da /debito ${JSON.stringify(seen)}`);
        }
      },
    });
    completed.push(label);
  }

  for (const width of [390]) {
    const label = `Traccia mobile senza collisioni ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/pnrr",
      width,
      validate: async (page) => {
        // The section crumb never runs into the separator of the page picker.
        for (const path of ["/pnrr", "/confronti"]) {
          if (path !== "/pnrr") await page.goto(new URL(path, page.url()).href, { waitUntil: "domcontentloaded" });
          const gap = await page.evaluate(() => {
            const crumb = document.querySelector('[class*="crumbTruncate"]');
            const separator = document.querySelector('[class*="pickerNav"] [class*="trailSeparator"]');
            const nav = crumb?.closest("nav");
            if (!crumb || !separator || !nav) return null;
            return { toSeparator: Math.round(separator.getBoundingClientRect().left - crumb.getBoundingClientRect().right), spill: Math.round(crumb.getBoundingClientRect().right - nav.getBoundingClientRect().right) };
          });
          assert.ok(gap, `${label}: traccia assente su ${path}`);
          assert.ok(gap.toSeparator >= 4 && gap.spill <= 0, `${label}: ${path} ${JSON.stringify(gap)}`);
        }
      },
    });
    completed.push(label);
  }

  for (const width of [1280]) {
    const label = `Controlli: badge allineati ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/controlli",
      width,
      validate: async (page) => {
        // Every signal card puts its tone badge below the area line, and no badge covers a title.
        const layout = await page.evaluate(() => ({
          cards: [...document.querySelectorAll('[class*="signalMeta"]')].map((meta) => {
            const [area, badge] = meta.children;
            return area && badge ? Math.round(badge.getBoundingClientRect().top - area.getBoundingClientRect().bottom) : null;
          }),
          screening: (() => {
            const badge = document.querySelector('[class*="derivedBadge"]');
            const title = document.getElementById("municipal-screening-title");
            return badge && title ? Math.round(title.getBoundingClientRect().top - badge.getBoundingClientRect().bottom) : null;
          })(),
        }));
        assert.ok(layout.cards.length > 0 && layout.cards.every((gap) => gap !== null && gap >= 0), `${label}: badge fuori posizione ${JSON.stringify(layout.cards)}`);
        if (layout.screening !== null) assert.ok(layout.screening >= 4, `${label}: badge sovrapposto al titolo (${layout.screening}px)`);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Fine sezione ${width}px`;
    await runScenario(browser, {
      label,
      // The scenario ends on the atlas: its lazy data requests are cancelled when the page
      // closes. A cancelled request is not a page error; a failed one still is.
      // Official portraits are proxied live from Camera/Senato: when the upstream is not
      // reachable from the runner the proxy answers its documented soft-miss 404 and the
      // atlas shows a monogram. This scenario checks the section block, not portraits, so
      // only that 404 is tolerated; a 5xx or any other error still fails.
      expectedFailure: (failure) =>
        (/net::ERR_ABORTED/u.test(failure) && /\/api\/politici\//u.test(failure))
        || /^(?:HTTP 404: \S+\/politici\/foto\/[\w-]+|console\.error: Failed to load resource: the server responded with a status of 404 \(Not Found\) \(\S+\/politici\/foto\/[\w-]+:\d+\))$/u.test(failure),
      pathname: "/debito",
      width,
      validate: async (page) => {
        // Every section page ends with the same block: sibling pages, then the other sections.
        const block = await page.$eval("[data-section-continue]", (nav) => ({
          title: nav.querySelector("h2")?.textContent?.trim(),
          hrefs: [...nav.querySelectorAll("ul a")].map((link) => link.getAttribute("href")),
          short: [...nav.querySelectorAll("a")].filter((link) => link.getBoundingClientRect().height < 44).length,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          afterMain: Boolean(document.querySelector("main")?.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING),
        }));
        assert.equal(block.title, "Altro in Soldi", `${label}: titolo del blocco`);
        assert.ok(block.hrefs.includes("/spese/panoramica"), `${label}: manca una pagina della sezione`);
        assert.ok(!block.hrefs.includes("/debito"), `${label}: la pagina corrente è riproposta`);
        assert.ok(block.hrefs.includes("/economia"), `${label}: mancano le altre sezioni`);
        assert.equal(block.short, 0, `${label}: link sotto i 44px`);
        assert.ok(block.overflow <= 1, `${label}: overflow orizzontale ${block.overflow}px`);
        assert.ok(block.afterMain, `${label}: il blocco precede il contenuto`);
        await Promise.all([
          page.waitForNavigation({ waitUntil: "domcontentloaded" }),
          page.click('[data-section-continue] a[href="/spese/panoramica"]'),
        ]);
        assert.equal(new URL(page.url()).pathname, "/spese/panoramica", `${label}: link non navigabile`);
        await page.waitForSelector("[data-section-continue]");
        assert.ok(!(await page.$('[data-section-continue] a[href="/spese/panoramica"]')), `${label}: la nuova pagina corrente è riproposta`);
        // Not networkidle0: the atlas request the 390px page left in flight holds Chromium's
        // cache lock, so the same request here stays pending ~28 s.
        for (const path of ["/", "/politici"]) {
          await page.goto(new URL(path, page.url()).href, { waitUntil: "load" });
          assert.equal(await page.$("[data-section-continue]"), null, `${label}: blocco presente su ${path}`);
        }
        // The atlas keeps a way back to the site at every width, like the Comuni bar.
        // The bar lays out after hydration: at "load" the link can still measure 0×0.
        await page.waitForFunction(() => {
          const link = document.querySelector('a[aria-label="Torna al sito DoveVannoINostriSoldi"]');
          return link ? link.getBoundingClientRect().height >= 44 : false;
        }, { timeout: 5_000 }).catch(() => {});
        const back = await page.$eval('a[aria-label="Torna al sito DoveVannoINostriSoldi"]', (link) => {
          const box = link.getBoundingClientRect();
          return { visible: box.width > 0 && getComputedStyle(link).display !== "none", height: box.height };
        });
        assert.ok(back.visible && back.height >= 44, `${label}: ritorno al sito dall'atlante ${JSON.stringify(back)}`);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Domande sui governi ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/governi/domande",
      width,
      validate: async (page) => {
        assert.equal(
          await page.$eval("main h1", (element) => element.textContent?.trim()),
          "Domande frequenti dal dibattito",
          `${label}: H1 assente`,
        );
        const text = await bodyText(page);
        assertTextMatches(text, /non misura quanta parte dei risultati sia stata causata dal governo/i, label);
        // Only the page content: the site menu legitimately lists "Documenti declassificati".
        const mainText = await page.$eval("main", (element) => element.innerText);
        assert.doesNotMatch(mainText, /\b(ranking|vincitor[ei]|classifica|classifiche)\b/i, `${label}: linguaggio da classifica`);
        const tables = await page.$$eval("main section[id] [role=\"region\"][tabindex=\"0\"] table", (items) => items.length);
        assert.equal(tables, 7, `${label}: attese sette tabelle navigabili`);
        const rows = await page.$$eval("#debito tbody tr", (items) => items.map((row) => row.dataset.government));
        assert.equal(rows[0], "dini-i", `${label}: prima riga non cronologica`);
        assert.equal(rows.at(-1), "meloni-i", `${label}: ultimo governo assente`);
        assert.match(
          await page.$eval('#debito tr[data-government="dini-i"] td', (cell) => cell.textContent ?? ""),
          /Nessun dato pubblicato/i,
          `${label}: dato mancante non dichiarato`,
        );
        const regionFits = await page.$eval("#debito [role=\"region\"]", (region) => region.getBoundingClientRect().right <= document.documentElement.clientWidth + 1);
        assert.ok(regionFits, `${label}: la tabella esce dalla pagina invece di scorrere`);

        await page.$eval("#debito [role=\"region\"]", (region) => region.focus());
        assert.equal(
          await page.$eval("#debito [role=\"region\"]", (region) => document.activeElement === region),
          true,
          `${label}: la tabella non riceve il focus da tastiera`,
        );

        await page.click('#debito tr[data-government="berlusconi-iv"] a[href="#evento-global-financial-crisis"]');
        await page.waitForFunction(() => window.location.hash === "#evento-global-financial-crisis");
        await Promise.all([
          page.waitForNavigation({ waitUntil: "domcontentloaded" }),
          page.click('#debito tr[data-government="berlusconi-iv"] th a'),
        ]);
        assert.equal(new URL(page.url()).pathname, "/governi/berlusconi-iv", `${label}: link alla scheda del governo errato`);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Eventi esterni nei grafici ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/governi/berlusconi-iv",
      width,
      validate: async (page) => {
        const mandateEvents = await page.$$eval("[data-slide-id] [data-chart-event-item]", (items) => items.map((item) => item.dataset.chartEventItem));
        assert.deepEqual(mandateEvents, ["global-financial-crisis", "sovereign-debt-crisis"], `${label}: eventi del mandato inattesi`);
        assert.equal(
          await page.$$eval("[data-slide-id] svg [data-chart-event]", (bands) => bands.length),
          2,
          `${label}: bande del mandato assenti`,
        );
        const sourceLink = await page.$('[data-chart-event-item="global-financial-crisis"] a[href^="https://"]');
        assert.ok(sourceLink, `${label}: fonte dell'evento assente`);
        await page.evaluate(() => {
          [...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Serie completa")?.click();
        });
        await page.waitForFunction(() => document.querySelectorAll("[data-slide-id] [data-chart-event-item]").length === 5);
        await assertGovernmentChartKeyboard(page, label);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Scheda governo Meloni-I ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/governi/meloni-i",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        assert.equal(
          await page.$eval("main h1", (element) => element.textContent?.trim()),
          "Meloni I",
          `${label}: H1 della scheda assente`,
        );
        assertTextMatches(text, /Eurostat/i, label);
        assertTextMatches(text, /Il mandato in breve/i, label);
        assertTextMatches(text, /Geopolitica, shock e crisi/i, label);

        const indicatorButton = await page.$('main button[aria-pressed="false"]');
        assert.ok(indicatorButton, `${label}: selettore indicatori assente`);
        await indicatorButton.click();
        await assertGovernmentChartKeyboard(page, label);

        await page.evaluate(() => {
          const summary = [...document.querySelectorAll("summary")].find(
            (candidate) => candidate.textContent?.trim() === "Apri la tabella equivalente",
          );
          summary?.click();
        });
        assert.equal(
          await page.$eval("details[open]", (details) => Boolean(details.querySelector("table"))),
          true,
          `${label}: i dati del grafico non sono consultabili in tabella`,
        );
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    for (const state of [
      {
        id: "dalema-ii",
        expected: /Mandato troppo breve per i dati annuali disponibili/i,
        name: "mandato breve",
      },
      {
        id: "dini-i",
        expected: /Dati AMECO obbligatori incompleti/i,
        name: "dati mancanti",
      },
    ]) {
      const label = `Pagella governi ${state.name} ${width}px`;
      await runScenario(browser, {
        label,
        pathname: `/governi/${state.id}`,
        width,
        validate: async (page) => {
          const text = await bodyText(page);
          assertTextMatches(text, /Voto non calcolabile/i, label);
          assertTextMatches(text, state.expected, label);
          assertTextMatches(text, /Cosa è successo/i, label);
        },
      });
      completed.push(label);
    }
  }

  for (const width of [320, 375, 390, 768, 1024, 1280, 1600]) {
    const label = `Confronto serie ufficiali ${width}px`;
    await runScenario(browser, {
      label, pathname: "/esplora", width, validate: inspectOfficialSeries,
    });
    completed.push(label);
  }

  for (const width of [320, 375, 390, 768, 1024, 1280, 1600]) {
    const label = `Spesa per la difesa ${width}px`;
    await runScenario(browser, {
      label, pathname: "/spese/panoramica", width, validate: inspectDefence,
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Incarichi per territorio ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/incarichi/territori",
      width,
      validate: inspectIncarichiTerritori,
    });
    completed.push(label);
  }

  for (const width of [320, 375, 390, 768, 1024, 1280, 1600]) {
    const label = `Andamento sanità ${width}px`;
    await runScenario(browser, {
      label, pathname: "/spese/panoramica?anno=2014", width, validate: inspectHealthHistory,
    });
    completed.push(label);
  }
  await inspectInvalidHealthYears();
  completed.push("Sanità: anni non validi rifiutati");

  for (const width of [320, 390, 768, 1280]) {
    const label = `Atlante Imprese ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/imprese",
      width,
      validate: async (page) => {
        const sourceDetails = 'main details[class*="sourceDetails"]';
        assert.equal(await page.$eval(sourceDetails, (element) => element.open), false);
        await page.click(`${sourceDetails} > summary`);
        const text = await bodyText(page);
        assertTextMatches(text, /Atlante Imprese Italia/i, label);
        assertTextMatches(text, /distribuzione aggregata/i, label);
        assertTextMatches(text, /Fonte del numero/i, label);
        assert.equal(
          (await page.$$('[data-region-map="true"] path[role="button"]')).length,
          20,
          `${label}: mappa regionale incompleta`,
        );

        const metricFilter = '[data-atlas-filter="metric"]';
        await page.focus(metricFilter);
        assert.equal(
          await page.$eval(metricFilter, (element) => document.activeElement === element),
          true,
          `${label}: il filtro metrica non riceve focus`,
        );
        await page.select(metricFilter, "employees");
        await page.waitForFunction(
          () => new URL(window.location.href).searchParams.get("metric") === "employees",
          { timeout: 3_000 },
        );
        assertTextMatches(await bodyText(page), /Addetti per regione/i, label);

        const firstRegion = '[data-region-map="true"] path[role="button"]';
        await page.$eval(firstRegion, (element) => element.focus());
        await page.keyboard.press("Enter");
        await page.waitForFunction(
          () => new URL(window.location.href).searchParams.has("region"),
          { timeout: 3_000 },
        );
        await assertResponsiveShell(page, `${label} filtro regione`, width);
      },
    });
    completed.push(label);
  }

  const istatMetricViews = [
    ["turnover", /Fatturato aggregato/i, /Importo in euro/i],
    ["istat_local_units", /Unità locali \(ISTAT\)/i, /unità locali/i],
    ["istat_employees", /Addetti \(ISTAT\)/i, /addetti/i],
    ["istat_value_added", /Valore aggiunto aggregato/i, /Importo in euro/i],
    ["istat_value_added_per_employee", /Valore aggiunto per addetto/i, /euro per addetto/i],
    ["istat_turnover_per_employee", /Fatturato per addetto/i, /euro per addetto/i],
  ];

  for (const width of [320, 390, 768, 1280]) {
    const label = `Atlante Imprese metriche ISTAT ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/imprese?metric=istat_value_added_per_employee&sector=INDUSTRIA",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        assertTextMatches(text, /Valore aggiunto per addetto/i, label);
        assertTextMatches(text, /euro per addetto/i, label);
        assertTextMatches(text, /Confronto per macro-settore/i, label);
        assert.doesNotMatch(text, /\b(?:NaN|undefined)\b/i, `${label}: valore non formattato`);

        const metricFilter = '[data-atlas-filter="metric"]';
        assert.equal(
          await page.$eval(metricFilter, (element) => element.value),
          "istat_value_added_per_employee",
          `${label}: metrica ISTAT non selezionata dall'URL`,
        );
        for (const [metric, titlePattern, unitPattern] of istatMetricViews) {
          await page.select(metricFilter, metric);
          await page.waitForFunction(
            (expectedMetric) => new URL(window.location.href).searchParams.get("metric") === expectedMetric,
            { timeout: 3_000 },
            metric,
          );
          assertTextMatches(
            await page.$eval("#map-panel-title", (element) => element.textContent ?? ""),
            titlePattern,
            `${label} ${metric}`,
          );
          assertTextMatches(
            await page.$eval('section[aria-labelledby="scope-title"]', (element) => element.textContent ?? ""),
            unitPattern,
            `${label} ${metric}`,
          );
          assert.doesNotMatch(await bodyText(page), /\b(?:NaN|undefined)\b/i, `${label} ${metric}: valore non formattato`);
          await assertResponsiveShell(page, `${label} ${metric}`, width);
        }
      },
    });
    completed.push(label);
  }

  for (const width of [320, 390, 768, 1280]) {
    const label = `Atlante Istruzione ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/istruzione",
      width,
      validate: async (page) => {
        assert.equal(await page.$eval('main > details', (element) => element.open), false);
        await page.click('main > details > summary');
        const text = await bodyText(page);
        assertTextMatches(text, /Atlante Istruzione/i, label);
        assertTextMatches(text, /Studenti delle scuole superiori/i, label);
        assertTextMatches(text, /MIM · Anni scolastici dal 2022\/23 al 2024\/25/i, label);
        assertTextMatches(text, /Studenti delle scuole superiori/i, label);
        assertTextMatches(text, /Percorsi più frequentati/i, label);
        assertTextMatches(text, /Studenti osservati per Regione/i, label);
        assertTextMatches(text, /Prime 10 Regioni/i, label);
        assertTextMatches(text, /Studenti nel tempo/i, label);
        assertTextMatches(text, /Indirizzi più frequentati/i, label);
        assertTextMatches(text, /Copertura della fonte/i, label);
        assertTextMatches(text, /Fonte del numero/i, label);
        assertTextMatches(text, /IODL 2\.0/i, label);
        assertTextMatches(text, /CODICESCUOLA/i, label);
        assertTextMatches(text, /18\/20 Regioni osservate/i, label);
        assertTextMatches(text, /Valle d'Aosta e Trentino-Alto Adige/i, label);
        assertTextMatches(text, /non indica assenza di scuole o studenti/i, label);
        assertTextMatches(text, /Dati della distribuzione/i, label);
        assertTextMatches(text, /Pubblicato dataset studenti/i, label);
        assertTextMatches(text, /Pubblicata anagrafe scuole/i, label);
        assertTextMatches(text, /Fonti, copertura e metodo/i, label);
        assertTextMatches(text, /Apri il catalogo MIM/i, label);


        assert.equal(
          (await page.$$('[data-region-map="true"] path[role="button"]')).length,
          20,
          `${label}: mappa regionale incompleta`,
        );

        const rankingRegion = '[role="region"][aria-label="Prime 10 Regioni ordinate per studenti osservati"]';
        const addressRegion = '[role="region"][aria-label="Indirizzi di studio con più studenti osservati"]';
        await page.waitForSelector(rankingRegion, { visible: true });
        await page.waitForSelector(addressRegion, { visible: true });

        const tableStates = await page.$$eval(
          `${rankingRegion}, ${addressRegion}`,
          (regions) => regions.map((region) => ({
            clientWidth: region.clientWidth,
            hasTable: Boolean(region.querySelector("table")),
            scrollWidth: region.scrollWidth,
            tabIndex: region.tabIndex,
          })),
        );
        assert.equal(tableStates.length, 2, `${label}: attese due regioni tabella`);
        for (const [idx, state] of tableStates.entries()) {
          assert.equal(state.hasTable, true, `${label}: tabella ${idx + 1} assente`);
          assert.equal(state.tabIndex, 0, `${label}: tabella ${idx + 1} non raggiungibile da tastiera`);
        }

        const rankingRowCount = await page.$$eval(`${rankingRegion} tbody tr`, (rows) => rows.length);
        assert.equal(rankingRowCount, 10, `${label}: prime 10 Regioni deve avere 10 righe`);
        const addressRowCount = await page.$$eval(`${addressRegion} tbody tr`, (rows) => rows.length);
        assert.ok(addressRowCount > 0, `${label}: tabella indirizzi vuota`);

        for (const selector of [rankingRegion, addressRegion]) {
          const isScrollable = await page.$eval(selector, (el) => el.scrollWidth > el.clientWidth);
          if (isScrollable) {
            await page.$eval(selector, (region) => {
              region.scrollTo({ left: 0, behavior: "auto" });
              region.focus();
            });
            await page.keyboard.press("ArrowRight");
            await page.waitForFunction(
              (sel) => document.querySelector(sel)?.scrollLeft > 0,
              { timeout: 2_000 },
              selector,
            );
          }
        }

        const pathwayFilter = 'select[data-education-filter="pathway"]';
        await page.focus(pathwayFilter);
        assert.equal(
          await page.$eval(pathwayFilter, (element) => document.activeElement === element),
          true,
          `${label}: il filtro percorso non riceve focus`,
        );
        await page.select(pathwayFilter, "SCIENTIFICO");
        await page.waitForFunction(
          () => new URL(window.location.href).searchParams.get("pathway") === "SCIENTIFICO",
          { timeout: 3_000 },
        );
        assertTextMatches(await bodyText(page), /Scientifico/i, label);

        const schoolTypeFilter = 'select[data-education-filter="schoolType"]';
        await page.select(schoolTypeFilter, "state");
        await page.waitForFunction(
          () => new URL(window.location.href).searchParams.get("schoolType") === "state",
          { timeout: 3_000 },
        );
        assertTextMatches(await bodyText(page), /Statale/i, label);

        const periodFilter = 'button[data-education-filter="period"][data-value="202324"]';
        await page.focus(periodFilter);
        assert.equal(
          await page.$eval(periodFilter, (element) => document.activeElement === element),
          true,
          `${label}: il periodo non riceve focus`,
        );
        await page.keyboard.press("Enter");
        await page.waitForFunction(
          () => new URL(window.location.href).searchParams.get("period") === "202324",
          { timeout: 3_000 },
        );
        assert.equal(
          await page.$eval(periodFilter, (element) => element.getAttribute("aria-pressed")),
          "true",
          `${label}: il periodo attivo non è annunciato`,
        );
        assertTextMatches(await bodyText(page), /2023\/24/i, label);

        const firstRegion = '[data-region-map="true"] path[role="button"]';
        await page.$eval(firstRegion, (element) => element.focus());
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("Enter");
        await page.waitForFunction(
          () => new URL(window.location.href).searchParams.has("region"),
          { timeout: 3_000 },
        );
        await assertResponsiveShell(page, `${label} dopo selezione mappa`, width);
      },
    });
    completed.push(label);
  }

  for (const width of [320, 390]) {
    const label = `Atlante Istruzione territorio non coperto ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/istruzione?region=02",
      width,
      validate: async (page) => {
        await page.click('main > details > summary');
        const text = await bodyText(page);
        assertTextMatches(text, /Atlante Istruzione/i, label);
        assertTextMatches(text, /Valle d'Aosta/i, label);
        assertTextMatches(text, /Copertura della fonte/i, label);
        assertTextMatches(text, /Non disponibile/i, label);
        assertTextMatches(text, /Dato non disponibile per il perimetro selezionato/i, label);
        assertTextMatches(
          text,
          /Il dataset studenti esclude le province autonome di Trento e Bolzano; l'anagrafe usata per il join esclude inoltre Aosta/i,
          label,
        );

        const vdaLabel = await page.$eval(
          '[data-region-map="true"] path[aria-label^="Valle d\'Aosta:"]',
          (el) => el.getAttribute("aria-label"),
        );
        assert.match(vdaLabel ?? "", /dato non disponibile/i);

        const detailValue = await page.$eval(
          '[data-region-map="true"] ~ [aria-live="polite"] span',
          (el) => el.textContent?.trim(),
        );
        assert.equal(detailValue, "Non disponibile");

        const emptyTableRegions = await page.$$eval(
          '[role="region"][aria-label="Indirizzi di studio con più studenti osservati"]',
          (regions) => regions.length,
        );
        assert.equal(emptyTableRegions, 0, `${label}: il pannello senza dati non deve esporre una tabella tabulabile`);
        const rankingRows = await page.$$eval(
          '[role="region"][aria-label="Prime 10 Regioni ordinate per studenti osservati"] tbody tr',
          (rows) => rows.length,
        );
        assert.equal(rankingRows, 10, `${label}: la classifica nazionale deve restare disponibile`);
        const emptyStatuses = await page.$$eval(
          '[role="status"]',
          (elements) => elements.filter((element) => element.textContent?.includes("Dato non disponibile per il perimetro selezionato.")).length,
        );
        assert.equal(emptyStatuses, 3, `${label}: stati n.d. incompleti o duplicati`);
      },
    });
    completed.push(label);
  }

  await runScenario(browser, {
    label: "Atlante Istruzione deep-link filtri 1280px",
    pathname: "/istruzione?period=202425&schoolType=state&pathway=SCIENTIFICO&region=15",
    width: 1280,
    validate: async (page) => {
      await page.click('main > details > summary');
        const text = await bodyText(page);
      assertTextMatches(text, /Atlante Istruzione/i, "Atlante Istruzione deep-link filtri 1280px");
      assertTextMatches(text, /Campania/i, "Atlante Istruzione deep-link filtri 1280px");
      assertTextMatches(text, /Statale/i, "Atlante Istruzione deep-link filtri 1280px");
      assertTextMatches(text, /Scientifico/i, "Atlante Istruzione deep-link filtri 1280px");
      assertTextMatches(text, /Copertura della fonte/i, "Atlante Istruzione deep-link filtri 1280px");
      assertTextMatches(text, /18\/20 Regioni/i, "Atlante Istruzione deep-link filtri 1280px");

      const selectedRegionValue = await page.$eval(
        'select[data-education-filter="region"]',
        (select) => select.value,
      );
      assert.equal(selectedRegionValue, "15");

      const selectedPathwayValue = await page.$eval(
        'select[data-education-filter="pathway"]',
        (select) => select.value,
      );
      assert.equal(selectedPathwayValue, "SCIENTIFICO");

      const selectedSchoolTypeValue = await page.$eval(
        'select[data-education-filter="schoolType"]',
        (select) => select.value,
      );
      assert.equal(selectedSchoolTypeValue, "state");

      const selectedPeriodValue = await page.$eval(
        'button[data-education-filter="period"][aria-pressed="true"]',
        (button) => button.getAttribute("data-value"),
      );
      assert.equal(selectedPeriodValue, "202425");
    },
  });
  completed.push("Atlante Istruzione deep-link filtri 1280px");

  for (const width of [320, 390, 768, 1280]) {
    const label = `ANAC filtro CPV ${width}px`;
    await runScenario(browser, {
      label, width, pathname: "/enti/c_h501/appalti?view=summary",
      validate: inspectAnacCpv,
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `ANAC concentrazione e contratti ${width}px`;
    await runScenario(browser, {
      label, width, pathname: "/enti/c_h501/appalti?view=summary",
      validate: inspectAnacConcentration,
    });
    completed.push(label);
  }

  for (const width of [320, 375, 390, 768, 1024, 1280, 1600]) {
    const label = `Inflazione IPCA ${width}px`;
    await runScenario(browser, {
      label, pathname: "/inflazione", width, touch: width === 390,
      validate: inspectInflation,
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Università e Ricerca ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/istruzione/universita-ricerca",
      width,
      validate: inspectUniversityResearch,
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Scheda economica Benevento ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/enti/c_a783",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        const heading = await page.$eval("h1", (element) => element.textContent?.trim() ?? "");
        assert.equal(heading, "Benevento", `${label}: titolo Comune non human-readable`);
        assertTextMatches(text, /Pagamenti|Confronto|PNRR|IRPEF|Appalti/i, label);
        assertTextMatches(text, /SIOPE · pagamenti di cassa/i, label);
        assertTextMatches(text, /Quanto ha pagato il Comune/i, label);
        assertTextMatches(text, /Redditi e imposte dei residenti/i, label);
        assertTextMatches(text, /Spesa e servizi a confronto/i, label);
        assertTextMatches(text, /Progetti PNRR per asili e prima infanzia/i, label);
        assertTextMatches(text, /Da gennaio a dicembre 2026/i, label);
        assertTextMatches(text, /Dati parziali/i, label);
        assertTextMatches(text, /Per cosa ha pagato il Comune/i, label);
        assertTextMatches(text, /Costi di funzionamento quotidiano/i, label);
        assertTextMatches(text, /Valore tipico \(mediana\)/i, label);
        assertTextMatches(text, /Scala OpenCivitas da 0 a 10/i, label);
        assertTextMatches(text, /non dimostra spreco/i, label);
        assertTextMatches(text, /Pagamenti registrati per anno/i, label);
        assertTextMatches(text, /Confronti e dettaglio territoriale/i, label);
        assertTextMatches(text, /Altre categorie/i, label);
        assertTextMatches(text, /Informazioni sul Comune e fonti/i, label);
        assert.ok(
          text.indexOf("Quanto ha pagato il Comune") < text.indexOf("Per cosa ha pagato il Comune") &&
          text.indexOf("Per cosa ha pagato il Comune") < text.indexOf("Pagamenti registrati per anno") &&
          text.indexOf("Pagamenti registrati per anno") < text.indexOf("Confronti e dettaglio territoriale") &&
          text.indexOf("Confronti e dettaglio territoriale") < text.indexOf("Spesa e servizi a confronto") &&
          text.indexOf("Spesa e servizi a confronto") < text.indexOf("Progetti PNRR per asili e prima infanzia") &&
          text.indexOf("Progetti PNRR per asili e prima infanzia") < text.indexOf("Redditi e imposte dei residenti") &&
          text.indexOf("Redditi e imposte dei residenti") < text.indexOf("Informazioni sul Comune e fonti"),
          `${label}: ordine cittadino inatteso`,
        );
        assert.doesNotMatch(text, /API struttura|Dataset UO|Dataset AOO|\blimit\b|\boffset\b/i);

        const summaryPresentation = await page.$eval("#dati-economici dl", (element) => ({
          background: getComputedStyle(element).backgroundColor,
          label: element.textContent,
        }));
        assert.notEqual(summaryPresentation.background, "rgba(0, 0, 0, 0)");
        assert.match(summaryPresentation.label, /Per abitante\s*2\.041 €/i);

        const trendBars = await page.$$eval("[data-siope-history-chart] > li", (rows) => rows.map((row) => ({
          height: row.querySelector("[aria-hidden='true'] > span")?.style.getPropertyValue("--bar-height"),
          text: row.textContent,
        })));
        assert.equal(trendBars.length, 3);
        assert.match(trendBars[2].text, /2026.*parziale/is);
        assert.ok(trendBars.every((row) => /%$/.test(row.height ?? "")));

        const openCivitasBars = await page.$$eval("[data-opencivitas-chart] > li", (rows) => rows.map((row) => row.textContent));
        assert.equal(openCivitasBars.length, 2);
        assert.match(openCivitasBars.join(" "), /Spesa registrata.*Valore di riferimento/is);

        const detailSummary = await page.$("details[data-siope-detail] > summary");
        assert.ok(detailSummary, `${label}: dettaglio territoriale assente`);
        assert.equal(await detailSummary.evaluate((element) => element.parentElement?.open), false);
        await detailSummary.focus();
        await page.keyboard.press("Enter");
        assert.equal(await detailSummary.evaluate((element) => element.parentElement?.open), true);
        assertTextMatches(
          await page.$eval("details[data-siope-detail]", (element) => element.innerText),
          /Vedi importi esatti e periodi coperti/i,
          label,
        );

        const historySummary = await page.$("details[data-payment-history] > summary");
        assert.ok(historySummary, `${label}: storico espandibile assente`);
        assert.equal(await historySummary.evaluate((element) => element.parentElement?.open), false);
        await historySummary.focus();
        await page.keyboard.press("Enter");
        assert.equal(await historySummary.evaluate((element) => element.parentElement?.open), true);
        const historyText = await page.$eval("details[data-payment-history]", (element) => element.innerText);
        assert.match(historyText, /Da gennaio a dicembre · dati parziali/i);
        assert.match(historyText, /Anno completo/i);

        const titleSummary = await page.$("details[data-siope-titles] summary");
        assert.ok(titleSummary, `${label}: spiegazione dei Titoli SIOPE assente`);
        await titleSummary.focus();
        await page.keyboard.press("Enter");
        assert.equal(
          await titleSummary.evaluate((element) => element.parentElement?.open),
          true,
        );

        const pnrrSummary = await page.$("details[data-pnrr-projects] summary");
        assert.ok(pnrrSummary, `${label}: progetti PNRR espandibili assenti`);
        await pnrrSummary.focus();
        await page.keyboard.press("Enter");
        assert.equal(await pnrrSummary.evaluate((element) => element.parentElement?.open), true);

        const irpefSummary = await page.$("details[data-irpef-details] > summary");
        assert.ok(irpefSummary, `${label}: sezione IRPEF secondaria assente`);
        assert.equal(await irpefSummary.evaluate((element) => element.parentElement?.open), false);
        await irpefSummary.focus();
        await page.keyboard.press("Enter");
        assert.equal(await irpefSummary.evaluate((element) => element.parentElement?.open), true);

        const informationSummary = await page.$("details[data-municipality-information] > summary");
        assert.ok(informationSummary, `${label}: informazioni comunali finali assenti`);
        assert.equal(await informationSummary.evaluate((element) => element.parentElement?.open), false);
        await informationSummary.focus();
        await page.keyboard.press("Enter");
        assert.equal(await informationSummary.evaluate((element) => element.parentElement?.open), true);

        const informationText = await page.$eval(
          "details[data-municipality-information]",
          (element) => element.innerText,
        );
        assert.match(informationText, /Dati verificati al.*19 dicembre 2026/is);
        assert.match(informationText, /Uffici non disponibili in questa scheda/i);
        assert.match(informationText, /Indice PA · Enti/i);
        assert.deepEqual(await page.evaluate(() => performance.getEntriesByType("resource")
          .map((entry) => entry.name).filter((url) => {
            const hostname = new URL(url).hostname;
            return ["indicepa.gov.it", "ipa.gov.it"].some((domain) =>
              hostname === domain || hostname.endsWith(`.${domain}`));
          })), [], "Il profilo verificato non richiede IPA dal browser");
        assert.equal(await page.$("details[data-structure-details]"), null);

        const apiResponse = await page.evaluate(async () => {
          const response = await fetch("/api/enti/c_a783");
          return { body: await response.json(), status: response.status };
        });
        assert.equal(apiResponse.status, 200);
        assert.equal(apiResponse.body.record.codiceIpa, "c_a783");
        assert.equal(apiResponse.body.municipalityProfile.identifiers.joinMethod, "exact_official_identifiers");
        assert.equal(apiResponse.body.municipalityProfile.siope.data.years.length, 3);
        assert.equal(apiResponse.body.municipalityProfile.schoolServices.status, "available");
        assert.equal(apiResponse.body.municipalityProfile.schoolServices.data.schoolSites, 49);
        assert.equal(await page.$eval("#dati-scuole [data-school-sites]", (node) => node.textContent), "49");
        assert.ok(await page.$eval("#dati-scuole summary", (node) => node.getBoundingClientRect().height >= 44));
        await page.focus("#dati-scuole summary");
        await page.keyboard.press("Enter");
        assert.equal(await page.$eval("#dati-scuole details", (node) => node.open), true);
        assert.match(await page.$eval("#dati-scuole", (node) => node.innerText), /non edifici distinti/);
        assert.ok(await page.$('a[href="/dati/mim-scuole-statali-comuni?q=062008"]'));
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    for (const [code, status, message] of [
      ["c_b743", "available", /non includono codici indicati come sedi/],
      ["c_a599", "not_found", /Nessun record MIM/],
      ["c_a326", "out_of_scope", /esclude Aosta, Trento e Bolzano/],
    ]) {
      const label = `Copertura scuole ${code} ${width}px`;
      await runScenario(browser, {
        label, pathname: `/enti/${code}`, width,
        validate: async (page) => {
          const text = await page.$eval("#dati-scuole", (node) => node.innerText);
          assert.match(text, message);
          const result = await page.evaluate(async (code) => {
            const response = await fetch(`/api/enti/${code}`);
            if (!response.ok) throw new Error(`API ${response.status}`);
            return (await response.json()).municipalityProfile.schoolServices;
          }, code);
          assert.equal(result.status, status);
          if (status === "available") {
            assert.equal(result.data.schoolSites, 0);
            assert.equal(await page.$eval("[data-school-sites]", (node) => node.textContent), "0");
          } else {
            assert.equal(await page.$("[data-school-sites]"), null);
          }
        },
      });
      completed.push(label);
    }
  }

  for (const width of [390, 768, 1280]) {
    for (const [code, heading] of [["r_lazio", /regione/i], ["p_AN", /provincia/i], ["cmbo", /città metropolitana/i], ["054", /azienda sanitaria locale/i]]) {
      const label = `Pagamenti SIOPE ${code} ${width}px`;
      await runScenario(browser, {
        label,
        pathname: `/enti/${code}?siopeAnno=2025`,
        width,
        validate: async (page) => {
          const text = await page.$eval("#pagamenti-siope", (element) => element.innerText);
          assert.match(text, heading);
          assert.match(text, /Annualità completa e revisionabile/);
          assert.match(text, /non spesa consolidata nel territorio/);
          if (code === "054") {
            assert.match(text, /distinti dai costi del Conto Economico SSN/);
            assert.equal(await page.$eval("#pagamenti-siope details", (element) => element.open), false);
            await page.click("#pagamenti-siope summary");
            assert.equal(await page.$eval("#pagamenti-siope details", (element) => element.open), true);
            assert.match(await page.$eval('[aria-label="Voci dei pagamenti SIOPE SAN"]', (element) => element.innerText), /1103/);
          }
          assert.equal(await page.$eval("#siope-anno", (element) => element.value), "2025");
          assert.equal(await page.$$eval('[aria-label="Importi mensili dei pagamenti SIOPE 2025"] tbody tr', (rows) => rows.length), 12);
          const totalWidthRatio = await page.$eval("#pagamenti-siope dl", (element) => element.firstElementChild.getBoundingClientRect().width / element.getBoundingClientRect().width);
          assert.ok(totalWidthRatio > 0.9, `${label}: il totale deve usare la larghezza del riepilogo`);
          await page.select("#siope-anno", "2026");
          await Promise.all([
            page.waitForNavigation({ waitUntil: "domcontentloaded" }),
            page.click('#pagamenti-siope button[type="submit"]'),
          ]);
          assert.match(await page.$eval("#pagamenti-siope", (element) => element.innerText), /Periodo parziale e revisionabile/);
          assert.equal(new URL(page.url()).searchParams.get("siopeAnno"), "2026");
        },
      });
      completed.push(label);
    }
  }

  for (const [query, expected] of [
    ["siopeAnno=2024", /Fuori dal periodo di validità dell'ente/],
    ["siopeAnno=abc", /Anno SIOPE non disponibile.*mostriamo 2026/],
    ["siopeAnno=2025&siopeAnno=2024", /Anno SIOPE non disponibile.*mostriamo 2026/],
  ]) {
    const label = `SIOPE annualità esplicita ${query}`;
    await runScenario(browser, {
      label,
      pathname: `/enti/1ZLO0OIB?${query}`,
      width: 390,
      validate: async (page) => {
        const text = await page.$eval("#pagamenti-siope", (element) => element.innerText);
        assert.match(text, expected);
        if (query === "siopeAnno=2024") assert.doesNotMatch(text, /Totale pagato nel periodo/i);
      },
    });
    completed.push(label);
  }

  await runScenario(browser, {
    label: "ASL nuova fuori validità nel 2024 390px",
    pathname: "/enti/W2RCGK0L?siopeAnno=2024",
    width: 390,
    validate: async (page) => {
      const text = await page.$eval("#pagamenti-siope", (element) => element.innerText);
      assert.match(text, /Fuori dal periodo di validità dell'ente/);
      assert.doesNotMatch(text, /Totale pagato nel periodo|Periodo parziale|Annualità completa/);
    },
  });
  completed.push("ASL nuova fuori validità nel 2024 390px");

  await runScenario(browser, {
    label: "Ente non comunale layout leggibile 390px",
    pathname: "/enti/agid",
    width: 390,
    validate: async (page) => {
      const text = await bodyText(page);
      if (/Anagrafica IPA non disponibile/i.test(text)) {
        assertTextMatches(text, /Indice PA non risponde/i, "Ente non comunale");
        assertTextMatches(text, /Codice richiesto[\s\S]*agid/i, "Ente non comunale");
      } else {
        assert.doesNotMatch(text, /Identità amministrativa/i);
        assert.doesNotMatch(text, /Dati economici · collegamenti in corso/i);
        assertTextMatches(text, /Informazioni sull'ente e fonti/i, "Ente non comunale");
        assertTextMatches(text, /Contratti e aggiudicatari|ANAC · aggiudicazioni/i, "Ente non comunale");
      }
      assert.doesNotMatch(text, /Quanto ha pagato il Comune/i);
    },
  });
  completed.push("Ente non comunale layout leggibile 390px");

  await runScenario(browser, {
    label: "Ricerca città prioritizza il Comune 390px",
    pathname: "/",
    width: 390,
    validate: async (page) => {
      async function firstEntityHrefFor(query) {
        await page.goto(new URL("/", page.url()).toString(), {
          waitUntil: "domcontentloaded",
          timeout: 45_000,
        });
        await openHeaderSearch(page);
        const input = await page.waitForSelector("#global-site-search", { visible: true });
        assert.ok(input, `Ricerca città (${query}): campo assente`);
        await input.click();
        await input.type(query, { delay: 20 });
        await page.waitForFunction(
          (expectedQuery) => {
            const option = document.querySelector("a.header-search-option");
            const field = document.querySelector("#global-site-search");
            return Boolean(
              field?.value === expectedQuery &&
              option?.getAttribute("href")?.startsWith("/enti/"),
            );
          },
          { timeout: 20_000 },
          query,
        );
        return page.$eval("a.header-search-option", (element) => element.getAttribute("href"));
      }

      assert.equal(
        await firstEntityHrefFor("milano"),
        "/enti/c_f205",
        "Ricerca città: primo risultato non è COMUNE DI MILANO",
      );
      assert.equal(
        await firstEntityHrefFor("città di milano"),
        "/enti/c_f205",
        "Ricerca città: «città di milano» non porta al Comune",
      );
      assert.equal(
        await firstEntityHrefFor("bologna"),
        "/enti/c_a944",
        "Ricerca città: primo risultato non è COMUNE DI BOLOGNA",
      );
    },
  });
  completed.push("Ricerca città prioritizza il Comune 390px");

  await runScenario(browser, {
    label: "Città metropolitana Milano scheda leggibile 390px",
    pathname: "/enti/cmmi",
    width: 390,
    validate: async (page) => {
      const text = await bodyText(page);
      if (/Anagrafica IPA non disponibile/i.test(text)) {
        assertTextMatches(text, /Codice richiesto[\s\S]*cmmi/i, "Città metropolitana Milano");
        return;
      }
      assertTextMatches(text, /Citta.? Metropolitana di Milano/i, "Città metropolitana Milano");
      assertTextMatches(text, /Informazioni sull'ente e fonti/i, "Città metropolitana Milano");
      assert.doesNotMatch(text, /Identità amministrativa/i);
      assert.doesNotMatch(text, /52\.591\.195,96629/);
      assertTextMatches(text, /52\.591\.195,97\s*€|Valore dichiarato/i, "Città metropolitana Milano");
    },
  });
  completed.push("Città metropolitana Milano scheda leggibile 390px");

  // Sidebar interactions, query navigation and focus are exercised by navigation.mjs.

  for (const width of [320, 390, 768, 1024, 1280, 1600]) {
    const label = `Debito pubblico ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/debito",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        assertTextMatches(text, /Quanto debito c’è/i, label);
        assertTextMatches(text, /Come può incidere sulla tua vita/i, label);
        assertTextMatches(text, new RegExp(`${debtSourceMillions.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} milioni di euro nella fonte`), label);
        assertTextMatches(text, new RegExp(debtReferenceDate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), label);
        assertTextMatches(text, /Netto significa emissioni meno rimborsi/i, label);
        assert.equal(await page.$$eval("h1", (items) => items.length), 1);
        const headings = await page.$$eval("main section > h2", (items) => items.map((item) => item.textContent?.trim()));
        assert.deepEqual(headings, [
          "1. Quanto debito c’è?",
          "2. Perché è cambiato?",
          "3. A cosa serve e come viene rimborsato?",
          "4. Da cosa è composto?",
          "5. Chi lo detiene?",
          "6. Quando deve essere rifinanziato?",
          "7. Come può incidere sulla tua vita?",
        ]);
        const externalDataRequests = await page.evaluate(() => performance.getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((url) => /a2a\.bancaditalia\.it|ec\.europa\.eu\/eurostat\/api/.test(url)));
        assert.deepEqual(externalDataRequests, [], `${label}: fetch runtime verso le fonti dati`);
        if (width === 390) {
          const externalLinks = await page.$$eval('a[target="_blank"]', (links) => links.map((link) => ({ href: link.href, rel: link.rel, target: link.target })));
          for (const expected of ["bancaditalia.it", "ec.europa.eu/eurostat/databrowser", "dt.mef.gov.it/it/debito_pubblico"]) {
            assert.ok(externalLinks.some((link) => link.href.includes(expected) && link.target === "_blank" && link.rel.includes("noreferrer")), `${label}: link ufficiale mancante ${expected}`);
          }
          const chartSummary = await page.$("details.chart-data > summary");
          assert.ok(chartSummary, `${label}: tabella del grafico assente`);
          await chartSummary.focus();
          await page.keyboard.press("Enter");
          assert.equal(await chartSummary.evaluate((element) => element.parentElement?.open), true);
          assert.match(await chartSummary.evaluate((element) => element.parentElement?.innerText ?? ""), /Debito convertito in euro/i);
          const session = await page.createCDPSession();
          try {
            await session.send("Accessibility.enable");
            const { nodes } = await session.send("Accessibility.getFullAXTree");
            const headingNames = nodes.filter((node) => node.role?.value === "heading").map((node) => node.name?.value);
            assert.ok(headingNames.includes("1. Quanto debito c’è?"), `${label}: primo titolo assente dall'albero accessibile`);
            assert.ok(headingNames.includes("7. Come può incidere sulla tua vita?"), `${label}: settimo titolo assente dall'albero accessibile`);
            assert.ok(nodes.filter((node) => node.role?.value === "table").length >= 5, `${label}: tabelle assenti dall'albero accessibile`);
          } finally {
            await session.detach();
          }
        }
      },
    });
    completed.push(label);
  }

  await runScenario(browser, {
    label: "Debito zoom 200% equivalente 640px",
    mediaFeatures: [{ name: "prefers-reduced-motion", value: "reduce" }],
    pathname: "/debito",
    width: 640,
    validate: async (page) => {
      const tableRegions = await page.$$eval('[role="region"][tabindex="0"]', (regions) => regions.map((region) => ({
        hasTable: Boolean(region.querySelector("table")),
        tabIndex: region.tabIndex,
      })));
      assert.ok(tableRegions.length >= 5, "Debito: tabelle accessibili non trovate");
      assert.ok(tableRegions.every((region) => region.hasTable && region.tabIndex === 0));
      const focusState = await page.$$eval('[role="region"][tabindex="0"]', (regions) => {
        const visible = regions.find((region) => region.getClientRects().length > 0 && !region.closest("details:not([open])"));
        visible?.focus();
        const style = visible ? getComputedStyle(visible) : null;
        return { role: document.activeElement?.getAttribute("role"), outlineStyle: style?.outlineStyle, outlineWidth: style?.outlineWidth };
      });
      assert.equal(focusState.role, "region");
      assert.notEqual(focusState.outlineStyle, "none");
      assert.notEqual(focusState.outlineWidth, "0px");
    },
  });
  completed.push("Debito zoom 200% equivalente 640px");

  {
    const label = "Debito JavaScript disabilitato 390px";
    const page = await browser.newPage();
    try {
      await page.setJavaScriptEnabled(false);
      await page.setCacheEnabled(false);
      await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
      const response = await page.goto(new URL("/debito", baseUrl).toString(), {
        waitUntil: "load",
        timeout: NAVIGATION_TIMEOUT_MS,
      });
      assert.equal(response?.status(), 200);
      const text = await page.$eval("body", (body) => body.innerText);
      assertTextMatches(text, /Quanto debito c’è/i, label);
      assertTextMatches(text, /Come può incidere sulla tua vita/i, label);
      assertTextMatches(text, /Netto significa emissioni meno rimborsi/i, label);
      assertTextMatches(text, /D41PAY \/ TE × 100/i, label);
      const shell = await viewportState(page);
      assert.ok(shell.rootScrollWidth <= shell.clientWidth + 1, `${label}: overflow globale`);
    } finally {
      await page.close();
    }
    completed.push(label);
  }

  await runScenario(browser, {
    label: "Controlli leggibilità 390px",
    pathname: "/controlli",
    width: 390,
    validate: async (page) => {
      await page.click('main > details.data-details > summary');
        const text = await bodyText(page);
      assertTextMatches(text, /Come leggere i numeri/i, "Controlli leggibilità");
      assertTextMatches(text, /Segnali da relazioni ufficiali/i, "Controlli leggibilità");
      assertTextMatches(text, /Screening derivato · OpenCivitas/i, "Controlli leggibilità");
    },
  });
  completed.push("Controlli leggibilità 390px");

  for (const width of [320, 390, 768, 1280]) {
    const label = `IRPEF ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/territori/irpef",
      width,
      validate: async (page) => {
        assert.equal(await activeLevel(page), "Regioni", `${label}: tab Regioni non attivo`);
        await assertTableKeyboardScroll(page, label);
      },
    });
    completed.push(label);
  }

  await runScenario(browser, {
    label: "Comuni senza filtro",
    pathname: "/territori/irpef?anno=2024&livello=comune",
    width: 390,
    validate: async (page) => {
      assert.equal(await activeLevel(page), "Comuni");
      assert.equal(await page.$(TABLE_REGION), null, "Non deve caricare una tabella comunale senza filtro");
      assert.ok(await page.$('select[name="regione"]'), "Filtro Regione assente");
      assert.ok(await page.$('input[name="provincia"]'), "Filtro Provincia assente");
      assert.ok(await page.$('input[name="q"]'), "Ricerca Comune assente");
      assert.equal(await page.$('[role="alert"]'), null, "Warning inatteso nello stato preparatorio");
      const text = await bodyText(page);
      assertTextMatches(text, /Indica almeno un filtro per caricare i Comuni\./, "Comuni senza filtro");
      assertTextMatches(
        text,
        /Scegli una Regione, una Provincia o inserisci il nome di un Comune\./,
        "Comuni senza filtro",
      );
    },
  });
  completed.push("Comuni senza filtro");

  await runScenario(browser, {
    label: "Ricerca Roma",
    pathname: "/territori/irpef?anno=2024&livello=comune&q=Roma",
    width: 390,
    validate: async (page) => {
      assert.equal(await activeLevel(page), "Comuni");
      await assertTableKeyboardScroll(page, "Ricerca Roma");
      const text = await bodyText(page);
      assertTextMatches(text, /Risultati da 1 a 42 su 42\./, "Ricerca Roma");
      assertTextMatches(text, /\bRoma\b/i, "Ricerca Roma");
      assert.equal(await page.$('[role="alert"]'), null, "Warning inatteso nella ricerca Roma");
    },
  });
  completed.push("Ricerca Roma");

  await runScenario(browser, {
    label: "Deep-link Veneto",
    pathname: "/territori/irpef?anno=2024&livello=comune&regione=Veneto",
    width: 768,
    validate: async (page) => {
      assert.equal(await activeLevel(page), "Comuni");
      const region = await page.$eval('select[name="regione"]', (select) => ({
        label: select.selectedOptions[0]?.textContent?.trim(),
        value: select.value,
      }));
      assert.deepEqual(region, { label: "Veneto", value: "05" });
      assertTextMatches(await bodyText(page), /Risultati da 1 a 50 su 560\./, "Deep-link Veneto");
      await assertTableKeyboardScroll(page, "Deep-link Veneto");
    },
  });
  completed.push("Deep-link Veneto");

  await runScenario(browser, {
    label: "Balme oscurato",
    pathname: "/territori/irpef?anno=2024&livello=comune&q=Balme",
    width: 390,
    validate: async (page) => {
      assert.equal(await activeLevel(page), "Comuni");
      const rows = await page.$$("tbody tr");
      assert.equal(rows.length, 1, "Balme deve produrre una sola riga");
      assertTextMatches(await bodyText(page), /Dati parziali/, "Balme oscurato");
      await assertTableKeyboardScroll(page, "Balme oscurato");
      const text = await bodyText(page);
      assertTextMatches(text, /\bBalme\b/, "Balme oscurato");
      assertTextMatches(text, /≥/, "Balme oscurato");
      assertTextMatches(text, /1 riga oscurata/, "Balme oscurato");
      assert.ok(await page.$("tbody em"), "Indicatore di oscuramento assente");
    },
  });
  completed.push("Balme oscurato");

  await runScenario(browser, {
    label: "Recovery offset",
    pathname: "/territori/irpef?anno=2024&livello=comune&q=Roma&offset=1000",
    width: 390,
    validate: async (page) => {
      const alertText = await page.$eval('[role="alert"]', (alert) => alert.textContent ?? "");
      assert.match(alertText, /Pagina non disponibile/);
      assert.match(alertText, /La pagina richiesta non esiste\./);
      assert.match(alertText, /Sono mostrati i primi risultati della stessa ricerca\./);
      assertTextMatches(await bodyText(page), /Risultati da 1 a 42 su 42\./, "Recovery offset");
      await assertTableKeyboardScroll(page, "Recovery offset");
    },
  });
  completed.push("Recovery offset");

  for (const width of [390, 1280]) {
    const label = `Geografia Comuni ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/territori?anno=2025",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        assertTextMatches(text, /Valori più alti · per abitante/i, label);
        const firstMunicipality = await page.$eval(
          '[data-municipality-ranking="per-abitante"] tbody tr:first-child',
          (row) => {
            const heading = row.querySelector("th");
            return {
              name: [...(heading?.childNodes ?? [])]
                .find((node) => node.nodeType === Node.TEXT_NODE)
                ?.textContent?.trim(),
              context: heading?.querySelector("small")?.textContent?.trim(),
              population: row.children[3]?.textContent?.trim(),
              surface: row.children[4]?.textContent?.trim(),
            };
          },
        );
        assert.match(firstMunicipality.name ?? "", /\S/);
        assert.match(firstMunicipality.context ?? "", /^\S.* · \S.*$/);
        assert.match(firstMunicipality.population ?? "", /^\d[\d.]*$/);
        assert.match(firstMunicipality.surface ?? "", /km²$/);
        await assertResponsiveShell(page, label, width);
      },
    });
    completed.push(label);
  }

  for (const [pathname, heading] of [
    ["/supporto", /Supporto/i],
    ["/termini", /Termini di utilizzo/i],
  ]) {
    for (const width of [320, 390, 1280]) {
      const label = `${pathname.slice(1)} ${width}px`;
      await runScenario(browser, {
        label,
        pathname,
        width,
        validate: async (page) => {
          assertTextMatches(await bodyText(page), heading, label);
        },
      });
      completed.push(label);
    }
  }

  for (const width of [320, 390]) {
    const label = `Directory e footer ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/",
      width,
      validate: async (page) => {
        await page.waitForSelector(".site-footer", { visible: true });
        assert.equal(await page.$('.footer-sitemap'), null, 'Directory presente solo nella home');
        const directory = await page.$('nav[aria-label="Mappa dei dati"]');
        assert.ok(directory, `${label}: mappa dei dati assente`);
        const headings = await page.$$eval('nav[aria-label="Mappa dei dati"] details > summary h3', (items) =>
          items.map((item) => item.textContent?.trim() ?? ""),
        );
        assert.equal(headings.length, 12, `${label}: tutti i gruppi restano nella directory`);
        assert.ok(headings.includes("Simulatori"), `${label}: sezione Simulatori assente`);
        // Imprese, Istruzione e Povertà sono sottogruppi di Economia e società.
        assert.ok(headings.includes("Economia e società"), `${label}: sezione Economia e società assente`);
        assert.ok(headings.includes("Il progetto"), `${label}: sezione Il progetto assente`);
        assert.ok(headings.includes("Istituzioni"), `${label}: sezione Istituzioni assente`);
        assert.ok(headings.includes("Fonti e metodo"), `${label}: sezione Fonti e metodo assente`);
        assert.ok(headings.includes("Studi"), `${label}: sezione Studi assente`);
        assert.ok(!headings.includes("Report"), `${label}: sezione Report non attesa, unificata in Studi`);
        assert.ok(!headings.includes("Legale"), `${label}: sezione Legale non attesa in mappa`);
        for (const href of ["/studi", "/studi/2026-08", "/studi/presenze-camera", "/poverta", "/economia", "/cuneo-fiscale", "/inflazione", "/pil", "/simulatori/superbollo"]) {
          assert.ok(
            await page.$(`#esplora a[href='${href}']`),
            `${label}: link ${href} assente dalla mappa`,
          );
        }
        const requiredFooterLinks = [
          ["#esplora a[href='/studi']", "Archivio degli studi"],
          [".footer-actions a[href='/privacy']", "Privacy"],
          [".footer-actions a[href='/termini']", "Termini"],
          [".footer-social a[href='https://www.instagram.com/dovevannoinostrisoldi/']", "Instagram (nuova scheda)"],
          [".footer-social a[href='https://x.com/DVNSoldi']", "X (nuova scheda)"],
        ];
        const serviceGroups = await page.$$eval(".footer-actions > div", (groups) =>
          groups.map(group => [...group.querySelectorAll("a")].map(link => link.getBoundingClientRect().toJSON())),
        );
        assert.deepEqual(serviceGroups.map(group => group.length), [2, 3, 3], `${label}: link per colonna`);
        for (const group of serviceGroups) {
          for (const { width, height } of group) {
            assert.ok(width >= 44 && height >= 44, `${label}: area di tocco ${width} × ${height}`);
          }
        }
        for (const [selector, expectedLabel] of requiredFooterLinks) {
          await page.waitForSelector(selector, { visible: true });
          const actualLabel = await page.$eval(selector, (link) => link.getAttribute("aria-label") ?? link.textContent?.trim() ?? "");
          assert.equal(actualLabel, expectedLabel, `${label}: etichetta errata per ${selector}`);
        }
        await assertResponsiveShell(page, label, width);
      },
    });
    completed.push(label);
  }

  for (const width of [320, 1280]) {
    const label = `Prompt MCP ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/mcp",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        assertTextMatches(text, /Prompt pronto per un agente AI/i, label);
        assertTextMatches(text, /Copia prompt per agenti/i, label);
        assertTextMatches(text, /list_datasets/i, label);
        await page.evaluate(() => {
          Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: {
              writeText: async (value) => {
                globalThis.__dvnsCopiedPrompt = value;
              },
            },
          });
          const button = [...document.querySelectorAll("button")].find(
            (candidate) => candidate.textContent?.trim() === "Copia prompt per agenti",
          );
          button?.click();
        });
        await page.waitForFunction(() => document.body.innerText.includes("Prompt copiato"));
        const copiedPrompt = await page.evaluate(() => globalThis.__dvnsCopiedPrompt ?? "");
        assertTextMatches(copiedPrompt, /https:\/\/www\.dovevannoinostrisoldi\.com\/api\/mcp/, label);
        assertTextMatches(copiedPrompt, /list_datasets/, label);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Macro-aree territori ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/territori?anno=2024&vista=tabella",
      width,
      validate: async (page) => {
        const groups = await page.$$eval(
          'main [aria-label^="Pagamenti di tutte le regioni"] tbody',
          (bodies) => bodies.map((body) => ({
            heading: body.querySelector("tr:first-child th")?.textContent?.trim(),
            rows: body.querySelectorAll("tr").length,
          })),
        );
        assert.deepEqual(groups, [
          { heading: "Nord", rows: 9 },
          { heading: "Centro", rows: 5 },
          { heading: "Sud e Isole", rows: 9 },
        ]);
        assert.equal(
          await page.$$eval('main a[href^="/territori/fisco#regione-"]', (links) => links.length),
          19,
          `${label}: numero inatteso di link CPT univoci`,
        );
        const trentinoHasLink = await page.$$eval("main table tbody th", (headings) => {
          const heading = headings.find((item) =>
            item.textContent?.includes("Trentino-Alto Adige"),
          );
          return Boolean(heading?.querySelector("a"));
        });
        assert.equal(trentinoHasLink, false, `${label}: il Trentino non deve avere un link CPT ambiguo`);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Schede Grafico e Tabella da tastiera ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/territori",
      width,
      validate: async (page) => {
        const tab = '[role="tablist"][aria-label="Vista dei dati regionali"] [role="tab"]';
        // The URL updates after the tab does: a remount at that point used to drop the focus on <body>.
        const settled = async (view) => {
          await page.waitForFunction((value) => (new URL(location.href).searchParams.get("vista") ?? "grafico") === value, {}, view);
          await page.waitForNetworkIdle({ idleTime: 500, timeout: 10_000 }).catch(() => {});
          return page.evaluate((selector) => ({
            focused: document.activeElement?.textContent,
            tabs: [...document.querySelectorAll(selector)].map((item) => [item.textContent, item.getAttribute("aria-selected"), item.tabIndex]),
            panel: document.getElementById(document.activeElement?.getAttribute("aria-controls"))?.getAttribute("aria-labelledby") === document.activeElement?.id,
            table: Boolean(document.querySelector('main [aria-label^="Pagamenti di tutte le regioni"]')),
          }), tab);
        };
        const chart = { focused: "Grafico", tabs: [["Grafico", "true", 0], ["Tabella", "false", -1]], panel: true, table: false };
        const table = { focused: "Tabella", tabs: [["Grafico", "false", -1], ["Tabella", "true", 0]], panel: true, table: true };
        // Keys pressed before React owns the tabs are lost.
        await page.waitForFunction((selector) => Object.keys(document.querySelector(selector) ?? {}).some((key) => key.startsWith("__reactProps")), {}, tab);
        await page.focus(tab);
        for (const [key, view, expected] of [
          ["ArrowRight", "tabella", table], ["ArrowRight", "grafico", chart], ["ArrowLeft", "tabella", table],
          ["Home", "grafico", chart], ["End", "tabella", table],
        ]) {
          await page.keyboard.press(key);
          assert.deepEqual(await settled(view), expected, `${label}: ${key}`);
        }
      },
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Ricerca header ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/",
      width,
      validate: async (page) => {
        await stubSuccessfulHeaderSearch(page);
        await openHeaderSearch(page);
      const input = await page.$("#global-site-search");
        assert.ok(input, `${label}: campo di ricerca assente`);
        await input.type("Roma");
        await page.waitForSelector('[role="listbox"] [role="option"]', { visible: true });
        assert.equal(await input.evaluate((element) => element.getAttribute("aria-expanded")), "true");

        await page.keyboard.press("ArrowDown");
        assert.ok(
          await input.evaluate((element) => element.getAttribute("aria-activedescendant")),
          `${label}: opzione attiva non esposta`,
        );
        await page.keyboard.press("Enter");
        await page.waitForFunction(() => /^\/enti\//.test(window.location.pathname));
        assert.match(new URL(page.url()).pathname, /^\/enti\//, `${label}: destinazione inattesa`);
      },
    });
    completed.push(label);
  }

  await runScenario(browser, {
    label: "Ricerca header Escape 390px",
    pathname: "/",
    width: 390,
    validate: async (page) => {
      await stubSuccessfulHeaderSearch(page);
      await openHeaderSearch(page);
      const input = await page.$("#global-site-search");
      assert.ok(input, "Ricerca header Escape: campo assente");
      await input.type("Roma");
      await page.waitForSelector('[role="listbox"] [role="option"]', { visible: true });
      await page.keyboard.press("Escape");
      assert.equal(await input.evaluate((element) => element.getAttribute("aria-expanded")), "false");
      assert.equal(await input.evaluate((element) => element.value), "Roma");
    },
  });
  completed.push("Ricerca header Escape 390px");

  await runScenario(browser, {
    label: "Ricerca header errore 390px",
    pathname: "/",
    width: 390,
    expectedFailure: (failure) => failure.includes("/api/search?q=Roma&limit=8"),
    validate: async (page) => {
      await page.setRequestInterception(true);
      page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/search") {
          void request.respond({
            status: 503,
            contentType: "application/json",
            body: JSON.stringify({ ok: false }),
          });
        } else {
          void request.continue();
        }
      });
      await openHeaderSearch(page);
      const input = await page.$("#global-site-search");
      assert.ok(input, "Ricerca header errore: campo assente");
      await input.type("Roma");
      await page.waitForFunction(() =>
        document.body.innerText.includes("Ricerca non disponibile"),
      );
      await page.keyboard.press("Escape");
      assert.equal(await input.evaluate((element) => element.getAttribute("aria-expanded")), "false");
    },
  });
  completed.push("Ricerca header errore 390px");

  await runScenario(browser, {
    label: "Ricerca header testo lungo 320px",
    pathname: "/",
    width: 320,
    validate: async (page) => {
      await page.setRequestInterception(true);
      page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/search") {
          void request.respond({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
              ok: true,
              query: "ente",
              groups: [{
                type: "ente",
                label: "Enti",
                results: [{
                  id: "entity:ente_test",
                  href: "/enti/ente_test",
                  title: "Amministrazione straordinariamente lunga senza separatori utili alla visualizzazione",
                  context: "Registro IPA",
                  type: "ente",
                  description: "Pubblica amministrazione territoriale · ente_test",
                  match: { reason: "entity", label: "Nome dell'ente" },
                  score: 1900,
                }],
              }],
              total: 1,
              hasMore: false,
              staticTotal: 0,
              entityTotal: 1,
              entitiesAvailable: true,
            }),
          });
        } else {
          void request.continue();
        }
      });
      await openHeaderSearch(page);
      const input = await page.$("#global-site-search");
      assert.ok(input, "Ricerca header testo lungo: campo assente");
      await input.type("ente");
      await page.waitForSelector('[role="listbox"] [role="option"]', { visible: true });
      const widths = await page.$eval(".header-search-dropdown", (dropdown) => ({
        client: dropdown.clientWidth,
        scroll: dropdown.scrollWidth,
      }));
      assert.ok(widths.scroll <= widths.client + 1, "Ricerca header: testo lungo oltre il dropdown");
    },
  });
  completed.push("Ricerca header testo lungo 320px");

  for (const width of [390, 1280]) {
    const label = `Parlamento previdenza ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/parlamento",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        assertTextMatches(text, /Spese previdenziali/, label);
        assertTextMatches(text, /Deputati cessati dal mandato/, label);
        assertTextMatches(text, /Personale in quiescenza/, label);
        assertTextMatches(text, /non equivale ai soli vitalizi/i, label);
        await assertResponsiveShell(page, label, width);
      },
    });
    completed.push(label);
  }

  for (const width of [320, 390, 768, 1280, 1600]) {
    const label = `Coesione stati ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/coesione",
      width,
      themeValidation: true,
      validate: async (page) => {
        assertTextMatches(await bodyText(page), /A che punto sono i progetti/i, label);
        await assertCohesionTracePanelContrast(page, label);
        await assertCohesionStatusLayout(page, label);
        await assertCohesionPathwayContrast(page, label);
        const neighborHeight = () => page.$eval('section:has([role="tablist"]) + section', el => el.getBoundingClientRect().height);
        const initialHeight = await neighborHeight();
        await page.click('[role="tab"]::-p-text(Dati)');
        assert.equal(await page.$$eval('[role="tabpanel"] tbody tr', rows => rows.length), 17);
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.$$eval('[role="tabpanel"] tbody tr', rows => rows.length), 5);
        assert.match(await page.$eval('[role="tabpanel"]', el => el.textContent), /Pagato \/ impegni/);
        assert.ok(Math.abs(await neighborHeight() - initialHeight) < 1, `${label}: adjacent panel remains stable`);
        await page.keyboard.press('Home');
        assert.equal(await page.$eval('[role="tab"][aria-selected="true"]', el => el.textContent), 'Grafico');
      },
    });
    completed.push(label);
  }

  {
    const label = "Coesione stati 390px noscript";
    const page = await browser.newPage();
    try {
      await page.setJavaScriptEnabled(false);
      await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
      const response = await page.goto(new URL("/coesione", baseUrl).toString(), {
        waitUntil: "domcontentloaded",
        timeout: NAVIGATION_TIMEOUT_MS,
      });
      const status = response?.status();
      assert.ok(status === 200 || status === 304, `${label}: risposta HTTP inattesa ${status}`);
      assertTextMatches(await bodyText(page), /A che punto sono i progetti/i, label);
      assert.equal(
        await page.$$eval("noscript tbody tr", (rows) => rows.length),
        17,
        "annual data remains readable without JavaScript",
      );
    } finally {
      await page.close();
    }
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Privacy ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/privacy",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        assertTextMatches(text, /Dati tecnici/i, label);
        assertTextMatches(text, /Misurazione delle visite/i, label);
        assertTextMatches(text, /Server MCP/i, label);
        assert.doesNotMatch(text, /form di consulenza/i);
      },
    });
    completed.push(label);
  }

  for (const width of [320, 390, 768, 901, 1024, 1280]) {
    const label = `Tooltip spesa ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/spese/panoramica",
      width,
      validate: async (page) => {
        await assertInfoTooltips(page, label);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Anni storici spesa ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/spese/panoramica?anno=2024&comuni=2025",
      width,
      validate: async (page) => {
        const selector = 'nav[aria-label="Anno della spesa pubblica (Eurostat COFOG)"]';
        const trigger = `${selector} button`;
        await page.click(trigger);
        await page.waitForSelector(`${selector} ul a`, { visible: true });
        const olderHref = await page.$eval(`${selector} ul a`, (link) => link.getAttribute("href"));
        const olderUrl = new URL(olderHref, baseUrl);
        assert.equal(olderUrl.searchParams.get("comuni"), "2025", `${label}: periodo comunale perso`);
        await page.focus(`${selector} ul a`);
        await page.keyboard.press("Escape");
        assert.equal(await page.$eval(trigger, (button) => document.activeElement === button), true);
        assert.equal(await page.$eval(trigger, (button) => button.getAttribute("aria-expanded")), "false");
        await page.click(trigger);
        await page.click(`${selector} ul a`);
        await page.waitForFunction((expected) => location.search === expected, {}, olderUrl.search);
        await page.waitForFunction((nav) => document.querySelector(`${nav} button`)?.getAttribute("aria-current") === "true", {}, selector);
        assert.equal(await page.$eval(trigger, (button) => button.getAttribute("aria-expanded")), "false");
        await page.click(trigger);
        assert.equal(await page.$eval(`${selector} ul a[aria-current="page"]`, (link) => link.textContent), olderUrl.searchParams.get("anno"));
        const menu = await page.$eval(`${selector} ul`, (list) => {
          const box = list.getBoundingClientRect();
          return { left: box.left, right: box.right };
        });
        assert.ok(menu.left >= 0 && menu.right <= width + 1, `${label}: elenco fuori viewport`);
        await assertResponsiveShell(page, label, width);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Composizione spesa ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/spese/panoramica",
      width,
      validate: async (page) => {
        await assertSpendingComposition(page, label, width);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Mappa regioni hover/selezione ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/spese/panoramica",
      width,
      validate: async (page) => {
        await assertRegionalMapSelection(page, label);
      },
    });
    completed.push(label);
  }

  for (const pathname of ["/", "/enti", "/partecipazioni", "/controlli", "/metodologia"]) {
    const label = `Shell 320px ${pathname}`;
    await runScenario(browser, {
      label,
      pathname,
      width: 320,
      validate: async () => {},
    });
    completed.push(label);
  }

  for (const width of [320, 390, 768, 1280]) {
    const label = `Conto economico SSN ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/spese/sanita",
      width,
      validate: async (page) => {
        await page.click('main > details.data-details > summary');
        const text = await bodyText(page);
        assertTextMatches(text, /costi di competenza economica/i, label);
        assertTextMatches(text, /non pubblica una voce chiamata “gettonisti” o “cooperative”/i, label);
        assertTextMatches(text, /alfabetico per codice geografico e Codice Ente SSN/i, label);
        assertTextMatches(text, /non sostituisce una contabilità dei pagamenti/i, label);
        await assertHealthSpendingTables(page, label);
      },
    });
    completed.push(label);
  }

  for (const width of [320, 390, 768, 1280]) {
    const label = `PNRR asili catalogo ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/coesione/asili?regione=LAZIO",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        assertTextMatches(text, /Asili e prima infanzia: i progetti PNRR/i, label);
        assertTextMatches(text, /progetti trovati/i, label);
        assert.ok(await page.$('input[name="q"]'), `${label}: ricerca assente`);
        assert.ok(await page.$('select[name="regione"]'), `${label}: filtro regione assente`);
        assert.ok(await page.$('article a[href^="/progetti/"]'), `${label}: schede progetto assenti`);
      },
    });
    completed.push(label);
  }

  for (const width of [320, 390, 768, 1280]) {
    const label = `PNRR traccia CUP ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/progetti/B11B21001610005",
      width,
      validate: async (page) => {
        const text = await bodyText(page);
        assertTextMatches(text, /Finanziamento PNRR registrato/i, label);
        assertTextMatches(text, /Pagamenti ReGiS/i, label);
        assertTextMatches(text, /Fonte e limiti/i, label);
        assert.ok(await page.$('[class*="evidence"]'), `${label}: etichette evidenza assenti`);
        assert.ok(await page.$('a[href*="/api/pnrr/asili?cup="]'), `${label}: JSON scheda assente`);
      },
    });
    completed.push(label);
  }

  for (const width of [320, 390, 768, 1280]) {
    const label = `Assistente AI ${width}px`;
    await runScenario(browser, {
      label, pathname: "/assistente", width,
      validate: async (page) => {
        assertTextMatches(await bodyText(page), /Cosa vuoi sapere/i, label);
        await page.type("#assistant-prompt", "Quanto hanno speso i Comuni nel 2025?");
        await page.click('main form button[type="submit"]');
        await page.waitForSelector('dialog[open]');
        assertTextMatches(await bodyText(page), /Servizio AI personale/i, label);
        assert.equal(await page.$('[data-assistant-reply]'), null, "nessuna risposta prima del collegamento");
      },
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Legge di Bilancio modifica→condivisione ${width}px`;
    await runScenario(browser, {
      label,
      pathname: "/spese/legge-di-bilancio",
      width,
      validate: async (page) => {
        const missions = '[role="group"][aria-label^="Scegli una missione"]';
        const tileSelector = `${missions} button[aria-pressed]`;
        await page.waitForSelector(tileSelector, { timeout: 15_000 });
        await page.$eval(tileSelector, (tile) => tile.scrollIntoView({ block: "center", behavior: "instant" }));
        const tiles = await page.$$eval(tileSelector, (items) => items.map((tile) => {
          const caption = tile.firstElementChild.getBoundingClientRect();
          const cx = caption.left + caption.width / 2;
          const cy = caption.top + caption.height / 2;
          const inside = (x, y) => tile.contains(document.elementFromPoint(x, y));
          return {
            text: tile.innerText,
            visible: [caption.left, caption.right].every((x) =>
              [caption.top, caption.bottom].every((y) => inside(x, y))),
            touch: [[-21, 0], [21, 0], [0, -21], [0, 21]].every(([dx, dy]) => inside(cx + dx, cy + dy)),
          };
        }));
        assert.ok(tiles.length >= 5, `${label}: mancano le missioni principali`);
        for (const tile of tiles) {
          assert.match(tile.text, /\p{L}.*\d+,\d/su);
          assert.ok(tile.visible, `${label}: testo tagliato per ${tile.text}`);
          assert.ok(tile.touch, `${label}: tessera troppo piccola per ${tile.text}`);
        }

        const sliderSelector = 'input[type="range"]';
        await page.waitForSelector(sliderSelector, { timeout: 5_000 });
        assert.equal(
          await page.$eval(sliderSelector, (input) => Number(input.value)),
          0,
          `${label}: lo scenario dovrebbe partire da zero`,
        );

        const hud = '[aria-label="Stato della tua manovra"]';
        const measureBar = () => page.$eval(hud, (bar) => {
          const bounds = bar.getBoundingClientRect();
          const text = bar.firstElementChild.getBoundingClientRect();
          const step = bar.querySelector("button").getBoundingClientRect();
          const center = bounds.top + bounds.height / 2;
          return {
            offset: Math.max(
              Math.abs(text.top + text.height / 2 - center),
              Math.abs(step.top + step.height / 2 - center),
            ),
            top: step.top,
            bottomBorder: getComputedStyle(bar).borderBottomWidth,
          };
        });
        await page.focus(`${hud} button[aria-label$="5 punti"][aria-label^="Aumenta"]`);
        const before = await measureBar();
        assert.notEqual(before.bottomBorder, "0px", `${label}: manca il divisore sotto i comandi`);
        assert.ok(before.offset < 1, `${label}: comandi decentrati`);
        await page.keyboard.press("Enter");
        await page.waitForFunction((selector) =>
          document.querySelector(selector).innerText.includes("*") &&
          document.querySelector('input[type="range"]').value === "5",
          { timeout: 3_000 }, tileSelector);
        const after = await measureBar();
        assert.ok(after.offset < 1, `${label}: comandi decentrati dopo il ritocco`);
        assert.ok(Math.abs(before.top - after.top) < 1, `${label}: il ritocco sposta i comandi`);
        await page.focus(`${hud} button[aria-label$="5 punti"][aria-label^="Riduci"]`);
        await page.keyboard.press("Enter");
        await page.waitForFunction((selector) => document.querySelector(selector).value === "0",
          { timeout: 3_000 }, sliderSelector);

        // Tastiera: una freccia deve aggiornare davvero il range controllato.
        // Un solo passo copre il contratto accessibile senza accodare cinque
        // navigazioni App Router artificialmente più rapide di un gesto umano.
        await page.focus(sliderSelector);
        await page.keyboard.press("ArrowRight");
        await page.waitForFunction(
          (selector) => Number(document.querySelector(selector)?.value) === 1,
          { timeout: 3_000 },
          sliderSelector,
        );

        const shareButton = 'button[aria-label="Condividi la tua finanziaria"]';
        await page.waitForSelector(shareButton, { visible: true, timeout: 5_000 });
        await page.focus(shareButton);
        await page.keyboard.press("Enter");

        // Il link deve contenere già il piano appena toccato, non un istante dopo:
        // niente window.location coinvolta, il dialog legge lo stato React corrente.
        await page.waitForFunction(() => document.querySelector('dialog:has(a[href*="t.me/share"])')?.open === true, {
          timeout: 3_000,
        });
        const telegramPlanValue = await page.$eval('a[href*="t.me/share"]', (link) => {
          const url = new URL(link.href);
          const shared = new URL(url.searchParams.get("url") ?? "");
          return shared.searchParams.get("piano");
        });
        assert.ok(
          telegramPlanValue && telegramPlanValue.startsWith("v1:"),
          `${label}: il link condiviso non contiene subito il piano toccato (${telegramPlanValue})`,
        );

        await assertResponsiveShell(page, `${label} dialog aperto`, width);
        const dialogOverflow = await page.evaluate(() => {
          const dialog = document.querySelector('dialog:has(a[href*="t.me/share"])');
          const rect = dialog?.getBoundingClientRect();
          return rect ? rect.right <= window.innerWidth + 1 && rect.left >= -1 : false;
        });
        assert.ok(dialogOverflow, `${label}: il dialog di condivisione esce dal viewport`);

        assert.equal(
          await page.$eval('dialog:has(a[href*="t.me/share"])', (element) => {
            const labelId = element.getAttribute("aria-labelledby");
            return Boolean(labelId && document.getElementById(labelId)?.textContent?.trim());
          }),
          true,
          `${label}: il dialog non ha un nome accessibile`,
        );

        // Escape chiude il dialog: verifica che la modifica → condivisione sia
        // navigabile da tastiera end-to-end, non solo col mouse.
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => document.querySelector('dialog:has(a[href*="t.me/share"])')?.open === false, {
          timeout: 3_000,
        });
      },
    });
    completed.push(label);
  }

  for (const width of [320, 375, 390, 768, 1024, 1280, 1600]) {
    const label = `Ordine pubblico e sicurezza ${width}px`;
    await runScenario(browser, {
      label, pathname: "/spese/sicurezza", width, validate: inspectPublicOrderSpending,
    });
    completed.push(label);
  }

  for (const width of [320, 375, 390, 768, 1024, 1280, 1600]) {
    const label = `Cultura e tempo libero ${width}px`;
    await runScenario(browser, {
      label, pathname: "/spese/cultura", width, validate: inspectCulture,
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Panoramica cultura sport ${width}px`;
    await runScenario(browser, {
      label, pathname: "/spese/panoramica?anno=2014", width, validate: inspectCultureJourney,
    });
    completed.push(label);
  }
  await inspectInvalidCultureYears(baseUrl);
  completed.push("Cultura anni non validi");

  for (const width of [320, 390, 768, 1280]) {
    const label = `Spesa ambientale EPEA ${width}px`;
    await runScenario(browser, {
      label, pathname: "/spese/ambiente", width, validate: inspectEpea,
    });
    completed.push(label);
  }

  for (const width of [320, 390, 768, 1280]) {
    const label = `Incassi comunali SIOPE ${width}px`;
    await runScenario(browser, {
      label, pathname: "/entrate", width, validate: inspectReceipts,
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Avvisi TED ${width}px`;
    await runScenario(browser, {
      label, pathname: "/appalti", width, validate: inspectTedNotices,
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Digitazione busta paga ${width}px`;
    await runScenario(browser, {
      label, pathname: "/busta-paga", width, themeValidation: true,
      validate: async (page) => {
        const annual = '[data-testid="paycheck-annual-gross"]';
        const monthly = '[data-testid="paycheck-monthly-gross-input"]';
        const net = '[data-testid="paycheck-monthly-net"]';
        const initialNet = await page.$eval(net, (el) => el.textContent);
        for (const [selector, amount] of [[annual, "35000"], [monthly, "2500"]]) {
          await page.$eval(selector, (el) => { el.focus(); el.select(); });
          await page.keyboard.press("Backspace");
          await page.keyboard.type(amount);
          assert.equal(await page.$eval(selector, (el) => el.value), amount, "Ogni cifra resta nel campo");
          await page.keyboard.press("Tab");
          assert.equal(await page.$eval(annual, (el) => el.value), selector === annual ? "35000" : "30000");
        }
        assert.equal(await page.$eval(net, (el) => el.textContent), initialNet);
        await page.$eval(annual, (el) => { el.focus(); el.select(); });
        await page.keyboard.type("3");
        assert.equal(await page.$eval(annual, (el) => el.value), "3");
        assert.equal(await page.$eval(net, (el) => el.textContent), initialNet, "Stima stabile con RAL incompleta");
        await page.keyboard.press("Escape");
        assert.equal(await page.$eval(annual, (el) => el.value), "30000");
        for (const [amount, limit] of [["4999", "5000"], ["500001", "500000"]]) {
          await page.$eval(annual, (el) => el.select());
          await page.keyboard.type(amount);
          assert.equal(await page.$eval(annual, (el) => el.value), amount);
          await page.keyboard.press("Enter");
          assert.equal(await page.$eval(annual, (el) => el.value), limit);
        }
        for (const count of ["12", "13", "14"]) {
          await page.select('[data-testid="paycheck-months"]', count);
          for (const [amount, limit] of [["1", "5000"], ["90000", "500000"]]) {
            await page.$eval(monthly, (el) => { el.focus(); el.select(); });
            await page.keyboard.type(amount);
            await page.keyboard.press("Tab");
            assert.equal(await page.$eval(annual, (el) => el.value), limit, `Limite annuo su ${count} mensilità`);
          }
        }
        assert.equal(await page.$("dialog img[src*='/api/share/busta-paga']"), null);
      },
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `Bandi aperti e MePA ${width}px`;
    await runScenario(browser, {
      label, pathname: "/appalti", width, validate: inspectOpenProcurement,
    });
    completed.push(label);
  }

  for (const width of [390, 1280]) {
    const label = `AdE immobili Italia 2026 ${width}px`;
    await runScenario(browser, {
      label, pathname: "/analisi/immobili-italia-2026", width, validate: inspectImmobiliItalia2026,
    });
    completed.push(label);
  }

  for (const width of [320, 390, 768, 1280]) {
    const label = `Catalogo progetti PNRR ${width}px`;
    await runScenario(browser, {
      label, pathname: "/pnrr", width, validate: inspectPnrrProjects,
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Disuguaglianza dei redditi ${width}px`;
    await runScenario(browser, {
      label, pathname: "/disuguaglianza", width, validate: inspectInequality,
    });
    completed.push(label);
  }

  for (const width of [390, 768, 1280]) {
    const label = `Personale PA Conto Annuale ${width}px`;
    await runScenario(browser, {
      label, pathname: "/personale-pa/conto-annuale", width, validate: inspectContoAnnualeOccupazione,
    });
    completed.push(label);
  }

  console.log(JSON.stringify({
    baseUrl: baseUrl.origin,
    checks: completed,
    durationMs: Math.round(performance.now() - coreStarted),
    mode: coreMode,
    scenarioTimings,
    ok: true,
  }));
} finally {
  if (browser) await closeBrowser(browser);
}
