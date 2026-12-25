// De una foto a un personaje: encuentra articulaciones y desenvuelve la ropa y la cara en el atlas del cuerpo.
import { BODY, HEAD } from './rig.js';
import { FACE, PANELS, TORSO_ROWS } from './body.js';
const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0', MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], mid = (a, b) => mix(a, b, 0.5), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), avg = l => [l.reduce((s, p) => s + p[0], 0) / l.length, l.reduce((s, p) => s + p[1], 0) / l.length];

// Marcas en 0..1 de la foto. L y R son del personaje: su izquierda queda a la derecha de la imagen.
export function template([x0, y0, x1, y1] = [0.25, 0.05, 0.75, 0.97]) {
  const X = u => x0 + (x1 - x0) * u, Y = v => y0 + (y1 - y0) * v;
  return { eyes: [[X(0.5), Y(0.07)], [X(0.72), Y(0.07)]], chin: [[X(0.5), Y(0.13)], [X(0.72), Y(0.13)]], arms: [{ L: [[X(0.74), Y(0.2)], [X(0.82), Y(0.37)], [X(0.86), Y(0.52)]], R: [[X(0.26), Y(0.2)], [X(0.18), Y(0.37)], [X(0.14), Y(0.52)]] }, { L: [[X(0.72), Y(0.24)], [X(0.92), Y(0.34)], [X(0.99), Y(0.44)]], R: [[X(0.28), Y(0.24)], [X(0.08), Y(0.34)], [X(0.01), Y(0.44)]] }], legs: { L: [[X(0.6), Y(0.5)], [X(0.62), Y(0.73)], [X(0.63), Y(0.94)]], R: [[X(0.4), Y(0.5)], [X(0.38), Y(0.73)], [X(0.37), Y(0.94)]] }, heads: 1, nArms: 2, seeArms: true, seeLegs: true };
}
// Une posturas que comparten piernas: una figura puede tener dos cabezas o cuatro brazos.
export function marksFrom(poses, aspect) {
  if (!poses.length) return null; const P = (l, i) => [l[i].x, l[i].y], span = l => Math.max(0.05, Math.abs(P(l, 11)[1] - (P(l, 23)[1] + P(l, 24)[1]) / 2)), near = (a, b, l) => Math.hypot((a[0] - b[0]) * aspect, a[1] - b[1]) < span(l) * 0.35;
  const size = l => { const y = l.slice(0, 29).map(q => q.y); return Math.max(...y) - Math.min(...y); }, sorted = [...poses].sort((a, b) => size(b) - size(a)), main = sorted[0], hip = l => mid(P(l, 23), P(l, 24)), body = [main, ...sorted.slice(1).filter(l => near(hip(l), hip(main), main))].slice(0, 2), m = template(), seen = (l, i) => (l[i].visibility ?? 1) > 0.5 && l[i].x > -0.03 && l[i].x < 1.03 && l[i].y > -0.03 && l[i].y < 1.03;
  const face = body.map(l => { const e = mid(P(l, 2), P(l, 5)), mouth = mid(P(l, 9), P(l, 10)); return { e, c: [e[0] + (mouth[0] - e[0]) * 1.5, e[1] + (mouth[1] - e[1]) * 1.5] }; }), split = body.length > 1 && Math.hypot((face[0].e[0] - face[1].e[0]) * aspect, face[0].e[1] - face[1].e[1]) > Math.abs(face[0].c[1] - face[0].e[1]) * 0.9;
  const arm = (l, a) => a.map(i => P(l, i)), arms = body.map(l => ({ L: arm(l, [11, 13, 15]), R: arm(l, [12, 14, 16]) })), apart = body.length > 1 && ['L', 'R'].some(s => Math.hypot((arms[0][s][2][0] - arms[1][s][2][0]) * aspect, arms[0][s][2][1] - arms[1][s][2][1]) > span(main) * 0.25);
  const heads = split ? face.sort((a, b) => a.e[0] - b.e[0]) : [face[0]]; heads.forEach((f, i) => { m.eyes[i] = f.e; m.chin[i] = f.c; }); m.heads = heads.length; if (!split) { const d = Math.abs(face[0].c[1] - face[0].e[1]) * 2.4 / aspect; m.eyes[1] = [face[0].e[0] + d, face[0].e[1]]; m.chin[1] = [face[0].c[0] + d, face[0].c[1]]; }
  // El par más abierto queda como brazos extra: descansa más separado del cuerpo.
  const open = a => Math.abs(a.L[2][0] - a.R[2][0]); if (apart) { arms.sort((a, b) => open(a) - open(b)); m.arms = arms; m.nArms = 4; } else { m.arms[0] = arms[0]; for (const s of ['L', 'R']) m.arms[1][s] = arms[0][s].map((p, i) => [p[0] + (s === 'L' ? 1 : -1) * 0.05 * i, p[1] - 0.05 * i]); }
  m.legs = { L: [23, 25, 27].map(i => P(main, i)), R: [24, 26, 28].map(i => P(main, i)) }; m.seeLegs = [25, 26, 27, 28].every(i => seen(main, i)); m.seeArms = [13, 14, 15, 16].every(i => seen(main, i)); return m;
}
let lib, detector;
export async function detect(url, tell = () => {}) {
  const img = new Image(); img.src = url; await img.decode(); tell('Buscando las articulaciones');
  try { lib ||= await import(LIB + '/vision_bundle.mjs'); detector ||= await lib.PoseLandmarker.createFromOptions(await lib.FilesetResolver.forVisionTasks(LIB + '/wasm'), { baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 3, minPoseDetectionConfidence: 0.3 }); } catch (e) { console.info('Sin detector de postura:', e.message); return null; }
  return marksFrom(detector.detect(img).landmarks, img.naturalWidth / img.naturalHeight);
}

// Lleva codos y muñecas al centro del brazo que muestra el recorte.
export function snap({ w, h, data }, m) {
  const on = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 128; }, R = h * 0.06;
  for (const a of m.arms.slice(0, m.nArms / 2)) for (const s of ['L', 'R']) for (const k of [1, 2]) {
    let p = [a[s][k][0] * w, a[s][k][1] * h]; const q = a[s][k - 1], d = [p[0] - q[0] * w, p[1] - q[1] * h], l = Math.hypot(...d) || 1, n = [d[1] / l, -d[0] / l];
    if (!on(...p)) { let hit = null; for (let r = 1; r < R && !hit; r += 1) for (let i = 0; i < 32 && !hit; i++) { const t = (i / 32) * Math.PI * 2, c = [p[0] + Math.cos(t) * r, p[1] + Math.sin(t) * r]; if (on(...c)) hit = c; } if (!hit) continue; p = hit; }
    const run = g => { let r = 0; while (r < R && on(p[0] + n[0] * g * (r + 1), p[1] + n[1] * g * (r + 1))) r++; return r; }, u = run(1), v = run(-1); if (u < R && v < R) p = [p[0] + (n[0] * (u - v)) / 2, p[1] + (n[1] * (u - v)) / 2]; a[s][k] = [p[0] / w, p[1] / h];
  }
  return m;
}
// px: { w, h, data } del recorte con transparencia, del mismo tamaño que la foto. Devuelve atlas, medidas y colores.
export function bake(px, m, size = 1024) {
  const { w, h, data } = px, out = new Uint8ClampedArray(size * size * 4).fill(255), abs = p => [p[0] * w, p[1] * h], cell = size / 8;
  const alpha = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 0 : data[(y * w + x) * 4 + 3]; }, get = (x, y) => { x = clamp(x, 0, w - 1.001); y = clamp(y, 0, h - 1.001); const i = x | 0, j = y | 0, u = x - i, v = y - j, a = (j * w + i) * 4, r = [0, 0, 0]; let s = 0; for (const [o, k] of [[a, (1 - u) * (1 - v)], [a + 4, u * (1 - v)], [a + w * 4, (1 - u) * v], [a + w * 4 + 4, u * v]]) { const q = k * (data[o + 3] / 255 + 0.001); s += q; for (let c = 0; c < 3; c++) r[c] += data[o + c] * q; } return r.map(c => c / s); };
  const paint = (name, fn) => { const [X, Y, W, H] = PANELS[name].map(v => Math.round(v * cell)); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = fn((x + 0.5) / W, (y + 0.5) / H), i = ((Y + y) * size + X + x) * 4; out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; } };
  const median = (name, [a, b, c, d]) => { const [X, Y, W, H] = PANELS[name].map(v => v * cell), l = []; for (let y = b; y < d; y += 0.06) for (let x = a; x < c; x += 0.06) { const i = (Math.floor(Y + y * H) * size + Math.floor(X + x * W)) * 4; l.push([out[i], out[i + 1], out[i + 2]]); } return tone(l); };
  const tone = l => { if (!l.length) return null; l.sort((p, q) => p[0] + p[1] + p[2] - q[0] - q[1] - q[2]); const k = l.slice(Math.floor(l.length * 0.35), Math.ceil(l.length * 0.65) + 1), c = [0, 1, 2].map(i => k.reduce((s, p) => s + p[i], 0) / k.length); return '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); };

  const heads = m.eyes.slice(0, m.heads).map((e, i) => { const E = abs(e), C = abs(m.chin[i]), k = Math.max(4, dist(E, C)); return { E, C, k, d: [(C[0] - E[0]) / k, (C[1] - E[1]) / k] }; }), arms = m.arms.slice(0, m.nArms / 2).map(a => ({ L: a.L.map(abs), R: a.R.map(abs) })), legs = { L: m.legs.L.map(abs), R: m.legs.R.map(abs) };
  const eyes = avg(heads.map(q => q.E)), hip = mid(legs.L[0], legs.R[0]), sh = mid(avg(arms.map(a => a.L[0])), avg(arms.map(a => a.R[0]))), spine = Math.max(8, dist(sh, hip)), ankle = mid(legs.L[2], legs.R[2]);
  const px1 = m.seeLegs ? Math.max(spine, (ankle[1] - eyes[1])) / (m.seeLegs ? 0.885 : 1) : spine / BODY.torso; // píxeles por altura de cuerpo
  // Medio ancho visible a cada lado de un eje, sin pasar del máximo creíble para esa parte.
  const cast = (p, n, max, lost) => { if (alpha(...p) < 128) return lost; let r = max; const step = Math.max(1, max / 60); for (let d = 0; d <= max; d += step) if (alpha(p[0] + n[0] * d, p[1] + n[1] * d) < 128) { r = d; break; } return r; };
  function strip(name, a, b, half, limit) {
    const l = Math.max(1, dist(a, b)), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [d[1], -d[0]], K = 24, ext = Array.from({ length: K + 1 }, (_, i) => { const p = mix(a, b, i / K); return [cast(p, [-n[0], -n[1]], half * limit, half * 0.8), cast(p, n, half * limit, half * 0.8)].map(v => Math.max(v, half * 0.35)); }), sm = ext.map((_, i) => [0, 1].map(k => { const s = ext.slice(Math.max(0, i - 2), i + 3).map(e => e[k]).sort((x, y) => x - y); return s[s.length >> 1]; }));
    const at = t => { const f = clamp(t, 0, 1) * K, i = Math.min(K - 1, f | 0), u = f - i; return [0, 1].map(k => sm[i][k] * (1 - u) + sm[i + 1][k] * u); };
    paint(name, (s, t) => { const p = mix(a, b, t), e = at(t), q = (s * 2 - 1) * 0.93, r = q < 0 ? q * e[0] : q * e[1]; return get(p[0] + n[0] * r, p[1] + n[1] * r); }); return { at, mean: sm.reduce((s, e) => s + (e[0] + e[1]) / 2, 0) / sm.length };
  }
  const body = { heads: m.heads, arms: m.nArms, look: [] }, colors = {}, fit = (v, k, lo, hi) => +clamp(v / px1, BODY[k] * lo, BODY[k] * hi).toFixed(4);
  heads.forEach((q, i) => {
    const n = [q.d[1], -q.d[0]], hh = q.k * 2, P = (x, y) => [q.C[0] + (n[0] * x - q.d[0] * y) * hh, q.C[1] + (n[1] * x - q.d[1] * y) * hh], name = i ? 'head2' : 'head';
    paint(name, (s, t) => { const y = FACE.y1 + (FACE.y0 - FACE.y1) * t; let x = (s * 2 - 1) * FACE.x, p = P(x, y); for (let c = 0; c < 14 && alpha(...p) < 160; c++) { x *= 0.86; p = P(x, y); } return get(...p); });
    const grab = (x, y, r = 0.07) => { const l = []; for (let a = -1; a <= 1; a += 0.5) for (let c = -1; c <= 1; c += 0.5) { const p = P(x + a * r, y + c * r); if (alpha(...p) > 160) l.push(get(...p)); } return tone(l); }, side = (x, ys) => tone([-x, x].flatMap(u => ys.map(y => P(u, y)).filter(p => alpha(...p) > 160).map(p => get(...p)))), both = (x, y) => [-1, 1].every(s => alpha(...P(s * x, y)) > 128), rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), like = (a, b) => a && b && Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) < 95, one = (x, ys) => tone(ys.map(y => P(x, y)).filter(p => alpha(...p) > 160).map(p => get(...p))), up = side(0.56, [0.66, 0.76]), low = side(0.6, [0.02, 0.12, 0.22]), worn = both(0.56, 0.66) && both(0.56, 0.4) && [-0.56, 0.56].every(x => like(one(x, [0.66, 0.76]), one(x, [0.3, 0.4]))) && like(one(-0.56, [0.66, 0.76]), one(0.56, [0.66, 0.76])), collar = !worn && both(0.72, 0.05), hairC = grab(0, 0.93, 0.06) || grab(0, 0.8) || '#33291f';
    body.look.push({ hair: 'corto', hood: worn ? 'puesta' : collar ? 'abajo' : 'no', skin: tone([-0.15, 0.15].flatMap(x => [0.2, 0.3, 0.36].map(y => get(...P(x, y))))), hairC, hoodC: (worn ? up : low) || hairC });
  });
  if (m.heads > 1) body.headGap = +clamp(dist(heads[0].E, heads[1].E) / 2 / px1, 0.058, 0.1).toFixed(4);
  body.head = +clamp((heads.reduce((s, q) => s + q.k * 2, 0) / heads.length / px1) / HEAD, 0.95, 1.3).toFixed(3); colors.skin = body.look[0].skin;
  body.sh = fit(arms.reduce((s, a) => s + dist(a.L[0], a.R[0]) / 2, 0) / arms.length, 'sh', 0.8, 1.35); body.hip = fit(dist(legs.L[0], legs.R[0]) / 2, 'hip', 0.85, 1.35); if (m.seeLegs) body.torso = fit(spine, 'torso', 0.85, 1.15);
  const top = mix(sh, hip, -0.035 / BODY.torso), low = mix(sh, hip, 1 + 0.045 / BODY.torso), T = strip('torso', top, low, 0.1 * px1, 1.55); body.tw = TORSO_ROWS.map((t, i) => { const e = T.at(t); return +clamp((e[0] + e[1]) / 2 / px1 / [0.103, 0.1, 0.09, 0.083, 0.088, 0.095][i], 0.85, 1.45).toFixed(3); });
  { const [X, Y, W, H] = PANELS.torso.map(v => v * cell); paint('back', (s, t) => { const u = s < 0.5 ? 0.06 + s * 0.5 : 0.69 + (s - 0.5) * 0.5, i = (Math.floor(Y + t * H) * size + Math.floor(X + Math.min(0.99, u) * W)) * 4; return [out[i], out[i + 1], out[i + 2]]; }); }
  const topC = median('torso', [0.2, 0.2, 0.8, 0.6]), limb = [], leg = [];
  // Si el recorte perdió un brazo, se viste con el del otro lado: la ropa suele ser simétrica.
  const cover = (a, b) => { let n = 0; for (let i = 0; i <= 12; i++) if (alpha(...mix(a, b, i / 12)) > 128) n++; return n / 13; }, best = (q, i, s, k) => { const o = s === 'L' ? 'R' : 'L', c = cover(q[s][k], q[s][k + 1]); if (c > 0.6) return q[s]; const l = [q[o], ...arms.flatMap(a => [a[s], a[o]])].map(x => ({ x, c: cover(x[k], x[k + 1]) })).sort((a, b) => b.c - a.c)[0]; return l.c > c + 0.2 ? l.x : q[s]; };
  ['', '2'].forEach((e, i) => ['L', 'R'].forEach(s => { const a = arms[i]?.[s]; if (a && m.seeArms) { limb.push(strip('up' + s + e, ...best(arms[i], i, s, 0).slice(0, 2), 0.03 * px1, 1.7).mean / 0.03, strip('fore' + s + e, ...best(arms[i], i, s, 1).slice(1, 3), 0.027 * px1, 1.6).mean / 0.027); } else for (const q of ['up', 'fore']) paint(q + s + e, () => [1, 3, 5].map(c => parseInt(topC.slice(c, c + 2), 16))); }));
  if (m.seeArms) { const L = k => Math.max(...arms.flatMap(a => [a.L, a.R]).map(a => dist(a[k], a[k + 1]))); body.armU = fit(L(0), 'armU', 0.85, 1.15); body.armF = fit(L(1), 'armF', 0.9, 1.2); body.armG = +clamp(limb.reduce((s, v) => s + v, 0) / limb.length / px1, 0.8, 1.35).toFixed(3); colors.arm = median('upL', [0.3, 0.3, 0.7, 0.8]); colors.fore = median('foreL', [0.3, 0.3, 0.7, 0.8]); } else colors.arm = colors.fore = topC;
  for (const s of ['L', 'R']) if (m.seeLegs) leg.push(strip('thigh' + s, legs[s][0], legs[s][1], 0.046 * px1, 1.5).mean / 0.046, strip('shin' + s, legs[s][1], legs[s][2], 0.037 * px1, 1.7).mean / 0.037); else for (const q of ['thigh', 'shin']) paint(q + s, () => [44, 46, 54]);
  if (m.seeLegs) { body.legU = fit(Math.max(dist(legs.L[0], legs.L[1]), dist(legs.R[0], legs.R[1])), 'legU', 0.85, 1.15); body.legL = fit(Math.max(dist(legs.L[1], legs.L[2]), dist(legs.R[1], legs.R[2])), 'legL', 0.85, 1.15); body.legG = +clamp(leg.reduce((s, v) => s + v, 0) / leg.length / px1, 0.8, 1.4).toFixed(3); colors.pants = median('thighL', [0.2, 0.2, 0.8, 0.9]); const f = ['L', 'R'].flatMap(s => { const [, k, a] = legs[s], q = mix(k, a, 1.12); return [-1, 0, 1].map(x => [q[0] + x * 0.012 * px1, q[1]]); }).filter(p => alpha(...p) > 160).map(p => get(...p)); colors.shoes = tone(f) || '#2a2a2e'; } else colors.pants = '#2c2e36';
  return { data: out, size, body, colors, top: topC };
}
// El color sale de la foto original y la silueta del recorte: si el recorte perdió una mano, mandan las marcas.
export async function dress(cutCanvas, marks, url) {
  const k = Math.min(1, 1600 / Math.max(cutCanvas.width, cutCanvas.height)), c = document.createElement('canvas'); c.width = Math.round(cutCanvas.width * k); c.height = Math.round(cutCanvas.height * k); const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(cutCanvas, 0, 0, c.width, c.height);
  const mask = x.getImageData(0, 0, c.width, c.height).data; if (url) { const img = new Image(); img.src = url; await img.decode(); x.drawImage(img, 0, 0, c.width, c.height); } const data = x.getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < data.length; i += 4) data[i] = mask[i];
  const r = bake({ w: c.width, h: c.height, data }, marks), o = document.createElement('canvas'); o.width = o.height = r.size; o.getContext('2d').putImageData(new ImageData(r.data, r.size, r.size), 0, 0);
  return { ...r, png: await new Promise(ok => o.toBlob(async b => ok(new Uint8Array(await b.arrayBuffer())), 'image/png')) };
}
