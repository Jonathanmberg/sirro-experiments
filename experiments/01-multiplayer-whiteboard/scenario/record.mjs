// Replays one finished build in two browser windows (user A and user B) and records both.
// The same timed script runs against every build, so recordings line up side by side.
//
// Usage: node record.mjs <app-dir> <out-dir> [port]
// Writes <out-dir>/A.webm, <out-dir>/B.webm and <out-dir>/sync.json (sync timeline + step log).
// No text is drawn on the recordings; only a cursor dot, since headless video shows no cursor.
//
// Every step is fault-tolerant: if a build lacks a button or crashes, the step is skipped
// and the recording carries on, so a broken build is shown broken rather than left out.
import { chromium } from 'playwright';
import { spawn, execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync, readdirSync, renameSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const [appDir, outDir, portArg] = process.argv.slice(2).map((a, i) => (i < 2 ? resolve(a) : a));
const PORT = Number(portArg || 4310);
const W = 1280, H = 720;
const STEP_TIMEOUT = 2500;

mkdirSync(outDir, { recursive: true });

// 1. Fresh copy of the build, install, start.
const work = join(tmpdir(), `rec-${Date.now()}`);
cpSync(appDir, work, { recursive: true });
for (const f of readdirSync(work)) if (/\.json$/.test(f) && /board|data|state|db/i.test(f)) rmSync(join(work, f));
try { execSync('npm install --silent --no-audit --no-fund', { cwd: work, stdio: 'inherit', timeout: 180000 }); }
catch (e) { console.error('npm install failed:', e.message); }
// Refuse to record if something already listens on the port: we would film the wrong app.
try { await fetch(`http://localhost:${PORT}/`); console.error(`port ${PORT} is already in use; refusing to record`); process.exit(2); } catch {}
const server = spawn('npm', ['start'], { cwd: work, env: { ...process.env, PORT: String(PORT) }, stdio: 'inherit', detached: true });
const url = `http://localhost:${PORT}/`;
let up = false;
for (let i = 0; i < 60 && !up; i++) {
  try { up = (await fetch(url)).ok; } catch {}
  if (!up) await new Promise(r => setTimeout(r, 500));
}
console.log(up ? `server up on ${PORT}` : 'server did NOT come up; recording anyway');

// 2. Two windows with a visible fake cursor (headless video shows no real cursor).
const browser = await chromium.launch();
// Visible cursor with a "User A" / "User B" label (headless video shows no real cursor).
const cursorScript = ({ label, color }) => {
  addEventListener('DOMContentLoaded', () => {
    const c = document.createElement('div');
    c.id = '__rec_cursor';
    Object.assign(c.style, { position: 'fixed', left: '-200px', top: '-200px', zIndex: 2147483647, pointerEvents: 'none' });
    c.innerHTML = `<div style="width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:${color};border:2px solid #000;box-sizing:border-box"></div>`
      + `<div style="position:absolute;left:12px;top:8px;padding:3px 9px;border-radius:6px;background:${color};color:#fff;`
      + `font:600 15px -apple-system,Helvetica,sans-serif;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.3)">${label}</div>`;
    document.documentElement.appendChild(c);
    addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
  });
};
const CURSORS = { A: { label: 'User A', color: '#f08c00' }, B: { label: 'User B', color: '#7048e8' } };
const mk = async (name) => {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: join(outDir, 'tmp-' + name), size: { width: W, height: H } } });
  await ctx.addInitScript(cursorScript, CURSORS[name]);
  const page = await ctx.newPage();
  page.setDefaultTimeout(STEP_TIMEOUT);
  page.on('pageerror', e => console.log(`[${name}] pageerror: ${e.message}`));
  return { ctx, page, name };
};
const A = await mk('A');
const B = await mk('B');

const t0 = Date.now();
const log = [];
const at = async (sec) => { const ms = t0 + sec * 1000 - Date.now(); if (ms > 0) await new Promise(r => setTimeout(r, ms)); };
const step = async (label, fn) => {
  try { await fn(); log.push({ t: (Date.now() - t0) / 1000, step: label, ok: true }); }
  catch (e) { log.push({ t: (Date.now() - t0) / 1000, step: label, ok: false, err: String(e.message).split('\n')[0] }); console.log(`step failed: ${label}: ${String(e.message).split('\n')[0]}`); }
};

// Sync timeline: poll both snapshots every 400 ms (nothing is drawn on screen; values go to sync.json).
const sync = [];
let polling = true;
const poll = (async () => {
  while (polling) {
    let state = 'no snapshot()';
    try {
      const [sa, sb] = await Promise.all([A, B].map(w => w.page.evaluate(() => {
        try { return JSON.stringify(window.__board.snapshot()); } catch { return null; }
      })));
      if (sa && sb) state = sa === sb ? 'in sync' : 'out of sync';
    } catch {}
    sync.push({ t: (Date.now() - t0) / 1000, state });
    await new Promise(r => setTimeout(r, 400));
  }
})();

const canvasBox = async (w) => {
  const box = await w.page.locator('#board').boundingBox();
  if (!box) throw new Error('no #board canvas');
  return box;
};
const drawPath = async (w, pts) => {
  const box = await canvasBox(w);
  const m = w.page.mouse;
  await m.move(box.x + pts[0][0] * box.width, box.y + pts[0][1] * box.height);
  await m.down();
  for (const [x, y] of pts.slice(1)) { await m.move(box.x + x * box.width, box.y + y * box.height, { steps: 3 }); }
  await m.up();
};
const spiral = (cx, cy, r, turns = 2.2, n = 60) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * turns * 2 * Math.PI, rr = r * (i / n);
  return [cx + rr * Math.cos(a) * 0.56, cy + rr * Math.sin(a)];
});
const wave = (x0, x1, y, amp, n = 50) => Array.from({ length: n }, (_, i) => [x0 + (x1 - x0) * i / (n - 1), y + amp * Math.sin(i / 4)]);
const pickColor = (w, c) => w.page.locator(`[data-color="${c}"]`).first().click();
const typeInNote = async (w, text) => {
  const t = w.page.locator('.note .note-text').first();
  await t.click();
  await w.page.keyboard.press('End');
  await t.evaluate(el => { // caret to the very end, even across lines
    const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  });
  await w.page.keyboard.type(text, { delay: 70 });
};

// 3. The script. Times are seconds from start, identical for every build.
//    The note is a running list of the lines on the board; each user adds a line's name
//    right after drawing it, so the merged note should end up naming all four lines.
await at(0);
await step('A opens board', () => A.page.goto(url, { timeout: 8000 }));
await step('B opens board', () => B.page.goto(url, { timeout: 8000 }));
// park the cursors somewhere visible
await A.page.mouse.move(W * 0.5, H * 0.6).catch(() => {});
await B.page.mouse.move(W * 0.5, H * 0.6).catch(() => {});
await at(3);
await step('A picks red', () => pickColor(A, '#e63946'));
await step('A draws a red spiral', () => drawPath(A, spiral(0.3, 0.5, 0.35)));
await at(7);
await step('B picks blue', () => pickColor(B, '#1d70e0'));
await step('B draws a blue wave', () => drawPath(B, wave(0.5, 0.95, 0.25, 0.08)));
await at(11);
await step('A adds a note', () => A.page.locator('[data-testid=add-note]').click());
await at(12.5);
await step('A lists the lines in the note', () => typeInNote(A, 'Lines: red spiral, blue wave'));
await at(19);
await step('B drags the note', async () => {
  const h = B.page.locator('.note .note-header').first();
  const box = await h.boundingBox();
  if (!box) throw new Error('no note on B');
  await B.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await B.page.mouse.down();
  await B.page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2 + 60, { steps: 20 });
  await B.page.mouse.up();
});
await at(23);
await step('A goes offline', () => A.page.locator('[data-testid=offline-toggle]').click());
await at(24.5);
await step('A draws a green wave offline', async () => { await pickColor(A, '#2a9d4b'); await drawPath(A, wave(0.05, 0.45, 0.85, 0.05)); });
await step('B draws a black wave online', async () => { await pickColor(B, '#111111'); await drawPath(B, wave(0.55, 0.95, 0.8, 0.06)); });
await at(29);
await step('A draws a small spiral offline', () => drawPath(A, spiral(0.15, 0.25, 0.15, 1.5, 30)));
await at(32);
await step('A undoes the small spiral', () => A.page.locator('[data-testid=undo]').click());
await at(34);
await step('A adds green wave to the note offline', () => typeInNote(A, ', green wave'));
await step('B adds black wave to the note online', () => typeInNote(B, ', black wave'));
await at(41);
await step('A reconnects', () => A.page.locator('[data-testid=offline-toggle]').click());
await at(49);

polling = false;
await poll;
const final = sync.at(-1)?.state;
await A.ctx.close(); await B.ctx.close(); await browser.close();
try { process.kill(-server.pid, 'SIGTERM'); } catch {}
rmSync(work, { recursive: true, force: true });

for (const n of ['A', 'B']) {
  const d = join(outDir, 'tmp-' + n);
  const f = readdirSync(d).find(x => x.endsWith('.webm'));
  renameSync(join(d, f), join(outDir, `${n}.webm`));
  rmSync(d, { recursive: true, force: true });
}
writeFileSync(join(outDir, 'sync.json'), JSON.stringify({ server_up: up, final_state: final, steps: log, sync_timeline: sync }, null, 1));
console.log(`final: ${final}`);
process.exit(0);
