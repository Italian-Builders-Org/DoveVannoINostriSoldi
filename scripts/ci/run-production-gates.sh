#!/usr/bin/env bash
# Production gate runner: starts next start, waits for HTTP readiness with a
# bounded timeout, fails if Next terminates prematurely, runs all production
# gates, and always cleans up the server process via trap.
set -euo pipefail
cd "$(dirname "$0")/../.."

NEXT_HOST="127.0.0.1"
NEXT_PORT="${NEXT_PORT:-3000}"
LOG_FILE="${NEXT_LOG_FILE:-artifacts/production/next.log}"
# production-core CI job uses timeout-minutes: 40 (checkout alone can take >20m on
# large trees); build + browser:core + dark core often needs ~18–22 min after that.
READY_TIMEOUT="${READY_TIMEOUT:-90}"
READY_PATH="/territori/irpef"
BASE_URL="http://${NEXT_HOST}:${NEXT_PORT}"

# CI splits the gates into two parallel jobs, each with its own build and
# server; a local run keeps the whole sequence.
PRODUCTION_GATES="${PRODUCTION_GATES:-all}"
case "$PRODUCTION_GATES" in
  all|main|core) ;;
  *) echo "ERROR: PRODUCTION_GATES must be all, main or core: ${PRODUCTION_GATES}" >&2; exit 1 ;;
esac
run_part() { [[ "$PRODUCTION_GATES" == all || "$PRODUCTION_GATES" == "$1" ]]; }

# The MCP route allows 30 POSTs per public-client window. Keep the declared
# production sequence auditable and fail before starting a server if it ever
# exceeds that budget.
MCP_WINDOW_POST_BUDGET=30
MCP_CONTRACT_POSTS=30
MCP_PENSION_POSTS=6
MCP_RELAZIONI_POSTS=1
MCP_VAT_GAP_POSTS=1
MCP_MEF_TAX_GAP_POSTS=1
MCP_SUBSCRIPTION_POSTS=2
MCP_LOAD_REQUESTS=14
MCP_IVA_POSTS=5
if (( MCP_CONTRACT_POSTS > MCP_WINDOW_POST_BUDGET )); then
  echo "ERROR: MCP contract smoke declares ${MCP_CONTRACT_POSTS} POSTs, above the ${MCP_WINDOW_POST_BUDGET}-POST window budget." >&2
  exit 1
fi
if (( MCP_PENSION_POSTS + MCP_RELAZIONI_POSTS + MCP_VAT_GAP_POSTS + MCP_MEF_TAX_GAP_POSTS + MCP_SUBSCRIPTION_POSTS + MCP_LOAD_REQUESTS + MCP_IVA_POSTS > MCP_WINDOW_POST_BUDGET )); then
  echo "ERROR: MCP pensions + relazioni + VAT gap + MEF tax gap + subscription + load + IVA declares $((MCP_PENSION_POSTS + MCP_RELAZIONI_POSTS + MCP_VAT_GAP_POSTS + MCP_MEF_TAX_GAP_POSTS + MCP_SUBSCRIPTION_POSTS + MCP_LOAD_REQUESTS + MCP_IVA_POSTS)) POSTs, above the ${MCP_WINDOW_POST_BUDGET}-POST window budget." >&2
  exit 1
fi

# Next may represent an internal rewrite through `localhost` even when the
# production-gate server is bound to 127.0.0.1. Keep browser CORS fail-closed
# while explicitly allowing only this run-owned loopback origin.
export MCP_ALLOWED_ORIGINS="${MCP_ALLOWED_ORIGINS:-$BASE_URL}"

server_pid=""
cleanup() {
  if [[ -n "$server_pid" ]] && kill -0 "$server_pid" 2>/dev/null; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
mkdir -p "$(dirname "$LOG_FILE")"

# Fail before readiness probes can accidentally exercise another worktree.
node --input-type=module - "$NEXT_HOST" "$NEXT_PORT" <<'JS'
import { createServer } from "node:net";
const [host, rawPort] = process.argv.slice(2);
const port = Number(rawPort);
if (!/^\d+$/.test(rawPort) || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`NEXT_PORT must be an integer from 1 to 65535: ${rawPort}`);
}
const server = createServer();
server.once("error", (error) => {
  console.error(`Cannot use ${host}:${port}: ${error.code}. Choose another NEXT_PORT.`);
  process.exitCode = 1;
});
server.listen(port, host, () => server.close());
JS

echo "::group::Start next start"
echo "Starting next start on ${NEXT_HOST}:${NEXT_PORT} (log: ${LOG_FILE})"
node node_modules/next/dist/bin/next start --hostname "$NEXT_HOST" --port "$NEXT_PORT" > "$LOG_FILE" 2>&1 &
server_pid=$!
echo "Server PID: ${server_pid}"
echo "::endgroup::"

echo "::group::Wait for server readiness"
deadline=$((SECONDS + READY_TIMEOUT))
ready=0
while [ $SECONDS -lt $deadline ]; do
  if ! kill -0 "$server_pid" 2>/dev/null; then
    echo "ERROR: Next server (PID ${server_pid}) exited prematurely." >&2
    echo "--- server log ---" >&2
    cat "$LOG_FILE" >&2 || true
    echo "--- end server log ---" >&2
    exit 1
  fi
  if curl --connect-timeout 2 --max-time 3 -sf "${BASE_URL}${READY_PATH}" > /dev/null 2>&1; then
    echo "Server ready at ${BASE_URL}${READY_PATH}"
    ready=1
    break
  fi
  sleep 0.5
done

if [ "$ready" -ne 1 ]; then
  echo "ERROR: Server not ready within ${READY_TIMEOUT}s." >&2
  echo "--- server log ---" >&2
  cat "$LOG_FILE" >&2 || true
  echo "--- end server log ---" >&2
  exit 1
fi
echo "::endgroup::"

export DVNS_BASE_URL="$BASE_URL"

if run_part main; then
echo "::group::Browser political atlas"
node --experimental-strip-types scripts/browser/politici-atlas.mjs
echo "::endgroup::"

echo "::group::Runtime cache and immersive shell"
node scripts/browser/runtime-cache.mjs
echo "::endgroup::"

echo "::group::Browser eurodeputati reachability"
node scripts/browser/politici-europa.mjs
BROWSER_API_WINDOW_COMPLETED_MS="$(node -e 'console.log(Date.now())')"
echo "::endgroup::"

echo "::group::API rate-limit window before the MCP contract"
# The atlas, runtime-cache and Europa suites above call /api/politici/* from the
# same loopback IP that the contract smoke uses, and the proxy's local fallback
# counts both against one per-IP window. Every one of those requests predates
# this timestamp: once its window elapses the contract POSTs start from an empty
# allowance, however many API calls the browser suites make.
node scripts/ci/mcp-rate-limit-window.mjs "$BROWSER_API_WINDOW_COMPLETED_MS"
echo "::endgroup::"

echo "::group::MCP HTTP smoke"
npm run test:mcp:http -- --mode contract
MCP_CONTRACT_WINDOW_COMPLETED_MS="$(node -e 'console.log(Date.now())')"
echo "::endgroup::"

echo "::group::Browser assistant chat suite"
npm run test:browser:assistant
npm run test:browser:assistant-free
echo "::endgroup::"

echo "::group::Browser assistant attachments suite"
npm run test:browser:attachments
echo "::endgroup::"

echo "::group::Browser assistant voice suite"
npm run test:browser:voice
echo "::endgroup::"

echo "::group::Tema e preferenze browser"
npm run test:browser:theme
echo "::endgroup::"

echo "::group::Browser navigation suite"
npm run test:browser:navigation
echo "::endgroup::"

echo "::group::Versione inglese"
npm run test:browser:english-version
echo "::endgroup::"

echo "::group::Browser papers suite"
npm run test:browser:papers
echo "::endgroup::"

echo "::group::MCP rate-limit window transition"
# The 30 contract POSTs above share the local public-client window. Start the
# conservative residual interval only after that group completes: every POST is
# known to predate this timestamp. Pension, relazioni, VAT gap, MEF tax gap, subscription, load and IVA checks
# occupy 30 POSTs in the next window. Browser suites that already consumed
# the interval continue immediately.
node scripts/ci/mcp-rate-limit-window.mjs "$MCP_CONTRACT_WINDOW_COMPLETED_MS"
echo "::endgroup::"

echo "::group::MCP pension territory smoke"
npm run test:mcp:http -- --mode pensions
echo "::endgroup::"

echo "::group::MCP BesT social-relations smoke"
npm run test:mcp:http -- --mode relazioni
echo "::endgroup::"

echo "::group::MCP VAT gap Italy smoke"
npm run test:mcp:http -- --mode vat-gap
echo "::endgroup::"

echo "::group::MEF national tax gap API and MCP HTTP"
npm run test:mcp:http -- --mode mef-tax-gap
echo "::endgroup::"

echo "::group::MCP subscription smoke"
npm run test:mcp:http -- --mode subscription
echo "::endgroup::"

echo "::group::MCP local load test"
npm run test:mcp:load -- \
  --url "${BASE_URL}/api/mcp" \
  --requests "$MCP_LOAD_REQUESTS" \
  --concurrency 6 \
  --p95-ms 3000
echo "::endgroup::"

echo "::group::MEF IVA API and MCP HTTP"
node scripts/mef_iva_http_smoke.mjs
echo "::endgroup::"

fi

if run_part core; then
echo "::group::Browser core suite"
npm run test:browser:core
echo "::endgroup::"

echo "::group::Browser core suite in modalità scura"
DVNS_COLOR_SCHEME=dark DVNS_CORE_MODE=theme npm run test:browser:core
echo "::endgroup::"

echo "::group::Browser documenti declassificati"
node scripts/browser/documenti.mjs
echo "::endgroup::"
fi

if run_part main; then

echo "::group::Browser procurement peer comparisons"
npm run test:browser:procurement-peers
echo "::endgroup::"

echo "::group::Browser operator pages"
node scripts/browser/operatori.mjs
echo "::endgroup::"

echo "::group::Browser procurement award years"
node scripts/browser/procurement-award-year.mjs
echo "::endgroup::"

echo "::group::Browser patrimonio"
node scripts/browser/patrimonio.mjs
echo "::endgroup::"

echo "::group::Browser dispositivi medici"
node scripts/browser/medical-devices.mjs
echo "::endgroup::"

echo "::group::Browser pensioni"
node scripts/browser/pensioni.mjs
echo "::endgroup::"

echo "::group::Browser mobilita"
node scripts/browser/mobilita.mjs
echo "::endgroup::"

echo "::group::Browser GTFS mobility map"
node scripts/browser/mappe-mobilita.mjs
echo "::endgroup::"

echo "::group::Browser mappa dei Comuni"
node scripts/browser/comuni-mappa.mjs
echo "::endgroup::"

echo "::group::Browser mappa dei ritardi dei treni"
node scripts/browser/ritardi-treni.mjs
echo "::endgroup::"

echo "::group::Browser scheda del Comune"
node scripts/browser/comuni.mjs
echo "::endgroup::"

echo "::group::Browser chart interactions"
npm run test:browser:charts
echo "::endgroup::"

echo "::group::Interazioni e grafici in modalità scura"
DVNS_COLOR_SCHEME=dark npm run test:browser:assistant
DVNS_COLOR_SCHEME=dark npm run test:browser:assistant-free
DVNS_COLOR_SCHEME=dark npm run test:browser:charts
echo "::endgroup::"

echo "::group::Browser editorial suite"
npm run test:browser:editorial
echo "::endgroup::"

echo "::group::Browser report suite"
npm run test:browser:report
echo "::endgroup::"

echo "::group::Browser monthly reports suite"
npm run test:browser:monthly-report
echo "::endgroup::"

echo "::group::Browser studies suite"
node scripts/browser/studies.mjs
echo "::endgroup::"

echo "::group::CSP Report-Only browser smoke"
npm run test:csp:report-only
echo "::endgroup::"

echo "::group::Lighthouse budget"
npm run test:lighthouse
echo "::endgroup::"
fi

echo "All production gates passed (${PRODUCTION_GATES})."
