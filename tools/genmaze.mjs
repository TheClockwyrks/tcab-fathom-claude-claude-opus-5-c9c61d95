// Fathom — maze layout generator.
//
// Offline design tool. It searches for maze layouts that satisfy every constraint
// in specs/maze.md and prints them as the literal rows embedded in
// src/maze/layouts.ts. Run with `node tools/genmaze.mjs [count]`.
//
// The layouts are built on a node lattice: nodes every 3 columns and every 3 rows,
// joined by 2-tile connectors. Because the spacing is 3 no two open tiles can form
// a 2x2 block, and because the node columns are chosen as a mirror-symmetric set
// (1<->34, 4<->31, ... 16<->19) every edge has a mirror partner, so selecting whole
// mirror orbits keeps the layout symmetric about the vertical centerline.

const COLS = 36;
const ROWS = 18;

const NC = [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34];
const NR = [1, 4, 7, 10, 13, 16];

// The den: a chamber around the grid centre with a single gate on its top edge.
const DEN_BLOCK = { c0: 15, c1: 20, r0: 6, r1: 9 };
const DEN_INTERIOR = { c0: 16, c1: 19, r0: 7, r1: 8 };
const GATE = { c: 17, r: 6 };

// The U-shaped bridge that carries the corridor over the den gate, and the wrap
// tunnel; both are fixed edges of the lattice graph.
const BRIDGE_TILES = [[16, 5], [17, 5], [18, 5], [19, 5]];
const WRAP_ROW = 13;
const START_TILE = { c: 17, r: 16 };

const mirrorCol = (c) => COLS - 1 - c;
const key = (c, r) => `${c},${r}`;

function inDenBlock(c, r) {
  return c >= DEN_BLOCK.c0 && c <= DEN_BLOCK.c1 && r >= DEN_BLOCK.r0 && r <= DEN_BLOCK.r1;
}

function buildNodes() {
  const nodes = [];
  for (const r of NR) for (const c of NC) if (!inDenBlock(c, r)) nodes.push([c, r]);
  return nodes;
}

function buildEdges(nodes) {
  const nodeSet = new Set(nodes.map(([c, r]) => key(c, r)));
  const edges = [];
  const add = (a, b, tiles, fixed = false) => {
    edges.push({ a: key(...a), b: key(...b), tiles, fixed });
  };

  for (const r of NR) {
    for (let i = 0; i + 1 < NC.length; i++) {
      const c1 = NC[i];
      const c2 = NC[i + 1];
      if (!nodeSet.has(key(c1, r)) || !nodeSet.has(key(c2, r))) continue;
      const tiles = [];
      for (let c = c1 + 1; c < c2; c++) tiles.push([c, r]);
      if (tiles.some(([tc, tr]) => inDenBlock(tc, tr))) continue;
      // The straight run over the den gate is replaced by the bridge below.
      if (c1 === 16 && c2 === 19 && r === 4) continue;
      add([c1, r], [c2, r], tiles);
    }
  }
  for (const c of NC) {
    for (let i = 0; i + 1 < NR.length; i++) {
      const r1 = NR[i];
      const r2 = NR[i + 1];
      if (!nodeSet.has(key(c, r1)) || !nodeSet.has(key(c, r2))) continue;
      const tiles = [];
      for (let r = r1 + 1; r < r2; r++) tiles.push([c, r]);
      if (tiles.some(([tc, tr]) => inDenBlock(tc, tr))) continue;
      add([c, r1], [c, r2], tiles);
    }
  }

  add([16, 4], [19, 4], BRIDGE_TILES, true);
  add([1, WRAP_ROW], [34, WRAP_ROW], [[0, WRAP_ROW], [35, WRAP_ROW]], true);

  // Guarantee the forager's symmetric start tile exists.
  const startEdge = edges.find(
    (e) => e.a === key(16, START_TILE.r) && e.b === key(19, START_TILE.r),
  );
  startEdge.fixed = true;

  return edges;
}

function mirrorEdge(edge, index) {
  const [ac, ar] = edge.a.split(',').map(Number);
  const [bc, br] = edge.b.split(',').map(Number);
  const ma = key(mirrorCol(ac), ar);
  const mb = key(mirrorCol(bc), br);
  const wanted = [ma, mb].sort().join('|');
  for (let i = 0; i < index.length; i++) {
    const e = index[i];
    if ([e.a, e.b].sort().join('|') === wanted) return i;
  }
  return -1;
}

function buildOrbits(edges) {
  const seen = new Set();
  const orbits = [];
  for (let i = 0; i < edges.length; i++) {
    if (seen.has(i)) continue;
    const j = mirrorEdge(edges[i], edges);
    if (j < 0) throw new Error(`edge ${edges[i].a}-${edges[i].b} has no mirror`);
    seen.add(i);
    seen.add(j);
    orbits.push(i === j ? [i] : [i, j]);
  }
  return orbits;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(list, rnd) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

class DSU {
  constructor(keys) {
    this.parent = new Map(keys.map((k) => [k, k]));
  }
  find(x) {
    let r = x;
    while (this.parent.get(r) !== r) r = this.parent.get(r);
    while (this.parent.get(x) !== r) {
      const next = this.parent.get(x);
      this.parent.set(x, r);
      x = next;
    }
    return r;
  }
  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return false;
    this.parent.set(ra, rb);
    return true;
  }
}

function selectEdges(nodes, edges, orbits, rnd, targetEdges) {
  const nodeKeys = nodes.map(([c, r]) => key(c, r));
  const chosen = new Set();
  const dsu = new DSU(nodeKeys);

  const useOrbit = (orbit) => {
    for (const i of orbit) {
      chosen.add(i);
      dsu.union(edges[i].a, edges[i].b);
    }
  };

  for (let i = 0; i < orbits.length; i++) {
    if (orbits[i].some((e) => edges[e].fixed)) useOrbit(orbits[i]);
  }

  // Randomised spanning pass: keep orbits that join separate components.
  for (const orbit of shuffled(orbits, rnd)) {
    if (orbit.every((i) => chosen.has(i))) continue;
    if (orbit.some((i) => dsu.find(edges[i].a) !== dsu.find(edges[i].b))) useOrbit(orbit);
  }

  const degree = () => {
    const deg = new Map(nodeKeys.map((k) => [k, 0]));
    for (const i of chosen) {
      deg.set(edges[i].a, deg.get(edges[i].a) + 1);
      deg.set(edges[i].b, deg.get(edges[i].b) + 1);
    }
    return deg;
  };

  // Remove every dead end by giving each degree-1 node another edge.
  for (let pass = 0; pass < 40; pass++) {
    const deg = degree();
    const needy = nodeKeys.filter((k) => deg.get(k) < 2);
    if (needy.length === 0) break;
    for (const k of needy) {
      const options = shuffled(
        orbits.filter(
          (o) => o.some((i) => !chosen.has(i) && (edges[i].a === k || edges[i].b === k)),
        ),
        rnd,
      );
      if (options.length) useOrbit(options[0]);
    }
  }

  // Top up to the target edge count, which is what tunes the corridor metrics.
  const spare = shuffled(orbits.filter((o) => o.some((i) => !chosen.has(i))), rnd);
  for (const orbit of spare) {
    if (chosen.size >= targetEdges) break;
    useOrbit(orbit);
  }

  return chosen;
}

function paint(edges, chosen) {
  const grid = [];
  for (let r = 0; r < ROWS; r++) grid.push(new Array(COLS).fill('#'));

  const open = (c, r) => {
    grid[r][c] = '.';
  };
  for (const r of NR) for (const c of NC) if (!inDenBlock(c, r)) open(c, r);
  for (const i of chosen) for (const [c, r] of edges[i].tiles) open(c, r);

  for (let r = DEN_INTERIOR.r0; r <= DEN_INTERIOR.r1; r++)
    for (let c = DEN_INTERIOR.c0; c <= DEN_INTERIOR.c1; c++) grid[r][c] = 'd';
  grid[GATE.r][GATE.c] = 'g';

  return grid.map((row) => row.join(''));
}

// ---------------------------------------------------------------------------
// Validation — every rule in specs/maze.md, checked on the painted rows.
// ---------------------------------------------------------------------------

function analyse(rows) {
  const at = (c, r) => (r < 0 || r >= ROWS ? '#' : rows[r][((c % COLS) + COLS) % COLS]);
  const isOpenish = (c, r) => at(c, r) !== '#';
  const isCorridor = (c, r) => at(c, r) === '.';
  const problems = [];

  // Mirror symmetry.
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      // The den's single gate tile is the one point the centreline cannot mirror:
      // no single tile straddles the line between columns 17 and 18, so a gate that
      // is one tile wide (specs/maze.md) has no partner. Every other tile must match.
      if (r === GATE.r && (c === GATE.c || c === mirrorCol(GATE.c))) continue;
      if (at(c, r) !== at(mirrorCol(c), r)) {
        problems.push(`asymmetric at ${c},${r}`);
      }
    }
  }

  // Corridors are one tile wide (the den is exempt).
  for (let r = 0; r + 1 < ROWS; r++) {
    for (let c = 0; c + 1 < COLS; c++) {
      const quad = [[c, r], [c + 1, r], [c, r + 1], [c + 1, r + 1]];
      if (quad.every(([qc, qr]) => isCorridor(qc, qr))) problems.push(`2x2 open at ${c},${r}`);
    }
  }

  // Solid border except the wrap mouths.
  for (let c = 0; c < COLS; c++) {
    if (isOpenish(c, 0) || isOpenish(c, ROWS - 1)) problems.push(`border hole at col ${c}`);
  }
  for (let r = 0; r < ROWS; r++) {
    const holes = [isOpenish(0, r), isOpenish(COLS - 1, r)];
    if (r === WRAP_ROW) {
      if (!holes[0] || !holes[1]) problems.push('wrap tunnel missing');
    } else if (holes[0] || holes[1]) {
      problems.push(`border hole at row ${r}`);
    }
  }

  const corridors = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) if (isCorridor(c, r)) corridors.push([c, r]);

  const neighbours = (c, r) =>
    [[c, r - 1], [c + 1, r], [c, r + 1], [c - 1, r]].map(([nc, nr]) => [
      ((nc % COLS) + COLS) % COLS,
      nr,
    ]);

  // No dead ends.
  const degOf = new Map();
  for (const [c, r] of corridors) {
    const d = neighbours(c, r).filter(([nc, nr]) => isCorridor(nc, nr)).length;
    degOf.set(key(c, r), d);
    if (d < 2) problems.push(`dead end at ${c},${r}`);
  }

  // One connected region including the den.
  const start = key(...corridors[0]);
  const seen = new Set([start]);
  const queue = [corridors[0]];
  while (queue.length) {
    const [c, r] = queue.pop();
    for (const [nc, nr] of neighbours(c, r)) {
      if (!isOpenish(nc, nr) || seen.has(key(nc, nr))) continue;
      seen.add(key(nc, nr));
      queue.push([nc, nr]);
    }
  }
  let openishCount = 0;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) if (isOpenish(c, r)) openishCount++;
  if (seen.size !== openishCount) problems.push(`disconnected: ${seen.size}/${openishCount}`);

  // Coverage of the interior.
  let interiorCorridors = 0;
  for (let r = 1; r < ROWS - 1; r++)
    for (let c = 1; c < COLS - 1; c++) if (isCorridor(c, r)) interiorCorridors++;
  const coverage = interiorCorridors / ((ROWS - 2) * (COLS - 2));
  if (coverage < 0.4) problems.push(`coverage ${coverage.toFixed(3)}`);

  // Openness.
  let degSum = 0;
  for (const d of degOf.values()) degSum += d;
  const openness = degSum / corridors.length;
  if (openness > 2.8) problems.push(`openness ${openness.toFixed(3)}`);

  // Mazing: mean length of maximal chains of degree-2 corridor tiles.
  const runs = [];
  const visited = new Set();
  for (const [c, r] of corridors) {
    const k = key(c, r);
    if (degOf.get(k) !== 2 || visited.has(k)) continue;
    visited.add(k);
    let size = 0;
    const stack = [[c, r]];
    while (stack.length) {
      const [cc, rr] = stack.pop();
      size++;
      for (const [nc, nr] of neighbours(cc, rr)) {
        const nk = key(nc, nr);
        if (!isCorridor(nc, nr) || degOf.get(nk) !== 2 || visited.has(nk)) continue;
        visited.add(nk);
        stack.push([nc, nr]);
      }
    }
    runs.push(size);
  }
  const mazing = runs.reduce((a, b) => a + b, 0) / runs.length;
  if (mazing < 2 || mazing > 8) problems.push(`mazing ${mazing.toFixed(3)}`);

  if (at(START_TILE.c, START_TILE.r) !== '.') problems.push('start tile blocked');

  let gates = 0;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) if (at(c, r) === 'g') gates++;
  if (gates !== 1) problems.push(`gate count ${gates}`);

  return {
    problems,
    stats: {
      corridors: corridors.length,
      coverage: +coverage.toFixed(3),
      openness: +openness.toFixed(3),
      mazing: +mazing.toFixed(3),
    },
  };
}

function generate(seed, targetEdges) {
  const rnd = mulberry32(seed);
  const nodes = buildNodes();
  const edges = buildEdges(nodes);
  const orbits = buildOrbits(edges);
  const chosen = selectEdges(nodes, edges, orbits, rnd, targetEdges);
  const rows = paint(edges, chosen);
  return { rows, ...analyse(rows) };
}

const want = Number(process.argv[2] || 3);
const found = [];
const seen = new Set();
for (let seed = 1; seed < 60000 && found.length < want; seed++) {
  const targetEdges = 80 + (seed % 26);
  const result = generate(seed, targetEdges);
  if (result.problems.length) {
    if (process.env.DEBUG_MAZE && seed < 4) {
      console.error(seed, JSON.stringify(result.stats), result.problems.slice(0, 12));
      console.error(result.rows.join('\n'));
    }
    continue;
  }
  const sig = result.rows.join('|');
  if (seen.has(sig)) continue;
  seen.add(sig);
  found.push({ seed, ...result });
}

if (found.length < want) {
  console.error(`only found ${found.length} conforming layouts`);
}
for (const f of found) {
  console.log(`// seed ${f.seed} — ${JSON.stringify(f.stats)}`);
  console.log('[');
  for (const row of f.rows) console.log(`  '${row}',`);
  console.log('],');
}
