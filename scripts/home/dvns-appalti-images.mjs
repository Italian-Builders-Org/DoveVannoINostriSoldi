// Disegna senza testo le immagini di DVNS Appalti: le categorie di spesa come mosaico,
// con l'area proporzionale al valore aggiudicato. Legge agg_breakdowns.jsonl.gz prodotto
// da scripts/etl/dvns_appalti_2025_build.py, oppure un export JSON delle stesse righe.
// node scripts/home/dvns-appalti-images.mjs <file>
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import sharp from "sharp";

const file = process.argv[2];
if (!file) throw new Error("Indica il file agg_breakdowns");
const testo = file.endsWith(".gz") ? gunzipSync(readFileSync(file)).toString("utf8") : readFileSync(file, "utf8");
const righe = file.endsWith(".gz") ? testo.trim().split("\n").map((r) => JSON.parse(r)) : JSON.parse(testo);
const voci = righe.filter((r) => r.dimension === "cpv_division" && Number(r.award_clean) > 0)
  .map((r) => ({ k: Number(r.key), v: Number(r.award_clean) })).sort((a, b) => b.v - a.v);
if (!voci.length) throw new Error("Nessuna categoria CPV nel file");
const colore = (k) => (k === 45 ? "#cc6020" : k >= 50 ? "#13968a" : "#2f6fb5");

function dividi(lista, x, y, w, h, out) {
  if (lista.length === 1) return out.push({ ...lista[0], x, y, w, h });
  const tot = lista.reduce((s, a) => s + a.v, 0);
  let acc = 0, i = 0;
  while (i < lista.length - 1 && (i === 0 || acc + lista[i].v / 2 < tot / 2)) acc += lista[i++].v;
  const f = acc / tot;
  if (w >= h) { dividi(lista.slice(0, i), x, y, w * f, h, out); dividi(lista.slice(i), x + w * f, y, w * (1 - f), h, out); }
  else { dividi(lista.slice(0, i), x, y, w, h * f, out); dividi(lista.slice(i), x, y + h * f, w, h * (1 - f), out); }
  return out;
}

function svg(width, height, m) {
  const celle = dividi(voci, m, m, width - 2 * m, height - 2 * m, []);
  const rects = celle.map((c, i) => `<rect x="${(c.x + 3).toFixed(1)}" y="${(c.y + 3).toFixed(1)}" width="${Math.max(0, c.w - 6).toFixed(1)}" height="${Math.max(0, c.h - 6).toFixed(1)}" fill="${colore(c.k)}" fill-opacity="${[1, 0.82, 0.66][i % 3]}"/>`).join("");
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#ffffff"/>${rects}</svg>`);
}

const out = (p) => fileURLToPath(new URL(`../../public/${p}`, import.meta.url));
await sharp(svg(1280, 800, 64)).webp({ quality: 88 }).toFile(out("home/novita/dvns-appalti.webp"));
await sharp(svg(1200, 630, 48)).jpeg({ quality: 92 }).toFile(out("og/dvns-appalti.jpg"));
