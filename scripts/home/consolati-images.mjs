// Draws the home and share images of /studi/consolati without text: registered citizens per member of staff, one column for each consular office.
// node scripts/home/consolati-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { sedi } = JSON.parse(readFileSync(new URL("../../src/data/generated/consolati.json", import.meta.url), "utf8"));
const at = (name) => sedi.columns.indexOf(name);
const valori = sedi.rows.filter((r) => r[at("personale")]).map((r) => r[at("iscritti")] / r[at("personale")]).sort((a, b) => b - a);

function svg(width, height, margin) {
  const step = (width - 2 * margin) / valori.length, floor = height - margin;
  const bars = valori.map((n, i) => { const h = Math.max(2, ((height - 2 * margin) * n) / valori[0]); return `<rect x="${(margin + i * step).toFixed(1)}" y="${(floor - h).toFixed(1)}" width="${(step * 0.72).toFixed(1)}" height="${h.toFixed(1)}" fill="${i ? "#2f6fb5" : "#cc6020"}"/>`; }).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${bars}<rect x="${margin}" y="${floor}" width="${width - 2 * margin}" height="2" fill="#5b6772"/></svg>`);
}

const out = (path) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));
await sharp(svg(1280, 800, 70)).webp({ quality: 88 }).toFile(out("home/novita/consolati.webp"));
await sharp(svg(1200, 630, 56)).jpeg({ quality: 90 }).toFile(out("og/consolati.jpg"));
