import type { ReactNode } from "react";
import { Icon } from "./icons";
import styles from "./guide-layout.module.css";

export function GuideLayout({ index, children }: { index: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.layout}>
      <nav className={styles.index} aria-label="In questa pagina">
        <details>
          <summary>
            <Icon name="list" size={20} />
            In questa pagina
            <Icon name="chevron-down" size={16} />
          </summary>
          {index}
        </details>
        <div>
          <p>In questa pagina</p>
          {index}
        </div>
      </nav>
      <div className={styles.body}>{children}</div>
    </div>
  );
}
