import type { ReactNode } from "react";
import type { Theme } from "@/lib/theme";
import { PLANT_GLOSSARY } from "@/lib/ex-ilva-plant-info";
import { plantLegend } from "@/app/studi/ex-ilva/plant-map";

type SourceStyles = Readonly<{
  legend: string;
  glossary: string;
  note: string;
}>;

export function ExIlvaMapLegend({ year, theme, className }: { year: number; theme: Theme; className: string }) {
  return (
    <ul className={className} aria-label="Legenda della mappa" data-plant-legend>
      {plantLegend(year, theme).map((entry) => (
        <li key={entry.label}>
          <span style={{ background: entry.color }} aria-hidden="true" />
          {entry.label}
        </li>
      ))}
    </ul>
  );
}

export function ExIlvaMapGlossary({ className, showTitle = true }: { className: string; showTitle?: boolean }) {
  return (
    <div className={className}>
      {showTitle ? <h3>Che cosa sono gli impianti</h3> : null}
      <dl>
        {Object.entries(PLANT_GLOSSARY).map(([kind, [name, text]]) => (
          <div key={kind}>
            <dt>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function ExIlvaMapMethodNote({ className }: { className: string }) {
  return (
    <p className={className}>
      Modello semplificato: le altezze misurate sono del 2008-2010 e alcune sono ricostruite; la città è quella di oggi in tutti gli anni e
      l&apos;estensione dello stabilimento è quella attuale già dal 1965. Le date di coperture e altoforni sono spiegate nel{" "}
      <a href="https://ilva-timeline.vercel.app/methods.html#plants" target="_blank" rel="noreferrer">
        metodo di ilva-timeline
      </a>
      ; lo spegnimento del 2026, cominciato a novembre, viene dalla{" "}
      <a href="https://www.avvenire.it/ex-ilva-al-via-le-operazioni-di-spegnimento-degli-altoforni_115212" target="_blank" rel="noreferrer">
        stampa
      </a>
      . Polveri e fumo sono un&apos;animazione illustrativa: seguono i venti da nord-ovest e l&apos;ultima produzione di acciaio documentata, ma non
      misurano nulla; le polveri escono solo dai parchi ancora scoperti, minerale fino al 2019 e carbone fino al 2021. Gli importi non hanno un
      luogo nello stabilimento, quindi la mappa non li distribuisce sugli impianti.
    </p>
  );
}

export function ExIlvaMapSourcesBody({
  year,
  theme,
  styles,
}: {
  year: number;
  theme: Theme;
  styles: SourceStyles;
}): ReactNode {
  return (
    <>
      <ExIlvaMapLegend year={year} theme={theme} className={styles.legend} />
      <ExIlvaMapGlossary className={styles.glossary} />
      <ExIlvaMapMethodNote className={styles.note} />
    </>
  );
}