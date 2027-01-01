import type { ReactNode } from "react";

/*
 * Anteprime senza testo per l'archivio /studi: un grafico essenziale o un pittogramma per
 * ogni studio, disegnati in SVG con i colori del sito (funzionano anche in tema scuro).
 * Dove lo studio pubblica cifre, le forme le rispettano in proporzione (fonte: la pagina
 * dello studio); altrove è un pittogramma che non rappresenta dati.
 */

const W = 160;
const H = 100;
const ACCENT = "var(--color-accent-700)";
const INK = "var(--color-text)";
const MUTED = "var(--color-neutral-400)";
const SOFT = "var(--color-neutral-200)";

/** Horizontal ranking bars, longest first. */
function Ranking({ values, color = ACCENT }: { values: number[]; color?: string }) {
  const max = Math.max(...values);
  const step = 76 / values.length;
  return (
    <>
      {values.map((value, i) => (
        <rect key={i} x={20} y={12 + i * step} width={(120 * value) / max} height={step * 0.62} rx={1} fill={color} opacity={1 - i * 0.05} />
      ))}
    </>
  );
}

/** Vertical bars from a baseline; `stack` adds segments on top of each bar. */
function Columns({ stacks, colors }: { stacks: number[][]; colors: string[] }) {
  const max = Math.max(...stacks.map((s) => s.reduce((a, b) => a + b, 0)));
  const gap = 6;
  const bw = (120 - gap * (stacks.length - 1)) / stacks.length;
  return (
    <>
      <line x1={18} x2={142} y1={86} y2={86} stroke={MUTED} strokeWidth={1} />
      {stacks.map((stack, i) => {
        let y = 86;
        return stack.map((value, j) => {
          const h = (70 * value) / max;
          y -= h;
          return <rect key={`${i}-${j}`} x={20 + i * (bw + gap)} y={y} width={bw} height={Math.max(h - 1, 0.5)} fill={colors[j]} />;
        });
      })}
    </>
  );
}

/** Shares (0-1) as bars on a full-length track. */
function Tracks({ parts }: { parts: number[] }) {
  return (
    <>
      {parts.map((part, i) => (
        <g key={i}>
          <rect x={20} y={20 + i * 23} width={120} height={14} fill={MUTED} opacity={0.4} />
          <rect x={20} y={20 + i * 23} width={120 * part} height={14} fill={ACCENT} />
        </g>
      ))}
    </>
  );
}

/** A ring with the share `part` (0-1) highlighted. */
function Share({ part }: { part: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <g transform={`translate(${W / 2} ${H / 2}) rotate(-90)`}>
      <circle r={r} fill="none" stroke={SOFT} strokeWidth={12} />
      <circle r={r} fill="none" stroke={ACCENT} strokeWidth={12} strokeDasharray={`${c * part} ${c}`} />
    </g>
  );
}

/** Two bars compared side by side. */
function Pair({ a, b }: { a: number; b: number }) {
  const max = Math.max(a, b);
  return (
    <>
      <line x1={40} x2={120} y1={86} y2={86} stroke={MUTED} />
      <rect x={48} y={86 - (68 * a) / max} width={26} height={(68 * a) / max} fill={ACCENT} />
      <rect x={86} y={86 - (68 * b) / max} width={26} height={(68 * b) / max} fill={INK} opacity={0.75} />
    </>
  );
}

/** Seats of a chamber on concentric arcs; `filled` share drawn in the accent colour. */
function Hemicycle({ filled, palette }: { filled?: number; palette?: string[] }) {
  const seats: ReactNode[] = [];
  const rows = [20, 26, 32, 38, 44];
  let k = 0;
  const total = rows.reduce((sum, r) => sum + Math.round(r / 2.2), 0);
  rows.forEach((r, row) => {
    const n = Math.round(r / 2.2);
    for (let i = 0; i < n; i++) {
      const a = Math.PI - (Math.PI * i) / (n - 1);
      const share = k / total;
      const fill = palette ? palette[Math.floor(((i / (n - 1)) * palette.length * 0.999))] : share < (filled ?? 0) ? ACCENT : SOFT;
      seats.push(<circle key={`${row}-${i}`} cx={80 + r * 1.5 * Math.cos(a)} cy={86 - r * 1.5 * Math.sin(a)} r={2.4} fill={fill} />);
      k++;
    }
  });
  return <>{seats}</>;
}

/** A grid of small squares; `marked` indexes use the accent colour. */
function Grid({ cols, rows, marked, cell = 8 }: { cols: number; rows: number; marked: (i: number) => boolean; cell?: number }) {
  const gw = cols * cell;
  const gh = rows * cell;
  const x0 = (W - gw) / 2;
  const y0 = (H - gh) / 2;
  const out: ReactNode[] = [];
  for (let i = 0; i < cols * rows; i++) {
    out.push(
      <rect key={i} x={x0 + (i % cols) * cell} y={y0 + Math.floor(i / cols) * cell} width={cell - 2} height={cell - 2} rx={1} fill={marked(i) ? ACCENT : SOFT} />,
    );
  }
  return <>{out}</>;
}

const ART: Record<string, () => ReactNode> = {
  // Quota di appalti senza bando, 2019, 2022 e 2025.
  "appalti-senza-gara": () => <Tracks parts={[0.6, 0.75, 0.72]} />,
  // Quota di Comuni con abitanti in calo e suolo consumato in aumento: Puglia, Italia, Trentino-Alto Adige.
  "comuni-consumo-suolo": () => <Tracks parts={[0.918, 0.665, 0.301]} />,
  // Quota incassata entro l'anno nel 2025: IMU, TARI, multe.
  "comuni-riscossione": () => <Tracks parts={[0.87, 0.615, 0.49]} />,
  // Corte dei conti: delibere primarie per anno, PRSE / PRSP / PRSS.
  "corte-dei-conti-bilanci-locali": () => (
    <Columns
      stacks={[[887, 589, 55], [993, 638, 80], [835, 590, 84], [873, 502, 66], [815, 511, 77], [1043, 501, 85], [1051, 398, 85]]}
      colors={[ACCENT, INK, MUTED]}
    />
  ),
  // I 10 Comuni che spendono di più per abitante (euro per residente).
  "capodanno-piazza": () => <Ranking values={[35.52, 19.88, 10.3, 9.44, 9.14, 9.06, 8.73, 7.31, 7.14, 6.72]} color={INK} />,
  "luminarie-natale": () => <Ranking values={[20.11, 16.87, 14.83, 14.45, 13.4, 13.11, 12.63, 10.46, 10.36, 8.97]} />,
  "bilancio-stato-2025": () => (
    <>
      {[3, 5, 7, 4].map((n, i) =>
        Array.from({ length: n }, (_, j) => (
          <ellipse key={`${i}-${j}`} cx={40 + i * 27} cy={80 - j * 8} rx={11} ry={4} fill={i === 2 ? ACCENT : INK} stroke="var(--color-surface)" strokeWidth={1} />
        )),
      )}
      <line x1={18} x2={142} y1={86} y2={86} stroke={MUTED} />
    </>
  ),
  // Quattro scenari di risparmio: 87,3 / 157,7 / 348,4 / 446,4 milioni.
  "tre-interventi-sprechi": () => <Columns stacks={[[87.3], [157.7], [348.4], [446.4]]} colors={[ACCENT]} />,
  // Versati 2,28 mld contro 820,5 mln stanziati non ancora rendicontati.
  "ex-ilva": () => <Pair a={2280} b={820.5} />,
  "tax-credit-film-natale": () => (
    <>
      <rect x={14} y={24} width={132} height={52} rx={3} fill={INK} />
      {Array.from({ length: 11 }, (_, i) => (
        <g key={i}>
          <rect x={20 + i * 12} y={28} width={6} height={5} rx={1} fill="var(--color-surface)" />
          <rect x={20 + i * 12} y={67} width={6} height={5} rx={1} fill="var(--color-surface)" />
        </g>
      ))}
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={22 + i * 31} y={38} width={26} height={24} fill={i === 1 ? ACCENT : "var(--color-neutral-600)"} />
      ))}
    </>
  ),
  "spesa-scuola-e-risultati": () => (
    <>
      <line x1={18} x2={18} y1={8} y2={86} stroke={MUTED} />
      <line x1={18} x2={150} y1={86} y2={86} stroke={MUTED} />
      {[[32, 20], [44, 26], [58, 62], [66, 30], [80, 24], [86, 72], [98, 22], [108, 70], [124, 46], [138, 66]].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={4.5} fill={i === 0 ? ACCENT : INK} opacity={i === 0 ? 1 : 0.6} />
      ))}
    </>
  ),
  "deficit-e-prestiti": () => (
    <>
      {[[14, 40], [8, 46], [24, 8], [20, -14], [40, 12], [22, -10]].map(([deficit, prestiti], i) => (
        <g key={i}>
          <rect x={16 + i * 22} y={62 - deficit} width={8} height={deficit} fill={INK} opacity={0.7} />
          <rect x={25 + i * 22} y={prestiti > 0 ? 62 - prestiti : 62} width={8} height={Math.abs(prestiti)} fill={ACCENT} />
        </g>
      ))}
      <line x1={10} x2={150} y1={62} y2={62} stroke={MUTED} />
    </>
  ),
  superbonus: () => (
    <>
      {[0, 1, 2, 3, 4].map((i) => {
        const h = [34, 48, 40, 56, 30][i];
        const x = 18 + i * 26;
        return (
          <g key={i}>
            <rect x={x} y={86 - h} width={22} height={h} fill={i === 3 ? ACCENT : INK} opacity={i === 3 ? 1 : 0.7} />
            <path d={`M${x - 2} ${86 - h} L${x + 11} ${74 - h} L${x + 24} ${86 - h} Z`} fill={i === 3 ? ACCENT : INK} opacity={i === 3 ? 1 : 0.7} />
          </g>
        );
      })}
      <line x1={10} x2={150} y1={86} y2={86} stroke={MUTED} />
    </>
  ),
  // Le prime voci della spesa finale 2027, in miliardi.
  "manovra-2027-2029": () => <Ranking values={[129.2, 114.9, 107.2, 95.7, 80.2, 75, 74.8]} />,
  // Affidamenti diretti per fasce di 5 mila euro: il gradino prima di 140 mila.
  "societa-partecipate": () => (
    <>
      {[37, 19, 25, 32, 43, 23, 40, 123, 5, 1, 3, 1].map((n, i) => {
        const h = Math.max(1, n * 0.6);
        return <rect key={i} x={12 + i * 11.5} y={88 - h} width={9.5} height={h} fill={i === 7 ? ACCENT : INK} opacity={i === 7 ? 1 : 0.7} />;
      })}
      <line x1={10} x2={150} y1={88} y2={88} stroke={MUTED} />
    </>
  ),
  // Aliquota del 26%.
  "exit-tax": () => <Share part={0.26} />,
  // Il 10% più ricco detiene il 60,6% della ricchezza netta.
  patrimoniale: () => <Grid cols={10} rows={10} cell={8} marked={(i) => i < 61} />,
  // Contribuenti che scelgono: 40,2%.
  "otto-e-due-per-mille": () => <Share part={0.402} />,
  // Assegno unico erogato: 11,9 / 16,5 / 7,6 miliardi (2024 parziale).
  famiglie: () => <Columns stacks={[[11.9], [16.5], [7.6]]} colors={[INK]} />,
  "dai-fondi-ai-posti": () => <Grid cols={14} rows={6} cell={9} marked={(i) => i % 14 < 9} />,
  // 3.561 posti già disponibili su 63.192 finanziati: 5,6%.
  "studentati-pnrr": () => <Share part={0.056} />,
  // Commi delle leggi 2020-2026 che richiamano ciascuna delle sette leggi precedenti: più scuro, più commi.
  "leggi-di-bilancio": () => (
    <>
      {[[82], [19, 27], [23, 17, 11], [29, 29, 26, 20], [52, 25, 10, 21, 20], [48, 28, 20, 16, 15, 15], [53, 32, 31, 16, 11, 22, 18]].map((row, r) =>
        row.map((n, c) => <rect key={`${r}.${c}`} x={26 + (7 - row.length + c) * 15.6} y={9 + r * 12} width={14} height={10.4} fill={n >= 50 ? ACCENT : INK} opacity={n >= 50 ? 1 : 0.18 + n / 70} />),
      )}
    </>
  ),
  // Pagamenti per l'informatica dal 2019 al 2026, in miliardi di euro.
  "spesa-informatica": () => (
    <>
      {[2.28, 2.52, 2.7, 2.99, 3.3, 4, 4.67, 5.06].map((v, i) => <rect key={i} x={20 + i * 15.2} y={88 - v * 15} width={12.4} height={v * 15} fill={i < 6 ? INK : ACCENT} opacity={i < 6 ? 0.35 + i * 0.09 : 1} />)}
    </>
  ),
  "leggi-alla-prova": () => (
    <>
      {Array.from({ length: 4 }, (_, i) => (
        <g key={i}>
          <rect x={34} y={16 + i * 18} width={12} height={12} rx={2} fill="none" stroke={INK} strokeWidth={1.6} />
          <path d={`M36.5 ${22 + i * 18} l3 3 l5 -6`} fill="none" stroke={ACCENT} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <rect x={54} y={19 + i * 18} width={[72, 58, 66, 48][i]} height={6} rx={3} fill={SOFT} />
        </g>
      ))}
    </>
  ),
  // Ogni quadrato è un errore pubblicato.
  "dvns-law": () => <Grid cols={18} rows={8} cell={7.5} marked={(i) => (i * 7) % 11 === 0} />,
  "redditi-parlamentari": () => (
    <Hemicycle palette={["var(--color-neutral-600)", ACCENT, INK, MUTED, "var(--color-neutral-500)"]} />
  ),
  "presenze-camera": () => <Hemicycle filled={0.72} />,
  "costo-magistratura": () => (
    <>
      <path d="M22 34 L80 14 L138 34 Z" fill={INK} />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={30 + i * 22} y={38} width={10} height={40} fill={i === 2 ? ACCENT : INK} opacity={i === 2 ? 1 : 0.75} />
      ))}
      <rect x={20} y={80} width={120} height={6} fill={INK} />
    </>
  ),
  "rendite-inefficienze": () => (
    <>
      <Grid cols={12} rows={7} cell={9} marked={(i) => [15, 28, 41, 50, 67].includes(i)} />
    </>
  ),
};

/** The monthly editions share a calendar with their month highlighted. */
function Calendar({ month }: { month: number }) {
  return <Grid cols={4} rows={3} cell={18} marked={(i) => i === month - 1} />;
}

export function hasStudyArt(id: string) {
  return id in ART || /^\d{4}-\d{2}$/.test(id);
}

export function StudyArt({ id }: { id: string }) {
  const monthly = /^\d{4}-(\d{2})$/.exec(id);
  const art = monthly ? <Calendar month={Number(monthly[1])} /> : ART[id]?.();
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="presentation" focusable="false">
      {art}
    </svg>
  );
}
