const fs = require('fs');
const os = require('os');
const path = require('path');

// Claude Code appends to ~/.claude/projects/<project>/<session>.jsonl while it works.
// Watching that tree tells us when Claude Code is active; parsing the tail of the
// most-recently-touched transcript tells us *whose turn it is*, how deeply Claude is
// thinking, and whether a compaction just happened — which we turn into moods and
// one-shot reaction events for the pet.
function getProjectsDir() {
  return process.env.CLAUDE_PROJECTS_DIR || path.join(os.homedir(), '.claude', 'projects');
}

// --- Tunables (ms). Calibrated against real transcripts; easy to tweak. ---
const SLEEP_MS = 60000; // no writes this long -> sleeping
const WORK_BURST_MS = 1500; // a write this recent -> busy/working
const THINK_MIN_MS = 1800; // Claude owes a reply + paused this long -> thinking
const ULTRA_GAP_MS = 16000; // ...paused this long -> deep (ultrathink)
const ULTRA_THINK_MS = 20000; // last turn's thinkingDurationMs this big -> bias to ultrathink
const WORK_RATE = 3; // writes within 4s to count as a working burst
const TAIL_BYTES = 16384;
const TAIL_THROTTLE_MS = 700;
const ERROR_COOLDOWN_MS = 20000;
const COMPACT_COOLDOWN_MS = 30000;
const FRESH_MS = 5000; // a tail signal only "just happened" if mtime is this recent

/**
 * @param {(msg: {type:'mood', state:'sleeping'|'idle'|'thinking'|'ultrathink'|'working', prev:string|null}
 *            | {type:'event', name:'session-start'|'error'|'compact'}) => void} emit
 * @returns {() => void} stop
 */
function startWatcher(emit) {
  const dir = getProjectsDir();
  const startTime = Date.now();

  let lastActivity = 0;
  let events = [];
  let currentMood = null;
  let watcher = null;
  let retryTimer = null;

  const knownFiles = new Set();
  let activeFile = null; // abs path of the transcript we last saw change

  // Cached analysis of the active transcript's tail.
  let turn = 'unknown'; // 'claude' (owes a reply/running a tool) | 'human' (its move) | 'unknown'
  let pending = null; // 'respond' | 'tool' | null
  let lastThinkMs = 0; // thinkingDurationMs of the newest assistant msg still in the tail

  // Lightweight usage stats pulled from the newest assistant message's `usage`.
  let ctxTokens = 0; // input + cache_read + cache_creation ≈ current context size
  let lastOut = 0; // output tokens of the last turn
  let lastThink = 0; // thinking tokens of the last turn

  let lastTailRead = 0;
  let lastErrorReact = 0;
  let lastCompactReact = 0;

  function mark() {
    const now = Date.now();
    lastActivity = now;
    events.push(now);
    if (events.length > 300) events = events.slice(-300);
  }

  function seed(d) {
    try {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) seed(full);
        else if (e.name.endsWith('.jsonl')) knownFiles.add(path.relative(dir, full));
      }
    } catch (_e) {}
  }

  function readTailString(fp) {
    const stat = fs.statSync(fp);
    const len = Math.min(stat.size, TAIL_BYTES);
    if (len <= 0) return { text: '', mtime: stat.mtimeMs };
    const fd = fs.openSync(fp, 'r');
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, stat.size - len);
    fs.closeSync(fd);
    return { text: buf.toString('utf8'), mtime: stat.mtimeMs };
  }

  // Parse the complete JSONL objects sitting in the tail. The first split chunk is
  // usually a partial line (we read from a byte offset), so drop it.
  function parseTail(text) {
    const lines = text.split('\n').slice(1);
    const objs = [];
    for (const line of lines) {
      const s = line.trim();
      if (!s) continue;
      try {
        objs.push(JSON.parse(s));
      } catch (_e) {
        /* partial / non-JSON line */
      }
    }
    return objs;
  }

  function msgContent(obj) {
    const m = obj && obj.message ? obj.message : obj;
    if (!m) return null;
    return m.content;
  }

  function endsWithToolUse(obj) {
    const c = msgContent(obj);
    if (Array.isArray(c)) return c.some((p) => p && p.type === 'tool_use');
    return false;
  }

  function thinkMsOf(obj) {
    if (typeof obj.thinkingDurationMs === 'number') return obj.thinkingDurationMs;
    if (obj.message && typeof obj.message.thinkingDurationMs === 'number') {
      return obj.message.thinkingDurationMs;
    }
    return 0;
  }

  // Derive whose turn it is from the last conversational (user/assistant) object.
  function deriveTurn(objs) {
    let t = 'unknown';
    let p = null;
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      const type = o && o.type;
      if (type === 'user') {
        // A human message or a tool_result — either way Claude replies next.
        t = 'claude';
        p = 'respond';
        break;
      }
      if (type === 'assistant') {
        if (endsWithToolUse(o)) {
          t = 'claude';
          p = 'tool'; // awaiting tool execution -> Claude is busy
        } else {
          t = 'human'; // finished with prose -> waiting on the person
          p = null;
        }
        break;
      }
      // skip system / summary / meta lines
    }
    return { t, p };
  }

  function newestThinkMs(objs) {
    for (let i = objs.length - 1; i >= 0; i--) {
      if (objs[i] && objs[i].type === 'assistant') {
        const ms = thinkMsOf(objs[i]);
        if (ms) return ms;
      }
    }
    return 0;
  }

  function newestUsage(objs) {
    for (let i = objs.length - 1; i >= 0; i--) {
      const o = objs[i];
      if (o && o.type === 'assistant') {
        const u = (o.message && o.message.usage) || o.usage;
        if (u) return u;
      }
    }
    return null;
  }

  // One throttled tail read does everything: turn, thinking depth, error, compaction.
  function analyzeTail(fp) {
    const now = Date.now();
    if (now - lastTailRead < TAIL_THROTTLE_MS) return;
    lastTailRead = now;
    try {
      const { text, mtime } = readTailString(fp);
      const fresh = now - mtime < FRESH_MS;

      // Compaction: a summary/boundary marker that just appeared near the file end.
      if (
        fresh &&
        now - lastCompactReact > COMPACT_COOLDOWN_MS &&
        (text.includes('"isCompactSummary":true') ||
          text.includes('compact_boundary') ||
          text.includes('compactMetadata') ||
          text.includes('"isAutoCompactSummary":true'))
      ) {
        lastCompactReact = now;
        emit({ type: 'event', name: 'compact' });
      }

      // Tool error in the latest output.
      if (
        fresh &&
        now - lastErrorReact > ERROR_COOLDOWN_MS &&
        text.includes('"is_error":true')
      ) {
        lastErrorReact = now;
        emit({ type: 'event', name: 'error' });
      }

      const objs = parseTail(text);
      if (objs.length) {
        const { t, p } = deriveTurn(objs);
        turn = t;
        pending = p;
        lastThinkMs = newestThinkMs(objs);
        const u = newestUsage(objs);
        if (u) {
          ctxTokens =
            (u.input_tokens || 0) +
            (u.cache_read_input_tokens || 0) +
            (u.cache_creation_input_tokens || 0);
          lastOut = u.output_tokens || 0;
          lastThink = (u.output_tokens_details && u.output_tokens_details.thinking_tokens) || 0;
        }
      }
    } catch (_e) {}
  }

  // Friendly name for the project whose transcript we're watching.
  function activeProject() {
    if (!activeFile) return null;
    const d = path.basename(path.dirname(activeFile));
    const parts = d.split('-').filter(Boolean);
    return parts.length ? parts[parts.length - 1] : d;
  }

  function onChange(_eventType, filename) {
    if (!filename) return;
    const name = filename.toString();
    if (!name.endsWith('.jsonl')) return;
    if (!knownFiles.has(name)) {
      knownFiles.add(name);
      if (Date.now() - startTime > 4000) emit({ type: 'event', name: 'session-start' });
    }
    activeFile = path.join(dir, name);
    mark();
    analyzeTail(activeFile);
  }

  function setup() {
    try {
      seed(dir);
      // recursive fs.watch is supported on macOS and Windows (not Linux).
      watcher = fs.watch(dir, { recursive: true }, onChange);
      watcher.on('error', scheduleRetry);
    } catch (_e) {
      scheduleRetry();
    }
  }

  function scheduleRetry() {
    if (watcher) {
      try {
        watcher.close();
      } catch (_e) {}
      watcher = null;
    }
    clearTimeout(retryTimer);
    retryTimer = setTimeout(setup, 3000);
  }

  setup();

  function computeMood() {
    const now = Date.now();
    const since = now - lastActivity;
    const rate = events.filter((t) => now - t < 4000).length;

    if (lastActivity === 0 || since > SLEEP_MS) return 'sleeping';
    if (rate >= WORK_RATE || since < WORK_BURST_MS) return 'working'; // churning
    if (turn === 'claude') {
      if (pending === 'tool') return 'working'; // a tool is running
      if (since >= ULTRA_GAP_MS || lastThinkMs >= ULTRA_THINK_MS) return 'ultrathink';
      if (since >= THINK_MIN_MS) return 'thinking';
      return 'working';
    }
    if (turn === 'human') return 'idle'; // Claude's turn is done; waiting on you
    return since > 8000 ? 'idle' : 'thinking'; // no turn info: pure timing
  }

  // Emit the current mood. `force` re-broadcasts even if unchanged, so a consumer
  // (e.g. closing the test panel) can snap the pet straight back to live state.
  function emitMood(force) {
    const mood = computeMood();
    if (!force && mood === currentMood) return;
    const prev = currentMood;
    currentMood = mood;
    emit({ type: 'mood', state: mood, prev });
  }

  const tick = setInterval(() => emitMood(false), 700);

  function getStats() {
    return {
      state: currentMood || 'sleeping',
      project: activeProject(),
      sinceMs: lastActivity ? Date.now() - lastActivity : -1,
      ctxTokens,
      lastOut,
      lastThink,
    };
  }

  return {
    stop() {
      clearInterval(tick);
      clearTimeout(retryTimer);
      if (watcher) {
        try {
          watcher.close();
        } catch (_e) {}
      }
    },
    resync() {
      emitMood(true);
    },
    getStats,
  };
}

module.exports = { startWatcher };
