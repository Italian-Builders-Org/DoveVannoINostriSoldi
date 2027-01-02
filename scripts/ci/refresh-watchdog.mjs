#!/usr/bin/env node
// Refresh watchdog (issue #803, piano A.2). Reads, for every scheduled
// *-refresh.yml workflow, its GitHub state and its last successful run on main,
// and keeps one issue open while an active refresh has not succeeded for three
// cron intervals (never less than seven days). The issue is updated in place and
// closed when every active refresh recovers.
//
// A workflow disabled by hand is a project decision: it is listed in the report
// but never raises the alarm. Any other disabled state (inactivity, fork) is a
// stop nobody chose and does. Unknown cron shapes, missing workflows and API
// errors stop the run: a watchdog that guesses would hide exactly what it exists
// to show.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";

export const ISSUE_MARKER = "<!-- refresh-watchdog -->";
const BOT_LOGIN = "github-actions[bot]";
const MIN_STALE_HOURS = 7 * 24;
const ALARM = new Set(["fermo", "mai-riuscito"]);

/** Hours between two runs of a cron expression, for the shapes the refresh workflows use. */
export function cronIntervalHours(cron) {
  const fields = String(cron).trim().split(/\s+/u);
  const unsupported = () => new Error(`cron non supportato dal watchdog: "${cron}"`);
  if (fields.length !== 5) throw unsupported();
  const [minute, hour, dom, month, dow] = fields;
  if (!/^\d{1,2}$/u.test(minute) || month !== "*") throw unsupported();
  const everyHours = /^\*\/(\d{1,2})$/u.exec(hour);
  if (everyHours && dom === "*" && dow === "*") {
    const n = Number(everyHours[1]);
    if (n >= 1 && 24 % n === 0) return n;
    throw unsupported();
  }
  if (!/^\d{1,2}$/u.test(hour)) throw unsupported();
  if (dom === "*" && dow === "*") return 24;
  if (dom === "*" && /^[0-7]$/u.test(dow)) return 7 * 24;
  // Monthly on a fixed day: the longest month sets the interval.
  if (dow === "*" && /^\d{1,2}$/u.test(dom) && Number(dom) >= 1 && Number(dom) <= 28) return 31 * 24;
  throw unsupported();
}

/** Three intervals of the most frequent schedule, never less than seven days. */
export function staleAfterHours(crons) {
  if (!Array.isArray(crons) || crons.length === 0) throw new Error("nessuna pianificazione da controllare");
  return Math.max(MIN_STALE_HOURS, 3 * Math.min(...crons.map(cronIntervalHours)));
}

/** Scheduled refresh workflows in a .github/workflows directory, sorted by file name. */
export function scheduledRefreshWorkflows(directory) {
  return fs.readdirSync(directory)
    .filter((name) => /-refresh\.yml$/u.test(name))
    .sort()
    .map((file) => {
      const workflow = parse(fs.readFileSync(path.join(directory, file), "utf8")) ?? {};
      const crons = (workflow.on?.schedule ?? []).map((entry) => entry.cron);
      return { file, crons };
    })
    .filter((workflow) => workflow.crons.length > 0);
}

export function classifyRefresh({ file, crons, state, lastSuccessAt }, now) {
  const thresholdHours = staleAfterHours(crons);
  let ageHours = null;
  if (lastSuccessAt !== null) {
    const at = Date.parse(lastSuccessAt);
    if (!Number.isFinite(at)) throw new Error(`${file}: data dell'ultimo successo non valida (${lastSuccessAt})`);
    ageHours = Math.floor((now.getTime() - at) / 3_600_000);
  }
  let status;
  if (state === "disabled_manually") status = "sospeso";
  else if (state !== "active") status = "fermo";
  else if (ageHours === null) status = "mai-riuscito";
  else status = ageHours > thresholdHours ? "fermo" : "ok";
  return { file, crons, state, lastSuccessAt, ageHours, thresholdHours, status };
}

const days = (hours) => `${Math.floor(hours / 24)} giorni`;

export function renderReport(results, now) {
  const alarms = results.filter((r) => ALARM.has(r.status));
  const rows = results.map((r) => [
    `\`${r.file}\``,
    r.status,
    r.lastSuccessAt ? r.lastSuccessAt.slice(0, 10) : "mai",
    r.ageHours === null || r.ageHours === undefined ? "n.d." : days(r.ageHours),
    r.thresholdHours ? days(r.thresholdHours) : "n.d.",
    r.state ?? "n.d.",
  ]);
  return [
    ISSUE_MARKER,
    `Controllo del ${now.toISOString().slice(0, 10)}: ${alarms.length} refresh attivi senza un successo recente su \`main\`.`,
    "",
    "| Workflow | Stato | Ultimo successo | Da | Soglia | Stato GitHub |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows.map((cells) => `| ${cells.join(" | ")} |`),
    "",
    "- `fermo`: workflow attivo senza successi oltre la soglia (tre intervalli di cron, minimo 7 giorni), oppure disattivato da GitHub e non da una persona.",
    "- `mai-riuscito`: workflow attivo senza alcun run riuscito su `main`.",
    "- `sospeso`: disattivato a mano. È una scelta del progetto: compare qui ma non tiene aperta la issue.",
    "",
    "Questa issue è aperta e aggiornata da `.github/workflows/refresh-watchdog.yml` e si chiude da sola quando tutti i refresh attivi tornano a riuscire. Piano: #803; procedura in `docs/FRESHNESS_AND_REFRESH.md`.",
    "",
  ].join("\n");
}

export function planIssueAction(results, existing, now = new Date()) {
  const alarm = results.some((r) => ALARM.has(r.status));
  if (alarm) {
    if (!existing) return { action: "open" };
    return existing.body === renderReport(results, now) ? { action: "none" } : { action: "update" };
  }
  return existing ? { action: "close" } : { action: "none" };
}

async function readState(github, workflows) {
  const listing = await github.request("GET", "/actions/workflows?per_page=100");
  const states = new Map((listing.workflows ?? []).map((w) => [path.basename(w.path), w.state]));
  if (typeof listing.total_count === "number" && listing.total_count > states.size) {
    throw new Error(`elenco dei workflow incompleto (${states.size} su ${listing.total_count})`);
  }
  for (const workflow of workflows) {
    if (!states.has(workflow.file)) throw new Error(`workflow non trovato su GitHub: ${workflow.file}`);
  }
  return Promise.all(workflows.map(async (workflow) => {
    const runs = await github.request(
      "GET",
      `/actions/workflows/${encodeURIComponent(workflow.file)}/runs?branch=main&status=success&per_page=1`,
    );
    return { ...workflow, state: states.get(workflow.file), lastSuccessAt: runs.workflow_runs?.[0]?.created_at ?? null };
  }));
}

export async function runWatchdog({ github, workflows, now = new Date(), dryRun = false }) {
  const results = (await readState(github, workflows)).map((w) => classifyRefresh(w, now));
  const open = await github.request("GET", `/issues?state=open&creator=${encodeURIComponent(BOT_LOGIN)}&per_page=100`);
  // Only the watchdog's own issue: same author and marker, never a pull request.
  const existing = (Array.isArray(open) ? open : []).find((issue) =>
    !issue.pull_request && issue.user?.login === BOT_LOGIN && String(issue.body ?? "").includes(ISSUE_MARKER)) ?? null;
  const report = renderReport(results, now);
  const { action } = planIssueAction(results, existing, now);
  const alarms = results.filter((r) => ALARM.has(r.status)).length;
  const title = `Watchdog refresh: ${alarms} refresh ${alarms === 1 ? "fermo" : "fermi"}`;
  if (!dryRun) {
    if (action === "open") await github.request("POST", "/issues", { title, body: report });
    if (action === "update") await github.request("PATCH", `/issues/${existing.number}`, { title, body: report });
    if (action === "close") {
      await github.request("POST", `/issues/${existing.number}/comments`, {
        body: `Tutti i refresh attivi sono tornati a riuscire.\n\n${report}`,
      });
      await github.request("PATCH", `/issues/${existing.number}`, { state: "closed", state_reason: "completed" });
    }
  }
  return { action, issue: existing?.number ?? null, results, report };
}

function restClient({ apiUrl, repository, token }) {
  if (!/^[\w.-]+\/[\w.-]+$/u.test(repository ?? "")) throw new Error("GITHUB_REPOSITORY mancante o non valido");
  return {
    async request(method, route, body) {
      const response = await fetch(`${apiUrl}/repos/${repository}${route}`, {
        method,
        headers: {
          accept: "application/vnd.github+json",
          "x-github-api-version": "2022-11-28",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`GitHub ${method} ${route}: HTTP ${response.status}`);
      return response.json();
    },
  };
}

// Only the job summary uses the inventory. Alarm decisions and issue bodies stay
// independent of artifact metadata, which can change even during a suspension.
export function renderRunSummary({ report, results, action, issue }, inventory, dryRun = false) {
  const suspended = results.filter((r) => r.status === "sospeso").length;
  const heading = [
    report,
    `Azione: ${action}${dryRun ? " (dry run, nessuna scrittura)" : ""}${issue ? ` sulla issue #${issue}` : ""}`,
    "",
    "### Copertura degli snapshot",
    "",
    `Sospesi manualmente: ${suspended} su ${results.length} workflow pianificati controllati.`,
  ];
  if (inventory === null) {
    return [...heading, "Inventario non leggibile. Periodi e osservazioni non disponibili.", ""].join("\n");
  }

  // source-snapshot-inventory.py escapes literal pipes inside cells.
  const snapshots = new Map();
  for (const line of inventory.split(/\r?\n/u)) {
    if (!line.startsWith("| `")) continue;
    const cells = line.slice(2, -2).split(" | ");
    if (cells.length !== 8) continue;
    const [id, period, observed, , , workflow] = cells;
    const rows = snapshots.get(workflow) ?? [];
    rows.push([id, period || "n.d.", observed || "n.d."]);
    snapshots.set(workflow, rows);
  }
  const rows = results.flatMap(({ file, status }) => {
    const artifacts = snapshots.get(`\`.github/workflows/${file}\``) ?? [["assente in inventario", "n.d.", "n.d."]];
    return artifacts.map((cells) => `| \`${file}\` | ${status} | ${cells.join(" | ")} |`);
  });
  return [
    ...heading,
    "Un run riuscito può lasciare invariati i dati. Periodo e osservazione provengono dall'inventario del commit controllato.",
    "",
    "| Workflow | Stato | Artefatto | Periodo nello snapshot | Osservazione |",
    "| --- | --- | --- | --- | --- |",
    ...rows,
    "",
  ].join("\n");
}

export async function runAndSummarize(options, inventoryPath = new URL("../../docs/SOURCE_SNAPSHOT_INVENTORY.md", import.meta.url)) {
  const result = await runWatchdog(options);
  // Optional metadata must never prevent the watchdog from processing an alarm.
  let inventory = null;
  try {
    inventory = fs.readFileSync(inventoryPath, "utf8");
  } catch (error) {
    console.warn(`refresh-watchdog: inventario non leggibile (${error.code ?? "errore di lettura"})`);
  }
  return renderRunSummary(result, inventory, options.dryRun);
}

async function main(argv) {
  const dryRun = argv.includes("--dry-run");
  const github = restClient({
    apiUrl: process.env.GITHUB_API_URL ?? "https://api.github.com",
    repository: process.env.GITHUB_REPOSITORY,
    token: process.env.GITHUB_TOKEN,
  });
  const directory = path.join(import.meta.dirname, "..", "..", ".github", "workflows");
  const summary = await runAndSummarize({ github, workflows: scheduledRefreshWorkflows(directory), dryRun });
  process.stdout.write(summary);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`refresh-watchdog: ${error.message}`);
    process.exitCode = 1;
  });
}
