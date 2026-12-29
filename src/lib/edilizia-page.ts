import "server-only";

import { istatPermessiCostruireData, istatPermessiCostruireMetadata } from "@/lib/istat-permessi-costruire-snapshot";

type Cella = Readonly<{ value: number | null; status: string }>;
type Lettura = (cella: Cella, percorso: string) => Cella;

const SETTORI = [["agricoltura", "Agricoltura"], ["industria", "Industria e artigianato"], ["commercio", "Commercio, alloggio e ristorazione"], ["altro", "Altri usi"]] as const;
const medie = (parti: readonly (number | null)[], totali: readonly (number | null)[]) =>
  parti.map((v, i) => (v === null || !totali[i] ? null : v / totali[i]!));

/** Building permits by year. A cell the source leaves empty stays null, also in the averages worked out from it. */
export function getEdiliziaView(leggi: Lettura = (cella) => cella) {
  const { a1, a2, a3, a4 } = istatPermessiCostruireData.tables;
  const valore = (cella: Cella, percorso: string) => {
    const { status, value } = leggi(cella, percorso);
    return status === "observed" ? value : null;
  };
  const anni = a1.years.map((r) => r.year);
  for (const tavola of [a2, a3, a4]) if (tavola.years.some((r, i) => r.year !== anni[i])) throw new Error("Permessi di costruire: anni diversi fra le tavole");

  const abitazioni = a1.years.map((r) => valore(r.abitazioni.numero, `a1/${r.year}/abitazioni`));
  const fabbricati = a1.years.map((r) => valore(r.fabbricati.numero, `a1/${r.year}/fabbricati`));
  const superficie = a1.years.map((r) => valore(r.abitazioni.superficieUtile, `a1/${r.year}/superficie`));
  const stanze = a1.years.map((r) => valore(r.abitazioni.stanze, `a1/${r.year}/stanze`));
  const accessori = a1.years.map((r) => valore(r.abitazioni.accessoriInterni, `a1/${r.year}/accessori`));
  return {
    anni,
    abitazioni,
    fabbricati,
    superficie,
    stanze,
    accessori,
    superficieMedia: medie(superficie, abitazioni),
    stanzeMedie: medie(stanze, abitazioni),
    abitazioniPerFabbricato: medie(abitazioni, fabbricati),
    abitazioniDaAmpliamenti: a2.years.map((r) => valore(r.ampliamentiConAbitazioni.abitazioni, `a2/${r.year}/abitazioni`)),
    volumi: [
      { id: "case", nome: "Nuovi edifici residenziali", valori: a1.years.map((r) => valore(r.fabbricati.volume, `a1/${r.year}/volume`)), superfici: a1.years.map((r) => valore(r.fabbricati.superficieTotale, `a1/${r.year}/superficieTotale`)) },
      { id: "case-ampliate", nome: "Ampliamenti di edifici residenziali", valori: a2.years.map((r) => valore(r.totaleAmpliamenti.volume, `a2/${r.year}/volume`)), superfici: a2.years.map((r) => valore(r.totaleAmpliamenti.superficieTotale, `a2/${r.year}/superficieTotale`)) },
      { id: "altri", nome: "Nuovi edifici non residenziali", valori: a3.years.map((r) => valore(r.sectors.totale.volume, `a3/${r.year}/volume`)), superfici: a3.years.map((r) => valore(r.sectors.totale.superficieTotale, `a3/${r.year}/superficieTotale`)) },
      { id: "altri-ampliati", nome: "Ampliamenti di edifici non residenziali", valori: a4.years.map((r) => valore(r.sectors.totale.volume, `a4/${r.year}/volume`)), superfici: a4.years.map((r) => valore(r.sectors.totale.superficieTotale, `a4/${r.year}/superficieTotale`)) },
    ],
    totaleNonResidenziali: a3.years.map((r) => valore(r.sectors.totale.fabbricati, `a3/${r.year}/totale`)),
    settori: SETTORI.map(([id, nome]) => ({
      id,
      nome,
      fabbricati: a3.years.map((r) => valore(r.sectors[id].fabbricati, `a3/${r.year}/${id}/fabbricati`)),
      volume: a3.years.map((r) => valore(r.sectors[id].volume, `a3/${r.year}/${id}/volume`)),
      ampliamenti: a4.years.map((r) => valore(r.sectors[id].volume, `a4/${r.year}/${id}/volume`)),
    })),
    fonte: istatPermessiCostruireMetadata.source,
  };
}
