const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const { startWatcher } = require('./activity');
const { trayIcon } = require('./tray-icon');

// Tiny JSON prefs in userData so the "Open at login" choice persists across launches.
function prefsPath() {
  return path.join(app.getPath('userData'), 'prefs.json');
}
function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsPath(), 'utf8'));
  } catch {
    return {};
  }
}
function writePrefs(next) {
  try {
    fs.writeFileSync(prefsPath(), JSON.stringify(next, null, 2));
  } catch {
    /* non-fatal */
  }
}

let win = null;
let tray = null;
let testWin = null;
let watcherCtl = null; // { stop, resync, getStats }
// While the test panel is driving the pet, we stop forwarding the live watcher so
// manually-chosen scenarios aren't immediately overwritten on the next tick.
let testMode = false;
let autoHideTimer = null;
let autoHidden = false; // true only when AUTO-hide (not a manual Hide) took it off screen

const WIN_W = 150;
const WIN_H = 172;

// Hide the pet after this long with no Claude activity, so a static sprite can't
// sit lit on screen for hours (a guard against OLED burn-in). Activity brings it back.
const AUTO_HIDE_MS = 30 * 60 * 1000;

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
    // Start click-through; the renderer turns it on only over the sprite.
    setPetInteractive(false);
    watcherCtl = startWatcher((msg) => {
      if (testMode) return; // the test panel is driving the pet
      updateAutoHide(msg);
      if (win && !win.isDestroyed()) win.webContents.send('activity', msg);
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

// Auto-hide: after AUTO_HIDE_MS of the pet sitting in the 'sleeping' state (no
// Claude Code activity), tuck it away so a static sprite isn't lit for hours. The
// next activity brings it back. A manual Hide opts out (autoHidden stays false),
// so deliberately hidden pets don't pop up again on their own.
function updateAutoHide(msg) {
  const idle = msg && msg.type === 'mood' && msg.state === 'sleeping';
  if (idle) {
    clearTimeout(autoHideTimer);
    autoHideTimer = setTimeout(() => {
      autoHideTimer = null;
      if (win && !win.isDestroyed() && win.isVisible()) {
        win.hide();
        autoHidden = true;
        refreshTray();
      }
    }, AUTO_HIDE_MS);
    return;
  }
  // Any non-sleeping signal means Claude is active again.
  clearTimeout(autoHideTimer);
  autoHideTimer = null;
  if (autoHidden && win && !win.isDestroyed()) {
    win.show();
    autoHidden = false;
    refreshTray();
  }
}

function showPet() {
  const existed = win && !win.isDestroyed();
  if (existed) win.show();
  else createWindow();
  autoHidden = false;
  // Restart the idle countdown from the real current state.
  if (existed && watcherCtl) watcherCtl.resync();
  refreshTray();
}

function hidePet() {
  clearTimeout(autoHideTimer);
  autoHideTimer = null;
  autoHidden = false; // a manual hide shouldn't auto-reappear on activity
  if (win && !win.isDestroyed()) win.hide();
  refreshTray();
}

// The pet window is a transparent rectangle larger than the character, so by
// default we let clicks fall straight through to whatever is behind it. The
// renderer flips this on only while the cursor is actually over an opaque sprite
// pixel (see renderer/avatar.js), so dragging and hover still work while the empty
// margins never block the apps underneath. `forward` keeps mousemove flowing to
// the renderer while click-through so it can tell when the cursor reaches the pet.
function setPetInteractive(interactive) {
  if (!win || win.isDestroyed()) return;
  if (interactive) win.setIgnoreMouseEvents(false);
  else win.setIgnoreMouseEvents(true, { forward: true });
}

function isPetVisible() {
  return !!(win && !win.isDestroyed() && win.isVisible());
}

function toggleOpenAtLogin(item) {
  const on = !!item.checked; // Electron flips the checkbox before firing click
  app.setLoginItemSettings({ openAtLogin: on, name: 'ClaudePet' });
  const prefs = readPrefs();
  prefs.openAtLogin = on;
  writePrefs(prefs);
  refreshTray();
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
  // Renderer toggles click-through as the cursor enters/leaves the sprite.
  ipcMain.on('win:interactive', (_e, on) => setPetInteractive(!!on));
}

// Rebuilt on every visibility change so Show/Hide reflect the pet's real state:
// whichever action doesn't apply is greyed out.
function buildMenu() {
  const visible = isPetVisible();
  return Menu.buildFromTemplate([
    { label: 'Claude Pet', enabled: false },
    { type: 'separator' },
    { label: 'Reset position', click: resetPosition, enabled: visible },
    { label: 'Show', click: showPet, enabled: !visible },
    { label: 'Hide', click: hidePet, enabled: visible },
    { type: 'separator' },
    {
      label: 'Open at login',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: toggleOpenAtLogin,
    },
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
  ]);
}

function refreshTray() {
  if (tray && !tray.isDestroyed()) tray.setContextMenu(buildMenu());
}

function createTray() {
  const icon =
    process.platform === 'darwin'
      ? trayIcon()
      : nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray-icon.ico'));
  tray = new Tray(icon && !icon.isEmpty() ? icon : nativeImage.createEmpty());
  tray.setToolTip('Claude Pet');
  refreshTray();
}

app.whenReady().then(() => {
  // Run as a menu-bar agent on macOS: no Dock icon, no app-switcher entry.
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  setupIpc();
  createWindow();
  createTray();
  // Reconcile the OS login item to the saved preference (default: off). This also
  // clears any stale "open at login" left by earlier builds that forced it on.
  app.setLoginItemSettings({ openAtLogin: readPrefs().openAtLogin === true, name: 'ClaudePet' });
  refreshTray(); // reflect the reconciled login state in the checkbox
  app.on('activate', () => {
    if (!win) createWindow();
  });
});

// Keep running in the tray even if the window closes.
app.on('window-all-closed', () => {});

app.on('before-quit', () => {
  if (watcherCtl) watcherCtl.stop();
});
