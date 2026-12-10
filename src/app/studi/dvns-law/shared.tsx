import type { Finding } from "@/lib/dvns-law";

export const PATH = "/studi/dvns-law";
export const REPORT_PATH = "/studi/dvns-law/report";

export const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
export const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const pct = (share: number) => `${one.format(share * 100)}%`;
/** Estimates are rounded to the hundred: the interval is wide, more digits would suggest false precision. */
export const hundred = (value: number) => integer.format(Math.round(value / 100) * 100);

export const CHECK_LABEL: Record<Finding["check"], string> = {
  online: "Verificato sul sito ufficiale",
  copia_ufficiale: "Verificato sulla copia del testo ufficiale",
  lettura_manuale: "Letto a mano",
};

export function Unavailable({ title }: { title: string }) {
  return (
    <main className="shell page">
      <div className="page-intro">
        <p className="eyebrow">Studio · Esperimento</p>
        <h1>{title}</h1>
        <p>Dati temporaneamente non disponibili: senza i dati verificati non mostriamo numeri.</p>
      </div>
    </main>
  );
}
