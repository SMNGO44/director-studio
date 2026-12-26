// Puente con los asistentes que el usuario ya tiene instalados. Se ejecutan sin herramientas: solo leen el encargo y devuelven texto.
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const NAMES = { claude: 'Claude Code', codex: 'Codex', hermes: 'Hermes' }, running = new Map();
const where = c => new Promise(ok => execFile(process.platform === 'win32' ? 'where' : 'which', [c], { windowsHide: true }, (e, out) => { const l = e ? [] : out.split(/\r?\n/).filter(Boolean); const x = l.filter(y => /\.(exe|cmd)$/i.test(y)); ok(x.find(y => !/WindowsApps\\[^\\]+$/i.test(y)) || x[0] || (process.platform === 'win32' ? '' : l[0]) || ''); }));
let found; const list = async () => { found ||= Object.fromEntries((await Promise.all(Object.keys(NAMES).map(async id => [id, await where(id)]))).filter(x => x[1])); return Object.keys(found).map(id => ({ id, label: NAMES[id] })); };
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

async function run(key, id, prompt, image, tell = () => {}) {
  await list(); if (!found[id]) throw new Error(`No encuentro ${NAMES[id] || id} en este equipo.`); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'director-ia-')), img = image && EXT[image.mime] && path.join(dir, 'referencia.' + EXT[image.mime]); if (img) fs.writeFileSync(img, Buffer.from(image.bytes));
  const extra = (image?.mas || []).filter(m => EXT[m.mime]).map((m, i) => { const f = path.join(dir, `referencia${i + 2}.${EXT[m.mime]}`); fs.writeFileSync(f, Buffer.from(m.bytes)); return { ...m, f }; }), out = path.join(dir, 'respuesta.txt'), J = {
    claude: { args: ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '""', '--strict-mcp-config', '--no-session-persistence', '--effort', 'medium'], input: JSON.stringify({ type: 'user', message: { role: 'user', content: [...(img ? [image, ...extra].map(m => ({ type: 'image', source: { type: 'base64', media_type: m.mime, data: Buffer.from(m.bytes).toString('base64') } })) : []), { type: 'text', text: prompt }] } }) + '\n' },
    codex: { args: ['exec', '--skip-git-repo-check', '--ephemeral', '-s', 'read-only', '-c', 'model_reasoning_effort=medium', ...(img ? [img, ...extra.map(m => m.f)].flatMap(f => ['-i', `"${f}"`]) : []), '-o', `"${out}"`, '-'], input: prompt },
    hermes: { args: ['chat', '-Q', '--query-file', '-', '--ignore-rules', '-t', 'vision', '--reasoning', 'medium', '--max-turns', '1', ...(img ? ['--image', `"${img}"`] : [])], input: prompt },
  }[id];
  try {
    return await new Promise((ok, no) => {
      // La orden usa solo argumentos fijos y rutas propias; el texto del usuario viaja por la entrada estándar.
      const c = spawn([`"${found[id]}"`, ...J.args].join(' '), { cwd: dir, shell: true, windowsHide: true, env: { ...process.env, CLAUDECODE: '' } }); let text = '', err = '', buf = '', partial = 0, done = '';
      const stop = () => (process.platform === 'win32' ? execFile('taskkill', ['/pid', String(c.pid), '/t', '/f'], () => {}) : c.kill()), timer = setTimeout(() => { stop(); no(new Error(`${NAMES[id]} tardó más de 6 minutos.`)); }, 360000); running.set(key, () => { stop(); no(new Error('CANCELADO')); });
      c.stdout.setEncoding('utf8'); c.stderr.setEncoding('utf8'); c.stderr.on('data', d => { err = (err + d).slice(-4000); });
      c.stdout.on('data', d => { if (id !== 'claude') { text += d; tell(text.length); return; } buf += d; const l = buf.split('\n'); buf = l.pop(); for (const s of l) try { const e = JSON.parse(s); if (e.type === 'result') { done = e.is_error ? '' : e.result; if (e.is_error) err = String(e.result || e.subtype); } else if (e.event?.delta?.text) tell((partial += e.event.delta.text.length)); } catch { /* línea que no es un evento */ } });
      c.on('error', no); c.on('close', code => { clearTimeout(timer); const r = id === 'claude' ? done : id === 'codex' && fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : text; if (r.trim() && (code === 0 || id !== 'hermes')) ok(r); else no(new Error(`${NAMES[id]} no respondió${/log ?in|auth|api key|401/i.test(err + text) ? '. Ábrelo una vez en la terminal e inicia sesión' : ''}. ${(err || text).trim().slice(-300)}`)); });
      c.stdin.on('error', () => {}); c.stdin.end(J.input);
    });
  } finally { running.delete(key); fs.rm(dir, { recursive: true, force: true }, () => {}); }
}
module.exports = { list, run, cancel: key => running.get(key)?.() };
