# Sirro experiments

Open, reproducible experiments on reusing work across models with [Sirro](https://sirro.dev).
The harness, the task, the recordings and the raw logs of every run reported here are in this repo.

## Experiment 01: a small open model builds what Opus built, at 1/55 of the cost

The task: build a live multiplayer whiteboard that survives going offline, from an empty
folder, with the merge logic written by hand. Three setups got the same task text.

- **Opus alone**
  - Worked: 1 of 1
  - Browser check: 17 of 17 steps
  - Cost per build: $1.93
  - Time: 7.9 min

- **Open-weight model alone** (Qwen3-Coder 30B)
  - Worked: 0 of 5
  - Browser check: 7.6 of 17 steps on average
  - Cost per build: $0.045
  - Time: 4.6 min on average

- **Open-weight model with Sirro** (same model, same GPU)
  - Worked: 5 of 5
  - Browser check: 17 of 17 steps in every run, both windows in sync
  - Cost per build: $0.035
  - Time: 3.6 min on average
  - Every code file byte for byte identical to Opus's, the 20.9 KB client included

- **Side by side**
  - Opus alone: 1 of 1 right, $1.93
  - Open-weight model alone: 0 of 5 right, $0.045
  - Open-weight model with Sirro: 5 of 5 right, $0.035
  - Same result as Opus, about 55 times cheaper per build, and faster

The hard thinking is paid for once. Opus built the whiteboard and saved it to Sirro. After
that a 30B model on one rented GPU delivers the same build for cents.

## What was tested

- **Task:** [`tasks/TASK.md`](experiments/01-multiplayer-whiteboard/tasks/TASK.md). Freehand
  drawing, four colours, sticky notes that can be typed in and dragged, undo, an offline
  switch, and a merge that brings every window to the same board after reconnecting. No
  sync or CRDT packages allowed.
- **Models:** `claude-opus-5-5` through the Anthropic API, and
  Qwen3-Coder-30B-A3B-Instruct (FP8) served by vLLM on one RunPod A40.
- **Harness:** the same for every setup. Claude Code, headless, the same version and tool
  list, and the same settings, except that the Sirro setup's sandbox can also reach sirro.dev. Each run starts in a fresh, empty folder inside a sandbox, with web search
  and fetch turned off, 200 turns and 90 minutes at most.
- **With Sirro:** the model gets one extra thing, a connection to a Sirro account that holds
  Opus's build as a Pack with its Playbook, and three lines telling it to look there first.
  The lines do not name the Pack.
- **How a build is judged:** not by the model's own word. A script opens the finished app in
  two browser windows and plays 17 steps as two users: draw, pick colours, add and edit
  notes, go offline, edit the same note on both sides, reconnect, undo. It then checks that
  both windows show the same board. "Worked" means 17 of 17 with the windows in sync.
- **Files:** every file of each Sirro build is compared with Opus's by sha256.

## How Sirro was used

1. Opus builds the whiteboard once and saves it to Sirro: the code as a Pack, and a Playbook
   that says how to put it together.
2. The open-weight model searches Sirro for the task, finds the Pack and starts its Playbook.
3. Sirro answers with one command. It writes the saved files to disk exactly as saved and
   checks each one. No code passes through the model, so nothing is retyped or lost.
4. The model installs, runs the tests and starts the app.

All five runs took this path.

## See it

Recordings of every run, two windows each, are in
[`experiments/01-multiplayer-whiteboard/runs/`](experiments/01-multiplayer-whiteboard/runs/)
under `<setup>/<run>/recording/`. The numbers above come from each run's `values.json`.

| Setup | Folder |
|---|---|
| Opus alone | `runs/opus` |
| Open-weight model alone | `runs/open-bare` |
| Open-weight model with Sirro | `runs/open-sirro-v3` |

## Layout

- `harness/run.sh`: N fresh runs per setup (`run_arm.py` does one run: clean env, fresh folder, raw logs).
- `harness/record.sh`: replays a finished build in two browser windows and records it.
- `experiments/NN-slug/`: `tasks/`, `setups/`, `scenario/`, `runs/` (raw logs; spent single-use links, the test account's email and the local user name are replaced with placeholders).

## Reproduce

Needs Claude Code, Node 20+, Python 3, ffmpeg, and for the open-weight setups an
Anthropic-compatible endpoint (here: vLLM on RunPod). Put `OPEN_MODEL_BASE_URL=` and
`VLLM_API_KEY=` in `~/.config/sirro-experiments/*.env`; they are read at run time and never
written to the repo.

```bash
harness/run.sh experiments/01-multiplayer-whiteboard 5 open-bare open-sirro-v3
```

## Note

This is one small test: one task, Opus run once, five runs per open-weight setup. Opus's
cost is API list price; the open-weight cost is GPU time at $0.59 an hour. The results are
for Sirro as it runs in December 2026.
