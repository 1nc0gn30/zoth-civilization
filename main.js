const { app, BrowserWindow, screen } = require('electron');
const path = require('path');
const { startServer } = require('./server');

// Linux & VM GPU Safeguards (Chromium sandbox stays enabled; only shm/display compat flags)
app.commandLine.appendSwitch('disable-dev-shm-usage');
app.commandLine.appendSwitch('enable-transparent-visuals');

let mainWindow = null;

async function createWindow() {
  await startServer();

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width, height } = primaryDisplay.workAreaSize;

  mainWindow = new BrowserWindow({
    width: Math.min(1500, Math.floor(width * 0.95)),
    height: Math.min(960, Math.floor(height * 0.92)),
    backgroundColor: '#08090C',
    title: 'ZOTH CIVILIZATION — 21-Agent Sovereign Ecosystem & Adytum Path',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false
    },
    show: false
  });

  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    console.log(`[WebConsole:${level}] ${message} (${sourceId}:${line})`);
  });

  mainWindow.loadURL('http://localhost:9393');

  // Navigation guard: the window serves the loopback backend only.
  const isBackendUrl = (url) => {
    try {
      const u = new URL(url);
      return (u.protocol === 'http:' || u.protocol === 'https:') &&
        (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname.endsWith('.zoth'));
    } catch {
      return false;
    }
  };
  const { shell } = require('electron');
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isBackendUrl(url)) {
      event.preventDefault();
      if (url.startsWith('http:') || url.startsWith('https:')) shell.openExternal(url);
    }
  });
  mainWindow.webContents.on('will-redirect', (event, url) => {
    if (!isBackendUrl(url)) event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http:') || url.startsWith('https:')) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.on('render-process-gone', (event, detailed) => {
    console.log('[Electron] render-process-gone:', JSON.stringify(detailed));
  });

  mainWindow.webContents.on('unresponsive', () => {
    console.log('[Electron] webContents unresponsive');
  });

  mainWindow.on('close', () => {
    console.log('[Electron] mainWindow close event received.');
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
