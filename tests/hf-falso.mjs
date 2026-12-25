// Sustituto de la CLI de Higgsfield para las pruebas. Anota cada orden y nunca sale a la red.
import fs from 'node:fs';
const [estado, ...a] = process.argv.slice(2), d = fs.existsSync(estado) ? JSON.parse(fs.readFileSync(estado, 'utf8')) : { ordenes: [], n: 0 }, id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, out = o => console.log(JSON.stringify(o));
d.ordenes.push({ a, cred: process.env.HIGGSFIELD_CREDENTIALS_PATH, tam: a[0] === 'upload' ? fs.statSync(a[2]).size : 0 }); const k = a.slice(0, 2).join(' '); let cod = 0;
if (k === 'workspace list') out({ items: [{ id: id(1), name: 'Personal', is_selected: false }, { id: id(2), name: 'Estudio', is_selected: true }] }); else if (k === 'account status') out({ email: 'a@b.c', credits: d.saldo ?? 10.37 }); else if (k === 'upload create') out({ id: id(100 + ++d.n), url: 'https://x' }); else if (k === 'generate cost') out({ credits: 3, credits_exact: 3 });
else if (k === 'generate create') { if (d.corta) { console.error('Error: request failed (no response received)'); cod = 1; } else out({ job_ids: [id(900)] }); } else if (k === 'generate get') { d.mira = (d.mira || 0) + 1; out(d.mira > 1 ? { id: id(900), status: 'completed', result_url: 'https://cdn.prueba/r.mp4' } : { id: id(900), status: 'in_progress' }); }
fs.writeFileSync(estado, JSON.stringify(d)); process.exitCode = cod;
