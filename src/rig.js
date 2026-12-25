// Esqueleto del personaje: medidas, pose, cinemática inversa y espejo. Unidades de altura 1, frente hacia +Z, izquierda del personaje en +X.
import { Bone, Group, MathUtils, Quaternion, Vector3 } from 'three';

const D = Math.PI / 180;
const NECK = 0.058;
export const HEAD = 0.135; // alto de la cabeza, de mentón a coronilla
export const BODY = { heads: 1, arms: 2, head: 1, headGap: 0.07, sh: 0.115, hip: 0.05, torso: 0.285, armU: 0.17, armF: 0.15, legU: 0.245, legL: 0.22, armG: 1, legG: 1, torsoG: 1, tw: [1, 1, 1, 1, 1, 1], look: [] };
export const LOOK = { hair: 'corto', hood: 'no' };
export const bodyOf = o => { const b = { ...BODY, ...o.body }; b.look = [0, 1].map(i => ({ ...LOOK, ...b.look?.[i] })); return b; };

// Alturas absolutas en reposo, normalizadas para que la coronilla quede en 1.
export function layout(b) {
  const hh = HEAD * b.head, k = 1 / (0.045 + b.legL + b.legU + b.torso + NECK + hh), ankle = 0.045 * k, knee = ankle + b.legL * k, hip = knee + b.legU * k, sh = hip + b.torso * k, chin = sh + NECK * k;
  return { k, hh: hh * k, ankle, knee, hip, sh, chin, hips: hip + 0.01 * k, sx: b.sh * k, hx: b.hip * k, el: b.armU * k, wr: b.armF * k, headX: b.heads > 1 ? [-b.headGap * k, b.headGap * k] : [0] };
}
const two = b => (b.arms > 2 ? ['', '2'] : ['']);
export const LABELS = { hips: 'Cadera', spine: 'Cintura', chest: 'Pecho', neck: 'Cuello', head: 'Cabeza', sh: 'Hombro', el: 'Codo', hand: 'Mano', fg: 'Dedos', hip: 'Muslo', knee: 'Rodilla', foot: 'Pie' };
export const split = n => { const m = n.match(/^(sh|el|hand|fg|hip|knee|foot)([LR])(2?)$/); return m ? { part: m[1], side: m[2], extra: m[3] } : { part: n.replace('2', ''), side: '', extra: n.endsWith('2') ? '2' : '' }; };
export const jointName = n => { const s = split(n); return LABELS[s.part] + (s.side ? (s.side === 'L' ? ' izq.' : ' der.') : '') + (s.extra ? ' 2' : ''); };
export const isIK = n => /^(hand|foot)[LR]2?$/.test(n) || n === 'hips';

export function skeleton(b, H = 1) {
  const L = layout(b), root = new Group(), rig = { root, bones: [], names: [], L, b }; root.scale.setScalar(H);
  const add = (name, parent, x, y, z) => { const j = new Bone(); j.name = name; j.position.set(x, y, z); parent.add(j); rig[name] = j; j.userData.rest = new Quaternion(); j.userData.at = j.position.clone(); rig.names.push(name); rig.bones.push(j); return j; };
  const hips = add('hips', root, 0, L.hips, 0), spine = add('spine', hips, 0, 0.04 * L.k, 0), chest = add('chest', spine, 0, 0.1 * L.k, 0), cy = L.hips + 0.14 * L.k;
  L.headX.forEach((x, i) => { const s = i ? '2' : '', n = add('neck' + s, chest, x * 0.7, L.sh + 0.02 * L.k - cy, 0); add('head' + s, n, x * 0.3, L.chin - L.sh - 0.01 * L.k, 0.004); });
  for (const e of two(b)) for (const [n, s] of [['L', 1], ['R', -1]]) { const sh = add('sh' + n + e, chest, s * L.sx * (e ? 0.94 : 1), L.sh - cy - (e ? 0.045 * L.k : 0), e ? -0.012 : 0), el = add('el' + n + e, sh, 0, -L.el, 0), w = add('hand' + n + e, el, 0, -L.wr, 0); add('fg' + n + e, w, 0, -0.036 * L.k, 0); }
  for (const [n, s] of [['L', 1], ['R', -1]]) { const h = add('hip' + n, hips, s * L.hx, L.hip - L.hips, 0), kn = add('knee' + n, h, 0, L.knee - L.hip, 0); add('foot' + n, kn, 0, L.ankle - L.knee, 0); }
  rig.grip = {}; for (const e of two(b)) for (const n of ['L', 'R']) { const g = new Group(); g.position.set(0, -0.045 * L.k, 0.006); rig['hand' + n + e].add(g); rig.grip['hand' + n + e] = g; }
  return rig;
}

// q: ángulos del preajuste, más j (giros por articulación) y hp (desplazamiento de cadera). La marcha se suma sola.
const tq = new Quaternion();
export function applyPose(rig, q, speed = 0, stride = 0, H = 1, look = null) {
  const S = MathUtils.smoothstep, lerp = MathUtils.lerp, run = S(speed, 2.4, 3.6), go = S(speed, 0.05, 0.5) * (1 - Math.min(1, q.drop * 3 + q.lie)), ph = (stride / (H * lerp(0.8, 1.35, run))) * Math.PI * 2, amp = go * lerp(26, 46, run), { b, L } = rig;
  rig.hips.position.set(0, L.hips - q.drop * (1 - q.lie) - q.lie * (L.hips - 0.06) + go * Math.abs(Math.sin(ph)) * lerp(0.012, 0.03, run), 0); rig.hips.rotation.set(-q.lie * Math.PI / 2, 0, 0);
  const lean = (q.spine + go * lerp(2, 13, run)) * D * 0.5; rig.spine.rotation.set(lean, 0, 0); rig.chest.rotation.set(lean, 0, 0);
  for (const [n, k] of [['L', 1], ['R', -1]]) {
    const s = Math.sin(ph) * k, lift = Math.max(0, Math.cos(ph) * k), kn = q.knee + go * (6 + lift * lerp(38, 85, run)), hp = q.hip - s * amp;
    rig['hip' + n].rotation.set(hp * D, 0, 0); rig['knee' + n].rotation.set(kn * D, 0, 0); rig['foot' + n].rotation.set(q.lie ? 0.5 * q.lie : MathUtils.clamp(-(hp + kn) * (1 - go * 0.6), -40, 40) * D, 0, 0);
    const right = n === 'R', sh = right ? q.shR : q.sh, el = right ? q.elR : q.el, up = Math.min(1, Math.abs(sh) / 40);
    for (const e of two(b)) { const w = e ? 0.6 : 1; rig['sh' + n + e].rotation.set((sh + s * amp * 0.85 * (1 - up) * w) * D, 0, k * (e ? 26 : 6 + up * 3) * D); rig['el' + n + e].rotation.set((el - go * lerp(14, 78, run) * (1 - up) * w - (e ? 14 : 6)) * D, 0, 0); rig['hand' + n + e].rotation.set(0, 0, 0); rig['fg' + n + e].rotation.set(-0.12, 0, 0); }
  }
  L.headX.forEach((x, i) => { const s = i ? '2' : '', t = b.heads > 1 ? -Math.sign(x) * 7 * D : 0, p = q.head + (look ? look.pitch : 0), y = look ? look.yaw : 0; rig['neck' + s].rotation.set(p * 0.3 * D, y * 0.3 * D, t, 'YXZ'); rig['head' + s].rotation.set(p * 0.7 * D, y * 0.7 * D, 0, 'YXZ'); });
  if (q.hp) rig.hips.position.x += q.hp[0], rig.hips.position.y += q.hp[1], rig.hips.position.z += q.hp[2];
  for (const n of rig.names) { const j = rig[n]; j.userData.rest.copy(j.quaternion); if (q.j?.[n]) j.quaternion.multiply(tq.fromArray(q.j[n])); }
}
const r4 = v => +v.toFixed(4);
export const deltaOf = j => j.userData.rest.clone().invert().multiply(j.quaternion).normalize().toArray().map(r4);

// ---------- cinemática inversa ----------
const W = j => j.getWorldPosition(new Vector3()), WQ = j => j.getWorldQuaternion(new Quaternion());
export function turnWorld(j, q) { j.quaternion.copy(WQ(j.parent).invert().multiply(q)).normalize(); j.updateWorldMatrix(false, true); }
const aim = (j, from, to) => { if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return; turnWorld(j, new Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()).multiply(WQ(j))); };
// Lleva una mano o un pie a un punto del mundo conservando hacia dónde dobla. Devuelve los giros nuevos.
export function reach(rig, name, target, keepQ) {
  const { part, side, extra } = split(name), leg = part === 'foot', A = rig[(leg ? 'hip' : 'sh') + side + extra], B = rig[(leg ? 'knee' : 'el') + side + extra], C = rig[name]; rig.root.updateWorldMatrix(true, true);
  const a = W(A), b = W(B), c = W(C), l1 = a.distanceTo(b), l2 = b.distanceTo(c), dir = target.clone().sub(a), d = MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 1e-4, (l1 + l2) * 0.9995); dir.normalize();
  const front = new Vector3(0, 0, leg ? 1 : -1).applyQuaternion(WQ(leg ? rig.hips : rig.chest)), flat = v => v.addScaledVector(dir, -v.dot(dir)), pref = flat(front.clone()); let pole = flat(b.clone().sub(a));
  if (pole.length() < l1 * 0.06 || (leg && pole.dot(pref) < 0)) pole = pref.length() > 0.05 ? pref : flat(new Vector3(0, leg ? 1 : -1, 0).applyQuaternion(WQ(rig.chest))); pole.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), nb = a.clone().addScaledVector(dir, x).addScaledVector(pole, h), nc = a.clone().addScaledVector(dir, d);
  aim(A, b.clone().sub(a), nb.clone().sub(a)); aim(B, W(C).sub(W(B)), nc.sub(W(B))); if (keepQ) turnWorld(C, keepQ);
  return Object.fromEntries([A, B, ...(keepQ ? [C] : [])].map(j => [j.name, deltaOf(j)]));
}
export const worldOf = j => ({ p: W(j), q: WQ(j) });

// Refleja la pose completa, incluido lo que aporta el preajuste.
export function mirror(rig, q) {
  applyPose(rig, q); const full = Object.fromEntries(rig.names.map(n => [n, rig[n].quaternion.clone()])), out = {};
  for (const n of rig.names) { const s = split(n), from = s.side ? s.part + (s.side === 'L' ? 'R' : 'L') + s.extra : rig.b.heads > 1 && /^(neck|head)/.test(n) ? (n.endsWith('2') ? n.slice(0, -1) : n + '2') : n, m = full[from]; const v = rig[n].userData.rest.clone().invert().multiply(new Quaternion(m.x, -m.y, -m.z, m.w)).normalize(); if (Math.abs(v.w) < 0.99999) out[n] = v.toArray().map(r4); }
  return { j: out, hp: q.hp ? [-q.hp[0], q.hp[1], q.hp[2]] : null };
}

// Cuánto se mueve la mirada al articular el cuerpo; las cámaras apuntan ahí.
const cache = new Map();
export function eyeShift(o, q) {
  if (!q.hp && !['hips', 'spine', 'chest', 'neck'].some(n => q.j?.[n])) return null;
  const b = bodyOf(o), key = JSON.stringify([b.heads, b.head, b.headGap, b.legU, b.legL, b.torso]); if (!cache.has(key)) { if (cache.size > 40) cache.clear(); cache.set(key, skeleton(b)); } const rig = cache.get(key), up = new Vector3(0, rig.L.hh * 0.5, 0);
  const eye = v => { applyPose(rig, v); rig.root.updateMatrixWorld(true); const e = up.clone().applyMatrix4(rig.head.matrixWorld); if (rig.head2) e.add(up.clone().applyMatrix4(rig.head2.matrixWorld)).multiplyScalar(0.5); return e; };
  return eye(q).sub(eye({ ...q, j: null, hp: null }));
}
