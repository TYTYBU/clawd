// Drives the pet window from the test panel. Reuses petAPI.test, which pushes the
// exact same {type:'mood'|'event', ...} messages the live watcher emits.
// Guarded so the panel still renders in a plain browser (no Electron bridge).
const api =
  (window.petAPI && window.petAPI.test) || { inject() {}, setMode() {} };

const status = document.getElementById('status');
const pause = document.getElementById('pause');

// Track the last mood so transitions (wake on sleeping→active, happy on
// working→idle) fire exactly as they would live.
let prev = 'sleeping';

function sendMood(state) {
  api.inject({ type: 'mood', state, prev });
  status.textContent = `mood → ${state}   (prev: ${prev})`;
  prev = state;
}

function sendEvent(name) {
  api.inject({ type: 'event', name });
  status.textContent = `event → ${name}`;
}

async function sendSeq(states) {
  for (let i = 0; i < states.length; i++) {
    sendMood(states[i]);
    if (i < states.length - 1) await new Promise((r) => setTimeout(r, 650));
  }
  status.textContent = `sequence → ${states.join(' → ')}`;
}

document.querySelectorAll('[data-mood]').forEach((b) => {
  b.addEventListener('click', () => sendMood(b.dataset.mood));
});
document.querySelectorAll('[data-event]').forEach((b) => {
  b.addEventListener('click', () => sendEvent(b.dataset.event));
});
document.querySelectorAll('[data-seq]').forEach((b) => {
  b.addEventListener('click', () => sendSeq(b.dataset.seq.split(',')));
});

pause.addEventListener('change', () => {
  api.setMode(pause.checked);
  status.textContent = pause.checked
    ? 'Live watcher paused — manual control.'
    : 'Live watcher resumed — reacting to Claude Code.';
});

// Panel opens in control mode.
api.setMode(true);
