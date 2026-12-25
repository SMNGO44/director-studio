// Modelo del proyecto: datos puros y muestreo determinista. Nada de DOM ni de renderer.
import { Matrix4, Vector3, Quaternion, Euler } from 'three';
import { eyeShift } from './rig.js';

export const FPS = 24;
export const RAD = Math.PI / 180;
export const uid = p => p + '_' + Math.random().toString(36).slice(2, 9);
export const clone = v => JSON.parse(JSON.stringify(v));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export const RATIOS = { '16:9': 16 / 9, '21:9': 21 / 9, '2.39:1': 2.39, '1.85:1': 1.85, '4:3': 4 / 3, '1:1': 1, '3:4': 3 / 4, '9:16': 9 / 16 };
// HappyWan solo acepta algunas proporciones: las demás salen a cuadro abierto y se recortan en montaje.
export const apiRatio = a => ({ '2.39:1': '21:9', '1.85:1': '16:9' }[a] || a);
export const SIZES = {
  '480P': { '16:9': [854, 480], '4:3': [752, 560], '1:1': [640, 640], '3:4': [560, 752], '9:16': [480, 854], '21:9': [992, 432] },
  '720P': { '16:9': [1280, 720], '4:3': [1112, 834], '1:1': [960, 960], '3:4': [834, 1112], '9:16': [720, 1280], '21:9': [1470, 630] },
  '1080P': { '16:9': [1920, 1080], '4:3': [1664, 1248], '1:1': [1440, 1440], '3:4': [1248, 1664], '9:16': [1080, 1920], '21:9': [2206, 946] },
};
export const outputSize = p => SIZES[p.res][apiRatio(p.aspect)];

export const EASES = {
  lineal: t => t,
  suave: t => t * t * (3 - 2 * t),
  entrada: t => t * t,
  salida: t => 1 - (1 - t) * (1 - t),
  corte: t => (t < 1 ? 0 : 1),
};

// size: ancho, alto, fondo en metros. en: nombre para el prompt.
export const TYPES = {
  human: { label: 'Personaje', cat: 'Personajes', size: [0.6, 1.8, 0.4], color: '#c8643c', en: 'figure' },
  crowd: { label: 'Grupo de extras', cat: 'Personajes', size: [5, 1.8, 3], color: '#8c8f97', en: 'group of extras' },
  animal: { label: 'Cuadrúpedo', cat: 'Personajes', size: [0.6, 1.5, 2.2], color: '#8a6a4c', en: 'animal' },
  car: { label: 'Automóvil', cat: 'Vehículos', size: [1.9, 1.45, 4.5], color: '#4d7ea8', en: 'car' },
  truck: { label: 'Camión', cat: 'Vehículos', size: [2.5, 3.2, 8], color: '#a88c4d', en: 'truck' },
  plane: { label: 'Avión', cat: 'Vehículos', size: [34, 11, 37], color: '#d0d4da', en: 'aircraft' },
  ship: { label: 'Nave', cat: 'Vehículos', size: [28, 6, 44], color: '#4a5270', en: 'spaceship' },
  drone: { label: 'Dron', cat: 'Vehículos', size: [1, 0.3, 1], color: '#3f4652', en: 'drone' },
  building: { label: 'Edificio', cat: 'Escenario', size: [12, 30, 12], color: '#7d8590', en: 'building' },
  room: { label: 'Habitación', cat: 'Escenario', size: [6, 2.8, 5], color: '#a39a8c', en: 'room' },
  wall: { label: 'Muro', cat: 'Escenario', size: [4, 2.8, 0.2], color: '#a39a8c', en: 'wall' },
  door: { label: 'Puerta', cat: 'Escenario', size: [1.1, 2.2, 0.2], color: '#76543a', en: 'door' },
  window: { label: 'Ventana', cat: 'Escenario', size: [1.6, 1.4, 0.15], color: '#8fb4c4', en: 'window' },
  stairs: { label: 'Escalera', cat: 'Escenario', size: [1.6, 2.4, 3.6], color: '#8d8a85', en: 'staircase' },
  rocks: { label: 'Campo de rocas', cat: 'Escenario', size: [80, 8, 60], color: '#96543f', en: 'rock field' },
  rock: { label: 'Roca', cat: 'Escenario', size: [2, 1.4, 2], color: '#96543f', en: 'rock' },
  tree: { label: 'Árbol', cat: 'Escenario', size: [3.4, 6, 3.4], color: '#4f7048', en: 'tree' },
  planet: { label: 'Planeta', cat: 'Escenario', size: [40, 40, 40], color: '#d9b27c', en: 'planet' },
  table: { label: 'Mesa', cat: 'Utilería', size: [1.6, 0.75, 0.9], color: '#7a5a40', en: 'table' },
  chair: { label: 'Silla', cat: 'Utilería', size: [0.5, 0.95, 0.5], color: '#5e4a3a', en: 'chair' },
  box: { label: 'Cubo', cat: 'Utilería', size: [1, 1, 1], color: '#9aa0a8', en: 'box' },
  sphere: { label: 'Esfera', cat: 'Utilería', size: [1, 1, 1], color: '#9aa0a8', en: 'sphere' },
  cylinder: { label: 'Cilindro', cat: 'Utilería', size: [1, 1, 1], color: '#9aa0a8', en: 'cylinder' },
  cone: { label: 'Cono', cat: 'Utilería', size: [1, 1, 1], color: '#9aa0a8', en: 'cone' },
  point: { label: 'Luz puntual', cat: 'Luz y atmósfera', size: [0.3, 0.3, 0.3], color: '#ffd7a0', en: 'practical light' },
  spot: { label: 'Foco', cat: 'Luz y atmósfera', size: [0.4, 0.4, 0.4], color: '#fff0d8', en: 'spotlight' },
  fog: { label: 'Banco de niebla', cat: 'Luz y atmósfera', size: [14, 3, 8], color: '#d8dde2', en: 'fog bank' },
  build: { label: 'Volumen', cat: '', size: [1, 1, 1], color: '#b9b7b2', en: 'model' },
  image: { label: 'Imagen', cat: '', size: [2, 2, 0.02], color: '#ffffff', en: 'picture plate' },
  model: { label: 'Modelo GLB', cat: '', size: [1, 1, 1], color: '#b8bcc4', en: 'model' },
};
export const SET_TYPES = new Set(['building', 'room', 'wall', 'door', 'window', 'stairs', 'rocks', 'rock', 'tree', 'planet', 'fog', 'point', 'spot']);
export const isSet = o => SET_TYPES.has(o.type) || !!o.isSet;
export const LIGHT_TYPES = new Set(['point', 'spot']);

export const POSES = {
  pie: 'De pie', sentado: 'Sentado', agachado: 'Agachado', tumbado: 'Tumbado', senalar: 'Señalar',
  brazos: 'Brazos arriba', saludar: 'Saludar', sostener: 'Sostener objeto', arriba: 'Mirar arriba', abajo: 'Mirar abajo',
};
export const POSES_EN = {
  pie: 'stands', sentado: 'sits down', agachado: 'crouches', tumbado: 'lies on the ground', senalar: 'points ahead',
  brazos: 'raises both arms', saludar: 'waves', sostener: 'holds an object in both hands', arriba: 'looks up', abajo: 'looks down',
};
// Ángulos en grados. drop baja la cadera como fracción de la altura.
export const RIG = {
  pie: {}, sentado: { hip: -88, knee: 88, drop: 0.26, sh: -28, el: -45 }, agachado: { hip: -105, knee: 130, drop: 0.3, spine: 28, sh: -40, el: -50 },
  tumbado: { lie: 1, drop: 0.46 }, senalar: { shR: -88, elR: 0 }, brazos: { sh: -168, el: -12 }, saludar: { shR: -150, elR: -50 },
  sostener: { sh: -42, el: -68 }, arriba: { head: -32 }, abajo: { head: 32 },
};
const RIG_KEYS = ['hip', 'knee', 'drop', 'spine', 'sh', 'el', 'shR', 'elR', 'lie', 'head'];
const rigOf = name => {
  const r = RIG[name] || {};
  return Object.fromEntries(RIG_KEYS.map(k => [k, r[k] ?? (k === 'shR' ? r.sh : k === 'elR' ? r.el : 0) ?? 0]));
};

export const LIGHTING = {
  atardecer: { label: 'Atardecer', en: 'low golden sunset light, long shadows', top: '#6d7fa8', hor: '#f6b27c', sun: '#ffcf94', az: 128, el: 13, int: 3, amb: 1.1, ground: '#b0694d', fog: 0.0055 },
  dia: { label: 'Día', en: 'clear daylight', top: '#5f92c4', hor: '#d3e2ea', sun: '#fff5e2', az: 40, el: 52, int: 3, amb: 1.5, ground: '#9a9484', fog: 0.002 },
  nublado: { label: 'Nublado', en: 'soft overcast light, no hard shadows', top: '#8d989f', hor: '#c3cacc', sun: '#e6ecef', az: 20, el: 65, int: 1.1, amb: 2.2, ground: '#85867f', fog: 0.008 },
  noche: { label: 'Noche', en: 'cold moonlit night, deep shadows', top: '#080c18', hor: '#1c2a42', sun: '#9fb9e8', az: -50, el: 38, int: 1.2, amb: 0.45, ground: '#39404a', fog: 0.007 },
  contraluz: { label: 'Contraluz', en: 'strong backlight, subjects near silhouette', top: '#8b8f98', hor: '#f3e3cb', sun: '#fff0d0', az: 180, el: 16, int: 4, amb: 0.5, ground: '#77706a', fog: 0.01 },
  interior: { label: 'Interior neutro', en: 'neutral interior lighting', top: '#3b3d41', hor: '#55585c', sun: '#fff1dd', az: 30, el: 60, int: 1.6, amb: 1.5, ground: '#77736c', fog: 0 },
  espacio: { label: 'Espacio', en: 'hard single-source sunlight in black space', top: '#030409', hor: '#0a0d18', sun: '#ffffff', az: 70, el: 25, int: 3.4, amb: 0.3, ground: '#2c2e36', fog: 0 },
};

export const REF_CATS = {
  personaje: ['Personaje', 'the identity, face, proportions and costume of'],
  entorno: ['Entorno', 'the location, architecture and surfaces of'],
  vehiculo: ['Vehículo', 'the design, materials and markings of'],
  objeto: ['Objeto', 'the design and materials of'],
  luz: ['Luz', 'the lighting, time of day and atmosphere for'],
  estilo: ['Look', 'the colour palette, texture and photographic finish for'],
};

export function makeObject(type, over = {}) {
  const T = TYPES[type];
  return {
    id: uid('o'), type, name: T.label, desc: '', color: T.color, size: [...T.size],
    p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1], keys: [], acts: [], from: 0, to: null,
    visible: true, locked: false, parent: '', bone: '', orient: false, lookAt: '', ...over,
  };
}
export function makeTake(over = {}) {
  return {
    id: uid('t'), name: 'Toma A', sensor: 36, fstop: 4, focus: 0, shutter: 180, ev: 0, shake: 0,
    ease: 'suave', aim: '', frame: [0, 0], follow: false, move: 'static',
    keys: [{ t: 0, p: [0, 1.6, 6], look: [0, 1.4, 0], lens: 35, roll: 0 }], ...over,
  };
}
export function makeShot(over = {}) {
  return { id: uid('s'), name: 'Plano', dur: 72, intent: '', action: '', light: '', approved: false, takes: [makeTake()], take: 0, notes: [], ...over };
}
export function makeProject(over = {}) {
  return {
    version: 1, name: 'Proyecto sin título', fps: FPS, aspect: '16:9', res: '720P', light: 'dia', ground: true, look: 'blanco', film: 'real',
    axis: ['', ''], brief: { goal: '', continuity: '', style: '', audio: '', exclusions: '' },
    objects: [], refs: [], shots: [makeShot({ name: 'Plano 1' })], ...over,
  };
}
export const takeOf = s => s.takes[s.take] || s.takes[0];

// Archivos de otras versiones o editados a mano: se completan los campos que falten.
export function normalize(raw) {
  if (!raw || !Array.isArray(raw.shots) || !raw.shots.length || !Array.isArray(raw.objects)) throw new Error('El archivo no contiene un proyecto de Director válido.');
  if (raw.version > 1) throw new Error('El proyecto se creó con una versión más nueva de Director.');
  const p = { ...makeProject(), ...raw, brief: { ...makeProject().brief, ...raw.brief } };
  p.objects = raw.objects.filter(o => TYPES[o.type]).map(o => ({ ...makeObject(o.type), ...o }));
  p.shots = raw.shots.map(s => ({ ...makeShot(), ...s, takes: (s.takes?.length ? s.takes : [{}]).map(t => ({ ...makeTake(), ...t })) }));
  p.refs = raw.refs || []; if (!['blanco', 'textura'].includes(p.look)) p.look = 'blanco'; p.objects = p.objects.filter(o => o.type !== 'build' || o.parts?.length);
  return p;
}

// ---------- tiempo ----------
export const total = p => p.shots.reduce((n, s) => n + s.dur, 0);
export function ranges(shots) { let f = 0; return shots.map(s => ({ id: s.id, start: f, end: (f += s.dur) })); }
export function shotAt(p, f) {
  const r = ranges(p.shots); const i = r.findIndex(x => f < x.end);
  const k = i < 0 ? r.length - 1 : i; return { i: k, shot: p.shots[k], ...r[k] };
}
export const tc = (f, fps = FPS) => {
  f = Math.floor(f); const s = Math.floor(f / fps);
  return [Math.floor(s / 60), s % 60, f % fps].map(n => String(n).padStart(2, '0')).join(':');
};

// Cambia la lista de planos y arrastra con ella las claves de los objetos, para que la acción siga a su plano.
export function setShots(p, next) {
  const a = ranges(p.shots), b = ranges(next), end = total({ shots: next });
  const map = (f, drop) => {
    const src = a.find(x => f < x.end) || a.at(-1), dst = b.find(x => x.id === src.id);
    if (dst) return clamp(dst.start + Math.min(f - src.start, dst.end - dst.start - 1), 0, end - 1);
    if (drop) return null;
    const later = a.slice(a.indexOf(src) + 1).map(x => b.find(y => y.id === x.id)).find(Boolean);
    return later ? later.start : end;
  };
  for (const o of p.objects) {
    if (o.keys.length) {
      const m = new Map(); const first = o.keys[0];
      for (const k of o.keys) { const f = map(k.f, true); if (f !== null) m.set(f, { ...k, f }); }
      o.keys = [...m.values()].sort((x, y) => x.f - y.f);
      if (!o.keys.length) { o.p = [...first.p]; o.r = [...first.r]; o.s = [...first.s]; }
    }
    o.acts = o.acts.map(x => ({ ...x, f: map(x.f, true) })).filter(x => x.f !== null).sort((x, y) => x.f - y.f);
    if (o.from > 0) o.from = map(o.from, false);
    if (o.to !== null) { const t = map(Math.max(0, o.to - 1), false) + 1; o.to = t >= end ? null : t; }
  }
  p.shots = next;
}

// ---------- muestreo de objetos ----------
export const catmull = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

export function sample(o, f) {
  const k = o.keys;
  if (!k.length) return { p: o.p, r: o.r, s: o.s };
  if (f <= k[0].f) return k[0];
  if (f >= k.at(-1).f) return k.at(-1);
  let i = 0; while (k[i + 1].f <= f) i++;
  const a = k[i], b = k[i + 1], t = EASES[a.ease || 'lineal']((f - a.f) / (b.f - a.f));
  const pre = k[i - 1] || a, post = k[i + 2] || b;
  const pos = o.curve ? a.p.map((v, j) => catmull(pre.p[j], v, b.p[j], post.p[j], t)) : a.p.map((v, j) => lerp(v, b.p[j], t));
  return { p: pos, r: a.r.map((v, j) => lerp(v, b.r[j], t)), s: a.s.map((v, j) => lerp(v, b.s[j], t)) };
}
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export const speedAt = (o, f, fps = FPS) => (o.keys.length < 2 ? 0 : dist2(sample(o, f - 0.5).p, sample(o, f + 0.5).p) * fps);

// Distancia caminada con signo: retroceder hace girar el ciclo al revés.
export function strideAt(o, f) {
  if (o.keys.length < 2) return 0;
  const a = o.keys[0].f, b = Math.min(f, o.keys.at(-1).f); let d = 0, prev = sample(o, a);
  for (let x = a; x < b;) {
    x = Math.min(b, x + 1); const cur = sample(o, x), step = dist2(prev.p, cur.p);
    const yaw = headingAt(o, x) * RAD, dir = (cur.p[0] - prev.p[0]) * Math.sin(yaw) + (cur.p[2] - prev.p[2]) * Math.cos(yaw);
    d += dir < -1e-6 ? -step : step; prev = cur;
  }
  return d;
}
export function headingAt(o, f) {
  const base = sample(o, f).r[1];
  if (!o.orient || o.keys.length < 2) return base;
  const at = x => { const a = sample(o, x - 0.5).p, b = sample(o, x + 0.5).p; return dist2(a, b) > 1e-4 ? Math.atan2(b[0] - a[0], b[2] - a[2]) / RAD : null; };
  const lo = o.keys[0].f, hi = o.keys.at(-1).f;
  for (let x = Math.min(f, hi); x >= lo; x--) { const h = at(x); if (h !== null) return h; }
  for (let x = Math.max(f, lo); x <= hi; x++) { const h = at(x); if (h !== null) return h; }
  return base;
}
// Un acto es un preajuste (llega en 10 fotogramas) o una clave de pose (k): el cuerpo viaja de una clave a la siguiente.
const stateOf = a => ({ ...(a.q || rigOf(a.pose || 'pie')), j: a.j, hp: a.hp });
const ID = [0, 0, 0, 1], qa = new Quaternion(), qb = new Quaternion();
export function blendPose(a, b, t) {
  if (t <= 0) return a; if (t >= 1) return b; const out = Object.fromEntries(RIG_KEYS.map(k => [k, lerp(a[k], b[k], t)])), names = new Set([...Object.keys(a.j || {}), ...Object.keys(b.j || {})]);
  if (names.size) { out.j = {}; for (const n of names) out.j[n] = qa.fromArray(a.j?.[n] || ID).slerp(qb.fromArray(b.j?.[n] || ID), t).toArray(); }
  if (a.hp || b.hp) out.hp = [0, 1, 2].map(i => lerp(a.hp?.[i] || 0, b.hp?.[i] || 0, t)); return out;
}
export const SETTLE = 10;
export function poseAt(o, f) {
  const A = o.acts; let i = -1; A.forEach((a, n) => { if (a.f <= f) i = n; });
  const held = n => (n >= 0 ? stateOf(A[n]) : A[0]?.k ? stateOf(A[0]) : stateOf({ j: o.j, hp: o.hp })), cur = A[i], next = A[i + 1]; let v = held(i), from = cur ? cur.f : 0;
  if (cur && !cur.k && cur.f > 0) { v = blendPose(held(i - 1), v, EASES.suave(clamp((f - cur.f) / SETTLE, 0, 1))); from += SETTLE; }
  if (cur && next?.k) { from = Math.min(from, next.f - 1); if (f > from) v = blendPose(held(i), held(i + 1), EASES[next.ease || 'suave']((f - from) / (next.f - from))); }
  return v;
}
const lastAct = (o, f) => o.acts.filter(a => a.f <= f).at(-1);
export function keyPose(o, f) {
  const v = poseAt(o, f), old = o.acts.find(a => a.f === f), { j, hp, ...q } = v, a = { ...(old || {}), f, k: true, pose: lastAct(o, f)?.pose || 'pie', q, j: clone(j || {}), hp: hp ? [...hp] : undefined };
  if (old) Object.assign(old, a); else { o.acts.push(a); o.acts.sort((x, y) => x.f - y.f); } return old || a;
}
// Dónde se escribe una articulación: la clave de este fotograma, una nueva si ya hay claves, el preajuste vigente o la pose base.
export function poseTarget(o, f) { return o.acts.find(a => a.f === f) || (o.acts.some(a => a.k) ? keyPose(o, f) : lastAct(o, f) || o); }
export function writePose(o, f, j, hp) { const t = poseTarget(o, f); t.j = { ...t.j, ...j }; for (const n in t.j) if (Math.abs(t.j[n][3]) > 0.99999) delete t.j[n]; if (hp) t.hp = hp.map(v => +v.toFixed(4)); return t; }
export const isVisible = (o, f) => o.visible && f >= o.from && (o.to === null || f < o.to);

export function localMatrix(o, f) {
  const k = sample(o, f);
  return new Matrix4().compose(new Vector3(...k.p), new Quaternion().setFromEuler(new Euler(k.r[0] * RAD, headingAt(o, f) * RAD, k.r[2] * RAD, 'YXZ')), new Vector3(...k.s));
}
export function worldMatrix(p, o, f, depth = 0) {
  const m = localMatrix(o, f), par = o.parent && depth < 8 && p.objects.find(x => x.id === o.parent);
  return par ? m.premultiply(worldMatrix(p, par, f, depth + 1)) : m;
}
// Punto que mira una cámara: los ojos en personajes, el centro en lo demás.
export function anchor(p, o, f) {
  const h = o.size[1];
  let y = h * 0.5;
  if (isPerson(o)) { const q = poseAt(o, f); y = lerp(h * (0.9 - q.drop), h * 0.12, q.lie); const e = o.type === 'human' && eyeShift(o, q); if (e) return e.multiplyScalar(h).add(new Vector3(0, y, 0)).applyMatrix4(worldMatrix(p, o, f)); }
  return new Vector3(0, y, 0).applyMatrix4(worldMatrix(p, o, f));
}
export const isPerson = o => o.type === 'human' || !!o.person;
export const isBackdrop = o => o.type === 'image' && (o.mode === 'fondo' || o.mode === 'lugar');
export function corners(p, o, f) {
  const [w, h, d] = o.size, m = worldMatrix(p, o, f), out = [];
  for (const x of [-w / 2, w / 2]) for (const y of [0, h]) for (const z of [-d / 2, d / 2]) out.push(new Vector3(x, y, z).applyMatrix4(m));
  return out;
}
export const heightOf = (p, o, f) => { const m = worldMatrix(p, o, f); return o.size[1] * new Vector3().setFromMatrixColumn(m, 1).length(); };
export const wouldLoop = (p, id, parent) => { for (let x = parent, n = 0; x && n < 20; n++) { if (x === id) return true; x = p.objects.find(o => o.id === x)?.parent; } return false; };

export function setKey(o, f, val, ease) {
  const i = o.keys.findIndex(k => k.f === f), k = { f, p: [...val.p], r: [...val.r], s: [...val.s], ease: ease || o.keys[i]?.ease || 'suave' };
  if (i >= 0) o.keys[i] = k; else { o.keys.push(k); o.keys.sort((a, b) => a.f - b.f); }
}

// ---------- proyecto piloto ----------
export function pilot() {
  const O = (type, name, over) => makeObject(type, { name, ...over });
  const key = (f, p, r = [0, 0, 0], ease = 'suave') => ({ f, p, r, s: [1, 1, 1], ease });
  const hero = O('human', 'El viajero', {
    desc: 'solitary traveller in a long rust-coloured coat', p: [0, 0, 0], r: [0, 180, 0], color: '#c8643c',
    keys: [key(0, [0, 0, 2.4], [0, 180, 0]), key(72, [0, 0, 0], [0, 180, 0]), key(120, [0, 0, 0], [0, 180, 0]), key(150, [0, 0, 0], [0, 118, 0]), key(239, [0, 0, 0], [0, 118, 0], 'corte'), key(240, [0, 0, 0], [0, 172, 0])],
    acts: [{ f: 204, pose: 'arriba' }],
  });
  const cap = O('ship', 'Nave insignia', {
    desc: 'colossal dark capital ship', size: [28, 6, 44], from: 240, s: [2, 2, 2],
    keys: [{ ...key(240, [-46, 24, -70], [0, 62, 0], 'lineal'), s: [2, 2, 2] }, { ...key(479, [26, 26, -92], [0, 62, 0], 'lineal'), s: [2, 2, 2] }],
  });
  const fleet = [[-52, 20, -120], [-24, 32, -150], [8, 44, -170], [44, 34, -140], [70, 20, -118]].map((q, i) => O('ship', 'Escolta ' + (i + 1), {
    desc: 'smaller escort ship', from: 360, color: '#5d6484', keys: [key(360, q, [0, 40, 0], 'lineal'), key(479, [q[0] + 9, q[1], q[2] + 6], [0, 40, 0], 'lineal')],
  }));
  const objects = [
    hero, O('planet', 'Planeta', { desc: 'pale ringless planet low over the horizon', p: [34, 6, -150], s: [1.5, 1.5, 1.5], color: '#e9c992' }),
    O('rocks', 'Cañón', { desc: 'eroded red rock desert', p: [0, 0, -26] }), cap, ...fleet,
    O('point', 'Destello', { desc: 'sudden cold light from above', p: [-1.2, 2.6, -1.4], color: '#bfe0ff', from: 186, to: 262, power: 26 }),
  ];
  const T = (name, keys, over) => makeTake({ name, keys, ...over });
  const shots = [
    makeShot({ name: 'Horizonte', dur: 96, intent: 'La figura da escala al paisaje.', action: 'The traveller walks a few steps and stops to watch the planet.', takes: [T('Toma A', [{ t: 0, p: [1.6, 1.5, 11], look: [3, 3.1, -10], lens: 24, roll: 0 }, { t: 1, p: [1.2, 1.5, 8.4], look: [3, 3.1, -10], lens: 24, roll: 0 }], { move: 'dolly_in' })] }),
    makeShot({ name: 'El viajero gira', dur: 72, intent: 'Algo le hace apartar la vista.', action: 'He turns slowly towards a sound off screen.', takes: [T('Toma A', [{ t: 0, p: [3.1, 1.55, 1.3], look: [0, 1.45, 0], lens: 50, roll: 0 }, { t: 1, p: [3.1, 1.55, 0.5], look: [0, 1.45, 0], lens: 50, roll: 0 }], { aim: hero.id, frame: [-0.25, 0.25], move: 'truck_right' })] }),
    makeShot({ name: 'La luz', dur: 72, intent: 'Vemos la luz en su cara antes que la nave.', action: 'A cold light sweeps over his face and he raises his head.', takes: [T('Toma A', [{ t: 0, p: [1.75, 1.55, -0.9], look: [0, 1.62, 0], lens: 85, roll: 0 }], { aim: hero.id, frame: [0.12, 0.1], move: 'static', fstop: 2 })] }),
    makeShot({ name: 'La nave', dur: 120, intent: 'La escala lo aplasta.', action: 'A gigantic ship crosses the whole sky above him.', takes: [T('Toma A', [{ t: 0, p: [1.3, 0.35, 4.2], look: [-1, 5.2, -12], lens: 18, roll: 0 }, { t: 1, p: [1.3, 0.35, 4.2], look: [2.5, 5.6, -12], lens: 18, roll: 0 }], { move: 'pan' })] }),
    makeShot({ name: 'La flota', dur: 120, intent: 'No venía sola.', action: 'The camera retreats and reveals a whole fleet behind the first ship.', takes: [T('Toma A', [{ t: 0, p: [0.9, 1.6, 4], look: [0, 4.5, -20], lens: 35, roll: 0 }, { t: 1, p: [0.9, 3.4, 17], look: [0, 6.5, -20], lens: 35, roll: 0 }], { move: 'dolly_out' })] }),
  ];
  return makeProject({
    name: 'La llegada', look: 'textura', light: 'atardecer', objects, shots,
    brief: {
      goal: 'A lone traveller watches a planet at dusk and discovers that an entire fleet has arrived.',
      continuity: 'One man, always in the same place on the ridge. The flagship travels left to right. The fleet is never visible before the last shot.',
      style: 'Photographic science fiction, restrained colour, fine dust in the air, 35mm grain.',
      audio: 'Low wind. A deep sub-bass hum begins in shot 3 and grows until the end. No music, no dialogue.',
      exclusions: 'No mannequins, no flat grey materials, no text, no extra people.',
    },
  });
}
