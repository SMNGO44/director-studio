// Generar video desde la app: cuentas, confirmación con costo y seguimiento. Las claves nunca pasan por el proyecto.
import { S, assets, download, ui } from './store.js';
import { clone, ranges } from './model.js';
import { PROFILES, refsFor, resOf, slug, validate } from './prompt.js';
import { blocksFor, promptFor, videoRequest } from './export.js';
import { btn, dialog, field, group, h, row, select, toast } from './dom.js';
import { setBusy, view } from './viewport.js';
import { installMesh, meshSource } from './actions.js';

const api = () => window.directorVideo, dinero = c => (c ? (c.unidad === 'USD' ? `US$ ${c.valor.toFixed(2)}` : `${+c.valor.toFixed(2)} ${c.valor === 1 ? 'crédito' : 'créditos'}`) : 'costo no disponible');
let cuentas = [], trabajos = [], abrir = () => {}, paso = () => {}; const lista = h('div.jobs');
const cuentaDe = p => cuentas.find(c => c.id === PROFILES[p].cuenta), cargar = async saldo => { if (api()) cuentas = await api().cuentas(saldo).catch(() => cuentas); };

export async function startVideo(open) {
  abrir = open; if (!api()) return; api().avisos((tipo, d) => { if (tipo === 'trabajos') { trabajos = d; pintar(); if (S.tab === 'escenario' && d.some(t => t.tipo === 'malla')) ui(); } else if (tipo === 'paso') paso(d); else if (tipo === 'termino' && d.tipo === 'malla' && d.estado === 'listo') ponerMalla(d); else if (tipo === 'termino') toast(d.estado === 'listo' ? `${d.nombre}: el video está listo. Ábrelo en Exportar o en Resultado.` : `${d.nombre}: no se pudo generar. ${d.error || ''}`, d.estado === 'listo' ? '' : 'error'); });
  await cargar(); trabajos = await api().trabajos().catch(() => []); pintar(); if (S.tab === 'exportar') ui();
}

// ---------- cuentas ----------
const AYUDA = {
  higgsfield: { que: 'HappyWan con los créditos de tu plan. Se abre tu navegador, apruebas y listo.', web: 'https://higgsfield.ai' },
  alibaba: { que: 'HappyWan directo del fabricante. Pagas por segundo en Model Studio.', web: 'https://modelstudio.console.alibabacloud.com' },
  meta: { que: 'Muse Video 2, el modelo de Meta. Pagas por segundo en Model API.', web: 'https://dev.meta.ai' },
};
const secreto = (k, ph) => h('input', { type: 'password', autocomplete: 'off', spellcheck: false, 'data-k': k, placeholder: ph });
export function connectDialog(id) {
  const p = Object.values(PROFILES).find(x => x.cuenta === id), c = cuentas.find(x => x.id === id), err = h('output.bad'), clave = secreto('vkey', id === 'meta' ? 'LLM_...' : 'sk-...'), esp = h('input', { type: 'text', 'data-k': 'vws', placeholder: 'ws-...', spellcheck: false }); let region = 'singapur', d;
  const listo = async () => { await cargar(true); d.close(); ui(); toast(`${p.label} conectado.`); }, hacer = async (b, f) => { b.disabled = true; err.textContent = ''; const t = b.textContent; b.textContent = 'Comprobando'; try { await f(); await listo(); } catch (e) { err.textContent = e.message; b.disabled = false; b.textContent = t; } };
  if (c?.conectada) {
    d = dialog(`Cuenta de ${p.label}`, [h('p', {}, `Conectada: ${c.detalle}.`), c.saldo !== undefined && c.saldo !== null && h('p', {}, `Saldo: ${c.saldo} créditos.`), c.aviso && h('p', {}, c.aviso), c.espacios?.length > 1 && field('Espacio de trabajo', select('vsp', c.espacio, c.espacios.map(w => [w.id, w.nombre]), async v => { try { await api().espacio(v); await cargar(true); d.close(); connectDialog(id); } catch (e) { err.textContent = e.message; } }))], [err, btn('Desconectar', async () => { await api().desconectar(id).catch(() => {}); await cargar(); d.close(); ui(); toast(`${p.label} desconectado. Los videos ya descargados siguen aquí.`); }, { class: 'danger' })]); return;
  }
  const nota = h('p.hint', {}, 'La clave se comprueba sin generar nada y se guarda cifrada en este equipo. No viaja en tus proyectos.');
  if (id === 'higgsfield') { const go = btn('Abrir navegador y conectar', () => hacer(go, async () => { go.textContent = 'Esperando tu aprobación en el navegador'; await api().conectar(id); }), { class: 'primary' }); d = dialog(`Conectar ${p.label}`, [h('p', {}, AYUDA[id].que), h('p.hint', {}, 'Director usa la herramienta oficial de Higgsfield. Tu contraseña no pasa por la app.')], [err, go]); d.addEventListener('close', () => { if (go.disabled) api().cancelarEntrada().catch(() => {}); }); return; }
  const go = btn('Conectar', () => hacer(go, () => api().conectar(id, { clave: clave.value, espacio: esp.value, region })), { class: 'primary' });
  d = dialog(`Conectar ${p.label}`, [h('p', {}, AYUDA[id].que), h('p', {}, h('a', { href: AYUDA[id].web, target: '_blank', rel: 'noopener' }, `Crear una clave en ${new URL(AYUDA[id].web).host}`)), field('Clave de API', clave), id === 'alibaba' && field('Workspace ID', esp, 'Está en la consola de Model Studio, junto al nombre del espacio de trabajo.'), id === 'alibaba' && field('Región de la clave', select('vrg', region, [['singapur', 'Singapur (internacional)'], ['pekin', 'Pekín']], v => { region = v; })), nota], [err, go]); clave.focus();
}

// ---------- panel en Exportar ----------
export function videoPanel() {
  const e = S.exp, P = PROFILES[e.profile], c = cuentaDe(e.profile);
  const estado = !api() ? h('p.hint', {}, 'Para generar desde aquí abre Director.cmd. En el navegador puedes exportar el paquete y subirlo tú.') : row(h('span.acct', { class: c?.conectada ? 'ok' : '' }, c?.conectada ? `${P.label} conectado${c.saldo !== undefined && c.saldo !== null ? `, ${c.saldo} créditos` : ''}` : `${P.label} sin conectar`), btn(c?.conectada ? 'Cuenta' : 'Conectar cuenta', async () => { if (c?.conectada) await cargar(true); connectDialog(P.cuenta); }, { class: c?.conectada ? 'mini' : 'primary' }));
  return group('Generar video', h('div.svc', {}, Object.entries(PROFILES).map(([k, x]) => h('button', { type: 'button', class: k === e.profile ? 'on' : '', 'aria-pressed': String(k === e.profile), onclick: () => { e.profile = k; try { localStorage.setItem('director-video', k); } catch { /* sin almacenamiento */ } ui(); } }, h('b', {}, x.label), h('small', {}, x.model)))), estado, api() && c?.conectada && btn('Generar video', generateDialog, { class: 'primary big' }), lista);
}
try { const k = localStorage.getItem('director-video'); if (PROFILES[k]) S.exp.profile = k; } catch { /* sin almacenamiento */ }

function generateDialog() {
  const e = clone(S.exp), p = clone(S.p), P = PROFILES[e.profile], R = ranges(p.shots), i = R.findIndex(r => S.f < r.end), bl = blocksFor(p, e, i), prompts = bl.map(b => promptFor(p, b, e)), bad = validate(p, bl, prompts, assets, e.profile).filter(x => x.level === 'error'); if (bad.length) return dialog('Falta corregir algo', h('div.review', {}, bad.map(x => h('div.error', {}, h('b', {}, x.title), h('span', {}, x.text)))));
  const pick = new Set([0]), err = h('output.bad'), bar = h('progress', { max: 1, value: 0 }), tx = h('p', {}, ''), body = h('div'), ab = new AbortController(); let fichas = [], ocupado = false;
  const fotos = () => new Set([...pick].flatMap(n => refsFor(p, bl[n]).map(r => r.ref.id))).size, segs = () => [...pick].reduce((n, k) => n + Math.round(bl[k].frames / 24), 0);
  const uno = () => body.replaceChildren(h('p', {}, `${P.model} en ${P.label}, ${resOf(p, e.profile)}.`), ...(bl.length > 1 ? [h('p.hint', {}, 'La secuencia se divide siempre en un corte. Prueba con un bloque antes de pagar por todos.'), ...bl.map((b, n) => h('label.check', {}, h('input', { type: 'checkbox', checked: pick.has(n), onchange: x => { if (x.target.checked) pick.add(n); else pick.delete(n); uno(); } }), `Bloque ${n + 1}: planos ${b.shots[0] + 1} a ${b.shots.at(-1) + 1}, ${(b.frames / 24).toFixed(1)} s`))] : []), h('p', {}, `Se enviará a ${P.label}: la guía en video (${segs()} s), ${fotos()} ${fotos() === 1 ? 'imagen' : 'imágenes'} de referencia y el prompt.`), h('p.hint', {}, 'Si hay personas en tus fotos, revisa que tengas permiso para usarlas.'));
  const go = btn('Preparar y ver costo', async () => {
    if (fichas.length) return pagar(); if (!pick.size) { err.textContent = 'Elige al menos un bloque.'; return; } ocupado = true; go.disabled = true; err.textContent = ''; body.replaceChildren(bar, tx); setBusy(true); paso = t => { tx.textContent = t; };
    try {
      const L = [...pick].sort((a, b) => a - b), all = L.reduce((n, k) => n + bl[k].frames, 0); let done = 0; for (const k of L) { const q = await videoRequest(view.stage, p, bl[k], assets, e, n => { bar.value = (done += n) / all; tx.textContent = 'Creando la guía'; }, ab.signal); if (ab.signal.aborted) return; bar.removeAttribute('value'); fichas.push(await api().preparar(P.cuenta, q)); bar.value = done / all; } if (ab.signal.aborted) return;
      const cs = fichas.map(f => f.costo), sabe = cs.every(Boolean), total = sabe ? { valor: cs.reduce((n, c) => n + c.valor, 0), unidad: cs[0].unidad } : null, saldo = fichas[0].saldo, falta = sabe && saldo !== null && total.valor > saldo;
      body.replaceChildren(...[h('p.cost', {}, sabe ? dinero(total) : 'Costo no disponible'), h('p', {}, !sabe ? `${P.label} no informó el precio. Consúltalo en tu cuenta antes de seguir.` : cs[0].exacto ? `Costo informado por ${P.label}.${saldo !== null ? ` Tienes ${saldo} créditos.` : ''}` : `Estimado: ${P.label} cobra los segundos de la guía y los del video generado. El cargo final lo define tu cuenta.`), falta && h('p.warn', {}, 'No te alcanza el saldo. Baja la resolución, elige un solo plano o recarga tu cuenta.'), h('p.hint', {}, 'Al generar se cobra en tu cuenta. Un modelo de video puede no seguir la guía con exactitud.')].filter(Boolean));
      go.textContent = sabe ? `Generar por ${dinero(total)}` : 'Generar sin conocer el costo'; go.disabled = !!falta;
    } catch (x) { fichas.forEach(f => api().soltar(f.ficha)); fichas = []; if (x.name !== 'AbortError') { err.textContent = x.message; uno(); go.disabled = false; } } finally { ocupado = false; setBusy(false); }
  }, { class: 'primary' });
  async function pagar() {
    ocupado = true; go.disabled = true; err.textContent = ''; body.replaceChildren(h('progress'), tx); tx.textContent = `Enviando a ${P.label}`; let n = 0; const cola = fichas; fichas = [];
    try { for (const f of cola) { await api().generar(f.ficha); n++; } ocupado = false; d.close(); ui(); toast(n > 1 ? `${n} videos en camino. Puedes seguir trabajando.` : 'Tu video está en camino. Puedes seguir trabajando.'); }
    catch (x) { cola.slice(n).forEach(f => api().soltar(f.ficha)); ocupado = false; body.replaceChildren(h('p', {}, n ? `Se enviaron ${n} de ${cola.length}. El siguiente falló.` : 'No se pudo enviar.')); err.textContent = x.message; go.hidden = true; }
  }
  const d = dialog('Generar video', body, [err, go]); d.addEventListener('close', () => { ab.abort(); fichas.forEach(f => api().soltar(f.ficha)); fichas = []; paso = () => {}; }); d.addEventListener('cancel', x => { if (ocupado) x.preventDefault(); }); uno(); go.focus();
}

// ---------- mallas 3D ----------
async function ponerMalla(t) { try { const o = await installMesh(t.objeto, await api().video(t.id), t.id); toast(`La malla de ${o.name} está en la escena. Si quedó girada, corrígela en Rotación.`); } catch (e) { toast(e.message, 'error'); } }
export const meshState = id => { const t = trabajos.find(x => x.tipo === 'malla' && x.objeto === id); return !t ? '' : t.estado === 'generando' ? t.nota || 'Creando la malla. Puedes seguir trabajando.' : ''; };
export async function meshDialog(o) {
  const src = await meshSource(o).catch(() => null); if (!src) return toast('Este elemento no tiene una imagen de donde sacar la malla.', 'error'); if (!api()) return dialog('Crear malla 3D', h('p', {}, 'Esta función necesita la app de escritorio. Ábrela con Director.cmd.'));
  await cargar(); if (!cuentas.find(c => c.id === 'higgsfield')?.conectada) return connectDialog('higgsfield');
  src.canvas.className = 'crop'; const err = h('output.bad'), body = h('div', {}, src.canvas, h('p', {}, `Higgsfield convierte este recorte en una malla 3D que reemplaza a ${o.name}. Primero verás el precio.`), src.small && h('p.warn', {}, 'Se ve muy pequeño en la imagen. La malla puede salir pobre: mejor usa una imagen propia del objeto.'), o.type === 'human' && h('p.warn', {}, 'La malla no se articula. Para animar el cuerpo conserva el personaje actual.')); let ficha = null, ocupado = false, cerrado = false;
  const go = btn('Preparar y ver costo', async () => {
    ocupado = true; go.disabled = true; err.textContent = ''; const tx = h('p', {}, ficha ? 'Enviando el pedido' : 'Subiendo el recorte'); paso = t => { tx.textContent = t; }; const antes = [...body.childNodes]; body.replaceChildren(h('progress'), tx);
    try {
      if (ficha) { const f = ficha; ficha = null; await api().generar(f.ficha); ocupado = false; d.close(); toast('La malla está en camino. Aparecerá sola en la escena.'); return ui(); }
      const f = await api().preparar('higgsfield', { tipo: 'malla', objeto: o.id, nombre: o.name, prompt: o.desc || o.name, segundos: 0, res: 'GLB', guia: { nombre: 'recorte.jpg', mime: src.mime, bytes: src.bytes } }); if (cerrado) return void api().soltar(f.ficha); ficha = f; const falta = f.costo && f.saldo !== null && f.costo.valor > f.saldo;
      body.replaceChildren(src.canvas, h('p.cost', {}, f.costo ? dinero(f.costo) : 'Costo no disponible'), h('p', {}, !f.costo ? 'Higgsfield no informó el precio. Consúltalo en tu cuenta antes de seguir.' : f.saldo !== null ? `Tienes ${f.saldo} créditos.` : 'Costo informado por Higgsfield.'), ...(falta ? [h('p.warn', {}, 'No te alcanza el saldo.')] : [])); go.textContent = f.costo ? `Crear por ${dinero(f.costo)}` : 'Crear sin conocer el costo'; go.disabled = !!falta;
    } catch (e) { err.textContent = e.message; body.replaceChildren(...antes); go.textContent = 'Preparar y ver costo'; go.disabled = false; } finally { ocupado = false; paso = () => {}; }
  }, { class: 'primary' }), d = dialog(`Malla 3D de ${o.name}`, body, [err, go]); d.addEventListener('close', () => { cerrado = true; if (ficha) api().soltar(ficha.ficha); }); d.addEventListener('cancel', e => { if (ocupado) e.preventDefault(); }); go.focus();
}

// ---------- videos generados ----------
const hace = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : new Date(t).toLocaleDateString('es'); };
async function traer(t) { return new File([await api().video(t.id)], slug(t.nombre) + (t.tipo === 'malla' ? '.glb' : '.mp4'), { type: t.tipo === 'malla' ? 'model/gltf-binary' : 'video/mp4' }); }
function pintar() {
  lista.replaceChildren(...trabajos.map(t => h('div.job', { class: t.estado }, h('div', {}, h('b', {}, t.nombre), h('small', {}, [({ meta: 'Meta', alibaba: 'Alibaba', higgsfield: 'Higgsfield' })[t.servicio], t.tipo !== 'malla' && `${t.segundos} s`, t.res, t.costo && dinero(t.costo), hace(t.creado)].filter(Boolean).join(', ')), h('small', {}, t.estado === 'generando' ? t.nota || `Generando${t.avance ? `, ${Math.round(t.avance)} %` : ''}. Suele tardar varios minutos.` : t.estado === 'fallo' ? t.error : 'Listo')), t.estado === 'listo' && t.tipo === 'malla' && btn('Poner en la escena', () => ponerMalla(t), { class: 'primary' }), t.estado === 'listo' && t.tipo !== 'malla' && btn('Comparar', async () => { try { abrir(await traer(t), t); } catch (e) { toast(e.message, 'error'); } }, { class: 'primary' }), t.estado === 'listo' && btn(t.tipo === 'malla' ? 'Guardar GLB' : 'Guardar MP4', async () => { try { const f = await traer(t); download(f, f.name); } catch (e) { toast(e.message, 'error'); } }), t.estado !== 'generando' && btn('Quitar', () => { const d = dialog(t.tipo === 'malla' ? 'Quitar malla' : 'Quitar video', h('p', {}, `Se borrará ${t.nombre} de este equipo.`), [btn('Quitar', async () => { d.close(); await api().quitar(t.id); }, { class: 'danger' })]); }, { class: 'mini danger' }))));
}
export const videoList = () => trabajos.length > 0 && lista;
