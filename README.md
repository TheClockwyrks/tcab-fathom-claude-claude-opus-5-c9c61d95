# Fathom

**Hunt in the dark.**

Fathom is a bioluminescent deep-sea maze chase that runs entirely in the browser.
You are a small glowing forager threading the flooded corridors of a pitch-dark
trench, grazing drifting plankton while three very different predators hunt you.

The maze begins unseen. You only know what your own light has touched, what a sonar
pulse has revealed, or what a predator's flare has lit — and you only *see* the part
of that remembered map inside a circular window you carry, a window that widens as
you feed. Fathom is as much about controlling what you give off as about outrunning
what is coming for you.

## Install and run

Requires Node.js 18 or newer. No accounts, API keys, or backend of any kind — the
game is a static site and everything it needs is bundled.

```sh
npm ci          # install (uses the committed package-lock.json)
npm run dev     # development server with hot reload
npm run build   # production build into dist/
npm run preview # serve the production build locally
```

`npm run build` writes the complete static site to `dist/`, with `index.html` at its
root. Serving that directory as-is runs the game — from the origin root or from any
sub-path, since every URL the build emits is page-relative.

## Controls

| Action | Keys |
| --- | --- |
| Move | Arrow keys or `W` `A` `S` `D` |
| Sonar pulse | `Space` |
| Ink cloud | `Shift` (either) |
| Pause | `Esc` or `P` |
| Mute | `M` |
| Menus | `Up`/`Down` (or `W`/`S`) move, `Enter`/`Space` confirms, `Esc` goes back |
| Debug overlay | `` ` `` (backtick) |

## How it plays

- **Eat to see, but eating gives you away.** Every plankton brightens you, widening
  both the pocket your light reveals and the window you can see your explored map
  through — and lengthening the range at which the light-hunters find you.
- **Light travels straight; sound bends.** Your glow never reaches around a corner. A
  sonar pulse floods the corridors, revealing them and marking hunters beyond the
  bend — but it is heard.
- **Three hunters, three signals.** The **Lanternjaw** follows your light and hides
  behind an amber bulb drawn exactly like a harmless bonus drifter. The **Gloamfin**
  is eyeless and hunts sound, sweeping the maze with violet pings; every corner it
  turns to follow you costs it speed, and that is your way out. The **Flarefish**
  shows nothing at all until it casts a flare that lights a wide disc straight
  through rock — free reconnaissance, unless you are standing in it.
- **Ink blinds the two that see.** It does nothing to the Gloamfin.
- Clear every plankton to descend. Each deeper maze holds one more hunter (up to two
  of each at `DEPTH 4`) and one tile less sonar range.

## Project layout

```
assets/          the provided sprite sheets (forager, predators, flare, tiles)
src/core/        the deterministic fixed-step simulation (no rendering, no clock)
src/maze/        the maze layouts and grid model
src/render/      Canvas 2D renderer, HUD, screens, debug overlay
src/debug-api.ts the window.__fathom automation surface
tools/           the maze generator and the Playwright check/capture scripts
proof/           proof-of-implementation captures (see specs/proof.md)
```

The simulation runs on a fixed `120 Hz` timestep, decoupled from rendering, reads no
wall-clock time to make progress, and takes all of its randomness from a seeded
generator — so a given seed and a given sequence of calls always reaches the same
state.

## Debugging and automation

The game exposes `window.__fathom` (version `1`), the surface defined in
`specs/instrumentation.md`: `reset`, `step`, `setAutoStep`, `snapshot`, `startDive`,
`beginPlay`, `setDepth`, `setForager`, `setBrightness`, `setPredator`,
`spawnDrifter`, `setCreatureAI`, `poseLastPlankton`, `clearCooldowns`, and the input
injectors `keyDown` / `keyUp` / `press`. `reset()` and `step()` switch the game to
manual stepping, so a scripted scenario advances by exactly the ticks it asks for.

```js
const f = window.__fathom;
f.reset({ seed: 7 });
f.startDive();
f.beginPlay();
f.setForager({ tx: 8, ty: 7, dir: 'left' });
f.setBrightness(1);
f.setPredator('lanternjaw', { tx: 13, ty: 7, dir: 'left', mode: 'wander' });
f.step(120); // one second of real simulation
f.snapshot(); // the whole game state, JSON-serialisable
```

Press `` ` `` in game for the read-only debug overlay showing the same facts live.

## Development scripts

```sh
npm run typecheck   # tsc --noEmit
npm run maze        # regenerate and validate maze layouts (tools/genmaze.mjs)
npm run check       # build checks: the API, determinism, depth scaling, sub-path serving
npm run behaviour   # per-predator behaviour checks against the spec
npm run capture     # scratch screenshots to /tmp for eyeballing the visuals
npm run proof       # regenerate the proof/ screenshots and clips
```

`check`, `behaviour`, `capture` and `proof` drive the built site (`npm run build`
first) in the project's own headless Chromium.

## License and credits

Fathom is an original game: its name, look, sensing model, and predators are its own.
The art under `assets/` ships with the project. Audio is synthesised at runtime with
the Web Audio API — there are no audio files, and the game stays fully playable muted
or if audio cannot start at all.
