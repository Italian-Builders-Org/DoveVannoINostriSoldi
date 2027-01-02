// Draws the home and share images of /studi/deficit-e-prestiti without text: deficit and net bank loans, year by year.
// node scripts/home/deficit-e-prestiti-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { anni } = JSON.parse(readFileSync(new URL("../../src/data/generated/deficit-prestiti.json", import.meta.url), "utf8"));
const at = (name) => anni.columns.indexOf(name);
const righe = anni.rows.map((r) => [r[at("deficit")], r[at("imprese")] + r[at("famiglie")]]);

function svg(width, height, margin) {
  const top = Math.max(...righe.flat()), bottom = Math.min(...righe.flat(), 0);
  const scale = (height - 2 * margin) / (top - bottom), zero = margin + top * scale, step = (width - 2 * margin) / righe.length, bar = step * 0.38;
  const bars = righe.flatMap((coppia, i) => coppia.map((n, j) =>
    `<rect x="${(margin + i * step + j * (bar + 2)).toFixed(1)}" y="${(n > 0 ? zero - n * scale : zero).toFixed(1)}" width="${bar.toFixed(1)}" height="${(Math.abs(n) * scale).toFixed(1)}" fill="${j ? "#2f6fb5" : "#cc6020"}"/>`)).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${bars}<rect x="${margin}" y="${(zero - 1).toFixed(1)}" width="${width - 2 * margin}" height="2" fill="#5b6772"/></svg>`);
}

const out = (path) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));
await sharp(svg(1280, 800, 70)).webp({ quality: 88 }).toFile(out("home/novita/deficit-e-prestiti.webp"));
await sharp(svg(1200, 630, 56)).jpeg({ quality: 90 }).toFile(out("og/deficit-e-prestiti.jpg"));
