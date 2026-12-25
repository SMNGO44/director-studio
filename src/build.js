// Construcción por piezas: el formato que escribe un LLM, su lectura tolerante y la geometría. Metros, Y arriba, frente hacia +Z.
import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, CylinderGeometry, Euler, ExtrudeGeometry, IcosahedronGeometry, LatheGeometry, Matrix4, Path, Quaternion, Shape, TubeGeometry, Vector2, Vector3 } from 'three';

const D = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), r3 = v => +(+v).toFixed(3), n = (v, d = 0) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
export const SHAPES = { box: 'Caja', cylinder: 'Cilindro', cone: 'Cono', sphere: 'Esfera', capsule: 'Cápsula', roof: 'Techo a dos aguas', wedge: 'Rampa', arch: 'Muro con arco', prism: 'Silueta frontal', profile: 'Perfil lateral', lathe: 'Torno', tube: 'Tubo' };
export const LIMITS = { items: 40, parts: 400, sides: 24 };
const ALIAS = { cube: 'box', cuboid: 'box', plane: 'box', pyramid: 'cone', ball: 'sphere', ellipsoid: 'sphere', gable: 'roof', ramp: 'wedge', extrude: 'prism', polygon: 'prism', revolve: 'lathe', pipe: 'tube', torus: 'tube' };

// ---------- geometría ----------
const pts2 = a => (Array.isArray(a) ? a.filter(p => Array.isArray(p) && p.length >= 2).slice(0, 80).map(p => [n(p[0]), n(p[1])]) : []);
const extrude = s => new ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, curveSegments: 5 });
function raw(q) {
  const s = clamp(Math.round(q.sides || 10), 3, LIMITS.sides), P = q.points || [];
  if (q.shape === 'cylinder') return new CylinderGeometry(0.5 * (q.taper ?? 1), 0.5, 1, s); if (q.shape === 'cone') return new CylinderGeometry(0, 0.5, 1, s);
  if (q.shape === 'sphere') return new IcosahedronGeometry(0.5, 1); if (q.shape === 'capsule') return new CapsuleGeometry(0.25, 0.5, 2, 8);
  if (q.shape === 'roof') return extrude(new Shape([[-0.5, 0], [0.5, 0], [0, 1]].map(p => new Vector2(...p)))); if (q.shape === 'wedge') return extrude(new Shape([[-0.5, 0], [0.5, 0], [0.5, 1]].map(p => new Vector2(...p)))).rotateY(Math.PI / 2);
  if (q.shape === 'arch') { const [w, h] = q.open || [0.7, 0.8], a = q.size[0] / q.size[1], x = clamp(w, 0.05, 0.95) / 2, top = clamp(h, 0.05, 0.97), spring = Math.max(0.02, top - x * a), o = new Shape([[-0.5, 0], [-x, 0]].map(p => new Vector2(...p))); o.lineTo(-x, spring); for (let i = 1; i < 8; i++) { const t = Math.PI - (i / 8) * Math.PI; o.lineTo(Math.cos(t) * x, spring + Math.sin(t) * (top - spring)); } o.lineTo(x, spring); o.lineTo(x, 0); o.lineTo(0.5, 0); o.lineTo(0.5, 1); o.lineTo(-0.5, 1); return extrude(o); }
  if (q.shape === 'prism' && P.length > 2) return extrude(new Shape(P.map(p => new Vector2(p[0], p[1])))); if (q.shape === 'profile' && P.length > 2) return extrude(new Shape(P.map(p => new Vector2(-p[0], p[1])))).rotateY(Math.PI / 2); if (q.shape === 'lathe' && P.length > 1) return new LatheGeometry(P.map(p => new Vector2(Math.max(0, p[0]), p[1])), s);
  if (q.shape === 'tube' && P.length > 1) return new TubeGeometry(new CatmullRomCurve3(P.map(p => new Vector3(...p))), clamp(P.length * 3, 4, 40), q.radius || 0.05, clamp(q.sides || 6, 3, 10));
  return new BoxGeometry();
}
// Cada pieza llena exactamente su caja: tamaño y centro mandan sobre los puntos.
export function pieceGeometry(q) {
  let g = raw(q); if (g.index) g = g.toNonIndexed(); g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new Vector3()), z = b.getSize(new Vector3()); g.translate(-c.x, -c.y, -c.z);
  g.scale(...['x', 'y', 'z'].map((k, i) => (q.size[i] / (z[k] || 1)) * (q.flip === k ? -1 : 1))); if (q.flip) { const a = g.attributes.position; for (let i = 0; i < a.count; i += 3) for (let k = 0; k < 3; k++) { const v = a.array[i * 3 + 3 + k]; a.array[i * 3 + 3 + k] = a.array[i * 3 + 6 + k]; a.array[i * 3 + 6 + k] = v; } } return g;
}
export const pieceMatrix = q => new Matrix4().compose(new Vector3(...q.p), new Quaternion().setFromEuler(new Euler(q.r[0] * D, q.r[1] * D, q.r[2] * D, 'YXZ')), new Vector3(1, 1, 1));
// Una sola malla por objeto; el atributo «piece» dice a qué pieza pertenece cada cara.
// En blanco, el color de cada pieza queda como un gris muy claro: ventanas y ruedas se leen sin pintar nada.
export const paper = (c, set) => { const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, v = (0.3 + 0.66 * Math.pow(y, 0.3)) * (set ? 0.86 : 1); return c.setRGB(v, v * 0.992, v * 0.97); };
export function buildGeometry(parts, white, set) {
  const L = parts.map((q, i) => ({ g: pieceGeometry(q).applyMatrix4(pieceMatrix(q)), c: white ? paper(new Color(q.color), set) : new Color(q.color), i })), N = L.reduce((s, x) => s + x.g.attributes.position.count, 0), pos = new Float32Array(N * 3), col = new Float32Array(N * 3), id = new Float32Array(N); let at = 0;
  for (const { g, c, i } of L) { const a = g.attributes.position; pos.set(a.array, at * 3); for (let k = 0; k < a.count; k++) { c.toArray(col, (at + k) * 3); id[at + k] = i; } at += a.count; g.dispose(); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(col, 3)); g.setAttribute('piece', new BufferAttribute(id, 1)); g.computeVertexNormals(); return g;
}
export function partsBox(parts) { const b = new Box3(), v = new Vector3(); for (const q of parts) { const m = pieceMatrix(q); for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) b.expandByPoint(v.set(x * q.size[0], y * q.size[1], z * q.size[2]).applyMatrix4(m)); } return b; }
// Caja del objeto con el origen en el centro de la base.
export function refit(o) { const b = partsBox(o.parts); o.size = [Math.max(-b.min.x, b.max.x) * 2, b.max.y, Math.max(-b.min.z, b.max.z) * 2].map(v => r3(Math.max(0.02, v))); }
export function scaleParts(parts, k) { for (const q of parts) { q.p = q.p.map(v => r3(v * k)); q.size = q.size.map(v => Math.max(0.002, r3(v * k))); if (q.radius) q.radius *= k; } }

// ---------- lectura ----------
export function extractJSON(text) {
  const t = String(text).replace(/```(?:json)?/gi, ''), a = t.search(/[{[]/), b = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')); if (a < 0 || b <= a) throw new Error('La respuesta no trae la descripción de las piezas. Pega el texto completo que empieza con {.');
  const s = t.slice(a, b + 1); for (const x of [s, s.replace(/\/\/[^\n"]*$/gm, '').replace(/,\s*([}\]])/g, '$1')]) try { return JSON.parse(x); } catch { /* se prueba la versión limpia */ } throw new Error('La respuesta llegó cortada o mal escrita. Pide que la repita completa.');
}
const three = (a, d) => [0, 1, 2].map(i => n(Array.isArray(a) ? a[i] : undefined, d[i])), hex = c => { const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(String(c || '').trim()); return m ? '#' + (m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1]).toLowerCase() : '#b9b7b2'; };
export function readPart(q) {
  let shape = String(q.shape || 'box').toLowerCase(); shape = SHAPES[shape] ? shape : ALIAS[shape] || 'box'; const out = { shape, size: three(q.size, [1, 1, 1]).map(v => clamp(Math.abs(v), 0.005, 2000)), p: three(q.at ?? q.p ?? q.position, [0, 0.5, 0]).map(v => clamp(v, -5000, 5000)), r: three(q.rot ?? q.r ?? q.rotation, [0, 0, 0]), color: hex(q.color) };
  if (q.sides) out.sides = clamp(Math.round(n(q.sides, 10)), 3, LIMITS.sides); if (shape === 'cylinder' && q.taper !== undefined) out.taper = clamp(n(q.taper, 1), 0, 4); if (shape === 'arch' && Array.isArray(q.open)) out.open = [n(q.open[0], 0.7), n(q.open[1], 0.8)]; if (q.flip === 'x' || q.flip === 'z') out.flip = q.flip;
  if (['prism', 'profile', 'lathe'].includes(shape)) { out.points = pts2(q.points); if (out.points.length < (shape === 'lathe' ? 2 : 3)) { out.shape = shape === 'lathe' ? 'cylinder' : 'box'; delete out.points; } }
  if (shape === 'tube') { const P = (q.points || []).filter(Array.isArray).slice(0, 40).map(p => three(p, [0, 0, 0])); if (P.length < 2) out.shape = 'cylinder'; else { out.points = P; out.radius = clamp(n(q.radius, 0.05), 0.003, 50); if (!q.p) { const g = raw(out); g.computeBoundingBox(); const c = g.boundingBox.getCenter(new Vector3()), given = three(q.at, [0, 0, 0]), at = c.distanceTo(new Vector3(...given)) < c.length() ? [0, 0, 0] : given; out.size = g.boundingBox.getSize(new Vector3()).toArray(); out.p = c.toArray().map((v, i) => v + at[i]); } } }
  out.size = out.size.map(v => Math.max(0.005, r3(v))); out.p = out.p.map(r3); out.r = out.r.map(r3); return out;
}
// Repeticiones y espejos se abren en piezas sueltas para poder tocarlas una a una.
export function expand(list) {
  const out = []; for (const q of Array.isArray(list) ? list : []) {
    if (!q || typeof q !== 'object') continue; const base = readPart(q), R = q.repeat || {}, k = clamp(Math.round(n(R.n ?? R.count, 1)), 1, 120), step = three(R.step, [0, 0, 0]), turn = n(R.turn, 0), c = [n(R.around?.[0]), n(R.around?.[1])], M = ['x', 'z'].filter(a => String(q.mirror || '').includes(a));
    for (let i = 0; i < k; i++) {
      const a = turn * i * D, x = base.p[0] - c[0], z = base.p[2] - c[1], e = { ...structuredClone(base), p: [c[0] + x * Math.cos(a) + z * Math.sin(a) + step[0] * i, base.p[1] + step[1] * i, c[1] - x * Math.sin(a) + z * Math.cos(a) + step[2] * i].map(r3), r: [base.r[0], r3(base.r[1] + turn * i), base.r[2]] }; let set = [e];
      for (const m of M) set = set.flatMap(s => { const f = structuredClone(s), j = m === 'x' ? 0 : 2; if (Math.abs(f.p[j]) < 1e-3) return [s]; f.p[j] *= -1; f.r = m === 'x' ? [f.r[0], -f.r[1], -f.r[2]] : [-f.r[0], -f.r[1], f.r[2]]; f.flip = f.flip ? undefined : m; if (!f.flip) delete f.flip; return [s, f]; });
      for (const s of set) if (out.length < LIMITS.parts) out.push(s);
    }
  } return out;
}
const POSE = { stand: 'pie', sit: 'sentado', crouch: 'agachado', lie: 'tumbado', point: 'senalar', arms_up: 'brazos', wave: 'saludar', hold: 'sostener' };
export function readScene(data) {
  const src = Array.isArray(data) ? data : data.items || data.objects || (data.parts ? [data] : []), items = [];
  for (const q of src.slice(0, LIMITS.items)) {
    if (!q || typeof q !== 'object') continue; const it = { name: String(q.name || 'Elemento').slice(0, 60), en: String(q.en || '').replace(/["\n]/g, '').slice(0, 160), set: !!q.set, yaw: n(q.yaw), with: String(q.with || ''), box: Array.isArray(q.box) && q.box.length === 4 && q.box.every(v => Number.isFinite(+v)) ? q.box.map(Number) : null, cut: !!q.cropped, at: Array.isArray(q.at) ? three(q.at, [0, 0, 0]) : null, height: n(q.height, 0) };
    if (q.person) { it.person = POSE[q.person.pose] || 'pie'; it.height = clamp(it.height || 1.75, 0.4, 3); items.push(it); continue; }
    it.parts = expand(q.parts); if (!it.parts.length) continue; const b = partsBox(it.parts), c = b.getCenter(new Vector3()); for (const p of it.parts) { p.p[0] = r3(p.p[0] - c.x); p.p[1] = r3(p.p[1] - b.min.y); p.p[2] = r3(p.p[2] - c.z); } refit(it); it.height = it.size[1]; items.push(it);
  }
  if (!items.length) throw new Error('La respuesta no trae ninguna pieza que se pueda construir.'); const C = data.camera || {}; return { items, horizon: clamp(n(C.horizon, 0.5), -0.3, 1.3), lens: clamp(n(C.lens, 32), 14, 120) };
}

// ---------- perspectiva ----------
// El modelo dice dónde ve cada cosa; la distancia y la altura de cámara salen de la geometría.
export function solve(scene, aspect, z0 = 6) {
  const span = it => (it.size ? Math.abs(Math.cos(it.yaw * D)) * it.size[0] + Math.abs(Math.sin(it.yaw * D)) * it.size[2] : 0), long = 18 / scene.lens, tanH = aspect >= 1 ? long : long * aspect, tanV = tanH / aspect, pitch = Math.atan((scene.horizon - 0.5) * 2 * tanV), ray = (u, v) => { const x = (u * 2 - 1) * tanH, y = (1 - v * 2) * tanV, c = Math.cos(pitch), s = Math.sin(pitch); return [x, y * c + s, y * s - c]; };
  // Metros por unidad de profundidad: pie y tope sobre la misma vertical.
  const read = it => { if (!it.box) return null; const [x0, y0, x1, y1] = it.box, a = ray((x0 + x1) / 2, Math.max(y0, y1)), b = ray((x0 + x1) / 2, Math.min(y0, y1)), foot = a[1] / -a[2], top = b[1] / -b[2]; const side = (x0 < 0.02) - (x1 > 0.98), low = y1 < 0.985 && y0 > 0.015; return foot < -0.012 && top > foot + 0.01 ? { side, tall: low && (!it.cut || side !== 0), edge: ((side > 0 ? x1 : x0) * 2 - 1) * tanH, foot, top, x: a[0] / -a[2], w: Math.abs(x1 - x0) * 2 * tanH } : null; }, R = scene.items.map(read);
  const votes = scene.items.flatMap((it, i) => (R[i] && R[i].tall && it.height > 0.3 && !it.with ? [(it.height * -R[i].foot) / (R[i].top - R[i].foot), ...(it.set || it.cut || !it.size ? [] : [(span(it) * -R[i].foot) / R[i].w])] : [])).sort((a, b) => a - b), eye = clamp(votes.length ? Math.exp((Math.log(votes[votes.length >> 1]) + Math.log(votes[(votes.length - 1) >> 1])) / 2) : 1.6, 0.3, 25);
  const out = scene.items.map((it, i) => {
    const q = R[i]; if (!q) return { ...it, p: it.at || [0, 0, -4 - i], k: 1 }; const front = Math.min(150, eye / -q.foot), k = !q.tall ? 1 : clamp(((q.top - q.foot) * front) / (it.height || 1), 0.55, 1.8), back = it.size ? (Math.abs(Math.cos(it.yaw * D)) * it.size[2] + Math.abs(Math.sin(it.yaw * D)) * it.size[0]) * k * 0.5 : 0, z = front + back; const x = q.side && it.size ? q.edge * z - (q.side * span(it) * k) / 2 : q.x * z; return { ...it, k, p: [r3(x), 0, r3(z0 - z)] };
  });
  // Un edificio no puede invadir lo que está delante: retrocede por la misma línea de visión y crece en proporción.
  for (const b of out) { if (!b.set || !b.box || b.height * b.k < 2.2) continue; let f = 1; const w = span(b) * b.k / 2, hd = (Math.abs(Math.cos(b.yaw * D)) * b.size[2] + Math.abs(Math.sin(b.yaw * D)) * b.size[0]) * b.k / 2, d = z0 - b.p[2]; for (const o of out) { if (o.set || o.with || !o.box) continue; const s = (o.size ? Math.max(o.size[0], o.size[2]) * o.k : 0.6) / 2, e = z0 - o.p[2]; if (Math.abs(o.p[0] - b.p[0]) < w + s && e + s > d - hd && e < d + hd) f = Math.max(f, (e + s + 0.4) / Math.max(0.5, d - hd)); } f = Math.min(f, 3); if (f > 1) { b.k *= f; b.p = [r3(b.p[0] * f), 0, r3(z0 - d * f)]; } }
  // Lo que va sobre otra cosa toma su distancia; solo conserva su lugar en la imagen.
  out.forEach((it, i) => { const h = it.with && out.find(x => x !== it && x.name === it.with), q = R[i]; if (!h) return; const z = z0 - h.p[2]; it.p = [q ? r3(q.x * z) : h.p[0], q ? r3(Math.max(0, eye + q.foot * z)) : 0, r3(h.p[2] + 0.02)]; if (q && !it.cut) it.k = clamp(((q.top - q.foot) * z) / it.height, 0.4, 2.5); });
  return { items: out, camera: { p: [0, r3(eye), z0], look: [0, r3(eye + Math.sin(pitch) * 8), r3(z0 - Math.cos(pitch) * 8)] }, tanH, tanV, eye };
}

// ---------- encargo ----------
const FORMAT = `Return ONLY one JSON object, no prose and no code fences.
{"camera":{"horizon":0.5,"lens":35},"items":[{"name":"short name in Spanish","en":"plain English description for a video prompt, with article","set":false,"yaw":0,"box":[x0,y0,x1,y1],"cropped":false,"parts":[ ... ]}]}

Each item is built in its own local space: metres, Y up, base at y=0, centred on x=0 z=0, its front facing +Z.
Part: {"shape":"box","size":[width,height,depth],"at":[x,y,z],"rot":[0,0,0],"color":"#rrggbb"}
- "at" is the CENTRE of the part. "rot" is in degrees. "size" is the full bounding box before rotation.
- Shapes: box; cylinder (optional "taper": top radius / bottom radius, "sides"); cone; sphere; capsule; roof (gable, ridge along Z); wedge (ramp); arch (wall with an arched opening, "open":[width ratio, height ratio]); prism ("points":[[x,y],...] outline seen from the front, extruded along Z); lathe ("points":[[radius,y],...]); tube ("points":[[x,y,z],...] in metres, in the item's own space, and "radius"; no "size" and no "at").
- profile ("points":[[z,y],...] outline seen from the side, front towards +z, extruded across the width): the right shape for vehicle bodies, sofas, stairs. Its size is still [width,height,length], no rotation needed.
- Leafy crowns and smoke: 4 to 8 overlapping spheres of different sizes. Fire: 5 to 9 slim cones of different heights, slightly tilted.
- "repeat":{"n":6,"step":[x,y,z]} copies along a line. "repeat":{"n":8,"turn":45,"around":[x,z]} copies around a vertical axis (default 0,0). "mirror":"x" adds the mirrored copy.
- Worked examples of the expected level (adapt proportions to what you see, do not copy):
  wedge sports car, 1.9 wide 1.1 high 4.3 long: {"shape":"profile","size":[1.9,0.55,4.3],"at":[0,0.47,0],"points":[[2.15,0],[2.15,0.22],[0.9,0.5],[-2.0,0.6],[-2.15,0.45],[-2.15,0]]}, {"shape":"profile","size":[1.5,0.4,2.3],"at":[0,0.92,-0.15],"points":[[1.15,0],[0.15,1],[-0.55,1],[-1.15,0]],"color":"#22272e"}, {"shape":"cylinder","size":[0.66,0.28,0.66],"at":[0.87,0.33,1.35],"rot":[0,0,90],"mirror":"xz","color":"#1a1a1a"}, {"shape":"box","size":[1.7,0.06,0.35],"at":[0,1.0,-1.95]}
  palm, 7 m: {"shape":"tube","points":[[0,0,0],[0.15,3,0],[0.6,7,0]],"radius":0.15}, {"shape":"box","size":[0.5,0.07,2.0],"at":[0.6,7.0,0.95],"rot":[12,0,0],"repeat":{"n":9,"turn":40,"around":[0.6,0]}}, {"shape":"box","size":[0.36,0.06,1.5],"at":[0.6,6.35,2.35],"rot":[50,0,0],"repeat":{"n":9,"turn":40,"around":[0.6,0]}}
  arcade: {"shape":"arch","size":[3,4.6,0.5],"at":[-4.5,2.3,5.2],"open":[0.72,0.86],"repeat":{"n":3,"step":[3,0,0]}} standing at least 1.5 m in front of a recessed wall
- People are never built from parts: {"name":"...","en":"...","box":[...],"height":1.75,"person":{"pose":"stand|sit|crouch|lie|point|arms_up|wave|hold"}}`;
const RULES = `This is a blockout for directing cameras, not a finished model. What matters: recognisable silhouette, real-world size in metres, correct proportions, clear front. Skip texture, text, logos and tiny details. Use the fewest parts that make each thing recognisable at a glance: usually 4 to 25 lines of parts per item, using repeat and mirror. The model is shown in plain white, so only relief and silhouette read: windows, doors, arches and wheels must stick out or sink in by at least 0.12 m, never lie flush. Give large buildings their real massing: separate blocks of different height and depth, roofs with eaves, not one box. Parts must touch or overlap; nothing floats unless it does in reality. Build complete solid volumes, including the sides the image does not show.`;
export function brief(kind, { text = '', aspect = 1, current } = {}) {
  const extra = text ? `\nDirector's note (follow it): ${text}` : '', head = 'You are the blockout artist of a film previs tool. ';
  if (kind === 'lugar') return `${head}Look at the attached image and rebuild the whole place as separate low-poly items the director can move one by one.${extra}\n\n${RULES}\n\nSplit by what a director would move or frame: each building, vehicle, tree, large prop or person is its own item. Fire and smoke are items too, as a few cones or spheres. 3 to 14 items, the most important first. Merge distant background into one or two items. Mark buildings, ground features and vegetation with "set":true. Do not build sky or flat ground; do include pools, steps, kerbs and platforms as thin parts.\n\nPlacement comes from the image (aspect ${aspect.toFixed(3)}), so measure carefully:\n- "box" is where the item appears, as fractions of the image: x0 left, y0 top, x1 right, y1 bottom, with y growing downwards. y1 must be the line where the item touches the ground.\n- "box" covers only the item itself, never the flames, smoke, shadow or reflection around it.
- "with": the exact "name" of another item when this one sits on it, in it or burns on it (fire on a car, lamp on a table).
- "cropped": true if the image edge cuts the item or something hides its base or top.\n- Build everything with its front to +Z at yaw 0 first; "yaw" then turns the finished item: 0 means its front looks at the camera, 90 means its front looks to the right of the image, -90 to the left, 180 away. For vehicles first decide which side of the image the nose is on: nose to the left is negative, a full side view is -90 or 90, a three-quarter view is around -55 or 55.\n- "horizon" is the image height (0 top, 1 bottom) of the eye-level line, where receding horizontal lines meet. "lens" is the full-frame focal length you estimate.\n\n${FORMAT}`;
  if (kind === 'objeto') return `${head}Look at the attached image and rebuild ONLY its main subject as one low-poly item, seen from its front. Ignore the background.${extra}\n\n${RULES}\n\nReturn exactly one item, without "box".\n\n${FORMAT}`;
  if (kind === 'cambio') return `${head}Modify this existing item as the director asks and return the complete updated item. Keep every part that is not affected exactly as it is.\n\nRequest: ${text}\n\nCurrent item:\n${JSON.stringify(current)}\n\n${RULES}\n\nReturn exactly one item, without "box". In the current item "p" and "r" mean "at" and "rot".\n\n${FORMAT}`;
  return `${head}Build what the director describes as low-poly items: ${text}\n\n${RULES}\n\nIf it is one thing, return one item. If it is a place or a group, return separate items the director can move, each with "at":[x,0,z] in metres on the ground (camera looks from +Z towards -Z, keep the group centred near 0,0) and "set":true for buildings, ground features and vegetation. Do not use "box".\n\n${FORMAT}`;
}
