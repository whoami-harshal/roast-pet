# Roast Pet

A cute, highly animated blob/slime desktop pet for **Windows and macOS**. It lives on the desktop, watches which apps the user is in, roasts them for slacking (or hypes them up when productive), and delivers reminders. Everything runs locally.

The step-by-step build plan is in `Roast-Pet-Claude-Code-Prompts.md`. We build one step at a time.

## Tech stack

- **Electron + TypeScript**, bundled with **electron-vite** (Vite under the hood).
- Plain TypeScript + HTML Canvas in the renderers (no UI framework). The pet is drawn entirely in code, no image files.
- **electron-builder** for packaging (Step 11).
- Planned: `get-windows` (active window), `better-sqlite3` (local stats), Ollama (local AI roasts).

## Folder structure

```
src/
  main/        Main process: app lifecycle, windows, tray, activity tracker, IPC handlers
    index.ts     entry point
    windows.ts   creates the pet and settings windows
  preload/     The only bridge between renderers and main (contextBridge -> window.roastPet)
  renderer/    Vite root; one folder per window (multi-page build)
    pet/         the pet overlay window (canvas pet, speech bubbles)
    settings/    the settings window
  shared/      Types and constants used by main, preload and renderers (import via @shared/...)
resources/     App icons and other build resources
out/           Build output (generated, git-ignored)
```

## Commands

- `npm run dev` – run the app with hot reload
- `npm run build` – production build into `out/`
- `npm run typecheck` – type-check main/preload and renderers

## Rules

1. **Privacy first.** No user data ever leaves the device unless the user explicitly enables a cloud AI provider (off by default). Even then, send only a short summary (app names + minutes + time of day), never raw window titles. Never store full window titles long-term. Respect the privacy blocklist (banking, password managers, private/incognito windows, messaging apps).
2. **Low CPU usage.** The pet should idle under ~2% CPU. Pause animation when nothing changes, when the pet is hidden, or when a fullscreen game/video is running. Prefer event-driven code to tight polling; poll the active window no more often than every 5 s.
3. **Cross-platform code only.** Everything must work on Windows and macOS. Use `process.platform` checks only where the OS truly differs (e.g. mac workspaces, permissions), and keep those in one place.
4. **Secure Electron defaults.** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Renderers talk to main only through the typed API in `src/preload` (`RoastPetApi` in `src/shared/types.ts`). Add new IPC channels to `IPC` in `src/shared/types.ts`.
5. **Roasts are funny, never cruel.** No jokes about appearance, family, health, or anything sensitive.
