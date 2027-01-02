import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { parse } from "yaml";
import {
  ISSUE_MARKER,
  classifyRefresh,
  cronIntervalHours,
  planIssueAction,
  renderReport,
  renderRunSummary,
  runAndSummarize,
  runWatchdog,
  scheduledRefreshWorkflows,
  staleAfterHours,
} from "../scripts/ci/refresh-watchdog.mjs";

const WORKFLOWS = path.join(import.meta.dirname, "..", ".github", "workflows");
const NOW = new Date("2026-12-04T12:00:00Z");
const hoursAgo = (hours) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();

test("cron intervals cover every schedule shape used by the refresh workflows", () => {
  assert.equal(cronIntervalHours("37 */6 * * *"), 6);
  assert.equal(cronIntervalHours("29 4 * * *"), 24);
  assert.equal(cronIntervalHours("17 6 * * 1"), 168);
  assert.equal(cronIntervalHours("17 5 8 * *"), 744);
  // An unknown shape must stop the watchdog, not be guessed as daily.
  for (const cron of ["*/5 * * * *", "0 4,16 * * *", "0 4 * * 1-5", "0 4 1 1 *", "0 4 * *"]) {
    assert.throws(() => cronIntervalHours(cron), /cron non supportato/u, cron);
  }
});

test("a refresh is stale after three cron intervals and never before seven days", () => {
  assert.equal(staleAfterHours(["37 */6 * * *"]), 168);
  assert.equal(staleAfterHours(["29 4 * * *"]), 168);
  assert.equal(staleAfterHours(["17 6 * * 1"]), 504);
  assert.equal(staleAfterHours(["17 5 8 * *"]), 2232);
  // Several schedules: the most frequent one sets the pace.
  assert.equal(staleAfterHours(["17 6 * * 1", "29 4 * * *"]), 168);
});

test("every scheduled refresh workflow in the repository is discovered with its crons", () => {
  const found = scheduledRefreshWorkflows(WORKFLOWS);
  const files = fs.readdirSync(WORKFLOWS).filter((name) => /-refresh\.yml$/u.test(name));
  const scheduled = files.filter((name) => (parse(fs.readFileSync(path.join(WORKFLOWS, name), "utf8")).on?.schedule ?? []).length > 0);
  assert.deepEqual(found.map((w) => w.file), scheduled.sort());
  assert.ok(found.length >= 10);
  assert.ok(!found.some((w) => w.file === "source-refresh.yml"), "dispatch-only workflows are not watched");
  // Every discovered cron has a supported shape, or the watchdog would fail on main.
  for (const w of found) assert.ok(staleAfterHours(w.crons) >= 168, w.file);
});

test("classification keeps suspended, never-succeeded, stale and healthy refreshes apart", () => {
  const base = { file: "siope-refresh.yml", crons: ["29 4 * * *"] };
  assert.equal(classifyRefresh({ ...base, state: "disabled_manually", lastSuccessAt: null }, NOW).status, "sospeso");
  assert.equal(classifyRefresh({ ...base, state: "active", lastSuccessAt: null }, NOW).status, "mai-riuscito");
  assert.equal(classifyRefresh({ ...base, state: "active", lastSuccessAt: hoursAgo(169) }, NOW).status, "fermo");
  assert.equal(classifyRefresh({ ...base, state: "active", lastSuccessAt: hoursAgo(167) }, NOW).status, "ok");
  const stale = classifyRefresh({ ...base, state: "active", lastSuccessAt: hoursAgo(240) }, NOW);
  assert.equal(stale.ageHours, 240);
  assert.equal(stale.thresholdHours, 168);
  // A workflow GitHub disabled for inactivity is still a stop nobody chose: it alarms.
  assert.equal(classifyRefresh({ ...base, state: "disabled_inactivity", lastSuccessAt: hoursAgo(10) }, NOW).status, "fermo");
  assert.throws(() => classifyRefresh({ ...base, state: "active", lastSuccessAt: "ieri" }, NOW), /data/u);
});

test("the issue opens on an alarm, updates in place, and closes when every active refresh recovers", () => {
  const alarm = [{ file: "a.yml", status: "fermo" }, { file: "b.yml", status: "sospeso" }];
  const calm = [{ file: "a.yml", status: "ok" }, { file: "b.yml", status: "sospeso" }];
  assert.equal(planIssueAction(alarm, null).action, "open");
  assert.equal(planIssueAction(alarm, { number: 7, body: "vecchio" }).action, "update");
  assert.equal(planIssueAction(calm, { number: 7, body: "vecchio" }).action, "close");
  assert.equal(planIssueAction(calm, null).action, "none");
  // Suspended refreshes alone are a decision, not an alarm.
  assert.equal(planIssueAction([{ file: "b.yml", status: "sospeso" }], null).action, "none");
  // Same report already posted: no write.
  const body = renderReport(alarm, NOW);
  assert.equal(planIssueAction(alarm, { number: 7, body }, NOW).action, "none");
});

test("the report names each refresh, its last success and the threshold, and carries the marker", () => {
  const body = renderReport([
    { file: "siope-refresh.yml", status: "fermo", lastSuccessAt: "2026-08-26T02:08:50Z", ageHours: 2410, thresholdHours: 168, state: "active" },
    { file: "budget-law-refresh.yml", status: "sospeso", lastSuccessAt: null, ageHours: null, thresholdHours: 2232, state: "disabled_manually" },
  ], NOW);
  assert.ok(body.includes(ISSUE_MARKER));
  assert.match(body, /siope-refresh\.yml.*fermo.*2026-08-26.*100 giorni.*7 giorni/u);
  assert.match(body, /budget-law-refresh\.yml.*sospeso.*mai/u);
  assert.match(body, /#803/u);
});

function fakeGitHub({ workflows, successes, issues = [] }) {
  const writes = [];
  return {
    writes,
    async request(method, route, body) {
      if (method !== "GET") {
        writes.push({ method, route, body });
        return { number: 99 };
      }
      if (route.startsWith("/actions/workflows?")) {
        return { workflows: Object.entries(workflows).map(([file, state]) => ({ path: `.github/workflows/${file}`, state })) };
      }
      const match = /^\/actions\/workflows\/([^/]+)\/runs\?branch=main&status=success&per_page=1$/u.exec(route);
      if (match) {
        const at = successes[match[1]];
        return { workflow_runs: at ? [{ created_at: at, conclusion: "success" }] : [] };
      }
      if (route.startsWith("/issues?")) return issues;
      throw new Error(`route inattesa ${method} ${route}`);
    },
  };
}

const watched = [
  { file: "siope-refresh.yml", crons: ["29 4 * * *"] },
  { file: "budget-law-refresh.yml", crons: ["43 6 5 * *"] },
];

test("a full run opens one issue for a stale active refresh and ignores the suspended one", async () => {
  const gh = fakeGitHub({
    workflows: { "siope-refresh.yml": "active", "budget-law-refresh.yml": "disabled_manually" },
    successes: { "siope-refresh.yml": hoursAgo(500) },
  });
  const result = await runWatchdog({ github: gh, workflows: watched, now: NOW });
  assert.equal(result.action, "open");
  assert.equal(gh.writes.length, 1);
  assert.equal(gh.writes[0].method, "POST");
  assert.equal(gh.writes[0].route, "/issues");
  assert.ok(gh.writes[0].body.body.includes(ISSUE_MARKER));
});

test("a dry run reports the same plan without writing", async () => {
  const gh = fakeGitHub({ workflows: { "siope-refresh.yml": "active", "budget-law-refresh.yml": "active" }, successes: {} });
  const result = await runWatchdog({ github: gh, workflows: watched, now: NOW, dryRun: true });
  assert.equal(result.action, "open");
  assert.deepEqual(gh.writes, []);
});

test("recovery comments on and closes only the watchdog's own issue", async () => {
  const own = { number: 12, body: `${ISSUE_MARKER}\nvecchio`, user: { login: "github-actions[bot]" } };
  const foreign = { number: 13, body: ISSUE_MARKER, user: { login: "someone" } };
  const gh = fakeGitHub({
    workflows: { "siope-refresh.yml": "active", "budget-law-refresh.yml": "active" },
    successes: { "siope-refresh.yml": hoursAgo(2), "budget-law-refresh.yml": hoursAgo(2) },
    issues: [foreign, own],
  });
  const result = await runWatchdog({ github: gh, workflows: watched, now: NOW });
  assert.equal(result.action, "close");
  assert.deepEqual(gh.writes.map((w) => `${w.method} ${w.route}`), ["POST /issues/12/comments", "PATCH /issues/12"]);
  assert.equal(gh.writes[1].body.state, "closed");
});

test("a workflow missing from the API stops the run instead of passing silently", async () => {
  const gh = fakeGitHub({ workflows: { "siope-refresh.yml": "active" }, successes: {} });
  await assert.rejects(runWatchdog({ github: gh, workflows: watched, now: NOW }), /budget-law-refresh\.yml/u);
  assert.deepEqual(gh.writes, []);
});

test("the workflow runs daily on canonical main with only actions read and issues write", () => {
  const wf = parse(fs.readFileSync(path.join(WORKFLOWS, "refresh-watchdog.yml"), "utf8"));
  assert.ok(wf.on.schedule.length === 1 && wf.on.workflow_dispatch !== undefined);
  assert.equal(cronIntervalHours(wf.on.schedule[0].cron), 24);
  assert.deepEqual(wf.permissions, {});
  const [job] = Object.values(wf.jobs);
  assert.deepEqual(job.permissions, { actions: "read", contents: "read", issues: "write" });
  assert.equal(
    job.if,
    "github.repository == 'Italian-Builders-Org/DoveVannoINostriSoldi' && github.ref == 'refs/heads/main' && (github.event_name == 'schedule' || github.event_name == 'workflow_dispatch')",
  );
  assert.equal(job.environment, undefined, "no data-bot environment or secrets");
  assert.doesNotMatch(JSON.stringify(wf), /secrets\.(?!GITHUB_TOKEN)/u);
});

test("the run summary separates suspensions and snapshot dates from successful runs", async () => {
  const gh = fakeGitHub({
    workflows: { "siope-refresh.yml": "disabled_manually", "budget-law-refresh.yml": "active" },
    successes: { "budget-law-refresh.yml": hoursAgo(1) },
  });
  const result = await runWatchdog({ github: gh, workflows: watched, now: NOW });
  const inventory = [
    "| `municipal` | 2024 | 2025-02-10 | https://example.org | daily | `.github/workflows/siope-refresh.yml` | PR automatica | check |",
    "| `budget` | 2017-2025 | non dichiarato | n.d. | monthly | `.github/workflows/budget-law-refresh.yml` | PR automatica | check |",
  ].join("\n");
  const summary = renderRunSummary(result, inventory);
  assert.match(summary, /Sospesi manualmente: 1 su 2/u);
  assert.match(summary, /siope-refresh\.yml.*sospeso.*municipal.*2024.*2025-02-10/u);
  assert.match(summary, /budget-law-refresh\.yml.*ok.*budget.*2017-2025.*non dichiarato/u);
  assert.doesNotMatch(result.report, /municipal/u);
  assert.deepEqual(gh.writes, []);
});

test("multiple artifacts stay distinct and missing mappings never inherit another period", () => {
  const results = [{ file: "a-refresh.yml", status: "sospeso" }, { file: "b-refresh.yml", status: "sospeso" }];
  const inventory = ["one", "two"].map((id) =>
    `| \`${id}\` | 2023/24 | n.d. | url | daily | \`.github/workflows/a-refresh.yml\` | mode | check |`).join("\n");
  const summary = renderRunSummary({ results, report: "report", action: "none" }, inventory, true);
  assert.match(summary, /Sospesi manualmente: 2 su 2/u);
  assert.match(summary, /a-refresh\.yml.*one.*2023\/24/u);
  assert.match(summary, /a-refresh\.yml.*two.*2023\/24/u);
  assert.match(summary, /b-refresh\.yml.*assente in inventario.*n\.d\..*n\.d\./u);
  assert.match(summary, /dry run/u);
});

test("the committed inventory resolves every watched workflow and excludes dispatch-only caches", () => {
  const results = scheduledRefreshWorkflows(WORKFLOWS).map((w) => ({ ...w, status: "ok" }));
  const inventory = fs.readFileSync(path.join(import.meta.dirname, "../docs/SOURCE_SNAPSHOT_INVENTORY.md"), "utf8");
  const summary = renderRunSummary({ results, report: "report", action: "none" }, inventory);
  assert.doesNotMatch(summary, /assente in inventario|source-refresh\.yml/u);
  for (const { file } of results) assert.ok(summary.includes(file), file);
});

test("an unreadable inventory cannot block the watchdog or misreport absent mappings", async () => {
  const gh = fakeGitHub({
    workflows: { "siope-refresh.yml": "disabled_manually", "budget-law-refresh.yml": "active" },
    successes: {},
  });
  const summary = await runAndSummarize(
    { github: gh, workflows: watched, now: NOW },
    path.join(WORKFLOWS, "missing-inventory.md"),
  );
  assert.equal(gh.writes.length, 1);
  assert.equal(gh.writes[0].route, "/issues");
  assert.ok(summary.startsWith(gh.writes[0].body.body));
  assert.match(summary, /Azione: open/u);
  assert.match(summary, /Sospesi manualmente: 1 su 2/u);
  assert.match(summary, /Inventario non leggibile/u);
  assert.doesNotMatch(summary, /assente in inventario/u);
  assert.doesNotMatch(gh.writes[0].body.body, /Inventario non leggibile/u);
});
