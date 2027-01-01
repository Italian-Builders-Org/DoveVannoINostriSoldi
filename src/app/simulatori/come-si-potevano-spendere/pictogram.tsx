import type { Icona } from "@/lib/simulatori/spesa-alternativa-contract";

/** Line drawings on a 48px grid, one per reference cost. Decorative: the text next to them says the same. */
const o = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

const PATHS: Record<Icona, string> = {
  infanzia: "M7 41V27h14v14zM27 41V27h14v14zM17 22V8h14v14zM5 41h38M21 18l3-7 3 7M22.5 15.5h3M11 34h6M31 31h6v6h-6z",
  scuola: `M6 40h36M10 40V22l14-8 14 8v18M20 40v-9h8v9M24 14V6h8v5h-8M14 28h2M32 28h2${o(24, 23, 2.5)}`,
  letto: `M6 38V14M6 32h36v6M42 32v-6a6 6 0 0 0-6-6H20v12${o(13, 25, 4)}`,
  salute: "M6 40h36M10 40V12h28v28M20 40v-8h8v8M24 16v10M19 21h10",
  autobus: "M8 34V12a3 3 0 0 1 3-3h26a3 3 0 0 1 3 3v22zM8 26h32M14 29h3M31 29h3M14 34v5M34 34v5M25 12l-3 5.5h4L23 23",
  ciclabile: `M12 33l6-14h12l6 14M18 19l6 14H12M30 19l-6 14M28 13h5l-3 6M15 15h6l-3 4${o(12, 33, 7)}${o(36, 33, 7)}`,
  docente: `M16 8h26v20H24M23 15h12M27 21h8M5 41v-4a8 8 0 0 1 14-5l7-6M21 41v-7${o(13, 22, 5)}`,
  infermiere: "M15 14l2-8h14l2 8zM24 8v4M22 10h4M8 42v-3c0-6 7-10 16-10s16 4 16 10v3M24 33v6M21 36h6M17 14v3a7 7 0 0 0 14 0v-3",
  comune: "M6 40h36M9 40V20M39 40V20M17 40V20M31 40V20M24 40V20M6 20h36L24 8z",
  borsa: "M24 10L4 19l20 9 20-9zM12 23v10c4 5 20 5 24 0V23M44 19v11",
  famiglia: `M5 40V29c0-4 4-6 8-6 3 0 5 1 6 3M43 40V29c0-4-4-6-8-6-3 0-5 1-6 3M17 40v-2c0-3 3-5 7-5s7 2 7 5v2${o(13, 15, 4.5)}${o(35, 15, 4.5)}${o(24, 27, 3.5)}`,
};

export function Pictogram({ name, size = 48 }: { name: Icona; size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}
