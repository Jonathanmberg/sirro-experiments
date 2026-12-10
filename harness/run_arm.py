#!/usr/bin/env python3
"""Run one arm of an experiment once, headless, in a fresh empty folder.

Usage: run_arm.py <experiment-dir> <arm> <run-id>

Reads <experiment-dir>/setups/arms.json for the arm's model, endpoint and MCP config,
gives the model <experiment-dir>/tasks/TASK.md as its prompt, and writes everything to
<experiment-dir>/runs/<arm>/<run-id>/:
  transcript.jsonl   raw stream-json from `claude -p` (never edited)
  result.json        the final result event (cost, tokens, turns, duration)
  meta.json          what was run: flags, model, start/end, wall time, exit code
  app/               the code the model wrote (node_modules and caches left out)

Secrets (the vLLM key) are read from ~/.config/sirro-experiments/*.env at run time and
are never written into the run folder.
"""
import json
import os
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
WORK_ROOT = Path.home() / "sirro-exp-work"
SECRETS = Path.home() / ".config" / "sirro-experiments"
SKIP = {"node_modules", ".npm-cache", ".git", ".claude"}


def load_env_file(p: Path) -> dict:
    out = {}
    if p.exists():
        for line in p.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k] = v
    return out


def expand(value: str, secrets: dict) -> str:
    for k, v in secrets.items():
        value = value.replace("${" + k + "}", v)
    return value


def main():
    exp_dir, arm, run_id = Path(sys.argv[1]).resolve(), sys.argv[2], sys.argv[3]
    arms = json.loads((exp_dir / "setups" / "arms.json").read_text())
    common, cfg = arms["common"], arms["arms"][arm]
    secrets = {}
    for f in SECRETS.glob("*.env"):
        secrets.update(load_env_file(f))

    out = exp_dir / "runs" / arm / run_id
    if out.exists():
        sys.exit(f"{out} already exists: runs are never overwritten")
    out.mkdir(parents=True)

    work = WORK_ROOT / exp_dir.name / arm / run_id
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True)

    prompt = (exp_dir / "tasks" / "TASK.md").read_text()
    settings = exp_dir / "setups" / cfg.get("settings", common["settings"])   # an arm may name its own
    mcp = exp_dir / "setups" / cfg["mcp_config"]

    cmd = [
        "claude", "-p", prompt,
        "--model", cfg["model"],
        "--output-format", "stream-json", "--verbose",
        "--setting-sources", "project",      # no ~/.claude/CLAUDE.md, no user hooks/plugins
        "--settings", str(settings),
        "--strict-mcp-config", "--mcp-config", str(mcp),
        "--max-turns", str(common["max_turns"]),
        "--disallowedTools", ",".join(common["disallowed_tools"]),
    ]
    if cfg.get("append_system_prompt"):
        cmd += ["--append-system-prompt",
                (exp_dir / "setups" / cfg["append_system_prompt"]).read_text()]

    # Clean environment: nothing from the calling session leaks in.
    env = {k: os.environ[k] for k in ("HOME", "PATH", "USER", "LOGNAME", "TMPDIR", "LANG") if k in os.environ}
    env["TERM"] = "xterm"
    env["npm_config_cache"] = str(work / ".npm-cache")
    env["CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC"] = "1"
    for k, v in cfg.get("env", {}).items():
        env[k] = expand(v, secrets)

    meta = {
        "experiment": exp_dir.name, "arm": arm, "run_id": run_id,
        "model": cfg["model"], "endpoint": cfg.get("env", {}).get("ANTHROPIC_BASE_URL", "anthropic"),
        "mcp_config": cfg["mcp_config"], "append_system_prompt": cfg.get("append_system_prompt"),
        "settings": cfg.get("settings", common["settings"]),
        "max_turns": common["max_turns"], "timeout_min": common["timeout_min"],
        "claude_version": subprocess.run(["claude", "--version"], capture_output=True, text=True).stdout.strip(),
        "argv": [a if a != prompt else "<tasks/TASK.md>" for a in cmd],
        "started_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
    }
    # Never write a secret into the repo.
    meta["argv"] = [expand_back(a, secrets) for a in meta["argv"]]

    t0 = time.time()
    timed_out = False
    with open(out / "transcript.jsonl", "w") as tf:
        p = subprocess.Popen(cmd, cwd=work, env=env, stdout=tf, stderr=subprocess.STDOUT,
                             start_new_session=True)
        try:
            p.wait(timeout=common["timeout_min"] * 60)
        except subprocess.TimeoutExpired:
            timed_out = True
            os.killpg(p.pid, signal.SIGTERM)
            time.sleep(5)
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            p.wait()
    # Kill anything the model left running (dev servers etc.).
    subprocess.run(["pkill", "-f", str(work)], capture_output=True)

    meta.update(ended_at=time.strftime("%Y-%m-%dT%H:%M:%S%z"), wall_s=round(time.time() - t0, 1),
                exit_code=p.returncode, timed_out=timed_out)

    result = None
    for line in (out / "transcript.jsonl").read_text().splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if ev.get("type") == "result":
            result = ev
    if result:
        (out / "result.json").write_text(json.dumps(result, indent=2))
    (out / "meta.json").write_text(json.dumps(meta, indent=2))

    # Keep the code the model wrote.
    shutil.copytree(work, out / "app", ignore=lambda d, names: [n for n in names if n in SKIP])

    # Scrub: the transcript must not carry the key (it should not, but check anyway).
    for f in out.rglob("*"):
        if f.is_file():
            try:
                txt = f.read_text()
            except (UnicodeDecodeError, OSError):
                continue
            for v in secrets.values():
                if v and v in txt:
                    f.write_text(txt.replace(v, "<redacted>"))
                    txt = f.read_text()
            # Sirro single-use upload links (spent, but token-shaped): redact anyway.
            import re
            new = re.sub(r"sut_[0-9a-f]{20,}", "sut_<redacted-spent-single-use-link>", txt)
            if new != txt:
                f.write_text(new)

    print(json.dumps({"arm": arm, "run": run_id, "wall_s": meta["wall_s"], "timed_out": timed_out,
                      "cost_usd": (result or {}).get("total_cost_usd"),
                      "turns": (result or {}).get("num_turns"),
                      "is_error": (result or {}).get("is_error")}))


def expand_back(a: str, secrets: dict) -> str:
    for v in secrets.values():
        if v:
            a = a.replace(v, "<redacted>")
    return a


if __name__ == "__main__":
    main()
