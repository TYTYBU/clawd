// State-driven SVG engine: maps Claude Code moods/events to clawd's self-animating
// SVGs, rotating through the set so you see as much of the art as possible.
// Falls back to the GIFs automatically if the SVGs aren't present.

const USE_SVG = true;

function loadSources() {
  const svgs = (window.petAPI.getSvgs && window.petAPI.getSvgs()) || [];
  if (USE_SVG && svgs.length) {
    const src = {};
    svgs.forEach((f) => (src[f.replace('.svg', '')] = `../assets/svg/${f}`));
    return { src, ext: 'svg' };
  }
  const gifs = (window.petAPI.getGifs && window.petAPI.getGifs()) || [];
  const src = {};
  gifs.forEach((f) => (src[f.replace('.gif', '')] = `../assets/gif/${f}`));
  return { src, ext: 'gif' };
}

const { src: SRC, ext: EXT } = loadSources();
const has = (k) => Boolean(SRC[k]);

// SVG art uses richer "clawd-working-*" names; the old GIFs use short names.
// A tiny alias table lets one mood map cover both sets.
const ALIASES = {
  'clawd-working-typing': 'clawd-typing',
  'clawd-working-building': 'clawd-building',
  'clawd-working-debugger': 'clawd-debugger',
  'clawd-working-juggling': 'clawd-juggling',
  'clawd-working-conducting': 'clawd-conducting',
  'clawd-working-carrying': 'clawd-carrying',
  'clawd-working-sweeping': 'clawd-sweeping',
  'clawd-working-thinking': 'clawd-thinking',
  'clawd-working-ultrathink': 'clawd-thinking',
  'clawd-idle-living': 'clawd-idle',
  'clawd-idle-look': 'clawd-idle',
  'clawd-idle-doze': 'clawd-idle',
  'clawd-idle-yawn': 'clawd-idle',
  'clawd-idle-follow': 'clawd-idle',
  'clawd-wake': 'clawd-idle',
  'clawd-react-double': 'clawd-react-double-jump',
  'clawd-react-left': 'clawd-react-double-jump',
  'clawd-react-right': 'clawd-react-double-jump',
};

// Resolve a preferred key to whatever the active art set actually has.
function resolve(key) {
  if (has(key)) return key;
  const a = ALIASES[key];
  return a && has(a) ? a : null;
}

// Mood -> candidate animations (preferred SVG names; alias-resolved for GIFs).
const CAT = {
  sleeping: ['clawd-sleeping'],
  idle: [
    'clawd-idle-living',
    'clawd-idle-look',
    'clawd-idle-reading',
    'clawd-idle-doze',
    'clawd-idle-yawn',
    'clawd-idle-follow',
  ],
  thinking: ['clawd-working-thinking'],
  ultrathink: ['clawd-working-ultrathink'],
  working: [
    'clawd-working-typing',
    'clawd-working-building',
    'clawd-working-debugger',
    'clawd-working-juggling',
    'clawd-working-conducting',
    'clawd-working-carrying',
  ],
};
const WIZARD = 'clawd-working-wizard'; // rare flourish mixed into working

// One-shot reaction overlays.
const REACT = {
  happy: ['clawd-happy'],
  error: ['clawd-error', 'clawd-react-annoyed'],
  'session-start': ['clawd-notification'],
  compact: ['clawd-working-sweeping'],
  wake: ['clawd-wake'],
  flair: ['clawd-react-double-jump', 'clawd-react-double', 'clawd-react-left', 'clawd-react-right'],
};

// Bubbles: suppressed (null) for the self-explanatory states — the thinking and
// ultrathink animations already say it, and idle/sleeping need no caption.
const MOOD_LABEL = {
  sleeping: null,
  idle: null,
  thinking: null,
  ultrathink: null,
  working: 'on it! ⚡',
};
const REACT_LABEL = {
  happy: 'done! 🎉',
  error: 'uh oh… 😖',
  'session-start': 'new session! ✨',
  compact: 'tidying up… 🧹',
  wake: null,
  flair: null,
};

// How long each state's animation shows before rotating to a sibling. Single-
// animation states (sleeping/thinking/ultrathink) just hold and let CSS loop.
const ROTATE_MS = { working: 4800, idle: 6500 };
const REACT_MS = {
  happy: 2200,
  error: 2600,
  'session-start': 2600,
  compact: 4200,
  wake: 1700,
  flair: 1600,
};

const img = document.getElementById('pet-img');
const bubble = document.getElementById('bubble');

let mood = 'sleeping';
let lastKey = '';
let reacting = false;
let loopTimer = null;
let bubbleTimer = null;
let hovering = false;

function pick(list, avoid) {
  const pool = (list || []).map(resolve).filter(Boolean);
  if (!pool.length) return null;
  const narrowed = pool.filter((k) => k !== avoid);
  const from = narrowed.length ? narrowed : pool;
  return from[Math.floor(Math.random() * from.length)];
}

function setImg(key) {
  if (!key) return;
  lastKey = key;
  img.src = SRC[key];
}

function showBubble(text) {
  if (!text || hovering) return; // the hover stats bubble wins while hovering
  bubble.classList.remove('stats');
  bubble.textContent = text;
  bubble.classList.add('show');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => bubble.classList.remove('show'), 2200);
}

// Enter the current mood; rotate siblings for working/idle, hold for the rest.
function enterMood() {
  clearTimeout(loopTimer);
  if (reacting) return;

  let key;
  if (mood === 'working' && resolve(WIZARD) && Math.random() < 0.12) {
    key = resolve(WIZARD);
  } else {
    key = pick(CAT[mood] || CAT.idle, lastKey);
  }
  setImg(key);

  const d = ROTATE_MS[mood];
  if (d) loopTimer = setTimeout(enterMood, d);
}

function setMood(next, prev) {
  if (next === mood) return;
  mood = next;

  // Wake up with a stretch when stirring from sleep.
  if (prev === 'sleeping' && next !== 'sleeping') {
    playReaction('wake');
  }
  // Celebrate when a work burst wraps up.
  else if (prev === 'working' && (next === 'idle' || next === 'sleeping')) {
    playReaction('happy');
    return;
  }

  showBubble(MOOD_LABEL[next]);
  if (!reacting) enterMood();
}

function playReaction(name) {
  const key = pick(REACT[name]);
  if (!key) {
    if (!reacting) enterMood();
    return;
  }
  reacting = true;
  clearTimeout(loopTimer);
  setImg(key);
  showBubble(REACT_LABEL[name]);
  clearTimeout(playReaction._t);
  playReaction._t = setTimeout(() => {
    reacting = false;
    enterMood();
  }, REACT_MS[name] || 2000);
}

// Occasional playful flair while idle.
setInterval(() => {
  if (mood === 'idle' && !reacting && Math.random() < 0.22) playReaction('flair');
}, 15000);

window.petAPI.onActivity((msg) => {
  if (!msg) return;
  if (msg.type === 'mood') setMood(msg.state, msg.prev);
  else if (msg.type === 'event') playReaction(msg.name);
});

// --- Manual window drag (frameless window, no CSS drag region) ---
const petEl = document.getElementById('pet-container');
let dragging = false;
let dragOffX = 0;
let dragOffY = 0;

petEl.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  dragOffX = e.clientX; // cursor position within the window
  dragOffY = e.clientY;
  petEl.classList.add('dragging');
  e.preventDefault();
});
window.addEventListener('mousemove', (e) => {
  if (!dragging) return;
  window.petAPI.moveWindow(e.screenX - dragOffX, e.screenY - dragOffY);
});
window.addEventListener('mouseup', () => {
  if (!dragging) return;
  dragging = false;
  petEl.classList.remove('dragging');
});

// --- Click-through everywhere except the sprite --------------------------------
// The window is a transparent rectangle bigger than clawd, so it stays click-
// through (mouse events reach whatever is behind it) and only becomes interactive
// while the cursor is over an opaque sprite pixel — so the empty margins never
// block the apps underneath, but you can still grab, drag and hover the pet.
// We sample the rendered sprite's alpha; if the SVG can't be read back into a
// canvas, we fall back to treating the whole 128×128 image box as the pet.
const HIT_SIZE = 128;
const hitCanvas = document.createElement('canvas');
hitCanvas.width = HIT_SIZE;
hitCanvas.height = HIT_SIZE;
const hitCtx = hitCanvas.getContext('2d', { willReadFrequently: true });
let hitAlpha = null; // Uint8ClampedArray of RGBA, or null -> use the bounding box

function refreshHitMap() {
  try {
    hitCtx.clearRect(0, 0, HIT_SIZE, HIT_SIZE);
    hitCtx.drawImage(img, 0, 0, HIT_SIZE, HIT_SIZE);
    hitAlpha = hitCtx.getImageData(0, 0, HIT_SIZE, HIT_SIZE).data;
  } catch (_e) {
    hitAlpha = null; // readback blocked -> fall back to the image rect
  }
}
img.addEventListener('load', refreshHitMap);

function overSprite(clientX, clientY) {
  const r = img.getBoundingClientRect();
  if (clientX < r.left || clientX >= r.right || clientY < r.top || clientY >= r.bottom) {
    return false;
  }
  if (!hitAlpha) return true; // no alpha map: the whole image box counts as the pet
  const sx = Math.floor(((clientX - r.left) / r.width) * HIT_SIZE);
  const sy = Math.floor(((clientY - r.top) / r.height) * HIT_SIZE);
  return hitAlpha[(sy * HIT_SIZE + sx) * 4 + 3] > 10; // opaque enough to grab
}

let interactive = false; // the window boots click-through (main sets ignore+forward)
function setInteractive(on) {
  if (on === interactive) return;
  interactive = on;
  window.petAPI.setInteractive(on);
}

// Forwarded moves (while click-through) and normal moves both arrive here.
window.addEventListener('mousemove', (e) => {
  setInteractive(dragging || overSprite(e.clientX, e.clientY));
});
// Leaving the window entirely returns to click-through (unless mid-drag).
document.addEventListener('mouseleave', () => {
  if (!dragging) setInteractive(false);
});

// --- Hover: show live session stats ---
let statsTimer = null;

function fmtK(n) {
  if (!n) return '0';
  if (n >= 1000) {
    const k = n / 1000;
    return (k >= 10 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, '')) + 'K';
  }
  return String(n);
}

const STATE_FACE = {
  sleeping: ['😴', 'sleeping'],
  idle: ['🙂', 'idle'],
  thinking: ['🤔', 'thinking'],
  ultrathink: ['🧠', 'deep thinking'],
  working: ['⚡', 'working'],
};

function showStats(s) {
  const face = STATE_FACE[s.state] || ['', s.state || '—'];
  const lines = [`${face[0]} ${face[1]}`];
  if (s.ctxTokens > 0) lines.push(`context ${fmtK(s.ctxTokens)}`);
  if (s.lastOut > 0) {
    lines.push(`last ${fmtK(s.lastOut)}↑${s.lastThink ? ` · ${fmtK(s.lastThink)}🧠` : ''}`);
  }
  if (lines.length === 1) lines.push(s.project ? `watching ${s.project}` : 'no active session');
  clearTimeout(bubbleTimer);
  bubble.classList.add('stats');
  bubble.textContent = lines.join('\n');
  bubble.classList.add('show');
}

async function refreshStats() {
  if (!hovering) return;
  try {
    const s = await window.petAPI.getStats();
    if (hovering && s) showStats(s);
  } catch (_e) {}
}

petEl.addEventListener('mouseenter', () => {
  hovering = true;
  refreshStats();
  clearInterval(statsTimer);
  statsTimer = setInterval(refreshStats, 1500);
});
petEl.addEventListener('mouseleave', () => {
  hovering = false;
  clearInterval(statsTimer);
  bubble.classList.remove('show');
  setTimeout(() => bubble.classList.remove('stats'), 250);
});

// Boot in the sleeping state until the watcher reports in.
enterMood();
