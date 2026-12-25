// Ayudas mínimas de DOM. Los controles confirman al soltar para que deshacer funcione por gestos completos.
export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') { if (v.trim()) e.className += ' ' + v.trim(); } else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && !['style', 'list', 'width', 'height'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false && x !== '')); return e;
}
export const btn = (label, onclick, props = {}) => h('button', { type: 'button', onclick, ...props }, label);
export const field = (label, control, hint) => h('label.field', {}, h('span', {}, label), control, hint && h('small', {}, hint));
export const group = (title, ...kids) => h('section', {}, title && h('h3', {}, title), ...kids);
export const row = (...kids) => h('div.line', {}, ...kids);
export function num(key, value, set, { min = -1e6, max = 1e6, step = 0.1, digits = 2, live, commit, label } = {}) {
  const show = v => String(+(+v).toFixed(digits)), i = h('input', { type: 'number', step, value: show(value), 'data-k': key, 'aria-label': label });
  i.addEventListener('change', () => { const v = parseFloat(i.value); if (!Number.isFinite(v)) { i.value = show(value); return; } set(Math.min(max, Math.max(min, v))); commit(); });
  // Arrastrar en horizontal ajusta el valor, como en Blender.
  i.addEventListener('pointerdown', e => { if (document.activeElement === i) return; const x0 = e.clientX, v0 = +value; let moved = false; const mv = q => { const d = q.clientX - x0; if (!moved && Math.abs(d) < 4) return; moved = true; i.blur(); const v = Math.min(max, Math.max(min, v0 + Math.round(d / 3) * step * (q.shiftKey ? 0.1 : 1))); i.value = show(v); set(v); live(); }, up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); if (moved) commit(); }; addEventListener('pointermove', mv); addEventListener('pointerup', up); });
  return i;
}
export function slider(key, value, set, { min = 0, max = 1, step = 0.01, fmt = v => v, live, commit, label } = {}) {
  const out = h('output', {}, fmt(value)), i = h('input', { type: 'range', min, max, step, 'data-k': key, 'aria-label': label }); i.value = value;
  i.addEventListener('input', () => { set(+i.value); out.textContent = fmt(+i.value); live(); }); i.addEventListener('change', () => commit()); return h('div.slide', {}, i, out);
}
export function text(key, value, set, { commit, rows, placeholder = '' } = {}) { const i = h(rows ? 'textarea' : 'input', { 'data-k': key, placeholder, ...(rows ? { rows } : { type: 'text' }) }); i.value = value ?? ''; i.addEventListener('change', () => { set(i.value.trim()); commit(); }); return i; }
export function select(key, value, options, set, props = {}) { const s = h('select', { 'data-k': key, ...props }, options.map(([v, l]) => h('option', { value: v }, l))); s.value = value; s.addEventListener('change', () => set(s.value)); return s; }
export const check = (key, label, value, set) => h('label.check', {}, h('input', { type: 'checkbox', checked: !!value, 'data-k': key, onchange: e => set(e.target.checked) }), label);
export const chips = (options, value, set) => h('div.chips', {}, options.map(([v, l, t]) => h('button', { type: 'button', class: v === value ? 'on' : '', title: t, 'aria-pressed': String(v === value), onclick: () => set(v) }, l)));
export function dialog(title, body, actions = [], cls = '') { const d = h('dialog', { class: cls }, h('header', {}, h('h2', {}, title), btn('Cerrar', () => d.close(), { class: 'quiet' })), h('div.body', {}, body), actions.length && h('footer', {}, actions)); const shut = d.close.bind(d); d.close = () => { shut(); d.remove(); }; d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d; }
let tt; export function toast(msg, kind = '') { const t = document.querySelector('#toast'); t.textContent = msg; t.className = 'show ' + kind; clearTimeout(tt); tt = setTimeout(() => { t.className = ''; }, kind === 'error' ? 9000 : 4200); }
