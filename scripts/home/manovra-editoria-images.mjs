// Draws the home image of /manovra/2027/editoria without text: publishing below, broadcasters above, 2028-2029 in grey.
// Needs src/data/generated/manovra-2027-editoria.json (written by scripts/etl/manovra_editoria.py).
// node scripts/home/manovra-editoria-images.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const { anni, gruppi } = JSON.parse(readFileSync(new URL("../../src/data/generated/manovra-2027-editoria.json", import.meta.url), "utf8"));
const columns = [
  ...anni.map((_, i) => [gruppi.editoria.totale[i], gruppi.emittenti.totale[i], false]),
  ...["2028", "2029"].map((year) => [gruppi.editoria.successivi[year], gruppi.emittenti.successivi[year], true]),
];

function svg(width, height, margin) {
  const scale = (height - 2 * margin) / Math.max(...columns.map(([a, b]) => a + b)), step = (width - 2 * margin) / columns.length, bar = step * 0.78;
  const rect = (x, y, h, fill) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bar.toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}"/>`;
  const bars = columns.map(([editoria, emittenti, previsto], i) => {
    const x = margin + i * step + (step - bar) / 2, split = height - margin - editoria * scale;
    return rect(x, split, editoria * scale, previsto ? "#657786" : "#2f6fb5") + rect(x, split - 4 - emittenti * scale, emittenti * scale, previsto ? "#a9b4bd" : "#cc6020");
  }).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${bars}</svg>`);
}

await sharp(svg(1280, 800, 70)).webp({ quality: 88 }).toFile(fileURLToPath(new URL("../../public/home/novita/manovra-editoria.webp", import.meta.url)));
