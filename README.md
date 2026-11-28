# Clawd — AI Desktop Pet for Windows

<p align="center">
  <img src="assets/gif/clawd-typing.gif" width="120" alt="Clawd typing"/>
  <img src="assets/gif/clawd-building.gif" width="120" alt="Clawd building"/>
  <img src="assets/gif/clawd-juggling.gif" width="120" alt="Clawd juggling"/>
  <img src="assets/gif/clawd-happy.gif" width="120" alt="Clawd happy"/>
  <img src="assets/gif/clawd-sleeping.gif" width="120" alt="Clawd sleeping"/>
</p>

<p align="center"><b>Clawd</b> is a pixel-art Claude mascot that lives on your Windows desktop — a virtual pet for AI developers.</p>

<p align="center">
  <a href="https://github.com/KebeliSamet0/clawd/releases/latest"><img src="https://img.shields.io/github/v/release/KebeliSamet0/clawd" alt="Latest Release"/></a>
  <a href="https://www.npmjs.com/package/clawd-desktop"><img src="https://img.shields.io/npm/v/clawd-desktop" alt="npm version"/></a>
  <a href="https://www.npmjs.com/package/clawd-desktop"><img src="https://img.shields.io/npm/dt/clawd-desktop" alt="npm downloads"/></a>
  <img src="https://img.shields.io/badge/platform-Windows-blue" alt="Platform: Windows"/>
  <a href="https://github.com/KebeliSamet0/clawd/stargazers"><img src="https://img.shields.io/github/stars/KebeliSamet0/clawd?style=flat&color=yellow" alt="GitHub Stars"/></a>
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
> **Test controls** — open the tray menu → **Test controls…** for a panel that fires each mood/reaction/transition on demand (and pauses the live watcher) so you can check every animation without waiting on real Claude Code activity.
>
> The artwork remains **All Rights Reserved** (see `assets/LICENSE-clawd`) — fan-made, personal, non-commercial use only.

---

Clawd is a transparent, frameless, always-on-top desktop companion built with Electron. The pixel-art Claude mascot wanders around your screen, reacts with different animations while you work, and hides in your system tray when not needed. Perfect for fans of Claude Code, Cursor, Codex, and AI-assisted development.

## Download

Grab the latest `.exe` installer from [**Releases**](../../releases/latest) — no setup required.

Or install globally via npm:

```bash
npm install -g clawd-desktop
clawd-desktop
```

## Features

- **Transparent & frameless** — only the character is visible, no window chrome
- **Roams freely** — wanders your screen, bounces off edges
- **Rich animations** — idle, walking, building, typing, thinking, sleeping, error, happy, juggling, and more
- **System tray control** — Show / Hide / Quit from the tray icon
- **Auto-start with Windows** — always there when you open your PC
- **Lightweight** — built on Electron with vanilla JS, no heavy framework

## Screenshots & Animations

| Typing | Building | Happy | Sleeping |
|--------|----------|-------|---------|
| ![typing](assets/gif/clawd-typing.gif) | ![building](assets/gif/clawd-building.gif) | ![happy](assets/gif/clawd-happy.gif) | ![sleeping](assets/gif/clawd-sleeping.gif) |

## Run from Source

```bash
git clone https://github.com/KebeliSamet0/clawd.git
cd clawd
npm install
npm start
```

## Build Installer

```bash
npm run build
# Output: dist/ClaudePet Setup x.x.x.exe
```

## Stack

- **Electron** — window management, system tray, IPC
- **Vanilla JS** — animation state machine, motion engine
- **CSS keyframes** — sprite animations

## Contributing

PRs welcome. Open an issue for bugs or animation ideas.

## License

MIT © [KebeliSamet0](https://github.com/KebeliSamet0)
