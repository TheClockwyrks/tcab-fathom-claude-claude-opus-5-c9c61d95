import { TICK } from './core/constants';
import { Game } from './core/game';
import { Renderer } from './render/renderer';
import { loadSheets } from './render/sprites';
import { Audio } from './audio';
import { installDebugApi } from './debug-api';

const GAME_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'Enter',
  'NumpadEnter',
  'Escape',
  'KeyP',
  'KeyM',
  'Backquote',
]);

async function boot(): Promise<void> {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  const bootLabel = document.getElementById('boot');

  const sheets = await loadSheets();
  const game = new Game(1);
  // Human play advances itself; the debug API is what turns manual stepping on.
  game.autoStep = true;

  const renderer = new Renderer(canvas, sheets);
  const audio = new Audio();
  installDebugApi(game);

  bootLabel?.remove();
  canvas.focus();

  const resize = () => renderer.resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();

  window.addEventListener(
    'keydown',
    (event) => {
      if (event.repeat) return;
      if (!GAME_KEYS.has(event.code)) return;
      event.preventDefault();
      audio.unlock();
      game.keyDown(event.code);
    },
    { passive: false },
  );
  window.addEventListener('keyup', (event) => {
    if (!GAME_KEYS.has(event.code)) return;
    event.preventDefault();
    game.keyUp(event.code);
  });
  window.addEventListener('blur', () => {
    for (const code of [...game.held]) game.keyUp(code);
  });
  canvas.addEventListener('pointerdown', () => {
    audio.unlock();
    canvas.focus();
  });

  let last = performance.now();
  let accumulator = 0;

  const frame = (now: number) => {
    const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
    last = now;

    if (game.autoStep) {
      accumulator += dt;
      let budget = 60;
      while (accumulator >= TICK && budget-- > 0) {
        game.step(1);
        accumulator -= TICK;
      }
      if (accumulator > TICK) accumulator = 0;
    } else {
      accumulator = 0;
    }

    if (game.events.length) {
      for (const cue of game.events) audio.play(cue, game.muted);
      game.events.length = 0;
    }

    renderer.draw(game, dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void boot();
