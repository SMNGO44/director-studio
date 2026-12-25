// La ventana de escritorio abre, renderiza y codifica H.264. También prueba la IA local (descarga modelos).
import { _electron } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const app = await _electron.launch({ args: ['.', '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'director-app-'))] }), p = await app.firstWindow(), errors = [];
p.on('pageerror', e => errors.push(e.message)); await p.waitForFunction(() => window.renderer?.info.render.frame > 2, null, { timeout: 30000 });
console.log('H.264:', await p.evaluate(async () => (await VideoEncoder.isConfigSupported({ codec: 'avc1.640028', width: 1280, height: 720, bitrate: 5e6, framerate: 24 })).supported));
if (process.argv[2]) {
  const bytes = [...fs.readFileSync(process.argv[2])];
  console.log(await p.evaluate(async bytes => {
    const { A, S, U, assets, stage } = window.director, f = new File([new Uint8Array(bytes)], 'foto.jpg', { type: 'image/jpeg' }); await A.importImage(f, 'escena'); const o = S.p.objects.at(-1), out = {}; let t = performance.now();
    await U.AItask(o, 'depth'); out.depth = !!o.depth; out.depthSecs = ((performance.now() - t) / 1000).toFixed(1); out.toast1 = document.querySelector('#toast').textContent;
    await new Promise(r => setTimeout(r, 400)); stage.sync(S.p); let v = 0, lo = 9, hi = -9; stage.nodes.get(o.id).inner.traverse(m => { if (m.isMesh) { const a = m.geometry.attributes.position; v = a.count; for (let i = 0; i < v; i++) { lo = Math.min(lo, a.getZ(i)); hi = Math.max(hi, a.getZ(i)); } } }); Object.assign(out, { vertices: v, relieve: +(hi - lo).toFixed(2) });
    t = performance.now(); const antes = o.asset; await U.AItask(o, 'cut'); out.cut = o.asset !== antes; out.cutSecs = ((performance.now() - t) / 1000).toFixed(1); out.toast2 = document.querySelector('#toast').textContent;
    if (out.cut) { const b = await createImageBitmap(new Blob([assets.get(o.asset).bytes])), c = document.createElement('canvas'); c.width = b.width; c.height = b.height; const x = c.getContext('2d'); x.drawImage(b, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 20) n++; out.transparente = (n / (d.length / 4)).toFixed(2); }
    window.director.store.undo(-1); window.director.store.undo(-1); window.director.store.undo(-1); await window.director.store.flush(); return out;
  }, bytes));
}
console.log('Errores:', errors); await app.close();
