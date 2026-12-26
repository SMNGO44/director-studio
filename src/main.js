import { RATIOS, clamp, ranges, setShots, total } from './model.js';
import { MODES } from './prompt.js';
import * as store from './store.js';
import * as M from './model.js';
import * as C from './camera.js';
import { frameOfShot } from './export.js';
import { S, assets, commit, cur, seek, ui } from './store.js';
import * as V from './viewport.js';
import * as TL from './timeline.js';
import * as U from './ui.js';
import * as A from './actions.js';
import { startVideo } from './video.js';
import * as KIT from './kit.js';
import * as SK from './skin.js';
import * as RIG from './rig.js';
import { btn, check, chips, dialog, h, select, slider, toast } from './dom.js';

const $ = s => document.querySelector(s);
const TABS = [['referencias', 'Referencias'], ['escenario', 'Escenario'], ['direccion', 'Dirección'], ['secuencia', 'Secuencia'], ['exportar', 'Exportar'], ['resultado', 'Resultado']];
const three = () => S.tab === 'escenario' || S.tab === 'direccion';
U.wire(list => setShots(S.p, list));

function header() {
  $('#tabs').replaceChildren(...TABS.map(([k, l]) => btn(l, () => go(k), { class: S.tab === k ? 'on' : '', 'aria-current': S.tab === k ? 'page' : null })));
  $('#file').replaceChildren(btn('Deshacer', () => store.undo(-1), { disabled: !store.canUndo(), title: 'Ctrl+Z' }), btn('Rehacer', () => store.undo(1), { disabled: !store.canRedo(), title: 'Ctrl+Y' }), btn('Proyecto', projectMenu), btn('Atajos', help)); $('#pname').textContent = S.p.name; $('#saved').textContent = U.saved();
}
export function go(tab) { S.tab = tab; S.rig = null; S.piece = null; S.playing = false; if (S.vf) V.finder(false); ui(); }
const confirmNew = (msg, fn) => { const d = dialog('Reemplazar el proyecto actual', h('p', {}, msg), [btn('Descargar una copia', store.saveFile), btn('Continuar', () => { d.close(); fn(); }, { class: 'primary' })]); };
function projectMenu() {
  const d = dialog('Proyecto', h('div.menu', {}, btn('Descargar proyecto (.director)', () => { store.saveFile(); d.close(); }), btn('Abrir proyecto', () => { d.close(); U.pickFiles('.director', ([f]) => openFile(f), false); }), btn('Exportar escena 3D (GLB)', () => { d.close(); A.exportGLB().catch(e => toast(e.message, 'error')); }), btn('Proyecto nuevo', () => { d.close(); confirmNew('Se cerrará el proyecto actual. Descarga una copia si quieres conservarlo.', store.newProject); }), btn('Abrir el piloto La llegada', () => { d.close(); confirmNew('Se cerrará el proyecto actual y se abrirá el ejemplo.', store.openPilot); })));
}
async function openFile(f) { try { await store.unpackProject(new Uint8Array(await f.arrayBuffer())); toast(`${S.p.name} abierto.`); } catch (e) { toast(e.message, 'error'); } }
const KEYS = [['Espacio', 'Reproducir o pausar'], ['← →', 'Un fotograma'], ['Mayús + ← →', 'Plano anterior o siguiente'], ['G  R  S', 'Mover, rotar, escalar'], ['A', 'Articular el personaje'], ['E', 'Editar las piezas de un volumen'], ['K', 'Clave del objeto, o de la pose al articular'], ['C', 'Clave de cámara'], ['V', 'Entrar o salir del visor'], ['F', 'Centrar la selección'], ['1  3  7', 'Vista frontal, lateral, superior'], ['0', 'Alternar estudio, doble y cámara'], ['X', 'Cortar el plano en el cursor'], ['Supr', 'Borrar la selección'], ['Ctrl + D', 'Duplicar'], ['Ctrl + Z / Y', 'Deshacer o rehacer'], ['Ctrl + S', 'Descargar el proyecto'], ['Esc', 'Salir de un campo de texto']];
const help = () => dialog('Atajos', [h('dl.keysheet', {}, KEYS.map(([k, t]) => [h('dt', {}, k), h('dd', {}, t)])), h('p', {}, 'En el estudio, arrastra para orbitar, usa el botón derecho para desplazarte y la rueda para acercarte. En cualquier número, arrastra en horizontal para ajustarlo.')]);

function toolbar() {
  $('#tools').replaceChildren(chips([['translate', 'Mover', 'G'], ['rotate', 'Rotar', 'R'], ['scale', 'Escalar', 'S']], S.gizmo, v => { S.gizmo = v; ui(); }), S.tab === 'escenario' && S.p.objects.find(o => o.id === S.sel?.id)?.type === 'human' ? btn(S.rig ? 'Terminar de articular' : 'Articular personaje', () => A.articulate(), { class: S.rig ? 'on' : '', title: 'A' }) : S.tab === 'escenario' && S.p.objects.find(o => o.id === S.sel?.id)?.type === 'build' ? btn(S.piece ? 'Terminar piezas' : 'Editar piezas', () => A.editPieces(), { class: S.piece ? 'on' : '', title: 'E' }) : '', check('snap', 'Ajustar a cuadrícula', S.snap, v => { S.snap = v; ui(); }), h('span.gap'), chips([['estudio', 'Estudio'], ['doble', 'Doble'], ['camara', 'Cámara']], S.view, v => { S.view = v; V.layout(); ui(); }), btn('Visor del director', () => V.finder(), { class: 'primary', title: 'V' }));
  const refs = S.p.refs.filter(r => r.asset);
  $('#look').replaceChildren(...[select('mode', S.mode, Object.entries(MODES).map(([k, v]) => [k, v[0]]), v => { S.mode = v; S.exp.mode = v; ui(); }, { title: 'Aspecto de la guía' }), check('opt', 'Óptica real', S.optics, v => { S.optics = v; ui(); }), check('thi', 'Tercios', S.thirds, v => { S.thirds = v; ui(); }), check('oni', 'Plano anterior', S.onion, v => { S.onion = v; ui(); }), refs.length > 0 && select('ovr', S.overlay.id, [['', 'Sin calco'], ...refs.map(r => [r.id, 'Calco: ' + r.name])], v => { S.overlay.id = v; ui(); }), (S.overlay.id || S.onion) && slider('ovo', S.overlay.op, v => { S.overlay.op = v; overlay(true); }, { live: () => {}, commit: () => {}, fmt: v => Math.round(v * 100) + ' %', label: 'Opacidad del calco' }), S.overlay.id && btn(S.horizon ? 'Haz clic en el horizonte' : 'Igualar horizonte', () => { S.horizon = !S.horizon; ui(); }, { class: S.horizon ? 'on' : '' })].filter(Boolean));
}
let onionKey = '';
function overlay(onlyOpacity) {
  const o = $('#over'), on = $('#onion'), r = S.p.refs.find(x => x.id === S.overlay.id), c = cur(); o.hidden = !r || !!S.vf; if (r) { const u = store.assetURL(r.asset); if (o.src !== u) o.src = u; } o.style.opacity = on.style.opacity = S.overlay.op; $('#thirds').hidden = !S.thirds; if (onlyOpacity) return;
  on.hidden = !S.onion || !c.i || !!S.vf; if (!on.hidden) { const k = c.i + '|' + JSON.stringify(S.p.shots[c.i - 1]) + S.mode; if (k !== onionKey) { onionKey = k; const p = ranges(S.p.shots)[c.i - 1], w = 640; import_frame(c.i - 1, p.end - 1, w, on); } }
}
const import_frame = (i, f, w, canvas) => frameOfShot(V.view.stage, S.p, i, f, w, Math.round(w / RATIOS[S.p.aspect] / 2) * 2, { mode: S.mode }, canvas);
function finderBar() {
  const b = $('#fbar'); b.hidden = !S.vf; if (!S.vf) return; b.replaceChildren(...[S.vf.rec ? h('strong.rec', {}, 'Grabando movimiento') : btn('Grabar movimiento', () => V.record(), { class: 'primary' }), !S.vf.rec && btn('Fijar clave aquí', () => { A.keyCam(V.finderKey()); V.finder(false); }), !S.vf.rec && btn('Guardar como toma', () => { const k = V.finderKey(); A.addTake({ ...structuredClone(store.curTake()), name: 'Visor', aim: '', follow: false, shake: 0, move: 'static', keys: [{ t: 0, ...k }] }); V.finder(false); }), btn('Salir', () => V.finder(false)), h('small', {}, 'WASD para caminar, Q y E para bajar y subir, arrastra para mirar, rueda para cambiar la focal. También funciona un mando.')].filter(Boolean));
}
function transport() {
  $('#transport').replaceChildren(btn('|◀', () => jump(-1), { 'aria-label': 'Plano anterior' }), btn(S.playing ? 'Pausa' : 'Reproducir', toggle, { class: 'primary', id: 'play' }), btn('▶|', () => jump(1), { 'aria-label': 'Plano siguiente' }), h('output', { id: 'tc' }), h('small', { id: 'fr' }), chips([['todo', 'Secuencia'], ['plano', 'Repetir plano']], S.loop, v => { S.loop = v; ui(); }), h('span.gap'), btn('Nuevo plano', A.addShot), btn('Cortar', A.cutShot, { title: 'X' }), btn('Clave de cámara', () => A.keyCam(), { title: 'C' }), h('label.zoom', {}, 'Zoom', slider('tz', S.zoom, v => { S.zoom = v; TL.render(); }, { min: 1, max: 8, step: 0.1, live: () => {}, commit: () => {}, fmt: v => v.toFixed(1) + '×', label: 'Zoom de la línea de tiempo' })));
}
function jump(d) { const c = cur(), i = clamp(d < 0 && S.f > c.start ? c.i : c.i + d, 0, S.p.shots.length - 1); S.playing = false; seek(ranges(S.p.shots)[i].start); ui(); }
function toggle() { const v = U.resultVideo(); if (S.tab === 'resultado' && S.result.url) { S.playing = !S.playing; if (S.playing) v.play(); else { v.pause(); U.syncResult(); } return ui(); } V.play(); }

// ---------- refresco ----------
function render() {
  const a = document.activeElement, k = a?.dataset?.k, sel = a && 'selectionStart' in a ? (() => { try { return [a.selectionStart, a.selectionEnd]; } catch { return null; } })() : null, scroll = ['#left', '#right', '#main'].map(q => $(q).scrollTop), tab = document.body.dataset.tab; document.body.dataset.tab = S.tab; document.body.classList.toggle('three', three()); document.body.classList.toggle('playing', S.playing);
  header(); transport(); $('#left').replaceChildren(...[S.tab === 'escenario' ? U.stageLeft() : S.tab === 'direccion' ? U.directLeft() : []].flat().filter(Boolean)); $('#right').replaceChildren(...[S.tab === 'escenario' ? U.stageRight() : S.tab === 'direccion' ? U.directRight() : S.tab === 'secuencia' ? U.seqRight() : []].flat().filter(Boolean));
  const m = $('#main'); m.hidden = three(); $('#center').hidden = !three(); if (three()) { toolbar(); overlay(); finderBar(); m.replaceChildren(); } else { m.className = S.tab; m.replaceChildren(...{ referencias: U.references, secuencia: U.sequence, exportar: U.exporter, resultado: U.result }[S.tab]().filter(Boolean)); if (S.tab === 'resultado') U.syncResult(); }
  if (tab === S.tab) ['#left', '#right', '#main'].forEach((q, i) => { $(q).scrollTop = scroll[i]; }); if (k) { const e = document.querySelector(`[data-k="${CSS.escape(k)}"]`); if (e && e !== document.activeElement) { e.focus({ preventScroll: true }); if (sel && sel[0] !== null) try { e.setSelectionRange(...sel); } catch { /* los numéricos no admiten selección */ } } }
  TL.render(); V.layout(); V.view.need();
}
let queued = false; const later = () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; render(); }); };
let inspect; store.on(kind => {
  if (kind === 'status') { $('#saved').textContent = U.saved(); return; } if (kind === 'model') { V.view.stage.ready(S.p).then(() => { V.attach(); V.view.need(); }, e => toast(e.message, 'error')); V.view.stage.sync(S.p); V.attach(); later(); } else if (kind === 'ui') later(); else if (kind === 'live') { V.view.stage.sync(S.p); V.attach(); V.view.need(); } else if (kind === 'time') { TL.playhead(); V.view.need(); if (S.tab === 'resultado') U.syncResult(S.playing); if (!S.playing && S.tab === 'escenario') { clearTimeout(inspect); inspect = setTimeout(ui, 120); } }
});
function videoLoop() { requestAnimationFrame(videoLoop); const v = U.resultVideo(); if (S.playing && S.tab === 'resultado' && v && S.result.url) { if (v.ended || v.paused) { S.playing = false; return ui(); } const f = Math.floor(v.currentTime * 24) + S.result.start; if (f >= total(S.p)) { v.pause(); S.playing = false; return ui(); } if (f !== S.f) seek(f); } }

// ---------- entradas ----------
addEventListener('keydown', e => {
  if (e.target.closest?.('dialog[open]')) return; const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !['checkbox', 'range', 'color'].includes(e.target.type), ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (ctrl && k === 's') { e.preventDefault(); return store.saveFile(); } if (typing) { if (k === 'escape') e.target.blur(); return; } const run = fn => { e.preventDefault(); fn(); };
  if (ctrl) { if (k === 'z') run(() => store.undo(e.shiftKey ? 1 : -1)); else if (k === 'y') run(() => store.undo(1)); else if (k === 'd') run(A.duplicateSel); return; }
  if (S.vf) { if (k === 'escape' || k === 'v') run(() => V.finder(false)); return; } if (k === ' ') return run(() => { document.activeElement?.blur?.(); toggle(); });
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { if (e.target.type === 'range') return; const d = e.key === 'ArrowLeft' ? -1 : 1; return run(() => { S.playing = false; e.shiftKey ? jump(d) : seek(S.f + d); }); }
  if (!three()) return; const m = { g: () => { S.gizmo = 'translate'; ui(); }, r: () => { S.gizmo = 'rotate'; ui(); }, s: () => { S.gizmo = 'scale'; ui(); }, k: () => (V.rigSel() ? A.poseKey() : A.keyObj()), a: () => { if (S.tab === 'escenario') A.articulate(); }, e: () => { if (S.tab === 'escenario') A.editPieces(); }, escape: () => { if (S.rig) A.articulate(false); if (S.piece) A.editPieces(false); }, c: () => A.keyCam(), v: () => V.finder(true), f: V.focusSel, x: A.cutShot, delete: A.removeSel, 1: () => V.setView(1), 3: () => V.setView(3), 7: () => V.setView(7), 0: () => { S.view = { estudio: 'doble', doble: 'camara', camara: 'estudio' }[S.view]; V.layout(); ui(); } }[k]; if (m) run(m);
});
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dropping'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('dropping'); const f = [...e.dataTransfer.files]; if (f.length) receive(f); });
function receive(files) {
  const p = files.find(f => /\.director$/i.test(f.name)); if (p) return confirmNew(`Se abrirá ${p.name} en lugar del proyecto actual.`, () => openFile(p)); const v = files.find(f => f.type.startsWith('video/')); if (v) return U.loadResult(v);
  const img = files.filter(f => f.type.startsWith('image/')), mod = files.filter(A.isModel); if (!img.length && !mod.length) return toast('Director acepta PNG, JPG, WebP, GLB, OBJ, STL, videos y proyectos .director.', 'error'); if (mod.length) A.importFiles(mod); if (!img.length) return; if (S.tab === 'referencias') return A.importFiles(img, 'ref');
  const d = dialog(img.length > 1 ? `Usar ${img.length} imágenes como` : 'Usar la imagen como', h('div.menu', {}, [['escena', 'Recorte 2.5D dentro de la escena', 'Un plano que puedes mover en profundidad. También queda como referencia.'], ['fondo', 'Fondo lejano', 'Una imagen grande detrás de todo. También queda como referencia.'], ['ref', 'Solo referencia visual', 'No aparece en la maqueta. Viaja en el paquete para HappyWan.']].map(([k, l, t]) => h('button', { type: 'button', onclick: () => { d.close(); A.importFiles(img, k === 'escena' ? 'ambos' : k); } }, h('b', {}, l), h('small', {}, t)))));
}
$('#monitor').addEventListener('click', e => { if (!S.horizon) return; const r = $('#monitor').getBoundingClientRect(); S.horizon = false; A.matchHorizon(1 - ((e.clientY - r.top) / r.height) * 2); toast('La cámara quedó con ese horizonte.'); });
addEventListener('beforeunload', () => { store.flush(); });

(async () => {
  try { V.init(m => toast(m, 'error')); } catch (e) { document.body.textContent = 'Director necesita WebGL 2. Activa la aceleración por hardware del navegador y vuelve a abrirlo.'; throw e; }
  V.view.stage.assets = assets; TL.mount($('#tl')); if (!(await store.restore())) commit(); requestAnimationFrame(videoLoop); startVideo(U.loadResult);
  Object.assign(window, { director: { M, C, S, store, V, A, U, assets, stage: V.view.stage, frameOfShot, KIT, K: { ...SK, ...RIG } }, renderer: V.view.stage.r });
})();
