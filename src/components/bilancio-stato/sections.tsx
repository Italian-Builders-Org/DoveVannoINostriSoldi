import { BILANCIO_STATO as data } from "@/lib/bilancio-stato-data";

import { Composition, Missions, RevenueChart } from "./state-budget-charts";
import styles from "./state-budget-charts.module.css";

// Server Components: every number in the text comes from the verified snapshot
// (scripts/etl/bilancio_stato.py); the client charts receive only their slice.
const one = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: "always" });
const bn = (mn: number) => `${one.format(mn / 1000)} miliardi`;
const pct = (value: number) => `${one.format(value)}%`;
const source = (id: string) => data.sources.find((s) => s.id === id)!;

function SourceLink({ id, children }: { id: string; children: string }) {
  return <a href={source(id).url} target="_blank" rel="noreferrer" title={source(id).label}>{children}</a>;
}

/** State tax revenue since 2011, tax by tax: extends "da dove arrivano i soldi" of the 2025 report. */
export function StateRevenueHistory() {
  const rev = data.entrate;
  const first = rev.totals[0];
  const last = rev.totals.at(-1)!;
  const tax = (id: string) => rev.taxes.find((t) => t.id === id)!;
  const irpef = tax("irpef");
  const at = (series: typeof irpef, year: number) => series.values.find((v) => v.year === year)!.accertato;
  const top3 = rev.taxes.reduce((sum, t) => sum + at(t, rev.lastYear), 0);
  return (
    <div className={styles.block} id="tasse-dal-2011" data-state-revenue>
      <h3 className={styles.blockTitle}>Le imposte dal {rev.firstYear}, una per una</h3>
      <p className={styles.prose}>
        Le imposte del {rev.lastYear} hanno una storia. Dal {first.year} al {last.year} le entrate tributarie accertate dallo Stato sono passate da
        {" "}{bn(first.accertato)} a {bn(last.accertato)}, a prezzi correnti, cioè senza togliere l&apos;inflazione. Il calo del 2020 è l&apos;anno della
        pandemia. Sono le imposte del bilancio dello Stato: restano fuori i contributi previdenziali e i tributi propri di Regioni e Comuni, quindi non
        sono la pressione fiscale.
      </p>
      <p className={styles.prose}>
        IRPEF, IVA e IRES valgono {bn(top3)} nel {rev.lastYear}, il {pct((top3 / last.accertato) * 100)} delle entrate tributarie. L&apos;IRPEF accertata
        è passata da {bn(at(irpef, irpef.from))} nel {irpef.from} a {bn(at(irpef, rev.lastYear))} nel {rev.lastYear}, sotto i {bn(at(irpef, rev.lastYear - 1))}
        {" "}del {rev.lastYear - 1}. Qui riportiamo il dato senza attribuirgli una causa.
      </p>
      <RevenueChart revenue={rev} />
      <Composition revenue={rev} />
      <p className={styles.note}>
        Fonte: <SourceLink id={rev.sourceId}>Rendiconto generale dello Stato, entrate per articolo (OpenBDAP)</SourceLink>, Ragioneria generale dello Stato, Titolo I sommato articolo per articolo. Controlli: totali 2015-2024
        uguali alle tavole T1 e T2 del <SourceLink id="rgs-tavole-2024">Rendiconto in breve 2024</SourceLink>; accertato 2025 uguale all&apos;articolo 3 e tipologie 2023-2025
        uguali alla tavola 6 bis della <SourceLink id="rgs-relazione-2025">Relazione al Rendiconto 2025</SourceLink>.
      </p>
    </div>
  );
}

/** The 34 missions in the RGS reclassified series: complements the live /stato view with comparable years. */
export function StateMissionsHistory() {
  const { spesa } = data;
  const years = spesa.reclassifiedYears;
  const lastYear = years.at(-1)!;
  const paid = (code: string) => spesa.missions.find((m) => m.code === code)!.values.find((v) => v.year === lastYear)!.pagamenti;
  return (
    <div className={styles.block} data-state-missions>
      <p className={styles.prose}>
        La Ragioneria ha ricostruito il {years[0]} e il {years[1]}-{lastYear} sulla stessa classificazione delle missioni, quella del bilancio {lastYear}:
        questi anni si confrontano tra loro. Per ogni missione trovi lo stanziamento a fine anno, gli impegni e i pagamenti, compresi quelli sugli impegni
        degli anni precedenti.
      </p>
      <p className={styles.prose}>
        Due avvertenze. La sanità non passa da «Tutela della salute» ({bn(paid("020"))} pagati nel {lastYear}): il finanziamento arriva alle Regioni
        attraverso «Relazioni finanziarie con le autonomie territoriali» ({bn(paid("003"))}). «Politiche previdenziali» ({bn(paid("025"))}) sono i
        trasferimenti dello Stato agli enti di previdenza, non le pensioni pagate dall&apos;INPS.
      </p>
      <Missions missions={spesa.missions} years={years} />
      <p className={styles.note}>
        Fonte: <SourceLink id={spesa.sourceId}>Il Rendiconto in breve 2024</SourceLink>, tavole A.7 e A.8, Ragioneria generale dello Stato. Controllo: per ogni anno impegni e pagamenti delle
        34 missioni coincidono con le spese complessive delle tavole T1 e T2. Il consuntivo {lastYear + 1} e i rilasci mensili sono nella vista del periodo,
        con la fonte OpenBDAP.
      </p>
    </div>
  );
}
