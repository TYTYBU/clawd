const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const { startWatcher } = require('./activity');
const { trayIcon } = require('./tray-icon');

let win = null;
let tray = null;
let testWin = null;
let watcherCtl = null; // { stop, resync, getStats }
// While the test panel is driving the pet, we stop forwarding the live watcher so
// manually-chosen scenarios aren't immediately overwritten on the next tick.
let testMode = false;

const WIN_W = 150;
const WIN_H = 172;

app.commandLine.appendSwitch('disable-background-timer-throttling');

function bottomRight() {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: workArea.x + workArea.width - WIN_W - 24,
    y: workArea.y + workArea.height - WIN_H - 24,
  };
}

function createWindow() {
  const pos = bottomRight();
  win = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x: pos.x,
    y: pos.y,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  // Float above everything, including fullscreen apps / other spaces (macOS).
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.webContents.on('did-finish-load', () => {
    watcherCtl = startWatcher((msg) => {
      if (!testMode && win && !win.isDestroyed()) win.webContents.send('activity', msg);
    });
  });

  win.on('closed', () => {
    win = null;
  });
}

function resetPosition() {
  if (!win) return;
  const pos = bottomRight();
  win.setPosition(pos.x, pos.y);
}

// A small developer panel that injects scenarios into the pet window through the
// same IPC channel the live watcher uses.
function openTestWindow() {
  if (testWin && !testWin.isDestroyed()) {
    testWin.focus();
    return;
  }
  testWin = new BrowserWindow({
    width: 340,
    height: 680,
    title: 'Claude Pet — Test',
    resizable: true,
    minimizable: true,
    fullscreenable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  testWin.loadFile(path.join(__dirname, 'renderer', 'test.html'));
  testMode = true; // panel takes over until it is closed
  testWin.on('closed', () => {
    testWin = null;
    testMode = false;
    // Snap the pet straight back to the real current state instead of waiting for
    // the next live mood *change*.
    if (watcherCtl) watcherCtl.resync();
  });
}

function setupIpc() {
  // Test panel -> pet.
  ipcMain.on('test:inject', (_e, msg) => {
    if (win && !win.isDestroyed()) win.webContents.send('activity', msg);
  });
  ipcMain.on('test:setMode', (_e, on) => {
    testMode = !!on;
    if (!testMode && watcherCtl) watcherCtl.resync(); // resume live immediately
  });
  // Hover stats.
  ipcMain.handle('stats:get', () =>
    watcherCtl
      ? watcherCtl.getStats()
      : { state: 'sleeping', project: null, sinceMs: -1, ctxTokens: 0, lastOut: 0, lastThink: 0 }
  );
  // Manual window drag (the window is frameless; the renderer drives it).
  ipcMain.on('win:move', (_e, pos) => {
    if (win && !win.isDestroyed() && pos) win.setPosition(Math.round(pos.x), Math.round(pos.y));
  });
}

function createTray() {
  const icon =
    process.platform === 'darwin'
      ? trayIcon()
      : nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray-icon.ico'));
  tray = new Tray(icon && !icon.isEmpty() ? icon : nativeImage.createEmpty());
  tray.setToolTip('Claude Pet');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Claude Pet', enabled: false },
      { type: 'separator' },
      { label: 'Reset position', click: resetPosition },
      { label: 'Show', click: () => (win ? win.show() : createWindow()) },
      { label: 'Hide', click: () => win && win.hide() },
      { type: 'separator' },
      { label: 'Test controls…', click: openTestWindow },
      { type: 'separator' },
      {
        label: 'Restart',
        click: () => {
          app.relaunch();
          app.exit(0);
        },
      },
      { label: 'Quit', click: () => app.quit() },
    ])
  );
}

app.whenReady().then(() => {
  // Run as a menu-bar agent on macOS: no Dock icon, no app-switcher entry.
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  setupIpc();
  createWindow();
  createTray();
  app.setLoginItemSettings({ openAtLogin: true, name: 'ClaudePet' });
  app.on('activate', () => {
    if (!win) createWindow();
  });
});

// Keep running in the tray even if the window closes.
app.on('window-all-closed', () => {});

app.on('before-quit', () => {
  if (watcherCtl) watcherCtl.stop();
});
