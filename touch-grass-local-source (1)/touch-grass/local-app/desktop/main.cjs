const { app, BrowserWindow, ipcMain, Notification, protocol, session, shell } = require('electron');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const origin = 'touchgrass://app';
const ui = path.join(__dirname, '..', 'ui');
let window;
let reminder;

protocol.registerSchemesAsPrivileged([{
  scheme: 'touchgrass',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}]);

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

const referenceHosts = new Set([
  'www.woodlandtrust.org.uk', 'www.rspb.org.uk', 'www.britannica.com',
  'butterfly-conservation.org', 'www.first-nature.com', 'www.wildlifetrusts.org',
]);

function isLocal(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'touchgrass:' && url.host === 'app';
  } catch {
    return false;
  }
}

async function localAsset(request) {
  if (!isLocal(request.url) || request.method !== 'GET') return new Response(null, { status: 404 });
  try {
    const asset = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, '') || 'index.html';
    const file = path.resolve(ui, asset);
    if (!file.startsWith(ui + path.sep)) return new Response(null, { status: 404 });
    const buffer = await readFile(file);
    return new Response(buffer, {
      headers: { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function cancelReminder(id) {
  if (!reminder || (id && reminder.id !== id)) return;
  clearTimeout(reminder.timeout);
  reminder.notification?.close();
  reminder = undefined;
}

function showBreak(id) {
  if (!reminder || reminder.id !== id || !Notification.isSupported()) return;
  if (window?.isFocused()) return;
  const notification = new Notification({
    title: 'Time to step outside',
    body: 'Your study session is complete. Take a short nature photo break.',
  });
  reminder.notification = notification;
  notification.on('click', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    window.webContents.send('touch-grass:open-break');
  });
  notification.show();
}

function createWindow() {
  window = new BrowserWindow({
    title: 'Touch Grass',
    width: 1180,
    height: 880,
    minWidth: 380,
    minHeight: 550,
    backgroundColor: '#f8f7f0',
    icon: path.join(ui, 'assets', 'icon-512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    const external = new URL(url);
    if (external.protocol === 'https:' && referenceHosts.has(external.host)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, destination) => {
    if (!isLocal(destination)) event.preventDefault();
  });
  window.on('closed', () => { window = undefined; });
  window.loadURL(origin + '/');
}

function trusted(event) {
  return event.sender === window?.webContents && event.senderFrame?.url.startsWith(origin + '/');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.whenReady().then(() => {
    protocol.handle('touchgrass', localAsset);
    session.defaultSession.setPermissionCheckHandler((contents, permission, requestOrigin, details) =>
      contents === window?.webContents && permission === 'media' && isLocal(requestOrigin) && details.mediaType === 'video');
    session.defaultSession.setPermissionRequestHandler((contents, permission, respond, details) =>
      respond(contents === window?.webContents && permission === 'media' && isLocal(details.requestingUrl) &&
        details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'video'));
    session.defaultSession.webRequest.onBeforeRequest((details, done) => {
      done({ cancel: !/^(touchgrass:\/\/app\/|blob:touchgrass:\/\/app\/|data:)/.test(details.url) });
    });
    ipcMain.on('touch-grass:schedule', (event, id, deadline) => {
      if (!trusted(event) || typeof id !== 'string' || !Number.isFinite(deadline)) return;
      const delay = deadline - Date.now();
      if (delay <= 0 || delay > 300 * 60000) return;
      cancelReminder();
      reminder = { id, timeout: setTimeout(() => showBreak(id), delay) };
    });
    ipcMain.on('touch-grass:cancel', (event, id) => {
      if (trusted(event) && typeof id === 'string') cancelReminder(id);
    });
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app.on('before-quit', () => cancelReminder());
}
