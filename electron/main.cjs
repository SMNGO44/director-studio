// Ventana de escritorio. Carga el mismo Director.html sin acceso a Node desde la página.
const { app, BrowserWindow, Menu, Notification, ipcMain, safeStorage, shell } = require('electron');
const path = require('node:path');
const ia = require('./ia.cjs');
const { crear } = require('./video.cjs');
Menu.setApplicationMenu(null);
if (!app.requestSingleInstanceLock()) app.quit();
let win;
const mine = e => { if (e.sender !== win?.webContents) throw new Error('Origen no permitido'); };
ipcMain.handle('ia:list', e => (mine(e), ia.list()));
ipcMain.handle('ia:cancel', (e, key) => { mine(e); ia.cancel(String(key)); });
ipcMain.handle('ia:run', async (e, key, id, prompt, image) => { mine(e); try { return { text: await ia.run(String(key), String(id), String(prompt).slice(0, 200000), image, n => e.sender.isDestroyed() || e.sender.send('ia:tell', key, n)) }; } catch (x) { return { error: x.message }; } });
// Video: la página pide acciones por nombre y recibe datos, nunca claves.
let video; const VIDEO = ['cuentas', 'conectar', 'cancelarEntrada', 'espacio', 'desconectar', 'preparar', 'soltar', 'generar', 'trabajos', 'video', 'quitar'];
const manda = (tipo, dato) => { if (win && !win.isDestroyed()) win.webContents.send('video:aviso', tipo, dato); };
ipcMain.handle('video', async (e, accion, ...a) => { mine(e); if (!VIDEO.includes(accion)) return { error: 'Acción desconocida' }; try { return { valor: await video[accion](...a, ...(accion === 'preparar' || accion === 'generar' ? [t => manda('paso', t)] : [])) }; } catch (x) { return { error: x.message }; } });
function iniciarVideo() {
  const avisa = (tipo, d) => { manda(tipo, d); if (tipo === 'termino' && win && !win.isFocused() && Notification.isSupported()) new Notification({ title: d.tipo === 'malla' ? (d.estado === 'listo' ? 'Tu malla 3D está lista' : 'La malla 3D no se pudo generar') : d.estado === 'listo' ? 'Tu video está listo' : 'El video no se pudo generar', body: d.nombre }).show(); };
  const hf = path.join(__dirname, '..', 'node_modules', '@higgsfield', 'cli', 'vendor', process.platform === 'win32' ? 'hf.exe' : 'hf');
  video = crear({ dir: path.join(app.getPath('userData'), 'video'), hf: [hf], avisa, cifrado: { hay: () => safeStorage.isEncryptionAvailable(), cifra: t => safeStorage.encryptString(t), descifra: b => safeStorage.decryptString(b) } }); video.vigilar();
}
app.on('will-quit', () => video?.cerrar());
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  iniciarVideo();
  win = new BrowserWindow({ width: 1600, height: 950, minWidth: 1000, minHeight: 640, backgroundColor: '#131416', title: 'Director', show: false, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('before-input-event', (_, i) => { if (i.type === 'keyDown' && i.key === 'F11') win.setFullScreen(!win.isFullScreen()); });
  win.loadFile(path.join(__dirname, '..', 'Director.html'));
});
app.on('window-all-closed', () => app.quit());
