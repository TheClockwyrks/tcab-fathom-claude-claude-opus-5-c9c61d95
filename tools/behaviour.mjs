// Behaviour checks: each predator's sense, tell and counter, plus the sensing
// rules, the wrap tunnel and the drifters. Everything is posed through
// window.__fathom and then read back from the real simulation.
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const { server, url } = await serve({ root: 'dist' });
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.__fathom);

const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  if (!ok) process.exitCode = 1;
};

const run = (fn, arg) => page.evaluate(fn, arg);

// Row 7 of the first layout is a long clear corridor either side of the den:
// cols 1..13 on the left, 22..34 on the right.

// --- Lanternjaw: hunts your light, wanders at the drifter's pace -------------
const lantern = await run(() => {
  const f = window.__fathom;
  const quiet = () => {
    f.setPredator('gloamfin', { mode: 'den' });
    f.setPredator('flarefish', { mode: 'den' });
  };
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  quiet();

  // Dim: 7 tiles away is outside its range (one plankton is grazed on arrival,
  // which is exactly the point — a glow of 0.34 still only reaches 193 px).
  f.setForager({ tx: 2, ty: 7, dir: 'left' });
  f.setPredator('lanternjaw', { tx: 9, ty: 7, dir: 'left', mode: 'wander' });
  f.step(2);
  const dim = f.snapshot().predators.find((p) => p.kind === 'lanternjaw');

  // Bright: the same 7 tiles is well inside 320 px.
  f.setBrightness(1);
  f.setPredator('lanternjaw', { tx: 9, ty: 7, dir: 'left', mode: 'wander' });
  f.step(2);
  const lit = f.snapshot().predators.find((p) => p.kind === 'lanternjaw');

  // A wall between breaks the light-sense even at full glow: (10,4) sits behind rock.
  f.setForager({ tx: 10, ty: 4, dir: 'left' });
  f.setBrightness(1);
  f.setPredator('lanternjaw', { tx: 8, ty: 7, dir: 'up', mode: 'wander' });
  f.step(2);
  const walled = f.snapshot().predators.find((p) => p.kind === 'lanternjaw');
  return { dim, lit, walled };
});
check('lanternjaw ignores a dim forager', lantern.dim.state === 'wander', lantern.dim.state);
check('lanternjaw wanders at 64 px/s', Math.abs(lantern.dim.speed - 64) < 0.01, String(lantern.dim.speed));
check('lanternjaw locks on a bright forager', lantern.lit.state === 'chase', lantern.lit.state);
check('lanternjaw hunts at 116 px/s', Math.abs(lantern.lit.speed - 116) < 0.01, String(lantern.lit.speed));
check('lanternjaw has no discrete alert', lantern.lit.alert === false);
check('a wall breaks the light-sense', lantern.walled.state === 'wander', lantern.walled.state);

// --- Ink blinds the sight hunters, and never the Gloamfin -------------------
const inked = await run(() => {
  const f = window.__fathom;
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setPredator('gloamfin', { mode: 'den' });
  f.setPredator('flarefish', { mode: 'den' });
  f.setForager({ tx: 8, ty: 7, dir: 'left' });
  f.setBrightness(1);
  f.setPredator('lanternjaw', { tx: 12, ty: 7, dir: 'left', mode: 'chase' });
  f.step(2);
  const before = f.snapshot().predators.find((p) => p.kind === 'lanternjaw');
  f.clearCooldowns();
  f.press('ShiftLeft');
  f.step(4);
  const after = f.snapshot().predators.find((p) => p.kind === 'lanternjaw');

  // The Gloamfin hunts by sound, so the same cloud does nothing to it.
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setPredator('lanternjaw', { mode: 'den' });
  f.setPredator('flarefish', { mode: 'den' });
  f.setForager({ tx: 8, ty: 7, dir: 'left' });
  f.setPredator('gloamfin', { tx: 9, ty: 7, dir: 'left', mode: 'wander' });
  f.clearCooldowns();
  f.press('ShiftLeft');
  f.step(4);
  const gloam = f.snapshot().predators.find((p) => p.kind === 'gloamfin');
  return { before, after, gloam };
});
check('lanternjaw is chasing before the ink', inked.before.state === 'chase', inked.before.state);
check('ink blinds it back to wandering', inked.after.state === 'wander', inked.after.state);
check('ink does nothing to the gloamfin', inked.gloam.state === 'chase' && inked.gloam.hearingLock === true, JSON.stringify([inked.gloam.state, inked.gloam.hearingLock]));

// --- Gloamfin: hearing, its ping, your ping, the search window --------------
const gloam = await run(() => {
  const f = window.__fathom;
  const quiet = () => {
    f.setPredator('lanternjaw', { mode: 'den' });
    f.setPredator('flarefish', { mode: 'den' });
  };
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  quiet();

  // Close hearing, in or out of line of sight.
  f.setForager({ tx: 8, ty: 7, dir: 'left' });
  f.setPredator('gloamfin', { tx: 10, ty: 7, dir: 'left', mode: 'wander' });
  f.step(2);
  const heard = f.snapshot().predators.find((p) => p.kind === 'gloamfin');

  // Out of hearing: your own sonar pulse hands it a fix when the front arrives.
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  quiet();
  f.setForager({ tx: 2, ty: 7, dir: 'right' });
  f.setPredator('gloamfin', { tx: 9, ty: 7, dir: 'right', mode: 'wander' });
  f.clearCooldowns();
  f.press('Space');
  const atPing = f.snapshot().predators.find((p) => p.kind === 'gloamfin');
  f.step(4);
  const early = f.snapshot().predators.find((p) => p.kind === 'gloamfin');
  f.step(60);
  const late = f.snapshot().predators.find((p) => p.kind === 'gloamfin');

  // Its own ping goes out on a ~4 s cadence and is violet.
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  quiet();
  f.setForager({ tx: 34, ty: 7, dir: 'right' });
  f.setPredator('gloamfin', { tx: 2, ty: 7, dir: 'right', mode: 'wander' });
  let cast = null;
  for (let i = 0; i < 120 * 6 && !cast; i++) {
    // Pin it in place (position only) so its own ping cadence is what is measured.
    f.setPredator('gloamfin', { tx: 2, ty: 7, dir: 'right' });
    f.step(1);
    const p = f.snapshot().pulses.find((q) => q.source === 'gloamfin');
    if (p) cast = { tint: p.tint, at: f.snapshot().simTime };
  }
  return { heard, atPing, early, late, cast };
});
check('gloamfin hears you within 2 tiles', gloam.heard.state === 'chase' && gloam.heard.hearingLock, JSON.stringify([gloam.heard.state, gloam.heard.hearingLock]));
check('and that acquisition fires the alert', gloam.heard.alert === true);
check('hearingRange reported as 64 px', gloam.heard.hearingRange === 64, String(gloam.heard.hearingRange));
check('your pulse has not reached it yet', gloam.atPing.state === 'wander' && gloam.early.state === 'wander', `${gloam.atPing.state}/${gloam.early.state}`);
check('when the front arrives it takes a fix', gloam.late.state === 'chase', gloam.late.state);
check('the pulse-fix fires the alert', gloam.late.alert === true);
check('gloamfin pings violet on its own', gloam.cast && gloam.cast.tint === 'violet', JSON.stringify(gloam.cast));
check('gloamfin ping cadence about 4 s', gloam.cast && gloam.cast.at > 3.5 && gloam.cast.at < 4.6, String(gloam.cast?.at));

// --- Gloamfin search: reaching an empty tile, then the orange "lost you" ping
const search = await run(() => {
  const f = window.__fathom;
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setPredator('lanternjaw', { mode: 'den' });
  f.setPredator('flarefish', { mode: 'den' });
  f.setForager({ tx: 8, ty: 7, dir: 'left' });
  f.setPredator('gloamfin', { tx: 9, ty: 7, dir: 'left', mode: 'chase' });
  f.step(2);
  // Slip away: the fix stays on the tile it last heard you at.
  f.setForager({ tx: 30, ty: 7, dir: 'right' });
  let reached = null;
  let orange = null;
  for (let i = 0; i < 120 * 12; i++) {
    f.step(1);
    const s = f.snapshot();
    const g = s.predators.find((p) => p.kind === 'gloamfin');
    if (!reached && g.state === 'search') reached = s.simTime;
    const o = s.pulses.find((p) => p.tint === 'orange');
    if (reached && o && !orange) orange = s.simTime;
    if (orange) break;
  }
  const after = f.snapshot().predators.find((p) => p.kind === 'gloamfin');
  return { reached, orange, gap: orange - reached, speed: after.speed };
});
check('gloamfin casts about at the empty tile', search.reached !== null, String(search.reached));
check('then fires an orange "lost you" ping', search.orange !== null, String(search.orange));
check('after about a 1.2 s window', search.gap > 1.1 && search.gap < 3.2, `${search.gap?.toFixed(2)}s`);

// --- Gloamfin chase speed: the cap and the cornering cost -------------------
const cornering = await run(() => {
  const f = window.__fathom;
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setPredator('lanternjaw', { mode: 'den' });
  f.setPredator('flarefish', { mode: 'den' });
  f.setForager({ tx: 8, ty: 7, dir: 'left' });
  f.setPredator('gloamfin', { tx: 9, ty: 7, dir: 'left', mode: 'chase' });
  f.step(2);
  const straight = f.snapshot().predators.find((p) => p.kind === 'gloamfin').speed;
  // Force a perpendicular turn: it must run left along row 7, then turn up col 4.
  f.setForager({ tx: 4, ty: 4, dir: 'up' });
  f.setPredator('gloamfin', { tx: 7, ty: 7, dir: 'left', mode: 'chase' });
  let dip = straight;
  for (let i = 0; i < 110; i++) {
    f.step(1);
    dip = Math.min(dip, f.snapshot().predators.find((p) => p.kind === 'gloamfin').speed);
  }
  return { straight, dip };
});
check('gloamfin chases at the 134 px/s cap', Math.abs(cornering.straight - 134) < 0.5, String(cornering.straight));
check('a corner drops it to ~115 px/s', cornering.dip > 114 && cornering.dip < 116.5, String(cornering.dip));

// --- Flarefish: the flare, its lock, and the reveal -------------------------
const flare = await run(() => {
  const f = window.__fathom;
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setPredator('lanternjaw', { mode: 'den' });
  f.setPredator('gloamfin', { mode: 'den' });
  // Well out of range and behind rock, so only the flare can find it.
  f.setForager({ tx: 24, ty: 7, dir: 'right' });
  f.setPredator('flarefish', { tx: 4, ty: 7, dir: 'left', mode: 'wander' });
  const revealedCount = () =>
    f.snapshot().visibility.join('').split('').filter((c) => c !== 'u').length;
  const before = revealedCount();
  let sawCharge = false;
  let bloom = null;
  for (let i = 0; i < 120 * 9; i++) {
    f.setPredator('flarefish', { tx: 4, ty: 7, dir: 'left' });
    f.step(1);
    const ff = f.snapshot().predators.find((p) => p.kind === 'flarefish');
    if (ff.flareCharging) sawCharge = true;
    if (ff.flaring) {
      bloom = { radius: ff.flareRadius, revealed: revealedCount() };
      break;
    }
  }
  return { before, sawCharge, bloom };
});
check('flarefish charges before it blooms', flare.sawCharge === true);
check('bloom lights a 192 px radius', flare.bloom && flare.bloom.radius === 192, String(flare.bloom?.radius));
check('the flare reveals its disc through rock', flare.bloom && flare.bloom.revealed > flare.before + 60, `${flare.before} -> ${flare.bloom?.revealed}`);

const flareLock = await run(() => {
  const f = window.__fathom;
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setPredator('lanternjaw', { mode: 'den' });
  f.setPredator('gloamfin', { mode: 'den' });
  // Behind rock and 135 px off: past the 128 px light-sense, inside the 192 px flare.
  f.setForager({ tx: 13, ty: 4, dir: 'left' });
  f.setBrightness(0);
  f.setPredator('flarefish', { tx: 10, ty: 7, dir: 'up', mode: 'wander' });
  for (let i = 0; i < 120 * 9; i++) {
    f.setPredator('flarefish', { tx: 10, ty: 7, dir: 'up' });
    f.step(1);
    const ff = f.snapshot().predators.find((p) => p.kind === 'flarefish');
    if (ff.state === 'chase') return { state: ff.state, alert: ff.alert, at: i };
  }
  return { state: 'never' };
});
check('the flare locks on through walls', flareLock.state === 'chase', flareLock.state);
check('and fires the detection alert', flareLock.alert === true);

// --- Sonar marks the Gloamfin and Flarefish, never the Lanternjaw ----------
const marks = await run(() => {
  const f = window.__fathom;
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setCreatureAI(false);
  f.setForager({ tx: 2, ty: 7, dir: 'right' });
  f.setBrightness(0);
  f.setPredator('lanternjaw', { tx: 9, ty: 7, dir: 'right', mode: 'wander' });
  f.setPredator('flarefish', { tx: 8, ty: 7, dir: 'right', mode: 'wander' });
  f.setPredator('gloamfin', { tx: 7, ty: 7, dir: 'right', mode: 'wander' });
  f.clearCooldowns();
  f.press('Space');
  f.step(60);
  const s = f.snapshot();
  const lit = {};
  for (const p of s.predators) lit[p.kind] = p.lit;
  return lit;
});
check('sonar marks the gloamfin', marks.gloamfin === true);
check('sonar marks the flarefish', marks.flarefish === true);
check('sonar never marks the lanternjaw', marks.lanternjaw === false);

// --- The wrap tunnel --------------------------------------------------------
const tunnel = await run(() => {
  const f = window.__fathom;
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setCreatureAI(false);
  f.setForager({ tx: 1, ty: 13, dir: 'left' });
  const before = f.snapshot().forager;
  f.keyDown('ArrowLeft');
  f.step(60); // 64 px: one tile to the mouth, one across the border
  const after = f.snapshot().forager;
  f.keyUp('ArrowLeft');
  return { before, after };
});
check('the tunnel carries you to the far mouth', tunnel.after.tx === 35 && tunnel.after.ty === 13, `${tunnel.after.tx},${tunnel.after.ty}`);
check('and never stops at the border', tunnel.after.moving === true);

// --- Drifters ---------------------------------------------------------------
const drifters = await run(() => {
  const f = window.__fathom;
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setPredator('lanternjaw', { mode: 'den' });
  f.setPredator('gloamfin', { mode: 'den' });
  f.setPredator('flarefish', { mode: 'den' });
  f.setForager({ tx: 34, ty: 16, dir: 'right' });
  const counts = [];
  for (let i = 0; i < 4; i++) {
    f.step(120 * 26);
    counts.push(f.snapshot().drifters.length);
  }
  // A posed drifter drifts under the real drifter code.
  f.spawnDrifter({ tx: 8, ty: 7 });
  const start = f.snapshot().drifters.at(-1);
  f.step(120);
  const moved = f.snapshot().drifters.at(-1);
  const dist = Math.hypot(start.x - moved.x, start.y - moved.y);
  return { counts, dist };
});
check('drifters spawn on a 25 s cadence', drifters.counts[0] === 1 && drifters.counts[1] === 2, JSON.stringify(drifters.counts));
check('and never exceed two', drifters.counts.every((n) => n <= 2), JSON.stringify(drifters.counts));
check('a drifter drifts at 64 px/s', drifters.dist > 40 && drifters.dist <= 64.5, drifters.dist.toFixed(1));

// --- Brightness: hold then halve every 0.9 s -------------------------------
const bright = await run(() => {
  const f = window.__fathom;
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setCreatureAI(false);
  f.setBrightness(1);
  const at0 = f.snapshot().brightness;
  f.step(120); // the 1.0 s hold
  const held = f.snapshot().brightness;
  f.step(Math.round(120 * 0.9));
  const halved = f.snapshot().brightness;
  return { at0, held, halved };
});
check('brightness holds for 1 s', bright.held === 1, String(bright.held));
check('then halves every 0.9 s', Math.abs(bright.halved - 0.5) < 0.01, bright.halved.toFixed(4));

// --- Light travels straight; sound bends -----------------------------------
const sensing = await run(() => {
  const f = window.__fathom;
  f.reset({ seed: 2 });
  f.startDive();
  f.beginPlay();
  f.setCreatureAI(false);
  f.setForager({ tx: 8, ty: 7, dir: 'left' });
  f.setBrightness(1);
  const vis = f.snapshot().visibility;
  // (8,4) is straight up behind rock — three tiles away but never in line of sight.
  const behindWall = vis[4][10];
  const alongCorridor = vis[7][5];
  return { behindWall, alongCorridor };
});
check('light never reaches around the rock', sensing.behindWall === 'u', sensing.behindWall);
check('but lights the corridor it is in', sensing.alongCorridor === 'l', sensing.alongCorridor);

await browser.close();
server.close();
console.log(process.exitCode ? '\nBEHAVIOUR FAILED' : '\nbehaviour passed');
