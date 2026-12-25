// Cámara cinematográfica: óptica, evaluación por fotograma, encuadres, movimientos, intenciones y cobertura.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { EASES, RAD, RATIOS, anchor, catmull, clamp, clone, corners, headingAt, heightOf, isPerson, isVisible, lerp, makeTake, worldMatrix } from './model.js';

export const LENSES = [14, 18, 24, 35, 50, 85, 135, 200];
export const SENSORS = { 36: 'Full frame 36 mm', 24.9: 'Super 35', 54.1: 'Gran formato 65', 17.3: 'Micro 4/3' };

// El lado largo del cuadro usa el ancho del sensor, igual que al girar una cámara para vertical.
export function optics(lens, sensor, aspect) {
  const long = sensor / (2 * lens);
  return aspect >= 1 ? { tanH: long, tanV: long / aspect } : { tanH: long * aspect, tanV: long };
}

// Orientación que coloca el objetivo en (u,v) del cuadro, con -1..1 en cada eje.
export function aimQuat(from, to, tanH, tanV, u = 0, v = 0, roll = 0) {
  const r = roll * RAD, c = Math.cos(r), s = Math.sin(r), x = u * tanH, y = v * tanV;
  const a = x * c - y * s, b = x * s + y * c;
  const d = to.clone().sub(from); if (d.lengthSq() < 1e-10) d.set(0, 0, -1);
  d.normalize().multiplyScalar(Math.hypot(a, b, 1));
  const pitch = Math.asin(clamp(d.y / Math.hypot(b, 1), -1, 1)) - Math.atan2(b, 1);
  const z = b * Math.sin(pitch) - Math.cos(pitch), yaw = Math.atan2(d.x, d.z) - Math.atan2(a, z);
  const ax = (x1, y1, z1, t) => new Quaternion().setFromAxisAngle(new Vector3(x1, y1, z1), t);
  return ax(0, 1, 0, yaw).multiply(ax(1, 0, 0, pitch)).multiply(ax(0, 0, 1, r));
}

export function sampleKeys(keys, t) {
  if (t <= keys[0].t || keys.length === 1) return keys[0];
  if (t >= keys.at(-1).t) return keys.at(-1);
  let i = 0; while (keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[i + 1], pre = keys[i - 1] || a, post = keys[i + 2] || b, u = (t - a.t) / (b.t - a.t);
  const mix = n => a[n].map((v, j) => (keys.length > 2 ? catmull(pre[n][j], v, b[n][j], post[n][j], u) : lerp(v, b[n][j], u)));
  return { p: mix('p'), look: mix('look'), lens: a.lens * (b.lens / a.lens) ** u, roll: lerp(a.roll, b.roll, u) };
}
const noise = (t, seed) => Math.sin(t * 1.7 + seed) * 0.5 + Math.sin(t * 3.1 + seed * 2.3) * 0.3 + Math.sin(t * 6.7 + seed * 4.1) * 0.2;

export function cameraAt(p, shot, start, take, f, aspect = RATIOS[p.aspect]) {
  const raw = clamp((f - start) / Math.max(1, shot.dur - 1), 0, 1), k = sampleKeys(take.keys, EASES[take.ease](raw));
  const pos = new Vector3(...k.p), look = new Vector3(...k.look), { tanH, tanV } = optics(k.lens, take.sensor, aspect);
  const obj = take.aim && p.objects.find(o => o.id === take.aim), target = obj && anchor(p, obj, f);
  if (obj && take.follow) { const d = target.clone().sub(anchor(p, obj, start)); pos.add(d); look.add(d); }
  const q = target ? aimQuat(pos, target, tanH, tanV, take.frame[0], take.frame[1], k.roll) : aimQuat(pos, look, tanH, tanV, 0, 0, k.roll);
  if (take.shake) {
    const s = f / 24, a = take.shake * 1.1 * RAD;
    pos.add(new Vector3(noise(s, 1), noise(s, 5) * 0.7, 0).multiplyScalar(take.shake * 0.035).applyQuaternion(q));
    q.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), noise(s, 9) * a)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), noise(s, 13) * a)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), noise(s, 17) * a * 0.5));
  }
  const dir = new Vector3(0, 0, -1).applyQuaternion(q);
  const focus = take.focus > 0 ? take.focus : Math.max(0.2, (target || look).clone().sub(pos).dot(dir));
  return { pos, q, dir, tanH, tanV, lens: k.lens, roll: k.roll, focus, fstop: take.fstop, shutter: take.shutter, ev: take.ev, target: target || look };
}
// Proyección a coordenadas de cuadro. z > 0 delante de la cámara.
export function project(cam, v) {
  const l = v.clone().sub(cam.pos).applyQuaternion(cam.q.clone().invert());
  return { x: l.x / (-l.z * cam.tanH), y: l.y / (-l.z * cam.tanV), z: -l.z };
}
export function screenBox(p, cam, o, f) {
  const pts = corners(p, o, f).map(c => project(cam, c)), front = pts.filter(q => q.z > 0.05);
  if (!front.length) return null;
  const xs = front.map(q => q.x), ys = front.map(q => q.y), box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), z: Math.min(...front.map(q => q.z)) };
  return box.x1 < -1 || box.x0 > 1 || box.y1 < -1 || box.y0 > 1 ? null : box;
}
export const sees = (p, cam, o, f) => isVisible(o, f) && !!screenBox(p, cam, o, f);

// ---------- encuadres ----------
// h: altura de cuadro en alturas del sujeto. y: centro del cuadro. box: lo mismo para objetos que no son personas.
export const FRAMINGS = {
  ews: { label: 'Gran plano general', en: 'extreme wide shot', h: 7, y: 1.5, box: 5, lens: 24 },
  ws: { label: 'Plano general', en: 'wide shot', h: 1.35, y: 0.52, box: 1.6, lens: 35 },
  cowboy: { label: 'Plano americano', en: 'cowboy shot', h: 0.7, y: 0.72, box: 1.2, lens: 35 },
  ms: { label: 'Plano medio', en: 'medium shot', h: 0.52, y: 0.79, box: 1, lens: 50 },
  mcu: { label: 'Plano medio corto', en: 'medium close-up', h: 0.36, y: 0.85, box: 0.7, lens: 50 },
  cu: { label: 'Primer plano', en: 'close-up', h: 0.22, y: 0.91, box: 0.45, lens: 85 },
  ecu: { label: 'Detalle', en: 'extreme close-up', h: 0.09, y: 0.925, box: 0.2, lens: 135 },
};
export const ANGLES = {
  low: { label: 'Contrapicado', en: 'low angle', pitch: -24 }, high: { label: 'Picado', en: 'high angle', pitch: 35 },
  bird: { label: 'Cenital', en: 'overhead view', pitch: 86 }, dutch: { label: 'Holandés', en: 'dutch angle', pitch: 0, roll: 14 },
};
export const SIDES = { frente: 0, tresq: 35, perfil: 90, espalda: 180 };
export const SIDE_LABEL = { frente: 'Frente', tresq: 'Tres cuartos', perfil: 'Perfil', espalda: 'Espalda' };

export function frameKey(p, o, f, { size = 'ms', angle = '', yaw = 35, lens, sensor = 36, aspect = RATIOS[p.aspect] } = {}) {
  const F = FRAMINGS[size], A = ANGLES[angle] || { pitch: 0 }; lens ||= F.lens;
  const H = heightOf(p, o, f), { tanH, tanV } = optics(lens, sensor, aspect), m = worldMatrix(p, o, f);
  const base = new Vector3().setFromMatrixPosition(m);
  let look, dist;
  if (isPerson(o)) {
    const eye = anchor(p, o, f), upright = eye.y - base.y > H * 0.5;
    look = base.clone().setY(upright ? eye.y - H * (0.9 - F.y) : lerp(base.y + H * 0.2, eye.y, F.h < 0.6 ? 1 : 0));
    dist = Math.max((H * F.h) / (2 * tanV), F.h < 1 ? (H * 0.36 * F.h) / (2 * tanH) : 0);
  } else {
    look = anchor(p, o, f); const s = new Vector3().setFromMatrixScale(m), w = Math.max(o.size[0] * s.x, o.size[2] * s.z);
    dist = Math.max((H * F.box) / (2 * tanV), (w * F.box) / (2 * tanH)) + (F.box < 1 ? 0 : w / 2);
  }
  dist = Math.max(0.35, dist);
  const h = (headingAt(o, f) + yaw) * RAD, e = A.pitch * RAD;
  const pos = look.clone().add(new Vector3(Math.sin(h) * Math.cos(e), Math.sin(e), Math.cos(h) * Math.cos(e)).multiplyScalar(dist));
  if (pos.y < 0.12) pos.y = 0.12;
  return { t: 0, p: pos.toArray(), look: look.toArray(), lens, roll: A.roll || 0 };
}
export function overShoulder(p, back, front, f, side = 1, lens = 50) {
  const a = anchor(p, back, f), b = anchor(p, front, f), d = b.clone().sub(a).setY(0).normalize(), n = new Vector3(-d.z, 0, d.x).multiplyScalar(side);
  const pos = a.clone().addScaledVector(d, -0.95).addScaledVector(n, 0.42); pos.y = a.y + 0.08;
  return { t: 0, p: pos.toArray(), look: b.clone().addScaledVector(n, -0.12).toArray(), lens, roll: 0 };
}
export function pointOfView(p, who, target, f, lens = 35) {
  const eye = anchor(p, who, f), h = headingAt(who, f) * RAD, dir = new Vector3(Math.sin(h), 0, Math.cos(h));
  const to = target ? anchor(p, target, f) : eye.clone().addScaledVector(dir, 6);
  return { t: 0, p: eye.clone().addScaledVector(to.clone().sub(eye).normalize(), 0.25).toArray(), look: to.toArray(), lens, roll: 0 };
}

// ---------- movimientos ----------
export const MOVES = {
  static: ['Fija', 'locked-off static camera'], dolly_in: ['Dolly in', 'slow dolly in'], dolly_out: ['Dolly out', 'slow dolly out'],
  truck_left: ['Travelling izq.', 'lateral truck to the left'], truck_right: ['Travelling der.', 'lateral truck to the right'],
  pan: ['Paneo', 'horizontal pan'], tilt: ['Tilt', 'vertical tilt'], pedestal: ['Pedestal', 'vertical pedestal rise'],
  orbit: ['Órbita', 'orbit around the subject'], tracking: ['Seguimiento', 'tracking move that travels with the subject'],
  crane: ['Grúa', 'rising crane move'], handheld: ['En mano', 'handheld camera'], dolly_zoom: ['Dolly zoom', 'dolly zoom, subject size constant while the background shifts'],
  reveal: ['Revelación', 'lateral reveal from behind a foreground edge'], fly: ['Recorrido aéreo', 'fly-through'], custom: ['Trayectoria libre', 'continuous camera move along a custom path'],
};
export function applyMove(take, type, { amount = 0.5, base } = {}) {
  const b = clone(base || take.keys[0]); b.t = 0;
  const P = new Vector3(...b.p), L = new Vector3(...b.look), d = L.clone().sub(P), D = Math.max(0.3, d.length()), dir = d.clone().normalize();
  const right = new Vector3().crossVectors(dir, new Vector3(0, 1, 0)); if (right.lengthSq() < 1e-6) right.set(1, 0, 0); right.normalize();
  const k = (t, pos, look = L, lens = b.lens) => ({ t, p: pos.toArray(), look: look.toArray(), lens, roll: b.roll });
  const at = (v, n) => P.clone().addScaledVector(v, n), up = new Vector3(0, 1, 0), turn = (v, axis, a) => v.clone().applyAxisAngle(axis, a);
  const out = { ...take, move: type, follow: false, shake: type === 'handheld' ? 0.3 + amount * 0.7 : 0, ease: 'suave', keys: [b] };
  const end = at(dir, D * amount * 0.75);
  switch (type) {
    case 'dolly_in': out.keys = [b, k(1, end)]; break;
    case 'dolly_out': out.keys = [b, k(1, at(dir, -D * amount * 1.6))]; break;
    case 'truck_left': case 'truck_right': { const v = right.multiplyScalar((type === 'truck_left' ? -1 : 1) * D * amount * 0.8); out.keys = [b, k(1, P.clone().add(v), L.clone().add(v))]; break; }
    case 'pan': out.aim = ''; out.keys = [k(0, P, P.clone().add(turn(d, up, amount * 0.5))), k(1, P, P.clone().add(turn(d, up, -amount * 0.5)))]; break;
    case 'tilt': out.aim = ''; out.keys = [k(0, P, P.clone().add(turn(d, right, -amount * 0.45))), k(1, P, L)]; break;
    case 'pedestal': out.keys = [b, k(1, at(up, D * amount * 0.6), L.clone().addScaledVector(up, D * amount * 0.6))]; break;
    case 'crane': out.keys = [b, k(0.5, at(up, D * amount * 0.45).addScaledVector(dir, -D * amount * 0.12)), k(1, at(up, D * amount * 1.1).addScaledVector(dir, -D * amount * 0.4))]; break;
    case 'orbit': out.keys = [0, 0.25, 0.5, 0.75, 1].map(t => k(t, L.clone().sub(turn(d, up, t * amount * Math.PI)))); break;
    case 'tracking': out.follow = true; break;
    case 'dolly_zoom': { const e = at(dir, D * amount * 0.7), r = L.distanceTo(e) / D; out.keys = [0, 0.25, 0.5, 0.75, 1].map(t => k(t, P.clone().lerp(e, t), L, b.lens * lerp(1, r, t))); break; }
    case 'reveal': { const v = right.multiplyScalar(-D * amount * 0.8); out.keys = [k(0, P.clone().add(v), L.clone().add(v)), b]; b.t = 1; break; }
    case 'fly': out.aim = ''; out.keys = [b, k(0.5, at(dir, D * 0.6).addScaledVector(right, D * 0.22), L.clone().addScaledVector(dir, D * 0.6)), k(1, at(dir, D * (1 + amount)), L.clone().addScaledVector(dir, D * (1 + amount * 2)))]; break;
    case 'custom': out.keys = [b, k(0.5, at(dir, D * 0.2).addScaledVector(right, D * 0.2)), k(1, at(dir, D * 0.4))]; break;
  }
  return out;
}

// ---------- intenciones dramáticas ----------
export const INTENTS = {
  vigilado: { label: 'Alguien lo observa', why: 'Tele lejano, algo elevado y con pulso', make: (c) => [c.k({ size: 'ws', angle: 'high', yaw: 60, lens: 200 }), 'handheld', 0.15] },
  soledad: { label: 'Soledad', why: 'Sujeto mínimo y bajo en el cuadro', make: (c) => [c.k({ size: 'ews', yaw: 160, lens: 24 }), 'dolly_out', 0.3, [0.35, -0.45]] },
  amenaza: { label: 'Amenaza', why: 'Contrapicado angular que se acerca despacio', make: (c) => [c.k({ size: 'cowboy', angle: 'low', yaw: 12, lens: 24 }), 'dolly_in', 0.45] },
  intimidad: { label: 'Intimidad', why: 'Primer plano a la altura de los ojos, poco fondo', make: (c) => [c.k({ size: 'cu', yaw: 28, lens: 85 }), 'dolly_in', 0.15, [0.12, 0.12], 1.8] },
  vertigo: { label: 'Vértigo', why: 'El fondo cambia, el sujeto no', make: (c) => [c.k({ size: 'ms', yaw: 8, lens: 85 }), 'dolly_zoom', 0.8] },
  asombro: { label: 'Asombro', why: 'La grúa sube y descubre la escala', make: (c) => [c.k({ size: 'ms', yaw: 180, lens: 24 }), 'crane', 0.9] },
  caos: { label: 'Caos', why: 'Angular en mano, horizonte torcido', make: (c) => [c.k({ size: 'ms', angle: 'dutch', yaw: 40, lens: 24 }), 'handheld', 1] },
  poder: { label: 'Poder', why: 'Contrapicado frontal, simétrico e inmóvil', make: (c) => [c.k({ size: 'ws', angle: 'low', yaw: 0, lens: 35 }), 'static', 0] },
};
export function intentTake(p, o, f, id) {
  const [key, move, amount, frame, fstop] = INTENTS[id].make({ k: x => frameKey(p, o, f, x) });
  return { ...applyMove(makeTake({ aim: o.id, frame: frame || frameOf(p, o, f, key), fstop: fstop || 4 }), move, { amount, base: key }), name: INTENTS[id].label };
}
// Posición en cuadro del ancla con una cámara dada: permite fijar el objetivo sin que el encuadre salte.
export function frameOf(p, o, f, key, sensor = 36, aspect = RATIOS[p.aspect]) {
  const { tanH, tanV } = optics(key.lens, sensor, aspect), pos = new Vector3(...key.p);
  const q = project({ pos, q: aimQuat(pos, new Vector3(...key.look), tanH, tanV, 0, 0, key.roll), tanH, tanV }, anchor(p, o, f));
  return q.z > 0 ? [clamp(q.x, -0.9, 0.9), clamp(q.y, -0.9, 0.9)] : [0, 0];
}

// Cobertura de diálogo: todas las cámaras al mismo lado del eje A-B.
export function coverage(p, a, b, f, side = 1) {
  const A = anchor(p, a, f), B = anchor(p, b, f), d = B.clone().sub(A).setY(0), gap = Math.max(0.6, d.length()); d.normalize();
  const n = new Vector3(-d.z, 0, d.x).multiplyScalar(side), mid = A.clone().add(B).multiplyScalar(0.5), aspect = RATIOS[p.aspect], { tanH, tanV } = optics(35, 36, aspect);
  const H = Math.max(heightOf(p, a, f), heightOf(p, b, f)), dist = Math.max((gap + 1.4) / (2 * tanH), (H * 1.3) / (2 * tanV)) + 0.4;
  const look = mid.clone().setY(mid.y - H * 0.36);
  const single = (who, other) => {
    const e = anchor(p, who, f), to = anchor(p, other, f).sub(e).setY(0).normalize(), v = to.multiplyScalar(0.82).addScaledVector(n, 0.57).normalize();
    const r = (heightOf(p, who, f) * 0.26) / (2 * optics(85, 36, aspect).tanV);
    return { t: 0, p: e.clone().addScaledVector(v, r).toArray(), look: e.toArray(), lens: 85, roll: 0 };
  };
  const T = (name, key, aim) => makeTake({ name, keys: [key], aim: aim ? aim.id : '', frame: aim ? frameOf(p, aim, f, key) : [0, 0], fstop: aim ? 2.8 : 5.6 });
  return [
    T('Maestro', { t: 0, p: look.clone().addScaledVector(n, dist).toArray(), look: look.toArray(), lens: 35, roll: 0 }),
    T('Escorzo de ' + a.name, overShoulder(p, a, b, f, side), b), T('Escorzo de ' + b.name, overShoulder(p, b, a, f, -side), a),
    T('Primer plano ' + a.name, single(a, b), a), T('Primer plano ' + b.name, single(b, a), b),
  ];
}
export function axisSide(p, f, cam) {
  const [a, b] = p.axis.map(id => p.objects.find(o => o.id === id)); if (!a || !b || a === b) return 0;
  const A = anchor(p, a, f), d = anchor(p, b, f).sub(A), c = cam.pos.clone().sub(A), s = d.z * -c.x + d.x * c.z;
  return Math.abs(s) < 0.05 * d.length() ? 0 : Math.sign(s);
}

// Divide el recorrido de una toma para cortar un plano sin que la cámara salte.
export function sliceTake(take, a, b) {
  if (take.keys.length === 1) return clone(take);
  const n = 6, e = EASES[take.ease];
  const keys = Array.from({ length: n + 1 }, (_, i) => ({ ...clone(sampleKeys(take.keys, e(lerp(a, b, i / n)))), t: i / n }));
  return { ...clone(take), ease: 'lineal', keys };
}
export const camMatrix = cam => new Matrix4().compose(cam.pos, cam.q, new Vector3(1, 1, 1));
