import Link from "next/link";
import type { CSSProperties } from "react";

import { binIndex, histogram } from "@/lib/comuni-anagrafe-distribution";

import styles from "./anagrafe.module.css";
import { euro, integer, tick } from "./format";

const share = (value: number, max: number) => `${Math.min(100, Math.max(0, (value / max) * 100))}%`;
const percent = (value: number, max: number): CSSProperties => ({ left: share(value, max) });

export function Distribution({ values, max, bins, median, own, label }: Readonly<{
  values: readonly number[];
  max: number;
  bins: number;
  median: number | null;
  own?: Readonly<{ value: number; name: string; compared: boolean }>;
  label: string;
}>) {
  const counts = histogram(values, max, bins);
  const peak = Math.max(1, ...counts);
  const step = max / bins;
  const ownBin = own ? binIndex(own.value, max, bins) : -1;

  return (
    <div className={styles.distribution} data-own={own ? "" : undefined} role="img" aria-label={label}>
      <div className={styles.bins} aria-hidden="true">
        {counts.map((count, index) => (
          <span
            key={index}
            data-own={index === ownBin && own?.compared ? "" : undefined}
            data-tip={`${index === bins - 1 ? `da ${integer(max - step)} €` : `${euro(index * step)} - ${euro((index + 1) * step)}`}: ${integer(count)}`}
          >
            <i style={{ height: count ? `max(2px, ${(count / peak) * 100}%)` : 0 }} />
          </span>
        ))}
      </div>
      {median === null ? null : <span className={styles.medianLine} style={percent(median, max)} aria-hidden="true" />}
      {own ? (
        <span
          className={styles.ownLine}
          style={percent(own.value, max)}
          data-side={own.value / max > 0.6 ? "left" : "right"}
          data-muted={own.compared ? undefined : ""}
          aria-hidden="true"
        >
          <b>{own.name}</b>
        </span>
      ) : null}
    </div>
  );
}

export function Axis({ max }: Readonly<{ max: number }>) {
  return (
    <div className={styles.axis} aria-hidden="true">
      {[0, 0.25, 0.5, 0.75].map((part) => <span key={part}>{tick(max * part)}</span>)}
      <span>{tick(max)}+ €</span>
    </div>
  );
}

export function YearColumns({ points, voteYears, format }: Readonly<{
  points: readonly Readonly<{ year: number; value: number | null; median?: number | null }>[];
  voteYears: readonly number[];
  format: (value: number | null) => string;
}>) {
  const max = Math.max(1, ...points.flatMap((point) => [point.value ?? 0, point.median ?? 0]));

  return (
    <ul className={styles.columns}>
      {points.map((point) => (
        <li key={point.year} data-year={point.year}>
          <span className={styles.plot} aria-hidden="true">
            <i style={{ height: share(point.value ?? 0, max) }} />
            {point.median == null ? null : <em style={{ bottom: share(point.median, max) }} />}
          </span>
          <span className={styles.year}>
            <span><span className={styles.century}>{String(point.year).slice(0, 2)}</span>{String(point.year).slice(2)}</span>
            {voteYears.includes(point.year) ? <small>voto</small> : null}
          </span>
          <strong>{format(point.value)}</strong>
          {point.median === undefined ? null : (
            <span className={styles.medianValue}><span className="sr-only">Mediana </span>{format(point.median)}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Composition({ total, personale, beniServizi, format }: Readonly<{
  total: number;
  personale: number;
  beniServizi: number;
  format: (value: number) => string;
}>) {
  const parts = [
    { name: "Stipendi", value: personale },
    { name: "Beni e servizi", value: beniServizi },
    { name: "Altro", value: Math.max(0, total - personale - beniServizi) },
  ];

  return (
    <div className={styles.composition}>
      <div aria-hidden="true">
        {parts.map((part) => (part.value > 0 ? <i key={part.name} style={{ flexGrow: part.value }} /> : <i key={part.name} hidden />))}
      </div>
      <ul>
        {parts.map((part) => (
          <li key={part.name}>
            <span>{part.name}</span>
            <strong>{format(part.value)}</strong>
            <small>{total > 0 ? `${Math.round((part.value / total) * 100)}%` : "n.d."}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BarList({ rows }: Readonly<{
  rows: readonly Readonly<{ key: string; name: string; detail?: string; value: number; text: string; href?: string; own?: boolean }>[];
}>) {
  const max = Math.max(1, ...rows.map((row) => row.value));

  return (
    <ul className={styles.barList}>
      {rows.map((row) => (
        <li key={row.key} data-own={row.own ? "" : undefined}>
          <span>
            {row.href ? <Link href={row.href} prefetch={false}>{row.name}</Link> : row.name}
            {row.detail ? <small>{row.detail}</small> : null}
          </span>
          <span className={styles.track} aria-hidden="true"><i style={{ width: share(row.value, max) }} /></span>
          <strong>{row.text}</strong>
        </li>
      ))}
    </ul>
  );
}
