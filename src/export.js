// Exportación por fotogramas: nada se graba en tiempo real, así que el resultado no depende del equipo.
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeVideo } from 'mediabunny';
import { strToU8, zip } from 'fflate';
import { FPS, SIZES, apiRatio, ranges, takeOf, tc } from './model.js';
import { cameraAt } from './camera.js';
import { analyze, readShot, shotLabel } from './analyze.js';
import { MODES, PROFILES, blockOf, blocks, guideSize, limitsOf, resOf, compile, compileKeyframe, keyframeJSON, refFile, refsFor, requestJSON, restylePrompt, slug, validate } from './prompt.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const png = c => new Promise((ok, no) => c.toBlob(async b => (b ? ok(new Uint8Array(await b.arrayBuffer())) : no(new Error('No se pudo crear la imagen.'))), 'image/png'));
export const blocksFor = (p, exp, i) => (exp.range === 'plano' ? [blockOf(p, i)] : (L => blocks(p, L.split, L.min, L.max))(limitsOf(exp.profile)));
export const promptKey = (p, b, profile, mode) => [profile, mode, ...b.shots.map(i => p.shots[i].id)].join('|');
export const promptFor = (p, b, exp) => p.promptEdits?.[promptKey(p, b, exp.profile, exp.mode)] ?? compile(p, b, exp);

export function frameOfShot(stage, p, i, f, w, h, opt, canvas) {
  const r = ranges(p.shots)[i], s = p.shots[i], t = opt?.take || takeOf(s), aspect = opt?.aspect || w / h;
  return stage.snapshot(p, s, x => cameraAt(p, s, r.start, t, x, aspect), f, w, h, { ...opt, range: [r.start, r.end - 1] }, canvas);
}
export async function encodeBlock(stage, p, b, [w, h], exp, tick, signal) {
  const bitrate = Math.round(w * h * FPS * 0.22);
  if (typeof VideoEncoder === 'undefined' || !(await canEncodeVideo('avc', { width: w, height: h, bitrate }))) throw new Error('Este navegador no puede codificar MP4 H.264. Abre Director en Chrome o Edge actualizados.');
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; canvas.getContext('2d', { willReadFrequently: true });
  const out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() }), src = new CanvasSource(canvas, { codec: 'avc', bitrate, keyFrameInterval: 1 });
  out.addVideoTrack(src, { frameRate: FPS }); await out.start(); const R = ranges(p.shots);
  try {
    for (let f = b.start, n = 0; f < b.end; f++, n++) {
      if (signal?.aborted) throw new DOMException('Exportación cancelada', 'AbortError');
      frameOfShot(stage, p, R.findIndex(r => f < r.end), f, w, h, { mode: exp.mode, optics: exp.optics }, canvas);
      await src.add(n / FPS, 1 / FPS); tick(1); if (n % 4 === 0) await new Promise(r => setTimeout(r));
    }
    await out.finalize();
  } catch (e) { await out.cancel().catch(() => {}); throw e; }
  return new Uint8Array(out.target.buffer);
}
// Todo lo que un servicio necesita para un bloque: guía, imágenes en orden, prompt y parámetros.
export async function videoRequest(stage, p, b, assets, exp, tick, signal) {
  await stage.ready(p); const L = limitsOf(exp.profile), bytes = await encodeBlock(stage, p, b, guideSize(p, exp.profile), exp, tick, signal), segundos = Math.min(L.max, Math.max(L.min, Math.round(b.frames / FPS)));
  const imagenes = refsFor(p, b).flatMap(r => { const a = assets.get(r.ref.asset); return a ? [{ nombre: refFile({ ...r, ref: { ...r.ref, mime: a.mime } }), mime: a.mime, bytes: a.bytes }] : []; }); if (imagenes.length !== refsFor(p, b).length) throw new Error('Falta el archivo de una referencia. Vuelve a agregarla o desmarca Usar.');
  return { nombre: `${p.name}, ${b.shots.length > 1 ? `planos ${b.shots[0] + 1} a ${b.shots.at(-1) + 1}` : `plano ${b.shots[0] + 1}`}`, inicio: b.start, prompt: promptFor(p, b, exp), segundos, segundosGuia: b.frames / FPS, res: resOf(p, exp.profile), ratio: apiRatio(p.aspect), audio: !!p.brief.audio, guia: { nombre: 'motion_guide.mp4', mime: 'video/mp4', bytes }, imagenes };
}
export function storyboard(stage, p) {
  const R = ranges(p.shots), a = p.aspect, W = 480, [sw, sh] = SIZES['480P'][apiRatio(a)], H = Math.round((W * sh) / sw);
  const cards = p.shots.map((s, i) => { const r = R[i], img = f => frameOfShot(stage, p, i, f, W, H, { mode: 'textured' }).toDataURL('image/jpeg', 0.85), info = readShot(p, s, r);
    return `<article><div><img src="${img(r.start)}" alt="Inicio"><img src="${img(r.end - 1)}" alt="Final"></div><h2>${i + 1}. ${esc(s.name)}</h2><p class="m">${tc(r.start)} a ${tc(r.end)}, ${(s.dur / FPS).toFixed(1)} s. ${esc(shotLabel(info))}</p>${s.intent ? `<p>${esc(s.intent)}</p>` : ''}${s.action ? `<p>${esc(s.action)}</p>` : ''}</article>`; }).join('');
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>${esc(p.name)}, storyboard</title><style>body{font:15px/1.45 system-ui,sans-serif;margin:32px;color:#1d1e20}main{display:grid;grid-template-columns:repeat(auto-fill,minmax(420px,1fr));gap:28px}article{break-inside:avoid}article div{display:grid;grid-template-columns:1fr 1fr;gap:4px}img{width:100%;display:block}h1{font-size:26px}h2{font-size:17px;margin:10px 0 2px}p{margin:3px 0}.m{color:#666}</style><h1>${esc(p.name)}</h1><p>${esc(p.brief.goal)}</p><main>${cards}</main></html>`;
}
const guide = (p, bl, exp) => `${p.name}
Paquete de dirección para HappyWan

1. MODO REFERENCIA (secuencia completa)
   Sube 01_MOTION/motion_guide.mp4 como video de referencia.
   Sube las imágenes de 02_REFERENCES en el orden de su número.
   Pega 04_PROMPTS/happywan.txt. Está escrito para: ${PROFILES[exp.profile].label}.
${bl.length > 1 ? `   La secuencia supera lo que el modelo acepta de una vez, así que hay ${bl.length} bloques. Genera cada uno por separado y únelos en montaje.\n` : ''}
2. MODO FOTOGRAMAS (corregir un plano)
   HappyWan usa el primer y el último fotograma tal cual. No subas la maqueta directamente:
   repinta antes inicio.png y final.png en un modelo de imagen con restyle_frame.txt y tus referencias.
   Este modo no admite imágenes ni videos de referencia en la misma solicitud.

3. API
   Los archivos request_*.json traen los parámetros. Reemplaza cada URL https://REEMPLAZAR/...
   El video debe estar en una URL pública u oss://. La API no acepta video en Base64.

La guía orienta al modelo, pero no garantiza cada trayectoria. Importa el resultado en la pestaña Resultado para compararlo.
`;

export async function exportPackage(stage, p, assets, exp, shotIndex, progress, signal) {
  const bl = blocksFor(p, exp, shotIndex), size = guideSize(p, exp.profile), R = ranges(p.shots), files = {}, root = slug(p.name).toUpperCase() + '_EXPORT/', put = (n, d) => { files[root + n] = typeof d === 'string' ? [strToU8(d), {}] : [d, { level: 0 }]; };
  const prompts = bl.map(b => promptFor(p, b, exp)), bad = validate(p, bl, prompts, assets, exp.profile).filter(x => x.level === 'error'); if (bad.length) throw new Error(bad.map(x => `${x.title}: ${x.text}`).join('\n'));
  await stage.ready(p); const all = bl.reduce((n, b) => n + b.frames, 0); let done = 0; const tick = n => progress((done += n) / all, `Fotograma ${done} de ${all}`), videos = [];
  for (const b of bl) {
    const tag = bl.length > 1 ? '_' + String(b.n).padStart(2, '0') : '', v = await encodeBlock(stage, p, b, size, exp, tick, signal); videos.push(v); put(`01_MOTION/motion_guide${tag}.mp4`, v);
    if (v.length > 200 * 1048576) throw new Error('La guía supera 200 MB. Baja la resolución en Exportar.');
    const refs = refsFor(p, b); for (const r of refs) { const a = assets.get(r.ref.asset); if (a) put(`02_REFERENCES/${bl.length > 1 ? `bloque_${b.n}/` : ''}${refFile({ ...r, ref: { ...r.ref, mime: a.mime } })}`, a.bytes); }
    put(`04_PROMPTS/happywan${tag}.txt`, prompts[b.n - 1]); const api = exp.profile === 'api' ? prompts[b.n - 1] : compile(p, b, { ...exp, profile: 'api' }); put(`05_METADATA/request_reference${tag}.json`, JSON.stringify(requestJSON(p, b, api, { res: p.res }), null, 2));
  }
  progress(1, 'Fotogramas clave y documentos');
  const shots = bl.flatMap(b => b.shots);
  if (exp.keyframes) for (const i of shots) {
    const d = `03_KEYFRAMES/shot_${String(i + 1).padStart(3, '0')}_${slug(p.shots[i].name)}/`, r = R[i];
    for (const [n, f] of [['inicio', r.start], ['final', r.end - 1]]) put(d + n + '.png', await png(frameOfShot(stage, p, i, f, ...size, { mode: exp.mode, optics: exp.optics })));
    const t = compileKeyframe(p, i); put(d + 'prompt.txt', t); put(d + 'request_keyframes.json', JSON.stringify(keyframeJSON(p, i, t), null, 2)); if (signal?.aborted) throw new DOMException('Exportación cancelada', 'AbortError');
  }
  put('04_PROMPTS/restyle_frame.txt', restylePrompt(p));
  put('04_PROMPTS/shot_list.txt', shots.map(i => { const s = p.shots[i], r = R[i], x = readShot(p, s, r); return `${i + 1}. ${s.name}\n   Fotogramas ${r.start} a ${r.end - 1} (${s.dur}), ${tc(r.start)} a ${tc(r.end)}\n   ${shotLabel(x)}\n   Intención: ${s.intent || 'sin definir'}\n   Acción: ${s.action || 'sin definir'}${s.notes?.length ? '\n   Notas: ' + s.notes.map(n => `[${n.type}, ${n.f}] ${n.text}`).join('; ') : ''}`; }).join('\n\n'));
  if (exp.storyboard) put('04_PROMPTS/storyboard.html', storyboard(stage, p));
  put('05_METADATA/cameras.json', JSON.stringify({ units: 'meters', up: 'Y', forward: '-Z', fps: FPS, quaternion: 'xyzw', shots: shots.map(i => { const s = p.shots[i], r = R[i], t = takeOf(s); return { shot: i + 1, name: s.name, sensorWidthMm: t.sensor, frames: Array.from({ length: s.dur }, (_, k) => { const c = cameraAt(p, s, r.start, t, r.start + k), n = v => +v.toFixed(5); return { frame: r.start + k, position: c.pos.toArray().map(n), rotation: c.q.toArray().map(n), lensMm: n(c.lens), focusMeters: n(c.focus) }; }) }; }) }));
  put('05_METADATA/sequence.json', JSON.stringify(p, null, 1));
  put('05_METADATA/references.json', JSON.stringify(bl.map(b => ({ block: b.n, images: refsFor(p, b).map(r => ({ n: r.n, name: r.ref.name, category: r.ref.cat, file: refFile(r), shots: r.shots.map(i => i + 1) })) })), null, 2));
  put('05_METADATA/continuity.json', JSON.stringify(analyze(p).filter(x => shots.includes(x.shot)).map(x => ({ ...x, shot: x.shot + 1 })), null, 2));
  put('LEEME.txt', guide(p, bl, exp));
  const data = await new Promise((ok, no) => zip(files, (e, d) => (e ? no(e) : ok(d))));
  return { data, videos, size, name: root.slice(0, -1) + '.zip', files: Object.keys(files).map(f => f.slice(root.length)), mode: MODES[exp.mode][0] };
}
