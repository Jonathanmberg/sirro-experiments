#!/usr/bin/env python3
"""Write <run-dir>/values.json: every number for one run, read from the raw logs.

Usage: values.py <run-dir> [gpu_usd_per_hour]
Open-model cost = wall time x GPU hourly price (default 0.59, RunPod A40 secure cloud).
Opus cost = total_cost_usd as reported by Claude Code (API list price).
"""
import json
import sys
from pathlib import Path

run = Path(sys.argv[1])
rate = float(sys.argv[2]) if len(sys.argv) > 2 else 0.59
meta = json.loads((run / "meta.json").read_text())
res = json.loads((run / "result.json").read_text()) if (run / "result.json").exists() else {}
sync = json.loads((run / "recording" / "sync.json").read_text()) if (run / "recording" / "sync.json").exists() else {}
u = res.get("usage", {})
open_model = meta["arm"].startswith("open")

# Sirro tool calls, counted from the transcript.
sirro_calls = []
for line in (run / "transcript.jsonl").read_text().splitlines():
    try:
        ev = json.loads(line)
    except ValueError:
        continue
    if ev.get("type") == "assistant":
        for c in ev.get("message", {}).get("content", []):
            if c.get("type") == "tool_use" and "sirro" in c.get("name", ""):
                sirro_calls.append({"tool": c["name"], "input": c.get("input")})

steps = sync.get("steps", [])
timeline = sync.get("sync_timeline", [])
in_sync_after_reconnect = None
reconnect = next((s["t"] for s in steps if s["step"] == "A reconnects"), None)
if reconnect is not None:
    after = [x for x in timeline if x["t"] > reconnect]
    first = next((x["t"] for x in after if x["state"] == "in sync"), None)
    in_sync_after_reconnect = None if first is None else round(first - reconnect, 1)

def last_frame_rgb(mp4: Path, w=320, h=180):
    """RGB frame 1 s before the end, downscaled, as bytes (or None)."""
    if not mp4.exists():
        return None
    import subprocess
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(mp4)],
                               capture_output=True, text=True).stdout.strip() or 0)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(max(dur - 1, 0)), "-i", str(mp4), "-frames:v", "1",
                          "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    return raw if len(raw) == w * h * 3 else None


def visual_match(run: Path, w=320, h=180, top=20):
    """Compare the final frames of window A and B below the toolbar (top 20 of 180 rows,
    ~80 px at 720p, are skipped: user names, status pills). A pixel differs if any colour
    channel differs by > 30. Returns % of differing pixels and how much of A is not background."""
    a, b = last_frame_rgb(run / "recording" / "A.mp4"), last_frame_rgb(run / "recording" / "B.mp4")
    if a is None or b is None:
        return None
    px = lambda f, i: f[3 * i:3 * i + 3]
    idx = range(top * w, w * h)
    diff = sum(1 for i in idx if max(abs(x - y) for x, y in zip(px(a, i), px(b, i))) > 30)
    total = w * (h - top)
    from collections import Counter
    bg = Counter(bytes(px(a, i)) for i in idx).most_common(1)[0][0]
    content = sum(1 for i in idx if max(abs(x - y) for x, y in zip(px(a, i), bg)) > 30)
    pct = round(diff / total * 100, 2)
    return {"pct_pixels_differ": pct, "windows_look_identical": pct < 0.5,
            "pct_pixels_with_content_in_A": round(content / total * 100, 2),
            "method": "final frame of A vs B, 320x180 RGB, below toolbar, any channel |delta|>30; <0.5% = identical"}


values = {
    "arm": meta["arm"],
    "run": meta["run_id"],
    "model": meta["model"],
    "build": {
        "wall_time_s": meta["wall_s"],
        "wall_time_min": round(meta["wall_s"] / 60, 1),
        "hit_time_limit": meta["timed_out"],
        "turns": res.get("num_turns"),
        "finished_without_error": res.get("is_error") is False,
        "input_tokens": u.get("input_tokens"),
        "output_tokens": u.get("output_tokens"),
        "cache_read_tokens": u.get("cache_read_input_tokens"),
        "cache_write_tokens": u.get("cache_creation_input_tokens"),
        "total_tokens": sum(u.get(k) or 0 for k in ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")),
        "cost_usd": round(meta["wall_s"] / 3600 * rate, 3) if open_model else res.get("total_cost_usd"),
        "cost_basis": f"GPU time at ${rate}/h (RunPod A40)" if open_model else "Anthropic API list price, as reported by Claude Code",
        "sirro_tool_calls": len(sirro_calls),
        "sirro_calls": sirro_calls,
    },
    "replay": {
        "page_served_at_root": sync.get("server_up"),
        "steps_ok": sum(1 for s in steps if s["ok"]),
        "steps_total": len(steps),
        "failed_steps": [s["step"] + ": " + s.get("err", "") for s in steps if not s["ok"]],
        "final_state_from_snapshot_hook": sync.get("final_state"),
        "final_frames": visual_match(run),
        "seconds_to_sync_after_reconnect": in_sync_after_reconnect,
    },
    "files": {"window_A": "recording/A.mp4", "window_B": "recording/B.mp4", "transcript": "transcript.jsonl", "code": "app/"},
}
(run / "values.json").write_text(json.dumps(values, indent=2))
print(json.dumps({k: values[k] for k in ("arm", "run")} | {"build": {k: v for k, v in values["build"].items() if k != "sirro_calls"}, "replay": values["replay"]}, indent=1))
