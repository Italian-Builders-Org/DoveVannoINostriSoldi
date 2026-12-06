import { WORK_DEATHS, type WorkDeath } from "@/lib/ex-ilva-work-deaths";

import study from "./ex-ilva.module.css";
import styles from "./plant-data.module.css";

const EMPLOYER = { ilva: "dipendente dello stabilimento", contractor: "ditta appaltatrice" } as const;

function Cases({ cases }: { cases: WorkDeath[] }) {
  return (
    <ul className={styles.cases}>
      {cases.map((item) => (
        <li key={item.date + item.place} data-work-death={item.year}>
          <strong>{item.date}</strong>
          <span>
            {item.place}
            {item.employer ? `, ${EMPLOYER[item.employer]}` : ""}. {item.how}{" "}
            {item.sources.map((s, i) => (
              <span key={s.url}>{i ? " · " : ""}<a href={s.url} target="_blank" rel="noreferrer">{s.label}</a></span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The cases of the chosen year, then the whole list: never a total. */
export function PlantDeaths({ year }: { year: number }) {
  const cases = WORK_DEATHS.filter((item) => item.year === year);
  return (
    <figure className={study.figure} aria-labelledby="morti-caption" data-plant-deaths={year}>
      <figcaption id="morti-caption">
        <strong>Morti sul lavoro documentate</strong>
        <span>elenco non esaustivo, senza totali: solo i casi con un atto pubblico o due editori indipendenti</span>
      </figcaption>
      {cases.length > 0 ? <Cases cases={cases} /> : <p className={styles.value}>Nessun caso in elenco per il {year}: non vuol dire che non ce ne siano stati.</p>}
      <details className={styles.all}>
        <summary>Tutti i casi in elenco</summary>
        <Cases cases={WORK_DEATHS} />
      </details>
      <p className={styles.note}>
        L&apos;elenco parte dal 2003 e non è completo: non abbiamo trovato un elenco pubblico completo. I casi con una sola fonte leggibile o con
        date discordi non sono inclusi. Non riportiamo nomi ed età. Le malattie professionali sono fuori dall&apos;elenco.
      </p>
    </figure>
  );
}
