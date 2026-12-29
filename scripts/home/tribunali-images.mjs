// Draws the home and share images of /tribunali without text: the 140 seats of the courts on the map.
// Only places are drawn, in one colour and one size: no figure of the Ministry enters the repository.
// node --experimental-strip-types scripts/home/tribunali-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { ITALY_REGIONS_VIEWBOX, italyRegionGeometry } from "../../src/data/generated/italy-regions.ts";

const [, , W, H] = ITALY_REGIONS_VIEWBOX.split(" ").map(Number);
const seats = readFileSync(new URL("../etl/specs/tribunali.punti.csv", import.meta.url), "utf8").trim().split("\n").slice(1).map((line) => line.split(",").slice(-2).map(Number));

function svg(width, height, margin) {
  const scale = (height - 2 * margin) / H;
  const regions = italyRegionGeometry.map(({ path }) => `<path d="${path}" fill="#e2e8ee" stroke="#9aa8b5" stroke-width="1"/>`).join("");
  const points = seats.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6.5" fill="#2a5c9c" stroke="#f4f6f8" stroke-width="1.5"/>`).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#f4f6f8"/><g transform="translate(${(width - W * scale) / 2} ${margin}) scale(${scale})">${regions}${points}</g></svg>`);
}

const out = (path) => fileURLToPath(new URL(`../../public/${path}`, import.meta.url));
await sharp(svg(1280, 800, 30)).webp({ quality: 84 }).toFile(out("home/novita/tribunali.webp"));
await sharp(svg(1200, 630, 24)).jpeg({ quality: 88 }).toFile(out("og/tribunali.jpg"));
