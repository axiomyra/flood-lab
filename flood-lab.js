/* Flood Lab: a small flood simulator. MIT licence, Axiomyra.
   Water moves between neighbouring squares using the local inertial form of the shallow water equations
   (the approach described by Bates, Horritt and Fewtrell, 2010), with Manning friction. Units: metres and seconds. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.FloodLab = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const G = 9.81, WALL = 3, DEEP = 0.3, SLOPE = 0.005, BANK = 1.5; // gravity, wall height, water depth that counts as a flooded house, valley slope, river depth
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const STORMS = { heavy: { name: 'Heavy', peak: 200, rain: 50 }, severe: { name: 'Severe', peak: 265, rain: 90 }, extreme: { name: 'Extreme', peak: 340, rain: 140 } }; // river peak m3/s, rain mm an hour
  const STORM_TIME = 1500, TOTAL_TIME = 1800; // the storm lasts 25 minutes, then 5 more to watch

  function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
  function noise(x, y) { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; }

  // The made-up valley: a river runs from the far edge (y = 0) to the near edge, with a town on its right bank.
  function valley(N = 128, dx = 5) {
    const bed = new Float32Array(N * N), river = new Float32Array(N), houses = [], trees = [], k = 128 / N;
    for (let y = 0; y < N; y++) river[y] = (47 + 7 * Math.sin(y * k * 0.052 + 0.5) + 2.5 * Math.sin(y * k * 0.12)) / k;
    const edge = (x, y) => { const d = (x - river[y]) * k, side = d < 0 ? 17 + 4 * Math.sin(y * k * 0.07 + 2) : 45 + 5 * Math.sin(y * k * 0.06 + 1); return [Math.abs(d), side]; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const [d, side] = edge(x, y), u = x * k, v = y * k, over = Math.max(0, d - side);
      let z = 3 + (N - 1 - y) * dx * SLOPE + d * 0.018 + (noise(u * 0.16, v * 0.16) - 0.5) * 0.35;
      z += 66 * (1 - Math.exp(-Math.pow(over / 25, 1.5))) * (0.62 + 0.75 * noise(u * 0.055 + 9, v * 0.055 + 3)) + Math.min(1, over / 12) * 7 * (noise(u * 0.17, v * 0.17 + 40) - 0.4);
      z -= BANK * Math.exp(-Math.pow(d / 3.1, 4));
      bed[y * N + x] = z;
    }
    const near = (list, x, y, r) => list.some(h => Math.hypot(h.x - x, h.y - y) < r);
    for (let n = 0; n < 4000 && houses.length < 40; n++) {
      const x = Math.round(hash(n, 1) * (N - 1)), y = Math.round((34 + hash(n, 2) * 62) / k); if (y > N - 1) continue;
      const [d, side] = edge(x, y), right = x > river[y];
      if (d < 7 || d > side - 3 || near(houses, x, y, 5.6 / k) || (!right && houses.filter(h => h.left).length >= 6)) continue;
      houses.push({ x, y, left: !right, turn: (hash(n, 3) - 0.5) * 0.7 + (hash(n, 4) > 0.5 ? Math.PI / 2 : 0), size: 0.85 + hash(n, 5) * 0.35 });
    }
    for (let n = 0; n < 9000 && trees.length < 420; n++) {
      const x = hash(n, 11) * (N - 3) + 1, y = hash(n, 12) * (N - 3) + 1, [d, side] = edge(Math.round(x), Math.round(y)), hill = d > side + 2;
      if (d < 6 || near(houses, x, y, 5) || (!hill && hash(n, 13) > 0.1) || (hill && noise(x * 0.13, y * 0.13 + 70) < 0.5)) continue;
      trees.push({ x, y, size: 0.7 + hash(n, 14) * 0.7 });
    }
    return { N, dx, bed, river, houses, trees };
  }

  // One possible answer: from the hill above the town to the river, then along the bank. Points are [x, y].
  function exampleWall(w) { const k = 128 / w.N, at = (y, d) => [Math.round(w.river[Math.round(y / k)] + d / k), Math.round(y / k)], p = [at(25, 47), at(29, 7)]; for (let y = 35; y <= 101; y += 6) p.push(at(y, 5)); return p; }

  class Sim {
    constructor(world = valley(), storm = 'severe') {
      const n = world.N * world.N; this.world = world; this.N = world.N; this.dx = world.dx; this.wall = new Uint8Array(n); this.z = Float32Array.from(world.bed);
      this.h = new Float32Array(n); this.qx = new Float32Array(n); this.qy = new Float32Array(n); this.out = new Float32Array(n); this.keep = new Float32Array(n);
      this.house = new Set(world.houses.map(h => h.y * this.N + h.x)); this.setStorm(storm); this.reset();
    }
    setStorm(name) { if (!STORMS[name]) throw new Error('Unknown storm: ' + name); this.storm = name; }
    // Water back to a calm river. Walls stay.
    reset() {
      const { N, world: w } = this; this.h.fill(0); this.qx.fill(0); this.qy.fill(0); this.time = 0; this.worst = w.houses.map(() => 0); this.added = 0; this.left = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (!this.wall[i]) this.h[i] = Math.max(0, 0.55 - BANK * (1 - Math.exp(-Math.pow((x - w.river[y]) * 128 / N / 3.1, 4)))); }
      this.start = this.volume();
    }
    volume() { let s = 0; for (const v of this.h) s += v; return s * this.dx * this.dx; }
    // River flow in m3/s: rises quickly to the peak, then falls slowly.
    inflow(t = this.time) { const p = STORMS[this.storm].peak, k = clamp(t / STORM_TIME, 0, 1), r = k < 0.35 ? k / 0.35 : 1 - (k - 0.35) / 0.65; return 6 + (p - 6) * r * r * (3 - 2 * r); }
    raining(t = this.time) { return clamp(t / 60, 0, 1) * clamp((STORM_TIME * 0.8 - t) / 200, 0, 1); }

    // Adds or removes a straight piece of wall between two squares. Returns how many squares changed.
    build(x0, y0, x1, y1, on = true, limit = Infinity) {
      const { N } = this; let n = 0, x = Math.round(x0), y = Math.round(y0); const X = Math.round(x1), Y = Math.round(y1);
      if (![x, y, X, Y].every(Number.isFinite)) return 0;
      const dx = Math.abs(X - x), dy = Math.abs(Y - y), sx = x < X ? 1 : -1, sy = y < Y ? 1 : -1; let e = dx - dy;
      for (;;) {
        const i = y * N + x;
        if (x >= 0 && y >= 0 && x < N && y < N && !!this.wall[i] !== on && !this.house.has(i) && (!on || n < limit)) { this.wall[i] = on ? 1 : 0; this.z[i] = this.world.bed[i] + (on ? WALL : 0); if (on) { this.start -= this.h[i] * this.dx * this.dx; this.h[i] = 0; } n++; }
        if (x === X && y === Y) return n;
        const q = 2 * e; if (q > -dy) { e -= dy; x += sx; } if (q < dx) { e += dx; y += sy; }
      }
    }
    clearWalls() { this.wall.fill(0); this.z.set(this.world.bed); }
    get wallMetres() { let n = 0; for (const w of this.wall) n += w; return n * this.dx; }

    // One time step. The step length follows the deepest water, so that the sums stay stable.
    step(max = 1) {
      const { N, dx, z, h, qx, qy, out, keep } = this, n = N * N; let hm = 0.05; for (let i = 0; i < n; i++) if (h[i] > hm) hm = h[i];
      const dt = Math.min(max, 0.6 * dx / Math.sqrt(G * hm)), nn = 0.035 * 0.035, r = dt / dx;
      const flow = (q, a, b) => { // flow per metre of width from square a to square b
        const sa = z[a] + h[a], sb = z[b] + h[b], d = Math.max(sa, sb) - Math.max(z[a], z[b]); if (d < 0.002) return 0;
        const c = Math.cbrt(d), v = (q - G * d * dt * (sb - sa) / dx) / (1 + G * dt * nn * Math.abs(q) / (d * d * c)), top = d * Math.sqrt(G * d); return clamp(v, -top, top);
      };
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; qx[i] = x < N - 1 ? flow(qx[i], i, i + 1) : 0; if (y < N - 1) qy[i] = flow(qy[i], i, i + N); else qy[i] = h[i] > 0.002 ? Math.min(Math.cbrt(h[i] ** 5) * Math.sqrt(SLOPE) / 0.035, h[i] * Math.sqrt(G * h[i])) : 0; }
      // never take more water from a square than it holds
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; out[i] = (Math.max(0, qx[i]) + Math.max(0, qy[i]) + (x ? Math.max(0, -qx[i - 1]) : 0) + (y ? Math.max(0, -qy[i - N]) : 0)) * r; }
      for (let i = 0; i < n; i++) keep[i] = out[i] > h[i] ? h[i] / out[i] : 1;
      for (let i = 0; i < n; i++) { if (qx[i]) qx[i] *= qx[i] > 0 ? keep[i] : keep[i + 1]; if (qy[i]) qy[i] *= qy[i] > 0 ? keep[i] : keep[i + N]; }
      const rain = STORMS[this.storm].rain / 3.6e6 * this.raining() * dt;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; h[i] = Math.max(0, h[i] + ((x ? qx[i - 1] : 0) - qx[i] + (y ? qy[i - N] : 0) - qy[i]) * r + rain); }
      for (let x = 0; x < N; x++) this.left += qy[(N - 1) * N + x] * dt * dx;
      this.added += rain * n * dx * dx;
      // the river enters at the far edge
      const c = Math.round(this.world.river[0]), q = this.inflow() * dt; for (let k = -2; k <= 2; k++) h[c + k] += q / 5 / (dx * dx); this.added += q;
      this.time += dt; this.world.houses.forEach((o, k) => { const v = h[o.y * N + o.x]; if (v > this.worst[k]) this.worst[k] = v; });
      return dt;
    }
    // Whole steps only, so the same storm always gives the same answer however often you look at it.
    run(seconds) { const end = Math.min(TOTAL_TIME, this.time + seconds); while (this.time < end) this.step(); return this; }
    get flooded() { return this.worst.filter(v => v >= DEEP).length; }
    get done() { return this.time >= TOTAL_TIME; }
  }

  return { Sim, valley, exampleWall, STORMS, STORM_TIME, TOTAL_TIME, WALL, DEEP, WALL_LIMIT: 600, NO_WALL: { heavy: 10, severe: 23, extreme: 28 } };
});
