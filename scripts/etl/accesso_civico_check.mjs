import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const DATA = "src/data/generated/accesso-civico-procedure.json";
const USER_AGENT = "Mozilla/5.0 (compatible; accesso-civico-check/1.0)";
const ATTACHMENT = /\.pdf|download|modul|istanz|istruzion|allegat/iu;
const MAX_ATTACHMENTS = 8;
const STALE_DAYS = 180;

export function hasAddress(text, address) {
  const spaced = [...address].map((char) => char.replace(/[.*+?^${}()|[\]\\]/u, "\\$&")).join("\\s*");
  const plain = text.replace(/\s*[([](?:at|chiocciola)[)\]]\s*/giu, "@");
  return new RegExp(`(?<![a-z0-9._+-])${spaced}(?![a-z0-9_-]|\\.[a-z])`, "iu").test(plain);
}

export function verdict({ status, addresses = 0, missing = 0, gone = 0 }) {
  if (status === 404 || status === 410) return "cambiata";
  if (status < 200 || status >= 400) return "illeggibile";
  if (missing > 0 || gone > 0) return "cambiata";
  return addresses > 0 ? "confermata" : "raggiungibile";
}

export function needsAttention({ state, verificatoIl }, today) {
  if (state === "cambiata") return true;
  return state === "illeggibile" && today - new Date(`${verificatoIl}T00:00:00Z`) > STALE_DAYS * 86_400_000;
}

const isPdf = (bytes) => String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";

async function pdfText(bytes) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: bytes, useSystemFonts: false, disableFontFace: true, verbosity: 0 });
  try {
    const document = await task.promise;
    const pages = [];
    for (let number = 1; number <= document.numPages; number += 1) {
      const { items } = await (await document.getPage(number)).getTextContent();
      pages.push(items.map((item) => `${item.str ?? ""}${item.hasEOL ? "\n" : ""}`).join(""));
    }
    return pages.join("\n");
  } finally {
    await task.destroy();
  }
}

async function download(url) {
  try {
    const response = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(30_000) });
    return { status: response.status, bytes: new Uint8Array(await response.arrayBuffer()) };
  } catch {
    return { status: 0, bytes: new Uint8Array() };
  }
}

async function downloadFromPage(page, url) {
  const encoded = await page.evaluate(async (target) => {
    const response = await fetch(target, { signal: AbortSignal.timeout(30_000) });
    const bytes = new Uint8Array(await response.arrayBuffer());
    let binary = "";
    for (let at = 0; at < bytes.length; at += 32_768) binary += String.fromCharCode(...bytes.subarray(at, at + 32_768));
    return btoa(binary);
  }, url).catch(() => null);
  return encoded === null ? null : new Uint8Array(Buffer.from(encoded, "base64"));
}

async function render(browser, url) {
  const page = await browser.newPage();
  await page.setUserAgent(USER_AGENT);
  const response = await page.goto(url, { waitUntil: "networkidle2", timeout: 30_000 }).catch(() => null);
  const content = await page.evaluate(() => ({
    text: `${document.body?.innerText ?? ""} ${[...document.querySelectorAll('a[href^="mailto:"]')].map((a) => decodeURIComponent(a.getAttribute("href"))).join(" ")}`,
    links: [...document.querySelectorAll("a[href^='http'], a[href^='/']")].map((a) => ({ href: a.href, label: a.textContent })),
  })).catch(() => ({ text: "", links: [] }));
  return { page, status: response?.status() ?? 0, ...content };
}

const attachments = (links, from) => [...new Set(links
  .filter((link) => link.href !== from && ATTACHMENT.test(`${link.href} ${link.label}`))
  .map((link) => link.href))].slice(0, MAX_ATTACHMENTS);

async function search(browser, url, missing, depth) {
  const direct = await download(url);
  if (isPdf(direct.bytes)) {
    const text = await pdfText(direct.bytes);
    return { status: direct.status, missing: missing.filter((address) => !hasAddress(text, address)) };
  }
  const view = await render(browser, url);
  try {
    let left = missing.filter((address) => !hasAddress(view.text, address));
    const status = view.status >= 200 && view.status < 400 && view.text.trim().length < 200 ? 0 : view.status;
    for (const link of depth > 0 ? attachments(view.links, url) : []) {
      if (left.length === 0) break;
      const bytes = await downloadFromPage(view.page, link);
      if (bytes && isPdf(bytes)) {
        const text = await pdfText(bytes);
        left = left.filter((address) => !hasAddress(text, address));
      } else {
        left = (await search(browser, link, left, depth - 1)).missing;
      }
    }
    return { status, missing: left };
  } finally {
    await view.page.close();
  }
}

async function check(browser, procedure) {
  const addresses = procedure.recapiti.filter((channel) => channel.tipo !== "Online").map((channel) => channel.valore);
  const found = await search(browser, procedure.fonte, addresses, 2);
  const online = await Promise.all(procedure.recapiti.filter((channel) => channel.tipo === "Online").map((channel) => download(channel.valore)));
  const gone = online.filter(({ status }) => status === 404 || status === 410).length;
  return {
    ...procedure,
    mancanti: found.missing,
    state: verdict({ status: found.status, addresses: addresses.length, missing: found.missing.length, gone }),
  };
}

async function main() {
  const { closeBrowser, launchBrowser } = await import("../browser/harness.mjs");
  const only = new Set(process.argv.slice(2));
  const procedures = JSON.parse(readFileSync(DATA, "utf8")).procedure.filter((row) => only.size === 0 || only.has(row.codiceIpa));
  const browser = await launchBrowser();
  const results = [];
  try {
    for (const procedure of procedures) {
      const result = await check(browser, procedure).catch(() => ({ ...procedure, mancanti: [], state: "illeggibile" }));
      results.push(result);
      console.log(`${result.state.padEnd(13)} ${result.codiceIpa.padEnd(9)} ${result.ente}`);
    }
  } finally {
    await closeBrowser(browser);
  }
  const today = new Date();
  const open = results.filter((result) => needsAttention(result, today));
  const line = (result) => `${result.ente} (${result.codiceIpa}): ${result.state}, verificata il ${result.verificatoIl} ${result.fonte}`;
  for (const result of results.filter((item) => item.state === "illeggibile" && !open.includes(item))) console.log(`::warning title=Accesso civico::${line(result)}`);
  for (const result of open) console.log(`::error title=Accesso civico::${line(result)}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const rows = results.filter((result) => result.state === "cambiata" || result.state === "illeggibile");
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Procedure da rivedere: ${open.length}\n\n${rows.map((result) => `- ${line(result)}`).join("\n")}\n`);
  }
  process.exitCode = open.length > 0 ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
