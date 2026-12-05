"use client";

import { useId, useState } from "react";

import styles from "./per-mille.module.css";

export type OttoExplorerYear = {
  payoutYear: number;
  taxYear: number;
  provisional: boolean;
  amount: number | null;
  participation: number;
  split: boolean;
  rows: { id: string; name: string; choices: number | null; shareOfChoices: number | null; amount: number | null; shareOfAmount: number | null; nonExpressedAmount: number | null }[];
  quotas: { id: string; name: string; choices: number | null; shareOfChoices: number | null }[];
};

export type DueExplorerYear = {
  declarationYear: number;
  incomeYear: number;
  amountLabel: string;
  amount: number;
  choices: number;
  participation: number;
  parties: { name: string; choices: number; shareOfChoices: number; amount: number; shareOfAmount: number }[];
};

const integer = new Intl.NumberFormat("it-IT", { maximumFractionDigits: 0, useGrouping: "always" });
const pct = (value: number | null) => (value === null ? "n.d." : `${value.toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);
const euro = (value: number) => `${integer.format(value)} €`;

function YearSelect({ label, value, options, onChange }: { label: string; value: number; options: { value: number; label: string }[]; onChange: (value: number) => void }) {
  const id = useId();
  return (
    <div className={styles.picker}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </div>
  );
}

export function OttoExplorer({ years, initial }: { years: OttoExplorerYear[]; initial: number }) {
  const [selected, setSelected] = useState(initial);
  const year = years.find((y) => y.payoutYear === selected) ?? years[0];
  const options = [...years].reverse().map((y) => ({ value: y.payoutYear, label: `${y.payoutYear} (redditi ${y.taxYear})${y.provisional ? ", provvisorio" : ""}` }));
  const captionId = useId();
  return (
    <div className={styles.explorer} data-explorer="otto">
      <YearSelect label="Anno di ripartizione" value={year.payoutYear} options={options} onChange={setSelected} />
      <p className={styles.summary} aria-live="polite">
        {year.provisional ? (
          <>Ripartizione {year.payoutYear}, redditi {year.taxYear}: hanno scelto il {pct(year.participation)} dei contribuenti. Le scelte sono provvisorie e il MEF non ha ancora calcolato gli importi.</>
        ) : (
          <>Ripartizione {year.payoutYear}, redditi {year.taxYear}: {euro(year.amount ?? 0)} in tutto. Hanno scelto il {pct(year.participation)} dei contribuenti.</>
        )}
      </p>
      <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby={captionId} tabIndex={0}>
        <table className={`${styles.table} ${styles.wide}`}>
          <caption id={captionId}>Scelte e importi per beneficiario, ripartizione {year.payoutYear}</caption>
          <thead>
            <tr>
              <th scope="col">Beneficiario</th>
              <th scope="col" className={styles.num}>Scelte</th>
              <th scope="col" className={styles.num}>% delle scelte</th>
              <th scope="col" className={styles.num}>Importo</th>
              <th scope="col" className={styles.num}>% dell&apos;importo</th>
              {year.split ? <th scope="col" className={styles.num}>Di cui da scelte non espresse</th> : null}
            </tr>
          </thead>
          <tbody>
            {year.rows.map((row) => (
              <tr key={row.id} data-row={row.id}>
                <th scope="row">{row.name}</th>
                <td className={styles.num}>{row.choices === null ? "n.d." : integer.format(row.choices)}</td>
                <td className={styles.num}>{pct(row.shareOfChoices)}</td>
                <td className={styles.num}>{row.amount === null ? "Non ancora calcolato" : euro(row.amount)}</td>
                <td className={styles.num}>{pct(row.shareOfAmount)}</td>
                {year.split ? <td className={styles.num}>{row.nonExpressedAmount === null ? "n.d." : euro(row.nonExpressedAmount)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {year.quotas.length ? (
        <details className={styles.details}>
          <summary>Come si dividono le scelte per lo Stato ({year.quotas.length} finalità)</summary>
          <ul className={styles.quotaList}>
            {year.quotas.map((q) => (
              <li key={q.id}>
                <span>{q.name}</span>
                <strong>{q.choices === null ? "n.d." : integer.format(q.choices)} scelte, {pct(q.shareOfChoices)}</strong>
              </li>
            ))}
          </ul>
          <p className={styles.note}>Le finalità sono una ripartizione delle scelte per lo Stato, non beneficiari aggiuntivi. Il MEF le pubblica dai redditi 2019.</p>
        </details>
      ) : null}
    </div>
  );
}

export function DueExplorer({ years, initial }: { years: DueExplorerYear[]; initial: number }) {
  const [selected, setSelected] = useState(initial);
  const year = years.find((y) => y.declarationYear === selected) ?? years[0];
  const options = [...years].reverse().map((y) => ({ value: y.declarationYear, label: `Dichiarazioni ${y.declarationYear} (redditi ${y.incomeYear})` }));
  const captionId = useId();
  const max = Math.max(...year.parties.map((p) => p.amount));
  return (
    <div className={styles.explorer} data-explorer="due">
      <YearSelect label="Anno della dichiarazione" value={year.declarationYear} options={options} onChange={setSelected} />
      <p className={styles.summary} aria-live="polite">
        Dichiarazioni {year.declarationYear}: {integer.format(year.choices)} scelte valide, il {pct(year.participation)} dei contribuenti, per{" "}
        {euro(year.amount)} di 2 per mille {year.amountLabel} a {year.parties.length} partiti.
      </p>
      <div className={`table-scroll ${styles.tableScroll}`} role="region" aria-labelledby={captionId} tabIndex={0}>
        <table className={`${styles.table} ${styles.wide}`}>
          <caption id={captionId}>2 per mille per partito, dichiarazioni {year.declarationYear}</caption>
          <thead>
            <tr>
              <th scope="col">Partito</th>
              <th scope="col" className={styles.num}>Scelte</th>
              <th scope="col" className={styles.num}>% delle scelte</th>
              <th scope="col" className={styles.num}>Importo {year.amountLabel}</th>
              <th scope="col" className={styles.num}>% dell&apos;importo</th>
            </tr>
          </thead>
          <tbody>
            {year.parties.map((p) => (
              <tr key={p.name}>
                <th scope="row">
                  {p.name}
                  <span className={styles.inlineTrack} aria-hidden="true"><span style={{ width: `${(p.amount / max) * 100}%` }} /></span>
                </th>
                <td className={styles.num}>{integer.format(p.choices)}</td>
                <td className={styles.num}>{pct(p.shareOfChoices)}</td>
                <td className={styles.num}>{euro(p.amount)}</td>
                <td className={styles.num}>{pct(p.shareOfAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
