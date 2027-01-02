import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import "./helpers/register-ts-alias.mjs";

// The complete path runs in a browser (scripts/browser/os.mjs). Here only what it cannot reach.
const { cleanJpeg } = await import("../src/lib/os/jpeg.ts");
const { commentBody, issueBody, marker, plainText, readMarker, topicsOf, validSignature } = await import("../src/lib/os/github-text.ts");
const { commentTree, dayName, mainTopic } = await import("../src/lib/os/model.ts");
const { insidePath, mentionPattern, PLACES, rankSimilar, searchWords, SITE_PAGES, sitePages, topicOfPage } = await import("../src/lib/os/links.ts");
const { flattenNavLinks, PRIMARY_NAV, NAV_SERVICE_PATHS } = await import("../src/lib/site-navigation.ts");
const { check, commentSchema, discussionSchema, feedbackSchema, fields, issueNumber, phoneSchema, pushAddress, profileSchema, signUpSchema, topicSchema, voteSchema } = await import("../src/lib/os/validation.ts");
const { pushKeys, pushMessage } = await import("../src/lib/os/push-text.ts");
const { osDatabaseUrl } = await import("../src/lib/os/store.ts");
const { osOrigin, outsideOrigin } = await import("../src/lib/os/outside.ts");

const { NextRequest } = await import("next/server.js");
const { proxy } = await import("../src/proxy.ts");

const SECRET = "un-segreto-di-prova-lungo-almeno-32-caratteri";
const block = (code, content) => {
  const body = Buffer.from(content);
  const head = Buffer.from([0xff, code, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
};
const jpeg = ({ width = 40, height = 30, extra = [], tail = "" } = {}) => Buffer.concat([
  Buffer.from([0xff, 0xd8]), block(0xe0, "JFIF\0\x01\x01\0\0\x01\0\x01\0\0"), ...extra, block(0xdb, Buffer.alloc(65, 1)),
  block(0xc0, Buffer.from([8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0])),
  block(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.alloc(40, 0x5a), Buffer.from([0xff, 0xd9]), Buffer.from(tail),
]);

test("pictures lose position, comments and anything appended, and non-pictures are refused", () => {
  const clean = cleanJpeg(jpeg({ extra: [block(0xe1, "Exif\0\0GPS 45.07 7.68"), block(0xed, "IPTC autore"), block(0xfe, "nota privata")], tail: "file nascosto" }));
  assert.deepEqual([clean.width, clean.height], [40, 30]);
  assert.doesNotMatch(clean.bytes.toString("latin1"), /GPS|IPTC|nota privata|file nascosto/u);
  assert.ok(cleanJpeg(clean.bytes), "the result is still a picture");
  assert.equal(cleanJpeg(jpeg({ width: 9_000 })), null);
  assert.equal(cleanJpeg(jpeg().subarray(0, 110)), null, "cut in half");
  assert.equal(cleanJpeg(Buffer.from(`<svg onload="alert(1)">${" ".repeat(200)}</svg>`)), null);
});

test("our mark cannot be forged, reused for another text or read from the middle of a comment", () => {
  const mark = marker(SECRET, "d", 12);
  assert.equal(readMarker(SECRET, "d", `Testo\n\n${mark}\n`), 12);
  assert.equal(readMarker(SECRET, "d", `Testo\n\n${mark.replace("d12", "d13")}`), null);
  assert.equal(readMarker(SECRET, "c", mark), null, "a discussion is not a comment");
  assert.equal(readMarker("un-altro-segreto-di-prova-lungo-32-caratteri", "d", mark), null);
  assert.equal(readMarker(SECRET, "d", `Guardate: ${mark} che cos'è?`), null);
});

test("texts reach GitHub without notifying strangers, hiding content or pretending to be someone else", () => {
  const links = { page: "https://os.example/forum/d/1", picture: null, pictureNote: "" };
  const body = commentBody({ text: "Ciao @maria <!-- nascosto", author: "A* [B](http://x)", links, mark: "<!-- fine -->", parent: { autore: "@luca", testo: "**prima** riga\nseconda riga" } });
  assert.doesNotMatch(body, /@(?:maria|luca)/u);
  assert.equal(body.match(/<!--/gu).length, 1, "only our own mark is hidden");
  assert.doesNotMatch(body, /\[B\]\(http/u);
  assert.match(body, /prima riga seconda riga/u);
  assert.match(issueBody({ text: "x", author: "Ada [x](http://x)", links, mark: "" }), /_Proposta da Ada [^\n]*su \[DVNS Forum\]\(https:\/\/os\.example\/forum\/d\/1\)/u);
});

test("webhook signatures match GitHub's format and nothing else", () => {
  const signature = `sha256=${createHmac("sha256", SECRET).update("{}").digest("hex")}`;
  assert.ok(validSignature(SECRET, "{}", signature));
  assert.ok(!validSignature(SECRET, "{} ", signature));
  assert.ok(!validSignature(SECRET, "{}", null));
});

test("a link with parentheses leaves nothing behind in the preview", () => {
  assert.equal(plainText("Vedi [la voce](https://it.wikipedia.org/wiki/Sanita_(Italia)) e basta"), "Vedi la voce e basta");
});

test("hostile Markdown does not block the server", () => {
  const started = performance.now();
  for (const bait of ["[", "![](", "*a", "`", "<", "- [ ] ", "_", "```\n"]) plainText(bait.repeat(20_000));
  assert.ok(performance.now() - started < 1_000);
});

test("answers stay under their comment even when it was removed, and empty branches disappear", () => {
  const comment = (id, padre, voti = 0, stato = "pubblico") => ({ id, padre, voti, stato });
  const tree = commentTree([comment(1, null, 0, "rimosso"), comment(2, 1), comment(3, null, 5), comment(4, null, 0, "eliminato"), comment(5, 99), comment(6, 6)], "votati");
  assert.deepEqual(tree.map((entry) => entry.id), [3, 1, 5, 6]);
  assert.deepEqual(tree[1].risposte.map((entry) => entry.id), [2]);
});

test("names cannot imitate others with invisible or look-alike characters, and votes are only -1, 0 or 1", () => {
  const entry = { nome: "Ada", email: " ADA@Example.it ", motivo: "Vorrei capire i dati degli ospedali.", consenso: "si", avatar: "2,1,3,0,1,4", link: "x.com/ada" };
  assert.equal(check(signUpSchema, entry).value.email, "ada@example.it");
  for (const nome of ["A", "Ada  Rossi", "D\u043emenico", "@ada", "Ada/Rossi", "x".repeat(31)]) assert.equal(check(signUpSchema, { ...entry, nome }).ok, false, nome);
  assert.equal(check(signUpSchema, { ...entry, nome: "Ada\u200b\u202e" }).value.nome, "Ada");
  assert.equal(check(signUpSchema, { ...entry, consenso: undefined }).message, "Serve la tua conferma su età, privacy e regole.");
  assert.equal(check(voteSchema, { tipo: "commento", id: 1, valore: 50 }).ok, false);
  assert.equal(check(commentSchema, { discussione: "1", padre: "", testo: "ok" }).value.padre, null);
});

test("a public link is a web page of someone, with or without https in front", () => {
  const entry = { nome: "Ada", email: "ada@example.it", motivo: "Vorrei capire i dati degli ospedali.", consenso: "si", avatar: "2,1,3,0,1,4" };
  const link = (value) => check(signUpSchema, { ...entry, link: value });
  for (const [typed, kept] of [
    [" x.com/ada ", "https://x.com/ada"], ["https://www.linkedin.com/in/ada-rossi/", "https://www.linkedin.com/in/ada-rossi/"],
    ["Ada-Rossi.it", "https://ada-rossi.it/"], ["http://blog.example.it/ada", "http://blog.example.it/ada"],
  ]) assert.equal(link(typed).value?.link, kept, typed);
  for (const typed of [
    undefined, "", "@ada", "ada", "x.com", "https://www.linkedin.com/", "javascript:alert(1)", "data:text/html,ciao", "ftp://example.it/ada",
    "https://ada:segreto@example.it/", "ada@example.it", "https://example.it:8080/ada", "http://127.0.0.1/ada", "http://localhost/ada", "https://example.it/a b", `https://example.it/${"a".repeat(200)}`,
  ]) assert.equal(link(typed).field, "link", typed);
  // A name that looks like another one shows its real address.
  assert.equal(link("https://linkedin.\u0441om/in/ada").value?.link.includes("xn--"), true);
  assert.equal(link("x.com/ada").value.mostra, false, "it stays private unless the person says otherwise");
  assert.equal(check(signUpSchema, { ...entry, link: "x.com/ada", mostra: "si" }).value.mostra, true);
  const profile = (value) => check(profileSchema, { bio: "", avatar: entry.avatar, link: value });
  assert.equal(profile("").value.link, null, "in the profile it can be left out");
  assert.match(profile("javascript:alert(1)").message, /^Incolla il link/u);
  assert.match(check(feedbackSchema, { testo: "Un messaggio di prova.", email: "ada@example" }).message, /^Controlla l'email/u);
  assert.equal(check(feedbackSchema, { testo: "Un messaggio di prova.", email: "" }).value.email, null);
});

test("an issue is picked by number or by its address in this repository, never by one of another", () => {
  const issues = "https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/issues/";
  for (const typed of ["104", " #104 ", `${issues}104`, `${issues.toLowerCase()}104#issuecomment-9`, `${issues}104/`]) assert.equal(check(issueNumber, typed).value, 104, typed);
  for (const typed of [undefined, "", "0", "-1", "1.5", "10 4", "104abc", "9999999999", "https://github.com/altri/progetto/issues/104", `${issues}new`, "https://github.com/Italian-Builders-Org/DoveVannoINostriSoldi/pull/104"])
    assert.equal(check(issueNumber, typed).ok, false, typed);
});

test("a topic gets a readable address, and only icons and colours of the forum", () => {
  const create = (change) => check(topicSchema, { nome: "Casa e città", icona: "casa", colore: "#d9c3a5", gruppo: "argomento", descrizione: "", ...change });
  assert.equal(create({}).value.id, "casa-e-citta");
  for (const nome of ["", "A", "!!!", "日本", "x".repeat(31)]) assert.equal(create({ nome }).field, "nome", nome);
  assert.equal(create({ icona: "constructor" }).ok, false);
  assert.equal(create({ colore: "#38d6c4" }).ok, false, "aqua is only for what people can press");
  assert.equal(create({ gruppo: "altro" }).ok, false);
  assert.equal(create({}).value.descrizione, null);
  assert.equal(create({ descrizione: "x".repeat(121) }).field, "descrizione");
});

test("a discussion has from one to five topics, each counted once", () => {
  const propose = (argomenti) => check(discussionSchema, { titolo: "Quanto costano le consulenze?", testo: "Vorrei confrontare i ministeri.", argomenti });
  assert.deepEqual(propose(["inchieste", "appalti", "inchieste"]).value.argomenti, ["inchieste", "appalti"]);
  assert.equal(propose(["a", "b", "c", "d", "e"]).ok, true);
  for (const wrong of [undefined, [], [""], ["Salute"], ['x","y'], ["a", "b", "c", "d", "e", "f"]]) assert.equal(propose(wrong).field, "argomenti", JSON.stringify(wrong));
  assert.match(propose([]).message, /almeno/u);
  assert.match(propose(["a", "b", "c", "d", "e", "f"]).message, /al massimo 5/u);
});

test("the discussions suggested next share what it is about, not only what it is", () => {
  const topics = [{ id: "studi", gruppo: "categoria" }, { id: "salute", gruppo: "argomento" }];
  assert.equal(mainTopic(["studi", "salute"], topics).id, "salute");
  assert.equal(mainTopic(["studi"], topics).id, "studi");
  assert.equal(mainTopic(["sparito"], topics), undefined);
});

test("an issue goes under the topics named by its labels, or under the best guess", () => {
  const topics = [{ id: "sito", nome: "Sito e dati" }, { id: "casa", nome: "Casa" }];
  assert.deepEqual(topicsOf("Affitti a Milano", ["casa"], topics), ["casa"]);
  assert.deepEqual(topicsOf("Affitti a Milano", ["CASA", "Sito e dati"], topics), ["sito", "casa"]);
  assert.deepEqual(topicsOf("Affitti a Milano", ["bug"], topics), ["sito"]);
  assert.deepEqual(topicsOf("Affitti a Milano", [], topics), ["sito"], "never without one");
  assert.deepEqual(topicsOf("Gare e consulenze negli ospedali", [], topics), ["salute", "appalti"], "two guesses at most");
});

test("only the forum role on the site's database is accepted, and local shortcuts do not exist on Vercel", () => {
  const good = "postgresql://dvns_os_web.zvqhikeylxynsljwgosc:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require";
  assert.match(osDatabaseUrl(good), /:6543\//u);
  for (const bad of [good.replace("dvns_os_web", "postgres"), good.replace("require", "disable"), good.replace("aws-0-eu-west-1.pooler.supabase.com", "example.com"), "", undefined]) assert.equal(osDatabaseUrl(bad ?? ""), null);
  const local = "postgresql://dvns_os_web:pw@127.0.0.1:5432/prova";
  const saved = { ...process.env };
  try {
    delete process.env.VERCEL;
    Object.assign(process.env, { DVNS_OS_FAKE_SERVICES: "http://127.0.0.1:9999", DVNS_OS_LOCAL_ORIGIN: "http://127.0.0.1:3000" });
    assert.equal(osDatabaseUrl(local), local);
    assert.equal(outsideOrigin("https://api.github.com"), "http://127.0.0.1:9999/api.github.com");
    process.env.VERCEL = "1";
    assert.equal(osDatabaseUrl(local), null);
    assert.equal(outsideOrigin("https://api.github.com"), "https://api.github.com");
    assert.equal(osOrigin(), "https://forum.dovevannoinostrisoldi.com");
  } finally {
    process.env = saved;
  }
});

const { backTo, destination, readAuthorization, readClient, registerClient } = await import("../src/lib/os/agent-oauth.ts");
const ORIGIN = "https://os.example";
const CLAUDE = "https://claude.ai/api/mcp/auth_callback";

test("the forum opens on one address only, from every host of the site", () => {
  const visit = (host, path) => proxy(new NextRequest(`https://${host}${path}`, { headers: { host } })).headers.get("location");
  for (const host of ["www.dovevannoinostrisoldi.com", "politici.dovevannoinostrisoldi.com", "comuni.dovevannoinostrisoldi.com", "dovevannoinostrisoldi.it"]) {
    assert.equal(visit(host, "/forum/entra?da=x"), "https://forum.dovevannoinostrisoldi.com/forum/entra?da=x", host);
  }
  for (const host of ["forum.dovevannoinostrisoldi.com", "127.0.0.1:3000", "dovevannoinostrisoldi.com.example.org"]) assert.equal(visit(host, "/forum/entra"), null, host);
  assert.equal(visit("www.dovevannoinostrisoldi.com", "/osservatorio"), null);
});

test("the key of an agent can only go to known services or to a program on the same computer", () => {
  for (const good of [CLAUDE, "http://localhost:3118/callback", "http://127.0.0.1/callback", "https://chatgpt.com/connector_platform_oauth_redirect", "cursor://anysphere.cursor-mcp/oauth/callback"]) assert.ok(destination(good), good);
  for (const bad of ["https://claude.ai.evil.example/api/mcp/auth_callback", "https://claude.ai/altro", "https://claude.ai@evil.example/api/mcp/auth_callback", "http://claude.ai/api/mcp/auth_callback",
    "http://localhost.evil.example/", "javascript:alert(1)", "https://claude.ai:8443/api/mcp/auth_callback", "nessuno"]) assert.equal(destination(bad), null, bad);
  assert.equal(registerClient(SECRET, { client_name: "Claude", redirect_uris: ["https://evil.example/"] }), null);
  assert.equal(registerClient(SECRET, { redirect_uris: "x" }), null);
});

test("an agent cannot rewrite its registration, borrow another address or drop the proof of who asked", () => {
  const { id } = registerClient(SECRET, { client_name: "Claude\u202e <b>\n", redirect_uris: [CLAUDE, "http://localhost/callback"] });
  assert.equal(readClient(SECRET, id).name, "Claude b");
  const forged = `${Buffer.from(JSON.stringify(["Claude", ["https://evil.example/"]])).toString("base64url")}.${id.split(".")[1]}`;
  assert.equal(readClient(SECRET, forged), null);
  const ask = { response_type: "code", client_id: id, redirect_uri: "http://localhost:51234/callback", code_challenge: "a".repeat(43), code_challenge_method: "S256", state: "x&y", resource: `${ORIGIN}/api/forum/mcp` };
  const read = (change = {}) => readAuthorization(SECRET, ORIGIN, new URLSearchParams({ ...ask, ...change }));
  assert.equal(backTo(read(), ORIGIN, { code: "c" }), "http://localhost:51234/callback?code=c&state=x%26y&iss=https%3A%2F%2Fos.example");
  for (const change of [{ client_id: forged }, { redirect_uri: "http://localhost:51234/altro" }, { redirect_uri: "https://claude.com/api/mcp/auth_callback" }, { code_challenge: "" },
    { code_challenge_method: "plain" }, { response_type: "token" }, { resource: "https://altro.example/mcp" }]) assert.equal(read(change), null, JSON.stringify(change));
  const twice = new URLSearchParams(ask);
  twice.append("redirect_uri", CLAUDE);
  assert.equal(readAuthorization(SECRET, ORIGIN, twice), null);
});

test("the site calls only the push services of the browsers, never an address chosen by whoever asks", () => {
  const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
  const accepted = (indirizzo) => check(phoneSchema, { indirizzo, ...keys }).ok;
  for (const address of ["https://fcm.googleapis.com/fcm/send/abc:def", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://web.push.apple.com/abc", "https://wns2-am3p.notify.windows.com/w/?token=abc%2b"]) assert.ok(accepted(address), address);
  for (const address of ["http://fcm.googleapis.com/a", "https://fcm.googleapis.com:8443/a", "https://fcm.googleapis.com.evil.example/a", "https://evil.example/fcm.googleapis.com", "https://a@fcm.googleapis.com/a",
    "https://169.254.169.254/latest", "https://localhost/a", "https://notify.windows.com.evil.example/a", "https://fcm.googleapis.com/../a", "javascript:alert(1)", ""]) assert.ok(!accepted(address), address);
});

test("a notice leaves only for a service of the list, even if the saved address is wrong", () => {
  for (const address of ["https://fcm.googleapis.com/fcm/send/abc:d-e_f", "https://jmt17.google.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://web.push.apple.com/abc", "https://wns2-am3p.notify.windows.com/w/?token=abc%2b%2f"]) assert.equal(pushAddress(address)?.href, address);
  for (const address of ["https://evil.example/a", "https://169.254.169.254/latest", "http://fcm.googleapis.com/a", "https://a.b.push.apple.com/x", "https://push.apple.com/x", ""]) assert.equal(pushAddress(address), null, address);
});

test("a field of a form never touches the prototype of the values read", () => {
  const form = new FormData();
  for (const [name, value] of [["__proto__", "x"], ["nome", "prima"], ["nome", "dopo"]]) form.append(name, value);
  form.append("file", new Blob(["x"]), "x.jpg");
  const values = fields(form);
  assert.deepEqual(Object.entries(values), [["__proto__", "x"], ["nome", "dopo"]]);
  assert.equal(Object.getPrototypeOf(values), Object.prototype);
});

test("the push keys stay the same for one secret, change with it, and have the length browsers want", () => {
  assert.deepEqual(pushKeys(SECRET), pushKeys(SECRET));
  assert.notEqual(pushKeys(SECRET).publicKey, pushKeys(`${SECRET}2`).publicKey);
  for (let index = 0; index < 600; index += 1) {
    const { publicKey, privateKey } = pushKeys(`${SECRET}${index}`);
    assert.deepEqual([publicKey.length, privateKey.length], [87, 43]);
  }
});

test("a notice on a locked screen never carries the reason of a decision", () => {
  const message = pushMessage({ tipo: "non_approvata", da: null, titolo: "La mensa", discussione: 7, commento: null, motivo: "Nota riservata" }, 2);
  assert.doesNotMatch(JSON.stringify(message), /riservata/u);
  assert.equal(message.url, "/forum/d/7");
});

test("only the address of the forum opens inside it, never one that looks like it", () => {
  const forum = "https://forum.dovevannoinostrisoldi.com";
  assert.equal(insidePath(`${forum}/forum/d/12#c4`), "/forum/d/12#c4");
  assert.equal(insidePath(`${forum}/forum?argomento=salute`), "/forum?argomento=salute");
  assert.equal(insidePath(`${forum}/`), "/forum");
  for (const other of [`${forum}.evil.example/forum/d/12`, `https://evil.example/forum/d/12`, `http://forum.dovevannoinostrisoldi.com/forum`, `https://a@forum.dovevannoinostrisoldi.com/forum`,
    `${forum}/api/forum/mcp`, `${forum}/forumfinto`, `${forum}//evil.example/forum`, "mailto:a@example.it", "non un link"]) {
    assert.equal(insidePath(other), null, other);
  }
});

test("a name becomes a link only for people in the discussion, whole and not inside an address", () => {
  const found = (text, people) => {
    const pattern = mentionPattern(people);
    return pattern ? [...text.matchAll(new RegExp(pattern, "giu"))].map((match) => match[0]) : [];
  };
  assert.deepEqual(found("Grazie @Ada, e @ada bianchi! Non @Adamo né x@ada.it", ["Ada", "Ada Bianchi"]), ["@Ada", "@ada bianchi"]);
  assert.deepEqual(found("@m.rossi. @M+", ["M.Rossi"]), ["@m.rossi"], "a dot in the name is only a dot");
  assert.deepEqual(found("@anna-lisa (@d'elia)", ["Anna-Lisa", "D'Elia"]), ["@anna-lisa", "@d'elia"]);
  assert.equal(mentionPattern([]), null);
});

test("similar discussions come from the words that matter, singular or plural", () => {
  assert.deepEqual(searchWords("Come ridurre le liste d'attesa negli ospedali?"), ["ospedal", "ridurr", "attes"]);
  assert.deepEqual(searchWords("Perché non si può fare?"), [], "no search without a real word");
  assert.ok(searchWords("supercalifragilistichespiralidosissimevolmente ".repeat(5)).every((word) => word.length <= 40));
  const item = (id, voti) => ({ id, voti });
  assert.deepEqual(rankSimilar([[item(1, 0), item(2, 5)], [item(1, 0), item(3, 9)]], 2).map(({ id }) => id), [1, 3], "two words in common count more than votes");
});

test("every page of the site suggested by a topic exists, and a page leads back to its topic", () => {
  const known = new Set([...PRIMARY_NAV.flatMap((section) => [section.href, ...flattenNavLinks(section.children ?? []).map((link) => link.href)]), ...NAV_SERVICE_PATHS]);
  for (const [topic, pages] of Object.entries(SITE_PAGES)) for (const [href] of pages) assert.ok(known.has(href), `${topic}: ${href}`);
  assert.equal(topicOfPage("/spese/sanita/dispositivi")?.id, "salute");
  assert.equal(topicOfPage("/spese/difesa")?.id, "difesa");
  assert.equal(topicOfPage("/spese/panoramica")?.id, "soldi");
  assert.equal(topicOfPage("/pnrr/studentati")?.id, "scuola", "the most precise path wins");
  assert.equal(topicOfPage("/pnrr")?.id, "pnrr");
  assert.equal(topicOfPage("/trasparenza/documenti-mancanti")?.id, "dati-mancanti");
  assert.equal(topicOfPage("/mobilita")?.id, "trasporti");
  assert.equal(topicOfPage("/appalti/senza-gara")?.id, "appalti");
  assert.equal(topicOfPage("/spese/consulenze")?.id, "consulenze");
  assert.equal(topicOfPage("/controlli/radar-anomalie")?.id, "segnalazioni");
  assert.deepEqual(sitePages(["inchieste", "appalti"]).map(([href]) => href), ["/esplora", "/appalti", "/corte-dei-conti", "/appalti/senza-gara"]);
  assert.deepEqual(sitePages(["analisi-dati", "sito"]).filter(([href]) => href === "/dati").length, 1, "no page twice");
  assert.deepEqual(sitePages(["creata-da-chi-amministra"]), []);
  assert.equal(topicOfPage("/spesette"), null);
  assert.equal(topicOfPage("/supporto"), null);
});

test("notices are grouped by the day in Italy, not by the clock of the server", () => {
  const now = Date.parse("2027-01-04T22:30:00Z");
  assert.equal(dayName("2027-01-04T21:00:00Z", now), "Oggi");
  assert.equal(dayName("2027-01-03T23:30:00Z", now), "Oggi", "half past midnight in Rome");
  assert.equal(dayName("2027-01-03T22:30:00Z", now), "Ieri");
  assert.equal(dayName("2027-01-02T10:00:00Z", now), "2 gennaio");
});

test("chi legge il sito in inglese trova tradotto l'invito al forum, per ogni argomento", () => {
  const dictionary = JSON.parse(readFileSync(new URL("../public/i18n/en/common.json", import.meta.url), "utf8"));
  const missing = [...new Set(PLACES.map(([, , name]) => name))].filter((name) => !dictionary[`Hai una domanda o una proposta su questi dati? <1>Parlane nel forum, in ${name}</1>`]);
  assert.deepEqual(missing, [], "voci da aggiungere in public/i18n/en/common.json");
});
