// Conectores de video: cada persona usa su propia cuenta. Las claves viven aquí, cifradas, y nunca vuelven a la página.
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const REGION = { singapur: ['ap-southeast-1', 'https://dashscope-intl.aliyuncs.com'], pekin: ['cn-beijing', 'https://dashscope.aliyuncs.com'] };
// Dólares por segundo, de entrada y de salida. Publicados por cada servicio, consultados el 25 de diciembre de 2026.
const PRECIO = { meta: { '720P': 0.08 }, alibaba: { '480P': 0.05, '720P': 0.1, '1080P': 0.2 } };
const META = 'https://api.meta.ai/v1', NOMBRE = { higgsfield: 'Higgsfield', alibaba: 'Alibaba', meta: 'Meta' };
const espera = ms => new Promise(r => { setTimeout(r, ms).unref(); });
// Busca un campo a cualquier profundidad: la CLI no documenta la forma exacta de sus respuestas.
const hondo = (o, claves) => { if (!o || typeof o !== 'object') return undefined; for (const k of claves) if (!Array.isArray(o) && o[k] !== undefined && o[k] !== null && typeof o[k] !== 'object') return o[k]; for (const v of Object.values(o)) { const x = hondo(v, claves); if (x !== undefined) return x; } return undefined; };
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const json = t => { try { return JSON.parse(t); } catch { const m = /[{[][\s\S]*[}\]]/.exec(t || ''); try { return m ? JSON.parse(m[0]) : null; } catch { return null; } } };

function crear({ dir, cifrado, hf, avisa = () => {}, ritmo = 10000 }) {
  const F = { cuentas: path.join(dir, 'cuentas.json'), trabajos: path.join(dir, 'generaciones.json'), videos: path.join(dir, 'videos'), hf: path.join(dir, 'higgsfield') };
  fs.mkdirSync(F.videos, { recursive: true }); fs.mkdirSync(F.hf, { recursive: true });
  const leer = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } }, escribir = (f, d) => { fs.writeFileSync(f + '.tmp', JSON.stringify(d, null, 1)); fs.renameSync(f + '.tmp', f); };
  let trabajos = leer(F.trabajos, []); const memoria = {}, listos = new Map(), guardados = leer(F.cuentas, {});
  const cuenta = id => { if (memoria[id]) return memoria[id]; try { return guardados[id] ? (memoria[id] = JSON.parse(cifrado.descifra(Buffer.from(guardados[id], 'base64')))) : null; } catch { return null; } };
  const guardar = (id, d) => { if (d) { memoria[id] = d; if (cifrado.hay()) guardados[id] = cifrado.cifra(JSON.stringify(d)).toString('base64'); } else { delete memoria[id]; delete guardados[id]; } escribir(F.cuentas, guardados); };
  const exige = id => { const c = cuenta(id); if (!c) throw new Error(`Conecta tu cuenta de ${NOMBRE[id]} primero.`); return c; };
  const limpia = t => { let s = String(t || '').slice(0, 600); for (const c of Object.values(memoria)) if (c.clave) s = s.replaceAll(c.clave, '•••'); return s; };

  // ---------- red ----------
  async function pide(url, o = {}) {
    let r; try { r = await fetch(url, { ...o, signal: AbortSignal.timeout(o.plazo || 90000) }); } catch (e) { throw Object.assign(new Error(/ENOTFOUND/.test(String(e.cause?.code || e.message)) ? 'No encuentro el servidor. Revisa el Workspace ID, la región y tu conexión.' : 'No hubo respuesta del servicio. Revisa tu conexión.'), { red: true }); }
    if (o.crudo && r.ok) return r; const t = await r.text(), d = json(t); if (r.ok) return d ?? {};
    const m = limpia(d?.error?.message || d?.message || d?.detail || t.replace(/<[^>]*>/g, ' ').slice(0, 200)); throw Object.assign(new Error(r.status === 401 || r.status === 403 ? `El servicio rechazó la clave o no tiene permiso. ${m}` : r.status === 429 ? `Demasiadas solicitudes o sin saldo. ${m}` : `El servicio respondió ${r.status}. ${m}`), { estado: r.status });
  }
  // ---------- CLI oficial de Higgsfield ----------
  let entrando = null;
  function cli(args, { plazo = 180000, inicio } = {}) {
    if (!hf || !fs.existsSync(hf[0])) return Promise.reject(new Error('Falta el conector de Higgsfield. Ejecuta npm install en la carpeta de Director.'));
    return new Promise((ok, no) => {
      const c = spawn(hf[0], [...hf.slice(1), ...args], { windowsHide: true, env: { ...process.env, HIGGSFIELD_CREDENTIALS_PATH: path.join(F.hf, 'credentials.json'), HIGGSFIELD_CONFIG_PATH: path.join(F.hf, 'config.json'), HIGGSFIELD_NO_UPDATE_CHECK: '1', HIGGSFIELD_DISABLE_TELEMETRY: '1' } }); let o = '', e = ''; if (inicio) inicio(c);
      const t = setTimeout(() => { c.kill(); no(Object.assign(new Error('Higgsfield no respondió a tiempo.'), { red: true })); }, plazo); c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8'); c.stdout.on('data', d => { o += d; }); c.stderr.on('data', d => { e += d; });
      c.on('error', x => { clearTimeout(t); no(x); }); c.on('close', k => { clearTimeout(t); if (k === 0) return ok(o); const m = (e || o).replace(/^Error:\s*/m, '').replace(/Hint:[\s\S]*/, '').trim().slice(0, 400); no(Object.assign(new Error(/session expired|not authenticated|auth/i.test(e) ? 'Tu sesión de Higgsfield venció. Vuelve a conectarla.' : m || 'Higgsfield no completó la orden.'), { estado: /no response|timeout/i.test(e) ? 0 : 400, red: /no response|timeout/i.test(e) })); });
    });
  }
  const espacios = async () => { const d = json(await cli(['workspace', 'list', '--json'])), l = Array.isArray(d) ? d : d?.items || d?.workspaces || d?.data || []; return l.map(w => ({ id: String(w.id || w.workspace_id || ''), nombre: String(w.name || w.type || 'Personal'), puesto: !!w.is_selected })).filter(w => w.id); };

  // ---------- servicios ----------
  const alibaba = c => ({ base: `https://${c.espacio}.${REGION[c.region][0]}.maas.aliyuncs.com/api/v1`, h: { Authorization: 'Bearer ' + c.clave } });
  async function subirOSS(c, m) {
    const p = (await pide(`${REGION[c.region][1]}/api/v1/uploads?action=getPolicy&model=happywan`, { headers: { Authorization: 'Bearer ' + c.clave } })).data; if (!m) return p; const host = new URL(p.upload_host); if (host.protocol !== 'https:' || !host.hostname.endsWith('.aliyuncs.com')) throw new Error('Alibaba indicó un destino de subida inesperado.');
    const key = `${p.upload_dir}/${m.nombre}`, f = new FormData(); for (const [k, v] of Object.entries({ OSSAccessKeyId: p.oss_access_key_id, Signature: p.signature, policy: p.policy, 'x-oss-object-acl': p.x_oss_object_acl, 'x-oss-forbid-overwrite': p.x_oss_forbid_overwrite, key, success_action_status: '200' })) f.append(k, String(v)); f.append('file', new Blob([m.bytes], { type: m.mime }), m.nombre);
    await pide(host.href, { method: 'POST', body: f, plazo: 600000 }); return 'oss://' + key;
  }
  const S = {
    higgsfield: {
      async conectar() {
        if (entrando) entrando.kill(); await cli(['auth', 'login'], { plazo: 300000, inicio: c => { entrando = c; } }).finally(() => { entrando = null; });
        const l = await espacios(); if (!l.length) throw new Error('Tu cuenta de Higgsfield no tiene un espacio de trabajo.'); const w = l.find(x => x.puesto) || l[0]; await cli(['workspace', 'set', w.id]); guardar('higgsfield', { espacio: w.id, nombre: w.nombre, espacios: l });
      },
      async espacio(id) { const c = exige('higgsfield'), w = c.espacios.find(x => x.id === id); if (!w) throw new Error('Ese espacio de trabajo no existe.'); await cli(['workspace', 'set', w.id]); guardar('higgsfield', { ...c, espacio: w.id, nombre: w.nombre }); },
      async saldo() { const v = hondo(json(await cli(['account', 'status', '--json'], { plazo: 30000 })), ['credits_exact', 'credits', 'balance']); return Number.isFinite(+v) ? +v : null; },
      desconectar: () => cli(['auth', 'logout'], { plazo: 20000 }).catch(() => {}),
      // SAM 3D convierte el recorte en una malla. Si el modelo no acepta la descripción, se cotiza sin ella.
      async prepararMalla(q, di) {
        const tmp = fs.mkdtempSync(path.join(F.hf, 'envio-')); let id; try { di('Subiendo el recorte'); const f = path.join(tmp, 'recorte.jpg'); fs.writeFileSync(f, q.guia.bytes); const o = await cli(['upload', 'create', f, '--json'], { plazo: 600000 }); id = hondo(json(o), ['id', 'upload_id', 'media_id']) || UUID.exec(o)?.[0]; if (!id) throw new Error('Higgsfield no confirmó la subida.'); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
        const base = ['sam_3_3d', '--image', String(id)], con = [...base, '--prompt', String(q.prompt).replace(/^@/, ' @').slice(0, 200)]; di('Consultando el costo'); let args = con, o; try { o = await cli(['generate', 'cost', ...con, '--json']); } catch (e) { if (e.red || /sesión/.test(e.message)) throw e; args = base; o = await cli(['generate', 'cost', ...base, '--json']); }
        const v = hondo(json(o), ['credits_exact', 'credits', 'cost']) ?? /([\d.]+)\s*(?:exact\s*)?credits/i.exec(o)?.[1]; return { args, costo: v !== undefined && Number.isFinite(+v) ? { valor: +v, unidad: 'créditos', exacto: true } : null, saldo: await S.higgsfield.saldo().catch(() => null) };
      },
      // Subir primero permite cotizar exactamente lo que se va a generar, sin crear ningún trabajo.
      async preparar(q, di) {
        const tmp = fs.mkdtempSync(path.join(F.hf, 'envio-')), ids = []; try { for (const [i, m] of [q.guia, ...q.imagenes].entries()) { di(i ? `Subiendo imagen ${i} de ${q.imagenes.length}` : 'Subiendo la guía'); const f = path.join(tmp, m.nombre); fs.writeFileSync(f, m.bytes); const o = await cli(['upload', 'create', f, '--json'], { plazo: 600000 }), id = hondo(json(o), ['id', 'upload_id', 'media_id']) || UUID.exec(o)?.[0]; if (!id) throw new Error('Higgsfield no confirmó la subida.'); ids.push(String(id)); } } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
        // Un prompt que empieza con @ se leería como ruta de archivo.
        const args = ['happy_wan', '--prompt', q.prompt.replace(/^@/, ' @'), '--duration', String(q.segundos), '--resolution', q.res.toLowerCase(), '--aspect_ratio', q.ratio, '--generate_audio', String(!!q.audio), '--video-references', ids[0], ...ids.slice(1).flatMap(i => ['--image-references', i])]; if (args.join(' ').length > 30000) throw new Error('El prompt es demasiado largo para enviarlo desde la app. Acórtalo o usa Copiar prompt.');
        di('Consultando el costo'); const o = await cli(['generate', 'cost', ...args, '--json']), v = hondo(json(o), ['credits_exact', 'credits', 'cost']) ?? /([\d.]+)\s*(?:exact\s*)?credits/i.exec(o)?.[1], costo = v !== undefined && Number.isFinite(+v) ? { valor: +v, unidad: 'créditos', exacto: true } : null; return { args, costo, saldo: await S.higgsfield.saldo().catch(() => null) };
      },
      async crear(q, pre) { const o = await cli(['generate', 'create', ...pre.args, '--json'], { plazo: 180000 }), d = json(o), id = [d?.job_ids?.[0], hondo(d, ['job_id', 'id']), Array.isArray(d) ? d[0] : null, UUID.exec(o)?.[0]].find(x => typeof x === 'string' && UUID.test(x)); if (!id) throw Object.assign(new Error('Higgsfield no devolvió el número de trabajo.'), { red: true }); return { remoto: id }; },
      async mirar(t) { const d = json(await cli(['generate', 'get', t.remoto, '--json'], { plazo: 60000 })), s = String(hondo(d, ['status']) || '').toLowerCase(), url = (t.tipo === 'malla' && /https:\/\/[^"\s]+\.glb[^"\s]*/i.exec(JSON.stringify(d))?.[0]) || hondo(d, ['result_url', 'video_url', 'url']); if (/complete|succe|done/.test(s) && url) return { url }; if (/fail|error|cancel|nsfw|reject/.test(s)) return { fallo: hondo(d, ['fail_reason', 'error', 'message']) || (/nsfw/.test(s) ? 'El filtro de contenido lo bloqueó.' : 'Higgsfield no pudo generarlo.') }; return {}; },
    },
    alibaba: {
      async conectar({ clave, espacio, region = 'singapur' }) {
        clave = String(clave || '').trim(); espacio = String(espacio || '').trim(); if (!clave || !/^[a-z0-9][a-z0-9-]{1,62}$/i.test(espacio) || !REGION[region]) throw new Error('Completa la clave y el Workspace ID.'); const c = { clave, espacio, region }; memoria.prueba = c;
        try { await subirOSS(c); const { base, h } = alibaba(c); await pide(`${base}/tasks/${randomUUID()}`, { headers: h }).catch(e => { if (e.red || e.estado === 401 || e.estado === 403) throw e; }); } finally { delete memoria.prueba; } guardar('alibaba', c);
      },
      preparar: async (q, di, c) => { const u = c.region === 'singapur' && PRECIO.alibaba[q.res]; return { costo: u ? { valor: +((q.segundosGuia + q.segundos) * u).toFixed(2), unidad: 'USD', exacto: false } : null, saldo: null }; },
      async crear(q, pre, di, c) {
        const media = []; for (const [i, m] of [q.guia, ...q.imagenes].entries()) { di(i ? `Subiendo imagen ${i} de ${q.imagenes.length}` : 'Subiendo la guía'); media.push({ type: i ? 'reference_image' : 'reference_video', url: await subirOSS(c, m) }); } di('Enviando el pedido'); const { base, h } = alibaba(c);
        const d = await pide(`${base}/services/aigc/video-generation/video-synthesis`, { method: 'POST', envio: true, headers: { ...h, 'Content-Type': 'application/json', 'X-DashScope-Async': 'enable', 'X-DashScope-OssResourceResolve': 'enable' }, body: JSON.stringify({ model: 'happywan', input: { prompt: q.prompt, media }, parameters: { reference_task_type: 'reference', resolution: q.res, ratio: q.ratio, duration: q.segundos, audio: !!q.audio } }) }).catch(e => { throw Object.assign(e, { pedido: true }); }); if (!d.output?.task_id) throw Object.assign(new Error('Alibaba no devolvió el número de tarea.'), { red: true, pedido: true }); return { remoto: d.output.task_id };
      },
      async mirar(t, c) { const { base, h } = alibaba(c), d = (await pide(`${base}/tasks/${encodeURIComponent(t.remoto)}`, { headers: h })).output || {}; if (d.task_status === 'SUCCEEDED' && d.video_url) return { url: d.video_url }; if (d.task_status === 'UNKNOWN') return { fallo: 'La tarea venció. Alibaba solo la conserva 24 horas.' }; if (/FAILED|CANCELED/.test(d.task_status)) return { fallo: d.message || 'Alibaba no pudo generarlo.' }; return {}; },
    },
    meta: {
      async conectar({ clave }) { clave = String(clave || '').trim(); if (!clave) throw new Error('Pega tu clave de Meta Model API.'); memoria.prueba = { clave }; try { await pide(`${META}/videos`, { headers: { Authorization: 'Bearer ' + clave } }); } finally { delete memoria.prueba; } guardar('meta', { clave }); },
      preparar: async q => ({ costo: { valor: +((q.segundosGuia + q.segundos) * PRECIO.meta['720P']).toFixed(2), unidad: 'USD', exacto: false }, saldo: null }),
      async crear(q, pre, di, c) {
        const h = { Authorization: 'Bearer ' + c.clave }, ids = []; try {
          for (const [i, m] of [q.guia, ...q.imagenes].entries()) { di(i ? `Subiendo imagen ${i} de ${q.imagenes.length}` : 'Subiendo la guía'); const f = new FormData(); f.append('purpose', 'user_data'); f.append('file', new Blob([m.bytes], { type: m.mime }), m.nombre); const d = await pide(`${META}/files`, { method: 'POST', headers: h, body: f, plazo: 600000 }); if (!d.id) throw new Error('Meta no confirmó la subida.'); ids.push(d.id); } di('Enviando el pedido');
          const d = await pide(`${META}/videos`, { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ model: 'muse-video-2.0', prompt: q.prompt, reference_videos: [{ file_id: ids[0] }], ...(ids.length > 1 ? { reference_images: ids.slice(1).map(file_id => ({ file_id })) } : {}), duration: q.segundos, ratio: q.ratio, resolution: '720p' }) }).catch(e => { throw Object.assign(e, { pedido: true }); }); if (!d.id) throw Object.assign(new Error('Meta no devolvió el número de video.'), { red: true, pedido: true }); return { remoto: d.id, archivos: ids };
        } catch (e) { if (!(e.pedido && (e.red || e.estado >= 500))) S.meta.borrar({ archivos: ids }, c); throw e; }
      },
      async mirar(t, c) { const h = { Authorization: 'Bearer ' + c.clave }, d = await pide(`${META}/videos/${encodeURIComponent(t.remoto)}`, { headers: h }); if (d.status === 'completed') return { url: `${META}/videos/${encodeURIComponent(t.remoto)}/content`, h }; if (d.status === 'failed') return { fallo: d.error?.code === 'content_policy_violation' ? 'El filtro de contenido de Meta lo bloqueó. Cambia el prompt o las referencias.' : d.error?.message || 'Meta no pudo generarlo.' }; return { avance: d.progress }; },
      // Meta conserva los archivos subidos hasta que alguien los borra.
      borrar(t, c) { for (const id of t.archivos || []) pide(`${META}/files/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + c.clave } }).catch(() => {}); },
    },
  };
  const servicio = id => { if (!Object.hasOwn(S, id)) throw new Error('Servicio desconocido.'); return S[id]; };

  // ---------- trabajos ----------
  const publico = () => trabajos.map(({ remoto, archivos, ...t }) => t), cambio = () => { escribir(F.trabajos, trabajos); avisa('trabajos', publico()); };
  const archivo = t => path.join(F.videos, t.id + (t.tipo === 'malla' ? '.glb' : '.mp4'));
  async function bajar(t, r) { if (!/^https:\/\//.test(r.url)) throw new Error('El servicio devolvió una dirección no válida.'); const x = await pide(r.url, { headers: r.h, crudo: true, plazo: 600000 }), b = Buffer.from(await x.arrayBuffer()); if (t.tipo === 'malla' ? b.length < 100 || b.toString('latin1', 0, 4) !== 'glTF' : b.length < 1000 || b.toString('latin1', 4, 8) !== 'ftyp') throw new Error(t.tipo === 'malla' ? 'El archivo recibido no es un modelo GLB.' : 'El archivo recibido no es un video MP4.'); fs.writeFileSync(archivo(t), b); }
  let ronda = null, vivo = true;
  async function revisar() {
    for (const t of trabajos.filter(x => x.estado === 'generando')) {
      const c = cuenta(t.servicio); let nota = '';
      try { if (!c) nota = `Conecta tu cuenta de ${NOMBRE[t.servicio]} para recuperarlo.`; else { const r = await S[t.servicio].mirar(t, c); if (r.url) { await bajar(t, r); t.estado = 'listo'; } else if (r.fallo) { t.estado = 'fallo'; t.error = limpia(r.fallo); } if (r.avance !== undefined) t.avance = r.avance; if (t.estado !== 'generando') { S[t.servicio].borrar?.(t, c); delete t.archivos; t.fin = Date.now(); } } } catch (e) { nota = `${e.message} Sigo intentando.`; }
      if (!trabajos.includes(t)) continue; t.nota = nota; cambio(); if (t.estado !== 'generando') avisa('termino', { id: t.id, nombre: t.nombre, estado: t.estado, error: t.error, tipo: t.tipo, objeto: t.objeto });
    }
  }
  function vigilar() { if (ronda || !vivo) return; ronda = (async () => { while (vivo && trabajos.some(t => t.estado === 'generando')) { await espera(ritmo); if (vivo) await revisar(); } })().finally(() => { ronda = null; }); }

  return {
    async cuentas(saldo) { return Promise.all(Object.keys(S).map(async id => { const c = cuenta(id), r = { id, conectada: !!c, detalle: '' }; if (!c) return r; if (id === 'higgsfield') { r.detalle = c.nombre; r.espacio = c.espacio; r.espacios = c.espacios; if (saldo) try { r.saldo = await S.higgsfield.saldo(); } catch (e) { r.aviso = e.message; } } else r.detalle = `clave terminada en ${c.clave.slice(-4)}${c.espacio ? `, ${c.espacio}` : ''}`; r.guardada = id === 'higgsfield' || cifrado.hay(); return r; })); },
    async conectar(id, datos) { await servicio(id).conectar(datos || {}); vigilar(); },
    cancelarEntrada() { entrando?.kill(); },
    async espacio(id) { await S.higgsfield.espacio(String(id)); },
    async desconectar(id) { await servicio(id).desconectar?.(); guardar(id, null); },
    // Deja el envío listo y dice cuánto cuesta. No genera nada.
    async preparar(id, q, di = () => {}) { const s = servicio(id), c = exige(id); if (!q.guia?.bytes?.length || !q.prompt) throw new Error('Falta la guía o el prompt.'); if (q.tipo === 'malla' && !s.prepararMalla) throw new Error(`${NOMBRE[id]} no crea mallas 3D.`); const pre = await (q.tipo === 'malla' ? s.prepararMalla(q, di) : s.preparar(q, di, c)), ficha = randomUUID(); listos.set(ficha, { id, q, pre }); return { ficha, costo: pre.costo, saldo: pre.saldo }; },
    soltar(ficha) { listos.delete(ficha); },
    async generar(ficha, di = () => {}) {
      const L = listos.get(ficha); if (!L) throw new Error('Este envío ya se usó o venció. Prepáralo otra vez.'); listos.delete(ficha); let r; // Una ficha sirve una sola vez: un doble clic no paga dos veces.
      try { r = await S[L.id].crear(L.q, L.pre, di, exige(L.id)); } catch (e) { const duda = (L.id === 'higgsfield' || e.pedido) && (e.red || e.estado >= 500); throw duda ? new Error(`${e.message} No sé si ${NOMBRE[L.id]} recibió el pedido. Revisa tu cuenta antes de repetirlo, para no pagar dos veces.`) : e; }
      const t = { id: randomUUID(), servicio: L.id, nombre: String(L.q.nombre || 'Video').slice(0, 120), inicio: L.q.inicio || 0, segundos: L.q.segundos, res: L.q.res, costo: L.pre.costo, creado: Date.now(), estado: 'generando', ...(L.q.tipo === 'malla' ? { tipo: 'malla', objeto: String(L.q.objeto || ''), nombre: `Malla de ${String(L.q.nombre || 'elemento').slice(0, 100)}` } : {}), ...r }; trabajos.unshift(t); cambio(); vigilar(); return t.id;
    },
    trabajos: publico, vigilar, revisar,
    video(id) { const t = trabajos.find(x => x.id === id && x.estado === 'listo'); if (!t) throw new Error('Ese video no está disponible.'); return new Uint8Array(fs.readFileSync(archivo(t))); },
    quitar(id) { const t = trabajos.find(x => x.id === id); if (!t) return; trabajos = trabajos.filter(x => x !== t); fs.rmSync(archivo(t), { force: true }); cambio(); },
    cerrar() { vivo = false; entrando?.kill(); },
  };
}
module.exports = { crear };
