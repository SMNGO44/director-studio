// Compilador de prompts y validación contra los límites publicados de HappyWan.
import { isBackdrop, isPerson, FPS, LIGHTING, POSES_EN, REF_CATS, RATIOS, TYPES, isSet, apiRatio, outputSize, ranges, takeOf, total } from './model.js';
import { ANGLES, FRAMINGS, MOVES } from './camera.js';
import { bodyOf } from './rig.js';
import { enName, shortName, motionOf, placeOf, readShot, visibleIn } from './analyze.js';

export const LIMITS = { min: 2, max: 45, images: 50, prompt: 25000, side: [240, 8000], ratio: 8, imageMB: 30, videoMB: 200 };
export const PROFILES = {
  higgsfield: { label: 'Higgsfield', model: 'HappyWan', cuenta: 'higgsfield', img: n => '@image' + n, vid: '@video1' },
  api: { label: 'Alibaba', model: 'HappyWan', cuenta: 'alibaba', img: n => 'Image ' + n, vid: 'Video 1' },
  // Meta recomienda guías de unos 10 s, cortadas siempre entre planos, y exige medidas propias.
  meta: { label: 'Meta', model: 'Muse Video 2', cuenta: 'meta', img: n => '@Image' + n, vid: '@Video1', min: 4, max: 30, split: 10, images: 20, prompt: 32000, sizes: { '16:9': [1280, 720], '9:16': [720, 1280], '4:3': [960, 720], '3:4': [720, 960], '1:1': [720, 720], '21:9': [1680, 720] } },
};
export const limitsOf = profile => ({ ...LIMITS, split: LIMITS.max, ...PROFILES[profile] });
export const resOf = (p, profile) => (PROFILES[profile].sizes ? '720P' : p.res);
export const guideSize = (p, profile) => PROFILES[profile].sizes?.[apiRatio(p.aspect)] || outputSize(p);
export const MODES = {
  clay: ['Arcilla', 'neutral grey clay'], proxy: ['Color plano', 'simple flat-coloured shapes'], id: ['Color por elemento', 'one flat colour per element'],
  textured: ['Con texturas', 'rough textured stand-ins'], depth: ['Profundidad', 'a depth map, near is bright'], silhouette: ['Silueta', 'flat silhouettes, people black, vehicles and props dark grey, the set light grey'],
};
export const ID_COLORS = [['#e6393f', 'red'], ['#2f7de1', 'blue'], ['#f2c230', 'yellow'], ['#35a85a', 'green'], ['#e77fc0', 'pink'], ['#f07f26', 'orange'], ['#34c3c9', 'cyan'], ['#8453c4', 'purple'], ['#a5723d', 'brown'], ['#b7dd52', 'lime']];
export const idColor = (p, o) => (isSet(o) || isBackdrop(o) ? ['#c4c7cc', 'light grey'] : ID_COLORS[p.objects.filter(x => !isSet(x) && !isBackdrop(x)).indexOf(o) % ID_COLORS.length]);

export function colorName(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 0.12) return mx > 0.8 ? 'white' : mx < 0.3 ? 'black' : 'grey';
  const h = (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
  const n = h < 15 || h >= 345 ? 'red' : h < 45 ? (mx < 0.6 ? 'brown' : 'orange') : h < 70 ? 'yellow' : h < 165 ? 'green' : h < 195 ? 'cyan' : h < 255 ? 'blue' : h < 290 ? 'purple' : 'pink';
  return (mx < 0.45 && n !== 'brown' ? 'dark ' : '') + n;
}

// Un bloque es una solicitud a HappyWan. Las secuencias largas se parten siempre en un corte.
export function blocks(p, max = LIMITS.max, min = LIMITS.min, hard = max) {
  const out = []; let cur = null;
  p.shots.forEach((s, i) => { if (!cur || (cur.frames + s.dur) / FPS > max) out.push((cur = { shots: [], frames: 0 })); cur.shots.push(i); cur.frames += s.dur; });
  // Un resto demasiado corto se une al bloque anterior si todavía cabe.
  const z = out.at(-1), y = out.at(-2); if (y && z.frames / FPS < min && (y.frames + z.frames) / FPS <= hard) { y.shots.push(...z.shots); y.frames += z.frames; out.pop(); }
  const R = ranges(p.shots);
  return out.map((b, n) => ({ ...b, n: n + 1, start: R[b.shots[0]].start, end: R[b.shots.at(-1)].end }));
}
export const blockOf = (p, i) => { const r = ranges(p.shots)[i]; return { n: 1, shots: [i], frames: p.shots[i].dur, start: r.start, end: r.end }; };

export function refsFor(p, block) {
  const R = ranges(p.shots), seen = block.shots.map(i => visibleIn(p, p.shots[i], R[i])), out = [];
  for (const r of p.refs) {
    if (r.use === false) continue;
    const shots = block.shots.filter((_, k) => !r.objects?.length || r.objects.some(id => seen[k].has(id)));
    if (shots.length) out.push({ ref: r, shots });
  }
  return out.map((x, i) => ({ ...x, n: i + 1 }));
}
const secs = f => +(f / FPS).toFixed(2);
const dot = s => { s = (s || '').trim(); return s && !/[.!?]$/.test(s) ? s + '.' : s; };
const cap = s => s && s[0].toUpperCase() + s.slice(1);

// Junta líneas idénticas: cinco escoltas iguales son una frase, no cinco.
function tally(list) { const n = new Map(); list.forEach(x => n.set(x, (n.get(x) || 0) + 1)); const out = [...new Set(list.filter(Boolean))].map(x => (n.get(x) > 1 ? x.replace(/\.$/, ` (${n.get(x)} of them).`) : x)); let i = 0; const seen = new Set(), res = []; for (const x of list) { if (!x) { res.push(x); continue; } if (seen.has(x)) continue; seen.add(x); res.push(out[i++]); } list.splice(0, list.length, ...res); return list; }
function shotText(p, i, block) {
  const s = p.shots[i], R = ranges(p.shots)[i], take = takeOf(s), info = readShot(p, s, R), subj = info.subject;
  const lens = info.lens0 === info.lens1 ? `${info.lens0}mm` : `${info.lens0}mm to ${info.lens1}mm`;
  const head = [info.size ? FRAMINGS[info.size].en : 'establishing view', info.angle && ANGLES[info.angle].en, lens, MOVES[take.move][1]].filter(Boolean).join(', ');
  const parts = [cap(head) + '.'];
  if (subj && placeOf(p, s, R, subj)) parts.push(cap(`${shortName(subj)} is framed ${placeOf(p, s, R, subj)}`.trim()) + '.');
  if (s.action) parts.push(dot(s.action));
  const vis = visibleIn(p, s, R);
  for (const o of p.objects) {
    if (!vis.has(o.id) || isSet(o)) continue;
    const m = motionOf(p, s, R, o), acts = o.type === 'human' ? [!o.acts.length && o.poseEn, ...o.acts.filter(a => a.f >= R.start && a.f < R.end).map(a => `${a.en || (a.k ? 'takes the body pose shown in the guide' : POSES_EN[a.pose])} at ${secs(a.f - block.start)}s`)] : [];
    const all = [m, ...acts].filter(Boolean); if (all.length) parts.push(cap(`${shortName(o)} ${all.join(', then ')}`) + '.');
  }
  tally(parts);
  if (s.light && s.light !== p.light) parts.push(cap(LIGHTING[s.light].en) + '.');
  return { time: `${secs(R.start - block.start)}-${secs(R.end - block.start)}s`, text: parts.join(' ') };
}

const filmStyle = p => (p.film === 'lowpoly' ? ' Stylised low-poly 3D animation: visible facets, flat shading, simplified textures, clean silhouettes.' : '');
export function compile(p, block, { profile = 'higgsfield', mode = 'proxy' } = {}) {
  const P = PROFILES[profile], refs = refsFor(p, block), b = p.brief, many = block.shots.length > 1, L = [];
  L.push('[GOAL]', dot(`A ${secs(block.frames)}-second film in ${block.shots.length} ${many ? 'hard-cut shots' : 'continuous shot'}`) + (b.goal ? ' ' + dot(b.goal) : ''), '');
  L.push('[REFERENCES]', `${P.vid} is the blocking and camera reference. Match its cuts, framing, lenses, camera paths, scale, screen direction and the timing of every event. Its figures only mark position, size and intent: give them a natural performance between those marks. ${p.film === 'lowpoly' ? 'Keep its low-poly design: faceted geometry, flat-shaded polygons and the same proportions, finished with proper materials, light and animation.' : `The guide is drawn as ${mode === 'proxy' && p.objects.some(o => o.white) ? 'plain low-poly volumes' : mode === 'proxy' && p.objects.some(o => o.skin || o.solid || o.facet) ? 'simple low-poly shapes' : MODES[mode][1]}; none of that look may appear in the film.`}`);
  const R = ranges(p.shots), seen = new Set(block.shots.flatMap(i => [...visibleIn(p, p.shots[i], R[i]).keys()]));
  if (mode === 'proxy' || mode === 'id' || mode === 'textured') for (const o of p.objects) {
    if (!seen.has(o.id) || isSet(o) || o.type === 'image' || o.white) continue;
    const tag = refs.find(r => r.ref.objects?.includes(o.id)), col = mode === 'id' ? idColor(p, o)[1] : colorName(o.color);
    L.push(`The ${col} ${TYPES[o.type].en} in the guide is ${enName(o)}${tag ? `, built from ${P.img(tag.n)}` : ''}.`);
  }
  for (const o of p.objects) if (o.type === 'human' && seen.has(o.id)) { const b = bodyOf(o), odd = [b.heads > 1 && 'two heads', b.arms > 2 && 'four arms'].filter(Boolean); if (odd.length) L.push(`${enName(o)[0].toUpperCase() + enName(o).slice(1)} is one single body with ${odd.join(' and ')}. Keep that exact anatomy in every frame; never split it into separate people.`); }
  const white = ['id', 'depth', 'silhouette', 'clay'].includes(mode) ? [] : p.objects.filter(o => o.white && seen.has(o.id) && (o.type === 'build' || !isSet(o)) && !(o.type === 'image' && !o.solid && !o.facet));
  if (white.length) { const l = white.map(o => { const tag = refs.find(r => r.ref.objects?.includes(o.id)); return enName(o) + (tag ? ` (from ${P.img(tag.n)})` : ''); }); L.push(`The plain white low-poly volumes in the guide are stand-ins for: ${tally(l).join('; ')}. Tell them apart by shape, size and position. White only means unfinished: take every colour, material and detail from the references and descriptions, and build each one complete.`); }
  for (const o of p.objects) if (o.type === 'image' && !white.includes(o) && seen.has(o.id) && !['id', 'depth', 'silhouette'].includes(mode)) { const tag = refs.find(r => r.ref.objects?.includes(o.id)); L.push(isBackdrop(o) ? `The photographic background in the guide is a rough projection of ${enName(o)}${tag ? ` from ${P.img(tag.n)}` : ''}: rebuild it as a complete place and ignore its stretched edges.` : `The ${o.solid ? 'low-poly stand-in' : 'flat photographic cutout'} in the guide is ${enName(o)}${tag ? `, built from ${P.img(tag.n)}` : ''}: give it full volume${isPerson(o) ? ' and natural motion' : ''}.`); }
  tally(L);
  for (const { ref, n, shots } of refs) {
    const who = (ref.objects || []).map(id => p.objects.find(o => o.id === id)).filter(Boolean).map(enName).join(' and ');
    const c = REF_CATS[ref.cat] || REF_CATS.estilo, scope = shots.length < block.shots.length ? ` Use it in shot${shots.length > 1 ? 's' : ''} ${shots.map(i => block.shots.indexOf(i) + 1).join(', ')} only.` : '';
    L.push(`${P.img(n)} defines ${ref.role ? ref.role.replace(/[.]$/, '') : `${c[1]} ${who || 'the whole film'}`}.${ref.avoid ? ` Do not copy ${ref.avoid.replace(/[.]$/, '')}.` : ''}${scope}`);
  }
  if (b.continuity) L.push('', '[CONTINUITY]', dot(b.continuity));
  L.push('', '[TIMED SHOTS]');
  block.shots.forEach((i, k) => { const t = shotText(p, i, block); L.push(`Shot ${k + 1} (${t.time}). ${t.text}`); });
  const light = LIGHTING[p.shots[block.shots[0]].light || p.light].en;
  L.push('', '[VISUAL STYLE]', cap(light) + '.' + filmStyle(p) + (b.style ? ' ' + dot(b.style) : ''));
  if (b.audio) L.push('', '[AUDIO]', dot(b.audio));
  L.push('', '[EXCLUSIONS]', dot(b.exclusions || (p.film === 'lowpoly' ? 'No photorealism, no text, no watermarks' : 'No visible guide shapes, no text, no watermarks')));
  return L.join('\n');
}
export function compileKeyframe(p, i) {
  const block = blockOf(p, i), t = shotText(p, i, block), b = p.brief;
  return [`One continuous shot, ${secs(block.frames)} seconds, no cuts. Start exactly on the first frame and arrive exactly at the last frame.`, t.text, dot(cap(LIGHTING[p.shots[i].light || p.light].en) + '.' + filmStyle(p)), dot(b.style), b.audio && 'Audio: ' + dot(b.audio), dot(b.exclusions)].filter(Boolean).join('\n');
}
export const restylePrompt = p => `Repaint this blockout frame as a finished film frame. Keep the camera position, lens, horizon, composition, scale and the position of every element exactly as they are. ${p.film === 'lowpoly' ? 'Keep every subject as clean low-poly geometry, designed after the attached references.' : 'Replace the simple shapes with the subjects shown in the attached references.'} ${cap(LIGHTING[p.light].en)}. ${dot(p.brief.style)} ${dot(p.brief.exclusions)}`.trim();

// Solicitudes listas para completar con las URL. La clave nunca se guarda en el proyecto.
export function requestJSON(p, block, prompt, opt, model = 'happywan') {
  return {
    model, input: { prompt, media: [{ type: 'reference_video', url: 'https://REEMPLAZAR/motion_guide.mp4' }, ...refsFor(p, block).map(r => ({ type: 'reference_image', url: `https://REEMPLAZAR/${refFile(r)}` }))] },
    parameters: { reference_task_type: 'reference', resolution: opt.res || p.res, ratio: apiRatio(p.aspect), duration: Math.min(LIMITS.max, Math.max(LIMITS.min, Math.round(block.frames / FPS))), audio: !!p.brief.audio },
  };
}
export const keyframeJSON = (p, i, prompt, model = 'happywan') => ({
  model, input: { prompt, media: [{ type: 'first_frame', url: 'https://REEMPLAZAR/inicio.png' }, { type: 'last_frame', url: 'https://REEMPLAZAR/final.png' }] },
  parameters: { reference_task_type: 'auto', resolution: p.res, ratio: 'adaptive', duration: Math.min(LIMITS.max, Math.max(LIMITS.min, Math.round(p.shots[i].dur / FPS))), audio: !!p.brief.audio },
});
export const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'sin_nombre';
export const refFile = r => `image_${String(r.n).padStart(2, '0')}_${slug(r.ref.name)}.${{ 'image/jpeg': 'jpg', 'image/webp': 'webp' }[r.ref.mime] || 'png'}`;

export function validate(p, bl, prompts, assets, profile = 'higgsfield') {
  const M = limitsOf(profile), out = [], add = (level, title, text) => out.push({ level, title, text });
  for (const b of bl) {
    const s = b.frames / FPS, tag = bl.length > 1 ? `Bloque ${b.n}: ` : '';
    if (s < M.min) add('error', tag + 'guía demasiado corta', `Dura ${secs(b.frames)} s y ${M.model} pide al menos ${M.min} s. Alarga el plano o exporta la secuencia.`);
    if (s > M.max) add('error', tag + 'guía demasiado larga', `Un solo plano dura ${secs(b.frames)} s y el máximo es ${M.max} s. Córtalo en dos.`);
    if (s >= M.min && s % 1) add('nota', tag + 'duración con decimales', `La API pide segundos enteros. La solicitud lleva ${Math.round(s)} s y la guía ${secs(b.frames)} s.`);
    const refs = refsFor(p, b); if (refs.length > M.images) add('error', tag + 'demasiadas imágenes', `Hay ${refs.length} y el máximo es ${M.images}.`);
    if (!refs.length) add('aviso', tag + 'sin imágenes de referencia', 'La guía define el movimiento, pero nada define la apariencia. Agrega al menos personaje y entorno.');
    const txt = prompts[b.n - 1] || ''; if (txt.length > M.prompt) add('error', tag + 'prompt demasiado largo', `${txt.length} caracteres de ${M.prompt}.`);
    if (/[áéíóúñ¿¡]/i.test(txt)) add('aviso', tag + 'hay texto en español en el prompt', 'Los modelos de video siguen mejor el inglés. Traduce los campos que escribiste en español.');
  }
  for (const r of p.refs) {
    const a = assets?.get(r.asset); if (!a || r.use === false) continue;
    if (r.w && (Math.min(r.w, r.h) < M.side[0] || Math.max(r.w, r.h) > M.side[1])) add('error', `${r.name}: tamaño no admitido`, `Mide ${r.w} × ${r.h}. Cada lado debe tener entre 240 y 8000 px.`);
    if (r.w && Math.max(r.w / r.h, r.h / r.w) > M.ratio) add('error', `${r.name}: demasiado alargada`, 'La proporción máxima es 8:1.');
    if (a.bytes.length > M.imageMB * 1048576) add('error', `${r.name}: archivo muy pesado`, `Pesa ${(a.bytes.length / 1048576).toFixed(1)} MB y el máximo es 30 MB.`);
  }
  if (apiRatio(p.aspect) !== p.aspect) add('nota', `${p.aspect} se exporta en ${apiRatio(p.aspect)}`, 'El servicio no ofrece esa proporción. Se conserva el ancho del encuadre y se agrega un poco de alto para recortar en montaje.');
  if (!p.brief.goal) add('aviso', 'falta el objetivo de la película', 'Una frase con lo que cambia entre el principio y el final ayuda al modelo.');
  return out;
}
export const summary = p => ({ frames: total(p), seconds: secs(total(p)), size: outputSize(p), ratio: RATIOS[apiRatio(p.aspect)] });
