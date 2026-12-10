#!/usr/bin/env bash
# Arm open-sirro-v3: resume Opus's build session to save the Playbook again with test answers in an exact form
# again (code + pull-flow Playbook inside the Pack) to the demo Sirro library, after Sirro's fetch fix.
# Usage: harness/opus_save_v3.sh <experiment-dir> <opus-session-id> <opus-work-dir>
set -euo pipefail
exp="$(cd "$1" && pwd)"; sid="$2"; work="$3"
cd "$work"
env -i HOME="$HOME" PATH="$PATH" USER="$USER" LOGNAME="$LOGNAME" TMPDIR="$TMPDIR" TERM=xterm \
  claude -p "$(cat "$exp/setups/opus-resave-playbook-v3-prompt.md")" --resume "$sid" --model claude-opus-5-5 \
  --setting-sources project --settings "$exp/setups/settings-save.json" \
  --strict-mcp-config --mcp-config "$exp/setups/mcp-sirro-demo.json" \
  --output-format stream-json --verbose > "$exp/runs/opus-resave-playbook-v3.jsonl" 2>&1
sed -i '' -E 's/(sut|spt)_[0-9a-f]{20,}/<redacted-spent-single-use-link>/g' "$exp/runs/opus-resave-playbook-v3.jsonl"
python3 -c "
import json
for l in open('$exp/runs/opus-resave-playbook-v3.jsonl'):
    try: e=json.loads(l)
    except: continue
    if e.get('type')=='result': print(json.dumps({k:e.get(k) for k in ('total_cost_usd','num_turns','duration_ms','is_error')})); print(e.get('result'))
"
