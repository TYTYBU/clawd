const { contextBridge, ipcRenderer } = require('electron');
const fs = require('fs');
const path = require('path');

// The clawd SVGs self-animate via internal CSS @keyframes, so the renderer just
// needs their names — no frame-timing to parse. We expose both the SVG set (the
// default) and the legacy GIF set as a fallback.
function listExt(sub, ext) {
  try {
    const d = path.join(__dirname, 'assets', sub);
    return fs.readdirSync(d).filter((f) => f.endsWith(ext));
  } catch {
    return [];
  }
}

contextBridge.exposeInMainWorld('petAPI', {
  getSvgs: () => listExt('svg', '.svg'),
  getGifs: () => listExt('gif', '.gif'),
  // Claude Code activity feed from the main process.
  onActivity: (cb) => ipcRenderer.on('activity', (_e, msg) => cb(msg)),
  // Live session stats for the hover bubble.
  getStats: () => ipcRenderer.invoke('stats:get'),
  // Move the frameless window (manual drag from the renderer).
  moveWindow: (x, y) => ipcRenderer.send('win:move', { x, y }),
  // Toggle window click-through (true = the pet captures the mouse; false = clicks
  // pass through to apps behind the transparent window).
  setInteractive: (on) => ipcRenderer.send('win:interactive', on),
  // Developer test panel: inject scenarios and pause/resume the live watcher.
  test: {
    inject: (msg) => ipcRenderer.send('test:inject', msg),
    setMode: (on) => ipcRenderer.send('test:setMode', on),
  },
});
