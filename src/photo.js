// De una foto a geometría: calibra la profundidad estimada con el suelo y la proyecta desde la cámara que tomó la foto.
export const EYE = 1.6, BACK = 6, FAR = 60, NEAR = 0.8;
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

// D: disparidad 0..1 por filas, de arriba abajo. Devuelve 1/Z = a·d + b suponiendo cámara a 1,6 m y horizonte al centro.
export function fitScene(D, w, h) {
  const aspect = w / h, long = 0.643, tanH = aspect >= 1 ? long : long * aspect, tanV = tanH / aspect, pts = [];
  for (let y = Math.floor(h * 0.78); y < h; y++) { const row = []; for (let x = 0; x < w; x += 3) row.push(D[y * w + x]); pts.push([median(row), (((y + 0.5) / h) * 2 - 1) * tanV / EYE]); }
  let lo = 1, hi = 0; for (const d of D) { if (d < lo) lo = d; if (d > hi) hi = d; }
  const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n; let sxy = 0, sxx = 0; for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; }
  let a = sxx > 1e-7 ? sxy / sxx : 0, b = my - a * mx; const floor = 1 / FAR;
  if (a > 0 && a * lo + b < floor) { let p = 0, q = 0; for (const [x, y] of pts) { p += (x - lo) * (y - floor); q += (x - lo) ** 2; } a = q ? p / q : 0; b = floor - a * lo; }
  const calibrated = a > 0; if (!calibrated) { a = (1 / 3 - 1 / 40) / Math.max(1e-3, hi - lo); b = 1 / 40 - a * lo; }
  return { a, b, tanH, tanV, calibrated };
}
export const depthOf = (s, d) => Math.min(FAR, Math.max(NEAR, 1 / Math.max(1e-4, s.a * d + s.b)));
// u, v en -1..1. El origen queda en el suelo, seis metros delante de la cámara.
export function unproject(s, u, v, d) { const z = depthOf(s, d); return [u * s.tanH * z, EYE + v * s.tanV * z, BACK - z]; }
export function bounds(s, D, w, h) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) unproject(s, (x / (w - 1)) * 2 - 1, 1 - (y / (h - 1)) * 2, D[y * w + x]).forEach((k, i) => { lo[i] = Math.min(lo[i], k); hi[i] = Math.max(hi[i], k); });
  return { center: [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], size: hi.map((k, i) => Math.max(0.1, k - lo[i])) };
}
// Lente que mantiene la foto cubriendo todo el cuadro.
export function coverLens(s, aspect, sensor = 36) { const long = sensor / 2, need = aspect >= 1 ? Math.max(long / s.tanH, long / aspect / s.tanV) : Math.max((long * aspect) / s.tanH, long / s.tanV); return Math.max(28, Math.ceil(need * 1.06)); }

// Dentro del sujeto normaliza; fuera copia al vecino, para que el borde del recorte no se estire hacia atrás.
export function subjectDepth(D, mask) {
  const inside = [...D].filter((_, i) => mask[i]).sort((a, b) => a - b), lo = inside[Math.floor(inside.length * 0.03)] ?? 0, hi = inside[Math.floor(inside.length * 0.97)] ?? 1;
  return D.map((d, i) => (mask[i] ? Math.min(1, Math.max(0, (d - lo) / Math.max(1e-5, hi - lo))) : -1));
}
export function spread(D, w, h) {
  const q = []; let head = 0; D.forEach((d, i) => { if (d >= 0) q.push(i); }); if (!q.length) return D.fill(0.5);
  while (head < q.length) { const i = q[head++], x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && D[j] < 0) { D[j] = D[i]; q.push(j); } } return D;
}
