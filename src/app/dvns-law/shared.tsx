export const HUB_PATH = "/dvns-law";
export const STUDIO_V1_PATH = "/dvns-law/studio-v1";
export const NORMATIVA_PATH = "/dvns-law/normativa";
/** @deprecated use STUDIO_V1_PATH */
export const PATH = STUDIO_V1_PATH;

export const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
export const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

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
