"use client";

import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import type { AiActivity } from "@/lib/assistant/activity-contracts";
import styles from "@/app/assistente/assistant.module.css";

const SECONDS = new Intl.NumberFormat("it-IT", { style: "unit", unit: "second", unitDisplay: "short", minimumFractionDigits: 1, maximumFractionDigits: 1 });

function activityIcon(item: AiActivity): IconName {
  if (item.id === "attachments") return "paperclip";
  if (item.id === "planning") return "search";
  if (item.id === "answer") return "edit";
  return "book-open";
}

function ActivityRow({ item }: { item: AiActivity }) {
  return (
    <li className={styles.activityRow}>
      <Icon name={activityIcon(item)} size={16} />
      <div>
        {item.status === "done" ? item.label : "Passaggio interrotto"}
        {item.resources?.map((resource, index) => <div key={index} className={styles.activityResource}>{resource}</div>)}
      </div>
    </li>
  );
}

/** Keep the same line above the first paragraph while streaming and after completion. */
export function AssistantActivity({ activities, active, stopped, startedAt, finishedAt }: {
  activities: readonly AiActivity[];
  active: boolean;
  stopped?: boolean;
  startedAt: number;
  finishedAt?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [active]);

  // Steps can run together: show one still running, or the last that ended.
  const current = activities.findLast((item) => item.status === "running") ?? activities.at(-1);
  if (!current) return null;
  const interrupted = stopped || (!active && activities.some(item => item.status === "running"));
  const elapsed = SECONDS.format(Math.max(0, ((finishedAt ?? now) - startedAt) / 1000));
  const dataset = current.id.startsWith("query-") && current.resources?.[0];
  const step = dataset && current.status === "running" ? `Consulto «${dataset}»` : current.label;
  const consulted = activities.filter((item) => item.id.startsWith("query-") && item.label === "Dataset consultato").flatMap((item) => item.resources ?? []);
  const names = [...new Set(consulted)];
  const summary = interrupted ? "Ricerca interrotta" : names.length === 1 ? `Dati consultati: ${names[0]}` : names.length ? `Dati consultati: ${names.length} fonti` : "Passaggi della ricerca";
  const icon = active ? activityIcon(current) : interrupted ? "close" : "check";

  return (
    <div className={styles.activity} data-assistant-activity data-active={active}>
      <button type="button" className={styles.activitySummary} aria-expanded={expanded} onClick={() => setExpanded(!expanded)} disabled={active}>
        <span key={active ? current.id : summary} className={styles.activityStep}>
          <Icon name={icon} size={18} />
          <span className={styles.activityLabel}>{active ? step : summary}</span>
        </span>
        {active || interrupted ? <time>{elapsed}</time> : null}
        {!active ? <Icon className={styles.activityChevron} name="chevron-down" size={16} /> : null}
      </button>
      {!active ? (
        <div className={styles.activityBody} data-open={expanded} aria-hidden={!expanded} inert={!expanded}>
          <ol>{activities.map(item => <ActivityRow key={item.id} item={item} />)}</ol>
        </div>
      ) : null}
    </div>
  );
}
