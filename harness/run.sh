#!/usr/bin/env bash
# Run N fresh runs of one or more arms, alternating arms each round.
# Usage: harness/run.sh <experiment-dir> <N> <arm> [arm...]
# Example: harness/run.sh experiments/01-multiplayer-whiteboard 5 open-bare open-sirro
set -euo pipefail
exp="$1"; n="$2"; shift 2
here="$(cd "$(dirname "$0")" && pwd)"
for i in $(seq 1 "$n"); do
  for arm in "$@"; do
    id=$(printf "run-%02d" "$i")
    if [ -d "$exp/runs/$arm/$id" ]; then echo "skip $arm/$id (exists)"; continue; fi
    echo ">>> $arm $id  $(date +%H:%M:%S)"
    python3 "$here/run_arm.py" "$exp" "$arm" "$id"
  done
done
