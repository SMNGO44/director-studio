// Operaciones del director sobre el proyecto. Cada una deja un solo paso de deshacer.
import { LIGHT_TYPES, POSES, RATIOS, TYPES, anchor, clamp, clone, isBackdrop, makeObject, makeShot, makeTake, keyPose, poseAt, poseTarget, ranges, sample, writePose, setKey, setShots, takeOf, uid } from './model.js';
import { ANGLES, FRAMINGS, MOVES, SIDES, applyMove, cameraAt, coverage, frameKey, frameOf, intentTake, optics, overShoulder, pointOfView, sampleKeys, sliceTake } from './camera.js';
import { subjectOf } from './analyze.js';
import { Euler, Quaternion, Vector3 } from 'three';
import * as B from './build.js';
import { sceneGLB } from './glb.js';
import { slug } from './prompt.js';
import * as AI from './ai.js';
import { KIT, STARTS, kitParts, outfit } from './kit.js';
import * as SK from './skin.js';
import { bodyOf, mirror, skeleton } from './rig.js';
import { BACK, EYE, bounds, coverLens, fitScene } from './photo.js';
import { S, addAsset, assetURL, assets, commit, cur, curTake, download, objSel, seek, ui } from './store.js';
import { dropPoint, focusSel, frameBody, settle, studioPose, view, writeObj } from './viewport.js';
import { toast } from './dom.js';

const letter = n => 'Toma ' + String.fromCharCode(65 + (n % 26));
export const subject = () => S.p.objects.find(o => o.id === S.subject) || objSel() || subjectOf(S.p, cur().shot, cur()) || S.p.objects.find(o => o.type === 'human') || S.p.objects[0];

export function addObject(type, over = {}) { const n = S.p.objects.filter(o => o.type === type).length, o = makeObject(type, { p: dropPoint(), white: S.p.look === 'blanco' && !LIGHT_TYPES.has(type) && type !== 'fog', ...over }); if (n && !over.name) o.name += ' ' + (n + 1); if (type === 'spot') o.p[1] = 3; if (type === 'point') o.p[1] = 2; S.p.objects.push(o); S.sel = { kind: 'obj', id: o.id }; commit(); return o; }
export function removeSel() {
  if (S.piece) return dropPiece();
  if (S.sel?.kind === 'key') { const t = curTake(); if (t.keys.length < 2) return toast('Una toma necesita al menos una clave de cámara.'); t.keys.splice(S.sel.i, 1); S.sel = null; return commit(); }
  const o = objSel(); if (!o) return; if (o.locked) return toast(`${o.name} está bloqueado. Desbloquéalo para borrarlo.`);
  S.p.objects = S.p.objects.filter(x => x !== o); for (const x of S.p.objects) { if (x.parent === o.id) { x.parent = ''; x.bone = ''; } if (x.lookAt === o.id) x.lookAt = ''; }
  for (const s of S.p.shots) for (const t of s.takes) if (t.aim === o.id) { t.aim = ''; t.follow = false; } S.p.axis = S.p.axis.map(i => (i === o.id ? '' : i)); for (const r of S.p.refs) r.objects = (r.objects || []).filter(i => i !== o.id); S.sel = null; commit();
}
export function duplicateSel() { if (S.piece) return twinPiece(); const o = objSel(); if (!o) return; const c = { ...clone(o), id: uid('o'), name: o.name + ' copia' }; c.p[0] += o.size[0] * o.s[0] + 0.3; c.keys.forEach(k => { k.p[0] += o.size[0] * o.s[0] + 0.3; }); S.p.objects.push(c); S.sel = { kind: 'obj', id: c.id }; commit(); }
export function keyObj() { const o = objSel(); if (o) { setKey(o, S.f, sample(o, S.f)); commit(); toast(`Clave de ${o.name} en el fotograma ${S.f + 1}.`); } else keyCam(); }
export function setPose(o, pose) { o.acts = o.acts.filter(a => a.f !== S.f); o.acts.push({ f: S.f, pose }); if (S.rig && S.f) setTimeout(() => { settle(o); ui(); }); o.acts.sort((a, b) => a.f - b.f); commit(); toast(`${o.name}: ${POSES[pose].toLowerCase()} desde el fotograma ${S.f + 1}.`); }
export function walkHere(o) { if (!o.keys.length) setKey(o, S.f, sample(o, S.f), 'lineal'); const d = cur(), from = sample(o, S.f), last = o.keys.at(-1), f = Math.max(S.f, last.f) + 48; const h = (from.r[1] * Math.PI) / 180, k = o.size[1] / 1.8; o.orient = true; setKey(o, f, { ...from, p: [from.p[0] + Math.sin(h) * 2.6 * k, from.p[1], from.p[2] + Math.cos(h) * 2.6 * k] }, 'suave'); const end = ranges(S.p.shots).at(-1).end - 1; o.keys.forEach(x => { x.f = Math.min(x.f, end); }); o.keys = o.keys.filter((x, i, a) => i === a.length - 1 || x.f !== a[i + 1].f); commit(); seek(Math.min(f, end)); if (f >= d.end) toast('La marcha continúa en el plano siguiente.'); }
export function reparent(o, id) { o.parent = id; o.bone = ''; o.keys = []; const par = S.p.objects.find(x => x.id === id); o.p = par ? [0, par.type === 'human' ? 0 : par.size[1], 0] : dropPoint(); commit(); }

// ---------- cámara ----------
const setTake = t => { const s = cur().shot; s.takes[s.takes.indexOf(takeOf(s))] = t; S.sel = null; commit(); };
export function frameShot(size = S.size) { S.size = size; const o = subject(); if (!o) return toast('Agrega primero un elemento a la escena.'); const t = curTake(), key = frameKey(S.p, o, S.f, { size, angle: S.angle, yaw: SIDES[S.side], sensor: t.sensor }); setTake({ ...t, aim: o.id, frame: frameOf(S.p, o, S.f, key, t.sensor), follow: false, shake: 0, move: 'static', keys: [key] }); }
export function setMove(type, amount = S.amount) { const t = curTake(), base = type === t.move && t.base ? t.base : sampleKeys(t.keys, 0); setTake({ ...applyMove(t, type, { amount, base }), base: clone(base) }); if (type === 'tracking' && !t.aim) { const o = subject(); if (o) { curTake().aim = o.id; curTake().frame = frameOf(S.p, o, cur().start, curTake().keys[0], t.sensor); commit(); } } }
export function relation(kind) {
  const [a, b] = S.p.axis.map(id => S.p.objects.find(o => o.id === id)); if (!a || (kind === 'ots' && !b)) return toast(kind === 'ots' ? 'Elige los dos personajes del eje.' : 'Elige el personaje A del eje.');
  const key = kind === 'ots' ? overShoulder(S.p, a, b, S.f) : pointOfView(S.p, a, b, S.f), t = curTake(); setTake({ ...t, aim: b?.id || '', frame: b ? frameOf(S.p, b, S.f, key, t.sensor) : [0, 0], follow: false, shake: 0, move: 'static', keys: [key] });
}
export function addTake(t, msg) { const s = cur().shot; t.id = uid('t'); t.name = t.name || letter(s.takes.length); s.takes.push(t); s.take = s.takes.length - 1; S.sel = null; commit(); if (msg) toast(msg); }
export const cloneTake = () => { const s = cur().shot; addTake({ ...clone(curTake()), name: letter(s.takes.length) }); };
export function dropTake(i) { const s = cur().shot; if (s.takes.length < 2) return; s.takes.splice(i, 1); s.take = clamp(s.take > i ? s.take - 1 : s.take, 0, s.takes.length - 1); S.sel = null; commit(); }
export function useIntent(id) { const o = subject(); if (!o) return toast('Agrega primero un sujeto.'); addTake(intentTake(S.p, o, cur().start, id), 'Propuesta agregada como toma nueva. La anterior sigue ahí.'); }
export function cover(split) {
  const [a, b] = S.p.axis.map(id => S.p.objects.find(o => o.id === id)); if (!a || !b || a === b) return toast('Elige dos elementos distintos para el eje.');
  const c = cur(), T = coverage(S.p, a, b, c.start, S.axisFlip ? -1 : 1); if (!split) { c.shot.takes.push(...T); c.shot.take = c.shot.takes.length - T.length; S.sel = null; commit(); return toast('Cinco tomas nuevas en este plano. Cámbialas en el inspector.'); }
  if (c.shot.dur < 5 * 24) return toast('Para repartir la cobertura el plano debe durar al menos 5 segundos.');
  const n = Math.floor(c.shot.dur / 5), next = T.map((t, i) => makeShot({ ...(i ? {} : { id: c.shot.id }), name: t.name, dur: i < 4 ? n : c.shot.dur - n * 4, light: c.shot.light, intent: i ? '' : c.shot.intent, action: i ? '' : c.shot.action, takes: [t] })), list = [...S.p.shots]; list.splice(c.i, 1, ...next); S.p.shots = list; commit(); toast('El plano se repartió en cinco ángulos sin tocar la acción.');
}
export function keyCam(key) {
  const c = cur(), t = curTake(), tt = clamp((S.f - c.start) / Math.max(1, c.shot.dur - 1), 0, 1); let k = key; const cam = cameraAt(S.p, c.shot, c.start, { ...t, shake: 0 }, S.f);
  if (!k) k = { p: cam.pos.toArray(), look: cam.pos.clone().addScaledVector(cam.dir, cam.focus).toArray(), lens: cam.lens, roll: cam.roll };
  if (t.follow && t.aim) { const o = S.p.objects.find(x => x.id === t.aim), d = anchor(S.p, o, S.f).sub(anchor(S.p, o, c.start)).toArray(); k.p = k.p.map((v, i) => v - d[i]); k.look = k.look.map((v, i) => v - d[i]); }
  if (key && t.aim) { const o = S.p.objects.find(x => x.id === t.aim); t.frame = frameOf(S.p, o, S.f, key, t.sensor); }
  const i = t.keys.findIndex(x => Math.abs(x.t - tt) < 0.012); if (i >= 0) t.keys[i] = { ...k, t: t.keys[i].t }; else { t.keys.push({ ...k, t: +tt.toFixed(4) }); t.keys.sort((a, b) => a.t - b.t); } if (t.keys.length > 1) t.move = 'custom'; delete t.base; S.sel = null; commit(); toast(`Clave de cámara al ${Math.round(tt * 100)} % del plano.`);
}
export function fromStudio() { const s = studioPose(), t = curTake(); setTake({ ...t, aim: '', follow: false, shake: 0, move: 'static', keys: [{ t: 0, ...s, lens: t.keys[0].lens, roll: 0 }] }); }
export function matchHorizon(v) { const t = curTake(), k = t.keys[0], { tanV } = optics(k.lens, t.sensor, RATIOS[S.p.aspect]), pitch = -Math.atan(v * tanV), d = [k.look[0] - k.p[0], k.look[2] - k.p[2]], n = Math.hypot(...d) || 1; setTake({ ...t, aim: '', follow: false, move: 'static', shake: 0, keys: [{ ...k, t: 0, roll: 0, look: [k.p[0] + (d[0] / n) * 8, k.p[1] + Math.tan(pitch) * 8, k.p[2] + (d[1] / n) * 8] }] }); }

// ---------- planos ----------
export function addShot() { const c = cur(), t = clone(curTake()), end = sampleKeys(t.keys, 1), s = makeShot({ name: 'Plano ' + (S.p.shots.length + 1), takes: [makeTake({ keys: [{ ...clone(end), t: 0 }], aim: t.aim, frame: t.frame, sensor: t.sensor })] }), list = [...S.p.shots]; list.splice(c.i + 1, 0, s); setShots(S.p, list); commit(); seek(ranges(S.p.shots)[c.i + 1].start); }
export function dupShot() { const c = cur(), s = { ...clone(c.shot), id: uid('s'), name: c.shot.name + ' copia', approved: false, notes: [] }; const list = [...S.p.shots]; list.splice(c.i + 1, 0, s); setShots(S.p, list); commit(); seek(ranges(S.p.shots)[c.i + 1].start); }
export function dropShot() { if (S.p.shots.length < 2) return toast('El montaje necesita al menos un plano.'); const s = cur().shot; setShots(S.p, S.p.shots.filter(x => x !== s)); S.sel = null; commit(); }
export function cutShot() {
  const c = cur(), at = S.f - c.start; if (at < 6 || c.shot.dur - at < 6) return toast('Mueve el cursor al menos 6 fotogramas dentro del plano para cortarlo.');
  const n = Math.max(1, c.shot.dur - 1), part = (a, b) => c.shot.takes.map(t => { const x = sliceTake(t, a, b); if (a > 0 && t.follow && t.aim) { const o = S.p.objects.find(q => q.id === t.aim), d = anchor(S.p, o, S.f).sub(anchor(S.p, o, c.start)).toArray(); x.keys.forEach(k => { k.p = k.p.map((v, i) => v + d[i]); k.look = k.look.map((v, i) => v + d[i]); }); } delete x.base; return x; });
  const A = { ...c.shot, dur: at, takes: part(0, (at - 1) / n) }, B = { ...clone(c.shot), id: uid('s'), name: c.shot.name + ' B', dur: c.shot.dur - at, action: '', intent: '', notes: [], takes: part(at / n, 1) }, list = [...S.p.shots]; list.splice(c.i, 1, A, B); S.p.shots = list; S.sel = null; commit();
}

// ---------- importación ----------
const IMG = ['image/png', 'image/jpeg', 'image/webp'];
const measure = async blob => { const b = await createImageBitmap(blob), r = { w: b.width, h: b.height }; b.close(); return r; };
export async function importImage(file, as = 'ref') {
  if (!IMG.includes(file.type)) throw new Error(`${file.name}: usa PNG, JPG o WebP.`); let m; try { m = await measure(file); } catch { throw new Error(`${file.name}: la imagen está dañada.`); }
  const a = await addAsset(new Uint8Array(await file.arrayBuffer()), file.type, file.name), name = file.name.replace(/\.\w+$/, '');
  if (as !== 'escena') S.p.refs.push({ id: uid('r'), name, asset: a.id, mime: a.mime, w: m.w, h: m.h, cat: as === 'fondo' ? 'entorno' : 'personaje', role: '', avoid: '', objects: [], use: true });
  if (as !== 'ref') { const hgt = as === 'fondo' ? 40 : 2, w = (hgt * m.w) / m.h; const o = makeObject('image', { name, asset: a.id, size: [w, hgt, 0.02], mode: as === 'fondo' ? 'fondo' : 'tarjeta', p: as === 'fondo' ? [0, -4, -60] : dropPoint() }); S.p.objects.push(o); S.sel = { kind: 'obj', id: o.id }; }
  commit();
}
export async function importModel(file) {
  const a = await addAsset(new Uint8Array(await file.arrayBuffer()), /\.(obj|stl)$/i.test(file.name) ? 'model/plain' : 'model/gltf-binary', file.name); let m;
  try { m = await view.stage.loadModel(a); } catch (e) { assets.delete(a.id); throw new Error(`${file.name}: no se pudo leer. Usa GLB con texturas incluidas y sin compresión Draco, OBJ o STL. (${e.message})`); }
  const big = Math.max(...m.size), fix = big > 400 || big < 0.05 ? 1.8 / m.size[1] : 1, o = makeObject('model', { name: file.name.replace(/\.\w+$/, ''), asset: a.id, size: m.size.map(v => Math.max(0.001, v * fix)), clip: m.clips[0]?.name || '', white: S.p.look === 'blanco', p: dropPoint() }); S.p.objects.push(o); S.sel = { kind: 'obj', id: o.id }; commit();
  toast(fix !== 1 ? `${o.name} venía en otra escala. Se ajustó a 1,8 m de alto.` : `${o.name} mide ${o.size.map(v => v.toFixed(2)).join(' × ')} m.`);
}
export const isModel = f => /\.(glb|gltf|obj|stl)$/i.test(f.name);
export async function importFiles(files, as) { for (const f of files) try { if (isModel(f)) await importModel(f); else await importImage(f, as); } catch (e) { toast(e.message, 'error'); } ui(); }
// Convierte una referencia en un elemento de la escena según lo que define.
export const placedRef = r => S.p.objects.find(o => o.id === r.placed);
const PLACE = { personaje: { h: 1.8, relief: 0.3, desc: 'the main character' }, vehiculo: { h: 1.5, relief: 0.9, desc: 'the vehicle' }, objeto: { h: 1.7, relief: 0.5, desc: 'the key prop' } };
export const canPlace = r => r.cat === 'entorno' || !!PLACE[r.cat];
// Volumen rápido a partir del relieve de la foto, sin LLM. quick lo deja en blanco.
export async function placeRef(id, tell, quick = false) {
  const get = () => S.p.refs.find(x => x.id === id), r = get(), a = assets.get(r.asset); if (!a) throw new Error('Falta el archivo de esta imagen. Vuelve a agregarla.'); const url = assetURL(r.asset);
  if (r.cat === 'entorno') {
    const d = await AI.sceneDepth(url, tell), fit = fitScene(d.D, d.w, d.h), b = bounds(fit, d.D, d.w, d.h), n = await addAsset(d.png, 'image/png', 'profundidad.png'), q = get(); if (!q) return;
    const sky = await AI.edgeColor(url), o = makeObject('image', { name: q.name, desc: 'the main setting', asset: q.asset, depth: n.id, mode: 'lugar', facet: true, white: quick, scene: { ...fit, center: b.center, sky }, size: b.size, p: [...b.center], locked: true }); await view.stage.texture(n.id).ready; for (const x of S.p.objects) if (!x.keys.length && !x.parent && x.p[2] === 0 && S.p.refs.some(y => y.placed === x.id)) x.p[2] = 1.2; S.p.objects.push(o); keepSet(q, quick ? 'blanco' : 'textura', [o]); S.p.ground = false;
    const s = cur().shot; s.takes.push(makeTake({ name: 'Desde la foto', keys: [{ t: 0, p: [0, EYE, BACK], look: [0, EYE, BACK - 8], lens: coverLens(fit, RATIOS[S.p.aspect]), roll: 0 }] })); s.take = s.takes.length - 1; S.sel = null; commit(); return o;
  }
  const k = PLACE[r.cat], c = await AI.cutout(url, tell, r.cat === 'personaje'), img = await addAsset(c.png, 'image/png', r.name + '_recorte.png'), dep = await addAsset(await AI.estimateDepth(assetURL(img.id), tell), 'image/png', 'relieve.png'), q = get(); if (!q) return; await view.stage.texture(dep.id).ready;
  const now = placedRef(q), old = now || (r.cat === 'personaje' && S.p.objects.find(o => o.type === 'human' && o.visible && q.objects?.includes(o.id)));
  const o = makeObject('image', { name: q.name, desc: old?.desc || k.desc, asset: img.id, depth: dep.id, relief: k.relief, mode: 'tarjeta', person: r.cat === 'personaje', solid: r.cat !== 'personaje', white: quick, size: [+((k.h * c.w) / c.h).toFixed(3), k.h, k.relief], p: freeSpot() });
  S.p.objects.push(o); keepSet(q, quick ? 'blanco' : 'textura', [o]); S.sel = { kind: 'obj', id: o.id }; commit(); return o;
}
const freeSpot = () => { const front = S.p.objects.some(o => o.mode === 'lugar') ? 1.2 : 0, n = S.p.objects.filter(o => o.visible && ((o.type === 'image' && !isBackdrop(o)) || o.type === 'human' || (o.type === 'build' && !o.scenery))).length; return [n ? (n % 2 ? 1 : -1) * 1.3 * Math.ceil(n / 2) : 0, 0, front]; };
// Un elemento ocupa el lugar de otro: hereda posición, animación, cámaras y vínculos.
function swapObjects(from, to) {
  Object.assign(to, clone({ p: from.p, r: from.r, s: from.s, keys: from.keys, from: from.from, to: from.to, parent: from.parent, bone: from.bone, orient: !!from.orient, curve: !!from.curve })); to.visible = true; from.visible = false;
  for (const s of S.p.shots) for (const t of s.takes) if (t.aim === from.id) t.aim = to.id; S.p.axis = S.p.axis.map(i => (i === from.id ? to.id : i)); if (S.subject === from.id) S.subject = to.id;
  for (const x of S.p.objects) { if (x.parent === from.id) { x.parent = to.id; if (to.type !== 'human') x.bone = ''; } if (x.lookAt === from.id) x.lookAt = to.id; } for (const r of S.p.refs) if (r.objects) r.objects = [...new Set(r.objects.map(i => (i === from.id ? to.id : i)))];
}
export const STYLES = [['blanco', 'Low poly blanco', 'Volúmenes simples y editables. Lo más rápido y lo más claro para dirigir.'], ['textura', '3D texturizado', 'Volumen vestido con los colores de tu foto.']];
export const styleOf = r => (['blanco', 'textura'].includes(r.style) ? r.style : placedRef(r) ? (placedRef(r).white ? 'blanco' : 'textura') : S.p.look);
// Cada foto puede tener dos versiones en la escena, una por acabado. Solo se ve una.
export const setOf = (r, v) => (r.sets?.[v] || (!r.sets && v === 'textura' && r.placed ? [r.placed] : [])).map(id => S.p.objects.find(o => o.id === id)).filter(Boolean);
function keepSet(r, v, objs) {
  const other = v === 'blanco' ? 'textura' : 'blanco', prev = setOf(r, v), rest = setOf(r, other), shown = [...prev, ...rest].filter(o => o.visible); r.sets = { [other]: rest.map(o => o.id), [v]: objs.map(o => o.id) };
  if (shown.length === 1 && objs.length === 1 && r.cat !== 'entorno') swapObjects(shown[0], objs[0]); for (const o of rest) o.visible = false; for (const o of objs) o.visible = true;
  S.p.objects = S.p.objects.filter(o => !prev.includes(o) || objs.includes(o)); r.objects = [...new Set([...(r.objects || []).filter(i => S.p.objects.some(o => o.id === i)), ...objs.map(o => o.id)])]; r.placed = objs[0].id;
}
// Devuelve true si hace falta procesar la foto para tener ese acabado.
export function setStyle(r, v) {
  const now = placedRef(r), was = now && (setOf(r, 'blanco').includes(now) ? 'blanco' : 'textura'); r.style = v; S.p.look = v; if (!now) { commit(); return false; }
  if (r.cat === 'personaje') { if (now.type === 'human') now.white = v === 'blanco'; commit(); return now.type !== 'human'; } if (was === v) { commit(); return false; } const to = setOf(r, v); if (!to.length) { commit(); return true; }
  const from = setOf(r, was); if (from.length === 1 && to.length === 1 && r.cat !== 'entorno') swapObjects(from[0], to[0]); for (const o of from) o.visible = false; for (const o of to) o.visible = true; if (r.cat === 'entorno') S.p.ground = !to.some(o => o.mode === 'lugar'); r.placed = to[0].id; S.sel = null; commit(); return false;
}
export function finishAll(white) { S.p.look = white ? 'blanco' : 'textura'; for (const o of S.p.objects) if (!LIGHT_TYPES.has(o.type)) o.white = white; for (const r of S.p.refs) if (r.cat === 'personaje') r.style = S.p.look; commit(); }

// ---------- construir con un LLM ----------
const jpeg = async (c, aspect) => ({ aspect, mime: 'image/jpeg', bytes: new Uint8Array(await (await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.88))).arrayBuffer()) });
const shrink = async a => { const b = await createImageBitmap(new Blob([a.bytes], { type: a.mime })), k = Math.min(1, 1280 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); return c; };
// Regla de coordenadas: sin ella los modelos se equivocan mucho al medir dónde está cada cosa.
function ruler(x, y0, w, h) { x.save(); x.font = `${Math.max(10, Math.round(w / 90))}px sans-serif`; x.textBaseline = 'top'; for (let i = 0; i < 10; i++) { const X = (w * i) / 10, Y = y0 + (h * i) / 10, t = '.' + i; x.fillStyle = 'rgba(255,0,200,.45)'; if (i) { x.fillRect(X, y0, 1, h); x.fillRect(0, Y, w, 1); } x.fillStyle = '#ff00c8'; for (const [a, b] of [[X + 3, y0 + 2], [X + 3, y0 + h * 0.5 + 2], [3, Y + 2], [w * 0.5 + 3, Y + 2]]) x.fillText(t, a, b); } x.restore(); }
const refAsset = r => { const a = assets.get(r.asset); if (!a) throw new Error('Falta el archivo de esta imagen. Vuelve a agregarla.'); return a; };
export async function refBrief(id) { const r = S.p.refs.find(x => x.id === id), c = await shrink(refAsset(r)), place = r.cat === 'entorno', aspect = c.width / c.height; if (place) ruler(c.getContext('2d'), 0, c.width, c.height); return { image: await jpeg(c, aspect), prompt: B.brief(place ? 'lugar' : 'objeto', { aspect, text: r.note || '' }) }; }
// Huella de un elemento recién colocado: si cambia, es que el director lo tocó y la revisión lo respeta.
const print = o => { let a = 7; for (const c of JSON.stringify([o.p, o.r, o.s, o.size, o.parts, o.body, o.acts, o.keys, o.parent])) a = (Math.imul(a, 31) + c.charCodeAt(0)) | 0; return a; };
const stamp = (o, it) => { o.it = { box: it.box, pitch: it.pitch, float: it.float, ground: it.ground, wall: it.wall, with: it.with, cut: it.cut, set: it.set, person: it.person || '' }; o.it.sig = print(o); return o; };
const touched = o => o.type === 'model' || !o.it || o.it.sig !== print(o);
const builtOf = r => setOf(r, 'blanco').filter(o => o.visible && o.it?.box);
export const canReview = r => r.cat === 'entorno' && !!r.view && builtOf(r).length > 0;
const tanOf = (v, a) => (18 / v.lens) * (a >= 1 ? 1 : a);
// Original arriba y maqueta abajo desde la misma cámara, con cada elemento numerado.
export async function reviewRef(id) {
  const r = S.p.refs.find(x => x.id === id), top = await shrink(refAsset(r)), w = top.width, h = top.height, a = w / h, v = r.view, mine = builtOf(r), all = setOf(r, 'blanco').filter(o => o.visible), k = { t: 0, p: [0, v.eye, BACK], look: [0, v.eye + Math.sin(v.pitch) * 8, BACK - Math.cos(v.pitch) * 8], lens: 18 / tanOf(v, a), roll: 0 }, take = makeTake({ name: 'Revisión', keys: [k] });
  const p = { ...S.p, objects: all }; let f; try { view.stage.sync(p); f = view.stage.snapshot(p, cur().shot, () => cameraAt(p, cur().shot, 0, take, 0, a), 0, w, h, { mode: 'textured' }); } finally { view.stage.sync(S.p); view.need(); }
  const list = mine.map((o, i) => { const b = B.seenBox(v, a, { size: o.size.map((n, j) => n * o.s[j]), yaw: o.r[1], p: o.p }), q = o.it.box, hidden = b[2] < 0 || b[0] > 1 || b[3] < 0 || b[1] > 1, gap = Math.hypot((b[0] + b[2] - q[0] - q[2]) / 2, (b[1] + b[3] - q[1] - q[3]) / 2), big = ((b[2] - b[0]) * (b[3] - b[1])) / Math.max(1e-4, (q[2] - q[0]) * (q[3] - q[1])); const y = ((((o.r[1] + 180) % 360) + 360) % 360) - 180, faces = Math.abs(y) > 135 ? 'away' : Math.abs(y) < 45 ? 'camera' : y > 0 ? 'right' : 'left'; return { id: i + 1, name: o.name, yaw: Math.round(y), ...(B.isNature(o) || o.it.ground ? {} : { faces }), box: b.map(n => +clamp(n, 0, 1).toFixed(2)), ...(hidden ? { hidden: true } : !o.it.cut && (gap > 0.12 || big > 3 || big < 0.3) ? { off: true } : {}), ...(touched(o) ? { locked: true } : {}) }; });
  const x = f.getContext('2d'); ruler(x, 0, w, h); x.font = `600 ${Math.max(11, Math.round(w / 85))}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; for (const q of list) { if (q.hidden) continue; const X = clamp((q.box[0] + q.box[2]) / 2, 0.02, 0.98) * w, Y = clamp((q.box[1] + q.box[3]) / 2, 0.03, 0.97) * h, t = String(q.id), n = x.measureText(t).width + 8; x.fillStyle = 'rgba(20,24,40,.85)'; x.fillRect(X - n / 2, Y - 9, n, 18); x.fillStyle = '#fff'; x.fillText(t, X, Y + 1); }
  ruler(top.getContext('2d'), 0, w, h); const both = document.createElement('canvas'); both.width = w; both.height = h * 2; const y = both.getContext('2d'); y.drawImage(top, 0, 0); y.drawImage(f, 0, h); const o = { aspect: a, text: r.note || '' };
  // single: para asistentes que solo reciben una imagen. Ahí las medidas no son fiables y no se piden.
  return { image: { ...(await jpeg(top, a)), mas: [await jpeg(f, a)] }, prompt: B.reviewBrief(list, o), single: { image: await jpeg(both, a), prompt: B.reviewBrief(list, { ...o, single: true }) }, ids: mine.map(q => q.id) };
}
// Aplica solo lo que la revisión señala. Lo demás no se mueve, y lo que tocó el director tampoco.
export function applyReview(id, text, ids, single) {
  const q = B.readReview(B.extractJSON(text), single), r = S.p.refs.find(x => x.id === id), done = { fixed: [], added: [], removed: [] }; if (!r?.view) return done; const mine = ids.map(i => S.p.objects.find(o => o.id === i)), free = o => o && !touched(o), used = o => S.p.objects.some(x => x.parent === o.id || x.lookAt === o.id) || S.p.shots.some(s => s.takes.some(t => t.aim === o.id));
  const gone = new Set(q.remove.map(i => mine[i - 1]).filter(o => free(o) && !o.it.ground && !used(o)).slice(0, Math.max(1, Math.floor(ids.length / 3)))), kept = mine.filter(o => o && !gone.has(o)), items = kept.map(o => ({ ...o.it, name: o.name, en: o.desc, yaw: o.r[1], size: o.type === 'human' ? undefined : [...o.size], height: o.size[1], parts: o.type === 'build' ? clone(o.parts) : undefined, wear: o.body?.wear || '', person: o.type === 'human' ? o.it.person || 'pie' : undefined, fixed: [...o.p] })), change = new Map();
  for (const x of q.fix) { const o = mine[x.id - 1], i = kept.indexOf(o); if (i < 0 || !free(o)) continue; const { id: _, ...v } = x; Object.assign(items[i], v); delete items[i].fixed; if (v.parts) { delete items[i].person; items[i].height = v.size[1]; } else if (v.person) { delete items[i].parts; delete items[i].size; if (o.type !== 'human') items[i].height = 1.75; } change.set(i, o); }
  for (const it of q.add) { const base = it.name; for (let n = 2; items.some(y => y.name === it.name); n++) it.name = `${base} ${n}`; items.push(it); }
  const out = B.solve({ items, room: r.room }, r.w && r.h ? r.w / r.h : 16 / 9, BACK, r.view).items;
  for (const [i, o] of change) { const t = toObject(out[i], { scenery: true }); t.id = o.id; stamp(t, out[i]); S.p.objects[S.p.objects.indexOf(o)] = t; done.fixed.push(o.name); }
  for (const it of out.slice(kept.length)) { const o = stamp(toObject(it, { scenery: true }), it); S.p.objects.push(o); r.sets.blanco.push(o.id); r.objects.push(o.id); done.added.push(o.name); }
  if (gone.size) { const has = i => S.p.objects.some(o => o.id === i); done.removed = [...gone].map(o => o.name); S.p.objects = S.p.objects.filter(o => !gone.has(o)); r.sets.blanco = r.sets.blanco.filter(has); r.objects = r.objects.filter(has); if (!has(r.placed)) r.placed = r.sets.blanco[0]; if (S.sel?.kind === 'obj' && !has(S.sel.id)) S.sel = null; }
  commit(); return done;
}
function toObject(it, over = {}) {
  if (it.person) { const h = +(it.height * clamp(it.k || 1, 0.8, 1.2)).toFixed(3); return makeObject('human', { name: it.name, desc: it.en, size: [h / 3, h, h * 0.22], r: [0, it.yaw, 0], acts: it.person === 'pie' ? [] : [{ f: 0, pose: it.person }], ...outfit(it.wear), white: S.p.look === 'blanco', scenery: true, p: it.p || [0, 0, 0], ...over }); }
  const o = makeObject('build', { name: it.name, desc: it.en, parts: it.parts, color: it.parts[0].color, isSet: it.set, r: [it.pitch || 0, it.yaw, 0], white: true, p: it.p || [0, 0, 0], ...(it.shell ? { shell: true, visible: !it.hide } : {}), ...over }); if (it.fit || (it.k && it.k !== 1)) B.scaleParts(o.parts, it.fit || it.k); B.refit(o); return o;
}
export function installRef(id, text) {
  const data = B.readScene(B.extractJSON(text)), r = S.p.refs.find(x => x.id === id); if (!r) return []; const place = r.cat === 'entorno';
  if (!place) { const it = data.items.find(i => i.parts) || data.items[0], o = toObject(it, { r: [0, 0, 0], p: freeSpot(), isSet: false }); S.p.objects.push(o); keepSet(r, 'blanco', [o]); r.style = 'blanco'; S.sel = { kind: 'obj', id: o.id }; commit(); return [o]; }
  const q = B.solve(data, r.w && r.h ? r.w / r.h : 16 / 9), objs = q.items.map(it => stamp(toObject(it, { scenery: true }), it)); r.view = { eye: q.eye, pitch: q.pitch, lens: q.lens }; r.room = data.room; S.p.objects.push(...objs); keepSet(r, 'blanco', objs); r.style = 'blanco'; S.p.ground = !q.items.some(it => it.ground);
  const s = cur().shot, lens = coverLens(q, RATIOS[S.p.aspect]); s.takes = s.takes.filter(t => t.ref !== r.id); s.takes.push(makeTake({ name: 'Desde la foto', ref: r.id, keys: [{ t: 0, ...q.camera, lens, roll: 0 }] })); s.take = s.takes.length - 1; S.sel = null; commit(); return objs;
}
export function installText(text) {
  const { items } = B.readScene(B.extractJSON(text)), at = dropPoint(), objs = items.map((it, i) => toObject(it, { p: it.at ? [at[0] + it.at[0], Math.max(0, it.at[1]), at[2] + it.at[2]] : [at[0] + i * 1.5, 0, at[2]], white: S.p.look === 'blanco' })); S.p.objects.push(...objs); S.sel = { kind: 'obj', id: objs[0].id }; commit(); return objs;
}
export const changeBrief = (o, text) => B.brief('cambio', { text, current: { name: o.name, en: o.desc, parts: o.parts } });
export function installChange(id, text) { const o = S.p.objects.find(x => x.id === id), it = B.readScene(B.extractJSON(text)).items.find(i => i.parts); if (!o || !it) throw new Error('La respuesta no trae piezas.'); o.parts = it.parts; if (it.en) o.desc = it.en; B.refit(o); if (S.piece) S.piece = { i: 0 }; commit(); return o; }
export const textBrief = text => B.brief('texto', { text });

// ---------- elementos listos ----------
export function kitObject(id, over = {}, seed = 0) {
  const k = KIT[id], white = S.p.look === 'blanco', base = { name: k.label, desc: k.en || '', white: white && !LIGHT_TYPES.has(k.type) && k.type !== 'fog' }; if (k.type) return makeObject(k.type, { ...base, ...over });
  if (k.human) { const { h = 1.75, wear, pose, body, color } = k.human, w = outfit(wear); return makeObject('human', { ...base, size: [h / 3, h, h * 0.22], ...(color ? { color } : {}), acts: pose ? [{ f: 0, pose }] : [], ...w, ...(body || w.body ? { body: { ...body, ...w.body } } : {}), ...over }); }
  const o = makeObject('build', { ...base, parts: kitParts(id, seed), isSet: !!k.set, ...over }); o.color = o.parts[0].color; B.refit(o); return o;
}
// Primer lugar libre alrededor de donde miras, para que nada nazca encima de otra cosa.
function clearSpot(o, at) {
  const R = x => (Math.max(x.size[0] * x.s[0], x.size[2] * x.s[2]) / 2) * 0.92, r = R(o), L = S.p.objects.filter(x => x.visible && !x.parent && !isBackdrop(x) && !x.shell && !x.it?.ground && !LIGHT_TYPES.has(x.type) && !['room', 'fog', 'rocks'].includes(x.type) && x.size[1] * x.s[1] > 0.35).map(x => [x.p[0], x.p[2], R(x)]);
  for (let i = 0; i < 900; i++) { const d = Math.sqrt(i) * Math.max(0.35, r * 0.55), a = i * 2.399963, x = at[0] + Math.cos(a) * d, z = at[2] - Math.sin(a) * d; if (L.every(q => Math.hypot(q[0] - x, q[1] - z) > q[2] + r)) return [+x.toFixed(2), 0, +z.toFixed(2)]; } return at;
}
export function addKit(id, count = 1) {
  const k = KIT[id], at = dropPoint(), wild = k.cat === 'Naturaleza' && !k.type, n0 = S.p.objects.filter(o => o.name.startsWith(k.label)).length, out = [];
  for (let i = 0; i < count; i++) { const n = n0 + i, o = kitObject(id, n ? { name: `${k.label} ${n + 1}` } : {}, n); if (wild && n) { const v = +(0.82 + ((n * 37) % 41) / 100).toFixed(2); o.s = [v, v, v]; o.r[1] = (n * 67) % 360; } o.p = clearSpot(o, at); if (k.lift) o.p[1] = k.lift + ((n * 5) % 7); if (k.type === 'spot') o.p[1] = 3; if (k.type === 'point') o.p[1] = 2; S.p.objects.push(o); out.push(o); }
  S.sel = { kind: 'obj', id: out[0].id }; commit(); return out;
}
export function startScene(id) {
  const q = STARTS[id], end = Math.max(...ranges(S.p.shots).map(r => r.end)) - 1, count = {}, objs = q.items.map(([k, x, z, yaw, { k: size, y = 0, go, ...over } = {}], i) => { const n = (count[k] = (count[k] || 0) + 1), o = kitObject(k, n > 1 && !over.name ? { ...over, name: `${KIT[k].label} ${n}` } : over, i); o.p = [x, y, z].map(v => +v.toFixed(2)); o.r = [0, yaw, 0]; if (size) o.s = [size, size, size]; if (go) o.keys = [0, go].map((d, j) => ({ f: j ? end : 0, p: [o.p[0], o.p[1], o.p[2] + d], r: [...o.r], s: [...o.s], ease: 'lineal' })); return o; });
  S.p.objects.push(...objs); S.p.light = q.light; S.p.ground = q.ground !== false; if (id === 'dialogo') S.p.axis = [objs[0].id, objs[1].id]; const s = cur().shot; s.takes.push(makeTake({ name: q.label, keys: [{ t: 0, ...clone(q.cam), roll: 0 }] })); s.take = s.takes.length - 1; S.sel = null; commit(); return objs;
}

// ---------- malla 3D para un protagonista ----------
// La imagen de donde sale: el recorte del fotograma o la foto propia del objeto.
export async function meshSource(o) {
  const has = r => r.objects?.includes(o.id) && assets.get(r.asset), r = S.p.refs.find(x => has(x) && x.cat !== 'entorno' && PLACE[x.cat]) || S.p.refs.find(x => has(x) && x.cat === 'entorno' && o.it?.box); if (!r) return null;
  const a = refAsset(r), b = await createImageBitmap(new Blob([a.bytes], { type: a.mime })), [x0, y0, x1, y1] = r.cat === 'entorno' ? o.it.box : [0, 0, 1, 1], m = r.cat === 'entorno' ? Math.max((x1 - x0) * b.width, (y1 - y0) * b.height) * 0.14 : 0, X = Math.max(0, x0 * b.width - m), Y = Math.max(0, y0 * b.height - m), w = Math.min(b.width, x1 * b.width + m) - X, h = Math.min(b.height, y1 * b.height + m) - Y, k = clamp(1024 / Math.max(w, h), 0.05, 4), c = document.createElement('canvas'); c.width = Math.max(8, Math.round(w * k)); c.height = Math.max(8, Math.round(h * k)); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(b, X, Y, w, h, 0, 0, c.width, c.height); return { canvas: c, small: Math.max(w, h) < 160, ...(await jpeg(c, w / h)) };
}
export const canMesh = o => ['build', 'human', 'image'].includes(o.type) && !o.shell && !o.alt && S.p.refs.some(r => r.objects?.includes(o.id) && (r.cat === 'entorno' ? !!o.it?.box : !!PLACE[r.cat]));
export async function installMesh(id, bytes, job) {
  const a = await addAsset(bytes, 'model/gltf-binary', 'malla.glb'); let m; try { m = await view.stage.loadModel(a); } catch (e) { assets.delete(a.id); throw new Error(`La malla llegó, pero no se pudo leer. (${e.message})`); }
  const from = S.p.objects.find(o => o.id === id); if (!from) { assets.delete(a.id); throw new Error('El elemento de esta malla ya no está en el proyecto.'); } if (from.alt) { const old = S.p.objects.find(o => o.id === from.alt); S.p.objects = S.p.objects.filter(o => o !== old); delete from.alt; }
  const k = from.size[1] / (m.size[1] || 1), o = makeObject('model', { name: from.name, desc: from.desc, color: from.color, asset: a.id, size: m.size.map(v => Math.max(0.001, +(v * k).toFixed(4))), clip: '', white: from.white, isSet: from.isSet, scenery: from.scenery, job, ...(from.it ? { it: clone(from.it) } : {}) }); S.p.objects.push(o); link(from, o); swapObjects(from, o); S.sel = { kind: 'obj', id: o.id }; commit(); return o;
}
const link = (a, b) => { a.alt = b.id; b.alt = a.id; for (const r of S.p.refs) { if (r.sets) for (const v of Object.keys(r.sets)) r.sets[v] = r.sets[v].map(i => (i === a.id ? b.id : i)); if (r.placed === a.id) r.placed = b.id; } };
export function swapAlt(o) { const b = S.p.objects.find(x => x.id === o.alt); if (!b) { delete o.alt; return commit(); } link(o, b); swapObjects(o, b); S.sel = { kind: 'obj', id: b.id }; commit(); }

// ---------- edición de piezas ----------
export function editPieces(on = !S.piece) { const o = objSel(); if (on && o?.type !== 'build') return toast('Selecciona un volumen hecho de piezas para editarlo.'); S.piece = on ? { i: 0 } : null; S.rig = null; if (on) { S.playing = false; S.gizmo = 'translate'; if (S.view === 'camara') S.view = 'estudio'; focusSel(); } ui(); }
const PRESET = { roof: { size: [1, 0.5, 1] }, wedge: { size: [1, 0.5, 1] }, arch: { size: [1.6, 2, 0.3], open: [0.65, 0.8] }, cylinder: { size: [0.6, 1, 0.6] }, cone: { size: [0.8, 1, 0.8] }, capsule: { size: [0.5, 1, 0.5] } };
export function newBuild(shape = 'box') { const o = makeObject('build', { name: 'Volumen', parts: [B.readPart({ shape, ...PRESET[shape], at: [0, (PRESET[shape]?.size[1] || 1) / 2, 0] })], p: dropPoint(), white: S.p.look === 'blanco' }); B.refit(o); S.p.objects.push(o); S.sel = { kind: 'obj', id: o.id }; S.piece = { i: 0 }; S.gizmo = 'translate'; commit(); focusSel(); return o; }
export function addPiece(shape) { const o = objSel(), k = Math.max(...o.size) > 6 ? Math.max(...o.size) / 6 : Math.max(...o.size) < 0.6 ? 0.3 : 1, size = (PRESET[shape]?.size || [1, 1, 1]).map(v => v * k * 0.6), c = o.parts[S.piece?.i ?? 0] || o.parts[0]; o.parts.push(B.readPart({ shape, ...PRESET[shape], size, at: [c.p[0], o.size[1] + size[1] / 2, c.p[2]], color: c.color })); S.piece = { i: o.parts.length - 1 }; B.refit(o); commit(); }
export function dropPiece() { const o = objSel(); if (o.parts.length < 2) return toast('El volumen necesita al menos una pieza. Borra el objeto completo si no lo quieres.'); o.parts.splice(S.piece.i, 1); S.piece = { i: Math.min(S.piece.i, o.parts.length - 1) }; B.refit(o); commit(); }
export function twinPiece(axis) { const o = objSel(), q = o.parts[S.piece.i], c = clone(q); if (axis) { c.p[0] *= -1; c.r = [q.r[0], -q.r[1], -q.r[2]]; if (q.flip === 'x') delete c.flip; else if (!q.flip) c.flip = 'x'; } else c.p[0] += q.size[0] + 0.05; o.parts.push(c); S.piece = { i: o.parts.length - 1 }; B.refit(o); commit(); }
// La pieza pasa a ser un objeto propio unido al original: así una puerta o una rueda se anima sola.
export function splitPiece() { const o = objSel(); if (o.parts.length < 2) return toast('Solo hay una pieza.'); const [q] = o.parts.splice(S.piece.i, 1), up = new Vector3(0, q.size[1] / 2, 0).applyEuler(new Euler(...q.r.map(v => (v * Math.PI) / 180), 'YXZ')), n = makeObject('build', { name: `${B.SHAPES[q.shape]} de ${o.name}`, parts: [{ ...q, p: [0, q.size[1] / 2, 0], r: [0, 0, 0] }], parent: o.id, p: q.p.map((v, i) => +(v - up.getComponent(i)).toFixed(4)), r: [...q.r], white: o.white, isSet: o.isSet, desc: '' }); B.refit(n); B.refit(o); S.p.objects.push(n); S.piece = null; S.sel = { kind: 'obj', id: n.id }; commit(); toast(`${n.name} es ahora un objeto propio, unido a ${o.name}. Puedes animarlo.`); }
export async function exportGLB() { const d = await sceneGLB(view.stage, S.p, S.f); view.need(); download(d, slug(S.p.name) + '.glb', 'model/gltf-binary'); toast('Escena exportada en GLB. Ábrela en Blender, Unreal o tu propio programa en C++.'); }
const cuts = new Map();
// Personaje low poly, paso 1: separar la figura y proponer articulaciones.
export async function readCharacter(id, tell) {
  const r = S.p.refs.find(x => x.id === id); if (!assets.get(r.asset)) throw new Error('Falta el archivo de esta imagen. Vuelve a agregarla.'); const url = assetURL(r.asset); if (!cuts.has(r.asset)) cuts.set(r.asset, await AI.cutout(url, tell)); const c = cuts.get(r.asset); if (r.marks) return { cut: c, marks: clone(r.marks), found: true };
  const m = await SK.detect(url, tell), W = c.full.width, H = c.full.height; if (m && m.seeArms) SK.snap({ w: W, h: H, data: c.full.getContext('2d').getImageData(0, 0, W, H).data }, m); return { cut: c, marks: m || SK.template([c.x / W, c.y / H, (c.x + c.w) / W, (c.y + c.h) / H]), found: !!m };
}
// Paso 2: vestir el cuerpo con la foto. Reutiliza el maniquí vinculado y conserva su actuación.
export async function dressCharacter(id, cut, marks) {
  const d = await SK.dress(cut.full, marks, assetURL(S.p.refs.find(x => x.id === id).asset)), a = await addAsset(d.png, 'image/png', 'personaje_atlas.png'), r = S.p.refs.find(x => x.id === id); if (!r) return; await view.stage.texture(a.id).ready; const now = placedRef(r), mine = (now?.type === 'human' ? now : null) || S.p.objects.find(o => o.id === r.made?.lowpoly) || S.p.objects.find(o => o.type === 'human' && !o.skin && o.visible && r.objects?.includes(o.id));
  const o = mine || makeObject('human', { name: r.name, desc: now?.desc || PLACE.personaje.desc, p: freeSpot() }); if (!mine) S.p.objects.push(o); if (now && now !== o) swapObjects(now, o); o.visible = true; if (!o.keys.length && !o.parent && Math.hypot(...o.p) < 0.01) o.p[2] = freeSpot()[2];
  Object.assign(o, { skin: a.id, finish: 'foto', body: d.body, colors: d.colors, color: d.top, white: styleOf(r) === 'blanco' }); r.marks = clone(marks); r.made = { ...r.made, lowpoly: o.id }; r.objects = [...new Set([...(r.objects || []), o.id])]; r.placed = o.id; S.sel = { kind: 'obj', id: o.id }; commit(); return o;
}

// ---------- articulación ----------
let copied = null;
export function articulate(on = !S.rig) { const o = objSel(); if (on && o?.type !== 'human') return toast('Selecciona un personaje low poly para articularlo.'); S.rig = on ? { j: 'handR' } : null; S.piece = null; S.gizmo = 'translate'; if (on) { S.playing = false; frameBody(); if (S.view === 'camara') S.view = 'estudio'; settle(o); if (o.locked) toast(`${o.name} está bloqueado, pero puedes cambiar su pose.`); } ui(); }
export function poseKey() { const o = objSel(); settle(o); keyPose(o, S.f); commit(); toast(`Pose fijada en el fotograma ${S.f + 1}. Avanza el tiempo y mueve el cuerpo para animarlo.`); }
export function resetJoint(o, all) { settle(o); const t = poseTarget(o, S.f); if (all) { delete t.j; delete t.hp; } else { if (t.j) delete t.j[S.rig.j]; if (S.rig.j === 'hips') delete t.hp; } commit(); }
export function mirrorPose(o) { settle(o); const m = mirror(skeleton(bodyOf(o)), poseAt(o, S.f)), t = poseTarget(o, S.f); t.j = m.j; if (m.hp) t.hp = m.hp; else delete t.hp; commit(); }
export function copyPose(o) { const { j, hp, ...q } = poseAt(o, S.f); copied = clone({ q, j: j || {}, hp }); toast('Pose copiada.'); ui(); }
export const canPaste = () => !!copied;
export function pastePose(o) { const t = keyPose(o, S.f); Object.assign(t, clone(copied)); commit(); }
export function setJoint(o, j, deg) { const q = new Quaternion().setFromEuler(new Euler(...deg.map(v => (v * Math.PI) / 180), 'XYZ')); writePose(o, S.f, { [j]: q.toArray().map(v => +v.toFixed(5)) }); }
export const jointDeg = (o, j) => { const q = poseAt(o, S.f).j?.[j]; if (!q) return [0, 0, 0]; const e = new Euler().setFromQuaternion(new Quaternion(...q), 'XYZ'); return [e.x, e.y, e.z].map(v => (v * 180) / Math.PI); };
export { ANGLES, FRAMINGS, MOVES, TYPES, writeObj };
