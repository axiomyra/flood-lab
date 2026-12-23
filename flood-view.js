/* Draws a Flood Lab valley in 3D with plain WebGL. MIT licence, Axiomyra. Heights are stretched so the land reads clearly. */
(function (root) {
  'use strict';
  const UP = 1.7, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, mix3 = (a, b, k) => a.map((v, i) => mix(v, b[i], clamp(k, 0, 1)));
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const C = { low: hex('#69B77F'), grass: hex('#4A9F7E'), hill: hex('#5A6FB5'), rock: hex('#8F88E0'), snow: hex('#EEEDFE'), bed: hex('#A89A86'), soil: hex('#3C3489'), soil2: hex('#1D1949'), wall: hex('#F4EFE2'), home: hex('#FFF6E6'), roof: hex('#FFCF70'), wet: hex('#FF5A36'), tree: hex('#2C7A66'), tree2: hex('#3B8F78') };
  const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const SUN = norm([-0.62, 0.62, 0.42]);

  const SOLID = [`attribute vec3 p,n,c;uniform mat4 m;varying vec3 vn,vc,vp;void main(){vn=n;vc=c;vp=p;gl_Position=m*vec4(p,1.);}`,
    `precision highp float;varying vec3 vn,vc,vp;uniform vec3 sun;uniform float gloom;void main(){vec3 n=normalize(vn);float d=max(0.,dot(n,sun)),s=.5+.5*n.y;vec3 l=mix(vec3(.42,.38,.72),vec3(.62,.66,.86),s)+vec3(1.,.9,.72)*d*.72;vec3 g=vc*l;g=mix(g,g*vec3(.60,.64,.86),gloom);gl_FragColor=vec4(g,1.);}`];
  const WATER = [`attribute vec3 p;attribute vec4 w;uniform mat4 m;varying vec3 vp;varying vec4 vw;void main(){vp=p;vw=w;gl_Position=m*vec4(p,1.);}`,
    `precision highp float;varying vec3 vp;varying vec4 vw;uniform vec3 sun,eye;uniform float time,gloom;
    float h(vec2 q){q=fract(q*vec2(.1031,.1030));q+=dot(q,q.yx+33.33);return fract((q.x+q.y)*q.x);}
    float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
    float s(vec2 q){return n(q)*.6+n(q*2.3+7.)*.4;}
    void main(){float d=vw.x;if(d<.035)discard;
      if(vw.w>.5){gl_FragColor=vec4(mix(vec3(.10,.30,.74),vec3(.22,.55,.95),.4),.94);return;}
      vec2 v=vw.yz*4.,q=vp.xz;float a=fract(time*.5),b=fract(time*.5+.5),k=abs(1.-2.*a);vec2 qa=(q-v*a)*.13,qb=(q-v*b)*.13+17.;float e=.35;
      float fa=mix(s(qa),s(qb),k),fx=mix(s(qa+vec2(e,0)),s(qb+vec2(e,0)),k),fy=mix(s(qa+vec2(0,e)),s(qb+vec2(0,e)),k);
      vec3 N=normalize(vec3((fa-fx)*1.3,1.,(fa-fy)*1.3)),E=normalize(eye-vp);float fr=pow(1.-max(0.,dot(N,E)),3.);
      vec3 col=mix(vec3(.36,.74,.98),vec3(.10,.34,.82),smoothstep(.1,2.4,d));col=mix(col,vec3(.80,.86,1.),fr*.55);col+=pow(max(0.,dot(N,normalize(E+sun))),60.)*.5;
      float speed=length(vw.yz),foam=smoothstep(.56,.80,fa+speed*.07)*.55+smoothstep(.22,.05,d)*.35;col=mix(col,vec3(.95,.97,1.),clamp(foam,0.,.8));col=mix(col,col*vec3(.74,.78,.94),gloom);
      gl_FragColor=vec4(col,smoothstep(.035,.2,d)*mix(.80,.95,smoothstep(0.,1.5,d)));}`];
  const RAIN = [`attribute vec4 r;uniform mat4 m;uniform float time;uniform vec3 size;varying float a;void main(){float y=mod(r.y-time*(.85+.3*r.x),1.);vec3 p=vec3((r.x-.5)*size.x,y*size.y+r.w*size.y*.045,(r.z-.5)*size.z);a=.25+.75*r.w;gl_Position=m*vec4(p,1.);}`,
    `precision mediump float;varying float a;uniform float k;void main(){gl_FragColor=vec4(.86,.90,1.,.55*a*k);}`];

  class View {
    constructor(canvas, world, look = {}) { // look: { colors, shade, light } changes the colours of the land and its light
      Object.assign(C, Object.fromEntries(Object.entries(look.colors || {}).map(([k, h]) => [k, hex(h)])));
      const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: false }); if (!gl) throw new Error('WebGL is not available');
      this.cv = canvas; this.gl = gl; this.w = world; this.S = (world.N - 1) * world.dx; this.cam = { yaw: -0.5, pitch: 0.75, dist: 900, x: 10, z: 10, y: 10 }; this.big = gl.getExtension('OES_element_index_uint');
      this.solid = this.program(SOLID.map(t => t.replace('vec3(.42,.38,.72)', look.shade || 'vec3(.42,.38,.72)').replace('vec3(.62,.66,.86)', look.light || 'vec3(.62,.66,.86)')), ['p', 'n', 'c']); this.water = this.program(WATER, ['p', 'w']); this.rain = this.program(RAIN, ['r']); this.buf = {};
      const N = world.N, idx = new Uint16Array((N - 1) * (N - 1) * 6); let o = 0; for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const i = y * N + x; idx.set([i, i + N, i + 1, i + 1, i + N, i + N + 1], o); o += 6; } this.count = o; this.index = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      const drops = 1500, r = new Float32Array(drops * 8); for (let i = 0; i < drops; i++) { const a = Math.random(), b = Math.random(), c = Math.random(); r.set([a, b, c, 0, a, b, c, 1], i * 8); } this.set('rain', r); this.drops = drops * 2;
      this.wp = new Float32Array(N * N * 7); this.land(); this.homes(null); this.walls(null);
    }
    program([v, f], names) { const gl = this.gl, P = gl.createProgram(); [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].forEach(([t, s]) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(P, o); }); names.forEach((n, i) => gl.bindAttribLocation(P, i, n)); gl.linkProgram(P); const u = {}; for (let i = 0; i < gl.getProgramParameter(P, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(P, i).name; u[n] = gl.getUniformLocation(P, n); } return { P, u }; }
    set(name, data, how) { const gl = this.gl, b = this.buf[name] || (this.buf[name] = { id: gl.createBuffer() }); gl.bindBuffer(gl.ARRAY_BUFFER, b.id); gl.bufferData(gl.ARRAY_BUFFER, data, how || gl.STATIC_DRAW); b.n = data.length; }
    X(x) { return x * this.w.dx - this.S / 2; }
    ground(x, y) { const { N, bed } = this.w, X = clamp(x, 0, N - 1.001), Y = clamp(y, 0, N - 1.001), i = Math.floor(X), j = Math.floor(Y), f = X - i, g = Y - j, k = j * N + i; return mix(mix(bed[k], bed[k + 1], f), mix(bed[k + N], bed[k + N + 1], f), g); }

    // land surface with soft sun shadows worked out once
    land() {
      const { N, dx, bed, river } = this.w, P = new Float32Array(N * N * 9), H = (x, y) => bed[clamp(y, 0, N - 1) * N + clamp(x, 0, N - 1)];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, z = bed[i], n = norm([(H(x - 1, y) - H(x + 1, y)) * UP, 2 * dx, (H(x, y - 1) - H(x, y + 1)) * UP]); let lit = 1, ring = 0;
        for (let s = 1.5; s < 60; s += 1.2) { const a = x + SUN[0] * s, b = y + SUN[2] * s; if (a < 0 || b < 0 || a > N - 1 || b > N - 1) break; const over = (this.ground(a, b) * UP - z * UP - SUN[1] * s * dx) / (s * dx); if (over > -0.05) lit = Math.min(lit, 1 - clamp((over + 0.05) / 0.1, 0, 1)); }
        for (let a = 0; a < 8; a++) ring += clamp((this.ground(x + Math.cos(a * 0.785) * 5, y + Math.sin(a * 0.785) * 5) - z) * UP / (5 * dx), 0, 1) / 8;
        const slope = 1 - n[1], d = Math.abs(x - river[y]) * 128 / N; let c = mix3(C.low, C.grass, z / 14); c = mix3(c, C.hill, (z - 14) / 26); c = mix3(c, C.rock, (z - 34) / 30 + slope * 0.35 * clamp((z - 12) / 10, 0, 1)); c = mix3(c, C.snow, (z - 64) / 14); c = mix3(C.bed, c, (d - 2.2) / 1.6);
        const shade = (0.62 + 0.38 * lit) * (1 - 0.75 * ring);
        P.set([this.X(x), z * UP, this.X(y), ...n, ...c.map(v => v * shade)], i * 9);
      }
      this.set('land', P);
      const q = [], base = -34, side = (x0, y0, x1, y1, n) => { const a = [this.X(x0), H(x0, y0) * UP, this.X(y0)], b = [this.X(x1), H(x1, y1) * UP, this.X(y1)], v = (p, y, c) => q.push(p[0], y, p[2], ...n, ...c), t = 9; v(a, a[1], C.soil); v(a, a[1] - t, C.soil); v(b, b[1], C.soil); v(b, b[1], C.soil); v(a, a[1] - t, C.soil); v(b, b[1] - t, C.soil); v(a, a[1] - t, C.soil2); v(a, base, C.soil2); v(b, b[1] - t, C.soil2); v(b, b[1] - t, C.soil2); v(a, base, C.soil2); v(b, base, C.soil2); };
      for (let i = 0; i < N - 1; i++) { side(i, N - 1, i + 1, N - 1, [0, 0.2, 1]); side(i, 0, i + 1, 0, [0, 0.2, -1]); side(0, i, 0, i + 1, [-1, 0.2, 0]); side(N - 1, i, N - 1, i + 1, [1, 0.2, 0]); }
      this.w.trees.forEach((t, k) => { const x = this.X(t.x), z = this.X(t.y), y = this.ground(t.x, t.y) * UP - 1, r = 4.6 * t.size, c = k % 3 ? C.tree : C.tree2; for (const [y0, h, s] of [[2, 11, 1], [8, 10, 0.72]]) for (let a = 0; a < 6; a++) { const A = a * 1.047, B = A + 1.047, m = A + 0.52, n = norm([Math.cos(m), 0.55, Math.sin(m)]); q.push(x + Math.cos(A) * r * s, y + y0 * t.size, z + Math.sin(A) * r * s, ...n, ...c.map(v => v * 0.85), x, y + (y0 + h) * t.size, z, ...n, ...c.map(v => v * 1.15), x + Math.cos(B) * r * s, y + y0 * t.size, z + Math.sin(B) * r * s, ...n, ...c.map(v => v * 0.85)); } });
      this.set('extra', new Float32Array(q));
    }
    box(q, x, y, z, w, h, d, turn, c, roof, rh) {
      const cs = Math.cos(turn), sn = Math.sin(turn), at = (a, b, e) => [x + a * cs - e * sn, y + b, z + a * sn + e * cs], dir = (a, b, e) => [a * cs - e * sn, b, a * sn + e * cs], tri = (n, col, ...p) => p.forEach(v => q.push(...v, ...n, ...col)), quad = (n, col, a, b, e, f) => tri(n, col, a, b, e, e, b, f);
      quad(dir(0, 0, 1), c, at(-w, h, d), at(-w, 0, d), at(w, h, d), at(w, 0, d)); quad(dir(0, 0, -1), c, at(-w, h, -d), at(-w, 0, -d), at(w, h, -d), at(w, 0, -d)); quad(dir(1, 0, 0), c, at(w, h, d), at(w, 0, d), at(w, h, -d), at(w, 0, -d)); quad(dir(-1, 0, 0), c, at(-w, h, d), at(-w, 0, d), at(-w, h, -d), at(-w, 0, -d));
      if (!roof) return quad([0, 1, 0], c, at(-w, h, -d), at(-w, h, d), at(w, h, -d), at(w, h, d));
      const o = 1.18, n1 = norm(dir(0, d, rh)), n2 = norm(dir(0, d, -rh)), t = h + rh; quad(n1, roof, at(-w * o, t, 0), at(-w * o, h - 0.6, d * o), at(w * o, t, 0), at(w * o, h - 0.6, d * o)); quad(n2, roof, at(-w * o, t, 0), at(-w * o, h - 0.6, -d * o), at(w * o, t, 0), at(w * o, h - 0.6, -d * o)); tri(dir(1, 0, 0), c, at(w, h, d), at(w, h, -d), at(w, t, 0)); tri(dir(-1, 0, 0), c, at(-w, h, d), at(-w, h, -d), at(-w, t, 0));
    }
    // worst: deepest water so far at each house, or null
    homes(worst, deep = 0.3) { const key = worst ? worst.map(v => Math.round(clamp(v / deep, 0, 1) * 6)).join('') : ''; if (key === this.homeKey) return; this.homeKey = key; const q = []; this.w.houses.forEach((h, i) => { const k = worst ? worst[i] / deep : 0, s = h.size; this.box(q, this.X(h.x), this.ground(h.x, h.y) * UP - 1, this.X(h.y), 8.6 * s, 9.5 * s, 6.4 * s, h.turn, C.home, k >= 1 ? C.wet : C.roof, 6.5 * s); }); this.set('homes', new Float32Array(q)); }
    // wall: marks for each square. grow: optional 0 to 1 height for each square
    walls(wall, height = 3, grow) { const q = [], { N, dx } = this.w; if (wall) for (let i = 0; i < N * N; i++) if (wall[i]) { const k = grow ? grow(i) : 1; if (k > 0) this.box(q, this.X(i % N), this.w.bed[i] * UP - 3, this.X(Math.floor(i / N)), dx * 0.68, (height * UP + 5) * k, dx * 0.68, 0, C.wall); } this.set('walls', new Float32Array(q)); }
    // state: { h, z, qx, qy } from a Sim
    flood({ h, z, qx, qy }) {
      const { N, dx, bed } = this.w, W = this.wp, side = [], half = this.S / 2;
      for (let y = 0, i = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, i++, o += 7) {
        let s = bed[i] - 1; // dry squares next to water borrow its level, so the shoreline follows the land
        if (h[i] > 0.03) s = z[i] + h[i];
        else { let sum = 0, c = 0; for (let b = y ? -1 : 0; b < 2 && y + b < N; b++) for (let a = x ? -1 : 0; a < 2 && x + a < N; a++) { const j = i + b * N + a; if (h[j] > 0.03) { sum += z[j] + h[j]; c++; } } if (c) s = Math.min(sum / c, z[i] + 0.02); }
        const v = 1 / Math.max(0.25, h[i]); W[o] = x * dx - half; W[o + 1] = s * UP; W[o + 2] = y * dx - half; W[o + 3] = s - bed[i]; W[o + 4] = clamp(qx[i] * v, -4, 4); W[o + 5] = clamp(qy[i] * v, -4, 4);
      }
      const edge = (i, j) => { const a = W.subarray(i * 7, i * 7 + 4), b = W.subarray(j * 7, j * 7 + 4); if (a[3] < 0.04 && b[3] < 0.04) return; const v = (p, y) => side.push(p[0], y, p[2], 1, 0, 0, 1), A = a[1] - Math.max(0, a[3]) * UP, B = b[1] - Math.max(0, b[3]) * UP; v(a, a[1]); v(a, A); v(b, b[1]); v(b, b[1]); v(a, A); v(b, B); };
      for (let k = 0; k < N - 1; k++) { edge((N - 1) * N + k, (N - 1) * N + k + 1); edge(k, k + 1); }
      this.set('water', W, this.gl.DYNAMIC_DRAW); this.set('side', new Float32Array(side), this.gl.DYNAMIC_DRAW);
    }
    matrix() {
      const c = this.cam, t = [c.x, c.y, c.z], cp = Math.cos(c.pitch), e = this.eye = [t[0] + Math.sin(c.yaw) * cp * c.dist, t[1] + Math.sin(c.pitch) * c.dist, t[2] + Math.cos(c.yaw) * cp * c.dist], f = norm(sub(t, e)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), a = this.cv.width / this.cv.height, k = 1 / Math.tan((c.fov || 0.6) / 2), n = 20, z = 4000, A = (z + n) / (n - z), B = 2 * z * n / (n - z), sx = c.sx || 0, sy = c.sy || 0; this.ray = { f, r, u, a, k, sx, sy };
      const row = (v, s) => [...v.map(q => q * s), -dot(v, e) * s], R = row(r, k / a), U = row(u, k), F = row(f, 1); // sx, sy shift the picture on the canvas
      return new Float32Array([0, 1, 2, 3].flatMap(i => [R[i] + sx * F[i], U[i] + sy * F[i], -F[i] * A + (i === 3 ? B : 0), F[i]]));
    }
    draw({ time = 0, rain = 0, gloom = rain * 0.75 } = {}) {
      const gl = this.gl, m = this.matrix(); gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      const use = (p, sizes, name) => { const b = this.buf[name], st = sizes.reduce((a, c) => a + c, 0); gl.bindBuffer(gl.ARRAY_BUFFER, b.id); let o = 0; for (let i = 0; i < 3; i++) { if (i < sizes.length) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, sizes[i], gl.FLOAT, false, st * 4, o * 4); o += sizes[i]; } else gl.disableVertexAttribArray(i); } return b.n / st; };
      let p = this.solid; gl.useProgram(p.P); gl.uniformMatrix4fv(p.u.m, false, m); gl.uniform3fv(p.u.sun, SUN); gl.uniform1f(p.u.gloom, gloom); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index);
      use(p, [3, 3, 3], 'land'); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0); for (const k of ['extra', 'homes', 'walls']) { const n = use(p, [3, 3, 3], k); if (n) gl.drawArrays(gl.TRIANGLES, 0, n); }
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (this.buf.water) { p = this.water; gl.useProgram(p.P); gl.uniformMatrix4fv(p.u.m, false, m); gl.uniform3fv(p.u.sun, SUN); gl.uniform3fv(p.u.eye, this.eye); gl.uniform1f(p.u.time, time); gl.uniform1f(p.u.gloom, gloom); use(p, [3, 4], 'water'); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0); const n = use(p, [3, 4], 'side'); if (n) gl.drawArrays(gl.TRIANGLES, 0, n); }
      if (rain > 0.01) { p = this.rain; gl.useProgram(p.P); gl.uniformMatrix4fv(p.u.m, false, m); gl.uniform1f(p.u.time, time * 1.3); gl.uniform1f(p.u.k, rain); gl.uniform3f(p.u.size, this.S, 260, this.S); gl.depthMask(false); gl.drawArrays(gl.LINES, 0, use(p, [4], 'rain')); gl.depthMask(true); }
    }
    // the square under a point on the canvas (0 to 1 from the left and top), or null
    pick(px, py) { this.matrix(); const { f, r, u, a, k, sx, sy } = this.ray, X = (px * 2 - 1 - sx) * a / k, Y = (1 - py * 2 - sy) / k, d = norm(f.map((v, i) => v + r[i] * X + u[i] * Y)), { N, dx } = this.w; for (let s = 100; s < 3000; s += 2) { const p = this.eye.map((v, i) => v + d[i] * s), x = (p[0] + this.S / 2) / dx, y = (p[2] + this.S / 2) / dx; if (x < 0 || y < 0 || x > N - 1 || y > N - 1) continue; if (p[1] <= this.ground(x, y) * UP) return { x: Math.round(x), y: Math.round(y) }; } return null; }
  }
  root.FloodView = View;
})(self);
