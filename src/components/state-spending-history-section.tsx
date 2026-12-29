import { SpendingHistoryChart } from "@/components/charts/spending-history-chart";
import {
  getStateSpendingHistory,
  type StateSpendingHistory,
} from "@/lib/bdap-history";
import dossier from "@/components/dossier/dossier.module.css";
import styles from "./state-spending-history-section.module.css";

const PAGE_HISTORY_BUDGET_MS = 5_000;

const observedAtFormatter = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Rome",
});

function compactEuro(value: number): string {
  const absolute = Math.abs(value);
  if (absolute >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toLocaleString("it-IT", { maximumFractionDigits: 1 })} mld €`;
  }
  if (absolute >= 1_000_000) {
    return `${(value / 1_000_000).toLocaleString("it-IT", { maximumFractionDigits: 1 })} mln €`;
  }
  return `${value.toLocaleString("it-IT", { maximumFractionDigits: 0 })} €`;
}

async function loadHistory(): Promise<StateSpendingHistory | null> {
  try {
    return await getStateSpendingHistory({
      deadlineMs: PAGE_HISTORY_BUDGET_MS,
      signal: AbortSignal.timeout(PAGE_HISTORY_BUDGET_MS),
    });
  } catch {
    return null;
  }
}

function HistoryUnavailable() {
  return (
    <section id="mesi" className={dossier.sezione} aria-labelledby="mesi-t">
      <h2 id="mesi-t">Come cambiano i pagamenti durante l&apos;anno</h2>
      <p>La fonte non ha restituito i totali dei singoli mesi. Riprova più tardi.</p>
    </section>
  );
}

export function StateSpendingHistoryFallback() {
  return (
    <section id="mesi" className={dossier.sezione} aria-busy="true">
      <h2>Come cambiano i pagamenti durante l&apos;anno</h2>
      <div className={styles.loadingGrid} aria-hidden="true">
        <div />
        <div />
      </div>
    </section>
  );
}

export async function StateSpendingHistorySection() {
  const history = await loadHistory();
  if (!history || history.points.length === 0) return <HistoryUnavailable />;

  const latest = history.points.at(-1);
  const monthlyPoints = history.points.filter(
    (point): point is typeof point & { monthlyPaid: number } => point.monthlyPaid !== null,
  );
  const maxMonth = monthlyPoints.reduce(
    (maximum, point) => point.monthlyPaid > maximum.monthlyPaid ? point : maximum,
    monthlyPoints[0],
  );
  const averageMonthly = latest ? latest.cumulativePaid / latest.month : 0;
  const hasMissingMonths = history.coverage.missingMonths.length > 0;

  return (
    <section id="mesi" className={dossier.sezione} aria-labelledby="mesi-t">
      <h2 id="mesi-t">Come cambiano i pagamenti durante l&apos;anno</h2>
      <p>La Ragioneria pubblica il totale dal 1° gennaio al mese indicato. Il valore di ogni mese è la differenza tra due totali consecutivi.</p>

      <div className={styles.metrics}>
        <div>
          <span>Ultimo mese disponibile</span>
          <strong>{latest?.monthlyPaid === null || !latest ? "Non calcolabile" : compactEuro(latest.monthlyPaid)}</strong>
          <small>{latest ? `${latest.monthName} ${latest.year}` : "Dato non disponibile"}</small>
        </div>
        <div>
          <span>Media mensile da gennaio</span>
          <strong>{compactEuro(averageMonthly)}</strong>
          <small>Totale da gennaio diviso {latest?.month ?? history.points.length} mesi</small>
        </div>
        <div>
          <span>Mese con più pagamenti</span>
          <strong>{maxMonth ? compactEuro(maxMonth.monthlyPaid) : "Non calcolabile"}</strong>
          <small>{maxMonth?.monthName ?? "Servono due mesi consecutivi"}</small>
        </div>
      </div>

      <SpendingHistoryChart data={history.points} />

      {hasMissingMonths && (
        <p className={styles.coverageNote}>
          Storico parziale: OpenBDAP non ha restituito {history.coverage.missingMonths.join(", ").toLocaleLowerCase("it-IT")}.
          I mesi mancanti non sono stati stimati.
        </p>
      )}

      <p className={dossier.nota}>Letto dalla fonte il {observedAtFormatter.format(new Date(history.observedAt))}. <a className="link-external" href={history.methodology.officialSemanticsUrl} target="_blank" rel="noreferrer">Come la Ragioneria calcola i totali mensili</a></p>
    </section>
  );
}
