export type Riquadro = readonly [x: number, y: number, w: number, h: number];

/**
 * Squarified treemap (Bruls, Huizing, van Wijk) in percentages of a box with the given width/height ratio.
 * Values must be positive and in descending order.
 */
export function squarify(valori: readonly number[], rapporto: number): Riquadro[] {
  const totale = valori.reduce((a, b) => a + b, 0);
  if (!(totale > 0)) return [];
  const W = rapporto;
  const aree = valori.map((v) => (v / totale) * W);
  const fuori: Riquadro[] = [];
  let [x, y, w, h] = [0, 0, W, 1];
  const peggiore = (riga: readonly number[], lato: number) => {
    const s = riga.reduce((a, b) => a + b, 0);
    return Math.max((lato * lato * Math.max(...riga)) / (s * s), (s * s) / (lato * lato * Math.min(...riga)));
  };
  for (let i = 0; i < aree.length;) {
    const lato = Math.min(w, h);
    const riga = [aree[i++]];
    while (i < aree.length && peggiore([...riga, aree[i]], lato) <= peggiore(riga, lato)) riga.push(aree[i++]);
    const spessore = riga.reduce((a, b) => a + b, 0) / lato;
    let posto = 0;
    for (const area of riga) {
      const lungo = area / spessore;
      fuori.push(w >= h ? [x, y + posto, spessore, lungo] : [x + posto, y, lungo, spessore]);
      posto += lungo;
    }
    if (w >= h) { x += spessore; w -= spessore; } else { y += spessore; h -= spessore; }
  }
  return fuori.map(([a, b, c, d]) => [(100 * a) / W, 100 * b, (100 * c) / W, 100 * d]);
}
