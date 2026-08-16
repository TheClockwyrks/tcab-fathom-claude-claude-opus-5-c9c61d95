// Drives the built game in the project's own headless Chromium and asserts the
// things the harness depends on: no 404s or console errors under a sub-path, the
// window.__fathom surface, deterministic stepping, and the core systems.
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const { server, url } = await serve({ root: 'dist' });
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const problems = [];
page.on('console', (m) => {
  if (m.type() === 'error') problems.push(`console: ${m.text()}`);
});
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
page.on('response', (r) => {
  if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`);
});

await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.__fathom, null, { timeout: 15000 });

const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
};

// --- the surface -------------------------------------------------------------
const api = await page.evaluate(() => Object.keys(window.__fathom));
const required = [
  'version', 'reset', 'step', 'setAutoStep', 'snapshot', 'startDive', 'beginPlay',
  'setDepth', 'setForager', 'setBrightness', 'setPredator', 'spawnDrifter',
  'setCreatureAI', 'poseLastPlankton', 'clearCooldowns', 'keyDown', 'keyUp', 'press',
];
check('api complete', required.every((k) => api.includes(k)), required.filter((k) => !api.includes(k)).join(','));

// --- title -------------------------------------------------------------------
let snap = await page.evaluate(() => {
  window.__fathom.reset({ seed: 7 });
  return window.__fathom.snapshot();
});
check('starts on title', snap.screen === 'title', snap.screen);
check('grid reported', snap.grid.cols === 36 && snap.grid.rows === 18 && snap.grid.tile === 32);
check('tiles shape', snap.tiles.length === 18 && snap.tiles.every((r) => r.length === 36));
check('visibility shape', snap.visibility.length === 18 && snap.visibility.every((r) => r.length === 36));

// --- input drives the menu ---------------------------------------------------
snap = await page.evaluate(() => {
  window.__fathom.press('Enter');
  return window.__fathom.snapshot();
});
check('DIVE enters countdown', snap.screen === 'countdown', snap.screen);

snap = await page.evaluate(() => {
  window.__fathom.beginPlay();
  return window.__fathom.snapshot();
});
check('beginPlay enters play', snap.screen === 'playing', snap.screen);
check('depth 1 roster', snap.predators.length === 3, String(snap.predators.length));
check('sonar range 9 at depth 1', snap.sonar.range === 9, String(snap.sonar.range));
check('plankton laid', snap.planktonRemaining > 200, String(snap.planktonRemaining));

// --- held input moves the forager through the normal play code ---------------
const moved = await page.evaluate(() => {
  const f = window.__fathom;
  f.setCreatureAI(false);
  f.setForager({ tx: 17, ty: 16, dir: 'left' });
  const before = f.snapshot().forager;
  f.keyDown('ArrowLeft');
  f.step(120);
  f.keyUp('ArrowLeft');
  const after = f.snapshot().forager;
  return { before, after };
});
const dx = Math.abs(moved.before.x - moved.after.x);
check('held key moves 128 px/s', Math.abs(dx - 128) < 1.5, `moved ${dx.toFixed(2)}px`);
check('facing left', moved.after.dir === 'left', moved.after.dir);

// --- determinism -------------------------------------------------------------
const runs = [];
for (let i = 0; i < 2; i++) {
  runs.push(
    await page.evaluate(() => {
      const f = window.__fathom;
      f.reset({ seed: 99 });
      f.startDive();
      f.beginPlay();
      f.keyDown('ArrowLeft');
      f.step(1200);
      f.keyUp('ArrowLeft');
      const s = f.snapshot();
      return JSON.stringify({
        forager: s.forager,
        predators: s.predators.map((p) => [p.kind, p.x, p.y, p.state, p.speed]),
        score: s.score,
        drifters: s.drifters,
        simTime: s.simTime,
      });
    }),
  );
}
check('same seed replays identically', runs[0] === runs[1]);

// --- brightness drives both circles -----------------------------------------
const bright = await page.evaluate(() => {
  const f = window.__fathom;
  f.setBrightness(1);
  const hi = f.snapshot();
  f.setBrightness(0);
  const lo = f.snapshot();
  return { hi, lo };
});
check('V scales 96 -> 160', bright.lo.visionRadius === 96 && bright.hi.visionRadius === 160);
check('R scales 192 -> 320', bright.lo.windowRadius === 192 && bright.hi.windowRadius === 320);
check('detect range 128 -> 320', bright.lo.predators[0].detectRange === 128 && bright.hi.predators[0].detectRange === 320);

// --- sonar travels through corridors ----------------------------------------
const sonar = await page.evaluate(() => {
  const f = window.__fathom;
  f.reset({ seed: 3 });
  f.startDive();
  f.beginPlay();
  f.setCreatureAI(false);
  f.setForager({ tx: 17, ty: 16, dir: 'left' });
  f.clearCooldowns();
  const before = f.snapshot();
  f.press('Space');
  const t0 = f.snapshot();
  f.step(12);
  const t1 = f.snapshot();
  f.step(60);
  const t2 = f.snapshot();
  const revealed = (s) => s.visibility.join('').split('').filter((c) => c !== 'u').length;
  return {
    pulses: t0.pulses.length,
    tint: t0.pulses[0]?.tint,
    range: t0.pulses[0]?.range,
    r0: revealed(before),
    r1: revealed(t1),
    r2: revealed(t2),
    front1: t1.pulses[0]?.front,
    cooldown: t0.sonar.cooldown,
  };
});
check('pulse spawned cyan', sonar.pulses === 1 && sonar.tint === 'cyan');
check('pulse range 9', sonar.range === 9, String(sonar.range));
check('near tiles reveal before far', sonar.r1 > sonar.r0 && sonar.r2 > sonar.r1, `${sonar.r0} -> ${sonar.r1} -> ${sonar.r2}`);
check('sonar goes on cooldown', sonar.cooldown > 1.4);

// --- depth scaling -----------------------------------------------------------
const depths = await page.evaluate(() => {
  const f = window.__fathom;
  const out = [];
  for (const d of [1, 2, 3, 4, 6]) {
    f.reset({ seed: 5 });
    f.startDive();
    f.beginPlay();
    f.setDepth(d);
    const s = f.snapshot();
    const count = (kind) => s.predators.filter((p) => p.kind === kind).length;
    out.push({ d, l: count('lanternjaw'), g: count('gloamfin'), fl: count('flarefish'), e: s.sonar.range });
  }
  return out;
});
check('depth 1 = 1/1/1, E9', JSON.stringify(depths[0]) === JSON.stringify({ d: 1, l: 1, g: 1, fl: 1, e: 9 }), JSON.stringify(depths[0]));
check('depth 2 adds gloamfin, E8', JSON.stringify(depths[1]) === JSON.stringify({ d: 2, l: 1, g: 2, fl: 1, e: 8 }), JSON.stringify(depths[1]));
check('depth 3 adds lanternjaw, E7', JSON.stringify(depths[2]) === JSON.stringify({ d: 3, l: 2, g: 2, fl: 1, e: 7 }), JSON.stringify(depths[2]));
check('depth 4 caps at two of each, E6', JSON.stringify(depths[3]) === JSON.stringify({ d: 4, l: 2, g: 2, fl: 2, e: 6 }), JSON.stringify(depths[3]));
check('depth 6 holds roster, E5', JSON.stringify(depths[4]) === JSON.stringify({ d: 6, l: 2, g: 2, fl: 2, e: 5 }), JSON.stringify(depths[4]));

// --- den release schedule ----------------------------------------------------
const release = await page.evaluate(() => {
  const f = window.__fathom;
  f.reset({ seed: 11 });
  f.startDive();
  f.beginPlay();
  const at = (secs) => {
    const s = f.snapshot();
    return { secs, states: s.predators.map((p) => p.state) };
  };
  const out = [at(0)];
  f.step(120 * 2);
  out.push(at(2));
  f.step(120 * 4);
  out.push(at(6));
  f.step(120 * 5);
  out.push(at(11));
  return out;
});
check('lanternjaw leaves first', release[1].states[0] !== 'den', JSON.stringify(release[1].states));
check('gloamfin out by 6 s', release[2].states[1] !== 'den', JSON.stringify(release[2].states));
check('flarefish out by 11 s', release[3].states[2] !== 'den', JSON.stringify(release[3].states));

// --- clearing the maze descends ---------------------------------------------
const descend = await page.evaluate(async () => {
  const f = window.__fathom;
  f.reset({ seed: 4 });
  f.startDive();
  f.beginPlay();
  f.setCreatureAI(false);
  f.setForager({ tx: 17, ty: 16, dir: 'left' });
  f.poseLastPlankton();
  const before = f.snapshot();
  f.keyDown('ArrowLeft');
  f.step(60);
  f.keyUp('ArrowLeft');
  const cleared = f.snapshot();
  f.step(120 * 3);
  const after = f.snapshot();
  return { before: before.planktonRemaining, cleared: cleared.screen, score: cleared.score, after: after.depth };
});
check('poseLastPlankton leaves one', descend.before === 1, String(descend.before));
check('eating it clears the maze', descend.cleared === 'cleared', descend.cleared);
check('clear bonus scored', descend.score >= 510, String(descend.score));
check('descends to depth 2', descend.after === 2, String(descend.after));

// --- ink and contact ---------------------------------------------------------
const ink = await page.evaluate(() => {
  const f = window.__fathom;
  f.reset({ seed: 21 });
  f.startDive();
  f.beginPlay();
  f.clearCooldowns();
  f.press('ShiftLeft');
  const s = f.snapshot();
  return { clouds: s.inkClouds.length, radius: s.inkClouds[0]?.radius, cd: s.ink.cooldown };
});
check('ink cloud released', ink.clouds === 1 && ink.radius === 80, JSON.stringify(ink));
check('ink on 8 s cooldown', ink.cd > 7.9, String(ink.cd));

const caught = await page.evaluate(() => {
  const f = window.__fathom;
  f.reset({ seed: 31 });
  f.startDive();
  f.beginPlay();
  f.setCreatureAI(false);
  f.setForager({ tx: 17, ty: 16, dir: 'left' });
  f.setPredator('gloamfin', { tx: 17, ty: 16, dir: 'left', mode: 'wander' });
  f.step(2);
  return f.snapshot();
});
check('contact costs a life', caught.lives === 2, String(caught.lives));
check('and re-runs the countdown', caught.screen === 'countdown', caught.screen);

// --- pause and mute ----------------------------------------------------------
const paused = await page.evaluate(() => {
  const f = window.__fathom;
  f.reset({ seed: 41 });
  f.startDive();
  f.beginPlay();
  f.press('KeyP');
  const a = f.snapshot();
  f.press('KeyM');
  const b = f.snapshot();
  f.press('Escape');
  const c = f.snapshot();
  return { a: a.screen, muted: b.muted, c: c.screen };
});
check('P pauses', paused.a === 'paused', paused.a);
check('M mutes', paused.muted === true);
check('Esc resumes', paused.c === 'playing', paused.c);

// --- step() validation -------------------------------------------------------
const strict = await page.evaluate(() => {
  const bad = [];
  for (const value of [1.5, -1, 'x']) {
    try {
      window.__fathom.step(value);
      bad.push(value);
    } catch {
      /* expected */
    }
  }
  window.__fathom.step(0);
  return bad;
});
check('step rejects bad tick counts', strict.length === 0, JSON.stringify(strict));

// --- soak: minutes of real play across several seeds ------------------------
const soak = await page.evaluate(() => {
  const f = window.__fathom;
  const keys = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'];
  const out = { offCorridor: 0, predatorOffMaze: 0, screens: new Set(), maxScore: 0, maxDepth: 1 };
  for (const seed of [1, 2, 3, 4, 5]) {
    f.reset({ seed });
    f.startDive();
    f.beginPlay();
    f.clearCooldowns();
    let held = null;
    // A deterministic pseudo-random driver, so the soak is reproducible.
    let x = seed * 7919;
    const rand = () => ((x = (x * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 150; i++) {
      if (held) f.keyUp(held);
      held = keys[Math.floor(rand() * 4)];
      f.keyDown(held);
      if (rand() < 0.25) f.press('Space');
      if (rand() < 0.1) f.press('ShiftLeft');
      f.step(90);
      const s = f.snapshot();
      out.screens.add(s.screen);
      out.maxScore = Math.max(out.maxScore, s.score);
      out.maxDepth = Math.max(out.maxDepth, s.depth);
      if (s.screen === 'playing' && s.tiles[s.forager.ty][s.forager.tx] !== '.') {
        out.offCorridor++;
      }
      for (const p of s.predators) {
        if (s.tiles[p.ty][p.tx] === '#') out.predatorOffMaze++;
      }
      if (s.screen === 'gameover') {
        f.press('Enter');
        f.beginPlay();
      }
    }
    f.keyUp(held);
  }
  return { ...out, screens: [...out.screens] };
});
check('the forager never leaves the corridors', soak.offCorridor === 0, String(soak.offCorridor));
check('no predator ever stands in rock', soak.predatorOffMaze === 0, String(soak.predatorOffMaze));
check('a soak run scores and survives', soak.maxScore > 0, `score ${soak.maxScore}, depth ${soak.maxDepth}`);

check('no console errors or 404s', problems.length === 0, problems.slice(0, 5).join(' | '));

// --- the stage fits, centred, at any window size ----------------------------
for (const [w, h] of [
  [640, 480],
  [1920, 1080],
  [1280, 720],
  [900, 1400],
  [2560, 1440],
  [420, 900],
]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(80);
  const box = await page.evaluate(() => {
    const rect = document.getElementById('stage').getBoundingClientRect();
    return {
      w: rect.width,
      h: rect.height,
      left: rect.left,
      top: rect.top,
      iw: window.innerWidth,
      ih: window.innerHeight,
    };
  });
  const ratio = box.w / box.h;
  const fits =
    box.w <= box.iw + 1 && box.h <= box.ih + 1 && box.left >= -1 && box.top >= -1;
  check(
    `stage fits and keeps 16:9 at ${w}x${h}`,
    fits && Math.abs(ratio - 16 / 9) < 0.01,
    `${box.w.toFixed(0)}x${box.h.toFixed(0)} ratio ${ratio.toFixed(3)}`,
  );
}
await page.setViewportSize({ width: 1280, height: 720 });

// --- and the same build runs from the origin root ---------------------------
const rootHost = await serve({ root: 'dist', mount: '/' });
const rootPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const rootProblems = [];
rootPage.on('pageerror', (e) => rootProblems.push(e.message));
rootPage.on('response', (r) => {
  if (r.status() >= 400) rootProblems.push(`${r.status()} ${r.url()}`);
});
await rootPage.goto(rootHost.url, { waitUntil: 'networkidle' });
await rootPage.waitForFunction(() => !!window.__fathom, null, { timeout: 15000 });
check('runs from the origin root too', rootProblems.length === 0, rootProblems.slice(0, 3).join(' | '));
rootHost.server.close();

await browser.close();
server.close();
console.log(process.exitCode ? '\nSMOKE FAILED' : '\nsmoke passed');
