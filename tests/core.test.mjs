import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import * as M from '../src/model.js';
import * as C from '../src/camera.js';
import { analyze, readShot } from '../src/analyze.js';
import * as P from '../src/prompt.js';
import * as F from '../src/photo.js';
import * as RG from '../src/rig.js';
import * as BG from '../src/body.js';
import * as K from '../src/skin.js';
import * as BD from '../src/build.js';
import * as KT from '../src/kit.js';

const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} ≉ ${b}`);
const camOf = (p, i, f) => { const r = M.ranges(p.shots)[i]; return C.cameraAt(p, p.shots[i], r.start, M.takeOf(p.shots[i]), f ?? r.start); };

test('el piloto dura 20 s y es determinista', () => {
  const p = M.pilot(); assert.equal(M.total(p), 480);
  for (const f of [0, 100, 333, 479]) { const s = M.shotAt(p, f); assert.deepEqual(camOf(p, s.i, f).pos.toArray(), camOf(M.clone(p), s.i, f).pos.toArray()); }
});
test('el encuadre bloqueado deja al objetivo en su sitio, incluso con roll', () => {
  for (const [u, v, roll] of [[0, 0, 0], [-0.4, 0.3, 0], [0.6, -0.5, 14], [0.2, 0.7, -30]]) {
    const pos = new Vector3(3, 1, 5), to = new Vector3(-1, 2.4, -2), o = C.optics(35, 36, 16 / 9);
    const q = C.project({ pos, q: C.aimQuat(pos, to, o.tanH, o.tanV, u, v, roll), ...o }, to); close(q.x, u); close(q.y, v); assert.ok(q.z > 0);
  }
});
test('35 mm full frame da 54,4° de campo horizontal', () => close((2 * Math.atan(C.optics(35, 36, 16 / 9).tanH)) / M.RAD, 54.43, 0.01));
test('dolly zoom conserva el tamaño del sujeto', () => {
  const t = C.applyMove(M.makeTake(), 'dolly_zoom', { amount: 0.8 }), size = k => k.lens / new Vector3(...k.p).distanceTo(new Vector3(...k.look));
  for (const k of t.keys) close(size(k), size(t.keys[0]), 1e-6);
});
test('la órbita mantiene la distancia', () => { const t = C.applyMove(M.makeTake(), 'orbit', { amount: 1 }); const d = t.keys.map(k => new Vector3(...k.p).distanceTo(new Vector3(...k.look))); d.forEach(x => close(x, d[0])); });
test('todos los movimientos generan claves finitas y ordenadas', () => {
  for (const m of Object.keys(C.MOVES)) { const t = C.applyMove(M.makeTake(), m, { amount: 0.7 }); assert.ok(t.keys.every((k, i) => [...k.p, ...k.look, k.lens].every(Number.isFinite) && (!i || k.t > t.keys[i - 1].t)), m); }
});
test('cada tamaño de plano se reconoce como lo que es', () => {
  const o = M.makeObject('human'), p = M.makeProject({ objects: [o] });
  for (const size of Object.keys(C.FRAMINGS)) { p.shots = [M.makeShot({ takes: [M.makeTake({ aim: o.id, keys: [C.frameKey(p, o, 0, { size })] })] })]; assert.equal(readShot(p, p.shots[0], M.ranges(p.shots)[0]).size, size); }
});
test('la acción acompaña a su plano al alargar, mover y borrar', () => {
  const p = M.pilot(), cap = p.objects.find(o => o.name === 'Nave insignia'), [a, b, c, d, e] = p.shots;
  M.setShots(p, [{ ...a, dur: a.dur + 24 }, b, c, d, e]); assert.equal(cap.from, 264); assert.equal(cap.keys[0].f, 264);
  M.setShots(p, [p.shots[0], p.shots[2], p.shots[3], p.shots[4]]); assert.equal(cap.from, 192);
  assert.ok(p.objects.every(o => o.keys.every((k, i) => !i || k.f > o.keys[i - 1].f)));
});
test('rotación, posición y poses se interpolan', () => {
  const o = M.makeObject('human'); M.setKey(o, 0, { p: [0, 0, 0], r: [0, 0, 0], s: [1, 1, 1] }, 'lineal'); M.setKey(o, 48, { p: [0, 0, 4], r: [0, 90, 0], s: [1, 1, 1] });
  assert.deepEqual(M.sample(o, 24).p, [0, 0, 2]); assert.equal(M.sample(o, 24).r[1], 45); close(M.speedAt(o, 24), 2); close(M.strideAt({ ...o, orient: true }, 48), 4, 1e-6);
  o.acts = [{ f: 10, pose: 'sentado' }]; assert.equal(M.poseAt(o, 5).knee, 0); assert.equal(M.poseAt(o, 30).knee, 88);
});
test('los hijos heredan la transformación del padre', () => {
  const a = M.makeObject('car', { p: [10, 0, 0], r: [0, 90, 0] }), b = M.makeObject('box', { p: [0, 0, 2], parent: a.id }), p = M.makeProject({ objects: [a, b] });
  const v = new Vector3().setFromMatrixPosition(M.worldMatrix(p, b, 0)); close(v.x, 12); close(v.z, 0); assert.ok(M.wouldLoop(p, a.id, b.id));
});
test('la cobertura no salta el eje y un contraplano cruzado se detecta', () => {
  const a = M.makeObject('human', { name: 'A', p: [-1, 0, 0], r: [0, 90, 0] }), b = M.makeObject('human', { name: 'B', p: [1, 0, 0], r: [0, -90, 0] }), p = M.makeProject({ objects: [a, b], axis: [a.id, b.id] });
  for (const side of [1, -1]) {
    const T = C.coverage(p, a, b, 0, side); p.shots = T.map(t => M.makeShot({ takes: [t] }));
    p.shots.forEach((_, i) => assert.equal(C.axisSide(p, 0, camOf(p, i)), side, T[i].name));
    assert.ok(!analyze(p).some(x => x.title.startsWith('Salto de eje')));
  }
  p.shots = [M.makeShot({ takes: [C.coverage(p, a, b, 0, 1)[0]] }), M.makeShot({ takes: [C.coverage(p, a, b, 0, -1)[3]] })];
  assert.ok(analyze(p).some(x => x.title.startsWith('Salto de eje')));
});
test('cortar una toma no mueve la cámara', () => {
  const t = C.applyMove(M.makeTake(), 'crane', { amount: 1 }), a = C.sliceTake(t, 0, 0.5), b = C.sliceTake(t, 0.5, 1);
  assert.deepEqual(a.keys.at(-1).p, b.keys[0].p); assert.deepEqual(a.keys[0].p, t.keys[0].p);
});
test('las secuencias largas se parten en cortes de 45 s como máximo', () => {
  const p = M.makeProject({ shots: [20, 20, 20, 10].map(s => M.makeShot({ dur: s * 24 })) }), b = P.blocks(p);
  assert.deepEqual(b.map(x => x.shots), [[0, 1], [2, 3]]); assert.equal(b[1].start, 960);
});
test('el prompt numera las referencias y respeta cada perfil', () => {
  const p = M.pilot(), hero = p.objects[0], fleet = p.objects.find(o => o.name === 'Escolta 1');
  p.refs = [{ id: 'r1', name: 'Viajero', cat: 'personaje', objects: [hero.id], role: '' }, { id: 'r2', name: 'Flota', cat: 'vehiculo', objects: [fleet.id], role: '' }, { id: 'r3', name: 'No', cat: 'estilo', use: false }];
  const b = P.blocks(p)[0], h = P.compile(p, b), a = P.compile(p, b, { profile: 'api' });
  assert.match(h, /@video1/); assert.match(h, /@image2 defines .* Use it in shot 5 only/); assert.match(a, /Video 1/); assert.doesNotMatch(a, /@/); assert.doesNotMatch(h, /@image3/);
  assert.match(h, /Shot 5 \(15-20s\)/); assert.ok(!/undefined|NaN/.test(h + a));
  const j = P.requestJSON(p, b, a, {}); assert.equal(j.parameters.duration, 20); assert.equal(j.input.media.length, 3);
  const k = P.keyframeJSON(p, 0, 'x'); assert.ok(k.input.media.every(m => !m.type.startsWith('reference')));
});
test('la validación detecta límites reales', () => {
  const p = M.makeProject({ shots: [M.makeShot({ dur: 24 })], aspect: '2.39:1' }), t = P.validate(p, P.blocks(p), ['¿qué?'], new Map()).map(x => x.title).join('|');
  assert.match(t, /demasiado corta/); assert.match(t, /español/); assert.match(t, /2\.39:1 se exporta en 21:9/);
  for (const r of Object.values(M.SIZES)) for (const [w, h] of Object.values(r)) assert.ok(w % 2 === 0 && h % 2 === 0);
});
test('la foto se calibra con el suelo y vuelve a su píxel', () => {
  // Suelo plano con un muro a 12 m visto desde 1,6 m de altura; disparidad con escala desconocida.
  const w = 160, h = 90, tanV = 0.643 / (w / h), D = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 1 - ((y + 0.5) / h) * 2; D[y * w + x] = Math.max(1 / 12, (-v * tanV) / 1.6); } const mn = Math.min(...D), mx = Math.max(...D); const N = D.map(d => (d - mn) / (mx - mn)), s = F.fitScene(N, w, h);
  assert.ok(s.calibrated); close(F.depthOf(s, 0), 12, 0.1); const low = F.unproject(s, 0.3, 1 - ((85.5) / 90) * 2, N[85 * w]); close(low[1], 0, 0.02); const q = F.unproject(s, 0.5, 0.2, 0.4), z = F.BACK - q[2]; close(q[0] / (z * s.tanH), 0.5); close((q[1] - F.EYE) / (z * s.tanV), 0.2);
  const lens = F.coverLens(s, 16 / 9); assert.ok(18 / lens < s.tanH); assert.deepEqual([...F.spread([-1, 0.2, -1, 0.9], 4, 1)], [0.2, 0.2, 0.2, 0.9]);
});
const pose = o => { const rig = RG.skeleton(RG.bodyOf(o)); RG.applyPose(rig, M.poseAt(o, 0)); rig.root.updateMatrixWorld(true); return rig; }, at = (rig, n) => rig[n].getWorldPosition(new Vector3());
test('manos y pies llegan a donde se arrastran, con cualquier anatomía', () => {
  for (const body of [{}, { heads: 2, arms: 4, legU: 0.22, armU: 0.19 }]) for (const pre of ['pie', 'sentado', 'agachado']) for (const [n, d] of [['handR', [-0.05, 0.12, 0.2]], ['handL', [0.1, 0.25, 0.05]], ...(body.arms ? [['handL2', [0.02, 0.2, 0.15]]] : []), ['footL', [0.03, 0.15, 0.1]]]) {
    const o = M.makeObject('human', { body, acts: [{ f: 0, pose: pre }] }), rig = pose(o), t = at(rig, n).add(new Vector3(...d)), foot = n.startsWith('foot'), q = foot && RG.worldOf(rig[n]).q, sh = at(rig, foot ? 'hipL' : n.replace('hand', 'sh')), L = foot ? rig.L.hip - rig.L.ankle : rig.L.el + rig.L.wr; if (t.distanceTo(sh) > L * 0.99) t.sub(sh).setLength(L * 0.95).add(sh);
    M.writePose(o, 0, RG.reach(rig, n, t, q || null)); const r = pose(o); assert.ok(at(r, n).distanceTo(t) < 2e-3, `${pre} ${n} ${at(r, n).distanceTo(t)}`); if (foot) assert.ok(RG.worldOf(r[n]).q.angleTo(q) < 0.01); if (foot) { const kneeFwd = at(r, 'kneeL').sub(at(r, 'hipL').add(at(r, 'footL')).multiplyScalar(0.5)); assert.ok(kneeFwd.z > -0.02, 'la rodilla no dobla al revés'); }
  }
  const o = M.makeObject('human'), rig = pose(o); RG.reach(rig, 'handR', new Vector3(-9, 9, 9)); assert.ok(at(rig, 'handR').toArray().every(Number.isFinite));
});
test('las claves de pose se alcanzan, se interpolan y se mueven con su plano', () => {
  const o = M.makeObject('human'), p = M.makeProject({ objects: [o] }), turn = d => [0, 0, Math.sin(d * M.RAD / 2), Math.cos(d * M.RAD / 2)], deg = f => 2 * Math.asin(M.poseAt(o, f).j?.shR?.[2] || 0) / M.RAD;
  M.writePose(o, 5, { shR: turn(30) }); close(deg(60), 30, 1e-3); assert.equal(o.acts.length, 0); M.keyPose(o, 10); M.writePose(o, 40, { shR: turn(90) }); assert.deepEqual(o.acts.map(a => [a.f, a.k]), [[10, true], [40, true]]);
  close(deg(0), 30, 1e-3); close(deg(10), 30, 1e-3); close(deg(25), 60, 1e-2); close(deg(40), 90, 1e-3); close(deg(70), 90, 1e-3);
  M.writePose(o, 40, {}, [0, -0.2, 0]); assert.ok(M.poseAt(o, 25).hp[1] < -0.05); const eye = f => M.anchor(p, o, f).y; assert.ok(eye(10) - eye(40) > 0.3, 'la cámara sigue la cabeza al agacharse'); M.setShots(p, [{ ...p.shots[0], id: 'n', dur: 24 }, p.shots[0]]); assert.equal(o.acts[1].f, 64);
});
test('reflejar dos veces devuelve la pose', () => {
  const o = M.makeObject('human', { body: { heads: 2, arms: 4 }, acts: [{ f: 0, pose: 'senalar' }] }), a = pose(o), hand = at(a, 'handR'), rig = RG.skeleton(RG.bodyOf(o)); Object.assign(o.acts[0], RG.mirror(rig, M.poseAt(o, 0))); const b = pose(o); close(at(b, 'handL').x, -hand.x, 2e-3); close(at(b, 'handL').y, hand.y, 2e-3); Object.assign(o.acts[0], RG.mirror(rig, M.poseAt(o, 0))); assert.ok(at(pose(o), 'handR').distanceTo(hand) < 3e-3);
});
test('el cuerpo low poly es sano: pesos completos, caras hacia fuera y altura exacta', () => {
  for (const body of [{}, { heads: 2, arms: 4, look: [{ hair: 'gorra', hood: 'puesta' }, { hair: 'largo', hood: 'abajo' }] }]) for (const photo of [false, true]) {
    const g = BG.bodyGeometry(M.makeObject('human', { body }), photo), a = g.attributes, n = a.position.count; assert.ok(n % 3 === 0 && n / 3 < 3200, `${n / 3} caras`); for (const k in a) assert.ok(a[k].array.every(Number.isFinite), k);
    for (let i = 0; i < n; i++) { let w = 0; for (let c = 0; c < 4; c++) w += a.skinWeight.getComponent(i, c); close(w, 1, 1e-5); } for (let i = 0; i < n; i++) assert.ok(a.uv.getX(i) >= 0 && a.uv.getX(i) <= 1 && a.uv.getY(i) >= 0 && a.uv.getY(i) <= 1);
    let vol = 0; const v = i => new Vector3().fromBufferAttribute(a.position, i); for (let i = 0; i < n; i += 3) vol += v(i).dot(v(i + 1).cross(v(i + 2))) / 6; assert.ok(vol > 0.01, 'volumen ' + vol); g.computeBoundingBox(); assert.ok(Math.abs(g.boundingBox.min.y) < 1e-3 && g.boundingBox.max.y > 0.98 && g.boundingBox.max.y < 1.12);
  }
  const s = BG.solidGeometry((u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.45 ? 1 : 0), () => 0.5, [1, 1], 0.5), q = s.attributes.position; let vol = 0; const v = i => new Vector3().fromBufferAttribute(q, i); for (let i = 0; i < q.count; i += 3) vol += v(i).dot(v(i + 1).cross(v(i + 2))) / 6; assert.ok(vol > 0.2 && vol < 0.5, 'sólido ' + vol);
});
test('dos posturas con las mismas piernas son un cuerpo de dos cabezas y cuatro brazos', () => {
  const P = o => Array.from({ length: 33 }, (_, i) => { const [x, y] = o[i] || [0.5, 0.5]; return { x, y, visibility: 1 }; }), legs = { 23: [0.57, 0.59], 24: [0.46, 0.59], 25: [0.58, 0.74], 26: [0.45, 0.75], 27: [0.56, 0.87], 28: [0.44, 0.88] }, head = x => ({ 0: [x, 0.28], 2: [x + 0.01, 0.27], 5: [x - 0.01, 0.27], 9: [x + 0.01, 0.3], 10: [x - 0.01, 0.3] });
  const a = P({ ...legs, ...head(0.61), 11: [0.64, 0.36], 12: [0.46, 0.35], 13: [0.7, 0.45], 14: [0.33, 0.45], 15: [0.81, 0.5], 16: [0.26, 0.51] }), b = P({ ...legs, ...head(0.44), 11: [0.59, 0.35], 12: [0.39, 0.37], 13: [0.68, 0.45], 14: [0.32, 0.45], 15: [0.66, 0.57], 16: [0.36, 0.57] });
  const m = K.marksFrom([a, b], 0.82); assert.equal(m.heads, 2); assert.equal(m.nArms, 4); assert.ok(m.eyes[0][0] < m.eyes[1][0]); assert.ok(m.arms[1].L[2][0] > m.arms[0].L[2][0]); const one = K.marksFrom([a], 0.82); assert.equal(one.heads, 1); assert.equal(one.nArms, 2); const far = b.map(q => ({ ...q, x: q.x - 0.4 })); assert.equal(K.marksFrom([a, far], 0.82).heads, 1, 'dos personas separadas no se mezclan'); assert.equal(K.marksFrom([], 1), null);
});
test('el prompt protege la anatomía y el acabado elegidos', () => {
  const o = M.makeObject('human', { desc: 'the twin guard', body: { heads: 2, arms: 4 } }), p = M.makeProject({ objects: [o] }); p.shots[0].takes[0].keys = [C.frameKey(p, o, 0, { size: 'ws' })]; const b = P.blocks(p)[0]; assert.match(P.compile(p, b), /one single body with two heads and four arms/); assert.match(P.compile(p, b), /none of that look may appear/); p.film = 'lowpoly'; assert.match(P.compile(p, b), /Keep its low-poly design/); assert.doesNotMatch(P.compile(p, b), /none of that look/);
});
const volume = g => { const a = g.attributes.position, v = i => new Vector3().fromBufferAttribute(a, i); let s = 0; for (let i = 0; i < a.count; i += 3) s += v(i).dot(v(i + 1).cross(v(i + 2))) / 6; return s; };
test('cada forma llena su caja, es cerrada y mira hacia fuera, también reflejada', () => {
  for (const shape of Object.keys(BD.SHAPES)) for (const flip of [undefined, 'x', 'z']) { const q = { ...BD.readPart({ shape, size: [2, 1, 3], at: [0, 0, 0], points: shape === 'lathe' ? [[0, 0], [1, 0.3], [0.6, 1], [0, 1]] : shape === 'tube' ? [[0, 0, 0], [0, 1, 0], [1, 2, 0]] : [[0, 0], [2, 0], [1.5, 1], [0, 1]], radius: 0.1 }), flip }, g = BD.pieceGeometry(q); g.computeBoundingBox(); const b = g.boundingBox.getSize(new Vector3()); q.size.forEach((v, i) => close(b.getComponent(i), v, 1e-3)); if (shape !== 'tube') assert.ok(volume(g) > 0.3, `${shape} ${flip} ${volume(g)}`); }
  const car = BD.pieceGeometry(BD.readPart({ shape: 'profile', size: [2, 1, 4], at: [0, 0, 0], points: [[2, 0], [2, 0.2], [-2, 1], [-2, 0]] })), a = car.attributes.position; let front = -9; for (let i = 0; i < a.count; i++) if (a.getZ(i) > 1.99) front = Math.max(front, a.getY(i)); assert.ok(front < -0.2, 'la nariz baja queda hacia +Z');
});
test('repeticiones y espejos se abren en piezas sueltas', () => {
  const w = BD.expand([{ shape: 'cylinder', size: [1, 0.2, 1], at: [1, 0.5, 2], rot: [0, 10, 90], mirror: 'xz' }]); assert.equal(w.length, 4); assert.deepEqual([...new Set(w.map(q => q.p.join()))].length, 4); const r = BD.expand([{ shape: 'box', at: [2, 0, 0], repeat: { n: 4, turn: 90 } }]); close(r[1].p[0], 0, 1e-3); close(Math.abs(r[1].p[2]), 2, 1e-3); assert.equal(BD.expand([{ shape: 'box', repeat: { n: 1e9, step: [1, 0, 0] } }]).length, 120);
  const g = BD.buildGeometry(w); assert.equal(g.attributes.piece.getX(g.attributes.piece.count - 1), 3);
});
test('una respuesta desprolija se lee y una inútil se explica', () => {
  const s = BD.readScene(BD.extractJSON('Claro, aquí va:\n```json\n{"items":[{"name":"X","parts":[{"shape":"cubo raro","size":[1,"2",null],"at":[5,9,5],"color":"rojo"},],},{"person":{"pose":"sit"}},7]}\n```\n¡Listo!')); assert.equal(s.items.length, 2); assert.equal(s.items[0].parts[0].shape, 'box'); close(BD.partsBox(s.items[0].parts).min.y, 0, 1e-6); close(s.items[0].parts[0].p[0], 0); assert.equal(s.items[1].person, 'sentado');
  assert.throws(() => BD.extractJSON('no puedo ayudarte'), /piezas/); assert.throws(() => BD.extractJSON('{"items":[{"name":"a"'), /cortada|piezas/); assert.throws(() => BD.readScene({ items: [] }), /ninguna pieza/);
  const t = BD.readPart({ shape: 'tube', at: [0, 10, 0], radius: 0.1, points: [[0, 9, 0], [0, 11, 0]] }); close(t.p[1], 10, 0.01);
});
test('la perspectiva recupera altura de cámara, distancia y tamaño', () => {
  // Tres postes de 2 m vistos por una cámara a 1,7 m con horizonte al 45 %.
  const lens = 30, aspect = 16 / 9, horizon = 0.45, tanH = 18 / lens, tanV = tanH / aspect, pitch = Math.atan((horizon - 0.5) * 2 * tanV), eye = 1.7, see = (x, y, d) => { const Y = y - eye, c = Math.cos(pitch), s = Math.sin(pitch), z = d * c - Y * -s, v = Y * c - d * s; return [(x / z / tanH + 1) / 2, (1 - v / z / tanV) / 2]; };
  const items = [[-2, 6], [1, 9], [3, 14]].map(([x, d], i) => { const a = see(x, 0, d), b = see(x, 2, d); return { name: 'p' + i, parts: [{ shape: 'box', size: [0.1, 2, 0.1], at: [0, 1, 0] }], box: [a[0] - 0.003, b[1], a[0] + 0.003, a[1]] }; });
  const q = BD.solve(BD.readScene({ camera: { horizon, lens }, items }), aspect); close(q.eye, eye, 0.12); [[-2, 6], [1, 9], [3, 14]].forEach(([x, d], i) => { close(q.items[i].p[0], x, 0.25); close(6 - q.items[i].p[2], d, d * 0.08); });
});
test('un edificio cortado se alinea por su borde visible y no invade al protagonista', () => {
  const box = (s, y) => [{ shape: 'box', size: s, at: [0, y, 0] }], q = BD.solve(BD.readScene({ camera: { horizon: 0.5, lens: 35 }, items: [{ name: 'auto', box: [0.45, 0.6, 0.7, 0.75], yaw: -90, parts: box([1.9, 1.2, 4.3], 0.6) }, { name: 'casa', set: true, cropped: true, box: [0, 0.2, 0.55, 0.8], parts: box([20, 8, 10], 4) }, { name: 'fuego', with: 'auto', box: [0.5, 0.4, 0.6, 0.7], parts: box([1, 2, 1], 1) }] }), 16 / 9), [car, house, fire] = q.items;
  const right = house.p[0] + (house.size[0] * house.k) / 2, d = 6 - house.p[2] - (house.size[2] * house.k) / 2; assert.ok(right / d < 0.55, 'borde derecho cerca del 55 % de la foto'); assert.ok(house.p[2] + (house.size[2] * house.k) / 2 < car.p[2] - 0.9, `${house.p} ${car.p}`); close(fire.p[2], car.p[2], 0.05); assert.ok(fire.p[1] < 1);
});
test('el prompt explica los volúmenes blancos sin confundir su color', () => {
  const a = M.makeObject('build', { desc: 'a red sports car', white: true, parts: BD.expand([{ shape: 'box' }]) }), o = M.makeObject('build', { desc: 'a white mansion', white: true, isSet: true, p: [0, 0, -4], parts: BD.expand([{ shape: 'box', size: [6, 4, 2], at: [0, 2, 0] }]) }), p = M.makeProject({ objects: [a, o], refs: [{ id: 'r', name: 'x', cat: 'vehiculo', objects: [a.id] }] }), t = P.compile(p, P.blocks(p)[0]); assert.match(t, /stand-ins for: a red sports car \(from @image1\); a white mansion/); assert.match(t, /White only means unfinished/); assert.doesNotMatch(t, /The grey model/); assert.equal(P.idColor(p, o)[1], 'light grey');
});
test('cada servicio recibe sus límites, sus etiquetas y su tamaño de guía', () => {
  const p = M.makeProject({ shots: [4, 4, 4, 4, 1].map(s => M.makeShot({ dur: s * 24 })), aspect: '21:9' }), L = P.limitsOf('meta'), b = P.blocks(p, L.split, L.min, L.max); assert.deepEqual(b.map(x => x.frames / 24), [8, 9]); assert.equal(P.blocks(p).length, 1); assert.deepEqual(P.guideSize(p, 'meta'), [1680, 720]); assert.deepEqual(P.guideSize(p, 'higgsfield'), [1470, 630]); assert.equal(P.resOf({ ...p, res: '480P' }, 'meta'), '720P'); assert.match(P.compile(p, b[0], { profile: 'meta' }), /@Video1 is the blocking/);
  const q = M.makeProject({ shots: [M.makeShot({ dur: 72 })] }); assert.ok(P.validate(q, P.blocks(q), [''], new Map(), 'meta').some(x => x.level === 'error' && /corta/.test(x.title))); assert.ok(!P.validate(q, P.blocks(q), [''], new Map()).some(x => x.level === 'error'));
});
test('normalize completa archivos viejos y rechaza basura', () => {
  assert.throws(() => M.normalize({})); assert.throws(() => M.normalize({ ...M.makeProject(), version: 9 }));
  const p = M.normalize({ shots: [{ id: 'x', dur: 10 }], objects: [{ type: 'human', id: 'h' }, { type: 'nada' }] }); assert.equal(p.objects.length, 1); assert.equal(p.shots[0].takes.length, 1);
});
test('lo que flota queda en el aire, en su sitio de la imagen, y cada copia es un objeto', () => {
  const lens = 35, aspect = 16 / 9, tanH = 18 / lens, tanV = tanH / aspect, items = [{ name: 'persona', box: [0.2, 0.45, 0.25, 0.8], height: 1.75, person: { pose: 'stand' } }, { name: 'ojo', floating: true, pitch: 20, yaw: 30, box: [0.45, 0.1, 0.65, 0.1 + 0.2 * aspect], parts: [{ shape: 'sphere', sides: 24, size: [20, 20, 20] }] }, { name: 'roca', floating: true, box: [0.7, 0.1, 0.74, 0.17], copies: [[0.8, 0.2, 0.82, 0.235], [0.3, 0.3, 0.32, 0.335]], parts: [{ shape: 'rock', size: [4, 4, 4], seed: 3 }] }];
  const s = BD.readScene({ camera: { horizon: 0.5, lens }, items }), q = BD.solve(s, aspect), eye = q.items[1], z = 6 - eye.p[2]; assert.equal(q.items.length, 5); assert.deepEqual(q.items.slice(2).map(i => i.name), ['roca', 'roca 2', 'roca 3']); assert.equal(new Set(q.items.slice(2).map(i => i.parts[0].seed)).size, 3); for (const r of q.items.slice(1)) assert.ok(r.p[1] > 1, `${r.name} ${r.p}`);
  const a = 20 * Math.PI / 180, y = 30 * Math.PI / 180, c = [eye.p[0] + 10 * Math.sin(a) * Math.sin(y), eye.p[1] + 10 * Math.cos(a), eye.p[2] + 10 * Math.sin(a) * Math.cos(y)], d = 6 - c[2]; close(c[0] / d / tanH / 2 + 0.5, 0.55, 0.01); close(0.5 - (c[1] - q.eye) / d / tanV / 2, 0.1 + 0.1 * aspect, 0.01); assert.ok(z > 50);
});
test('una montaña llena su recuadro y conserva fondo', () => {
  const aspect = 16 / 9, tanH = 18 / 35, tanV = tanH / aspect, q = BD.solve(BD.readScene({ camera: { horizon: 0.5, lens: 35 }, items: [{ name: 'p', box: [0.2, 0.45, 0.25, 0.8], person: {} }, { name: 'm', set: true, box: [0.3, 0.2, 0.7, 0.55], parts: [{ shape: 'ridge', size: [100, 30, 40], seed: 2 }] }] }), aspect), m = q.items[1], z = 6 - m.p[2]; close(m.size[0] * m.fit[0] / z / tanH / 2, 0.4, 0.02); close(0.5 - (m.size[1] * m.fit[1] - q.eye) / z / tanV / 2, 0.2, 0.02); assert.ok(m.size[2] * m.fit[2] > 1);
});
test('la misma semilla repite la roca y otra la cambia', () => { const g = seed => [...BD.pieceGeometry(BD.readPart({ shape: 'rock', seed })).attributes.position.array].join(); assert.equal(g(4), g(4)); assert.notEqual(g(4), g(5)); });
// Proyecta cajas reales con una cámara conocida: la respuesta exacta que daría un modelo perfecto.
const shootBoxes = (list, { eye, tilt, lens, aspect = 16 / 9 }) => { const t = -tilt * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), tanH = 18 / lens, tanV = tanH / aspect; return list.map(({ name, size: [w, h, d], x, z, yaw = 0, ...o }) => { const a = yaw * Math.PI / 180, P = []; for (const i of [-0.5, 0.5]) for (const j of [-0.5, 0.5]) for (const y of [0, h]) { const X = x + i * w * Math.cos(a) + j * d * Math.sin(a), Z = -z - i * w * Math.sin(a) + j * d * Math.cos(a), Y = y - eye, q = Y * s - Z * c, v = Y * c + Z * s; P.push([(X / q / tanH + 1) / 2, (1 - v / q / tanV) / 2]); } const X = P.map(p => p[0]), Y = P.map(p => p[1]); return { name, yaw, ...o, box: [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], parts: [{ shape: 'box', size: [w, h, d] }] }; }); };
const VILLAGE = [['a', [6, 6, 5], -7, 26, 30], ['b', [5, 7, 5], 6, 30, -20], ['c', [2, 4, 2], 0, 38, 0], ['d', [1, 1, 1], 1, 20, 10], ['e', [4.3, 1.4, 1.8], -1, 28, 15], ['f', [0.6, 1.8, 0.6], 3, 23, 0]].map(([name, size, x, z, yaw]) => ({ name, size, x, z, yaw }));
test('la cámara se recupera a nivel, elevada y casi cenital aunque la pista venga mal', () => {
  for (const [eye, tilt, lens] of [[1.6, -4, 32], [9, 18, 40], [20, 35, 45], [32, 60, 28]]) { const list = tilt === 60 ? VILLAGE.map(o => ({ ...o, z: o.z - 10 })) : VILLAGE, items = shootBoxes(list, { eye, tilt, lens }), q = BD.solve(BD.readScene({ camera: { tilt: tilt + 9, lens: lens * 1.15 }, items }), 16 / 9); close(-q.pitch * 180 / Math.PI, tilt, 5); assert.ok(Math.abs(Math.log(q.eye / eye)) < 0.3, `${tilt}: altura ${q.eye} y era ${eye}`); q.items.forEach((it, i) => assert.ok(Math.hypot(it.p[0] - list[i].x, 6 - it.p[2] - list[i].z) < list[i].z * 0.25, `${tilt} ${it.name} ${it.p}`)); }
});
test('una medida mala no arrastra la cámara', () => { const items = shootBoxes(VILLAGE, { eye: 20, tilt: 35, lens: 45 }); items[3].parts[0].size = [3, 3, 3]; const q = BD.solve(BD.readScene({ camera: { tilt: 30, lens: 45 }, items }), 16 / 9); close(-q.pitch * 180 / Math.PI, 35, 5); });
test('la base de un diorama queda bajo el suelo y sostiene lo demás', () => {
  const o = { eye: 20, tilt: 35, lens: 45 }, base = shootBoxes([{ name: 'base', size: [24, 2, 24], x: 0, z: 29 }], { ...o, eye: 22 })[0], q = BD.solve(BD.readScene({ camera: { tilt: 32, lens: 45 }, items: [...shootBoxes(VILLAGE, o), { ...base, ground: true, set: true }] }), 16 / 9), g = q.items.at(-1); close(g.p[1], -2 * g.k, 0.01); close(g.k, 1, 0.2); close(6 - g.p[2], 29, 4); for (const it of q.items.slice(0, -1)) close(it.p[1], 0);
});
test('una base cortada por el cuadro nunca tapa la escena', () => {
  const o = { eye: 20, tilt: 35, lens: 45 }, q = BD.solve(BD.readScene({ camera: { tilt: 32, lens: 45, items: [...shootBoxes(VILLAGE, o), { name: 'base', ground: true, set: true, cropped: true, box: [0, 0.3, 1, 1], parts: [{ shape: 'box', size: [70, 6, 55] }] }] } }), 16 / 9), g = q.items.at(-1); close(g.p[1] + g.height * g.k, 0, 0.02); for (const it of q.items.slice(0, -1)) assert.ok(Math.abs(it.p[0] - g.p[0]) < g.size[0] * g.fit[0] / 2 && Math.abs(it.p[2] - g.p[2]) < g.size[2] * g.fit[2] / 2, it.name);
});
test('un interior arma sus muros y cuelga lo que va en ellos', () => {
  const o = { eye: 1.5, tilt: 0, lens: 24 }, items = shootBoxes([{ name: 'cama', size: [1.6, 0.9, 2], x: 0.5, z: 5 }, { name: 'silla', size: [0.5, 0.9, 0.5], x: -1.2, z: 3.5 }, { name: 'mesa', size: [1.2, 0.75, 0.8], x: 1.5, z: 3.4 }], o), wall = shootBoxes([{ name: 'm', size: [5, 2.7, 0.001], x: 0, z: 6 }], o)[0].box, pic = shootBoxes([{ name: 'p', size: [1, 0.8, 0.001], x: 0, z: 6 }], { ...o, eye: 0.2 })[0].box;
  const q = BD.solve(BD.readScene({ camera: { tilt: 0, lens: 24 }, room: { back: wall }, items: [...items, { name: 'cuadro', wall: 'back', box: pic, parts: [{ shape: 'box', size: [1, 0.8, 0.05] }] }] }), 16 / 9), by = n => q.items.find(i => i.name === n); close(6 - by('Muro del fondo').p[2], 6, 0.7); close(by('Muro del fondo').size[0], 5, 0.6); assert.ok(by('Muro izquierdo') && by('Muro derecho') && by('Techo')); close(by('cuadro').p[1], 1.3, 0.25); close(by('cuadro').p[2], by('Muro del fondo').p[2], 0.3);
});
const REF = { eye: 1.6, pitch: 0, lens: 35 };
test('algo enorme y lejano se acerca sin cambiar cómo se ve', () => {
  const box = [0.4, 0.1, 0.5, 0.1 + 0.1 * 16 / 9], it = h => BD.solve(BD.readScene({ items: [{ name: 'ojo', kit: 'ojo', height: h, floating: true, box }] }), 16 / 9, 6, REF).items[0], a = it(20), b = it(900); assert.ok(6 - b.p[2] < 150); const ang = o => [(o.p[1] - 1.6) / (6 - o.p[2]), o.size[1] * o.k / (6 - o.p[2])]; ang(a).forEach((v, i) => close(v, ang(b)[i], 0.01));
});
test('un témpano conserva su parte hundida bajo el suelo', () => { const it = BD.readScene({ items: [{ name: 't', parts: [{ shape: 'rock', size: [6, 4, 5], at: [0, 1, 0] }] }] }).items[0]; close(it.parts[0].p[1], 1); close(it.height, 3, 0.01); });
test('todo el catálogo se construye, apoya en el suelo y tiene tamaño real', () => {
  for (const k of Object.values(KT.KIT)) { if (!k.parts) { assert.ok(k.type ? M.TYPES[k.type] : k.human, k.id); continue; } const P = KT.kitParts(k.id), b = BD.partsBox(P), h = b.max.y - Math.max(0, b.min.y); assert.ok(P.length && P.length < 400, k.id); assert.ok(h > 0.1 && h < 100, `${k.id} ${h}`); assert.ok(b.min.y > -1.5 && b.min.y < 0.05, `${k.id} base ${b.min.y}`); for (const q of P) assert.ok(BD.pieceGeometry(q).attributes.position.array.every(Number.isFinite), k.id); }
  for (const s of Object.values(KT.STARTS)) for (const i of s.items) assert.ok(KT.KIT[i[0]], i[0]);
});
test('buscar en el catálogo ignora tildes y acepta sinónimos', () => { assert.equal(KT.findKit('automovil')[0].id, 'auto'); assert.ok(KT.findKit('coche').some(k => k.id === 'auto')); assert.equal(KT.findKit('zzz').length, 0); });
test('la revisión lee solo cambios válidos', () => {
  const q = BD.readReview({ fix: [{ id: 2, yaw: 30 }, { id: 3 }, { id: 'x', yaw: 1 }, { id: 4, kit: 'bote', box: [0.1, 0.2, 0.3, 0.4] }], add: [{ name: 'a', kit: 'pino', box: [0, 0, 0.1, 0.4] }, { name: 'sin lugar', kit: 'pino' }], remove: [5, 'no'] }); assert.deepEqual(q.fix.map(x => x.id), [2, 4]); assert.ok(q.fix[1].parts.length > 5); assert.deepEqual(q.add.map(x => x.name), ['a']); assert.deepEqual(q.remove, [5]);
  const one = BD.readReview({ fix: [{ id: 4, yaw: 5, box: [0, 0, 1, 1] }], add: [{ name: 'a', kit: 'pino', box: [0, 0, 0.1, 0.4] }] }, true); assert.equal(one.fix[0].box, undefined); assert.equal(one.add.length, 0); assert.throws(() => BD.readReview({ items: [] }), /revisión/);
});
test('un elemento fijo no se mueve al resolver de nuevo', () => { const q = BD.solve({ items: [{ ...BD.readScene({ items: [{ name: 'a', kit: 'casa', box: [0.1, 0.4, 0.4, 0.7] }] }).items[0], fixed: [9, 0, -9] }] }, 16 / 9, 6, REF); assert.deepEqual(q.items[0].p, [9, 0, -9]); assert.equal(q.items[0].k, 1); });
