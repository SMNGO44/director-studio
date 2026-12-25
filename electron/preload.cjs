// Lo único que la página puede pedirle al escritorio: asistentes para construir 3D y cuentas para generar video.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('directorIA', {
  list: () => ipcRenderer.invoke('ia:list'),
  run: async (id, prompt, image, tell) => { const key = Math.random().toString(36).slice(2), f = (_, k, n) => k === key && tell(n); ipcRenderer.on('ia:tell', f); window.addEventListener('director-cancel', () => ipcRenderer.invoke('ia:cancel', key), { once: true }); try { const r = await ipcRenderer.invoke('ia:run', key, id, prompt, image); if (r.error) throw new Error(r.error); return r.text; } finally { ipcRenderer.off('ia:tell', f); } },
});
const pide = async (...a) => { const r = await ipcRenderer.invoke('video', ...a); if (r.error) throw new Error(r.error); return r.valor; };
contextBridge.exposeInMainWorld('directorVideo', {
  ...Object.fromEntries(['cuentas', 'conectar', 'cancelarEntrada', 'espacio', 'desconectar', 'preparar', 'soltar', 'generar', 'trabajos', 'video', 'quitar'].map(n => [n, (...a) => pide(n, ...a)])),
  avisos: fn => { ipcRenderer.on('video:aviso', (_, tipo, dato) => fn(tipo, dato)); },
});
