// Draws the home image of /editoria without text: the twelve largest direct contributions of the last settled year.
// Needs src/data/generated/editoria-beneficiari.json (written by scripts/etl/editoria_beneficiari.py).
// node scripts/home/editoria-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { diretti } = JSON.parse(readFileSync(new URL("../../src/data/generated/editoria-beneficiari.json", import.meta.url), "utf8"));
const last = diretti.anni.length - 1;
const top = diretti.beneficiari.map((row) => row.importi[last] ?? 0).sort((a, b) => b - a).slice(0, 12);

const width = 1280, height = 800, margin = 70;
const step = (height - 2 * margin) / top.length;
const bars = top.map((value, i) => {
  const y = (margin + i * step + step * 0.16).toFixed(1), h = (step * 0.68).toFixed(1), full = width - 2 * margin;
  return `<rect x="${margin}" y="${y}" width="${full}" height="${h}" fill="#dce7ec"/><rect x="${margin}" y="${y}" width="${((full * value) / top[0]).toFixed(1)}" height="${h}" fill="#2f6fb5"/>`;
}).join("");
const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${bars}</svg>`);

await sharp(svg).webp({ quality: 88 }).toFile(fileURLToPath(new URL("../../public/home/novita/editoria-beneficiari.webp", import.meta.url)));
