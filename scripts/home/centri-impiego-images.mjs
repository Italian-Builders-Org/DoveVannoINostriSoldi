// Draws the home and share images of /studi/centri-impiego without text: GOL money assigned and spent, region by region.
// node scripts/home/centri-impiego-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { regioni } = JSON.parse(readFileSync(new URL("../../src/data/generated/centri-impiego.json", import.meta.url), "utf8"));
const at = (name) => regioni.columns.indexOf(name);
const righe = regioni.rows.map((r) => [r[at("golAssegnate")], r[at("golSpesa")]]);

function svg(width, height, margin) {
  const scale = (height - 2 * margin) / Math.max(...righe.flat()), step = (width - 2 * margin) / righe.length, bar = step * 0.66;
  const bars = righe.flatMap((coppia, i) => coppia.map((n, j) =>
    `<rect x="${(margin + i * step).toFixed(1)}" y="${(height - margin - n * scale).toFixed(1)}" width="${bar.toFixed(1)}" height="${(n * scale).toFixed(1)}" fill="${j ? "#2f6fb5" : "#cfdae6"}"/>`)).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${bars}<rect x="${margin}" y="${height - margin}" width="${width - 2 * margin}" height="2" fill="#5b6772"/></svg>`);
}

const out = (path) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));
await sharp(svg(1280, 800, 70)).webp({ quality: 88 }).toFile(out("home/novita/centri-impiego.webp"));
await sharp(svg(1200, 630, 56)).jpeg({ quality: 90 }).toFile(out("og/centri-impiego.jpg"));
