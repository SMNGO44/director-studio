// Construcción por piezas: el formato que escribe un LLM, su lectura tolerante y la geometría. Metros, Y arriba, frente hacia +Z.
import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, CylinderGeometry, Euler, ExtrudeGeometry, IcosahedronGeometry, LatheGeometry, Matrix4, Path, Quaternion, Shape, TubeGeometry, Vector2, Vector3 } from 'three';
import { KIT, kitList, kitParts } from './kit.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

const D = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), r3 = v => +(+v).toFixed(3), n = (v, d = 0) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
export const SHAPES = { box: 'Caja', cylinder: 'Cilindro', cone: 'Cono', sphere: 'Esfera', capsule: 'Cápsula', roof: 'Techo a dos aguas', wedge: 'Rampa', arch: 'Muro con arco', prism: 'Silueta frontal', profile: 'Perfil lateral', lathe: 'Torno', tube: 'Tubo', rock: 'Roca o hielo', slab: 'Placa irregular', ridge: 'Macizo o acantilado' };
const NATURE = new Set(['rock', 'slab', 'ridge']);
export const isNature = it => !!it.parts?.length && it.parts.every(q => NATURE.has(q.shape));
export const LIMITS = { items: 90, parts: 400, sides: 24 };
const ALIAS = { cube: 'box', cuboid: 'box', plane: 'box', pyramid: 'cone', ball: 'sphere', ellipsoid: 'sphere', gable: 'roof', ramp: 'wedge', extrude: 'prism', polygon: 'prism', revolve: 'lathe', pipe: 'tube', torus: 'tube', boulder: 'rock', iceberg: 'rock', asteroid: 'rock', floe: 'slab', plate: 'slab', cliff: 'ridge', mountain: 'ridge', terrain: 'ridge' };

// ---------- geometría ----------
const pts2 = a => (Array.isArray(a) ? a.filter(p => Array.isArray(p) && p.length >= 2).slice(0, 80).map(p => [n(p[0]), n(p[1])]) : []);
const extrude = s => new ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 5 });
// Azar repetible: la misma semilla da siempre la misma roca.
const dice = seed => { let a = (Math.round(seed || 1) * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function rock(q) {
  const R = dice(q.seed), N = clamp(Math.round(q.sides || 18), 8, LIMITS.sides), P = []; for (let i = 0; i < N; i++) { const y = 1 - (2 * (i + 0.5)) / N, a = i * 2.399963 + (R() - 0.5) * 0.9, k = 0.72 + R() * 0.28, r = Math.sqrt(1 - y * y); P.push(new Vector3(Math.cos(a) * r * k, y * k, Math.sin(a) * r * k)); } return new ConvexGeometry(P);
}
function slab(q) {
  const R = dice(q.seed), N = clamp(Math.round(q.sides || 9), 5, LIMITS.sides), P = []; for (let i = 0; i < N; i++) { const a = ((i + (R() - 0.5) * 0.7) / N) * Math.PI * 2, k = 0.8 + R() * 0.2, c = Math.cos(a) * k, s = Math.sin(a) * k; P.push(new Vector3(c, 0, s), new Vector3(c * 0.92, 1, s * 0.92)); } return new ConvexGeometry(P);
}
// Macizo con volumen: el perfil da la cresta; el frente y la espalda bajan en caras quebradas.
function ridge(q) {
  const R = dice(q.seed), P = (q.points || []).map(p => [p[0], Math.max(0, p[1])]).sort((a, b) => a[0] - b[0]), S = P.length > 1 ? P : [[0, 0.35], [0.2, 0.8], [0.4, 0.65], [0.6, 1], [0.8, 0.6], [1, 0.25]], x0 = S[0][0], w = S.at(-1)[0] - x0 || 1, top = Math.max(...S.map(p => p[1])) || 1;
  const at = u => { const x = x0 + u * w; let i = 1; while (i < S.length - 1 && S[i][0] < x) i++; const [a, b] = [S[i - 1], S[i]], t = clamp((x - a[0]) / (b[0] - a[0] || 1), 0, 1); return Math.max(0.03, (a[1] + (b[1] - a[1]) * t) / top); };
  const us = [...new Set([...S.map(p => (p[0] - x0) / w), ...Array.from({ length: 11 }, (_, i) => i / 10)].map(u => +u.toFixed(3)))].sort((a, b) => a - b).filter((u, i, L) => !i || u - L[i - 1] > 0.02), e = q.steep ?? 0.5, rows = [[0.5, 0], [0.42 - 0.2 * (1 - e), 0.45], [0.3 - 0.2 * (1 - e), 0.84], [0, 1], [-0.25, 0.62], [-0.5, 0]];
  const C = us.map(u => { const h = at(u), bend = (R() - 0.5) * 0.16; return rows.map(([z, y], i) => new Vector3(u - 0.5 + (i % 5 && i !== 3 && u > 0 && u < 1 ? (R() - 0.5) * 0.05 : 0), h * y * (i === 3 || !y ? 1 : 0.88 + R() * 0.2), z + bend + (R() - 0.5) * 0.09)); }), v = [], tri = (a, b, c) => v.push(...a.toArray(), ...b.toArray(), ...c.toArray()), n = rows.length;
  for (let i = 0; i < C.length - 1; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n, a = C[i][j], b = C[i + 1][j], c = C[i + 1][k], d = C[i][k]; if ((i + j) % 2) { tri(a, b, c); tri(a, c, d); } else { tri(a, b, d); tri(b, c, d); } }
  for (let j = 1; j < n - 1; j++) { tri(C[0][0], C[0][j], C[0][j + 1]); tri(C.at(-1)[0], C.at(-1)[j + 1], C.at(-1)[j]); }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
}
function raw(q) {
  if (q.shape === 'rock') return rock(q); if (q.shape === 'slab') return slab(q); if (q.shape === 'ridge') return ridge(q);
  const s = clamp(Math.round(q.sides || 10), 3, LIMITS.sides), P = q.points || [];
  if (q.shape === 'cylinder') return new CylinderGeometry(0.5 * (q.taper ?? 1), 0.5, 1, s); if (q.shape === 'cone') return new CylinderGeometry(0, 0.5, 1, s);
  if (q.shape === 'sphere') return new IcosahedronGeometry(0.5, q.sides >= 20 ? 4 : q.sides >= 14 ? 2 : 1); if (q.shape === 'capsule') return new CapsuleGeometry(0.25, 0.5, 2, 8);
  if (q.shape === 'roof') return extrude(new Shape([[-0.5, 0], [0.5, 0], [0, 1]].map(p => new Vector2(...p)))); if (q.shape === 'wedge') return extrude(new Shape([[-0.5, 0], [0.5, 0], [0.5, 1]].map(p => new Vector2(...p)))).rotateY(Math.PI / 2);
  if (q.shape === 'arch') { const [w, h] = q.open || [0.7, 0.8], a = q.size[0] / q.size[1], x = clamp(w, 0.05, 0.95) / 2, top = clamp(h, 0.05, 0.97), spring = Math.max(0.02, top - x * a), o = new Shape([[-0.5, 0], [-x, 0]].map(p => new Vector2(...p))); o.lineTo(-x, spring); for (let i = 1; i < 8; i++) { const t = Math.PI - (i / 8) * Math.PI; o.lineTo(Math.cos(t) * x, spring + Math.sin(t) * (top - spring)); } o.lineTo(x, spring); o.lineTo(x, 0); o.lineTo(0.5, 0); o.lineTo(0.5, 1); o.lineTo(-0.5, 1); return extrude(o); }
  if (q.shape === 'prism' && P.length > 2) return extrude(new Shape(P.map(p => new Vector2(p[0], p[1])))); if (q.shape === 'profile' && P.length > 2) return extrude(new Shape(P.map(p => new Vector2(-p[0], p[1])))).rotateY(Math.PI / 2); if (q.shape === 'lathe' && P.length > 1) return new LatheGeometry(P.map(p => new Vector2(Math.max(0, p[0]), p[1])), s);
  if (q.shape === 'tube' && P.length > 1) return new TubeGeometry(new CatmullRomCurve3(P.map(p => new Vector3(...p))), clamp(P.length * 3, 4, 40), q.radius || 0.05, clamp(q.sides || 6, 3, 10));
  return new BoxGeometry();
}
// Cada pieza llena exactamente su caja: tamaño y centro mandan sobre los puntos.
export function pieceGeometry(q) {
  let g = raw(q); if (g.index) g = g.toNonIndexed(); g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new Vector3()), z = b.getSize(new Vector3()); g.translate(-c.x, -c.y, -c.z);
  g.scale(...['x', 'y', 'z'].map((k, i) => (q.size[i] / (z[k] || 1)) * (q.flip === k ? -1 : 1))); if (q.flip) { const a = g.attributes.position; for (let i = 0; i < a.count; i += 3) for (let k = 0; k < 3; k++) { const v = a.array[i * 3 + 3 + k]; a.array[i * 3 + 3 + k] = a.array[i * 3 + 6 + k]; a.array[i * 3 + 6 + k] = v; } } return g;
}
export const pieceMatrix = q => new Matrix4().compose(new Vector3(...q.p), new Quaternion().setFromEuler(new Euler(q.r[0] * D, q.r[1] * D, q.r[2] * D, 'YXZ')), new Vector3(1, 1, 1));
// Una sola malla por objeto; el atributo «piece» dice a qué pieza pertenece cada cara.
// En blanco, el color de cada pieza queda como un gris muy claro: ventanas y ruedas se leen sin pintar nada.
export const paper = (c, set) => { const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, v = (0.3 + 0.66 * Math.pow(y, 0.3)) * (set ? 0.86 : 1); return c.setRGB(v, v * 0.992, v * 0.97); };
export function buildGeometry(parts, white, set) {
  const L = parts.map((q, i) => ({ g: pieceGeometry(q).applyMatrix4(pieceMatrix(q)), c: white ? paper(new Color(q.color), set) : new Color(q.color), i })), N = L.reduce((s, x) => s + x.g.attributes.position.count, 0), pos = new Float32Array(N * 3), col = new Float32Array(N * 3), id = new Float32Array(N); let at = 0;
  for (const { g, c, i } of L) { const a = g.attributes.position; pos.set(a.array, at * 3); for (let k = 0; k < a.count; k++) { c.toArray(col, (at + k) * 3); id[at + k] = i; } at += a.count; g.dispose(); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(col, 3)); g.setAttribute('piece', new BufferAttribute(id, 1)); g.computeVertexNormals(); return g;
}
export function partsBox(parts) { const b = new Box3(), v = new Vector3(); for (const q of parts) { const m = pieceMatrix(q); for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) b.expandByPoint(v.set(x * q.size[0], y * q.size[1], z * q.size[2]).applyMatrix4(m)); } return b; }
// Caja del objeto con el origen en el centro de la base.
export function refit(o) { const b = partsBox(o.parts); o.size = [Math.max(-b.min.x, b.max.x) * 2, b.max.y, Math.max(-b.min.z, b.max.z) * 2].map(v => r3(Math.max(0.02, v))); }
// k es un factor o uno por eje; por eje solo se usa en rocas y terreno, que aguantan estirarse.
export function scaleParts(parts, k) { const K = Array.isArray(k) ? k : [k, k, k]; for (const q of parts) { q.p = q.p.map((v, i) => r3(v * K[i])); q.size = q.size.map((v, i) => Math.max(0.002, r3(v * K[i]))); if (q.radius) q.radius *= K[0]; } }

// ---------- lectura ----------
export function extractJSON(text) {
  const t = String(text).replace(/```(?:json)?/gi, ''), a = t.search(/[{[]/), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')); if (a < 0 || b <= a) throw new Error('La respuesta no trae la descripción de las piezas. Pega el texto completo que empieza con {.');
  const s = t.slice(a, b + 1); for (const x of [s, s.replace(/\/\/[^\n"]*$/gm, '').replace(/,\s*([}\]])/g, '$1')]) try { return JSON.parse(x); } catch { /* se prueba la versión limpia */ } throw new Error('La respuesta llegó cortada o mal escrita. Pide que la repita completa.');
}
const three = (a, d) => [0, 1, 2].map(i => n(Array.isArray(a) ? a[i] : undefined, d[i])), hex = c => { const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(c || '').trim()); return m ? '#' + (m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1]).toLowerCase() : '#b9b7b2'; };
export function readPart(q) {
  let shape = String(q.shape || 'box').toLowerCase(); shape = SHAPES[shape] ? shape : ALIAS[shape] || 'box'; const out = { shape, size: three(q.size, [1, 1, 1]).map(v => clamp(Math.abs(v), 0.005, 2000)), p: three(q.at ?? q.p ?? q.position, [0, 0.5, 0]).map(v => clamp(v, -5000, 5000)), r: three(q.rot ?? q.r ?? q.rotation, [0, 0, 0]), color: hex(q.color) };
  if (q.sides) out.sides = clamp(Math.round(n(q.sides, 10)), 3, LIMITS.sides); if (shape === 'cylinder' && q.taper !== undefined) out.taper = clamp(n(q.taper, 1), 0, 4); if (shape === 'arch' && Array.isArray(q.open)) out.open = [n(q.open[0], 0.7), n(q.open[1], 0.8)]; if (q.flip === 'x' || q.flip === 'z') out.flip = q.flip;
  if (NATURE.has(shape)) { out.seed = clamp(Math.round(n(q.seed, 1)), 1, 99999); if (shape === 'ridge') { const P = pts2(q.points); if (P.length > 1) out.points = P; out.steep = clamp(n(q.steep, 0.5), 0, 1); if (!q.p && out.p[1] < out.size[1] * 0.25) out.p[1] = out.size[1] / 2; } }
  if (['prism', 'profile', 'lathe'].includes(shape)) { out.points = pts2(q.points); if (out.points.length < (shape === 'lathe' ? 2 : 3)) { out.shape = shape === 'lathe' ? 'cylinder' : 'box'; delete out.points; } }
  if (shape === 'tube') { const P = (q.points || []).filter(Array.isArray).slice(0, 40).map(p => three(p, [0, 0, 0])); if (P.length < 2) out.shape = 'cylinder'; else { out.points = P; out.radius = clamp(n(q.radius, 0.05), 0.003, 50); if (!q.p) { const g = raw(out); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new Vector3()), given = three(q.at, [0, 0, 0]), at = c.distanceTo(new Vector3(...given)) < c.length() ? [0, 0, 0] : given; out.size = g.boundingBox.getSize(new Vector3()).toArray(); out.p = c.toArray().map((v, i) => v + at[i]); } } }
  out.size = out.size.map(v => Math.max(0.005, r3(v))); out.p = out.p.map(r3); out.r = out.r.map(r3); return out;
}
// Repeticiones y espejos se abren en piezas sueltas para poder tocarlas una a una.
export function expand(list) {
  const out = []; for (const q of Array.isArray(list) ? list : []) {
    if (!q || typeof q !== 'object') continue; const base = readPart(q), R = q.repeat || {}, k = clamp(Math.round(n(R.n ?? R.count, 1)), 1, 120), step = three(R.step, [0, 0, 0]), turn = n(R.turn, 0), c = [n(R.around?.[0]), n(R.around?.[1])], M = ['x', 'z'].filter(a => String(q.mirror || '').includes(a));
    for (let i = 0; i < k; i++) {
      const a = turn * i * D, x = base.p[0] - c[0], z = base.p[2] - c[1], e = { ...structuredClone(base), p: [c[0] + x * Math.cos(a) + z * Math.sin(a) + step[0] * i, base.p[1] + step[1] * i, c[1] - x * Math.sin(a) + z * Math.cos(a) + step[2] * i].map(r3), r: [base.r[0], r3(base.r[1] + turn * i), base.r[2]] }; if (e.seed) e.seed += i; let set = [e];
      for (const m of M) set = set.flatMap(s => { const f = structuredClone(s), j = m === 'x' ? 0 : 2; if (Math.abs(f.p[j]) < 1e-3) return [s]; f.p[j] *= -1; f.r = m === 'x' ? [f.r[0], -f.r[1], -f.r[2]] : [-f.r[0], -f.r[1], f.r[2]]; f.flip = f.flip ? undefined : m; if (!f.flip) delete f.flip; return [s, f]; });
      for (const s of set) if (out.length < LIMITS.parts) out.push(s);
    }
  } return out;
}
const DRESS = { astronaut: 'astronauta', helmet: 'casco', backpack: 'mochila', hat: 'sombrero' };
const POSE = { stand: 'pie', sit: 'sentado', crouch: 'agachado', lie: 'tumbado', point: 'senalar', arms_up: 'brazos', wave: 'saludar', hold: 'sostener' };
const tidy = b => { const [a, c, d, e] = b.map(Number); return [Math.min(a, d), Math.min(c, e), Math.max(a, d), Math.max(c, e)]; };
export function readScene(data) {
  const src = Array.isArray(data) ? data : data.items || data.objects || data.camera?.items || data.scene?.items || data.room?.items || (data.parts ? [data] : []), items = [];
  for (const q of src.slice(0, LIMITS.items)) {
    if (!q || typeof q !== 'object') continue; const it = { name: String(q.name || 'Elemento').slice(0, 60), en: String(q.en || '').replace(/["\n]/g, '').slice(0, 160), set: !!q.set, yaw: n(q.yaw), pitch: q.floating ? clamp(n(q.pitch), -90, 90) : 0, float: !!q.floating, ground: !!q.ground, wall: ['back', 'left', 'right'].includes(q.wall) ? q.wall : '', with: String(q.with || ''), box: Array.isArray(q.box) && q.box.length === 4 && q.box.every(v => Number.isFinite(+v)) ? tidy(q.box) : null, cut: !!q.cropped, at: Array.isArray(q.at) ? three(q.at, [0, 0, 0]) : null, height: n(q.height, 0) };
    if (q.person) { it.person = POSE[q.person.pose] || 'pie'; it.wear = DRESS[q.person.wear] || ''; it.height = clamp(it.height || 1.75, 0.4, 3); items.push(it); continue; }
    const ready = KIT[q.kit]?.parts && !(Array.isArray(q.parts) && q.parts.length); it.parts = ready ? kitParts(q.kit, items.length) : expand(q.parts); if (!it.parts.length) continue; if (ready) { const tall = partsBox(it.parts).getSize(new Vector3()).y, was = it.parts[0].color; if (it.height > 0) scaleParts(it.parts, clamp(it.height / tall, 0.05, 20)); if (q.color) for (const x of it.parts) if (x.color === was) x.color = hex(q.color); if (!it.en) it.en = KIT[q.kit].en; } const b = partsBox(it.parts), c = b.getCenter(new Vector3()); const sunk = !it.float && b.min.y < 0 && b.max.y > 0 && isNature(it); for (const p of it.parts) { p.p[0] = r3(p.p[0] - c.x); p.p[1] = r3(p.p[1] - (sunk ? 0 : b.min.y)); p.p[2] = r3(p.p[2] - c.z); } refit(it); it.height = it.size[1]; items.push(it);
    // Copias: misma pieza vista en otros lugares de la imagen. Cada una queda como objeto propio.
    const C = Array.isArray(q.copies) ? q.copies.filter(b => Array.isArray(b) && b.length === 4 && b.every(v => Number.isFinite(+v))) : [];
    C.slice(0, LIMITS.items - items.length).forEach((b, i) => { const c = structuredClone(it); c.name = `${it.name} ${i + 2}`; c.box = tidy(b); if (isNature(c)) { c.yaw += 67 * (i + 1); for (const p of c.parts) p.seed += 13 * (i + 1); } items.push(c); });
  }
  if (!items.length) throw new Error('La respuesta no trae ninguna pieza que se pueda construir.'); const C = data.camera || {}, W = (data.room || C.room)?.back; return { items, room: Array.isArray(W) && W.length === 4 && W.every(v => Number.isFinite(+v)) ? tidy(W) : null, tilt: Number.isFinite(C.tilt) ? clamp(C.tilt, -35, 89) : null, horizon: clamp(n(C.horizon, 0.5), -0.3, 1.3), lens: clamp(n(C.lens, 32), 14, 200) };
}

// ---------- perspectiva ----------
// El modelo dice dónde ve cada cosa; la distancia y la altura de cámara salen de la geometría.
const BODY_BOX = h => [h / 3, h, h / 4], sizeOf = it => it.size || BODY_BOX(it.height || 1.75), mid = a => { const s = [...a].sort((x, y) => x - y); return (s[s.length >> 1] + s[(s.length - 1) >> 1]) / 2; };
// Cámara en el origen a la altura eye, mirando hacia -Z con inclinación pitch.
const lensOf = (eye, pitch, lens, aspect) => { const long = 18 / lens, tanH = aspect >= 1 ? long : long * aspect, tanV = tanH / aspect, c = Math.cos(pitch), s = Math.sin(pitch); return { eye, pitch, lens, tanH, tanV, ray: (u, v) => { const x = (u * 2 - 1) * tanH, y = (1 - v * 2) * tanV; return [x, y * c + s, y * s - c]; }, see: (x, y, z) => { const Y = y - eye, d = Math.max(0.05, Y * s - z * c), v = Y * c + z * s; return [(x / d / tanH + 1) / 2, (1 - v / d / tanV) / 2]; } }; };
const cutSide = b => (Math.min(b[0], b[2]) < 0.02) - (Math.max(b[0], b[2]) > 0.98);
// Recuadro que ocuparía el objeto en la imagen.
function outline(cam, it, k, p) { const [w, h, d] = sizeOf(it), c = Math.cos(it.yaw * D), s = Math.sin(it.yaw * D); let x0 = 9, y0 = 9, x1 = -9, y1 = -9; for (const a of [-0.5, 0.5]) for (const b of [-0.5, 0.5]) for (const y of [0, h * k]) { const X = a * w * k, Z = b * d * k, q = cam.see(p[0] + X * c + Z * s, p[1] + y, p[2] - X * s + Z * c); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } return [x0, y0, x1, y1]; }
// Apoya el objeto en el plano y=base para que su borde inferior y su centro caigan donde se ven. Devuelve nulo si ahí no hay suelo.
function rest(cam, it, k = 1, base = 0) {
  const [x0, y0, x1, y1] = it.box, side = cutSide(it.box), tx = side > 0 ? x1 : side < 0 ? x0 : (x0 + x1) / 2; let u = tx, v = Math.min(y1, 1.2), p, o;
  for (let i = 0; i < 7; i++) { const r = cam.ray(u, v); if (r[1] > -0.004) return null; const t = Math.min(900, (base - cam.eye) / r[1]); if (t <= 0) return null; p = [r[0] * t, base, r[2] * t]; o = outline(cam, it, k, p); u += tx - (side > 0 ? o[2] : side < 0 ? o[0] : (o[0] + o[2]) / 2); v += (y1 - o[3]) * 0.9; }
  return { p, o };
}
// Cuánto más grande se ve que en la imagen, en logaritmo: [alto, ancho].
const excess = (it, o) => { const [x0, y0, x1, y1] = it.box, W = cutSide(it.box) !== 0, H = y0 < 0.015 || y1 > 0.985; return [H || (it.cut && !it.set) || (y1 - y0 < 0.02 && x1 - x0 > 0.02) ? null : Math.log((o[3] - o[1]) / Math.max(0.004, y1 - y0)), W || it.cut || x1 - x0 < 0.02 ? null : Math.log((o[2] - o[0]) / Math.max(0.004, x1 - x0))]; };
// Busca la cámara que mejor explica todos los objetos a la vez. La lectura del modelo pesa como pista, no como verdad.
export function findCamera(scene, aspect) {
  const L = scene.items.filter(it => it.box && !it.float && !it.wall && !it.with && (it.ground || (!isNature(it) && it.height > 0.3))), tan0 = (aspect >= 1 ? 18 / scene.lens : (18 / scene.lens) * aspect) / aspect, hint = scene.tilt === null ? Math.atan((scene.horizon - 0.5) * 2 * tan0) : -scene.tilt * D, trust = scene.tilt === null ? 45 : 30;
  const score = (pitch, lens) => {
    let eye = 1.6, cam, E = []; for (let i = 0; i < 6; i++) { cam = lensOf(eye, pitch, lens, aspect); E = L.map(it => { const q = rest(cam, it, 1, it.ground ? -it.height : 0); return q && { it, e: excess(it, q.o).filter(v => v !== null) }; }); const who = E.filter(q => q?.it.person && q.e.length).map(q => q.e[0]), all = (who.length ? who : E.flatMap(q => (q ? q.e : []))).filter(Number.isFinite); if (!all.length) break; const m = mid(all); eye = clamp(eye * Math.exp(m), 0.3, 400); if (Math.abs(m) < 0.004) break; }
    const bad = E.reduce((s, q) => s + (q ? (q.e.length ? q.e.reduce((a, v) => a + Math.min(0.8, Math.abs(v)), 0) / q.e.length : 0) : 0.9), 0) / Math.max(1, L.length), w = clamp(3 / Math.max(1, L.length), 0.35, 1.5); return { cam: lensOf(eye, pitch, lens, aspect), cost: bad + w * (((pitch - hint) / D / trust) ** 2 * 0.45 + Math.log(lens / scene.lens) ** 2 * 0.4) };
  };
  let best = score(hint, scene.lens); if (L.length < 3) return best.cam; const go = (p, l) => { if (p < -89 * D || p > 35 * D || l < 12 || l > 220) return; const q = score(p, l); if (q.cost < best.cost - 1e-6) best = q; };
  for (const a of [-30, -20, -13, -7, -3, 0, 3, 7, 13, 20]) for (const l of [0.65, 0.82, 1, 1.25, 1.6]) go(hint + a * D, scene.lens * l);
  for (let a = 2.5, l = 0.12; a > 0.1; a /= 1.8, l /= 1.8) for (let n = 0; n < 3; n++) { const { pitch, lens } = best.cam; go(pitch + a * D, lens); go(pitch - a * D, lens); go(pitch, lens * (1 + l)); go(pitch, lens / (1 + l)); }
  return best.cam;
}
// Recuadro en la imagen de un objeto ya colocado en la escena.
export const seenBox = (view, aspect, { size, yaw, p }, z0 = 6) => outline(lensOf(view.eye, view.pitch, view.lens, aspect), { size, yaw }, 1, [p[0], p[1], p[2] - z0]).map(r3);
// view fija la cámara de una reconstrucción anterior; un elemento con «fixed» conserva su lugar.
export function solve(scene, aspect, z0 = 6, view = null) {
  const cam = view ? lensOf(view.eye, view.pitch, view.lens, aspect) : findCamera(scene, aspect), { eye, pitch, tanH, tanV, ray } = cam, high = pitch < -12 * D, based = scene.items.some(it => it.ground);
  const span = it => (it.size ? Math.abs(Math.cos(it.yaw * D)) * it.size[0] + Math.abs(Math.sin(it.yaw * D)) * it.size[2] : 0), deep = it => (it.size ? Math.abs(Math.cos(it.yaw * D)) * it.size[2] + Math.abs(Math.sin(it.yaw * D)) * it.size[0] : 0);
  // Metros por unidad de profundidad: pie y tope sobre la misma vertical.
  const read = it => { if (!it.box) return null; const [x0, y0, x1, y1] = it.box, m = (x0 + x1) / 2, a = ray(m, y1), b = ray(m, y0), l = ray(x0, (y0 + y1) / 2), r = ray(x1, (y0 + y1) / 2), side = cutSide(it.box), e = side > 0 ? r : l; return { side, foot: a[1] / -a[2], top: b[1] / -b[2], x: a[0] / -a[2], edge: e[0] / -e[2], w: Math.abs(r[0] / -r[2] - l[0] / -l[2]) }; }, R = scene.items.map(read);
  // Lo que flota no toca el suelo: su distancia sale de comparar el tamaño real con el que ocupa en la imagen.
  // Más allá de 140 m se acerca y achica en proporción: desde la cámara se ve igual y la bruma no lo borra.
  const afloat = (it, q) => { const h = it.height || 1, zs = [h / Math.max(1e-4, q.top - q.foot), ...(it.size && !it.cut && q.w > 0 ? [span(it) / q.w] : [])], z = clamp(Math.sqrt(zs[0] * zs.at(-1)), 1.5, 1e6), a = it.pitch * D, y = it.yaw * D, c = [q.x * z, eye + ((q.foot + q.top) / 2) * z, z0 - z], up = [Math.sin(a) * Math.sin(y), Math.cos(a), Math.sin(a) * Math.cos(y)], g = Math.min(1, 140 / z), C = [0, eye, z0]; return { k: g, p: c.map((v, i) => r3(C[i] + (v - (up[i] * h) / 2 - C[i]) * g)) }; };
  // Base oculta o pegada al horizonte: ahí la base no mide nada y la distancia sale del tope.
  const hidden = (it, i, q) => { if (!q || it.at) return { k: 1, p: it.at || [0, 0, -4 - i] }; const h = it.height || 1, { top, foot, side } = q, z = clamp(top > 0.01 && h > eye ? (h - eye) / top : h / Math.max(0.01, top - foot), 2, 450); if (!isNature(it)) return { k: 1, p: [r3(q.x * z), 0, r3(z0 - z)] }; const kx = clamp((q.w * z) / span(it), 0.1, 10) * (it.cut && side ? 1.25 : 1), ky = h > eye ? 1 : Math.max(0.05, (eye + top * z) / h); return { k: ky, fit: [kx, ky, kx], p: [r3(side ? q.edge * z - (side * span(it) * kx) / 2 : q.x * z), 0, r3(z0 - z)] }; };
  // Rocas, hielo y montañas se estiran por eje hasta llenar su recuadro.
  const natural = (it, q, front) => { const w = span(it), d = deep(it), kx = clamp((q.w * front) / Math.max(w * 0.2, w - (q.w * d) / 2), 0.02, 40) * (it.cut && q.side ? 1.25 : 1), flat = it.parts.every(p => p.shape === 'slab') && q.top < -0.004, kz = flat ? clamp((Math.min(450, eye / -q.top) - front) / d, kx * 0.2, kx * 4) : kx, z = front + (d * kz) / 2, ky = flat ? clamp(kx, 0.05, 1.5) : clamp((eye + q.top * z) / it.height, 0.02, 40), x = q.side ? q.edge * z - (q.side * w * kx) / 2 : q.x * z, turn = Math.abs(Math.sin(it.yaw * D)) > 0.707; return { k: ky, fit: turn ? [kz, ky, kx] : [kx, ky, kz], p: [r3(x), 0, r3(z0 - z)] }; };
  // Lo demás se apoya en el suelo y se escala hasta que su silueta coincide.
  const stand = (it, base = 0) => { const lo = it.set ? 0.25 : 0.5, hi = it.set ? 4 : 2; let k = 1, q = rest(cam, it, k, base); if (!q) return null; for (let i = 0; i < 6; i++) { const e = excess(it, q.o), v = it.person ? [e[0]].filter(x => x !== null) : e.filter(x => x !== null); if (!v.length) break; const n = clamp(k * Math.exp((-0.9 * v.reduce((a, b) => a + b, 0)) / v.length), lo, hi), t = rest(cam, it, n, base); if (!t) break; k = n; q = t; } return { k, p: [r3(q.p[0]), r3(q.p[1]), r3(z0 + q.p[2])] }; };
  // Habitación: el muro del fondo se mide en la imagen y los demás salen de él.
  const room = scene.room && (() => { const [x0, y0, x1, y1] = scene.room, b = ray((x0 + x1) / 2, y1), t = ray((x0 + x1) / 2, y0), foot = b[1] / -b[2]; if (foot > -0.01) return null; const z = clamp(eye / -foot, 1.5, 120), X = u => { const r = ray(u, y1); return (r[0] / -r[2]) * z; }; return { z, x0: X(x0), x1: X(x1), h: clamp(eye + (t[1] / -t[2]) * z, 2, 40), left: x0 > 0.02, right: x1 < 0.98, roof: y0 > 0.02 }; })();
  const hang = (it, q) => { const v = it.wall === 'back' || !q ? 0 : it.wall === 'left' ? room.x0 : room.x1, m = ray((it.box[0] + it.box[2]) / 2, (it.box[1] + it.box[3]) / 2), z = clamp(v ? v / (m[0] / -m[2]) : room.z, 0.5, room.z), x = v || (m[0] / -m[2]) * z, k = clamp(((q.top - q.foot) * z) / it.height, 0.2, 5), out = (it.size[2] * k) / 2; return { k, yaw: v ? (it.wall === 'left' ? 90 : -90) : 0, p: [r3(x + (v ? (it.wall === 'left' ? out : -out) : 0)), r3(Math.max(0, eye + q.foot * z)), r3(z0 - z + (v ? 0 : out))] }; };
  const out = scene.items.map((it, i) => {
    const q = R[i]; if (it.fixed) return { ...it, k: 1, p: it.fixed }; if (!q) return { ...it, ...hidden(it, i) }; if (it.float) return { ...it, ...afloat(it, q) }; if (it.ground) { const g = stand(it, -it.height); if (g) return { ...it, ...g, p: [g.p[0], r3(-it.height * g.k), g.p[2]] }; const c = ray(0.5, 0.6), t = c[1] < -0.02 ? Math.min(300, eye / -c[1]) : 20; return { ...it, k: 1, p: [r3(c[0] * t), r3(-it.height), r3(z0 + c[2] * t)] }; }
    if (room && it.wall && it.size) return { ...it, ...hang(it, q) };
    if (q.foot >= -0.012 || (it.set && -q.foot < 0.03 && it.height > eye)) return { ...it, ...hidden(it, i, q) }; if (isNature(it) && !high) return { ...it, ...natural(it, q, Math.min(it.set ? 450 : 150, eye / -q.foot)) }; return { ...it, ...(stand(it) || hidden(it, i, q)) };
  });
  // Un edificio no puede invadir lo que está delante: retrocede por la misma línea de visión y crece en proporción.
  if (!high && !based) for (const b of out) { if (b.fixed || !b.set || !b.box || b.float || b.wall || isNature(b) || b.height * b.k < 2.2) continue; let f = 1; const w = span(b) * b.k / 2, hd = deep(b) * b.k / 2, d = z0 - b.p[2]; for (const o of out) { if (o.set || o.with || o.float || o.wall || !o.box) continue; const s = (o.size ? Math.max(o.size[0], o.size[2]) * o.k : 0.6) / 2, e = z0 - o.p[2]; if (Math.abs(o.p[0] - b.p[0]) < w + s && e + s > d - hd && e < d + hd) f = Math.max(f, (e + s + 0.4) / Math.max(0.5, d - hd)); } f = Math.min(f, 3); if (f > 1) { b.k *= f; b.p = [r3(b.p[0] * f), 0, r3(z0 - d * f)]; } }
  // Lo que va sobre otra cosa se apoya en su tope; si no cae encima, toma su distancia y conserva su lugar en la imagen.
  out.forEach((it, i) => { const h = it.with && out.find(x => x !== it && x.name === it.with), q = R[i]; if (it.fixed || !h || h.ground || it.wall || it.float) return; const top = h.p[1] + h.height * h.k, on = q && it.box && top < eye ? stand(it, top) : null; if (on && Math.abs(on.p[2] - h.p[2]) < (deep(h) * h.k) / 2 + 0.1 && Math.abs(on.p[0] - h.p[0]) < (span(h) * h.k) / 2 + 0.1) return void Object.assign(it, on, { fit: undefined }); const z = z0 - h.p[2]; it.p = [q ? r3(q.x * z) : h.p[0], q ? r3(Math.max(0, eye + q.foot * z)) : 0, r3(h.p[2] + 0.02)]; if (q && !it.cut) { it.k = clamp(((q.top - q.foot) * z) / it.height, 0.4, 2.5); it.fit = undefined; } });
  // Nada atraviesa los muros: se acerca por su línea de visión, así se ve igual desde la cámara.
  if (room) for (const it of out) { if (it.fixed || it.wall || it.float || !it.box) continue; const [w, , d] = sizeOf(it), c = Math.abs(Math.cos(it.yaw * D)), n = Math.abs(Math.sin(it.yaw * D)), hw = ((w * c + d * n) * it.k) / 2, hd = ((w * n + d * c) * it.k) / 2, z = z0 - it.p[2]; let g = Math.min(1, room.z / (z + hd)); if (room.left && room.x0 < 0 && it.p[0] - hw < room.x0) g = Math.min(g, room.x0 / (it.p[0] - hw)); if (room.right && room.x1 > 0 && it.p[0] + hw > room.x1) g = Math.min(g, room.x1 / (it.p[0] + hw)); if (g < 1) { g = Math.max(0.3, g); it.k *= g; if (it.fit) it.fit = it.fit.map(v => v * g); it.p = [r3(it.p[0] * g), it.p[1], r3(z0 - z * g)]; } }
  // La base crece lo justo para sostener todo lo que se apoya en ella.
  for (const b of out) { if (!b.ground || !b.size || b.fixed) continue; const c = Math.cos(b.yaw * D), n = Math.sin(b.yaw * D), free = b.cut || cutSide(b.box || [0.5, 0, 0.5, 1]) !== 0 || (b.box && b.box[3] > 0.985), lim = [[-b.size[0] * b.k / 2, b.size[0] * b.k / 2], [-b.size[2] * b.k / 2, b.size[2] * b.k / 2]], was = structuredClone(lim); for (const o of out) { if (o === b || o.float || o.ground || !o.box) continue; const [w, , d] = sizeOf(o), m = (Math.min(w, d) * o.k) / 2, x = o.p[0] - b.p[0], z = o.p[2] - b.p[2], q = [x * c - z * n, x * n + z * c]; q.forEach((v, i) => { const wide = (was[i][1] - was[i][0]) * (free ? 1.5 : 0.4); lim[i][0] = Math.max(was[i][0] - wide, Math.min(lim[i][0], v - m)); lim[i][1] = Math.min(was[i][1] + wide, Math.max(lim[i][1], v + m)); }); } const mx = (lim[0][0] + lim[0][1]) / 2, mz = (lim[1][0] + lim[1][1]) / 2; b.fit = [(lim[0][1] - lim[0][0]) / b.size[0], b.k, (lim[1][1] - lim[1][0]) / b.size[2]]; b.p = [r3(b.p[0] + mx * c + mz * n), b.p[1], r3(b.p[2] - mx * n + mz * c)]; }
  if (room && !view) { const T = 0.15, len = room.z + 2, zc = z0 - room.z + len / 2, W = room.x1 - room.x0, add = (name, en, size, p) => out.push({ name, en, set: true, shell: true, hide: name === 'Techo', yaw: 0, pitch: 0, k: 1, height: size[1], size, p: p.map(r3), parts: [readPart({ shape: 'box', size, at: [0, size[1] / 2, 0], color: '#d8d6d0' })] }); add('Muro del fondo', 'the back wall of the room', [W, room.h, T], [(room.x0 + room.x1) / 2, 0, z0 - room.z - T / 2]); if (room.left) add('Muro izquierdo', 'the left wall of the room', [T, room.h, len], [room.x0 - T / 2, 0, zc]); if (room.right) add('Muro derecho', 'the right wall of the room', [T, room.h, len], [room.x1 + T / 2, 0, zc]); if (room.roof) add('Techo', 'the ceiling of the room', [W, T, len], [(room.x0 + room.x1) / 2, room.h, zc]); }
  return { items: out, camera: { p: [0, r3(eye), z0], look: [0, r3(eye + Math.sin(pitch) * 8), r3(z0 - Math.cos(pitch) * 8)] }, tanH, tanV, eye, pitch, lens: cam.lens };
}

// ---------- encargo ----------
const FORMAT = () => `Return ONLY one JSON object, no prose and no code fences.
{"camera":{"tilt":0,"horizon":0.5,"lens":35},"items":[{"name":"short name in Spanish","en":"plain English description for a video prompt, with article","set":false,"yaw":0,"box":[x0,y0,x1,y1],"cropped":false,"floating":false,"parts":[ ... ]}]}

Each item is built in its own local space: metres, Y up, base at y=0, centred on x=0 z=0, its front facing +Z.
Part: {"shape":"box","size":[width,height,depth],"at":[x,y,z],"rot":[0,0,0],"color":"#rrggbb"}
- "at" is the CENTRE of the part. "rot" is in degrees. "size" is the full bounding box before rotation.
- Shapes: box; cylinder (optional "taper": top radius / bottom radius, "sides"); cone; sphere; capsule; roof (gable, ridge along Z); wedge (ramp); arch (wall with an arched opening, "open":[width ratio, height ratio]); prism ("points":[[x,y],...] outline seen from the front, extruded along Z); lathe ("points":[[radius,y],...]); tube ("points":[[x,y,z],...] in metres, in the item's own space, and "radius"; no "size" and no "at").
- profile ("points":[[z,y],...] outline seen from the side, front towards +z, extruded across the width): the right shape for vehicle bodies, sofas, stairs. Its size is still [width,height,length], no rotation needed.
- Nature has its own faceted shapes; never use prism, profile or box for it: rock (irregular faceted boulder, iceberg, asteroid), slab (thin irregular plate: ice floe, flat stone, snow bank, water surface), ridge (mountain, cliff or glacier with real depth; "points":[[x,y],...] is its skyline from left to right, 5 to 12 points, "steep" 0 gentle to 1 vertical cliff). All accept "seed": any integer, a different one for each part. Combine 2 to 4 for big icebergs and massifs.
- sphere accepts "sides":24 for a big smooth ball. Anything laid on a ball must stick out of it: a disc inside its curve is invisible.
- Giant eye, 10 m, built facing +Z and turned with the item yaw towards where the pupil looks: {"shape":"sphere","sides":24,"size":[10,10,10],"at":[0,5,0]}, iris {"shape":"sphere","sides":24,"size":[6,6,2.4],"at":[0,5,4.3],"color":"#8a8f98"}, pupil {"shape":"sphere","sides":24,"size":[2.8,2.8,1.2],"at":[0,5,5.1],"color":"#15171a"}
- Leafy crowns and smoke: 4 to 8 overlapping spheres of different sizes. Fire: 5 to 9 slim cones of different heights, slightly tilted.
- "repeat":{"n":6,"step":[x,y,z]} copies along a line. "repeat":{"n":8,"turn":45,"around":[x,z]} copies around a vertical axis (default 0,0). "mirror":"x" adds the mirrored copy.
- Worked examples of the expected level (adapt proportions to what you see, do not copy):
  wedge sports car, 1.9 wide 1.1 high 4.3 long: {"shape":"profile","size":[1.9,0.55,4.3],"at":[0,0.47,0],"points":[[2.15,0],[2.15,0.22],[0.9,0.5],[-2.0,0.6],[-2.15,0.45],[-2.15,0]]}, {"shape":"profile","size":[1.5,0.4,2.3],"at":[0,0.92,-0.15],"points":[[1.15,0],[0.15,1],[-0.55,1],[-1.15,0]],"color":"#22272e"}, {"shape":"cylinder","size":[0.66,0.28,0.66],"at":[0.87,0.33,1.35],"rot":[0,0,90],"mirror":"xz","color":"#1a1a1a"}, {"shape":"box","size":[1.7,0.06,0.35],"at":[0,1.0,-1.95]}
  palm, 7 m: {"shape":"tube","points":[[0,0,0],[0.15,3,0],[0.6,7,0]],"radius":0.15}, {"shape":"box","size":[0.5,0.07,2.0],"at":[0.6,7.0,0.95],"rot":[12,0,0],"repeat":{"n":9,"turn":40,"around":[0.6,0]}}, {"shape":"box","size":[0.36,0.06,1.5],"at":[0.6,6.35,2.35],"rot":[50,0,0],"repeat":{"n":9,"turn":40,"around":[0.6,0]}}
  arcade: {"shape":"arch","size":[3,4.6,0.5],"at":[-4.5,2.3,5.2],"open":[0.72,0.86],"repeat":{"n":3,"step":[3,0,0]}} standing at least 1.5 m in front of a recessed wall
- READY-MADE CATALOGUE. When the thing has the same overall silhouette as one of these, use "kit":"id" instead of "parts": it looks better than anything built from boxes. Give "height" in metres when it differs, and "color" for its main colour. Listed as id: what it is, width x height x depth. All face +Z. Build with parts only what is not here or clearly has another shape:
${kitList()}
- People are never built from parts: {"name":"...","en":"...","box":[...],"height":1.75,"person":{"pose":"stand|sit|crouch|lie|point|arms_up|wave|hold","wear":"none|astronaut|helmet|backpack|hat"}}`;
const RULES = `This is a blockout for directing cameras, not a finished model. What matters: recognisable silhouette, real-world size in metres, correct proportions, clear front. Skip texture, text, logos and tiny details. Use the fewest parts that make each thing recognisable at a glance: usually 4 to 25 lines of parts per item, using repeat and mirror. The model is shown in plain white, so only relief and silhouette read: windows, doors, arches and wheels must stick out or sink in by at least 0.12 m, never lie flush. Give large buildings their real massing: separate blocks of different height and depth, roofs with eaves, not one box. Parts must touch or overlap; nothing floats unless it does in reality. Build complete solid volumes, including the sides the image does not show.`;
const placing = aspect => `Placement comes from the image (aspect ${aspect.toFixed(3)}), so measure carefully. The magenta grid and its numbers were drawn on top as a ruler, one line every 0.1; read coordinates from it and never build it:\n- "box" is where the item appears, as fractions of the image: x0 left, y0 top, x1 right, y1 bottom, with y growing downwards. y1 must be the line where the item touches the ground. Check each of the four edges against the image before writing it.\n- "floating": true for anything in the air (planet, giant eye, asteroid, bird, ship). Its box is just its outline and its real size sets its distance, so give a believable size in metres. Optional "pitch": degrees its front tilts down.\n- "box" covers only the item itself, never the flames, smoke, shadow or reflection around it.
- "with": the exact "name" of another item when this one sits on it, in it or burns on it (fire on a car, lamp on a table).
- "cropped": true if the image edge cuts the item or something hides its base or top.\n- Build everything with its front to +Z at yaw 0 first; "yaw" then turns the finished item: 0 means its front looks at the camera, 90 means its front looks to the right of the image, -90 to the left, 180 away. For vehicles first decide which side of the image the nose is on: nose to the left is negative, a full side view is -90 or 90, a three-quarter view is around -55 or 55.\n- "tilt" is how many degrees the camera looks down: 0 level, 10 to 20 slightly raised, 30 to 45 isometric or diorama view, 90 straight down, negative when it looks up. Judge it from how much of the tops of things you see.\n- Real sizes matter more than anything: camera height and every distance are computed from them. Keep them consistent between items (a door is 2 m, a car 4.3 m long, a chair 0.9 m).\n- Diorama, floating island or cut-out block of terrain that carries the rest: one item with "ground":true, a thick base with a flat top and nothing else on it; its box covers the whole base. Its size must hold everything standing on it. If a corner of the base points at the camera, as in isometric views, its yaw is about 45, and the buildings lined up with it turn by the same angle or that angle minus 90. Do not use "ground" for normal scenes with endless ground.\n- Interior: never build walls, floor or ceiling as items. Add at the top level "room":{"back":[x0,y0,x1,y1]}, the rectangle of the back wall in the image, floor line at y1 and ceiling line at y0; the program builds the room. Windows, doors, pictures and anything mounted on a wall get "wall":"back", "left" or "right", are built facing +Z and thin.\n- "horizon" is the image height (0 top, 1 bottom) of the eye-level line, where receding horizontal lines meet: the far edge of open water or flat ground lies on it or just below it. Everything standing on the ground has its y1 below that line. "lens" is the full-frame focal length you estimate.`;
export function brief(kind, { text = '', aspect = 1, current } = {}) {
  const extra = text ? `\nDirector's note (follow it): ${text}` : '', head = 'You are the blockout artist of a film previs tool. ';
  if (kind === 'lugar') return `${head}Look at the attached image and rebuild the whole place as separate low-poly items the director can move one by one.${extra}\n\n${RULES}\n\nSplit by what a director would move or frame: each building, vehicle, tree, large prop or person is its own item. Fire and smoke are items too, as a few cones or spheres. Return every distinct thing you can see, 6 to 30 items, the most important first. Each mountain mass, cliff, iceberg and building is separate; never merge different things or a group of loose things into one item.
Repeated similar things (floating rocks, ice floes, trees): write one item and add "copies":[[x0,y0,x1,y1],...] with the box of each other one; each copy becomes its own object. List up to 25, largest first, tiny specks out. Mark buildings, ground features and vegetation with "set":true. Do not build sky or flat ground; do include pools, steps, kerbs and platforms as thin parts.\n\n${placing(aspect)}\n\n${FORMAT()}`;
  if (kind === 'objeto') return `${head}Look at the attached image and rebuild ONLY its main subject as one low-poly item, seen from its front. Ignore the background.${extra}\n\n${RULES}\n\nReturn exactly one item, without "box".\n\n${FORMAT()}`;
  if (kind === 'cambio') return `${head}Modify this existing item as the director asks and return the complete updated item. Keep every part that is not affected exactly as it is.\n\nRequest: ${text}\n\nCurrent item:\n${JSON.stringify(current)}\n\n${RULES}\n\nReturn exactly one item, without "box". In the current item "p" and "r" mean "at" and "rot".\n\n${FORMAT()}`;
  return `${head}Build what the director describes as low-poly items: ${text}\n\n${RULES}\n\nIf it is one thing, return one item. If it is a place or a group, return separate items the director can move, each with "at":[x,0,z] in metres on the ground (camera looks from +Z towards -Z, keep the group centred near 0,0) and "set":true for buildings, ground features and vegetation. Do not use "box".\n\n${FORMAT()}`;
}

// Revisión por objeto: el modelo compara la imagen con la maqueta y devuelve solo lo que hay que cambiar.
export const reviewBrief = (list, { aspect = 1, text = '', single = false } = {}) => `You are checking the 3D blockout of a film previs tool against its reference image.${text ? `\nDirector's note (follow it): ${text}` : ''}

${single ? 'The attached picture has two halves: the TOP half is the ORIGINAL and the BOTTOM half is the BLOCKOUT' : 'Two images are attached. The first is the ORIGINAL. The second is the BLOCKOUT'}, rendered from the same camera in plain white. The numbered tags in the BLOCKOUT are the ids of the items; they are not part of the scene.

Current items, one per line. "box" is where the item is seen now in the BLOCKOUT and "faces" is where its front looks now. "off":true means the program measured that it is not where it should be. "hidden":true means it cannot be seen. "locked":true means the director placed it by hand: never change or remove it.
${list.map(x => JSON.stringify(x)).join('\n')}

Go through the ORIGINAL region by region and compare. Report only clear differences, the most visible first:
1. Missing: something evident in the ORIGINAL that no item represents.${single ? ' Skip these.' : ' Add it.'}
2. Facing: check "faces" of every person, vehicle, eye and building against the ORIGINAL. If the ORIGINAL shows the front of something (pupil, face, windscreen, door) and "faces" says away, it is wrong. Return its new "yaw", and "pitch" for floating things: degrees its front tilts down.
3. Place or size: ${single ? 'skip these.' : 'return its correct "box", measured in the ORIGINAL.'}
4. Shape: a silhouette that does not read as the thing it is, like a boat that looks like a box. Return a catalogue "kit" or complete new "parts" for that item only.
5. Invented or duplicated: remove it.
Start with the inventory "seen": every main thing in the ORIGINAL, one by one from left to right, counting separately things of the same kind (three houses are three entries). For each: what it is with its position, the id that represents it or null, and a verdict: "ok", "facing", "place", "shape" or "missing". Look at the BLOCKOUT before writing "ok": would a stranger recognise that shape? Every entry that is not "ok" needs its change in "fix" or "add". What is "ok" stays out of "fix".

Return ONLY one JSON object:
{"seen":[["red house, back left",null,"missing"],["rowing boat, right",4,"shape"],["taxi",7,"ok"]],"fix":[{"id":3,"yaw":-35},{"id":5,"box":[x0,y0,x1,y1]},{"id":4,"kit":"bote","yaw":70},{"id":8,"parts":[ ... ]}],"add":[ full items ],"remove":[12]}
At most 12 in "fix" and 12 in "add". A fix carries only the fields that change. ${single ? 'Never return "box" and leave "add" empty.' : 'All coordinates are fractions of the ORIGINAL, 0 to 1.'} Items in "add" and any "parts" follow the format below, without "camera".

${RULES}

${placing(aspect)}

${FORMAT()}`;
export function readReview(data, single) {
  if (!data || Array.isArray(data) || !['fix', 'add', 'remove'].some(k => Array.isArray(data[k]))) throw new Error('La respuesta no trae una revisión.');
  const L = k => (Array.isArray(data[k]) ? data[k] : []), okBox = b => Array.isArray(b) && b.length === 4 && b.every(v => Number.isFinite(+v));
  const fix = L('fix').slice(0, 20).filter(q => q && Number.isInteger(+q.id)).map(q => { const o = { id: +q.id }; if (!single && okBox(q.box)) o.box = tidy(q.box); if (Number.isFinite(q.yaw)) o.yaw = q.yaw; if (Number.isFinite(q.pitch)) o.pitch = clamp(q.pitch, -90, 90); if ((Array.isArray(q.parts) && q.parts.length) || KIT[q.kit]?.parts) { const it = readScene({ items: [{ name: 'x', parts: q.parts, kit: q.kit, height: q.height, color: q.color }] }).items[0]; o.parts = it.parts; o.size = it.size; } if (q.person) Object.assign(o, { person: POSE[q.person.pose] || 'pie', wear: DRESS[q.person.wear] || '' }); return o; }).filter(o => Object.keys(o).length > 1);
  const add = !single && L('add').length ? (() => { try { return readScene({ items: L('add').slice(0, 20) }).items.filter(it => it.box); } catch { return []; } })() : [];
  return { fix, add, remove: L('remove').map(Number).filter(Number.isInteger) };
}
// Encargo para la IA de imágenes: un fotograma que después se separa bien en objetos.
export const framePrompt = text => `Low-poly 3D scene render, 16:9 wide shot. Scene: ${text.trim()}

Style: untextured faceted low-poly geometry with flat shading, large clean polygons, matte light grey clay materials, a slightly different grey for each object, soft daylight from one side with gentle shadows.
Composition: one-point eye-level camera, 35 mm lens, level horizon clearly visible. Every main object is complete inside the frame, with its base visible on the ground and clear space around it. Objects do not overlap each other. Strong, simple silhouettes against the background.
Avoid: fog, haze, depth of field, motion blur, reflections, textures, small debris, text, logos, borders, people or objects cut by the frame.`;
