// Scratch capture helper: renders a few states to /tmp for eyeballing during
// development. The committed proof artefacts are produced by tools/proof.mjs.
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const { server, url } = await serve({ root: 'dist' });
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(() => !!window.__fathom);

const shot = async (name) => {
  await page.waitForTimeout(200);
  await page.screenshot({ path: `/tmp/shot-${name}.png` });
  console.log(name);
};

await shot('title');
await page.evaluate(() => {
  window.__fathom.press('ArrowDown');
  window.__fathom.press('Enter');
});
await shot('howto');

// A lit corridor with every creature on show.
await page.evaluate(() => {
  const f = window.__fathom;
  f.reset({ seed: 7 });
  f.startDive();
  f.beginPlay();
  f.setCreatureAI(false);
  f.setForager({ tx: 8, ty: 7, dir: 'left' });
  f.setBrightness(1);
  f.setPredator('lanternjaw', { tx: 5, ty: 7, dir: 'right', mode: 'chase' });
  f.setPredator('gloamfin', { tx: 11, ty: 7, dir: 'left', mode: 'chase' });
  f.setPredator('flarefish', { tx: 12, ty: 7, dir: 'left', mode: 'wander' });
  f.spawnDrifter({ tx: 3, ty: 7 });
  f.step(6);
});
await shot('creatures');

// A flare bloom, driven by the real Flarefish timer.
await page.evaluate(() => {
  const f = window.__fathom;
  f.reset({ seed: 7 });
  f.startDive();
  f.beginPlay();
  f.setForager({ tx: 30, ty: 7, dir: 'left' });
  f.setPredator('lanternjaw', { mode: 'den' });
  f.setPredator('gloamfin', { mode: 'den' });
  f.setPredator('flarefish', { tx: 8, ty: 7, dir: 'left', mode: 'wander' });
  for (let i = 0; i < 1600; i++) {
    f.step(1);
    const s = f.snapshot();
    const ff = s.predators.find((p) => p.kind === 'flarefish');
    if (ff.flaring) { f.step(24); break; }
  }
});
await shot('flare');

// Debug overlay over live play.
await page.evaluate(() => {
  const f = window.__fathom;
  f.reset({ seed: 7 });
  f.startDive();
  f.beginPlay();
  f.setForager({ tx: 17, ty: 16, dir: 'left' });
  f.clearCooldowns();
  f.press('Space');
  f.step(40);
  f.press('Backquote');
});
await shot('debug');

await page.evaluate(() => {
  window.__fathom.press('Backquote');
  window.__fathom.press('KeyP');
});
await shot('paused');

await page.evaluate(() => {
  const f = window.__fathom;
  f.reset({ seed: 7 });
  f.startDive();
  f.setDepth(2);
  f.beginPlay();
  f.setCreatureAI(false);
  f.setForager({ tx: 17, ty: 16, dir: 'left' });
  for (let i = 0; i < 3; i++) {
    f.beginPlay();
    f.setPredator('gloamfin', { tx: 17, ty: 16, mode: 'wander' });
    f.step(2);
  }
});
await shot('gameover');

await browser.close();
server.close();
