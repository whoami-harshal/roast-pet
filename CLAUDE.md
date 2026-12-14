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
    index.ts       entry point
    pet-window.ts  transparent always-on-top pet window: click-through, dragging, placement, cursor feed
    windows.ts     shared window helpers + the settings window
    store.ts       small JSON state in userData (state.json: settings, reminders, pet position)
    log.ts         log file (userData/logs/roast-pet.log, 1 MB rotation) + crash logging
    settings.ts    Settings read/validate/apply (sound, look, login item, AI), quiet hours, snooze
    settings-ipc.ts IPC handlers for the settings window (settings, AI, apps config, reminders, data)
    reminders.ts   reminder scheduler (once / every N min / daily), checks every 30 s
    tray.ts        tray / menu bar: show/hide, snooze 1 hour, today's report, settings, quit
    tray-icon.ts   the tray icon, drawn in code and PNG-encoded (template image on macOS)
    report.ts      daily Roast Report data (score, funny title, best roast), save/copy the PNG
    easter-eggs.ts reactions to games, GitHub, other AIs, music, 11:11, Friday, birthdays, shaking
    progress/      XP, levels + evolution accessories, streaks, achievements (state.json)
  preload/     The only bridge between renderers and main (contextBridge -> window.roastPet)
  renderer/    Vite root; one folder per window (multi-page build)
    pet/         the pet overlay window (canvas pet, speech bubbles)
    settings/    the settings window
    onboarding/  first launch: the egg hatches, names, personality, privacy promise
    report/      the daily Roast Report card (1080x1920 canvas)
    common/      small helpers shared by renderer pages (dom.ts)
  shared/      Types and constants used by main, preload and renderers (import via @shared/...)
resources/     App icons and other build resources
out/           Build output (generated, git-ignored)
```

## Commands

- `npm run dev` – run the app with hot reload
- `npm run build` – production build into `out/`
- `npm run typecheck` – type-check main/preload and renderers

## How the pet window works

- The pet window (`PET_WINDOW` in `src/shared/types.ts`, 300×300) is transparent and ignores the mouse by default, so clicks fall through to the desktop.
- `setIgnoreMouseEvents({ forward: true })` does **not** reliably deliver mouse moves on Windows, so don't rely on it. Instead main polls `screen.getCursorScreenPoint()` (~30 Hz, only sending when it changes) and sends it to the pet page as `IPC.petCursor`. The page hit-tests the pet and calls `setInteractive(true/false)`.
- Dragging is done by main: on `dragStart` it follows the global cursor until `dragEnd`, then clamps the pet onto the nearest screen's work area and saves the position.
- The pet page's hit test (`BlobPet.hitTest`) must match the drawn shape.
- Control the pet from main with `setPetMood(mood, holdMs?)`, `petSay(text, mood?, afterMood?)` or `sendPetCommand()` in `src/main/pet-window.ts`. In dev builds, right-click the pet for test menu items (moods, walk, away, speech).
- Speech bubbles render inside the pet window, above the pet, so they are always on screen. Bubble text is set with `textContent` only, never HTML (lines will come from an AI model).

## Activity tracking (src/main/activity)

```
tracker.ts          every 5 s: active window (get-windows) + idle time (powerMonitor) -> emits 'sample', 'away', 'back'
classify.ts         window -> { app | site name, category } or 'private'; titles never leave this function
config.ts           default categories, browsers and privacy blocklist; user copy in userData/activity-config.json
db.ts               better-sqlite3 at userData/activity.db; table usage(day, name, kind, category, seconds)
mac-permissions.ts  Screen Recording / Accessibility checks and a friendly once-a-day explanation
format.ts           durations and one-line summaries
```

- Stored data is only day + app/site name + category + seconds. Never store window titles or URLs. Unknown websites are recorded as "Other websites".
- Privacy blocklist (apps and title keywords like bank, incognito, password, WhatsApp) means the moment is not recorded at all. Matching is whole-word.
- Away = no input for 180 s or screen locked: time stops counting and the pet gets sleepy. Video sites (`media: true`) keep counting while idle, up to 45 min.
- Writes are batched in memory and flushed once a minute and on quit. Data older than 30 days is deleted on start and once a day after that.
- Both native modules use Node-API prebuilds (no Electron rebuild needed). get-windows is ESM-only: load it with `await import('get-windows')`.
- `getTodaySummary()` in db.ts, also over IPC as `window.roastPet.getTodaySummary()`.

## Roasting (src/main/roast)

```
rules.ts     RulesEngine: activity samples -> Trigger (distracted_long, app_switching, late_night,
             welcome_back, productive_session, repeat_site; plus 'poked' from triple-clicks). Thresholds in RULES.
roaster.ts   Roaster: cooldowns, personality ('mix' = random each time), picks a line, says it with a mood
lines.json   176 pre-written lines: trigger -> personality -> lines; placeholders {app} {minutes} {time} {count}
lines.ts     fillLine / pickLine (avoids recent repeats) / moodFor (face per trigger and personality)
```

- Flow: tracker 'sample'/'back' -> RulesEngine -> 'trigger' -> Roaster.react() -> petSay().
- Rate limits: one roast per `roastCooldownMinutes` (default 15, in state.json), praise/welcome at most every 10 min, and 90 s minimum between any two reactions. Pokes only have a 4 s cooldown. `Roaster.pauseUntil()` is the hook for snooze/quiet hours.
- Personalities: savage, wholesome, desi_mom, gym_bro, professor (`PERSONALITIES` in shared/types). Chosen in settings or the pet's right-click menu.
- Modes (settings): roast, reminder (no unprompted comments), coach (wholesome lines + a coach persona for AI), mixed (default).
- The Roaster stays quiet while the pet is hidden, snoozed or in quiet hours (`mayInterrupt`).
- `reminder-lines.ts`: how each personality delivers a reminder, and replies to Done / Snooze.
- Lines must stay funny, never hurtful: no jokes about looks, bodies, family, health or anything sensitive. Every trigger x personality needs at least 5 lines, and only placeholders that trigger provides.
- Dev builds: right-click the pet > Test roast > (trigger) fires one immediately, ignoring cooldowns.

## AI roasts (src/main/ai)

```
index.ts     generateAiLine(): picks the provider, 15 s budget, thinking on/off, null on any failure
prompt.ts    system prompt (persona, language, intensity, safety rules), the short user summary, cleanReply()
ollama.ts    local Ollama at 127.0.0.1:11434 (fixed address): status/models, pickModel, warmUp, chat
claude.ts    optional cloud provider via @anthropic-ai/sdk (beta messages, effort low, refusal fallbacks)
settings.ts  AiSettings in state.json; the API key is encrypted with safeStorage (or ANTHROPIC_API_KEY in dev)
menu.ts      "AI roasts" submenu on the pet's right-click menu (quick access)
```

- Providers: 'ollama' (default), 'claude' (opt-in after a privacy dialog, needs the user's key), 'off'.
- Only the summary from `userPrompt()` is ever sent: the situation, today's top 3 app/site names with minutes, and the local time. Never window titles or URLs.
- Any failure (not running, no model, timeout, refusal, unkind or overlong reply) silently falls back to lines.json. `cleanReply()` keeps at most 2 sentences and rejects banned words.
- While a model writes, main sends `{ type: 'thinking' }`: the bubble shows bouncing dots and the pet looks up. The Roaster drops new triggers while busy.
- The Ollama model is kept loaded for 20 min and warmed up 20 s after start and when the user comes back. If the chosen model isn't installed, the smallest installed one is used.

## Settings window (src/renderer/settings)

- Plain TypeScript DOM (`h()` helper, textContent only). Pages: General, Personality, Look, Reminders, Apps & sites, Privacy, AI roasts, What the pet knows.
- Every change goes through `window.roastPet.updateSettings(patch)`; main validates it (`settings.ts`) and returns the new `SettingsView`.
- Launch on startup only sets the OS login item in the installed app (`app.isPackaged`).
- Reminders: one-time ones nag every 10 min until Done and still come in quiet hours; repeating ones skip quiet hours. Nothing is delivered while the pet is hidden, snoozed or the user is away (it waits).

## Onboarding, progress and the report (Step 9)

- First launch (`state.onboarded` unset): only the onboarding window opens. The pet window and tracking start when the user presses "Let's go!"; closing it early quits. The pet then drops in (`hatch` command) and greets the user.
- XP: 1 per productive minute, 25 per achievement, 20 per streak day, 2 per reminder done. Level L needs `xpForLevel(L) = 30·L·(L−1)`. Accessories (`EVOLUTION` in shared/types): glasses L3, headphones L5, chai L8, crown L12; drawn in code by `blob/accessories.ts`, removable in Settings → Progress.
- Streak: a day counts at 60 productive minutes. Missing a whole day breaks it; with 2+ days lost the pet turns `sad` for 20 minutes.
- Achievements are in `progress/achievements.ts` (some `secret`). Unlocks, level-ups and streaks are announced through `roaster.saySpecial()` and wait (`pending`) while the pet is hidden, snoozed, in quiet hours or the user is away.
- Easter eggs fire at most once a day each (`state.eggsShown`), share the roaster's 90 s gap and stay quiet in reminder mode. Shaking the pet while dragging (6 quick reversals) is detected in pet-window.ts. Taskbar nap: `behavior.ts` slides the pet down while the user is away and back up after.
- Report: shown at `reportTime` (default 21:00) once a day if the user is around, or from the tray / settings. The card is drawn on a canvas by `report/card.ts`, reusing `BlobPet` for the pet. "Best roast" comes from today's lines (`state.saidToday`, cleared daily and by delete-all). Save uses a save dialog; copy uses Electron 45's async `clipboard.write([new ClipboardItem(...)])` (there is no `writeImage` any more).
- Pet and user names are local only: never put them into AI prompts.

## The pet (src/renderer/pet)

```
main.ts         wires everything up and handles PetCommands from main
blob/blob-pet.ts  the BlobPet: moods (setMood/setBaseMood), physics, interactions, drawing
blob/softbody.ts  spring-linked outline points = the jelly wobble
blob/face.ts      eyes, lids, brows, mouth, blush
blob/moods.ts     per-mood colours, face shapes, breathing, puff, shake; THEMES (resting colour)
blob/particles.ts steam, zzz, sparkles, slime drops (and tears), "hehe"
blob/accessories.ts glasses, headphones, chai, crown
interaction.ts  click-through, click (giggle), double click (spin), triple click (asks main for a "poked" line), drag + drop
speech.ts       speech bubble: say(text, mood, { afterMood, reminderId }), typewriter, auto-fit, auto-hide, queue,
                thinking dots, Done / Snooze buttons for reminders
sound.ts        synthesized speech blips and quiet effects (pop, boing, squish, tada, sad); Web Audio, no files
behavior.ts     autonomous: glance around, hop-walk along the screen bottom, sleepy (and a taskbar nap) when user away
loop.ts         adaptive render loop
```

- Frame rate is adaptive (`BlobPet.frameRate()`): 60 fps for physics, 30 for eyes/blinks/fades, and for calm breathing only 5 fps when the cursor is near the pet, 3 when it is far or the pet is sleepy. Each frame of a transparent Electron window costs ~15–20 ms CPU across processes (GPU + renderer) regardless of what's drawn, so fewer frames is what saves CPU. Don't add always-on animation; avoid canvas `shadowBlur` (use gradients).
- Eyes follow the cursor in "saccades": `lookAt` ignores changes smaller than 0.03 (0.14 when the cursor is far), so a busy mouse elsewhere doesn't keep the pet drawing. Random glances happen every 4–9 s.
- On Windows the canvas is CPU-rasterised (`willReadFrequently`), which measured cheaper than GPU canvas for this small window; macOS keeps the GPU.
- The canvas backing store follows `devicePixelRatio` and is re-fitted when the window moves to a screen with a different scale.
- Measured idle (Step 10, Windows, 4 cores): ~7% of one core ≈ 1.7% of total CPU, down from ~17% / 4.2%.

## Polish (Step 10)

- **Do not disturb:** the tracker flags a fullscreen foreground window (`isFullscreenWindow`: bounds cover a whole display; the desktop itself doesn't count; Windows bounds are converted from physical pixels). With `dndFullscreen` on (default), `setPetSuppressed(true)` fades the pet out and stops its cursor feed, and `mayInterrupt` is false, so roasts, eggs and reminders wait. Afterwards it pops back (`appear` command) and delivers what waited.
- `isPetVisible()` = the user's tray choice; `isPetOnScreen()` = that and not suppressed. Use `isPetOnScreen()` for "may I talk now".
- Showing and hiding the pet fades the window opacity (~180 ms).
- **Logging:** use `log.info/warn/error` from `src/main/log.ts`, never `console.*` in main. Log only our own messages and errors: no window titles, app names the user used, roast text or names. Uncaught exceptions, unhandled rejections, crashed child processes and pet-page console errors are logged.
- If the pet's renderer crashes, it is reloaded after 1 s.
- Settings → General has "Do not disturb in fullscreen"; Privacy has "Open data folder" / "Open log folder" (`IPC.showFolder`).
- `scales()` clamps the squash so spammed kicks can never produce negative sizes (that threw in `ctx.ellipse`).

## Rules

1. **Privacy first.** No user data ever leaves the device unless the user explicitly enables a cloud AI provider (off by default). Even then, send only a short summary (app names + minutes + time of day), never raw window titles. Never store full window titles long-term. Respect the privacy blocklist (banking, password managers, private/incognito windows, messaging apps).
2. **Low CPU usage.** The pet should idle under ~2% CPU. Pause animation when nothing changes, when the pet is hidden, or when a fullscreen game/video is running. Prefer event-driven code to tight polling; poll the active window no more often than every 5 s.
3. **Cross-platform code only.** Everything must work on Windows and macOS. Use `process.platform` checks only where the OS truly differs (e.g. mac workspaces, permissions), and keep those in one place.
4. **Secure Electron defaults.** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. Renderers talk to main only through the typed API in `src/preload` (`RoastPetApi` in `src/shared/types.ts`). Add new IPC channels to `IPC` in `src/shared/types.ts`.
5. **Roasts are funny, never cruel.** No jokes about appearance, family, health, or anything sensitive.
