// Produces the proof-of-implementation artefacts required by specs/proof.md,
// captured from the production build served over HTTP in the project's own
// headless Chromium. Nothing is hand-edited: each capture poses a state through
// window.__fathom and then records the real, running game.
//
//   proof/title.png       the title menu on load
//   proof/gameplay.png    a live in-maze frame mid-dark
//   proof/game-over.png   the game-over screen after a finished game
//   proof/sonar.webm      a pulse bending around a corner and marking a predator
//   proof/hunt.webm       a predator finding, chasing, and losing the forager
import { chromium } from 'playwright';
import { mkdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { serve } from './serve.mjs';

const OUT = 'proof';
const TMP = '.proof-video';
const SIZE = { width: 1280, height: 720 };

await mkdir(OUT, { recursive: true });
await rm(TMP, { recursive: true, force: true });

const { server, url } = await serve({ root: 'dist' });
const browser = await chromium.launch({ args: ['--no-sandbox'] });

async function openPage(context) {
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__fathom, null, { timeout: 20000 });
  return page;
}

// --- Screenshots -------------------------------------------------------------
{
  const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1 });
  const page = await openPage(context);

  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, 'title.png') });
  console.log('proof/title.png');

  // A live frame mid-dive: a grazed trail of remembered corridor behind, the lit
  // pocket around the forager, a pulse still travelling, and a hunter in the light.
  await page.evaluate(() => {
    const f = window.__fathom;
    f.reset({ seed: 12 });
    f.startDive();
    f.beginPlay();
    f.setCreatureAI(false);
    f.setForager({ tx: 2, ty: 7, dir: 'right' });
    f.keyDown('ArrowRight');
    f.step(120 * 2);
    f.keyUp('ArrowRight');
    f.setPredator('gloamfin', { tx: 12, ty: 7, dir: 'left', mode: 'wander' });
    f.setPredator('lanternjaw', { tx: 4, ty: 4, dir: 'left', mode: 'wander' });
    f.setPredator('flarefish', { mode: 'den' });
    f.spawnDrifter({ tx: 13, ty: 4 });
    f.clearCooldowns();
    f.press('Space');
    f.step(34);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, 'gameplay.png') });
  console.log('proof/gameplay.png');

  // A finished game: graze a maze, clear it, descend, then lose all three lives.
  await page.evaluate(() => {
    const f = window.__fathom;
    f.reset({ seed: 12 });
    f.startDive();
    f.beginPlay();
    f.setCreatureAI(false);
    f.setForager({ tx: 2, ty: 7, dir: 'right' });
    f.keyDown('ArrowRight');
    f.step(120 * 3);
    f.keyUp('ArrowRight');
    f.setForager({ tx: 8, ty: 7, dir: 'right' });
    f.poseLastPlankton();
    f.keyDown('ArrowRight');
    f.step(60);
    f.keyUp('ArrowRight');
    f.step(120 * 3); // the DEPTH 1 CLEARED interstitial, then the descent
    for (let life = 0; life < 3; life++) {
      f.beginPlay();
      const s = f.snapshot();
      f.setPredator('gloamfin', { tx: s.forager.tx, ty: s.forager.ty, mode: 'wander' });
      f.step(3);
    }
  });
  const over = await page.evaluate(() => window.__fathom.snapshot());
  if (over.screen !== 'gameover') throw new Error(`expected gameover, got ${over.screen}`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, 'game-over.png') });
  console.log(`proof/game-over.png (score ${over.score}, depth ${over.depth})`);

  await context.close();
}

// --- Clips -------------------------------------------------------------------
async function record(name, scenario) {
  const dir = join(TMP, name);
  const context = await browser.newContext({
    viewport: SIZE,
    deviceScaleFactor: 1,
    recordVideo: { dir, size: SIZE },
  });
  // Warm the HTTP cache on a throwaway page so the recorded one opens straight
  // into the game rather than spending the first seconds of the clip loading.
  const warmup = await openPage(context);
  await warmup.close();

  const page = await openPage(context);
  const videoPath = await page.video().path();
  await scenario(page);
  await context.close();
  await rename(videoPath, join(OUT, `${name}.webm`));
  console.log(`proof/${name}.webm`);
}

// Sonar: the wavefront floods down the corridor and round the bend, reaching near
// tiles before far ones, and marks a Flarefish your own light never touches.
await record('sonar', async (page) => {
  await page.evaluate(() => {
    const f = window.__fathom;
    f.reset({ seed: 5 });
    f.startDive();
    f.beginPlay();
    f.setCreatureAI(false);
    f.setForager({ tx: 4, ty: 4, dir: 'down' });
    f.setBrightness(0);
    f.setPredator('lanternjaw', { mode: 'den' });
    f.setPredator('gloamfin', { mode: 'den' });
    // Around the bend: four tiles along row 7, out of the 96 px light pocket and
    // behind rock, so only a pulse that follows the corridors can find it.
    f.setPredator('flarefish', { tx: 8, ty: 7, dir: 'left', mode: 'wander' });
    f.clearCooldowns();
    f.setAutoStep(true);
  });
  await page.waitForTimeout(700);
  await page.evaluate(() => window.__fathom.press('Space'));
  await page.waitForTimeout(2800);
  await page.evaluate(() => window.__fathom.setAutoStep(false));
  await page.waitForTimeout(200);
});

// Hunt: a bright forager pulls a Lanternjaw out of the dark — its jaws show under
// the same amber bulb — then a reverse and an ink cloud blind it back to drifting.
await record('hunt', async (page) => {
  await page.evaluate(() => {
    const f = window.__fathom;
    f.reset({ seed: 5 });
    f.startDive();
    f.beginPlay();
    f.setForager({ tx: 2, ty: 7, dir: 'right' });
    f.setBrightness(1);
    f.setPredator('gloamfin', { mode: 'den' });
    f.setPredator('flarefish', { mode: 'den' });
    f.setPredator('lanternjaw', { tx: 13, ty: 7, dir: 'left', mode: 'wander' });
    f.clearCooldowns();
    f.setAutoStep(true);
    f.keyDown('ArrowRight');
  });
  await page.waitForTimeout(1250);
  await page.evaluate(() => {
    const f = window.__fathom;
    f.keyUp('ArrowRight');
    f.keyDown('ArrowLeft');
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__fathom.press('ShiftLeft'));
  await page.waitForTimeout(2400);
  await page.evaluate(() => {
    window.__fathom.keyUp('ArrowLeft');
    window.__fathom.setAutoStep(false);
  });
  await page.waitForTimeout(200);
});

await browser.close();
server.close();
await rm(TMP, { recursive: true, force: true });
console.log('\nproof captured');
