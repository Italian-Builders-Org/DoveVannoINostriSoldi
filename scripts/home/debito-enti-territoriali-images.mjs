// Draws the home and share images of /debito/enti-territoriali without text: euro on every 100 paid that went
// to interest (orange, up) and to loans (blue, down) in the last whole year, Regioni in alphabetical order.
// Needs src/data/generated/enti-debito.json (written by scripts/etl/enti_debito.py).
// node scripts/home/debito-enti-territoriali-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/enti-debito.json", import.meta.url), "utf8"));
const anno = data.periodi.filter((p) => p.completo).at(-1).anno;
const gruppo = new Map(data.voci.map((v) => [v.codice, v.gruppo]));
const quote = data.enti.rows.filter(([, , , tipo]) => tipo === "regione" || tipo === "provincia-autonoma").map(([id]) => {
  const totale = data.pagamenti.rows.find((r) => r[0] === id && r[1] === anno)[3];
  return ["interessi", "rimborsi"].map((g) => data.dettaglio.rows.filter((r) => r[0] === id && r[1] === anno && gruppo.get(r[2]) === g).reduce((t, r) => t + r[3], 0) / totale);
});

function svg(width, height, margin) {
  const top = quote.map(([a]) => a), down = quote.map(([, b]) => b);
  const scale = (height - 2 * margin) / (Math.max(...top) + Math.max(...down)), zero = margin + Math.max(...top) * scale, step = (width - 2 * margin) / quote.length, bar = step * 0.74;
  const bars = quote.map(([a, b], i) => {
    const x = (margin + i * step + (step - bar) / 2).toFixed(1), rect = (y, h, fill) => `<rect x="${x}" y="${y.toFixed(1)}" width="${bar.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}"/>`;
    return rect(zero - 2 - a * scale, a * scale, "#cc6020") + rect(zero + 2, b * scale, "#2f6fb5");
  }).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${bars}</svg>`);
}

const out = (path) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));
await sharp(svg(1280, 800, 80)).webp({ quality: 88 }).toFile(out("home/novita/debito-enti-territoriali.webp"));
await sharp(svg(1200, 630, 60)).jpeg({ quality: 92 }).toFile(out("og/debito-enti-territoriali.jpg"));
