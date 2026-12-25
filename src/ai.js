// IA local opcional. Los modelos se descargan la primera vez y la imagen nunca sale del equipo.
import { spread, subjectDepth } from './photo.js';
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
let lib; const pipes = new Map();
async function pipe(task, model, tell) {
  if (pipes.has(model)) return pipes.get(model);
  try { lib ||= await import(LIB); } catch { throw new Error('Esta función necesita internet la primera vez para descargar el modelo.'); }
  // CPU a propósito: WebGPU falla con estos modelos en algunas tarjetas Intel.
  const p = await lib.pipeline(task, model, { dtype: 'q8', device: 'wasm', progress_callback: e => e.status === 'progress' && e.total && tell(`Descargando modelo, ${Math.round(e.progress)} %`) }); pipes.set(model, p); return p;
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
const toPNG = c => new Promise(ok => c.toBlob(async b => ok(new Uint8Array(await b.arrayBuffer())), 'image/png'));
const breathe = () => new Promise(r => setTimeout(r, 60));

// Disparidad 0..1 sin pasar por 8 bits: con 256 niveles el fondo sale en escalones.
async function disparity(url, tell) {
  const p = await pipe('depth-estimation', 'onnx-community/depth-anything-v2-small', tell); tell('Calculando profundidad'); await breathe();
  const t = (await p(url)).predicted_depth, [h, w] = t.dims.slice(-2), src = t.data; let lo = Infinity, hi = -Infinity; for (const v of src) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return { w, h, D: Float32Array.from(src, v => (v - lo) / (hi - lo || 1)) };
}
// 16 bits repartidos en rojo y verde.
function encode({ D, w, h }) { const [c, x] = canvas(w, h), im = x.createImageData(w, h); D.forEach((d, i) => { const v = Math.round(Math.min(1, Math.max(0, d)) * 65535); im.data[i * 4] = v >> 8; im.data[i * 4 + 1] = v & 255; im.data[i * 4 + 3] = 255; }); x.putImageData(im, 0, 0); return toPNG(c); }
export async function sceneDepth(url, tell = () => {}) { const r = await disparity(url, tell); return { ...r, png: await encode(r) }; }
export async function estimateDepth(url, tell = () => {}) {
  const b = await createImageBitmap(await (await fetch(url)).blob()), [c, x] = canvas(b.width, b.height); x.fillStyle = '#808080'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0);
  const r = await disparity(c.toDataURL('image/png'), tell), [, y] = canvas(r.w, r.h); y.drawImage(b, 0, 0, r.w, r.h); const a = y.getImageData(0, 0, r.w, r.h).data, mask = Array.from(r.D, (_, i) => a[i * 4 + 3] > 200);
  if (mask.includes(true)) r.D = spread(subjectDepth(r.D, mask), r.w, r.h); return encode(r);
}
// Separa el sujeto, descarta restos sueltos y recorta el lienzo a su silueta.
export async function cutout(url, tell = () => {}, strict = true) {
  const p = await pipe('background-removal', 'onnx-community/ormbg-ONNX', tell); tell('Separando el sujeto del fondo'); await breathe();
  const r = await p(url), img = (Array.isArray(r) ? r[0] : r).toCanvas(), [c, x] = canvas(img.width, img.height), w = c.width, h = c.height; x.drawImage(img, 0, 0); const im = x.getImageData(0, 0, w, h), d = im.data;
  for (let i = 3; i < d.length; i += 4) d[i] = Math.min(255, Math.max(0, (d[i] - (strict ? 90 : 25)) * (strict ? 2.2 : 3)));
  const id = new Int32Array(w * h), areas = [0], stack = []; for (let s = 0; s < id.length; s++) { if (id[s] || d[s * 4 + 3] < 40) continue; const k = areas.length; let n = 0; id[s] = k; stack.push(s); while (stack.length) { const i = stack.pop(), q = i % w; n++; for (const j of [q ? i - 1 : -1, q < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < id.length && !id[j] && d[j * 4 + 3] >= 40) { id[j] = k; stack.push(j); } } areas.push(n); }
  const top = areas.reduce((a, b) => Math.max(a, b), 0); if (top < w * h * 0.01) throw new Error('No se distingue un sujeto en la foto. Usa una imagen donde aparezca completo y separado del fondo.');
  let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < id.length; i++) { if (areas[id[i]] < top * 0.08 || !id[i]) { d[i * 4 + 3] = 0; continue; } const X = i % w, Y = (i / w) | 0; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
  x.putImageData(im, 0, 0); const [o, y] = canvas(x1 - x0 + 1, y1 - y0 + 1); y.drawImage(c, -x0, -y0); return { png: await toPNG(o), w: o.width, h: o.height, x: x0, y: y0, full: c };
}
// Color medio del borde superior: rellena lo que queda fuera de la foto.
export async function edgeColor(url) { const b = await createImageBitmap(await (await fetch(url)).blob()), [, x] = canvas(1, 1); x.drawImage(b, 0, 0, b.width, Math.max(1, b.height * 0.06), 0, 0, 1, 1); return '#' + [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join(''); }
// Recorte sin IA para fondos lisos: rellena desde los bordes el color parecido al de las esquinas.
export async function keyBackground(blob, tol = 42) {
  const b = await createImageBitmap(blob), [c, x] = canvas(b.width, b.height), w = c.width, h = c.height; x.drawImage(b, 0, 0);
  const im = x.getImageData(0, 0, w, h), d = im.data, seen = new Uint8Array(w * h), q = [], px = i => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], cs = [0, w - 1, (h - 1) * w, h * w - 1].map(px);
  const near = i => { const a = px(i); return cs.some(k => Math.hypot(a[0] - k[0], a[1] - k[1], a[2] - k[2]) < tol); }, push = i => { if (!seen[i] && near(i)) { seen[i] = 1; q.push(i); } };
  for (let i = 0; i < w; i++) { push(i); push((h - 1) * w + i); } for (let j = 0; j < h; j++) { push(j * w); push(j * w + w - 1); }
  while (q.length) { const i = q.pop(), X = i % w; d[i * 4 + 3] = 0; if (X) push(i - 1); if (X < w - 1) push(i + 1); if (i >= w) push(i - w); if (i < w * (h - 1)) push(i + w); }
  x.putImageData(im, 0, 0); return toPNG(c);
}
