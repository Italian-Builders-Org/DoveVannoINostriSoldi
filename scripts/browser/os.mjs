/**
 * DVNS OS from sign-up to the GitHub issue and back, in a real browser.
 *
 *   npm run build
 *   DVNS_OS_TEST_ADMIN_URL=postgresql://postgres:pw@127.0.0.1:5432/postgres npm run test:browser:os
 *
 * Needs a local PostgreSQL where it can create a database; GitHub and the mail
 * service are fake. Screenshots and the server log go to artifacts/browser/.
 * With `--dev` it runs on `next dev`, without a build.
 */
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import postgres from "postgres";
import { startSite } from "../os/ambiente.mjs";
import { closeBrowser, installDiagnostics, launchBrowser } from "./harness.mjs";

const DESKTOP = { width: 1280, height: 900, deviceScaleFactor: 2 };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const ADMIN = "gestione@example.it";
const MEMBER = "bruna@example.it";
mkdirSync("artifacts/browser", { recursive: true });

const started = Date.now();
const step = (text) => console.log(`ok - ${text} (${Math.round((Date.now() - started) / 1_000)} s)`);
const dev = process.argv.includes("--dev");
const site = await startSite({ adminEmail: ADMIN, dev });
const { siteUrl, db, fake } = site;
const { state } = fake;
const browser = await launchBrowser();

/** Waits for something to become true, with a message that says what was missing. */
async function until(what, read, timeout = 12_000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try { last = await read(); } catch (error) { last = error; }
    if (last && !(last instanceof Error)) return last;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`Non è successo: ${what}${last instanceof Error ? ` (${last.message})` : ""}`);
}

class Person {
  static async open(name, viewport) {
    const person = new Person();
    person.name = name;
    person.context = await browser.createBrowserContext();
    await person.context.overridePermissions(siteUrl, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
    person.page = await person.context.newPage();
    await person.page.setViewport(viewport);
    await person.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "reduce" }]);
    // The development badge sits above the page and takes the clicks.
    if (dev) await person.page.evaluateOnNewDocument(() => addEventListener("DOMContentLoaded", () => {
      document.head.append(Object.assign(document.createElement("style"), { textContent: "nextjs-portal { display: none }" }));
    }));
    // The missing page draws the root layout again, and only the development build complains about its inline scripts.
    person.expected = dev ? [/Encountered a script tag while rendering/u] : [];
    person.diagnostics = installDiagnostics(person.page, { label: name, baseUrl: new URL(siteUrl) });
    return person;
  }
  async go(path) {
    await this.page.goto(siteUrl + path, { waitUntil: "networkidle0" });
  }
  text = () => this.page.$eval("main", (main) => main.innerText);
  sees = (text) => until(`${this.name} vede «${text}»`, async () => (await this.page.$eval("body", (body) => body.innerText)).includes(text));
  async noSees(text) { assert.ok(!(await this.page.$eval("body", (body) => body.innerText)).includes(text), `${this.name} non deve vedere «${text}»`); }
  /** Finds a control as a person does: by its visible or accessible name. */
  async control(name, role = "button", inside = "body") {
    return until(`${this.name} trova ${role} «${name}»`, async () => {
      const found = await this.page.$$(`${inside} ::-p-aria([name="${name}"][role="${role}"])`);
      for (const one of found) if (await one.isVisible()) return one;
      return null;
    });
  }
  async click(name, role, inside) { await (await this.control(name, role, inside)).click(); }
  async fill(label, value, inside = "") {
    const field = await until(`${this.name} trova il campo «${label}»`, () => this.page.$(`${inside} ::-p-xpath(//*[@id=//label[starts-with(normalize-space(.), "${label}")]/@for])`));
    await field.evaluate((element) => { element.value = ""; });
    await field.type(value);
  }
  async open(summary) { await this.page.click(`::-p-xpath(//summary[normalize-space(.)="${summary}"])`); }
  async choose(label, value) {
    const id = await this.page.$eval(`::-p-xpath(//label[normalize-space(.)="${label}"])`, (element) => element.htmlFor);
    await this.page.select(`[id="${id}"]`, value);
  }
  async at(path) { await until(`${this.name} arriva a ${path}`, () => new URL(this.page.url()).pathname === path); }
  async check() { await this.diagnostics.assertNoErrors((entry) => this.expected.some((pattern) => pattern.test(entry))); }
}
const mailsTo = (address) => state.mails.filter((mail) => mail.to[0] === address);
const lastCode = (address) => /Il tuo codice è (\d{6})/u.exec(mailsTo(address).at(-1)?.text ?? "")?.[1];

async function signUp(person, name, email, why) {
  await person.go("/os/iscriviti");
  await person.fill("Nome", name);
  await person.fill("Email", email);
  await person.fill("Perché vuoi partecipare?", why);
  await person.page.click("input[name=consenso]");
  await new Promise((resolve) => setTimeout(resolve, 3_100));
  await person.click("Manda la richiesta");
  await until("arriva il codice", () => lastCode(email));
  await person.sees("Abbiamo mandato un codice");
}
const makePicture = (page) => page.evaluate(() => {
  const canvas = document.createElement("canvas");
  Object.assign(canvas, { width: 2_400, height: 1_200 });
  const context = canvas.getContext("2d");
  context.fillStyle = "#dfe7e5"; context.fillRect(0, 0, 2_400, 1_200);
  context.fillStyle = "#22303c"; [420, 700, 560, 980].forEach((height, index) => context.fillRect(260 + index * 500, 1_120 - height, 320, height));
  return canvas.toDataURL("image/png").split(",")[1];
});
async function attachPicture(person, inside) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync("artifacts/browser/os-grafico.png", Buffer.from(await makePicture(person.page), "base64"));
  await (await person.page.$(`${inside} input[type=file]`)).uploadFile("artifacts/browser/os-grafico.png");
}

try {
  // Visitors, before anything exists ----------------------------------------------------------
  const visitor = await Person.open("Visitatore", MOBILE);
  await visitor.go("/os");
  await visitor.sees("Ancora nessuna discussione.");
  assert.equal(await visitor.page.$(".site-footer, .desktop-sidebar"), null, "la cornice del sito principale non compare");
  step("la pagina si apre senza account e senza la cornice del sito");

  // First administrator -----------------------------------------------------------------------
  const admin = await Person.open("Domenico", DESKTOP);
  await signUp(admin, "Domenico", ADMIN, "Gestisco DVNS OS");
  await admin.fill("Codice", lastCode(ADMIN) === "000000" ? "000001" : "000000");
  await admin.click("Conferma");
  await admin.sees("Il codice non è giusto.");
  await admin.fill("Codice", lastCode(ADMIN));
  await admin.click("Conferma");
  await admin.at("/os");
  await admin.go("/os/profilo");
  await admin.click("Amministrazione", "link");
  await admin.at("/os/amministrazione");
  step("chi gestisce entra con il codice ricevuto per email, un codice sbagliato no");

  // Existing issues ---------------------------------------------------------------------------
  const old = fake.addIssue({ title: "Mostrare i tempi di attesa degli ospedali", body: "Oggi i dati sono **sparsi**.\n\n- Regioni\n- ASL\n\n<img src=x onerror=alert(1)>\n\n[prova](javascript:alert(1))", user: { login: "carla-gh", id: 55, type: "User" }, labels: [{ name: "salute" }], created_at: new Date(Date.now() - 5 * 86_400_000).toISOString() });
  fake.addComment(old.number, { body: "Il Lazio li pubblica già.", user: { login: "marco-gh", id: 56, type: "User" } });
  fake.addComment(old.number, { body: "Deploy riuscito", user: { login: "vercel[bot]", id: 2, type: "Bot" } });
  fake.addIssue({ title: "Una pull request", body: "", pull_request: {}, user: { login: "carla-gh", id: 55, type: "User" } });
  await admin.go("/os/amministrazione");
  await admin.open("GitHub");
  await admin.click("Carica le issue aperte");
  await admin.sees("Lette 1 issue aperte da GitHub.");
  await visitor.go("/os");
  await visitor.sees("Mostrare i tempi di attesa degli ospedali");
  await visitor.noSees("Una pull request");
  await visitor.click("Mostrare i tempi di attesa degli ospedali", "link");
  await visitor.sees("Il Lazio li pubblica già.");
  await visitor.noSees("Deploy riuscito");
  assert.equal(await visitor.page.$("main img[src=x], main a[href^=javascript]"), null, "il testo di GitHub non porta codice nella pagina");
  step("le issue aperte entrano con i commenti, senza pull request, messaggi automatici o codice");

  // A new member ------------------------------------------------------------------------------
  const member = await Person.open("Bruna", MOBILE);
  await signUp(member, "Bruna", MEMBER, "Lavoro in un ospedale e vorrei capire i dati.");
  await member.fill("Codice", lastCode(MEMBER));
  await member.click("Conferma");
  await member.at("/os");
  await member.sees("La tua iscrizione è arrivata.");
  await member.go("/os/nuova");
  await member.at("/os");
  await until("avviso a chi gestisce", () => mailsTo(ADMIN).some((mail) => mail.subject.includes("da approvare")));
  await admin.go("/os/amministrazione");
  await admin.sees("Lavoro in un ospedale");
  assert.ok(!(await admin.page.content()).includes(MEMBER), "l'email non arriva nella pagina");
  await admin.click("Accetta");
  await admin.sees("Scrivi il motivo della decisione.");
  await admin.fill("Motivo", "Richiesta chiara");
  await admin.click("Accetta");
  await admin.sees("Iscrizione accettata.");
  await until("email di accettazione", () => mailsTo(MEMBER).some((mail) => mail.subject === "Puoi entrare in DVNS OS"));
  step("la nuova iscritta aspetta, chi gestisce la accetta con un motivo e non vede l'email");

  // Proposal, approval, issue -----------------------------------------------------------------
  await member.go("/os");
  await member.click("Proponi", "link");
  await member.at("/os/nuova");
  await member.click("Proponi");
  await until("il campo sbagliato riceve il focus", () => member.page.evaluate(() => document.activeElement?.getAttribute("name") === "titolo"));
  await member.fill("Titolo", "Perché la mensa cambia da scuola a scuola?");
  await member.choose("Argomento", "scuola");
  await member.fill("Testo", "Nel mio comune il **prezzo** raddoppia da un quartiere all'altro. @tutti sapete perché?");
  await attachPicture(member, "main");
  await member.fill("Descrivi l'immagine", "Quattro barre con i prezzi della mensa");
  await member.click("Proponi");
  await member.sees("Da approvare");
  const path = new URL(member.page.url()).pathname;
  assert.match(path, /^\/os\/d\/\d+$/u);
  await visitor.go("/os");
  await visitor.noSees("Perché la mensa cambia");
  visitor.expected.push(new RegExp(`404.*|${path}`, "u"));
  assert.equal((await visitor.page.goto(siteUrl + path)).status(), 404);
  assert.equal(state.issues.size, 2, "prima dell'approvazione non esce niente");
  await admin.go("/os/amministrazione");
  await admin.sees("aprirà questa issue su GitHub");
  await admin.page.screenshot({ path: "artifacts/browser/os-approvazione-1280.png", fullPage: true });
  await admin.fill("Motivo", "Tema utile e senza dati personali");
  await admin.click("Approva e apri su GitHub");
  await admin.sees("Approvata: ora è pubblica");
  const issue = await until("la issue si apre", () => [...state.issues.values()].find((entry) => entry.title.startsWith("Perché la mensa")));
  assert.deepEqual(issue.labels, [{ name: "DVNS OS" }]);
  assert.match(issue.body, /_Proposta da Bruna su \[DVNS OS\]/u);
  assert.match(issue.body, /!\[Quattro barre con i prezzi della mensa\]\(http/u);
  assert.ok(!issue.body.includes("@tutti"), "nessuna notifica partita per sbaglio su GitHub");
  await until("GitHub ci avvisa della stessa issue", () => state.webhooks.length > 0);
  await visitor.go("/os");
  await visitor.sees("Perché la mensa cambia da scuola a scuola?");
  assert.equal(Number((await db`select count(*) from dvns_os.discussioni where gh_numero = ${issue.number}`)[0].count), 1, "nessun doppione");
  await visitor.go(path);
  assert.ok(await visitor.page.$eval("article img", (image) => image.naturalWidth > 0 && image.naturalWidth <= 1_600), "l'immagine si vede, rimpicciolita");
  await visitor.sees(`GitHub #${issue.number}`);
  step("la proposta resta tra gli iscritti, poi l'approvazione apre la issue una volta sola");

  // Comments in both directions ----------------------------------------------------------------
  const outside = fake.addComment(issue.number, { body: "Dipende dagli appalti dei singoli istituti.", user: { login: "marco-gh", id: 56, type: "User" } });
  const event = { action: "created", issue: fake.publicIssue(issue), comment: outside };
  assert.equal(await fake.deliver("issue_comment", event, "un-segreto-sbagliato-ma-lungo"), 401);
  assert.equal(await fake.deliver("issue_comment", event), 200);
  assert.equal(await fake.deliver("issue_comment", event), 200);
  await member.go(path);
  await member.sees("Dipende dagli appalti");
  assert.equal((await member.text()).split("Dipende dagli appalti").length, 2, "un avviso ripetuto non crea un doppione");
  await member.click("Rispondi");
  await member.fill("La tua risposta", "Grazie, dove si trovano?");
  await member.click("Rispondi", "button", "main form");
  await member.sees("Grazie, dove si trovano?");
  const sent = await until("la risposta esce", () => [...state.comments.values()].find((comment) => comment.body.includes("Grazie, dove si trovano?")));
  assert.match(sent.body, /^\*\*Bruna\*\* su \[DVNS OS\]/u);
  assert.match(sent.body, /> \*\*marco-gh:\*\* Dipende dagli appalti/u);
  const nested = await member.page.$eval("main li li", (item) => item.innerText);
  assert.ok(nested.includes("Grazie, dove si trovano?"), "la risposta sta sotto il commento");
  step("i commenti passano nei due sensi, senza doppioni, e un avviso firmato male viene rifiutato");

  // Votes, saved, share, notices ---------------------------------------------------------------
  await admin.go(path);
  const up = await admin.control("Vota a favore");
  await up.focus();
  await admin.page.keyboard.press("Enter");
  await until("il voto arriva", async () => (await db`select voti from dvns_os.discussioni where gh_numero = ${issue.number}`)[0].voti === 1);
  await admin.page.keyboard.press("Enter");
  await until("il secondo clic toglie il voto", async () => (await db`select voti from dvns_os.discussioni where gh_numero = ${issue.number}`)[0].voti === 0);
  await admin.page.keyboard.press("Enter");
  await until("il voto torna", async () => (await db`select voti from dvns_os.discussioni where gh_numero = ${issue.number}`)[0].voti === 1);
  const downs = await admin.page.$$(`li ::-p-aria([name="Vota contro"][role="button"])`);
  await downs[0].click();
  await until("voto contro al commento", async () => (await db`select voti from dvns_os.commenti where gh_id = ${outside.id}`)[0].voti === -1);
  await member.go(path);
  assert.ok(await member.page.$eval(`::-p-aria([name="Vota a favore"][role="button"])`, (button) => button.disabled), "nessuno vota i propri testi");
  await member.click("Salva");
  await member.control("Salvata");
  await member.go("/os/profilo?vista=salvati");
  await member.sees("Perché la mensa cambia");
  await admin.click("Condividi", "button", "article > div");
  await admin.click("Copia link");
  await admin.control("Copiato");
  assert.equal(await admin.page.evaluate(() => navigator.clipboard.readText()), siteUrl + path);
  await admin.fill("Scrivi un commento", "Ne parliamo anche per la mia scuola.");
  await admin.click("Commenta");
  await until("notifica del commento", async () => (await db`select tipo from dvns_os.notifiche where tipo = 'commento'`).length === 1);
  await member.go("/os/notifiche");
  await member.sees("Domenico ha commentato");
  await member.sees("è stata approvata");
  await member.go("/os");
  assert.equal(await member.page.$("nav[aria-label=Principale] a[href='/os/notifiche'] span"), null, "le notifiche lette non si contano più");
  step("voti da tastiera, voto contro, salvataggio, condivisione e notifiche");

  // Search and topics ----------------------------------------------------------------------------
  await visitor.go("/os");
  assert.equal(await visitor.page.$("input[type=search]"), null, "la ricerca compare solo a chi la chiede");
  await visitor.click("Cerca");
  await visitor.page.keyboard.type("ospedali");
  await visitor.page.keyboard.press("Enter");
  await until("la ricerca lascia solo i risultati", async () => new URL(visitor.page.url()).searchParams.get("cerca") === "ospedali" && !(await visitor.text()).includes("Perché la mensa"));
  await visitor.sees("Mostrare i tempi di attesa degli ospedali");
  await visitor.click("Mostra tutte", "link");
  await visitor.sees("Perché la mensa cambia");
  await visitor.click("Scuola", "link");
  await until("l'argomento filtra l'elenco", async () => !(await visitor.text()).includes("ospedali"));
  await visitor.sees("Perché la mensa cambia");
  step("la ricerca si apre a richiesta e un argomento mostra solo le sue discussioni");

  // Report and take down ------------------------------------------------------------------------
  await member.go(path);
  const reported = `#c${(await db`select id from dvns_os.commenti where gh_id = ${outside.id}`)[0].id}`;
  await member.click("Altro", "button", reported);
  await member.click("Segnala", "button", reported);
  await member.click("Manda", "button", reported);
  await member.sees("Segnalazione inviata.");
  await admin.go("/os/amministrazione");
  await admin.sees("Dipende dagli appalti dei singoli istituti.");
  await admin.fill("Motivo", "Prova della rimozione");
  await admin.click("Togli dal forum");
  await admin.sees("Tolto dal forum.");
  await visitor.go(path);
  await visitor.sees("Commento rimosso");
  await visitor.noSees("Dipende dagli appalti dei");
  await visitor.sees("Grazie, dove si trovano?");
  step("una segnalazione porta alla rimozione, e le risposte restano al loro posto");

  // Linked GitHub account and profile ------------------------------------------------------------
  await member.go("/os/profilo/modifica");
  await member.click("Collega GitHub", "link");
  await member.sees("Account GitHub collegato.");
  assert.equal(state.authorizeSeen.code_challenge_method, "S256");
  assert.ok(!(await db`select token from dvns_os.account_github`)[0].token.includes("bruna-token"), "il permesso è cifrato");
  await member.go("/os/profilo/modifica");
  await member.click("Ricci");
  await member.click("Viso");
  await member.click("Occhiali");
  await member.fill("Due righe su di te", "Infermiera, mi occupo di dati sanitari.");
  await member.page.screenshot({ path: "artifacts/browser/os-avatar-390.png", fullPage: true });
  await member.click("Salva");
  await member.at("/os/profilo");
  await member.sees("Infermiera, mi occupo di dati sanitari.");
  await visitor.go("/os/u/Bruna");
  await visitor.sees("Infermiera, mi occupo di dati sanitari.");
  await visitor.sees("1 punto");
  await member.go(path);
  await member.fill("Scrivi un commento", "Questo esce con il mio nome.");
  await member.click("Commenta");
  const own = await until("commento a nome proprio", () => [...state.comments.values()].find((comment) => comment.body.startsWith("Questo esce con il mio nome.")));
  assert.equal(own.user.login, "bruna-dev");
  step("con GitHub collegato i commenti escono a nome della persona, e il profilo è visibile a tutti");

  // Feedback ------------------------------------------------------------------------------------
  await visitor.go("/os/feedback");
  await visitor.fill("Cosa manca o non funziona?", "Mi piacerebbe una sezione sui concorsi pubblici.");
  await visitor.fill("Email", "paola@example.it");
  await visitor.click("Manda");
  await visitor.sees("Il tuo messaggio è arrivato.");
  const feedback = await until("il feedback arriva per email", () => mailsTo(ADMIN).find((mail) => mail.subject.startsWith("Feedback DVNS OS")));
  assert.equal(feedback.reply_to, "paola@example.it");
  assert.match(feedback.text, /sezione sui concorsi pubblici/u);
  step("il feedback di chi non ha un account arriva per email a chi gestisce");

  // GitHub does not answer -------------------------------------------------------------------------
  state.fail = "dopo";
  const before = state.comments.size;
  await admin.go(path);
  await admin.fill("Scrivi un commento", "Scritto mentre GitHub non rispondeva.");
  await admin.click("Commenta");
  await admin.sees("Scritto mentre GitHub non rispondeva.");
  await until("GitHub lo riceve ma la risposta si perde", () => state.comments.size === before + 1);
  await until("l'errore resta segnato", async () => (await db`select 1 from dvns_os.commenti where gh_errore is not null and testo like 'Scritto mentre%'`).length > 0);
  state.fail = null;
  await admin.go("/os/amministrazione");
  await admin.click("Invia di nuovo a GitHub");
  await until("il commento è collegato", async () => (await db`select gh_id from dvns_os.commenti where testo like 'Scritto mentre%'`)[0].gh_id !== null);
  assert.equal(state.comments.size, before + 1, "il secondo tentativo non crea un doppione");
  step("se GitHub perde la risposta, il nuovo tentativo non scrive due volte");

  // The issue closes on GitHub -------------------------------------------------------------------------
  issue.state = "closed";
  await fake.deliver("issues", { action: "closed", issue: fake.publicIssue(issue) });
  await visitor.go(path);
  await visitor.sees(`GitHub #${issue.number}, chiusa`);
  step("la issue chiusa su GitHub risulta chiusa anche qui");

  // Pictures of every page, overflow and dark theme ---------------------------------------------------
  const pages = [[visitor, "/os", "elenco"], [visitor, path, "discussione"], [visitor, "/os/iscriviti", "iscriviti"], [visitor, "/os/entra", "entra"],
    [visitor, "/os/come-funziona", "come-funziona"], [visitor, "/os/privacy", "privacy"], [visitor, "/os/feedback", "feedback"],
    [member, "/os", "elenco-iscritto"], [member, path, "discussione-iscritto"], [member, "/os/nuova", "nuova"], [member, "/os/notifiche", "notifiche"], [member, "/os/profilo", "profilo"], [member, "/os/profilo/modifica", "profilo-modifica"],
    [admin, "/os/amministrazione", "amministrazione"]];
  for (const [viewport, size] of [[MOBILE, 390], [{ width: 768, height: 1_000 }, 768], [DESKTOP, 1_280]]) {
    for (const person of [visitor, member, admin]) await person.page.setViewport(viewport);
    for (const theme of size === 768 ? ["light"] : ["light", "dark"]) {
      for (const person of [visitor, member, admin]) await person.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }, { name: "prefers-reduced-motion", value: "reduce" }]);
      // One page after the other for each person, the three people together.
      await Promise.all([visitor, member, admin].map(async (person) => { for (const [, address, name] of pages.filter(([who]) => who === person)) {
        await person.go(address);
        const wide = await person.page.evaluate(() => {
          const limit = document.documentElement.clientWidth;
          return [...document.querySelectorAll("main *, header *, footer *")].filter((element) => {
            const box = element.getBoundingClientRect();
            return box.width > 0 && box.right > limit + 1 && !element.closest("[data-table], pre, [class*=hidden], [class*=trap]");
          }).slice(0, 3).map((element) => element.outerHTML.slice(0, 120));
        });
        assert.deepEqual(wide, [], `${name} a ${size}px esce dallo schermo`);
        assert.equal((await person.page.$$("h1")).length, 1, `${name} ha un titolo`);
        if (size !== 768) await person.page.screenshot({ path: `artifacts/browser/os-${name}-${size}${theme === "dark" ? "-scuro" : ""}.png`, fullPage: true });
      } }));
    }
  }
  step("tutte le pagine stanno nello schermo a 390, 768 e 1280 px, chiare e scure");

  // Leaving ---------------------------------------------------------------------------------------------
  await member.go("/os/profilo/modifica");
  await member.page.click("details > summary");
  await member.page.click("input[name=conferma]");
  await member.click("Cancella l'account");
  await member.at("/os");
  await until("la issue viene svuotata", () => issue.title === "Discussione rimossa" && !issue.body.includes("mensa"));
  await until("i suoi commenti spariscono da GitHub", () => ![...state.comments.values()].some((comment) => /Grazie, dove si trovano|Questo esce con il mio nome/u.test(comment.body)));
  assert.equal((await db`select 1 from dvns_os.iscritti where email = ${MEMBER}`).length, 0);
  assert.equal((await db`select 1 from dvns_os.immagini`).length, 0);
  assert.equal((await visitor.page.goto(siteUrl + path)).status(), 404);
  step("chi cancella l'account porta via testi, immagine ed email, anche da GitHub");

  // Permissions -------------------------------------------------------------------------------------------
  const web = postgres(site.webUrl, { max: 1, onnotice: () => {} });
  for (const table of ["iscritti", "codici", "sessioni", "account_github", "discussioni", "registro"]) {
    await assert.rejects(web.unsafe(`select 1 from dvns_os.${table}`), /permission denied/u);
  }
  await assert.rejects(web.unsafe("select dvns_os.da_decidere('nessuno')"), /non_entrato/u);
  await web.end();
  const log = site.log();
  for (const secret of [ADMIN, MEMBER, "paola@example.it", "bruna-token", "Lavoro in un ospedale"]) assert.ok(!log.includes(secret), `il log non contiene «${secret}»`);
  step("il sito non legge le tabelle e i log non contengono dati personali");

  for (const person of [visitor, member, admin]) await person.check();
  console.log(`Tutto a posto. Schermate in artifacts/browser/os-*.png`);
} catch (error) {
  for (const [index, context] of browser.browserContexts().entries()) {
    for (const page of await context.pages()) await page.screenshot({ path: `artifacts/browser/os-errore-${index}.png`, fullPage: true }).catch(() => undefined);
  }
  console.error(error);
  console.error(site.log().slice(-2_500));
  process.exitCode = 1;
} finally {
  await closeBrowser(browser);
  await site.close();
}
