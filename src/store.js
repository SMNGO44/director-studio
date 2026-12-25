// Estado de la aplicación: historial, autoguardado y archivos de proyecto.
import { strToU8, strFromU8, zipSync, unzipSync } from 'fflate';
import { clamp, makeProject, normalize, pilot, ranges, shotAt, takeOf, total, uid } from './model.js';
import { slug } from './prompt.js';

export const S = {
  p: pilot(), f: 0, playing: false, loop: 'todo', tab: 'direccion', sel: null, view: 'estudio', mode: 'proxy', optics: false, thirds: true, onion: false, overlay: { id: '', op: 0.5 },
  size: 'ms', side: 'tresq', angle: '', amount: 0.5, subject: '', gizmo: 'translate', snap: false, vf: null, rig: null, piece: null, zoom: 1,
  exp: { range: 'todo', mode: 'proxy', optics: 0, profile: 'higgsfield', keyframes: true, storyboard: true }, result: { url: '', mode: 'lado', op: 0.5, start: 0, dur: 0, name: '' }, noteType: 'Movimiento',
};
export const assets = new Map();
const hist = []; let at = -1; const subs = new Set();
export const on = fn => (subs.add(fn), () => subs.delete(fn));
const emit = kind => subs.forEach(fn => fn(kind));
const snap = () => JSON.stringify(S.p);

export function commit() { const s = snap(); if (s === hist[at]) return emit('ui'); hist.splice(at + 1); hist.push(s); if (hist.length > 120) hist.shift(); at = hist.length - 1; save(); fix(); emit('model'); }
export const live = () => emit('live');
export const ui = () => emit('ui');
export const canUndo = () => at > 0; export const canRedo = () => at < hist.length - 1;
export function undo(d = -1) { if (!hist[at + d]) return; at += d; S.p = JSON.parse(hist[at]); save(); fix(); emit('model'); }
function fix() {
  S.f = clamp(S.f, 0, total(S.p) - 1); const t = takeOf(cur().shot);
  if (S.sel?.kind === 'obj' && !S.p.objects.some(o => o.id === S.sel.id)) S.sel = null;
  if (S.sel?.kind === 'key' && !t.keys[S.sel.i]) S.sel = null;
  if (S.piece) { const o = objSel(); if (o?.type !== 'build') S.piece = null; else if (!o.parts[S.piece.i]) S.piece = { i: o.parts.length - 1 }; }
}
export function load(p) { S.p = p; S.f = 0; S.sel = null; S.piece = S.rig = null; S.playing = false; hist.length = 0; at = -1; commit(); }
export function seek(f) { const a = cur().i; S.f = clamp(f, 0, total(S.p) - 1); if (cur().i !== a) { if (S.sel?.kind === 'key') S.sel = null; emit('ui'); } emit('time'); }
export const cur = () => shotAt(S.p, S.f);
export const curTake = () => takeOf(cur().shot);
export const rangeOf = i => ranges(S.p.shots)[i];
export const objSel = () => (S.sel?.kind === 'obj' ? S.p.objects.find(o => o.id === S.sel.id) : null);

// ---------- IndexedDB ----------
let db; const open = () => (db ||= new Promise((ok, no) => { const r = indexedDB.open('director-3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const tx = async (mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error); }); };
let timer; export const status = { saved: true, error: '' };
function save() { status.saved = false; clearTimeout(timer); timer = setTimeout(flush, 500); }
export async function flush() { clearTimeout(timer); try { const s = snap(); await tx('readwrite', k => k.put(s, 'project')); status.saved = true; status.error = ''; } catch (e) { status.error = 'No se pudo autoguardar. Descarga el proyecto para no perderlo.'; } emit('status'); }
export async function addAsset(bytes, mime, name) { const a = { id: uid('a'), bytes, mime, name }; assets.set(a.id, a); try { await tx('readwrite', k => k.put(a, 'asset:' + a.id)); } catch { status.error = 'El navegador no tiene espacio para guardar este archivo. Descarga el proyecto.'; emit('status'); } return a; }
export async function restore() {
  try {
    const s = await tx('readonly', k => k.get('project')); if (!s) return false; const keys = await tx('readonly', k => k.getAllKeys());
    const p = normalize(JSON.parse(s)), used = usedAssets(p);
    for (const k of keys) if (String(k).startsWith('asset:')) { if (used.has(k.slice(6))) { const a = await tx('readonly', q => q.get(k)); assets.set(a.id, a); } else await tx('readwrite', q => q.delete(k)); }
    load(p); return true;
  } catch { return false; }
}
export const usedAssets = p => new Set([...p.objects.flatMap(o => [o.asset, o.depth, o.skin]), ...p.refs.map(r => r.asset)].filter(Boolean));

const urls = new Map();
export function assetURL(id) { if (urls.has(id)) return urls.get(id); const a = assets.get(id); if (!a) return ''; const u = URL.createObjectURL(new Blob([a.bytes], { type: a.mime })); urls.set(id, u); return u; }

// ---------- archivo .director ----------
export function packProject() {
  const list = [...usedAssets(S.p)].map(id => assets.get(id)).filter(Boolean), z = { 'project.json': strToU8(JSON.stringify({ project: S.p, assets: list.map(({ id, name, mime }) => ({ id, name, mime })) }, null, 1)) };
  for (const a of list) z['assets/' + a.id] = [a.bytes, { level: 0 }]; return zipSync(z);
}
export async function unpackProject(bytes) {
  let z; try { z = unzipSync(bytes); } catch { throw new Error('El archivo está dañado o no es un proyecto .director.'); }
  if (!z['project.json']) throw new Error('El archivo no contiene un proyecto de Director.');
  const d = JSON.parse(strFromU8(z['project.json'])), p = normalize(d.project);
  for (const a of d.assets || []) if (z['assets/' + a.id]) { const x = { ...a, bytes: z['assets/' + a.id] }; assets.set(a.id, x); await tx('readwrite', k => k.put(x, 'asset:' + a.id)).catch(() => {}); }
  load(p);
}
export function download(data, name, type = 'application/octet-stream') { const a = document.createElement('a'), u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
export const saveFile = () => download(packProject(), slug(S.p.name) + '.director');
export const newProject = () => load(makeProject());
export const openPilot = () => load(pilot());
