import type { ReactNode } from "react";
import styles from "./catalog-search.module.css";

export function CatalogFilters({ count, children }: Readonly<{ count: number; children: ReactNode }>) {
  return (
    <details open={count > 0}>
      <summary>Filtri{count > 0 && ` (${count})`}</summary>
      <div className={`filter-grid ${styles.fields}`}>{children}</div>
    </details>
  );
}
