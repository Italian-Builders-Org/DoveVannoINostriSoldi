// Draws the home and share images of /studi/fondi-manovre from the snapshot, without text:
// one square per fund, in the order and colours of the page.
// node --experimental-strip-types scripts/home/fondi-manovre-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { fondi } = JSON.parse(readFileSync(new URL("../../src/data/generated/fondi-manovre.json", import.meta.url), "utf8"));
const COLOURS = [["leggibile", "#2f6fb5"], ["capitolo condiviso", "#cc6020"], ["da ripartire o tolto", "#13968a"], ["girato alla Presidenza del Consiglio", "#ad8200"]];
const known = COLOURS.flatMap(([lettura, fill]) => fondi.filter((f) => f.lettura === lettura).map(() => fill));
const squares = [...known, ...Array(fondi.length - known.length).fill("#b3bdc6")];

function svg(width, height, cols, side, gap) {
  const rows = Math.ceil(squares.length / cols), step = side + gap;
  const x0 = (width - cols * step + gap) / 2, y0 = (height - rows * step + gap) / 2;
  const rects = squares.map((fill, i) => `<rect x="${x0 + (i % cols) * step}" y="${y0 + Math.floor(i / cols) * step}" width="${side}" height="${side}" fill="${fill}"/>`);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#f4f6f8"/>${rects.join("")}</svg>`);
}

const out = (path) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));
await sharp(svg(1280, 800, 31, 32, 6)).webp({ quality: 60 }).toFile(out("home/novita/fondi-manovre.webp"));
await sharp(svg(1200, 630, 35, 27, 5)).jpeg({ quality: 80 }).toFile(out("og/fondi-manovre.jpg"));
