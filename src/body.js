// Cuerpo low poly: una sola malla con piel, dibujada por anillos alrededor del esqueleto.
import { BufferAttribute, BufferGeometry, Color, MeshStandardMaterial, Skeleton, SkinnedMesh, Sphere, Uint16BufferAttribute, Vector3 } from 'three';
import { bodyOf, skeleton } from './rig.js';
import { paper } from './build.js';

// Atlas de 8×8 celdas: [x, y, ancho, alto]. La foto se desenvuelve aquí al crear el personaje.
export const PANELS = { head: [0, 0, 3, 3], head2: [3, 0, 3, 3], torso: [0, 3, 3, 3], back: [3, 3, 3, 3], white: [7.25, 7.25, 0.5, 0.5], thighL: [0, 6, 1, 2], thighR: [1, 6, 1, 2], shinL: [2, 6, 1, 2], shinR: [3, 6, 1, 2] };
['L', 'R', 'L2', 'R2'].forEach((n, i) => { PANELS['up' + n] = [6 + (i % 2), i >> 1 ? 2 : 0, 1, 1]; PANELS['fore' + n] = [6 + (i % 2), i >> 1 ? 3 : 1, 1, 1]; });
export const FACE = { x: 0.62, y0: -0.12, y1: 1.12 }; // marco de la cabeza en alturas de cabeza
export const TORSO_ROWS = [0.17, 0.34, 0.5, 0.65, 0.8, 0.92];

const HEADS = [[1, 0.1, 0.08, 0.2], [0.93, 0.24, 0.2, 0.36], [0.82, 0.33, 0.33, 0.46], [0.66, 0.37, 0.4, 0.51], [0.52, 0.375, 0.385, 0.5], [0.42, 0.365, 0.405, 0.46], [0.27, 0.335, 0.4, 0.38], [0.11, 0.265, 0.37, 0.22], [0, 0.15, 0.31, 0.06]];
const prof = y => { const a = HEADS; if (y >= 1) return a[0].slice(1); for (let i = 1; i < a.length; i++) if (y >= a[i][0]) { const t = (y - a[i][0]) / (a[i - 1][0] - a[i][0]); return [1, 2, 3].map(k => a[i][k] + (a[i - 1][k] - a[i][k]) * t); } return a.at(-1).slice(1); };
const shade = (hex, k) => { const c = new Color(hex), h = {}; c.getHSL(h); return '#' + c.setHSL(h.h, h.s, Math.min(1, h.l * k)).getHexString(); };

export function bodyColors(o) { return { skin: '#d9b79c', pants: shade(o.color, 0.42), shoes: '#2a2a2e', arm: o.color, fore: shade(o.color, 0.82), ...o.colors, top: o.color }; }

export function bodyGeometry(o, photo = false) {
  const b = bodyOf(o), rig = skeleton(b), { L } = rig, k = L.k, C = bodyColors(o), pos = [], uv = [], col = [], si = [], sw = [], id = n => rig.names.indexOf(n), tone = new Map(), rgb = h => tone.get(h) || (tone.set(h, new Color(h).toArray()), tone.get(h));
  // Un vértice lleva posición, pesos y su lugar normalizado (s, t) dentro de un panel.
  const put = (v, panel, hex) => { pos.push(...v.p); const q = photo && panel ? PANELS[panel] : PANELS.white, s = photo && panel ? v.s : 0.5, t = photo && panel ? v.t : 0.5; uv.push((q[0] + 0.03 + s * (q[2] - 0.06)) / 8, 1 - (q[1] + 0.03 + t * (q[3] - 0.06)) / 8); col.push(...rgb(photo && panel ? '#ffffff' : hex)); for (let i = 0; i < 4; i++) { si.push(v.w[i] ? id(v.w[i][0]) : 0); sw.push(v.w[i] ? v.w[i][1] : 0); } };
  const tri = (a, c, d, panel, hex) => { put(a, panel, hex); put(c, panel, hex); put(d, panel, hex); };
  // Anillos de arriba abajo. paint(ángulo medio, tramo) decide panel y color de cada cara.
  function tube(rings, N, paint, { off = 0.5, top = true, bottom = true } = {}) {
    const R = rings.map(r => Array.from({ length: N }, (_, i) => { const a = ((i + off) / N) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); return { p: [r.c[0] + s * r.rx, r.c[1], r.c[2] + c * r.rz], w: r.w, s: s * 0.5 + 0.5, t: r.t ?? 0 }; }));
    const mid = r => ({ p: r.c, w: r.w, s: 0.5, t: r.t ?? 0 });
    for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < N; i++) { const n = (i + 1) % N, [pn, hx] = paint(((i + 0.5 + off) / N) * Math.PI * 2, j); tri(R[j][i], R[j + 1][i], R[j + 1][n], pn, hx); tri(R[j][i], R[j + 1][n], R[j][n], pn, hx); }
    for (let i = 0; i < N; i++) { const n = (i + 1) % N, a = ((i + 0.5 + off) / N) * Math.PI * 2; if (top) tri(mid(rings[0]), R[0][i], R[0][n], ...paint(a, 0)); if (bottom) tri(mid(rings.at(-1)), R.at(-1)[n], R.at(-1)[i], ...paint(a, R.length - 2)); }
  }
  const front = a => Math.cos(a) > -0.05;

  // Torso
  const y0 = L.sh + 0.035 * k, y1 = L.hip - 0.045 * k, G = b.torsoG, T = (y, rx, rz, w, i = -1) => ({ c: [0, y, 0], rx: rx * k * (i < 0 ? 1 : b.tw[i] * G), rz: rz * k * (i < 0 ? 1 : Math.sqrt(b.tw[i]) * G), w, t: (y0 - y) / (y0 - y1) }), wide = Math.max(1, (b.sh * 0.97) / 0.105);
  const at = t => y0 - t * (y0 - y1);
  tube([T(y0, 0.04 * (b.heads > 1 ? 2 : 1), 0.038, [['chest', 1]]), T(at(0.06), b.sh * 0.84, 0.054, [['chest', 1]]), T(at(TORSO_ROWS[0]), 0.103 * wide, 0.068, [['chest', 1]], 0), T(at(TORSO_ROWS[1]), 0.1, 0.074, [['chest', 1]], 1), T(at(TORSO_ROWS[2]), 0.09, 0.067, [['chest', 0.5], ['spine', 0.5]], 2), T(at(TORSO_ROWS[3]), 0.083, 0.061, [['spine', 1]], 3), T(at(TORSO_ROWS[4]), 0.088, 0.064, [['spine', 0.5], ['hips', 0.5]], 4), T(at(TORSO_ROWS[5]), 0.095, 0.069, [['hips', 1]], 5), T(y1, 0.06, 0.05, [['hips', 1]])], 10, (a, j) => [front(a) ? 'torso' : 'back', j >= 6 ? C.pants : C.top]);

  // Brazos y manos
  for (const e of b.arms > 2 ? ['', '2'] : ['']) for (const n of ['L', 'R']) {
    const S = 'sh' + n + e, E = 'el' + n + e, H = 'hand' + n + e, F = 'fg' + n + e, s = n === 'L' ? 1 : -1, x = s * L.sx * (e ? 0.94 : 1), y = L.sh - (e ? 0.045 * k : 0), z = e ? -0.012 : 0, r = 0.031 * k * b.armG, ey = y - L.el, wy = ey - L.wr, bend = 0.03 * k;
    const A = (yy, m, w, t, dz = 0) => ({ c: [x, yy, z + dz], rx: r * m, rz: r * m * 1.05, w, t });
    tube([A(y + 0.02 * k, 0.55, [[S, 0.45], ['chest', 0.55]], 0), A(y + 0.006 * k, 1.02, [[S, 0.7], ['chest', 0.3]], 0.05), A(y - 0.028 * k, 1.22, [[S, 0.95], ['chest', 0.05]], 0.16), A(y - L.el * 0.5, 1.08, [[S, 1]], 0.42), A(ey + bend, 0.94, [[S, 0.88], [E, 0.12]], 0.86), A(ey, 0.92, [[S, 0.5], [E, 0.5]], 1, -0.003)], 7, a => ['up' + n + e, C.arm, a], { off: 0, bottom: false });
    tube([A(ey, 0.92, [[S, 0.5], [E, 0.5]], 0, -0.003), A(ey - bend, 0.95, [[S, 0.12], [E, 0.88]], 0.16), A(ey - L.wr * 0.45, 0.86, [[E, 1]], 0.48), A(wy, 0.6, [[E, 0.5], [H, 0.5]], 1)], 7, () => ['fore' + n + e, C.fore], { off: 0, top: false, bottom: false });
    const P = (yy, rx, rz, w, dz = 0) => ({ c: [x, yy, z + dz], rx: rx * k, rz: rz * k, w }), skin = () => [null, C.skin];
    tube([P(wy + 0.004, 0.017, 0.021, [[E, 0.4], [H, 0.6]]), P(wy - 0.018 * k, 0.017, 0.028, [[H, 1]], 0.002), P(wy - 0.038 * k, 0.015, 0.029, [[H, 0.5], [F, 0.5]], 0.002), P(wy - 0.058 * k, 0.012, 0.025, [[F, 1]], 0.001), P(wy - 0.078 * k, 0.008, 0.015, [[F, 1]])], 4, skin, { top: false });
    const th = [[0, -0.012, 0.016], [0, -0.03, 0.017], [-s * 0.012, -0.02, 0.018], [-s * 0.008, -0.046, 0.04]].map(q => ({ p: [x + q[0] * k, wy + q[1] * k, z + q[2] * k], w: [[H, 1]], s: 0, t: 0 })); for (const f of [[0, 1, 3], [1, 2, 3], [2, 0, 3]]) tri(...f.map(i => th[i]), null, C.skin);
  }
  // Piernas y zapatos
  for (const n of ['L', 'R']) {
    const J = 'hip' + n, K = 'knee' + n, F = 'foot' + n, x = (n === 'L' ? 1 : -1) * L.hx, r = 0.047 * k * b.legG, bend = 0.035 * k, A = (y, m, w, t, dz = 0) => ({ c: [x, y, dz], rx: r * m, rz: r * m * 1.06, w, t });
    tube([A(L.hip + 0.03 * k, 0.72, [[J, 0.35], ['hips', 0.65]], 0), A(L.hip - 0.02 * k, 1.12, [[J, 0.8], ['hips', 0.2]], 0.1), A(L.hip - (L.hip - L.knee) * 0.45, 1.02, [[J, 1]], 0.45), A(L.knee + bend, 0.84, [[J, 0.88], [K, 0.12]], 0.86), A(L.knee, 0.82, [[J, 0.5], [K, 0.5]], 1, 0.004)], 8, () => ['thigh' + n, C.pants], { bottom: false });
    tube([A(L.knee, 0.82, [[J, 0.5], [K, 0.5]], 0, 0.004), A(L.knee - bend, 0.8, [[J, 0.12], [K, 0.88]], 0.16), A(L.knee - (L.knee - L.ankle) * 0.42, 0.82, [[K, 1]], 0.42, -0.006), A(L.ankle + 0.01 * k, 0.66, [[K, 0.7], [F, 0.3]], 1)], 8, () => ['shin' + n, C.pants], { top: false });
    const S = (y, rx, rz, z) => ({ c: [x, y, z * k], rx: rx * k, rz: rz * k, w: [[F, 1]] }); tube([S(L.ankle + 0.022 * k, 0.029, 0.031, 0), S(L.ankle, 0.031, 0.038, 0.006), S(L.ankle * 0.55, 0.033, 0.066, 0.03), S(L.ankle * 0.22, 0.036, 0.078, 0.036), S(0, 0.035, 0.077, 0.036)], 8, (_, j) => [null, j === 3 ? shade(C.shoes, 0.7) : C.shoes]);
  }
  // Cuello, cabeza, pelo y capucha
  L.headX.forEach((hx, i) => {
    const s = i ? '2' : '', H = 'head' + s, N = 'neck' + s, look = b.look[i], hh = L.hh, cy = L.chin, skin = look.skin || C.skin, hair = look.hairC || '#33291f', hood = look.hoodC || shade(o.color, 0.6), bald = look.hair === 'calvo';
    tube([{ c: [hx, cy + 0.03 * k, -0.004], rx: 0.031 * k, rz: 0.032 * k, w: [[H, 1]] }, { c: [hx * 0.95, (cy + L.sh) / 2, -0.004], rx: 0.03 * k, rz: 0.031 * k, w: [[N, 1]] }, { c: [hx * 0.7, L.sh + 0.012 * k, -0.002], rx: 0.036 * k, rz: 0.035 * k, w: [['chest', 0.7], [N, 0.3]] }], 7, () => [null, skin]);
    const place = (a, y, grow = 1, add = 0) => { const [w, f, z] = prof(add ? Math.max(y, 0.22) : y), sn = Math.sin(a), cs = Math.cos(a), q = 1 / Math.pow(Math.abs(sn) ** 2.5 + Math.abs(cs) ** 2.5, 0.4); return [hx + sn * q * (w * grow + add) * hh, cy + (0.5 + (y - 0.5) * (grow > 1 ? 1.05 : 1)) * hh, cs * q * ((cs > 0 ? f : z) * grow + add) * hh + 0.012 * k]; };
    const vert = (p, w = [[H, 1]]) => ({ p, w, s: (p[0] - hx) / hh / (2 * FACE.x) + 0.5, t: (FACE.y1 - (p[1] - cy) / hh) / (FACE.y1 - FACE.y0) }), M = 12, ang = j => (j / M) * Math.PI * 2;
    const grid = HEADS.map(([y]) => Array.from({ length: M }, (_, j) => { const p = place(ang(j), y); if (!j) p[2] += { 0.52: 0.03, 0.42: 0.115, 0.27: 0.02, 0: 0.03 }[y] * hh || 0; return vert(p); })), paint = (j, y) => (Math.cos(ang(j + 0.5)) > 0.2 ? [H, skin] : [null, !bald && y > 0.3 ? hair : skin]);
    for (let r = 0; r < grid.length - 1; r++) for (let j = 0; j < M; j++) { const n = (j + 1) % M, c = paint(j, (HEADS[r][0] + HEADS[r + 1][0]) / 2); tri(grid[r][j], grid[r + 1][j], grid[r + 1][n], ...c); tri(grid[r][j], grid[r + 1][n], grid[r][n], ...c); }
    for (let j = 0; j < M; j++) { const n = (j + 1) % M; tri(vert([hx, cy + hh * 1.01, 0]), grid[0][j], grid[0][n], ...paint(j, 1)); tri(vert([hx, cy, 0.01]), grid.at(-1)[n], grid.at(-1)[j], null, skin); }
    // Cáscara sobre el cráneo con borde inferior distinto al frente, a los lados y atrás.
    const shell = (low, grow, add, hex, from = 0, to = M, w) => { const rows = 4, g = Array.from({ length: rows + 1 }, (_, r) => Array.from({ length: M + 1 }, (_, j) => { const c = Math.cos(ang(j)), l = c > 0 ? low[1] + (low[0] - low[1]) * c * c : low[1] + (low[2] - low[1]) * c * c, y = 1.02 + (l - 1.02) * (r / rows); return vert(place(ang(j), y, grow, add), w); })); for (let j = from; j < to; j++) { tri(vert([hx, cy + hh * (1.03 + add), 0], w), g[0][j], g[0][j + 1], null, hex); for (let r = 0; r < rows; r++) { tri(g[r][j], g[r + 1][j], g[r + 1][j + 1], null, hex); tri(g[r][j], g[r + 1][j + 1], g[r][j + 1], null, hex); } } };
    if (look.hair === 'corto') shell([0.84, 0.56, 0.16], 1.07, 0.015, hair); if (look.hair === 'largo') shell([0.86, -0.28, -0.42], 1.1, 0.03, hair, 2, 10), shell([0.86, 0.6, 0.6], 1.08, 0.025, hair);
    if (look.hair === 'gorra') { shell([0.72, 0.64, 0.5], 1.09, 0.02, hair); const y = cy + 0.71 * hh, z = place(0, 0.72, 1.09, 0.02)[2], v = [[-0.34, 0.03, -0.12], [0.34, 0.03, -0.12], [0.27, -0.05, 0.27], [-0.27, -0.05, 0.27]], q = [0, 0.035].flatMap(u => v.map(p => vert([hx + p[0] * hh, y + (p[1] + u) * hh, z + p[2] * hh]))), dk = shade(hair, 0.8); for (const f of [[4, 7, 6, 5], [0, 1, 2, 3], [3, 2, 6, 7], [2, 1, 5, 6], [0, 3, 7, 4]]) { tri(q[f[0]], q[f[1]], q[f[2]], null, dk); tri(q[f[0]], q[f[2]], q[f[3]], null, dk); } }
    // Anillo grueso e irregular, como piel sintética.
    const fur = (at, minor, hex, w, inward) => { const A = 18, B = 5, g = Array.from({ length: A }, (_, a) => { const t = (a / A) * Math.PI * 2, c = at(t); return Array.from({ length: B }, (_, q) => { const u = (q / B) * Math.PI * 2, m = minor * (1 + 0.34 * Math.sin(a * 2.7 + q * 2.3)), o1 = inward(t); return vert([hx + (c[0] + o1[0] * Math.cos(u) * m + o1[3] * Math.sin(u) * m) * hh, cy + (c[1] + o1[1] * Math.cos(u) * m + o1[4] * Math.sin(u) * m) * hh, (c[2] + o1[2] * Math.cos(u) * m + o1[5] * Math.sin(u) * m) * hh], w); }); }); for (let a = 0; a < A; a++) for (let q = 0; q < B; q++) { const a1 = (a + 1) % A, q1 = (q + 1) % B, hx2 = (a + q) % 2 ? hex : shade(hex, 1.25); tri(g[a][q], g[a1][q], g[a1][q1], null, hx2); tri(g[a][q], g[a1][q1], g[a][q1], null, hx2); } };
    if (look.hood === 'puesta') { shell([0.98, 0.1, -0.12], 1.16, 0.09, hood, 2, 10); shell([1, 0.9, 0.9], 1.16, 0.09, hood); fur(t => [Math.sin(t) * 0.5, 0.46 + Math.cos(t) * 0.66, 0.13 - Math.cos(t) * 0.05], 0.15, hood, [[H, 1]], t => [Math.sin(t), Math.cos(t), 0, 0, 0, -1]); }
    if (look.hood === 'abajo') fur(t => [Math.sin(t) * 0.52, -0.2 - Math.cos(t) * 0.1, -0.06 + Math.cos(t) * 0.42], 0.17, hood, [['chest', 0.6], [N, 0.4]], t => [Math.sin(t), 0, Math.cos(t), 0, 1, 0]);
    if (!photo) { const quad = (x, y, w, h2, hex, lift) => { const z = place(Math.asin(Math.min(0.9, Math.abs(x) / 0.4)) * 0.8, y)[2] + lift * hh, c = [[-w, -h2], [w, -h2], [w, h2], [-w, h2]].map(q => vert([hx + (x + q[0]) * hh, cy + (y + q[1]) * hh, z])); tri(c[0], c[1], c[2], null, hex); tri(c[0], c[2], c[3], null, hex); }; for (const x of [-0.16, 0.16]) { quad(x, 0.51, 0.055, 0.03, '#1d1c20', 0.045); quad(x, 0.6, 0.08, 0.014, shade(hair, 0.8), 0.05); } quad(0, 0.2, 0.09, 0.012, shade(skin, 0.6), 0.05); }
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.setAttribute('skinIndex', new Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(sw), 4)); g.computeVertexNormals(); return g;
}
export function buildBody(root, o, map = null) {
  const rig = skeleton(bodyOf(o), o.size[1]), g = bodyGeometry(o, !!map); if (o.white) { const a = g.attributes.color, c = new Color(); for (let i = 0; i < a.count; i++) paper(c.fromBufferAttribute(a, i)).toArray(a.array, i * 3); } const m = new SkinnedMesh(g, new MeshStandardMaterial({ map, vertexColors: true, flatShading: true, roughness: 0.9 })); root.add(rig.root); rig.root.add(m); rig.root.updateWorldMatrix(true, true);
  m.bind(new Skeleton(rig.bones)); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.boundingSphere = new Sphere(new Vector3(0, 0.5, 0), 1.4); m.userData.keep = true; m.userData.toned = !!o.white; rig.mesh = m; return rig;
}

// Volumen cerrado a partir de una silueta: frente con la foto, costados y espalda rellenos con sus bordes.
export function solidGeometry(alpha, depth, [w, h], thick, rows = 16, cols = 9) {
  const R = []; for (let r = 0; r <= rows; r++) { const v = Math.min(0.985, Math.max(0.015, r / rows)); let a = -1, b = -1; for (let i = 0; i <= 120; i++) if (alpha(i / 120, v) > 0.5) { if (a < 0) a = i / 120; b = i / 120; } if (b - a > 0.02) R.push({ v: r / rows, sv: v, a, b }); }
  if (R.length < 2) R.splice(0, R.length, { v: 0, sv: 0, a: 0, b: 1 }, { v: 1, sv: 1, a: 0, b: 1 });
  const pos = [], uv = [], col = [], P = (u, v, z) => [(u - 0.5) * w, (1 - v) * h, z], put = (p, u, v, c) => { pos.push(...p); uv.push(u, 1 - v); col.push(c, c, c); }, quad = (a, b, c, d, k) => { for (const q of [a, b, c, a, c, d]) put(q.p, q.u, q.v, k); };
  const F = R.map(r => Array.from({ length: cols + 1 }, (_, i) => { const u = r.a + ((r.b - r.a) * i) / cols, su = r.a + (r.b - r.a) * Math.min(0.97, Math.max(0.03, i / cols)); return { p: P(u, r.v, thick * (0.12 + 0.38 * depth(su, r.sv))), u: su, v: r.sv }; })), B = R.map(r => Array.from({ length: cols + 1 }, (_, i) => { const e = i / cols, u = r.a + (r.b - r.a) * (0.06 + 0.88 * e), su = r.a + (r.b - r.a) * (e < 0.5 ? 0.06 + e * 0.12 : 0.94 - (1 - e) * 0.12); return { p: P(u, r.v, -thick * 0.5), u: su, v: r.sv }; }));
  for (let r = 0; r < R.length - 1; r++) { for (let i = 0; i < cols; i++) { quad(F[r][i], F[r + 1][i], F[r + 1][i + 1], F[r][i + 1], 1); quad(B[r][i + 1], B[r + 1][i + 1], B[r + 1][i], B[r][i], 0.75); } quad(B[r][0], B[r + 1][0], F[r + 1][0], F[r][0], 0.85); quad(F[r][cols], F[r + 1][cols], B[r + 1][cols], B[r][cols], 0.85); }
  const e = R.length - 1; for (let i = 0; i < cols; i++) { quad(B[0][i], F[0][i], F[0][i + 1], B[0][i + 1], 1); quad(F[e][i], B[e][i], B[e][i + 1], F[e][i + 1], 0.6); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.computeVertexNormals(); return g;
}
