// Estudio, monitor, visor inmersivo y manipuladores.
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { pieceMatrix, refit } from './build.js';
import { deltaOf, isIK, reach, split, turnWorld, worldOf } from './rig.js';
import { FPS, RAD, RATIOS, SETTLE, poseAt, writePose, anchor, clamp, corners, headingAt, isVisible, ranges, sample, setKey, takeOf, total, worldMatrix } from './model.js';
import { cameraAt, optics } from './camera.js';
import { S, commit, cur, curTake, live, objSel, seek, ui } from './store.js';
import { Stage } from './stage.js';

const $ = s => document.querySelector(s), round = (v, n = 4) => +v.toFixed(n);
export const view = { stage: null, dirty: true, need() { this.dirty = true; } };
let hold = {}, jballs;
let stage, cam, orbit, giz, dummy, lines, balls, holder, canvas, last = 0, t0 = 0, dragging = false, busy = false;
const keys = new Set(), rects = {};

class Lines {
  constructor(max) { const g = new T.BufferGeometry(); this.a = new Float32Array(max * 3); this.c = new Float32Array(max * 3); g.setAttribute('position', new T.BufferAttribute(this.a, 3)); g.setAttribute('color', new T.BufferAttribute(this.c, 3)); this.o = new T.LineSegments(g, new T.LineBasicMaterial({ vertexColors: true, fog: false, transparent: true, depthTest: false, opacity: 0.9 })); this.o.frustumCulled = false; this.o.renderOrder = 5; this.max = max; }
  begin() { this.n = 0; } seg(a, b, col) { if (this.n + 2 > this.max) return; for (const v of [a, b]) { v.toArray(this.a, this.n * 3); col.toArray(this.c, this.n * 3); this.n++; } }
  end() { const g = this.o.geometry; g.setDrawRange(0, this.n); g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; }
}
const COL = { cam: new T.Color('#ffb066'), other: new T.Color('#7b7f86'), path: new T.Color('#7fc6d8'), sel: new T.Color('#fff2d8'), axis: new T.Color('#e4708a') };

export function init(onError) {
  canvas = $('#gl'); view.stage = stage = new Stage(canvas); stage.onready = () => { attach(); view.need(); }; holder = $('#stage');
  cam = new T.PerspectiveCamera(45, 1, 0.05, 3000); cam.position.set(9, 6, 13); orbit = new OrbitControls(cam, $('#studio')); orbit.target.set(0, 1, 0); orbit.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.ROTATE, RIGHT: T.MOUSE.PAN }; orbit.maxDistance = 700; orbit.addEventListener('change', () => view.need()); orbit.update();
  const grid = new T.GridHelper(60, 60, '#8a8d92', '#6a6d72'); grid.material.transparent = true; grid.material.opacity = 0.28; grid.material.fog = false; grid.position.y = 0.012; stage.helpers.add(grid);
  lines = new Lines(9000); stage.helpers.add(lines.o); dummy = new T.Object3D(); stage.helpers.add(dummy); balls = new T.Group(); jballs = new T.Group(); stage.helpers.add(balls, jballs);
  giz = new TransformControls(cam, $('#studio')); giz.setSize(0.85); stage.helpers.add(giz.getHelper()); giz.addEventListener('change', () => view.need());
  giz.addEventListener('dragging-changed', e => { orbit.enabled = !e.value; dragging = e.value; if (e.value && pieceSel()) hold = { size: [...pieceSel().q.size] }; if (e.value && rigSel()) { stage.pose(S.p, S.f); const g = rigSel().rig; hold = { footL: worldOf(g.footL), footR: worldOf(g.footR) }; } if (!e.value) commit(); }); giz.addEventListener('objectChange', fromGizmo);
  canvas.addEventListener('webglcontextlost', () => onError('Se perdió la conexión con la tarjeta gráfica. Se recupera sola en unos segundos.')); canvas.addEventListener('webglcontextrestored', () => { stage.rts.clear(); view.need(); });
  bindPick(); bindFinder(); new ResizeObserver(layout).observe(holder); requestAnimationFrame(loop);
}
// Punta de un eje del manipulador en coordenadas 0..1 del estudio.
export function gizmoHandle(axis) { let v; giz.getHelper().updateMatrixWorld(true); giz._gizmo.picker[giz.mode].children.filter(m => m.name === axis).forEach(m => { const c = new T.Box3().setFromObject(m).getCenter(new T.Vector3()); if (!v || c.y > v.y) v = c; }); v.project(cam); return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 }; }
export const setBusy = v => { busy = v; view.need(); };
export const studioPose = () => ({ p: cam.position.toArray().map(v => round(v)), look: orbit.target.toArray().map(v => round(v)) });

function near(a, prev) { while (a - prev > 180) a -= 360; while (a - prev < -180) a += 360; return round(a, 3); }
function fromGizmo() {
  if (rigSel()) return rigDrag(); if (pieceSel()) return pieceDrag(); const k = S.sel; if (!k) return;
  if (k.kind === 'obj') {
    const o = objSel(), n = stage.nodes.get(o.id), g = n.group, old = sample(o, S.f), inv = n.boned ? stage.nodes.get(o.parent).rig.root.scale.x : 1;
    const v = { p: g.position.toArray().map(x => round(x * inv)), r: [near(g.rotation.x / RAD, old.r[0]), o.orient && giz.mode !== 'rotate' ? old.r[1] : near(g.rotation.y / RAD, old.r[1]), near(g.rotation.z / RAD, old.r[2])], s: g.scale.toArray().map(x => Math.max(0.01, round(x * inv))) };
    writeObj(o, v);
  } else { const q = curTake().keys[k.i], v = dummy.position.toArray().map(x => round(x)); if (k.part === 'p') q.p = v; else q.look = v; }
  live();
}
// ---------- piezas ----------
export function pieceSel() { const o = objSel(), q = S.piece && o?.type === 'build' && o.parts[S.piece.i]; return q ? { o, q, g: stage.nodes.get(o.id)?.group } : null; }
function pieceDrag() {
  const { o, q, g } = pieceSel(); dummy.updateMatrixWorld(true); g.updateWorldMatrix(true, false); const m = g.matrixWorld.clone().invert().multiply(new T.Matrix4().compose(dummy.position, dummy.quaternion, new T.Vector3(1, 1, 1))), p = new T.Vector3(), t = new T.Quaternion(), s = new T.Vector3(); m.decompose(p, t, s);
  if (giz.mode === 'scale') q.size = hold.size.map((v, i) => Math.max(0.01, round(v * Math.abs(dummy.scale.getComponent(i)), 3))); else { q.p = p.toArray().map(v => round(v, 3)); const e = new T.Euler().setFromQuaternion(t, 'YXZ'); q.r = [e.x, e.y, e.z].map(v => round(v / RAD, 2)); } refit(o); live();
}
// ---------- articulación ----------
export function rigSel() { const o = objSel(), n = S.rig && o?.type === 'human' && stage.nodes.get(o.id); return n?.rig ? { o, rig: n.rig } : null; }
export const usesIK = j => isIK(j) && S.gizmo !== 'rotate';
// Un preajuste tarda unos fotogramas en llegar: articular a mitad de camino engañaría al ojo.
export function settle(o) { const a = o.acts.filter(x => x.f <= S.f).at(-1); if (a && !a.k && a.f > 0 && S.f < a.f + SETTLE) seek(Math.min(a.f + SETTLE, total(S.p) - 1)); }
function rigDrag() {
  const { o, rig } = rigSel(), j = S.rig.j, at = dummy.position.clone(), turn = dummy.quaternion.clone(); stage.pose(S.p, S.f); let d = {}, hp;
  if (!usesIK(j)) { turnWorld(rig[j], turn); d[j] = deltaOf(rig[j]); }
  else if (j === 'hips') { const old = poseAt(o, S.f).hp || [0, 0, 0], v = rig.root.worldToLocal(at.clone()); hp = v.clone().sub(rig.hips.position).toArray().map((x, i) => x + old[i]); rig.hips.position.copy(v); rig.root.updateWorldMatrix(true, true); for (const n of ['footL', 'footR']) Object.assign(d, reach(rig, n, hold[n].p, hold[n].q)); }
  else d = reach(rig, j, at, split(j).part === 'foot' ? hold[j].q : null);
  writePose(o, S.f, d, hp); live();
}
// Lleva una mano o un pie a un punto; lo usan las pruebas y los atajos.
export function reachTo(j, p) { const { o, rig } = rigSel(); stage.pose(S.p, S.f); writePose(o, S.f, reach(rig, j, new T.Vector3(...p), split(j).part === 'foot' ? worldOf(rig[j]).q : null)); commit(); }
export function jointAt(j) { const { rig } = rigSel(); stage.pose(S.p, S.f); return worldOf(rig[j]).p; }
export const toScreen = v => { const q = v.clone().project(cam); return { x: (q.x + 1) / 2, y: (1 - q.y) / 2 }; };
export function writeObj(o, v) { const old = sample(o, S.f); v = { p: [...old.p], r: [...old.r], s: [...old.s], ...v }; if (o.keys.length) setKey(o, Math.round(S.f), v); else Object.assign(o, v); }

// ---------- distribución ----------
export function layout() {
  const W = holder.clientWidth, H = holder.clientHeight; if (!W || !H) return; const dpr = Math.min(1.5, devicePixelRatio); stage.r.setPixelRatio(dpr); stage.r.setSize(W, H, false);
  const a = RATIOS[S.p.aspect], fit = (x, y, w, h) => { const k = Math.min(w, h * a); return { x: Math.round(x + (w - k) / 2), y: Math.round(y + (h - k / a) / 2), w: Math.round(k), h: Math.round(k / a) }; }, v = S.vf ? 'camara' : S.view;
  rects.studio = v === 'camara' ? null : v === 'doble' ? { x: 0, y: 0, w: Math.floor(W / 2) - 2, h: H } : { x: 0, y: 0, w: W, h: H };
  if (v === 'estudio') { let w = Math.min(W * 0.38, 460), h = w / a; if (h > H * 0.5) { h = H * 0.5; w = h * a; } rects.cam = { x: Math.round(W - w - 14), y: 14, w: Math.round(w), h: Math.round(h) }; }
  else rects.cam = v === 'doble' ? fit(W / 2 + 2, 0, W / 2 - 2, H) : fit(0, 0, W, H);
  for (const [id, r] of [['#studio', rects.studio], ['#monitor', rects.cam]]) { const e = $(id); e.hidden = !r; if (r) Object.assign(e.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' }); }
  if (rects.studio) { cam.aspect = rects.studio.w / rects.studio.h; cam.updateProjectionMatrix(); } view.need();
}
const camFn = () => { const c = cur(), t = curTake(); if (S.vf) return () => finderCam(t); return f => cameraAt(S.p, c.shot, c.start, t, f); };

function helpers() {
  lines.begin(); const c = cur(), f = S.f, R = ranges(S.p.shots), a = RATIOS[S.p.aspect], P = S.p;
  P.shots.forEach((s, i) => {
    const on = i === c.i, t = takeOf(s), q = cameraAt(P, s, R[i].start, t, on ? f : R[i].start, a), col = on ? COL.cam : COL.other, d = on ? Math.min(2.2, q.focus * 0.4) : 0.5;
    const pt = (u, v) => new T.Vector3(u * q.tanH * d, v * q.tanV * d, -d).applyQuaternion(q.q).add(q.pos), z = [pt(-1, -1), pt(1, -1), pt(1, 1), pt(-1, 1)];
    z.forEach((v, j) => { lines.seg(q.pos, v, col); lines.seg(v, z[(j + 1) % 4], col); }); lines.seg(z[3].clone().lerp(z[2], 0.35), pt(0, 1.45), col); lines.seg(pt(0, 1.45), z[3].clone().lerp(z[2], 0.65), col);
    if (on) { lines.seg(q.pos, q.target, COL.other); if (t.keys.length > 1 || t.follow) { let p0 = null; for (let j = 0; j <= 48; j++) { const v = cameraAt(P, s, R[i].start, { ...t, shake: 0 }, R[i].start + (j / 48) * (s.dur - 1), a).pos; if (p0) lines.seg(p0, v, COL.cam); p0 = v; } } }
  });
  const o = objSel();
  if (o) {
    if (isVisible(o, f) && o.mode !== 'lugar' && !rigSel() && !pieceSel()) { const k = corners(P, o, f); for (const [x, y] of [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]) lines.seg(k[x], k[y], COL.sel); }
    if (o.keys.length > 1) { let p0 = null; const lo = o.keys[0].f, hi = o.keys.at(-1).f, base = 0.05; for (let j = 0; j <= 80; j++) { const v = new T.Vector3().fromArray(sample(o, lo + ((hi - lo) * j) / 80).p); v.y += base; if (p0) lines.seg(p0, v, COL.path); p0 = v; } for (const k of o.keys) { const v = new T.Vector3(...k.p); lines.seg(v.clone().setY(v.y - 0.12), v.clone().setY(v.y + 0.3), COL.path); } }
    if (o.type === 'human') { const h = headingAt(o, f) * RAD, b = anchor(P, o, f).setY(sample(o, f).p[1] + 0.03), e = b.clone().add(new T.Vector3(Math.sin(h), 0, Math.cos(h)).multiplyScalar(0.8)); lines.seg(b, e, COL.sel); }
  }
  const [x, y] = P.axis.map(id => P.objects.find(q => q.id === id)); if (x && y && x !== y) { const A = anchor(P, x, f).setY(0.05), B = anchor(P, y, f).setY(0.05), d = B.clone().sub(A).multiplyScalar(0.6); lines.seg(A.clone().sub(d), B.clone().add(d), COL.axis); }
  const Q = pieceSel(); if (Q) { const m = new T.Matrix4().multiplyMatrices(worldMatrix(P, Q.o, f), pieceMatrix(Q.q)), c = []; for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) c.push(new T.Vector3(x * Q.q.size[0], y * Q.q.size[1], z * Q.q.size[2]).applyMatrix4(m)); for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b)) lines.seg(c[i], c[i | b], COL.cam); }
  const G = rigSel(); if (G) for (const n of G.rig.names) { const j = G.rig[n]; if (j.parent.isBone) lines.seg(j.parent.getWorldPosition(new T.Vector3()), j.getWorldPosition(new T.Vector3()), COL.path); }
  const names = G ? G.rig.names : []; while (jballs.children.length < names.length) jballs.add(new T.Mesh(new T.IcosahedronGeometry(1, 1), new T.MeshBasicMaterial({ depthTest: false, transparent: true, fog: false })));
  jballs.children.forEach((b, i) => { const n = names[i]; b.visible = !!n; if (!n) return; b.userData.joint = n; G.rig[n].getWorldPosition(b.position); b.scale.setScalar(cam.position.distanceTo(b.position) * (isIK(n) ? 0.0105 : 0.0068)); b.material.color.set(S.rig.j === n ? '#ffffff' : isIK(n) ? '#ffb066' : '#7fc6d8'); b.renderOrder = 7; });
  lines.end();
  const t = curTake(), want = G || Q ? [] : t.keys.flatMap((k, i) => [{ i, part: 'p', v: k.p }, ...(t.aim ? [] : [{ i, part: 'look', v: k.look }])]);
  while (balls.children.length < want.length) balls.add(new T.Mesh(new T.SphereGeometry(1, 14, 10), new T.MeshBasicMaterial({ depthTest: false, transparent: true, fog: false })));
  balls.children.forEach((b, i) => { const w = want[i]; b.visible = !!w; if (!w) return; b.userData.key = w; b.position.fromArray(w.v); const on = S.sel?.kind === 'key' && S.sel.i === w.i && S.sel.part === w.part; b.scale.setScalar(cam.position.distanceTo(b.position) * (w.part === 'p' ? 0.0085 : 0.006)); b.material.color.set(on ? '#ffffff' : w.part === 'p' ? '#ffb066' : '#7fc6d8'); b.renderOrder = 6; });
  attach();
}
export function attach() {
  if (dragging) return; const k = S.sel; let to = null, o; const G = rigSel();
  if (G && G.rig[S.rig.j] && isVisible(G.o, S.f) && !S.playing && !S.vf) { const ik = usesIK(S.rig.j), w = worldOf(G.rig[S.rig.j]); dummy.position.copy(w.p); dummy.quaternion.copy(ik ? new T.Quaternion() : w.q); if (giz.object !== dummy) giz.attach(dummy); const m = ik ? 'translate' : 'rotate'; if (giz.mode !== m) giz.setMode(m); giz.setSpace(ik ? 'world' : 'local'); giz.setSize(0.6); giz.setTranslationSnap(null); giz.setRotationSnap(S.snap ? 15 * RAD : null); return; }
  giz.setSize(0.85); if (G) { if (giz.object) giz.detach(); return; } const Q = pieceSel();
  if (Q?.g && isVisible(Q.o, S.f) && !S.playing && !S.vf) { Q.g.updateWorldMatrix(true, false); const m = new T.Matrix4().multiplyMatrices(Q.g.matrixWorld, pieceMatrix(Q.q)); m.decompose(dummy.position, dummy.quaternion, dummy.scale); dummy.scale.set(1, 1, 1); if (giz.object !== dummy) giz.attach(dummy); if (giz.mode !== S.gizmo) giz.setMode(S.gizmo); giz.setSpace(S.gizmo === 'translate' ? 'world' : 'local'); giz.setTranslationSnap(S.snap ? 0.1 : null); giz.setRotationSnap(S.snap ? 15 * RAD : null); return; }
  dummy.quaternion.identity(); dummy.scale.set(1, 1, 1);
  if (k?.kind === 'obj' && (o = objSel()) && !o.locked && isVisible(o, S.f)) to = stage.nodes.get(o.id)?.group; else if (k?.kind === 'key') { dummy.position.fromArray(curTake().keys[k.i][k.part]); to = dummy; }
  if (S.playing || S.vf) to = null; if (to) { if (giz.object !== to) giz.attach(to); const m = k.kind === 'key' ? 'translate' : S.gizmo; if (giz.mode !== m) giz.setMode(m); giz.setSpace(m === 'translate' ? 'world' : 'local'); giz.setTranslationSnap(S.snap ? 0.5 : null); giz.setRotationSnap(S.snap ? 15 * RAD : null); } else if (giz.object) giz.detach();
}
function loop(now) {
  requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000); last = now; if (busy) return;
  if (S.vf) moveFinder(dt);
  if (S.playing && !(S.tab === 'resultado' && S.result.url)) { const c = cur(), one = S.loop === 'plano' || S.vf?.rec, a = one ? S.loopStart ?? c.start : 0, b = one ? S.loopEnd ?? c.end : total(S.p); let f = Math.floor(((now - t0) / 1000) * FPS); if (f >= b) { if (S.vf?.rec) return stopRecord(); t0 = now - (a / FPS) * 1000; f = a; } if (f !== S.f) seek(f); }
  if (!view.dirty || !rects.cam || !holder.clientWidth || holder.offsetParent === null) return; view.dirty = false; draw();
}
function draw() {
  const R = stage.r, H = holder.clientHeight, c = cur(); R.setRenderTarget(null); R.setScissorTest(false); R.setClearColor('#0c0d0e', 1); R.clear();
  if (rects.studio) { const r = rects.studio; cam.userData = { dist: cam.position.distanceTo(orbit.target), target: orbit.target }; stage.pose(S.p, S.f); helpers(); stage.studio(S.p, c.shot, S.f, cam, r.x, H - r.y - r.h, r.w, r.h); }
  const q = rects.cam, d = R.getPixelRatio(), info = stage.shoot(S.p, c.shot, camFn(), S.f, Math.max(2, Math.round(q.w * d)), Math.max(2, Math.round(q.h * d)), { mode: S.mode, range: [c.start, c.end - 1], optics: S.optics ? (S.playing || dragging || S.vf ? 4 : 24) : 0 }); stage.present(q.x, H - q.y - q.h, q.w, q.h);
  $('#hud').textContent = `${c.i + 1}. ${c.shot.name}   ${Math.round(info.lens)} mm   f/${info.fstop}   foco ${info.focus.toFixed(1)} m`; view.info = info;
}
export function play(v = !S.playing) { S.playing = v; const c = cur(); S.loopStart = c.start; S.loopEnd = c.end; if (v && S.loop !== 'plano' && S.f >= total(S.p) - 1) seek(0); t0 = performance.now() - (S.f / FPS) * 1000; ui(); view.need(); }

// ---------- selección ----------
function bindPick() {
  const el = $('#studio'); let down; el.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, e.button, giz.axis]; });
  el.addEventListener('pointerup', e => {
    if (!down || down[2] !== 0 || (down[3] && !rigSel() && !pieceSel()) || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const r = el.getBoundingClientRect(), ray = new T.Raycaster(); ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), cam); ray.far = 3000;
    stage.pose(S.p, S.f); balls.updateMatrixWorld(true); const b = ray.intersectObjects(balls.children.filter(x => x.visible))[0]; if (b) { const { i, part } = b.object.userData.key; S.sel = { kind: 'key', i, part }; return ui(); }
    const G = rigSel(); if (G) { jballs.updateMatrixWorld(true); const near = b => ray.ray.distanceToPoint(b.position) / b.scale.x * (isIK(b.userData.joint) ? 0.6 : 1), q = ray.intersectObjects(jballs.children.filter(x => x.visible)).map(x => x.object).sort((x, y) => near(x) - near(y))[0]; if (q) { S.rig = { j: q.userData.joint }; settle(G.o); return ui(); } if (down[3]) return; const s = stage.pick(ray); if (s?.object === G.rig.mesh) { const a = G.rig.mesh.geometry.attributes, i = s.face.a; let m = 0; for (let c = 1; c < 4; c++) if (a.skinWeight.getComponent(i, c) > a.skinWeight.getComponent(i, m)) m = c; S.rig = { j: G.rig.names[a.skinIndex.getComponent(i, m)] }; settle(G.o); return ui(); } }
    if (pieceSel()) { const h = stage.pick(ray); if (h?.object.userData.id === S.sel.id) { S.piece = { i: h.object.geometry.attributes.piece.getX(h.face.a) }; return ui(); } if (down[3]) return; S.piece = null; }
    const h = stage.pick(ray); S.sel = h ? { kind: 'obj', id: h.object.userData.id } : null; ui();
  });
}
export function focusSel() { const o = objSel(); const v = o ? anchor(S.p, o, S.f) : S.sel?.kind === 'key' ? new T.Vector3(...curTake().keys[S.sel.i][S.sel.part]) : new T.Vector3(0, 1, 0), size = o ? Math.max(...corners(S.p, o, S.f).map(c => c.distanceTo(v))) : 1.5, d = cam.position.clone().sub(orbit.target).normalize(); orbit.target.copy(v); cam.position.copy(v).addScaledVector(d, Math.max(2.5, size * 2.8)); orbit.update(); }
// Muestra un lugar recién creado desde arriba y un costado de la cámara que tomó la foto.
export function framePlace(eye, main) { const e = new T.Vector3(...eye), m = new T.Vector3(...main), d = e.clone().sub(m).setY(0), L = Math.max(6, d.length()); d.normalize().applyAxisAngle(new T.Vector3(0, 1, 0), 0.5); orbit.target.copy(m).setY(1.2); cam.position.copy(m).addScaledVector(d, L * 1.45).setY(L * 0.6 + 1); orbit.update(); }
// Encuadra el cuerpo entero para trabajar sus articulaciones.
export function frameBody() { const o = objSel(), h = anchor(S.p, o, S.f), base = new T.Vector3(...sample(o, S.f).p), H = o.size[1] * sample(o, S.f).s[1], c = h.lerp(base, 0.45), d = cam.position.clone().sub(orbit.target).normalize(), y = headingAt(o, S.f) * RAD, f = new T.Vector3(Math.sin(y), 0, Math.cos(y)); if (d.dot(f) < 0.3) d.copy(f).applyAxisAngle(new T.Vector3(0, 1, 0), 0.5); d.y = 0.22; orbit.target.copy(c); cam.position.copy(c).addScaledVector(d.normalize(), H * 1.75); orbit.update(); }
export function setView(n) { const d = cam.position.distanceTo(orbit.target), v = { 1: [0, 0.05, 1], 3: [1, 0.05, 0], 7: [0, 1, 0.001] }[n]; cam.position.copy(orbit.target).addScaledVector(new T.Vector3(...v).normalize(), d); orbit.update(); }
export const dropPoint = () => { const v = orbit.target.clone(); v.y = 0; return v.toArray().map(x => round(x, 2)); };

// ---------- visor del director ----------
function finderCam(t) { const v = S.vf, { tanH, tanV } = optics(v.lens, t.sensor, RATIOS[S.p.aspect]), q = new T.Quaternion().setFromEuler(new T.Euler(v.pitch, v.yaw, v.roll * RAD, 'YXZ')), dir = new T.Vector3(0, 0, -1).applyQuaternion(q); return { pos: v.pos.clone(), q, dir, tanH, tanV, lens: v.lens, roll: v.roll, focus: v.dist, fstop: t.fstop, shutter: t.shutter, ev: t.ev, target: v.pos.clone().addScaledVector(dir, v.dist) }; }
export function finder(on = !S.vf) {
  if (on) { const c = cur(), q = cameraAt(S.p, c.shot, c.start, curTake(), S.f), e = new T.Euler().setFromQuaternion(q.q, 'YXZ'); S.playing = false; S.sel = null; S.vf = { pos: q.pos.clone(), vel: new T.Vector3(), yaw: e.y, pitch: e.x, roll: 0, lens: q.lens, dist: q.focus, rec: null, speed: 1 }; } else { if (S.vf?.rec) stopRecord(); S.vf = null; }
  document.body.classList.toggle('finder', !!S.vf); layout(); ui();
}
export function finderKey() { const c = finderCam(curTake()); return { p: c.pos.toArray().map(v => round(v)), look: c.target.toArray().map(v => round(v)), lens: round(S.vf.lens, 2), roll: S.vf.roll }; }
export function record() { const c = cur(); seek(c.start); S.vf.rec = []; S.loopStart = c.start; S.loopEnd = c.end; S.playing = true; t0 = performance.now() - (c.start / FPS) * 1000; ui(); }
function stopRecord() {
  const r = S.vf.rec; S.vf.rec = null; S.playing = false; if (r.length > 2) {
    const n = Math.max(2, Math.min(24, Math.round(cur().shot.dur / 10))), t = curTake(), avg = (i, k) => { const w = r.slice(Math.max(0, i - 3), i + 4); return w[0][k].map((_, j) => round(w.reduce((s, x) => s + x[k][j], 0) / w.length)); };
    Object.assign(t, { aim: '', follow: false, shake: 0, ease: 'lineal', move: 'custom', keys: Array.from({ length: n + 1 }, (_, i) => { const j = Math.round((i / n) * (r.length - 1)); return { t: i / n, p: avg(j, 'p'), look: avg(j, 'look'), lens: r[j].lens, roll: r[j].roll }; }) });
    seek(cur().start); S.vf = null; document.body.classList.remove('finder'); layout(); commit();
  } else ui();
}
function moveFinder(dt) {
  const v = S.vf, k = c => (keys.has(c) ? 1 : 0), pad = navigator.getGamepads?.().find(Boolean), dz = x => (Math.abs(x || 0) < 0.12 ? 0 : x), g = pad ? pad.axes.map(dz) : [0, 0, 0, 0], b = i => pad?.buttons[i]?.value || 0;
  v.yaw -= g[2] * dt * 1.6 * (35 / v.lens); v.pitch = clamp(v.pitch - g[3] * dt * 1.2 * (35 / v.lens), -1.5, 1.5); if (b(4) || b(5)) v.lens = clamp(v.lens * (1 + (b(5) - b(4)) * dt), 10, 300);
  const goal = new T.Vector3(k('KeyD') - k('KeyA') + g[0], 0, k('KeyS') - k('KeyW') + g[1]).applyAxisAngle(new T.Vector3(0, 1, 0), v.yaw); goal.y = k('KeyE') - k('KeyQ') + b(7) - b(6); goal.multiplyScalar(2 * v.speed * (keys.has('ShiftLeft') ? 4 : 1)); v.vel.lerp(goal, 1 - Math.exp(-7 * dt)); if (v.vel.lengthSq() > 1e-6) { v.pos.addScaledVector(v.vel, dt); v.pos.y = Math.max(0.05, v.pos.y); }
  if (v.rec) { const f = finderKey(); v.rec.push(f); } view.need();
}
function bindFinder() {
  const el = $('#monitor'); let on = false;
  el.addEventListener('pointerdown', e => { if (S.vf && !e.target.closest('button,input')) { on = true; el.setPointerCapture(e.pointerId); } }); el.addEventListener('pointerup', () => { on = false; });
  el.addEventListener('pointermove', e => { if (!on || !S.vf) return; const k = 0.0032 * (35 / S.vf.lens); S.vf.yaw += e.movementX * k; S.vf.pitch = clamp(S.vf.pitch + e.movementY * k, -1.5, 1.5); });
  el.addEventListener('wheel', e => { if (!S.vf) return; e.preventDefault(); S.vf.lens = clamp(S.vf.lens * Math.exp(-e.deltaY * 0.0008), 10, 300); }, { passive: false });
  addEventListener('keydown', e => { if (S.vf && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) keys.add(e.code); }); addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
}
