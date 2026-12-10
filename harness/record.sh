#!/usr/bin/env bash
# Record a finished run and export edit-ready files (no text on screen).
# Usage: harness/record.sh <run-dir> [port]
#   e.g. harness/record.sh experiments/01-multiplayer-whiteboard/runs/opus/run-01
# Writes into <run-dir>/recording/:
#   A.webm, B.webm   raw Playwright recordings of user A's and user B's windows
#   A.mp4,  B.mp4    the same, H.264 30 fps constant frame rate (for DaVinci Resolve)
#   sync.json        step log and sync timeline from the replay
# and <run-dir>/values.json: build stats from meta.json/result.json + replay outcome.
set -euo pipefail
run="$(cd "$1" && pwd)"; port="${2:-4310}"
here="$(cd "$(dirname "$0")" && pwd)"
exp="$(cd "$run/../../.." && pwd)"
node "$exp/scenario/record.mjs" "$run/app" "$run/recording" "$port"
for w in A B; do
  ffmpeg -y -hide_banner -loglevel error -i "$run/recording/$w.webm" \
    -vf fps=30 -c:v libx264 -preset slow -crf 16 -pix_fmt yuv420p -movflags +faststart "$run/recording/$w.mp4"
done
python3 "$here/values.py" "$run"
