#!/usr/bin/env bash
set -euo pipefail

CHECK_ID="medical-device-spending-index"
MARKER_PATH=".cache/ci-heavy-verification/${CHECK_ID}.marker.json"
CACHE_KEY="$(python3 scripts/ci/heavy_verification_cache.py cache-key "${CHECK_ID}")"
EVENT_NAME="${GITHUB_EVENT_NAME:-}"
MARKER_HIT=0
MARKER_JSON=""
SKIP_ARGS=()

if [[ "${EVENT_NAME}" == "pull_request" && -f "${MARKER_PATH}" ]]; then
  if python3 scripts/ci/heavy_verification_cache.py validate-marker "${CHECK_ID}" "${MARKER_PATH}"; then
    MARKER_HIT=1
    MARKER_JSON="$(cat "${MARKER_PATH}")"
    SKIP_ARGS=(--skip-artifact-ids medical-device-spending-index)
  fi
fi

if [[ "${MARKER_HIT}" == "1" ]]; then
  COMMIT_SHA="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["commitSha"])' <<<"${MARKER_JSON}")"
  RUN_NUMBER="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["workflowRunNumber"])' <<<"${MARKER_JSON}")"
  MESSAGE="Indice dispositivi medici (--check): riusato l'esito del workflow CI n. ${RUN_NUMBER} su main (${COMMIT_SHA}), stessa chiave ${CACHE_KEY}."
  echo "${MESSAGE}"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    {
      echo "### Indice dispositivi medici"
      echo ""
      echo "${MESSAGE}"
      echo ""
    } >>"${GITHUB_STEP_SUMMARY}"
  fi
fi

if ((${#SKIP_ARGS[@]})); then
  python3 scripts/ci/validate-generated-artifacts.py --run-checks "${SKIP_ARGS[@]}"
else
  python3 scripts/ci/validate-generated-artifacts.py --run-checks
fi