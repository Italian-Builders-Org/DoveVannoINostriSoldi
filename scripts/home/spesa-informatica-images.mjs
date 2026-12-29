// Draws the home and share images of /studi/spesa-informatica from the snapshot, without text.
// node --experimental-strip-types scripts/home/spesa-informatica-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { pagamenti } = JSON.parse(readFileSync(new URL("../../src/data/generated/spesa-informatica.json", import.meta.url), "utf8"));
const FILL = ["#2a5c9c", "#4c7fc0", "#7fa6d8", "#a3c0e4", "#c3d5ed", "#d8e3f1", "#e2e8ee"];
// Payments by year, 2019-2025, split by what was bought: largest item at the bottom.
const years = pagamenti.anni.slice(0, 7);
const parts = [...pagamenti.categorie].sort((a, b) => b.euro[6] - a.euro[6]);
const max = Math.max(...pagamenti.totale.slice(0, 7));

function svg(width, height, margin) {
  const w = (width - 2 * margin.x) / years.length, h = height - 2 * margin.y;
  const rects = years.flatMap((_, i) => {
    let y = height - margin.y;
    return parts.map((part, k) => {
      const size = (h * part.euro[i]) / max;
      y -= size;
      return `<rect x="${margin.x + i * w + w * 0.09}" y="${y + 1}" width="${w * 0.82}" height="${Math.max(1, size - 2)}" fill="${FILL[k]}"/>`;
    });
  });
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#f4f6f8"/>${rects.join("")}</svg>`);
}

const out = (path) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));
await sharp(svg(1280, 800, { x: 130, y: 90 })).webp({ quality: 84 }).toFile(out("home/novita/spesa-informatica.webp"));
await sharp(svg(1200, 630, { x: 130, y: 70 })).jpeg({ quality: 88 }).toFile(out("og/spesa-informatica.jpg"));
