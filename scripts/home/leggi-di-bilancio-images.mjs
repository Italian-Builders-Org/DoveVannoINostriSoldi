// Draws the home and share images of /studi/leggi-di-bilancio from the snapshot, without text.
// node --experimental-strip-types scripts/home/leggi-di-bilancio-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const data = JSON.parse(readFileSync(new URL("../../src/data/generated/leggi-di-bilancio.json", import.meta.url), "utf8"));
const FILL = ["#e6ebef", "#dde8f5", "#b3cbea", "#7fa6d8", "#2a5c9c"];
const level = (n) => (n === 0 ? 0 : n < 10 ? 1 : n < 30 ? 2 : n < 50 ? 3 : 4);
const citing = data.leggi.map((l) => l.anno);

function svg(width, height, rows, cell) {
  const years = [...data.precedenti, ...data.leggi].map((l) => l.anno).filter((y) => y < citing.at(-1)).sort((a, b) => b - a).filter((y, i, all) => all.indexOf(y) === i).slice(0, rows);
  const gap = 5, w = citing.length * (cell.w + gap) - gap, h = years.length * (cell.h + gap) - gap;
  const x0 = (width - w) / 2, y0 = (height - h) / 2;
  const rects = years.flatMap((verso, r) => citing.map((da, c) => {
    if (da <= verso) return "";
    const n = data.richiami.filter((x) => x.da === da && x.verso === verso).length;
    return `<rect x="${x0 + c * (cell.w + gap)}" y="${y0 + r * (cell.h + gap)}" width="${cell.w}" height="${cell.h}" fill="${FILL[level(n)]}"/>`;
  }));
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#f4f6f8"/>${rects.join("")}</svg>`);
}

const out = (path) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));
await sharp(svg(1280, 800, 13, { w: 103, h: 45 })).webp({ quality: 82 }).toFile(out("home/novita/leggi-di-bilancio.webp"));
await sharp(svg(1200, 630, 13, { w: 98, h: 35 })).jpeg({ quality: 88 }).toFile(out("og/leggi-di-bilancio.jpg"));
