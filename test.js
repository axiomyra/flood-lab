// node test.js (the six full storms run side by side and take a few seconds)
const assert = require('assert'), { Worker, isMainThread, workerData, parentPort } = require('worker_threads'), F = require('./flood-lab.js');
const flat = (N = 32, z = () => 10) => { const bed = new Float32Array(N * N); for (let i = 0; i < N * N; i++) bed[i] = z(i % N, Math.floor(i / N)); return { N, dx: 5, bed, river: new Float32Array(N).fill(16), houses: [], trees: [] }; };
const balance = s => s.volume() / (s.start + s.added - s.left);

if (!isMainThread) {
  const s = new F.Sim(F.valley(), workerData.storm); if (workerData.wall) F.exampleWall(s.world).forEach((p, i, a) => i && s.build(...a[i - 1], ...p));
  while (!s.done) { s.step(); } const wet = s.world.houses.map((h, i) => [!!h.left, s.worst[i] >= F.DEEP]);
  parentPort.postMessage({ ...workerData, flooded: s.flooded, across: wet.filter(w => w[0] && w[1]).length, balance: balance(s), bad: s.h.some(v => !(v >= 0)), metres: s.wallMetres });
} else (async () => {
  let n = 0; const ok = (name, f) => { f(); n++; console.log('ok  ' + name); };
  ok('still water in a bowl stays still', () => { const s = new F.Sim(flat(32, (x, y) => ((x - 16) ** 2 + (y - 16) ** 2) * 0.05)); s.h.forEach((_, i) => { s.h[i] = Math.max(0, 5 - s.z[i]); }); s.inflow = () => 0; s.raining = () => 0; const a = Float32Array.from(s.h); for (let k = 0; k < 300; k++) s.step(); assert(s.h.every((v, i) => Math.abs(v - a[i]) < 1e-4)); });
  ok('water runs downhill, not up', () => { const s = new F.Sim(flat(32, (x) => 10 + x * 0.1)); s.h.fill(0); s.inflow = () => 0; s.raining = () => 0; s.h[16 * 32 + 16] = 1; for (let k = 0; k < 60; k++) s.step(); let low = 0, high = 0; s.h.forEach((v, i) => { if (i % 32 < 16) low += v; if (i % 32 > 16) high += v; }); assert(low > high * 10); });
  ok('a wall holds water back, a gap lets it through', () => { const run = gap => { const s = new F.Sim(flat()); s.h.fill(0); s.inflow = () => 0; s.raining = () => 0; s.build(16, 0, 16, 31); if (gap) s.build(16, 16, 16, 16, false); for (let y = 0; y < 32; y++) for (let x = 0; x < 16; x++) s.h[y * 32 + x] = 1; let far = 0; for (let k = 0; k < 40; k++) s.step(); s.h.forEach((v, i) => { if (i % 32 > 16) far += v; }); return far; }; assert.strictEqual(run(false), 0); assert(run(true) > 1); });
  ok('a diagonal wall does not leak', () => { const s = new F.Sim(flat()); s.h.fill(0); s.inflow = () => 0; s.raining = () => 0; s.build(0, 31, 31, 0); for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (x + y < 31) s.h[y * 32 + x] = 1; for (let k = 0; k < 40; k++) s.step(); assert(s.h.every((v, i) => (i % 32) + Math.floor(i / 32) <= 31 || v === 0)); });
  ok('walls: limit, homes, edges, removing and wrong input', () => {
    const w = F.valley(), s = new F.Sim(w), h = w.houses[0]; assert.strictEqual(s.build(0, 5, 100, 5, true, 10), 10); assert.strictEqual(s.wallMetres, 50); assert.strictEqual(s.build(h.x, h.y, h.x, h.y), 0);
    assert.strictEqual(s.build(-20, -20, -5, -5), 0); assert.strictEqual(s.build(NaN, 0, 5, 5), 0); assert.strictEqual(s.build(undefined, 0, 5, 5), 0); s.build(0, 5, 100, 5, false); assert.strictEqual(s.wallMetres, 0); assert(s.z.every((v, i) => v === w.bed[i])); s.build(3, 3, 9, 9); s.clearWalls(); assert.strictEqual(s.wallMetres, 0);
    assert.throws(() => s.setStorm('hurricane'), /Unknown storm/);
  });
  ok('building in water during a storm keeps the water sums right', () => { const s = new F.Sim(); s.run(200); s.build(30, 60, 70, 60); s.run(100); assert(Math.abs(balance(s) - 1) < 1e-3); });
  ok('the valley has 40 separate homes on dry land', () => { const w = F.valley(); assert.strictEqual(w.houses.length, 40); assert.strictEqual(new Set(w.houses.map(h => h.x + ',' + h.y)).size, 40); const s = new F.Sim(w); assert(w.houses.every(h => s.h[h.y * w.N + h.x] === 0)); });
  const jobs = Object.keys(F.STORMS).flatMap(storm => [0, 1].map(wall => ({ storm, wall }))), R = await Promise.all(jobs.map(j => new Promise((y, no) => new Worker(__filename, { workerData: j }).on('message', y).on('error', no))));
  const get = (s, w) => R.find(r => r.storm === s && r.wall === w);
  ok('no water appears or disappears in any full storm', () => R.forEach(r => { assert(Math.abs(r.balance - 1) < 1e-3, JSON.stringify(r)); assert(!r.bad); }));
  ok('the "without a wall" numbers on the page are the real ones', () => Object.keys(F.STORMS).forEach(s => assert.strictEqual(get(s, 0).flooded, F.NO_WALL[s])));
  ok('bigger storms flood more homes', () => assert(get('heavy', 0).flooded < get('severe', 0).flooded && get('severe', 0).flooded < get('extreme', 0).flooded));
  ok('the example wall fits the limit and helps in every storm', () => Object.keys(F.STORMS).forEach(s => { assert(get(s, 1).metres <= F.WALL_LIMIT); assert(get(s, 1).flooded < get(s, 0).flooded); }));
  ok('the same storm twice gives the same answer', () => { const a = new F.Sim(), b = new F.Sim(); a.run(150); for (let k = 0; k < 15; k++) b.run(a.time / 15 - 0.6); while (b.time < a.time) b.step(); assert.strictEqual(a.time, b.time); assert.deepStrictEqual(a.h, b.h); });
  R.forEach(r => console.log(`    ${r.storm}, ${r.wall ? 'example wall' : 'no wall'}: ${r.flooded} of 40 flooded, ${r.across} of them across the river`)); console.log(`\nAll ${n} checks passed.`);
})().catch(e => { console.error(e); process.exit(1); });
