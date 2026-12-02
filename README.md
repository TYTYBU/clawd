# Clawd — AI Desktop Pet for macOS & Windows

<p align="center">
  <img src="assets/gif/clawd-typing.gif" width="120" alt="Clawd typing"/>
  <img src="assets/gif/clawd-building.gif" width="120" alt="Clawd building"/>
  <img src="assets/gif/clawd-juggling.gif" width="120" alt="Clawd juggling"/>
  <img src="assets/gif/clawd-happy.gif" width="120" alt="Clawd happy"/>
  <img src="assets/gif/clawd-sleeping.gif" width="120" alt="Clawd sleeping"/>
</p>

<p align="center"><b>Clawd</b> is a pixel-art Claude mascot that lives on your desktop — a virtual pet for AI developers that reacts to what Claude Code is actually doing.</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-blue" alt="Platform: macOS | Windows"/>
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License: MIT"/>
</p>

---

> ### 🍎 Fork: macOS support + real Claude Code reactivity
> This is a personal fork of [KebeliSamet0/clawd](https://github.com/KebeliSamet0/clawd) that adds:
> - **macOS support** — runs as a menu-bar agent (no Dock icon), floats above fullscreen apps, generated mac tray icon, and a `mac` build target.
> - **Reacts to real Claude Code activity** — instead of random animations, the pet watches `~/.claude/projects/*.jsonl` and reacts to what Claude Code is actually doing. It parses the transcript tail to tell **whose turn it is** (Claude vs waiting on you), **how deep the thinking is** (`thinkingDurationMs` + pause length), and when a **compaction** happens (`isCompactSummary` / `compact_boundary`).
> - **Uses the animated SVG set** (40 poses) by default, with the GIFs kept as a fallback (`USE_SVG` in `renderer/avatar.js`).
>
> **Moods → animations**
>
> | Trigger | Animation |
> |---|---|
> | Sleeping (no activity >60s) | `sleeping` |
> | Idle (Claude's turn finished) | rotates `idle-living`, `idle-look`, `idle-reading`, `idle-doze`, `idle-yawn`, `idle-follow` |
> | Thinking (Claude owes a reply, short pause) | `working-thinking` — _no bubble; the animation says it_ |
> | Deep thinking (long pause / large `thinkingDurationMs`) | `working-ultrathink` — _no bubble_ |
> | Working (writing / running tools) | rotates `working-typing`, `-building`, `-debugger`, `-juggling`, `-conducting`, `-carrying` (+ rare `-wizard`) |
> | Compaction (session compacted) | `working-sweeping` — "tidying up… 🧹" |
> | Reactions (one-shot) | `happy` (turn wraps up), `wake` (stirs from sleep), `notification` (new session), `error` + `react-annoyed` (tool error), `react-*` (idle flair) |
>
> Run it the same way: `npm install && npm start`. Override the watched path with `CLAUDE_PROJECTS_DIR=/path npm start`. Recursive `fs.watch` works on macOS/Windows; Linux would need a `chokidar` swap in `activity.js`.
>
> **Hover for stats** — hover the pet and the bubble shows the active session's state, context size, and last-turn output/thinking tokens (read from the transcript's `usage` blocks — local token accounting, not plan-usage %).
>
> **Test controls** — open the tray menu → **Test controls…** for a panel that fires each mood/reaction/transition on demand (and pauses the live watcher) so you can check every animation without waiting on real Claude Code activity. **Restart** in the same menu reloads the app after an update.
>
> **Auto-hide when idle** — after 30 minutes with no Claude Code activity the pet tucks itself away (a guard against burn-in / image persistence from a static sprite sitting lit for hours). The next activity brings it back on its own. A manual **Hide** from the tray opts out until you **Show** it again. Tune the window via `AUTO_HIDE_MS` in `main.js`.
>
> **Native macOS packaging** — a generated clawd **app icon** (built from the artwork into `build/icon.icns`) and a clawd **menu-bar icon** (a template image that tints to light/dark menu bars, replacing the default). **Open at login** is a tray toggle, **off by default** and remembered between launches. The tray **Show** / **Hide** entries are context-aware — whichever doesn't apply is greyed out.
>
> The artwork remains **All Rights Reserved** (see `assets/LICENSE-clawd`) — fan-made, personal, non-commercial use only.

---

Clawd is a transparent, frameless, always-on-top desktop companion built with Electron. The pixel-art Claude mascot sits on your screen, animates to match what Claude Code is doing, shows context/token stats when you hover, and tucks away in the menu bar / system tray when not needed. Perfect for fans of Claude Code, Cursor, Codex, and AI-assisted development.

## Run from source

This fork isn't published to npm or Releases — run it from source:

```bash
git clone https://github.com/TYTYBU/clawd.git
cd clawd
npm install
npm start
```

> Want the original instead? KebeliSamet0's upstream (Windows-focused, random animations, no Claude Code reactivity) is on [npm](https://www.npmjs.com/package/clawd-desktop) (`npm install -g clawd-desktop`) and [Releases](https://github.com/KebeliSamet0/clawd/releases/latest).

## Features

- **Reacts to Claude Code** — watches your sessions and animates to match: thinking, deep thinking, working, idle, sleeping, plus one-shot reactions for new sessions, tool errors, and compaction (see the fork note above)
- **Context & token stats on hover** — hover the pet for the active session's state, context size, and last-turn tokens
- **Transparent & frameless** — only the character is visible, no window chrome
- **Menu-bar / tray control** — Show / Hide / Reset position / Open at login / Test controls / Restart / Quit; Show and Hide grey out to match whether the pet is currently visible
- **Auto-hide when idle** — tucks itself away after 30 min of no Claude Code activity (burn-in guard) and returns on the next activity
- **Drag to place** — click-drag the pet wherever you want; it stays put
- **Open at login (optional)** — off by default; toggle it from the tray menu, and the choice is remembered
- **Native macOS icons** — a clawd app icon (Finder / Spotlight) and a light/dark-aware clawd menu-bar icon
- **Lightweight** — Electron + vanilla JS, self-animating SVG art (GIF fallback), no heavy framework

## Screenshots & Animations

| Typing | Building | Happy | Sleeping |
|--------|----------|-------|---------|
| ![typing](assets/gif/clawd-typing.gif) | ![building](assets/gif/clawd-building.gif) | ![happy](assets/gif/clawd-happy.gif) | ![sleeping](assets/gif/clawd-sleeping.gif) |

## Build

```bash
npm run build
# macOS:   dist/ClaudePet-<version>.dmg  (and .zip)
# Windows: dist/ClaudePet Setup <version>.exe
```

## Stack

- **Electron** — window management, menu-bar / system tray, IPC
- **Vanilla JS** — mood state machine (`renderer/avatar.js`) + Claude Code transcript watcher (`activity.js`)
- **Self-animating SVG** — each pose animates via internal CSS `@keyframes`, with the legacy GIFs as a fallback

## Contributing

This is a personal, non-commercial fork. For the upstream project, open issues/PRs at [KebeliSamet0/clawd](https://github.com/KebeliSamet0/clawd).

## License

Code: MIT © [KebeliSamet0](https://github.com/KebeliSamet0) (upstream), fork changes by [TYTYBU](https://github.com/TYTYBU).
Artwork: **All Rights Reserved** (see `assets/LICENSE-clawd`) — fan-made, personal, non-commercial use only.
