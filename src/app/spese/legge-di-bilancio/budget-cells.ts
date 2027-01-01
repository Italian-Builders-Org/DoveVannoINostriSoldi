type Point = [number, number];
type Cell = { points: Point[]; x: number; y: number; area: number };

// Posizioni iniziali in percentuale, in ordine di stanziamento. L'ultima
// ospita le altre missioni. Nessuna area è fissata dal disegno iniziale.
const SITES: Point[] = [
  [31, 28], [81, 16], [82, 48], [15, 68], [68, 74], [90, 75],
  [50, 61], [10, 92], [69, 94], [90, 94], [40, 87],
];
export const MAIN_MISSIONS = SITES.length - 1;

// Una cella di Voronoi pesata è l'intersezione dei semipiani in cui il
// suo centro minimizza la distanza al quadrato meno il peso.
function cellAt(index: number, weights: number[]): Cell | null {
  const [cx, cy] = SITES[index];
  let points: Point[] = [[0, 0], [100, 0], [100, 100], [0, 100]];
  for (let j = 0; j < weights.length; j++) {
    if (j === index) continue;
    const [ox, oy] = SITES[j];
    const offset = cx * cx + cy * cy - ox * ox - oy * oy + weights[j] - weights[index];
    const side = ([x, y]: Point) => 2 * (x * (ox - cx) + y * (oy - cy)) + offset;
    const clipped: Point[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const start = side(a);
      const end = side(b);
      if (start <= 0) clipped.push(a);
      if ((start <= 0) !== (end <= 0)) {
        const t = start / (start - end);
        clipped.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    points = clipped;
  }

  // Area e baricentro del poligono, per posizionare le etichette all'interno.
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % points.length];
    const cross = ax * by - ay * bx;
    area += cross / 2;
    x += (ax + bx) * cross;
    y += (ay + by) * cross;
  }
  if (area <= 0) return null;
  return { points, area, x: x / (6 * area), y: y / (6 * area) };
}

/** Se il diagramma non converge entro 0,01 punti percentuali, usa l'elenco. */
export function budgetCells(amounts: number[]): Cell[] {
  if (!amounts.length || amounts.length > SITES.length || amounts.some((v) => v <= 0)) return [];
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  const targets = amounts.map((amount) => 10000 * amount / total);
  const weights = amounts.map(() => 0);
  for (let iteration = 0; iteration < 200; iteration++) {
    const cells: Cell[] = [];
    for (let i = 0; i < weights.length; i++) {
      const cell = cellAt(i, weights);
      if (!cell) return [];
      cells.push(cell);
    }
    const errors = targets.map((target, i) => target - cells[i].area);
    if (errors.every((error) => Math.abs(error) < 1)) return cells;
    // Un passo parziale evita oscillazioni tra celle adiacenti.
    errors.forEach((error, i) => { weights[i] += 0.2 * error; });
  }
  return [];
}
