/**
 * DVNS Forum from sign-up to the GitHub issue and back, in a real browser.
 *
 *   DVNS_OS_OPEN=1 npm run build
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
  async click(name, role, inside) {
    const control = await this.control(name, role, inside);
    // Away from the bar that stays at the top, as a person would do.
    await control.evaluate((element) => { if (!element.closest("header, dialog, nav")) element.scrollIntoView({ block: "center", behavior: "instant" }); });
    await control.click();
  }
  async fill(label, value, inside = "") {
    const field = await until(`${this.name} trova il campo «${label}»`, () => this.page.$(`${inside} ::-p-xpath(//*[@id=//label[starts-with(normalize-space(.), "${label}")]/@for])`));
    await field.evaluate((element) => { element.value = ""; });
    await field.type(value);
  }
  async open(summary) { await this.page.click(`::-p-xpath(//summary[normalize-space(.)="${summary}"])`); }
  async at(path) { await until(`${this.name} arriva a ${path}`, () => new URL(this.page.url()).pathname === path); }
  /**
   * The real push service is not reachable from here, so the browser gets the address of the fake one.
   * Permission, worker, page and notification are the real ones.
   */
  async givePhone() {
    this.phone = fake.addPhone();
    await this.context.overridePermissions(siteUrl, ["notifications", "clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
    await this.page.evaluateOnNewDocument(({ address, p256dh, auth }) => {
      const bytes = (text) => Uint8Array.from(atob(text.replace(/-/gu, "+").replace(/_/gu, "/")), (letter) => letter.charCodeAt(0)).buffer;
      const read = () => {
        const key = localStorage.getItem("prova-chiave");
        return key && { endpoint: address, options: { applicationServerKey: bytes(key) }, getKey: (name) => bytes(name === "auth" ? auth : p256dh), unsubscribe: async () => { localStorage.removeItem("prova-chiave"); return true; } };
      };
      PushManager.prototype.getSubscription = async () => read();
      PushManager.prototype.subscribe = async ({ userVisibleOnly, applicationServerKey }) => {
        if (!userVisibleOnly) throw new Error("Chrome vuole notifiche visibili");
        localStorage.setItem("prova-chiave", btoa(String.fromCharCode(...applicationServerKey)).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, ""));
        return read();
      };
    }, { address: this.phone.address, p256dh: this.phone.p256dh, auth: this.phone.auth });
  }
  async pick(...topics) {
    // One menu at a time, as with the mouse. Esc closes it and the button is ready again.
    for (const topic of topics) {
      const menu = await this.page.$(`details:has(> div input[name=argomenti][value="${topic}"])`);
      if (!await menu.evaluate((element) => element.open)) {
        const button = await menu.$("summary");
        await button.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
        await button.click();
      }
      const box = await this.page.$(`input[name=argomenti][value="${topic}"]`);
      // Away from the bar at the top, which stays over the page and would take the click.
      await box.evaluate((element) => element.scrollIntoView({ block: "center", behavior: "instant" }));
      await box.click();
    }
    await this.page.keyboard.press("Escape");
    assert.ok(await this.page.evaluate(() => !document.querySelector("main form details[open]") && document.activeElement.matches("main form summary")), "Esc chiude il menu a tendina");
  }
  received = () => state.pushes.filter((one) => one.phone === this.phone);
  async check() { await this.diagnostics.assertNoErrors((entry) => this.expected.some((pattern) => pattern.test(entry))); }
}
const mailsTo = (address) => state.mails.filter((mail) => mail.to[0] === address);
const lastCode = (address) => /Il tuo codice è (\d{6})/u.exec(mailsTo(address).at(-1)?.text ?? "")?.[1];

async function signUp(person, name, email, why, link = "github.com/prova") {
  await person.go("/forum/iscriviti");
  await person.fill("Nome", name);
  await person.fill("Email", email);
  await person.fill("Perché vuoi partecipare?", why);
  await person.fill("Un tuo profilo pubblico", link);
  await person.page.click("input[name=consenso]");
  await new Promise((resolve) => setTimeout(resolve, 3_100));
  await person.click("Manda la richiesta");
  await until("arriva il codice", () => lastCode(email));
  await person.sees("Controlla la tua email");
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
  await visitor.go("/forum");
  await visitor.sees("Ancora nessuna discussione.");
  assert.equal(await visitor.page.$(".site-footer, .desktop-sidebar"), null, "la cornice del sito principale non compare");
  step("la pagina si apre senza account e senza la cornice del sito");

  // First administrator -----------------------------------------------------------------------
  const admin = await Person.open("Domenico", DESKTOP);
  await signUp(admin, "Domenico", ADMIN, "Gestisco DVNS Forum");
  await admin.fill("Codice", lastCode(ADMIN) === "000000" ? "000001" : "000000");
  await admin.click("Conferma");
  await admin.sees("Il codice non è corretto.");
  await admin.fill("Codice", lastCode(ADMIN));
  await admin.click("Conferma");
  await admin.at("/forum");
  await admin.click("Amministrazione", "link");
  await admin.at("/forum/amministrazione");
  step("chi gestisce entra con il codice ricevuto per email, un codice sbagliato no");

  // Existing issues ---------------------------------------------------------------------------
  const old = fake.addIssue({ title: "Mostrare i tempi di attesa degli ospedali", body: "Oggi i dati sono **sparsi**.\n\n- Regioni\n- ASL\n\n<img src=x onerror=alert(1)>\n\n[prova](javascript:alert(1))", user: { login: "carla-gh", id: 55, type: "User" }, labels: [{ name: "salute" }], created_at: new Date(Date.now() - 5 * 86_400_000).toISOString() });
  fake.addComment(old.number, { body: "Il Lazio li pubblica già.", user: { login: "marco-gh", id: 56, type: "User" } });
  fake.addComment(old.number, { body: "Deploy riuscito", user: { login: "vercel[bot]", id: 2, type: "Bot" } });
  const pull = fake.addIssue({ title: "Una pull request", body: "", pull_request: {}, user: { login: "carla-gh", id: 55, type: "User" } });
  await admin.go("/forum/amministrazione");
  await admin.open("GitHub");
  // Someone touches an issue older than the forum: it stays out until the administrator picks it.
  assert.equal(await fake.deliver("issues", { action: "labeled", issue: fake.publicIssue(old) }), 200);
  assert.equal(await fake.deliver("issue_comment", { action: "created", issue: fake.publicIssue(old), comment: [...state.comments.values()][0] }), 200);
  assert.equal(Number((await db`select count(*) from dvns_os.discussioni`)[0].count), 0, "una issue vecchia non entra da sola");
  for (const [typed, reply] of [["ciao", "Scrivi il numero della issue"], ["999", "non c'è una issue con il numero 999"], [String(pull.number), `non c'è una issue con il numero ${pull.number}`]]) {
    await admin.fill("Aggiungi una issue al forum", typed);
    await admin.click("Aggiungi");
    await admin.sees(reply);
  }
  await admin.fill("Aggiungi una issue al forum", `#${old.number}`);
  await admin.click("Aggiungi");
  await admin.sees(`La issue ${old.number} è nel forum.`);
  await visitor.go("/forum");
  await visitor.sees("Mostrare i tempi di attesa degli ospedali");
  await visitor.noSees("Una pull request");
  await visitor.click("Mostrare i tempi di attesa degli ospedali", "link");
  await visitor.sees("Il Lazio li pubblica già.");
  await visitor.noSees("Deploy riuscito");
  assert.equal(await visitor.page.$("main img[src=x], main a[href^=javascript]"), null, "il testo di GitHub non porta codice nella pagina");
  // From now on it follows GitHub like the others.
  const later = fake.addComment(old.number, { body: "Anche il Veneto.", user: { login: "marco-gh", id: 56, type: "User" } });
  await fake.deliver("issue_comment", { action: "created", issue: fake.publicIssue(old), comment: later });
  const recent = fake.addIssue({ title: "Una issue appena aperta", body: "Creata dopo il forum.", user: { login: "carla-gh", id: 55, type: "User" } });
  await fake.deliver("issues", { action: "opened", issue: fake.publicIssue(recent) });
  await visitor.page.reload({ waitUntil: "networkidle0" });
  await visitor.sees("Anche il Veneto.");
  await visitor.go("/forum");
  await visitor.sees("Una issue appena aperta");
  // Removed here: it does not come back.
  await db`update dvns_os.discussioni set stato = 'rimossa', motivo = 'Prova della rimozione', deciso_il = now() where gh_numero = ${recent.number}`;
  await admin.fill("Aggiungi una issue al forum", String(recent.number));
  await admin.click("Aggiungi");
  await admin.sees("è stata tolta dal forum");
  await db`delete from dvns_os.discussioni where gh_numero = ${recent.number}`;
  fake.state.issues.delete(recent.number);
  step("le issue vecchie entrano solo se le sceglie chi amministra, quelle nuove da sole, con i commenti e senza pull request, messaggi automatici o codice");

  // A new member ------------------------------------------------------------------------------
  const member = await Person.open("Bruna", MOBILE);
  await signUp(member, "Bruna", MEMBER, "Lavoro in un ospedale e vorrei capire i dati.", "www.linkedin.com/in/bruna-prova");
  await member.fill("Codice", lastCode(MEMBER));
  await member.click("Conferma");
  await member.at("/forum/iscriviti");
  await member.sees("Richiesta inviata");
  await member.click("Leggi le discussioni", "link");
  await member.at("/forum");
  await member.sees("Abbiamo ricevuto la tua iscrizione.");
  await member.go("/forum/nuova");
  await member.at("/forum");
  // Asking for a taken name gives one answer, whoever the email belongs to: it must not tell who has an account.
  const signUps = postgres(site.webUrl, { max: 1, onnotice: () => {} });
  for (const email of [MEMBER, "nessuno@example.it"]) {
    const [{ esito }] = await signUps`select dvns_os.richiedi_codice(gen_random_uuid(), 'x', ${email}, 'bruna', 'Prova', '2026-12-27', '{1,0,1,0,0,0}', 'https://x.com/prova', false) as esito`;
    assert.equal(esito, "nome_occupato", `la risposta per ${email} non dice se ha un account`);
  }
  await signUps.end();
  await until("avviso a chi gestisce", () => mailsTo(ADMIN).some((mail) => mail.subject.includes("da approvare")));
  await admin.go("/forum/amministrazione");
  await admin.sees("Lavoro in un ospedale");
  assert.ok(!(await admin.page.content()).includes(MEMBER), "l'email non arriva nella pagina");
  assert.deepEqual(await admin.page.$eval("a[href*='linkedin.com']", (link) => [link.href, link.firstChild.textContent, link.target, link.rel.includes("noreferrer")]),
    ["https://www.linkedin.com/in/bruna-prova", "linkedin.com/in/bruna-prova", "_blank", true], "chi decide apre il profilo della persona");
  await admin.page.screenshot({ path: "artifacts/browser/os-iscrizione-1280.png", fullPage: true });
  await visitor.go("/forum/u/Bruna");
  await visitor.noSees("bruna-prova");
  await admin.click("Rifiuta");
  await admin.sees("Scrivi il motivo della decisione.");
  await admin.click("Accetta");
  await admin.sees("Iscrizione accettata.");
  await until("email di accettazione", () => mailsTo(MEMBER).some((mail) => mail.subject === "Puoi entrare in DVNS Forum"));
  assert.equal((await db`select link from dvns_os.iscritti where email = ${MEMBER}`)[0].link, null, "dopo la decisione il link privato è cancellato");
  await visitor.go("/forum/u/Bruna");
  await visitor.sees("qui da");
  await visitor.noSees("bruna-prova");
  step("la nuova iscritta aspetta, chi gestisce legge motivo e link, la accetta senza scrivere un motivo e non vede l'email. Poi il link sparisce");

  // Proposal, approval, issue -----------------------------------------------------------------
  await member.go("/forum");
  await member.click("Proponi una discussione", "link");
  await member.at("/forum/nuova");
  await member.click("Proponi");
  await until("il campo sbagliato riceve il focus", () => member.page.evaluate(() => document.activeElement?.getAttribute("name") === "titolo"));
  await member.fill("Titolo", "Perché la mensa cambia da scuola a scuola?");
  await member.fill("Testo", "Nel mio comune il **prezzo** raddoppia da un quartiere all'altro. @tutti sapete perché?");
  await member.click("Proponi");
  await member.sees("Scegli almeno una categoria o un argomento.");
  await until("il menu da compilare riceve il focus", () => member.page.evaluate(() => document.activeElement.matches("details[data-group=categoria] > summary")));
  await member.page.keyboard.press("Enter");
  await member.page.keyboard.press("Tab");
  await member.page.keyboard.press("Space");
  assert.equal(await member.page.$$eval("input[name=argomenti]:checked", (boxes) => boxes.map((box) => box.value).join()), "segnalazioni", "si sceglie anche da tastiera");
  await member.page.keyboard.press("Space");
  await member.pick("segnalazioni", "analisi-dati", "scuola", "appalti", "soldi");
  await member.sees("Hai scelto 5 voci, il massimo.");
  assert.ok(await member.page.$eval("input[name=argomenti][value=salute]", (box) => box.disabled), "la sesta non si può scegliere");
  await member.pick("analisi-dati", "soldi");
  const picked = () => member.page.$$eval("input[name=argomenti]:checked", (boxes) => boxes.map((box) => box.value).join());
  await until("chi ne toglie due può sceglierne altre", async () => await picked() === "segnalazioni,appalti,scuola" && !(await member.page.$("input[name=argomenti]:disabled")));
  await attachPicture(member, "main");
  await member.fill("Descrivi l'immagine", "Quattro barre con i prezzi della mensa");
  await member.click("Proponi");
  await member.sees("Da approvare");
  const path = new URL(member.page.url()).pathname;
  assert.match(path, /^\/forum\/d\/\d+$/u);
  await visitor.go("/forum");
  await visitor.noSees("Perché la mensa cambia");
  visitor.expected.push(new RegExp(`404.*|${path}`, "u"));
  assert.equal((await visitor.page.goto(siteUrl + path)).status(), 404);
  assert.equal(state.issues.size, 2, "prima dell'approvazione non esce niente");
  await admin.go("/forum/amministrazione");
  await admin.sees("Perché la mensa cambia da scuola a scuola?");
  await admin.fill("Motivo", "Tema utile e senza dati personali");
  await admin.click("Approva");
  await admin.sees("Approvata: ora la vedono tutti.");
  await visitor.go("/forum");
  await visitor.sees("Perché la mensa cambia da scuola a scuola?");
  step("la proposta resta tra gli iscritti finché non viene approvata, poi la vedono tutti");

  // Someone asks for an issue -----------------------------------------------------------------
  const mensa = Number(path.split("/").at(-1));
  await member.go(path);
  await member.fill("Scrivi un commento", "Scritto quando la issue non c'era.");
  await member.click("Commenta");
  await until("il commento c'è", async () => (await db`select 1 from dvns_os.commenti where testo like 'Scritto quando%'`).length === 1);
  const ask = async (why) => {
    await member.go(path);
    await member.click("Altro", "button", "article > div");
    await member.click("Chiedi una issue su GitHub");
    if (why) await member.fill("Cosa c'è da fare?", why);
    await member.click("Manda la richiesta");
  };
  await ask("");
  await member.sees("Scrivi in due righe cosa bisogna fare.");
  await member.fill("Cosa c'è da fare?", "Raccogliere i prezzi di tutte le scuole.");
  await member.click("Manda la richiesta");
  await member.sees("Richiesta inviata.");
  await member.sees("Issue richiesta");
  await admin.go("/forum/amministrazione");
  await admin.sees("Raccogliere i prezzi di tutte le scuole.");
  await admin.fill("Motivo", "Prima decidiamo quali scuole");
  await admin.click("Non aprirla");
  await admin.sees("Non aperta.");
  await member.go("/forum/notifiche");
  await member.sees("non è stata approvata: Prima decidiamo quali scuole");
  await ask("Ci riprovo subito.");
  await member.sees("Riprova tra una settimana.");
  await db`update dvns_os.discussioni set issue_decisa_il = now() - interval '8 days' where id = ${mensa}`;
  await ask("Raccogliere i prezzi delle scuole di tre città.");
  await member.sees("Richiesta inviata.");
  assert.equal(state.issues.size, 2, "senza approvazione non si apre niente su GitHub");
  await admin.go("/forum/amministrazione");
  await admin.sees("Issue da aprire su GitHub");
  await admin.page.screenshot({ path: "artifacts/browser/os-richiesta-1280.png", fullPage: true });
  await admin.fill("Motivo", "Adesso è chiaro cosa fare");
  await admin.click("Apri la issue");
  await admin.sees("Approvata: la issue verrà aperta su GitHub.");
  const issue = await until("la issue si apre", () => [...state.issues.values()].find((entry) => entry.title.startsWith("Perché la mensa")));
  assert.deepEqual(issue.labels, [{ name: "DVNS Forum" }]);
  assert.match(issue.body, /_Proposta da Bruna su \[DVNS Forum\]/u);
  assert.match(issue.body, /!\[Quattro barre con i prezzi della mensa\]\(http/u);
  assert.ok(!issue.body.includes("@tutti"), "nessuna notifica partita per sbaglio su GitHub");
  await until("GitHub ci avvisa della stessa issue", () => state.webhooks.length > 0);
  assert.equal(Number((await db`select count(*) from dvns_os.discussioni where gh_numero = ${issue.number}`)[0].count), 1, "nessun doppione");
  await visitor.go(path);
  assert.ok(await visitor.page.$eval("article img", (image) => image.naturalWidth > 0 && image.naturalWidth <= 1_600), "l'immagine si vede, rimpicciolita");
  await visitor.sees(`GitHub #${issue.number}`);
  assert.equal([...state.comments.values()].filter((comment) => comment.issue === issue.number).length, 0, "i commenti di prima restano solo qui");
  step("la issue la chiede un iscritto, si apre solo dopo l'approvazione e una volta sola");

  // Comments in both directions ----------------------------------------------------------------
  const outside = fake.addComment(issue.number, { body: "Dipende dagli appalti dei singoli istituti.", user: { login: "marco-gh", id: 56, type: "User" } });
  const event = { action: "created", issue: fake.publicIssue(issue), comment: outside };
  assert.equal(await fake.deliver("issue_comment", event, "un-segreto-sbagliato-ma-lungo"), 401);
  assert.equal(await fake.deliver("issue_comment", event), 200);
  assert.equal(await fake.deliver("issue_comment", event), 200);
  await member.go(path);
  await member.sees("Dipende dagli appalti");
  assert.equal((await member.text()).split("Dipende dagli appalti").length, 2, "un avviso ripetuto non crea un doppione");
  const outsideId = `#c${(await db`select id from dvns_os.commenti where gh_id = ${outside.id}`)[0].id}`;
  await member.click("Rispondi", "button", outsideId);
  await member.fill("La tua risposta", "Grazie, dove si trovano?");
  await member.click("Rispondi", "button", `${outsideId} form`);
  await member.sees("Grazie, dove si trovano?");
  const sent = await until("la risposta esce", () => [...state.comments.values()].find((comment) => comment.body.includes("Grazie, dove si trovano?")));
  assert.match(sent.body, /^\*\*Bruna\*\* su \[DVNS Forum\]/u);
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
  // The button ignores a press while the vote before is still on its way.
  await admin.page.waitForNetworkIdle({ idleTime: 200 });
  await admin.page.keyboard.press("Enter");
  await until("il secondo clic toglie il voto", async () => (await db`select voti from dvns_os.discussioni where gh_numero = ${issue.number}`)[0].voti === 0);
  await admin.page.waitForNetworkIdle({ idleTime: 200 });
  await admin.page.keyboard.press("Enter");
  await until("il voto torna", async () => (await db`select voti from dvns_os.discussioni where gh_numero = ${issue.number}`)[0].voti === 1);
  await admin.click("Vota contro", "button", outsideId);
  await until("voto contro al commento", async () => (await db`select voti from dvns_os.commenti where gh_id = ${outside.id}`)[0].voti === -1);
  await member.go(path);
  assert.ok(await member.page.$eval(`::-p-aria([name="Vota a favore"][role="button"])`, (button) => button.disabled), "nessuno vota i propri testi");
  await member.click("Salva");
  await member.control("Salvata");
  await member.go("/forum/profilo?vista=salvati");
  await member.sees("Perché la mensa cambia");
  await admin.click("Condividi", "button", "article > div");
  await admin.click("Copia link");
  await admin.control("Copiato");
  assert.equal(await admin.page.evaluate(() => navigator.clipboard.readText()), siteUrl + path);
  await admin.fill("Scrivi un commento", "Ne parliamo anche per la mia scuola.");
  await admin.click("Commenta");
  await until("notifica del commento", async () => (await db`select tipo from dvns_os.notifiche where tipo = 'commento'`).length === 1);
  await member.go("/forum/notifiche");
  await member.sees("Domenico ha commentato");
  await member.sees("è stata approvata");
  await member.go("/forum");
  assert.equal(await member.page.$("nav[aria-label=Principale] a[href='/forum/notifiche'] span"), null, "le notifiche lette non si contano più");
  step("voti da tastiera, voto contro, salvataggio, condivisione e notifiche");

  // From one page to the next ----------------------------------------------------------------------
  await member.go("/forum?argomento=scuola");
  await member.click("Di cosa vuoi parlare?", "link");
  await member.at("/forum/nuova");
  assert.deepEqual(await member.page.$$eval("input[name=argomenti]:checked", (boxes) => boxes.map((box) => box.value)), ["scuola"], "l'argomento è già scelto");
  await member.fill("Titolo", "I prezzi della mensa scolastica");
  await member.sees("Forse se ne parla già qui");
  assert.equal(await member.page.$eval("form [aria-live] a", (link) => link.getAttribute("href")), path);
  await admin.go(path);
  await admin.fill("Scrivi un commento", `@Bruna guarda anche https://forum.dovevannoinostrisoldi.com${path} per favore. @Nessuno`);
  await admin.click("Commenta");
  await admin.sees("guarda anche");
  const inText = await until("il commento ha i suoi link", () => admin.page.$$eval("main li", (items, words) => {
    const links = [...(items.findLast((item) => item.innerText.includes(words))?.querySelectorAll("a") ?? [])].filter((link) => link.closest("p")).map((link) => [link.textContent, link.getAttribute("href")]);
    return links.length ? links : null;
  }, "guarda anche"));
  assert.deepEqual(inText.map(([words]) => words), ["@Bruna", `discussione ${mensa}`], "@nome porta solo a chi partecipa");
  assert.equal(inText[1][1], path, "un link al forum resta nel forum");
  await admin.click("@Bruna", "link");
  await until("si apre il profilo", async () => (await admin.page.$eval("h1", (title) => title.textContent)) === "Bruna");
  await visitor.go(path);
  await visitor.sees("I dati sul sito:");
  assert.match(await visitor.page.$eval("[class*=siteData] a", (link) => link.href), /^https:\/\/www\.dovevannoinostrisoldi\.com\/./u);
  // A page made during the build: its link is there only if the build ran with DVNS_OS_OPEN=1, as on Vercel.
  await visitor.go("/spese/sanita");
  assert.ok(await visitor.page.$("[data-section-continue] p a"), "manca il link al forum: la build va fatta con DVNS_OS_OPEN=1");
  assert.match(await visitor.page.$eval("[data-section-continue] p a", (link) => link.href), /\/forum\?argomento=salute$/u, "dai dati si arriva all'argomento giusto");
  // The English version of the site: its links to the forum are translated, what people write in the forum is not.
  const reader = await Person.open("chi legge in inglese", { width: 1280, height: 900, deviceScaleFactor: 1 });
  await reader.go("/?lang=en");
  await reader.sees("Enter the forum");
  await reader.go("/spese/sanita");
  await reader.sees("Discuss it in the forum");
  await reader.go("/forum");
  await until("il sito è in inglese", () => reader.page.evaluate(() => document.documentElement.lang === "en" && !("translating" in document.documentElement.dataset)));
  // At the root of forum.dovevannoinostrisoldi.com the site sees its home, a translated page: a known word must stay as written.
  assert.equal(await reader.page.evaluate(async () => {
    document.querySelector("#contenuto-principale").removeAttribute("data-italian");
    const word = Object.assign(document.createElement("p"), { textContent: "Salute" });
    document.querySelector("main").append(word);
    await new Promise((done) => setTimeout(done, 300));
    return word.textContent;
  }), "Salute", "i testi del forum non si traducono");
  await reader.context.close();
  step("argomento già scelto, discussioni simili, nomi e link nei testi, passaggio dal sito al forum e ritorno");


  // The app and the notices on the phone -----------------------------------------------------------
  const visitorSession = await visitor.context.newPage();
  await visitorSession.goto(`${siteUrl}/forum`, { waitUntil: "networkidle0" });
  const cdp = await visitorSession.createCDPSession();
  const manifest = await cdp.send("Page.getAppManifest");
  assert.deepEqual([new URL(manifest.url).pathname, manifest.errors], ["/forum/app.webmanifest", []], "il forum ha la sua scheda da app, senza errori");
  assert.deepEqual((await cdp.send("Page.getInstallabilityErrors")).installabilityErrors.filter(({ errorId }) => errorId !== "in-incognito"), [], "Chrome può installarlo");
  for (const icon of JSON.parse(manifest.data).icons) {
    const size = await visitorSession.evaluate(async (src) => { const image = new Image(); image.src = src; await image.decode(); return `${image.naturalWidth}x${image.naturalHeight}`; }, icon.src);
    assert.equal(size, icon.sizes, icon.src);
  }
  await visitorSession.goto(`${siteUrl}/forum/app`, { waitUntil: "networkidle0" });
  assert.ok((await visitorSession.$eval("main", (main) => main.innerText)).includes("Entra per attivare le notifiche."));
  // Headless Chrome does not offer the installation by itself: the event is the one it sends on a phone.
  await visitorSession.evaluate(() => dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt: async () => { window.asked = true; return { outcome: "accepted" }; } })));
  await (await visitorSession.waitForSelector('::-p-aria([name="Installa"][role="button"])')).click();
  await until("il pulsante chiede a Chrome di installare", () => visitorSession.evaluate(() => window.asked));
  await visitorSession.close();

  await member.givePhone();
  await member.go("/forum/notifiche");
  await member.click("Attiva sul telefono", "link");
  await member.at("/forum/app");
  await member.click("Attiva le notifiche");
  await member.sees("Le notifiche sono attive su questo dispositivo.");
  await until("arriva la prima notifica", () => member.received().some((one) => one.title === "Notifiche attive"));
  assert.equal((await db`select count(*)::int as n from dvns_os.telefoni`)[0].n, 1);
  const pushed = member.received().length;
  await admin.go(path);
  await admin.fill("Scrivi un commento", "Un commento che arriva sul telefono.");
  await admin.click("Commenta");
  const notice = await until("il commento arriva sul telefono", () => member.received()[pushed]);
  assert.deepEqual([notice.title, notice.body, notice.tag, notice.count], ["Domenico ha commentato", "Perché la mensa cambia da scuola a scuola?", `d${mensa}`, 1]);
  assert.ok(notice.url.startsWith(`${path}#c`), "porta al commento");
  // The same message goes through the worker of the site, as Chrome does when it arrives.
  const phoneCdp = await member.page.createCDPSession();
  const registrations = [];
  phoneCdp.on("ServiceWorker.workerRegistrationUpdated", (event) => registrations.push(...event.registrations));
  await phoneCdp.send("ServiceWorker.enable");
  const registration = await until("il worker è registrato", () => registrations.find((one) => one.scopeURL === `${siteUrl}/` && !one.isDeleted));
  await phoneCdp.send("ServiceWorker.deliverPushMessage", { origin: siteUrl, registrationId: registration.registrationId, data: JSON.stringify({ ...notice, phone: undefined }) });
  const shown = await until("il telefono mostra la notifica", () => member.page.evaluate(async () => {
    const [one] = await (await navigator.serviceWorker.getRegistration("/")).getNotifications();
    return one && { title: one.title, body: one.body, tag: one.tag, url: one.data.url, icon: new URL(one.icon).pathname };
  }));
  assert.deepEqual(shown, { title: notice.title, body: notice.body, tag: notice.tag, url: notice.url, icon: "/forum/icone/192.png" });
  // Two requests at once take each notice once.
  await db`insert into dvns_os.notifiche (iscritto_id, tipo, discussione_id) select id, 'approvata', ${mensa} from dvns_os.iscritti where email = ${MEMBER}`;
  const pair = [0, 1].map(() => postgres(site.webUrl, { max: 1, onnotice: () => {} }));
  const taken = await Promise.all(pair.map(async (one) => (await one`select dvns_os.notifiche_da_spingere() as n`)[0].n.length));
  assert.equal(taken[0] + taken[1], 1, "la stessa notifica non parte due volte");
  await Promise.all(pair.map((one) => one.end()));
  await db`delete from dvns_os.notifiche where discussione_id = ${mensa} and tipo = 'approvata' and spinta and not letta`;
  // A phone that no longer exists is forgotten, and the comment still goes through.
  member.phone.gone = true;
  await admin.fill("Scrivi un commento", "Il telefono non c'è più.");
  await admin.click("Commenta");
  await until("il telefono sparito viene dimenticato", async () => (await db`select 1 from dvns_os.telefoni`).length === 0);
  await admin.sees("Il telefono non c'è più.");
  member.phone.gone = false;
  await member.go("/forum/app");
  await member.click("Disattiva le notifiche");
  await member.click("Attiva le notifiche");
  await member.sees("Le notifiche sono attive su questo dispositivo.");
  // The person signs in again: the phone follows the new session without asking.
  const [{ sessione: oldSession }] = await db`select sessione from dvns_os.telefoni`;
  await db`update dvns_os.sessioni set scade = now() - interval '1 minute' where impronta = ${oldSession}`;
  await db`select dvns_os.pulizia()`;
  assert.equal((await db`select 1 from dvns_os.telefoni`).length, 1, "le notifiche continuano anche quando l'accesso scade");
  await member.go("/forum/profilo");
  await member.at("/forum/entra");
  await db`update dvns_os.codici set creato = creato - interval '2 hours' where email = ${MEMBER}`;
  const codes = mailsTo(MEMBER).length;
  await member.fill("Email", MEMBER);
  await member.click("Mandami il codice");
  await until("arriva il codice", () => mailsTo(MEMBER).length > codes);
  await member.fill("Codice", lastCode(MEMBER));
  await member.click("Conferma");
  await member.at("/forum/profilo");
  await until("il telefono passa alla sessione nuova", async () => (await db`select sessione from dvns_os.telefoni`)[0]?.sessione !== oldSession);
  // Someone else on the same phone decides for themselves.
  await member.page.evaluate(() => localStorage.setItem("dvns-forum-notifiche", "0000000000000000.0000000000000000 https://fcm.googleapis.com/altro"));
  await member.go("/forum/app");
  await member.control("Attiva le notifiche");
  await until("la persona di prima non resta collegata", () => member.page.evaluate(() => localStorage.getItem("prova-chiave") === null && localStorage.getItem("dvns-forum-notifiche") === null));
  await member.click("Attiva le notifiche");
  await member.sees("Le notifiche sono attive su questo dispositivo.");
  // Whoever decides is told on the phone too.
  await admin.givePhone();
  await admin.go("/forum/app");
  await admin.click("Attiva le notifiche");
  await admin.sees("Le notifiche sono attive su questo dispositivo.");
  await admin.click("Disattiva le notifiche");
  await admin.control("Attiva le notifiche");
  assert.equal((await db`select 1 from dvns_os.telefoni where indirizzo = ${admin.phone.address}`).length, 0, "chi disattiva non lascia l'indirizzo");
  await admin.click("Attiva le notifiche");
  await admin.sees("Le notifiche sono attive su questo dispositivo.");
  step("il forum si installa come app e le notifiche arrivano sul telefono, una volta sola e solo a chi le ha chieste");

  // Search and topics ----------------------------------------------------------------------------
  await visitor.go("/forum");
  assert.equal(await visitor.page.$eval("input[type=search]", (field) => field.getClientRects().length), 0, "sul telefono la ricerca compare solo a chi la chiede");
  await visitor.click("Cerca");
  await visitor.page.keyboard.type("ospedali");
  await visitor.page.keyboard.press("Enter");
  await until("la ricerca lascia solo i risultati", async () => new URL(visitor.page.url()).searchParams.get("cerca") === "ospedali" && !(await visitor.text()).includes("Perché la mensa"));
  await visitor.sees("Mostrare i tempi di attesa degli ospedali");
  await visitor.click("DVNS Forum", "link");
  await visitor.sees("Perché la mensa cambia");
  await visitor.click("Menu");
  await visitor.control("Popolari", "link", "dialog");
  const linksOut = (scope) => visitor.page.$$eval(`${scope} a[href^="https://"]`, (links) => links.map((link) => link.href));
  const project = ["https://www.dovevannoinostrisoldi.com/", "https://dovevannoinostrisoldi.substack.com/"];
  assert.deepEqual(await linksOut("dialog"), project, "dal menu si va al sito e alla newsletter");
  assert.deepEqual(await linksOut("footer"), project, "anche dal piede");
  await visitor.page.keyboard.press("Escape");
  await until("Esc chiude il menu", async () => !(await visitor.page.$("dialog")));
  await visitor.click("Menu");
  await visitor.page.click("dialog details:last-of-type summary");
  await visitor.click("Scuola e università", "link", "dialog");
  await until("l'argomento filtra l'elenco", async () => !(await visitor.text()).includes("ospedali"));
  await visitor.sees("Perché la mensa cambia");
  await until("il menu si chiude dopo la scelta", async () => !(await visitor.page.$("dialog")));
  // The same discussion is under each of its topics, which lead from one to the other.
  await visitor.click("Segnalazioni", "link", "main ul");
  await until("dalla scuola alle segnalazioni", async () => (await visitor.page.$eval("h1", (title) => title.textContent)) === "Segnalazioni");
  await visitor.sees("Una spesa, una gara o un incarico che non ti torna.");
  assert.deepEqual(await visitor.page.$$eval("main [class*=columns] > div:first-child ul li:first-child a[href*='argomento=']", (links) => links.map((link) => link.textContent)), ["Appalti", "Scuola e università"], "la voce della pagina non si ripete");
  await visitor.go("/forum?argomento=studi");
  await visitor.noSees("Perché la mensa cambia");
  await admin.go("/forum");
  await admin.click("Cerca una discussione", "searchbox");
  await admin.page.keyboard.type("mensa");
  await admin.page.keyboard.press("Enter");
  await until("la ricerca vale anche sul computer", async () => (await admin.page.$$eval("main ul li h2", (titles) => titles.map((title) => title.textContent))).join() === "Perché la mensa cambia da scuola a scuola?");
  step("ricerca, menu del telefono e argomenti mostrano solo ciò che si cerca");

  // New topics -----------------------------------------------------------------------------------
  // For a member the page does not exist: the browser reports the 404 we want.
  member.expected.push(/404.*\/forum\/amministrazione/u);
  assert.equal((await member.page.goto(`${siteUrl}/forum/amministrazione`)).status(), 404, "un iscritto non crea argomenti");
  const newTopic = async (name) => { await admin.fill("Nuova voce", name); await admin.click("Crea"); };
  await admin.go("/forum/amministrazione");
  await admin.open("Categorie e argomenti");
  await newTopic("salute");
  await admin.sees("C'è già un argomento con questo nome.");
  await admin.click("Bilancia");
  await (await admin.control("Pervinca")).focus();
  await admin.page.keyboard.press("Space");
  await newTopic("Giustizia e città");
  await admin.sees("Argomento «Giustizia e città» creato.");
  await admin.page.click("nav[aria-label=Discussioni] details:last-of-type summary");
  await admin.control("Giustizia e città", "link", "nav[aria-label=Discussioni]");
  assert.equal(await admin.page.$$eval("nav[aria-label=Discussioni] details:last-of-type li", (rows) => rows.at(-1).textContent), "Giustizia e città", "una voce nuova va in fondo");
  assert.deepEqual({ ...(await db`select icona, colore, di_base from dvns_os.argomenti where id = 'giustizia-e-citta'`)[0] }, { icona: "giustizia", colore: "#a9b8ff", di_base: false });
  await admin.click("Categorie", "button", "main");
  await admin.fill("Descrizione", "Una voce che dura poco.");
  await newTopic("Prova");
  await admin.sees("Categoria «Prova» creata.");
  await admin.control("Elimina Prova");
  for (const [viewport, size] of [[MOBILE, 390], [DESKTOP, 1_280]]) for (const theme of ["light", "dark"]) {
    await admin.page.setViewport(viewport);
    await admin.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }, { name: "prefers-reduced-motion", value: "reduce" }]);
    // Going from phone to computer loads the page again, with the section closed.
    if (theme === "light") { await admin.go("/forum/amministrazione"); await admin.open("Categorie e argomenti"); }
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.ok(await admin.page.evaluate(() => [...document.querySelectorAll("main form *")].every((element) => element.getBoundingClientRect().right <= document.documentElement.clientWidth + 1)), `argomenti a ${size}px esce dallo schermo`);
    await admin.page.screenshot({ path: `artifacts/browser/os-argomenti-${size}${theme === "dark" ? "-scuro" : ""}.png`, fullPage: true });
  }
  await admin.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "reduce" }]);
  await admin.click("Elimina Prova");
  await until("l'argomento vuoto sparisce", async () => !(await admin.page.$eval("body", (body) => body.innerText)).includes("Prova\n"));
  await member.go("/forum/nuova");
  await member.pick("giustizia-e-citta");
  await member.fill("Titolo", "Quanto dura un processo civile?");
  await member.fill("Testo", "Vorrei confrontare i tribunali con una fonte ufficiale.");
  await member.click("Proponi", "button", "main");
  await until("la discussione nasce nel nuovo argomento", async () => (await db`select 1 from dvns_os.discussioni_argomenti where argomento = 'giustizia-e-citta'`).length === 1);
  await member.go("/forum?argomento=giustizia-e-citta");
  await member.sees("Quanto dura un processo civile?");
  assert.equal(await member.page.$eval("h1", (title) => title.textContent), "Giustizia e città");
  await admin.go("/forum/amministrazione");
  await admin.open("Categorie e argomenti");
  await admin.click("Elimina Giustizia e città");
  await admin.sees("non si può eliminare");
  await db`delete from dvns_os.discussioni where id in (select discussione_id from dvns_os.discussioni_argomenti where argomento = 'giustizia-e-citta')`;
  step("chi amministra crea un argomento, che compare ovunque, e può eliminarlo solo se è vuoto");

  // Report and take down ------------------------------------------------------------------------
  await member.go(path);
  const reported = outsideId;
  await member.click("Altro", "button", reported);
  await member.click("Segnala", "button", reported);
  assert.equal(await member.page.$eval("select[name=motivo]", (menu) => getComputedStyle(menu).borderRadius), "4px", "il menu del motivo ha lo stile del forum, non quello del sito");
  await (await member.page.$("select[name=motivo]")).evaluateHandle((menu) => menu.closest("form")).then((form) => form.screenshot({ path: "artifacts/browser/os-segnala.png" }));
  await member.click("Manda", "button", reported);
  await member.sees("Segnalazione inviata.");
  await until("la segnalazione arriva sul telefono di chi gestisce", () => admin.received().some((one) => one.title === "Nuova segnalazione" && one.url === "/forum/amministrazione"));
  await admin.go("/forum/amministrazione");
  await admin.sees("Dipende dagli appalti dei singoli istituti.");
  await admin.fill("Motivo", "Prova della rimozione");
  await admin.click("Togli dal forum");
  await admin.sees("Tolto dal forum.");
  await visitor.go(path);
  await visitor.sees("Commento rimosso");
  await visitor.noSees("Dipende dagli appalti dei");
  await visitor.sees("Grazie, dove si trovano?");
  step("una segnalazione porta alla rimozione, e le risposte restano al loro posto");

  // Profile ----------------------------------------------------------------------------------------
  await member.go("/forum/profilo/modifica");
  await member.click("Ricci");
  await member.click("Viso");
  await member.click("Occhiali");
  await member.fill("Due righe su di te", "Infermiera, mi occupo di dati sanitari.");
  await member.fill("Link", "javascript:alert(1)");
  await member.click("Salva");
  await member.sees("Incolla il link di un tuo profilo o sito");
  await member.fill("Link", "bruna.example.it");
  await member.page.screenshot({ path: "artifacts/browser/os-avatar-390.png", fullPage: true });
  await member.click("Salva");
  await member.at("/forum/profilo");
  await member.sees("Infermiera, mi occupo di dati sanitari.");
  await visitor.go("/forum/u/Bruna");
  await visitor.sees("Infermiera, mi occupo di dati sanitari.");
  await visitor.sees("1 punto");
  assert.equal(await visitor.page.$eval(".os a[rel~=ugc], main a[rel~=ugc]", (link) => link.href), "https://bruna.example.it/");
  await member.go("/forum/profilo/modifica");
  await member.fill("Link", "");
  await member.click("Salva");
  await member.at("/forum/profilo");
  await visitor.go("/forum/u/Bruna");
  await visitor.noSees("bruna.example.it");
  step("avatar, link e due righe su di sé si cambiano dal profilo e li vedono tutti");

  // Feedback ------------------------------------------------------------------------------------
  await visitor.go("/forum/feedback");
  await visitor.fill("Cosa manca o non funziona?", "Mi piacerebbe una sezione sui concorsi pubblici.");
  await visitor.fill("Email", "paola@example.it");
  await visitor.click("Manda");
  await visitor.sees("Il tuo messaggio è arrivato.");
  const feedback = await until("il feedback arriva per email", () => mailsTo(ADMIN).find((mail) => mail.subject.startsWith("Feedback DVNS Forum")));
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
  await admin.go("/forum/amministrazione");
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

  // Enough discussions to fill the columns ----------------------------------------------------------------
  const more = [];
  for (const [index, [title, label, body]] of [
    ["Dove si vede quanto spende il mio Comune?", "comuni", "Vorrei una pagina sola, con il confronto tra un anno e l'altro. Oggi bisogna aprire documenti lunghi e scritti in modo diverso da un Comune all'altro."],
    ["Quanto tempo passa tra un appalto e la fine dei lavori?", "appalti", "Per molte opere si trova la gara ma non la data di consegna."],
    ["Treni regionali: dove sono i dati sui ritardi?", "trasporti", "Li pubblica ogni gestore, con regole sue."],
    ["Bonus: capire quali valgono ancora", "tasse", "Un elenco con scadenza e fonte ufficiale aiuterebbe tutti."],
  ].entries()) more.push(fake.addIssue({ title, body, labels: [{ name: label }], user: { login: ["carla-gh", "marco-gh"][index % 2], id: 55 + index % 2, type: "User" }, created_at: new Date(Date.now() - (index + 1) * 7 * 3_600_000).toISOString() }));
  await admin.go("/forum/amministrazione");
  await admin.open("GitHub");
  for (const { number } of more) {
    await admin.fill("Aggiungi una issue al forum", String(number));
    await admin.click("Aggiungi");
    await admin.sees(`La issue ${number} è nel forum.`);
  }
  await admin.go("/forum");
  await admin.page.$$eval("main button[aria-label='Vota a favore'][aria-pressed=false]", (buttons) => buttons.slice(0, 3).forEach((button) => button.click()));
  await until("i voti arrivano", async () => Number((await db`select count(*) from dvns_os.discussioni where voti > 0`)[0].count) >= 3);
  await visitor.page.setViewport(DESKTOP);
  await visitor.go(path);
  await visitor.sees("Post recenti");
  assert.ok(!(await visitor.page.$eval("aside", (side) => side.innerText)).includes("mensa"), "la colonna non ripete la discussione aperta");

  // Signing in and signing up, with everything that can go wrong ---------------------------------------
  const shot = (person, name) => person.page.screenshot({ path: `artifacts/browser/os-${name}.png`, fullPage: true });
  const code = (person) => person.page.$eval("input[name=codice]", (field) => field === document.activeElement);
  const mail = async (address, count) => until(`arriva l'email numero ${count}`, () => mailsTo(address).length >= count);
  const guest = await Person.open("Sara", DESKTOP);
  await guest.go(path);
  await guest.click("Entra", "link", "header");
  await guest.at("/forum/entra");
  assert.equal(await guest.page.$eval("main", (main) => [...document.querySelectorAll("header, footer, nav")].filter((one) => one.getClientRects().length > 0 && !main.contains(one)).length), 0, "la schermata di accesso sta da sola");
  await guest.fill("Email", "sara@example");
  await guest.page.keyboard.press("Enter");
  await guest.sees("Controlla l'email, sembra sbagliata.");
  await guest.fill("Email", "sara@example.it");
  await guest.page.keyboard.press("Enter");
  await guest.sees("Controlla la tua email");
  await until("chi non ha un account lo scopre solo dall'email", () => mailsTo("sara@example.it").at(-1)?.subject.startsWith("Non c'è ancora un account"));
  await guest.click("Cambia email");
  assert.equal(await guest.page.$eval("input[name=email]", (field) => field.value), "sara@example.it", "l'email scritta resta");
  await guest.click("Iscriviti", "link");
  await guest.at("/forum/iscriviti");
  assert.equal(new URL(guest.page.url()).searchParams.get("poi"), path, "la pagina di partenza resta anche passando all'iscrizione");
  const faceBefore = await guest.page.$eval("input[name=avatar]", (field) => field.value);
  await until("l'avatar cambia", async () => { await guest.click("Cambia avatar"); return await guest.page.$eval("input[name=avatar]", (field) => field.value) !== faceBefore; });
  const face = await guest.page.$eval("input[name=avatar]", (field) => field.value);
  await guest.fill("Nome", "bruna");
  await guest.fill("Email", "sara@example.it");
  await guest.fill("Perché vuoi partecipare?", "Insegno e seguo i conti della scuola.");
  await guest.fill("Un tuo profilo pubblico", "x.com");
  await guest.click("Manda la richiesta");
  await guest.sees("Incolla il link di un tuo profilo o sito");
  await guest.fill("Un tuo profilo pubblico", "x.com/sara");
  await guest.page.click("input[name=mostra]");
  await guest.click("Manda la richiesta");
  await guest.sees("Serve la tua conferma su età, privacy e regole.");
  await guest.page.click("input[name=consenso]");
  await new Promise((resolve) => setTimeout(resolve, 3_100));
  await guest.click("Manda la richiesta");
  await guest.sees("Questo nome è già usato.");
  await guest.fill("Nome", "Sara");
  await guest.click("Manda la richiesta");
  await mail("sara@example.it", 2);
  await guest.sees("Abbiamo mandato un codice di sei cifre a sara@example.it");
  await until("il cursore è già sul codice", () => code(guest));
  await shot(guest, "codice-1280");
  await guest.click("Cambia email");
  assert.equal(await guest.page.$eval("input[name=nome]", (field) => field.value), "Sara", "quello che era scritto resta");
  assert.deepEqual(await guest.page.$eval("input[name=link]", ({ form }) => [form.elements.link.value, form.elements.mostra.checked]), ["x.com/sara", true], "resta anche il link");
  await guest.click("Manda la richiesta");
  await mail("sara@example.it", 3);
  await guest.sees("Controlla la tua email");
  const stale = lastCode("sara@example.it");
  await db`update dvns_os.codici set scade = now() - interval '1 minute' where email = 'sara@example.it'`;
  await guest.fill("Codice", stale);
  await guest.click("Conferma");
  await guest.sees("Il codice è scaduto.");
  await guest.click("Rimanda il codice");
  await mail("sara@example.it", 4);
  await guest.sees("È valido solo l'ultimo ricevuto.");
  // A phone that goes to the mail app can reload the page when it comes back.
  await guest.page.reload({ waitUntil: "networkidle0" });
  await guest.sees("Controlla la tua email");
  const fresh = lastCode("sara@example.it");
  await guest.fill("Codice", ` ${fresh.slice(0, 3)} ${fresh.slice(3)}`);
  await guest.page.keyboard.press("Enter");
  await guest.sees("Richiesta inviata");
  await shot(guest, "attesa-1280");
  const [sara] = await db`select stato, avatar from dvns_os.iscritti where email = 'sara@example.it'`;
  assert.equal(sara.stato, "in_attesa");
  assert.equal(sara.avatar.join(","), face, "l'avatar scelto resta nel profilo");
  await guest.click("Esci");
  await guest.at("/forum");
  // Accepting for real: the link stays, because Sara chose to show it.
  await visitor.go("/forum/u/Sara");
  await visitor.noSees("x.com/sara");
  await admin.go("/forum/amministrazione");
  assert.deepEqual([...await db`select motivo from dvns_os.registro where azione = 'Iscrizione accettata'`], [{ motivo: null }]);
  await assert.rejects(db`insert into dvns_os.registro (azione, oggetto) values ('Iscrizione rifiutata', 'Prova')`, /registro_motivo/u, "solo un'iscrizione accettata può restare senza motivo");
  assert.ok(!(await admin.page.$$eval("main details li", (rows) => rows.map((row) => row.textContent).join(" "))).includes("null"), "una decisione senza motivo si legge bene");
  await admin.sees("Insegno e seguo i conti della scuola.");
  await admin.fill("Motivo", "ok");
  await admin.click("Accetta");
  await admin.sees("Iscrizione accettata.");
  await visitor.go("/forum/u/Sara");
  await visitor.sees("x.com/sara");
  await db`update dvns_os.codici set creato = creato - interval '2 hours' where email = 'sara@example.it'`;
  // Another connection: the limit for each one, eight codes in ten minutes, is almost used up here.
  await guest.page.setExtraHTTPHeaders({ "x-forwarded-for": "192.0.2.7" });
  // The way back works for pages of the forum and for nothing else.
  for (const [from, to] of [["/forum/nuova", "/forum/nuova"], ["https://evil.example/", "/forum"], ["//evil.example/forum/nuova", "/forum"]]) {
    await guest.go(`/forum/entra?poi=${encodeURIComponent(from)}`);
    await guest.fill("Email", "sara@example.it");
    const sent = mailsTo("sara@example.it").length;
    await guest.click("Mandami il codice");
    await mail("sara@example.it", sent + 1);
    await guest.fill("Codice", lastCode("sara@example.it"));
    await guest.click("Conferma");
    await guest.at(to);
    assert.equal(new URL(guest.page.url()).origin, siteUrl);
    await guest.go("/forum/entra");
    await guest.at("/forum");
    await guest.go("/forum/profilo");
    await guest.click("Esci");
    await guest.at("/forum");
  }
  await guest.go("/forum/profilo");
  await guest.at("/forum/entra");
  assert.equal(new URL(guest.page.url()).searchParams.get("poi"), "/forum/profilo", "chi apre una pagina riservata ci torna dopo l'accesso");
  await guest.page.setViewport(MOBILE);
  await guest.click("Tema scuro");
  await guest.control("Tema chiaro");
  await guest.click("Tema chiaro");
  await guest.check();
  await guest.context.close();
  await db`delete from dvns_os.iscritti where email = 'sara@example.it'`;
  step("accesso e iscrizione: errori, codice scaduto, pagina ricaricata, ritorno alla pagina di partenza");

  // Pictures of every page, overflow and dark theme ---------------------------------------------------
  const pages = [[visitor, "/forum", "elenco"], [visitor, path, "discussione"], [visitor, "/forum/iscriviti", "iscriviti"], [visitor, "/forum/entra", "entra"],
    [visitor, "/forum/come-funziona", "come-funziona"], [visitor, "/forum/regole", "regole"], [visitor, "/forum/privacy", "privacy"], [visitor, "/forum/feedback", "feedback"],
    [member, "/forum", "elenco-iscritto"], [member, path, "discussione-iscritto"], [member, "/forum/nuova", "nuova"], [member, "/forum/notifiche", "notifiche"], [member, "/forum/profilo", "profilo"], [member, "/forum/app", "app"], [visitor, "/forum/app", "app-visitatore"], [member, "/forum/profilo/modifica", "profilo-modifica"],
    [admin, "/forum/amministrazione", "amministrazione"]];
  for (const [viewport, size] of [[{ ...MOBILE, width: 320 }, 320], [{ ...MOBILE, width: 360 }, 360], [MOBILE, 390], [{ width: 768, height: 1_000 }, 768], [DESKTOP, 1_280]]) {
    for (const person of [visitor, member, admin]) await person.page.setViewport(viewport);
    for (const theme of [320, 360, 768].includes(size) ? ["light"] : ["light", "dark"]) {
      for (const person of [visitor, member, admin]) await person.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }, { name: "prefers-reduced-motion", value: "reduce" }]);
      // One page after the other for each person, the three people together.
      await Promise.all([visitor, member, admin].map(async (person) => { for (const [, address, name] of pages.filter(([who]) => who === person)) {
        await person.go(address);
        const wide = await person.page.evaluate(() => {
          const limit = document.documentElement.clientWidth;
          return [...document.querySelectorAll("main *, header *, footer *")].filter((element) => {
            const box = element.getBoundingClientRect();
            return box.width > 0 && box.right > limit + 1 && !element.closest("[data-table], pre, [class*=hidden], [class*=trap], [class*=strip], [class*=siteData]");
          }).slice(0, 3).map((element) => element.outerHTML.slice(0, 120));
        });
        assert.deepEqual(wide, [], `${name} a ${size}px esce dallo schermo`);
        const tall = await person.page.$$eval("header a, header button", (all) => all.filter((one) => one.getBoundingClientRect().height > 48).map((one) => one.textContent));
        assert.deepEqual(tall, [], `${name} a ${size}px manda a capo la barra in alto`);
        assert.equal((await person.page.$$("h1")).length, 1, `${name} ha un titolo`);
        if (![360, 768].includes(size)) await person.page.screenshot({ path: `artifacts/browser/os-${name}-${size}${theme === "dark" ? "-scuro" : ""}.png`, fullPage: true });
      } }));
    }
  }
  step("tutte le pagine stanno nello schermo da 320 a 1280 px, chiare e scure");

  // Leaving ---------------------------------------------------------------------------------------------
  await member.go("/forum/profilo/modifica");
  await member.page.click("main details > summary");
  await member.page.click("input[name=conferma]");
  await member.click("Cancella l'account");
  await member.at("/forum");
  await until("la issue viene svuotata", () => issue.title === "Discussione rimossa" && !issue.body.includes("mensa"));
  await until("i suoi commenti spariscono da GitHub", () => ![...state.comments.values()].some((comment) => /Grazie, dove si trovano/u.test(comment.body)));
  assert.equal((await db`select 1 from dvns_os.iscritti where email = ${MEMBER}`).length, 0);
  assert.equal((await db`select 1 from dvns_os.immagini`).length, 0);
  assert.equal((await db`select 1 from dvns_os.telefoni where indirizzo = ${member.phone.address}`).length, 0, "nemmeno l'indirizzo del telefono");
  assert.equal((await visitor.page.goto(siteUrl + path)).status(), 404);
  const register = (await db`select azione, oggetto from dvns_os.registro`).map((entry) => `${entry.azione}: ${entry.oggetto}`);
  assert.ok(register.includes("Iscrizione accettata: Account cancellato"), "la decisione resta, senza il nome");
  assert.ok(register.includes("Discussione approvata: Discussione eliminata"), "la decisione resta, senza il titolo");
  assert.doesNotMatch(register.join("\n"), /Bruna|mensa/iu);
  await db`insert into dvns_os.iscritti (nome, email, motivo, informativa, stato, deciso_il) values
    ('Dario', 'dario@example.it', 'Prova', '2026-12-27', 'rifiutato', now() - interval '31 days'),
    ('Elena', 'elena@example.it', 'Prova', '2026-12-27', 'rifiutato', now() - interval '29 days')`;
  await db`insert into dvns_os.registro (azione, oggetto, motivo) values ('Iscrizione rifiutata', 'Dario', 'Prova scadenza'), ('Iscrizione rifiutata', 'Elena', 'Prova scadenza')`;
  await db`select dvns_os.pulizia()`;
  assert.deepEqual((await db`select oggetto from dvns_os.registro where motivo = 'Prova scadenza' order by id`).map((entry) => entry.oggetto), ["Account cancellato", "Elena"]);
  assert.deepEqual((await db`select nome from dvns_os.iscritti where stato = 'rifiutato'`).map((entry) => entry.nome), ["Elena"]);
  step("chi cancella l'account porta via testi, immagine, email e nome, anche da GitHub e dal registro");

  // Permissions -------------------------------------------------------------------------------------------
  const web = postgres(site.webUrl, { max: 1, onnotice: () => {} });
  for (const table of ["iscritti", "codici", "sessioni", "discussioni", "registro", "argomenti", "discussioni_argomenti", "telefoni"]) {
    await assert.rejects(web.unsafe(`select 1 from dvns_os.${table}`), /permission denied/u);
  }
  await assert.rejects(web.unsafe("select dvns_os.da_decidere('nessuno')"), /non_entrato/u);
  await assert.rejects(web.unsafe("select dvns_os.dimentica_nome('Paola')"), /permission denied/u);
  assert.equal((await web`show statement_timeout`)[0].statement_timeout, "8s", "una query lenta si ferma prima di finire nei log con i suoi dati");
  const [plain] = await db`insert into dvns_os.iscritti (nome, email, motivo, informativa, stato) values ('Carla', 'carla@example.it', 'Prova', '2026-12-27', 'attivo') returning id`;
  await db`insert into dvns_os.sessioni (impronta, iscritto_id, scade) values (${"c".repeat(64)}, ${plain.id}, now() + interval '1 hour')`;
  await assert.rejects(web`select dvns_os.crea_argomento(${"c".repeat(64)}, 'casa', 'Casa', 'casa', '#d9c3a5', 'argomento', null)`, /non_admin/u);
  await assert.rejects(web`select dvns_os.assegna_argomenti(1, array['salute'])`, /permission denied/u);
  await assert.rejects(web`select dvns_os.elimina_argomento(${"c".repeat(64)}, 'giustizia-e-citta')`, /non_admin/u);
  // Phones: gone with the sign-out, and after 60 days without a new sign-in.
  const phones = async () => (await db`select indirizzo from dvns_os.telefoni where iscritto_id = ${plain.id}`).map((entry) => entry.indirizzo);
  for (const name of ["vecchio", "nuovo"]) await web`select dvns_os.collega_telefono(${"c".repeat(64)}, ${`https://fcm.googleapis.com/${name}`}, ${"B".repeat(87)}, ${"a".repeat(22)})`;
  await db`update dvns_os.telefoni set visto = now() - interval '61 days' where indirizzo like '%vecchio'`;
  await db`select dvns_os.pulizia()`;
  assert.deepEqual(await phones(), ["https://fcm.googleapis.com/nuovo"]);
  await web`select dvns_os.esci(${"c".repeat(64)})`;
  assert.deepEqual(await phones(), [], "chi esce non riceve più niente su quel dispositivo");
  await web.end();
  const log = site.log();
  for (const secret of [ADMIN, MEMBER, "paola@example.it", "Lavoro in un ospedale", "/fcm/send/"]) assert.ok(!log.includes(secret), `il log non contiene «${secret}»`);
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
