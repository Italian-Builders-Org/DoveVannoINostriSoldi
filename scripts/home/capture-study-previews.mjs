#!/usr/bin/env node
/**
 * Anteprime statiche degli studi per la striscia «Gli studi» della home.
 *
 * Come per le anteprime delle mappe (public/home/mappa-*.webp), la home non carica
 * codice né dati degli studi: mostra un'immagine catturata dalla pagina dello studio.
 * Ogni anteprima è un grafico o i primi numeri chiave della pagina, così come li legge
 * il lettore. Le immagini si rigenerano a mano quando uno studio cambia:
 *
 *   node scripts/home/capture-study-previews.mjs                 # tutte, dal sito pubblico
 *   DVNS_PREVIEW_LOCAL=http://127.0.0.1:3000 node scripts/home/capture-study-previews.mjs comuni-dissesto
 *
 * Gli studi non ancora pubblicati si catturano da un server locale (DVNS_PREVIEW_LOCAL).
 * Le pagine che leggono i dati da Supabase vanno catturate dal sito pubblico: in locale,
 * senza credenziali, mostrano lo stato «dati non disponibili».
 */
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { closeBrowser, launchBrowser } from "../browser/harness.mjs";
import { HOME_STUDIES } from "../../src/lib/home-studies.ts";

const OUT_DIR = fileURLToPath(new URL("../../public/home/studi/", import.meta.url));
const LIVE = "https://www.dovevannoinostrisoldi.com";
const LOCAL = process.env.DVNS_PREVIEW_LOCAL?.replace(/\/$/, "");
const WIDTH = 640;
const HEIGHT = 400;
const BACKGROUND = { r: 243, g: 245, b: 247, alpha: 1 };

/** Bounding box of the first `count` cards of the first row of key figures in <main>. */
function keyFiguresBox(count) {
  const main = document.querySelector("main") ?? document.body;
  for (const row of main.querySelectorAll("*")) {
    const cards = [...row.children].filter((child) => child.getBoundingClientRect().height > 60);
    if (cards.length < 3 || cards.length > 6) continue;
    const allNumbers = cards.every((card) =>
      [...card.querySelectorAll("*")].some((el) => parseFloat(getComputedStyle(el).fontSize) >= 26 && /\d/.test(el.textContent ?? "")),
    );
    if (!allNumbers) continue;
    const picked = cards.slice(0, count).map((card) => card.getBoundingClientRect());
    const left = Math.min(...picked.map((r) => r.left));
    const top = Math.min(...picked.map((r) => r.top));
    const right = Math.max(...picked.map((r) => r.right));
    const bottom = Math.max(...picked.map((r) => r.bottom));
    return { x: left + scrollX, y: top + scrollY, width: right - left, height: bottom - top };
  }
  return null;
}

async function capture(browser, study) {
  const base = study.preview.source === "local" ? LOCAL : LIVE;
  if (!base) throw new Error(`${study.id}: serve DVNS_PREVIEW_LOCAL per uno studio non ancora pubblicato`);
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }, { name: "prefers-reduced-motion", value: "reduce" }]);
    await page.goto(`${base}${study.href}`, { waitUntil: "networkidle0", timeout: 90_000 });
    const { target } = study.preview;
    let box;
    if (target.kind === "element") {
      const handle = await page.$(target.selector);
      if (!handle) throw new Error(`${study.id}: nessun elemento ${target.selector}`);
      await handle.scrollIntoView();
      box = await handle.boundingBox();
      if (box) box = { ...box, y: box.y + (await page.evaluate(() => scrollY)) };
    } else {
      box = await page.evaluate(keyFiguresBox, target.count);
    }
    if (!box || box.width < 100 || box.height < 60) throw new Error(`${study.id}: anteprima non trovata`);
    const pad = 16;
    const clip = { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + pad * 2, height: box.height + pad * 2 };
    const png = await page.screenshot({ clip, captureBeyondViewport: true });
    await sharp(png)
      .resize(WIDTH * 2, HEIGHT * 2, { fit: "contain", background: BACKGROUND })
      .flatten({ background: BACKGROUND })
      .webp({ quality: 78 })
      .toFile(`${OUT_DIR}${study.id}.webp`);
    console.log(`ok ${study.id} ← ${base}${study.href}`);
  } finally {
    await page.close();
  }
}

const only = new Set(process.argv.slice(2));
await mkdir(OUT_DIR, { recursive: true });
const browser = await launchBrowser();
try {
  for (const study of HOME_STUDIES) {
    if (only.size && !only.has(study.id)) continue;
    await capture(browser, study);
  }
} finally {
  await closeBrowser(browser);
}
