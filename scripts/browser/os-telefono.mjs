/**
 * DVNS Forum on phones: every page and every menu, from 320 px to a phone held sideways.
 *
 *   npm run build
 *   DVNS_OS_TEST_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5432/postgres npm run test:browser:os-telefono
 *
 * Same local PostgreSQL and fake services as os.mjs. Screenshots go to artifacts/browser/os-telefono-*.png.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { startSite } from "../os/ambiente.mjs";
import { closeBrowser, installDiagnostics, launchBrowser } from "./harness.mjs";

const ANDROID = "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1";
const PHONES = [["piccolo", 320, 568, ANDROID], ["android", 360, 800, ANDROID], ["iphone", 390, 844, IPHONE], ["grande", 430, 932, IPHONE], ["orizzontale", 844, 390, ANDROID]];
mkdirSync("artifacts/browser", { recursive: true });
const started = Date.now();
const step = (text) => console.log(`ok - ${text} (${Math.round((Date.now() - started) / 1_000)} s)`);
const site = await startSite({ adminEmail: "gestione@example.it" });
const { siteUrl, db, fake } = site;
const browser = await launchBrowser();

async function until(what, read, timeout = 12_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await Promise.resolve().then(read).catch(() => null);
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`Non è successo: ${what}`);
}

/** What a person notices on a phone: text cut off, buttons too small for a finger, fields that make Safari zoom in. */
const problems = (page) => page.evaluate(() => {
  const found = [];
  const limit = document.documentElement.clientWidth;
  const name = (one) => `${one.tagName.toLowerCase()} «${(one.getAttribute("aria-label") ?? one.textContent ?? "").trim().slice(0, 50)}»`;
  const seen = (one) => one.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !one.closest("[class*=hidden], [class*=trap], [class*=crowd]");
  const under = (one, x, y) => one.contains(document.elementFromPoint(x, y));
  // A small link can answer to a larger area than the one it draws.
  const easy = (one) => {
    one.scrollIntoView({ block: "center", behavior: "instant" });
    const box = one.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    let height = 1;
    for (let up = 1; under(one, x, y - up); up += 1) height += 1;
    for (let down = 1; under(one, x, y + down); down += 1) height += 1;
    return height >= 31;
  };
  if (document.documentElement.scrollWidth > limit) found.push(`la pagina scorre di lato (${document.documentElement.scrollWidth} su ${limit})`);
  const open = document.querySelector("dialog[open]");
  const all = [...(open ?? document.body).querySelectorAll("*")].filter((one) => one.closest("header, main, footer, dialog") && seen(one));
  for (const one of all) {
    const box = one.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    if ((box.right > limit + 1 || box.left < -1) && !one.closest("pre, table, [data-table], svg, [class*=strip], [class*=siteData]")) found.push(`esce dallo schermo: ${name(one)}`);
    if (one.matches("input:not([type=checkbox], [type=radio], [type=file], [type=hidden]), textarea, select") && parseFloat(getComputedStyle(one).fontSize) < 16) found.push(`Safari ingrandisce la pagina: ${name(one)}`);
    if (one.matches("label") && one.scrollWidth > one.clientWidth + 1) found.push(`il testo esce dal riquadro: ${name(one)}`);
    // Links inside a sentence follow the text.
    if (one.matches("button, summary, a[class], header a, nav a, footer div a") && !one.closest("p, li > a > *") && Math.min(box.width, box.height) < 32 && !easy(one)) found.push(`troppo piccolo per un dito, ${Math.round(box.width)}x${Math.round(box.height)}: ${name(one)}`);
  }
  // Two controls one on top of the other.
  const controls = [...document.querySelectorAll("body > * header a, body > * header button")].filter(seen).map((one) => [one, one.getBoundingClientRect()])
    .filter(([one, box]) => box.width && under(one, box.left + box.width / 2, box.top + box.height / 2));
  controls.forEach(([one, a], index) => controls.slice(index + 1).forEach(([other, b]) => {
    if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) found.push(`${name(one)} sta sopra ${name(other)}`);
  }));
  scrollTo(0, 0);
  return [...new Set(found)].slice(0, 8);
});

try {
  // People and texts, long ones included, written straight into the database.
  const addPerson = async (nome, ruolo, stato = "attivo") => {
    const [{ id }] = await db`insert into dvns_os.iscritti (nome, email, motivo, informativa, stato, ruolo, bio) values (${nome}, ${`${ruolo}-${stato}@example.it`}, 'Vorrei capire meglio come vengono spesi i soldi nella mia città.', '2026-12-27', ${stato}, ${ruolo}, 'Mi occupo di scuole e trasporti.') returning id`;
    const secret = createHash("sha256").update(`${nome}-prova`).digest("base64url");
    return { id, nome, secret };
  };
  const LONG = "Quanto costa davvero la manutenzione straordinaria degli edifici scolastici nei Comuni sotto i cinquemila abitanti?";
  const member = await addPerson("Massimiliano Bartolomeo Rossi", "iscritto");
  const admin = await addPerson("Domenico", "admin");
  await addPerson("Francesca in attesa", "iscritto", "in_attesa");
  const discussion = async (titolo, stato) => (await db`insert into dvns_os.discussioni (autore_id, origine, titolo, testo, stato) values (${member.id}, 'os', ${titolo}, ${`Nel mio comune **nessuno** lo sa.\n\nhttps://www.esempio.it/${"documento-molto-lungo-".repeat(8)}\n\n- Prima domanda\n- Seconda domanda`}, ${stato}) returning id`)[0].id;
  const main = await discussion(LONG, "pubblica");
  await discussion("Una proposta che aspetta una risposta", "in_attesa");
  // As many as they can be, with the longest names: they have to fit on a phone.
  await db`insert into dvns_os.discussioni_argomenti (discussione_id, argomento) select id, unnest(array['segnalazioni', 'dati-mancanti', 'politica', 'giustizia', 'pnrr']) from dvns_os.discussioni`;
  let parent = null;
  for (let depth = 0; depth < 7; depth += 1) {
    [{ id: parent }] = await db`insert into dvns_os.commenti (discussione_id, origine, padre_id, autore_id, testo) values (${main}, 'os', ${parent}, ${depth % 2 ? member.id : admin.id}, ${`Risposta numero ${depth + 1}, con una parola lunghissima: ${"precipitevolissimevolmente".repeat(3)}`}) returning id`;
  }
  for (const tipo of ["commento", "risposta", "approvata", "non_approvata"]) await db`insert into dvns_os.notifiche (iscritto_id, tipo, discussione_id, da, nota) values (${member.id}, ${tipo}, ${main}, 'Domenico', 'Servono fonti ufficiali prima di pubblicarla.')`;

  // Visitors read a copy kept for a minute: a notice from GitHub renews it.
  const issue = fake.addIssue({ title: "Mostrare i tempi di attesa degli ospedali", body: "I dati sono sparsi.", user: { login: "carla-gh", id: 55, type: "User" }, labels: [{ name: "salute" }] });
  assert.equal(await fake.deliver("issues", { action: "opened", issue: fake.publicIssue(issue) }), 200);

  const PUBLIC = [["/forum", "elenco"], [`/forum/d/${main}`, "discussione"], ["/forum/entra", "entra"], ["/forum/iscriviti", "iscriviti"], ["/forum/app", "app"], ["/forum/regole", "regole"], ["/forum/privacy", "privacy"], ["/forum/come-funziona", "come-funziona"], ["/forum/feedback", "feedback"], ["/forum?cerca=manutenzione", "ricerca"], [`/forum/u/${encodeURIComponent(member.nome)}`, "persona"]];
  const MEMBER = [["/forum", "elenco"], [`/forum/d/${main}`, "discussione"], ["/forum/nuova", "nuova"], ["/forum/notifiche", "notifiche"], ["/forum/app", "app"], ["/forum/profilo", "profilo"], ["/forum/profilo/modifica", "modifica"], ["/forum/agente", "agente"]];
  const ADMIN = [["/forum/amministrazione", "amministrazione"], [`/forum/u/${encodeURIComponent(member.nome)}`, "persona"]];
  const all = [];
  for (const [phone, width, height, agent] of PHONES) {
    await Promise.all([["visitatore", null, PUBLIC], ["iscritto", member, MEMBER], ["admin", admin, ADMIN]].map(async ([who, person, pages]) => {
      const context = await browser.createBrowserContext();
      const page = await context.newPage();
      await page.setUserAgent({ userAgent: agent });
      await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: width > height });
      await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
      const diagnostics = installDiagnostics(page, { label: `${who} ${phone}`, baseUrl: new URL(siteUrl) });
      if (person) {
        await db`insert into dvns_os.sessioni (impronta, iscritto_id, scade) values (${createHash("sha256").update(person.secret).digest("hex")}, ${person.id}, now() + interval '1 hour') on conflict do nothing`;
        await context.setCookie({ name: "dvns_os", value: person.secret, domain: "127.0.0.1", path: "/", httpOnly: true });
      }
      const look = async (label) => {
        // The public address is longer than the local one.
        if (label === "agente") await page.$$eval("details", (list) => list.forEach((one) => { one.open = true; }));
        if (label === "agente") await page.$$eval("main code", (all) => all.forEach((one) => { one.textContent = one.textContent.replace(/http:\/\/127\.0\.0\.1:\d+/u, "https://forum.dovevannoinostrisoldi.com"); }));
        for (const problem of await problems(page)) all.push(`${phone} ${width}px, ${who}, ${label}: ${problem}`);
        await page.screenshot({ path: `artifacts/browser/os-telefono-${phone}-${who}-${label}.png`, fullPage: label === "agente" });
      };
      const tap = async (selector) => {
        const target = await until(`${who} ${phone} trova ${selector}`, async () => { for (const one of await page.$$(selector)) if (await one.isVisible()) return one; return null; });
        await target.evaluate((one) => { if (!one.closest("header, dialog")) one.scrollIntoView({ block: "center", behavior: "instant" }); });
        await target.tap();
      };
      for (const [path, label] of pages) {
        const response = await page.goto(siteUrl + path, { waitUntil: "networkidle0" });
        assert.equal(response.status(), 200, `${who} ${path}`);
        assert.equal(new URL(page.url()).pathname, path.split("?")[0], `${who} resta su ${path}`);
        if (label === "elenco") assert.ok((await page.$eval("main", (one) => one.innerText)).includes(LONG), `${who} vede le discussioni`);
        await look(label);
        if (label === "nuova") for (const group of ["categoria", "argomento"]) {
          await tap(`details[data-group=${group}] > summary`);
          await tap(`details[data-group=${group}] label:last-child`);
          await look(`nuova-${group}`);
        }
      }
      if (who === "admin") {
        await page.goto(`${siteUrl}/forum/amministrazione`, { waitUntil: "networkidle0" });
        await page.$$eval("details", (list) => list.forEach((one) => { one.open = true; }));
        await look("amministrazione-aperta");
      } else {
        await page.goto(`${siteUrl}/forum`, { waitUntil: "networkidle0" });
        await tap('::-p-aria([name="Menu"][role="button"])');
        await until("il menu si apre", () => page.$("dialog[open]"));
        await look("menu");
        // The last entry must be reachable with a finger.
        const last = await page.$$eval("dialog a", (links) => { const one = links.at(-1); one.scrollIntoView({ block: "end", behavior: "instant" }); const box = one.getBoundingClientRect(); return box.bottom <= innerHeight + 1 && box.top >= 0; });
        if (!last) all.push(`${phone} ${width}px, ${who}: l'ultima voce del menu non si raggiunge`);
        await tap('dialog ::-p-aria([name="App e notifiche"][role="link"])');
        await until("il menu porta alla pagina e si chiude", async () => new URL(page.url()).pathname === "/forum/app" && !(await page.$("dialog[open]")));
        const text = await until("la pagina dice come installare", async () => { const value = await page.$eval("main", (one) => one.innerText); return /tocca/u.test(value) && value; });
        assert.match(text, agent === IPHONE ? /In Safari, tocca Condividi/u : /Apri il menu di Chrome/u);
        await page.goto(`${siteUrl}/forum`, { waitUntil: "networkidle0" });
        await tap('::-p-aria([name="Cerca"][role="button"])');
        await until("la ricerca riceve il cursore", () => page.evaluate(() => document.activeElement?.type === "search"));
        await look("cerca");
        await page.goto(`${siteUrl}/forum/d/${main}`, { waitUntil: "networkidle0" });
        if (who === "iscritto") {
          await tap('article > div ::-p-aria([name="Altro"][role="button"])');
          await look("altro");
          await tap('::-p-aria([name="Rispondi"][role="button"])');
          await look("rispondi");
        }
      }
      await diagnostics.assertNoErrors();
      await context.close();
    }));
    step(`${phone}, ${width}x${height}`);
  }
  assert.deepEqual(all, [], "problemi sul telefono");
  console.log("Tutto a posto. Schermate in artifacts/browser/os-telefono-*.png");
} catch (error) {
  console.error(error?.actual?.length ? error.actual.join("\n") : error);
  process.exitCode = 1;
} finally {
  await closeBrowser(browser);
  await site.close();
}
