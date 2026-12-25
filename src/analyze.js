// Revisión de continuidad y lectura geométrica de cada plano.
import { Vector3 } from 'three';
import { FPS, LIGHT_TYPES, RAD, RATIOS, isSet, TYPES, anchor, headingAt, heightOf, isBackdrop, isPerson, isVisible, ranges, sample, speedAt, takeOf, worldMatrix } from './model.js';
import { BACK, EYE } from './photo.js';
import { ANGLES, FRAMINGS, axisSide, cameraAt, project, screenBox, sees } from './camera.js';

const picks = r => [r.start, Math.floor((r.start + r.end - 1) / 2), r.end - 1];

export function visibleIn(p, shot, r) {
  const out = new Map(), take = takeOf(shot), step = Math.max(1, Math.floor(shot.dur / 8));
  for (let f = r.start; f < r.end; f = f === r.end - 1 ? r.end : Math.min(r.end - 1, f + step)) {
    const cam = cameraAt(p, shot, r.start, take, f);
    for (const o of p.objects) if (!out.has(o.id) && !LIGHT_TYPES.has(o.type) && sees(p, cam, o, f)) out.set(o.id, f);
  }
  return out;
}
export function subjectOf(p, shot, r) {
  const take = takeOf(shot), aim = p.objects.find(o => o.id === take.aim); if (aim) return aim;
  const f = picks(r)[1], cam = cameraAt(p, shot, r.start, take, f); let best = null, score = 0;
  for (const o of p.objects) {
    if (isSet(o) || isBackdrop(o) || !isVisible(o, f)) continue;
    const a = project(cam, anchor(p, o, f)), b = screenBox(p, cam, o, f); if (!b || a.z < 0 || Math.abs(a.x) > 1.1 || Math.abs(a.y) > 1.1) continue;
    const s = Math.min(1.2, (b.y1 - b.y0) / 2) * (isPerson(o) ? 1.6 : 1) * (1.3 - Math.min(1, Math.hypot(a.x, a.y)) * 0.6);
    if (s > score) { score = s; best = o; }
  }
  return best;
}
export function readShot(p, shot, r) {
  const take = takeOf(shot), f = picks(r)[1], cam = cameraAt(p, shot, r.start, take, f), s = subjectOf(p, shot, r), pitch = Math.asin(cam.dir.y) / RAD;
  let size = null;
  if (s) {
    const z = project(cam, anchor(p, s, f)).z, vis = (2 * z * cam.tanV) / heightOf(p, s, f), field = isPerson(s) ? 'h' : 'box';
    size = Object.keys(FRAMINGS).reduce((a, b) => (Math.abs(Math.log(vis / FRAMINGS[a][field])) <= Math.abs(Math.log(vis / FRAMINGS[b][field])) ? a : b));
  }
  const angle = pitch < -65 ? 'bird' : pitch < -14 ? 'high' : pitch > 9 ? 'low' : Math.abs(cam.roll) > 5 ? 'dutch' : '';
  return { subject: s, size, angle, pitch, cam, f, lens0: Math.round(cameraAt(p, shot, r.start, take, r.start).lens), lens1: Math.round(cameraAt(p, shot, r.start, take, r.end - 1).lens) };
}
export const shotLabel = i => [i.size && FRAMINGS[i.size].label, i.angle && ANGLES[i.angle].label.toLowerCase(), i.lens0 + ' mm'].filter(Boolean).join(', ');

export function analyze(p) {
  const out = [], R = ranges(p.shots), add = (level, shot, f, title, text) => out.push({ level, shot, f, title, text });
  const info = p.shots.map((s, i) => readShot(p, s, R[i]));
  p.shots.forEach((s, i) => {
    const r = R[i], take = takeOf(s), n = i + 1;
    if (s.dur < 12) add('aviso', i, r.start, `Plano ${n} muy corto`, `Dura ${s.dur} fotogramas. Un modelo de video suele saltarse cortes de menos de medio segundo.`);
    const vis = visibleIn(p, s, r); if (p.objects.length && !vis.size) add('error', i, r.start, `Plano ${n} vacío`, 'La cámara no ve ningún elemento de la escena.');
    for (const f of picks(r)) {
      const cam = cameraAt(p, s, r.start, take, f);
      if (p.ground && cam.pos.y < 0.03) { add('error', i, f, `Cámara bajo el suelo en el plano ${n}`, `Altura ${cam.pos.y.toFixed(2)} m.`); break; }
      const hit = p.objects.find(o => ['human', 'car', 'truck', 'building', 'planet', 'ship', 'plane', 'box'].includes(o.type) && isVisible(o, f) && inside(p, o, f, cam.pos));
      if (hit) { add('aviso', i, f, `Cámara dentro de ${hit.name}`, `Ocurre en el plano ${n}. Aleja la cámara o recorta el objeto.`); break; }
    }
    if (take.aim) {
      const o = p.objects.find(x => x.id === take.aim), miss = o && picks(r).find(f => !isVisible(o, f));
      if (miss !== undefined) add('aviso', i, miss, `Objetivo ausente en el plano ${n}`, `${o.name} no está visible en ese fotograma y la cámara lo sigue igualmente.`);
    }
    for (const o of p.objects) if (o.type === 'image' && !isBackdrop(o) && !o.billboard && !o.solid && vis.has(o.id)) {
      const bad = picks(r).map(f => ({ f, a: cardAngle(p, o, f, cameraAt(p, s, r.start, take, f)) })).find(x => x.a > 40);
      if (bad) add('aviso', i, bad.f, `${o.name} se ve plano en el ${n}`, `La cámara mira la imagen a ${Math.round(bad.a)}° de su frente. Pasados 40° se nota que es un recorte.`);
    }
    const place = p.objects.find(o => o.mode === 'lugar' && isVisible(o, r.start));
    if (place) { const c = place.scene.center, eye = new Vector3(-c[0], EYE - c[1], BACK - c[2]), back = new Vector3(0, 0, -1).transformDirection(worldMatrix(p, place, r.start)), at = eye.applyMatrix4(worldMatrix(p, place, r.start)), bad = picks(r).find(f => { const q = cameraAt(p, s, r.start, take, f); return q.pos.distanceTo(at) > 3.5 || q.dir.angleTo(back) / RAD > 32; }); if (bad !== undefined) add('aviso', i, bad, `La foto del lugar se estira en el plano ${n}`, 'La cámara se alejó del punto desde donde se tomó la foto. Mantente a menos de 3,5 m y 32° de ese punto, o usa otra foto para ese ángulo.'); }
    if (!i) return;
    const prev = info[i - 1], cur = info[i], a = cameraAt(p, p.shots[i - 1], R[i - 1].start, takeOf(p.shots[i - 1]), r.start - 1), b = cameraAt(p, s, r.start, take, r.start);
    const s1 = axisSide(p, r.start - 1, a), s2 = axisSide(p, r.start, b);
    if (s1 && s2 && s1 !== s2) add('aviso', i, r.start, `Salto de eje entre ${n - 1} y ${n}`, 'La cámara cruza la línea entre los dos personajes del eje. Las miradas dejarán de coincidir.');
    if (cur.subject && prev.subject?.id === cur.subject.id) {
      const t = anchor(p, cur.subject, r.start), va = a.pos.clone().sub(t), vb = b.pos.clone().sub(t), deg = va.angleTo(vb) / RAD;
      const scale = (vb.length() * b.tanV) / (va.length() * a.tanV);
      if (deg < 30 && scale > 0.67 && scale < 1.5) add('aviso', i, r.start, `Posible salto de imagen entre ${n - 1} y ${n}`, `Mismo sujeto, ${Math.round(deg)}° de diferencia y tamaño parecido. Gira al menos 30° o cambia de tamaño.`);
      if (speedAt(cur.subject, r.start) > 0.3) {
        const x = (c, f) => project(c, anchor(p, cur.subject, f + 1)).x - project(c, anchor(p, cur.subject, f)).x, d1 = x(a, r.start - 2), d2 = x(b, r.start);
        if (Math.abs(d1) > 0.002 && Math.abs(d2) > 0.002 && Math.sign(d1) !== Math.sign(d2)) add('aviso', i, r.start, `Cambia la dirección en pantalla en el plano ${n}`, `${cur.subject.name} se movía hacia un lado y tras el corte va hacia el otro.`);
      }
    }
    const l1 = p.shots[i - 1].light || p.light, l2 = s.light || p.light;
    if (l1 !== l2) add('nota', i, r.start, `Cambia la luz en el plano ${n}`, 'Confirma que el cambio de iluminación es intencional.');
  });
  return out;
}
function inside(p, o, f, v) {
  const q = v.clone().applyMatrix4(worldMatrix(p, o, f).invert()), [w, h, d] = o.size;
  return Math.abs(q.x) < w / 2 && q.y > 0 && q.y < h && Math.abs(q.z) < d / 2;
}
function cardAngle(p, o, f, cam) {
  const n = new Vector3(0, 0, 1).transformDirection(worldMatrix(p, o, f)), a = n.angleTo(cam.pos.clone().sub(anchor(p, o, f))) / RAD;
  return Math.min(a, 180 - a);
}

// Qué hace un objeto durante un plano, visto desde la cámara.
export function motionOf(p, shot, r, o) {
  const take = takeOf(shot), out = [], a = Math.max(r.start, o.from), b = Math.min(r.end - 1, (o.to ?? r.end) - 1);
  if (a > b) return '';
  let vmax = 0; for (let f = a; f <= b; f += 3) vmax = Math.max(vmax, speedAt(o, f));
  const c0 = cameraAt(p, shot, r.start, take, r.start), q0 = project(c0, anchor(p, o, a)), q1 = project(c0, anchor(p, o, b));
  if (vmax > 0.15) {
    const verb = o.type === 'human' || o.type === 'crowd' || o.type === 'animal' ? (vmax > 3 ? 'runs' : 'walks') : 'moves', dx = q1.x - q0.x, dz = q1.z - q0.z;
    out.push(verb + (Math.abs(dx) > 0.12 ? (dx > 0 ? ' from left to right' : ' from right to left') : dz > 0.4 ? ' away from the camera' : dz < -0.4 ? ' towards the camera' : ' slightly'));
  } else if (Math.abs(sample(o, b).p[1] - sample(o, a).p[1]) > 0.3) out.push(sample(o, b).p[1] > sample(o, a).p[1] ? 'rises' : 'descends');
  if (vmax <= 0.15 && Math.abs(headingAt(o, b) - headingAt(o, a)) > 15) out.push('turns');
  if (o.from > r.start) out.push(`appears at ${((o.from - r.start) / FPS).toFixed(1)}s into the shot`);
  if (o.to !== null && o.to < r.end) out.push(`is gone by ${((o.to - r.start) / FPS).toFixed(1)}s into the shot`);
  return out.join(', ');
}
export function placeOf(p, shot, r, o) {
  const f = picks(r)[1], q = project(cameraAt(p, shot, r.start, takeOf(shot), f), anchor(p, o, f)); if (q.z < 0) return '';
  return q.x < -0.22 ? 'in the left third' : q.x > 0.22 ? 'in the right third' : 'in the centre of frame';
}
// Después de presentarlo completo basta el nombre corto: "the solitary traveller".
export const shortName = o => enName(o).split(/ (?:in|with|wearing|on|at|over|of|from|under|covered) /)[0];
export const enName = o => { const d = o.desc || `${TYPES[o.type].en} "${o.name}"`; return /^(the|a|an|one|two|three|his|her|their|[A-Z])\b/.test(d) ? d : 'the ' + d; };
export const aspectOf = p => RATIOS[p.aspect];
