#!/usr/bin/env bash
set -euo pipefail

CHECK_ID="integrated-corpus-release"
MARKER_PATH=".cache/ci-heavy-verification/${CHECK_ID}.marker.json"
CACHE_KEY="$(python3 scripts/ci/heavy_verification_cache.py cache-key "${CHECK_ID}")"
EVENT_NAME="${GITHUB_EVENT_NAME:-}"
MARKER_HIT=0
MARKER_JSON=""

if [[ "${EVENT_NAME}" == "pull_request" && -f "${MARKER_PATH}" ]]; then
  if python3 scripts/ci/heavy_verification_cache.py validate-marker "${CHECK_ID}" "${MARKER_PATH}"; then
    MARKER_HIT=1
    MARKER_JSON="$(cat "${MARKER_PATH}")"
  fi
fi

if [[ "${MARKER_HIT}" == "1" ]]; then
  COMMIT_SHA="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["commitSha"])' <<<"${MARKER_JSON}")"
  RUN_NUMBER="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["workflowRunNumber"])' <<<"${MARKER_JSON}")"
  MESSAGE="Verifica corpus integrato: riusato l'esito del workflow CI n. ${RUN_NUMBER} su main (${COMMIT_SHA}), stessa chiave ${CACHE_KEY}."
  echo "${MESSAGE}"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    {
      echo "### Corpus integrato"
      echo ""
      echo "${MESSAGE}"
      echo ""
    } >>"${GITHUB_STEP_SUMMARY}"
  fi
  python3 -m unittest discover -s tests/etl -p 'test_*.py' --durations 20 \
    -k 'not test_committed_release_proof_closes_all_three_real_gates'
else
  npm run test:etl
fi