#!/usr/bin/env bash
set -euo pipefail
export DVNS_OFFLINE_GUARD=1
export PYTHONPATH=scripts/etl:scripts/ci
exec python3 scripts/etl/sisma_2016.py "$@"