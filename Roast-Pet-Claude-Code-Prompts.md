# Roast Pet: Step-by-Step Claude Code Prompts

A cute, animated desktop pet for Windows + macOS that watches your laptop activity and roasts you for slacking, hypes you up when you're productive, and reminds you of things. Everything runs locally.

---

## Does it run locally?

Yes.

- The **app, the pet and the activity tracking** all run on your laptop. Activity data never leaves your machine.
- The **AI roasts** can run locally too, using **Ollama** with a small model (Step 7). On a laptop without a GPU (like an i5 6th gen), a small 3–4B model takes a few seconds per roast. That's fine because the pet only roasts now and then.
- There's also a **pre-written roast library** as a backup, so it works even with no AI and no internet.
- Cloud AI is optional and **off by default**.

## Pet design choice

The pet is a **glowing blob/slime creature drawn entirely in code** (HTML Canvas). It squishes, stretches, follows your cursor with its eyes, changes colour with its mood and wobbles when dragged. Claude Code can build all of it, no artist needed, and it looks far more premium than a GIF.

---

## Before you start

1. Install **Node.js (LTS)** and **Git**.
2. Create a folder like `D:\roast-pet`, open a terminal in it and run `claude`.
3. Paste **one prompt at a time**. Run the app and test after each step. If something breaks, paste the error back to Claude Code.
4. After each step works, tell Claude Code: `commit this to git`. Then you can always go back.

---

## Step 1: Project setup + vision

```
I want to build a desktop pet app called "Roast Pet" for Windows and macOS. It's a cute, highly animated blob/slime creature that lives on the user's desktop, watches which apps they use, and roasts them for slacking (or hypes them up when productive), and can also give reminders. Everything runs locally and privacy is a top priority.

Tech: Electron + TypeScript using electron-vite. Use electron-builder for packaging later.

Do this now:
1. Scaffold the project with a clean folder structure (main process, renderer for the pet, renderer for settings, shared types).
2. Create a CLAUDE.md file describing the vision, tech stack, folder structure, and these rules: privacy first (no data leaves the device unless the user enables a cloud AI), low CPU usage, cross-platform code only.
3. Make sure `npm run dev` opens a basic window.
Explain briefly how to run it.
```

---

## Step 2: The transparent pet window

```
Make the pet window:
- Transparent, frameless, always-on-top, no taskbar icon, skips the alt-tab list.
- Mouse clicks pass through everywhere EXCEPT on the pet itself (use setIgnoreMouseEvents with forward: true and toggle it based on whether the cursor is over the pet).
- The pet can be dragged anywhere with the mouse.
- Works on multiple monitors and remembers its last position.
- For now draw a simple placeholder circle so we can test.
Must work on both Windows and macOS (on mac, make it visible on all workspaces and above fullscreen apps).
```

---

## Step 3: Make the pet beautiful (the most important step)

```
Replace the placeholder with a gorgeous, premium-looking blob/slime pet drawn with HTML Canvas (no image files). It should feel alive, like a Pixar character. Requirements:
- Soft gradient body with a subtle glow and a glossy highlight, slightly translucent, smooth wobbly outline made with spring physics so it jiggles naturally.
- Big expressive eyes with pupils that follow the mouse cursor anywhere on screen, natural random blinking, and eyebrows/eyelids for expressions.
- Idle "breathing" squash and stretch.
- Moods with smooth transitions in colour and face: idle (soft blue), happy (green, bouncing), judging (purple, squinting, one eyebrow raised), laughing (shaking, eyes closed), angry (red, puffed up, steam particles), sleepy (dim, zzz particles when the user is idle).
- Interactions: click = giggle + bounce, double click = spin, dragging = stretches like jelly, dropping = splat then reforms.
- Sometimes it walks/hops along the bottom of the screen on its own, then sits.
- 60fps but pauses rendering when nothing changes, to keep CPU low.
Put all pet animation code in its own module with a clear setMood() API so other parts of the app can control it. Make it look like something people would screenshot and share.
```

---

## Step 4: Speech bubbles

```
Add a speech bubble system next to the pet:
- Comic-style rounded bubble with a tail pointing at the pet, auto-positions so it never goes off screen.
- Typewriter text effect with a soft "blip" sound per few letters (can be muted).
- Supports emojis and Hinglish text.
- Auto-hides after a time based on text length; clicking the bubble dismisses it.
- The pet's mood changes while talking (e.g. judging face while roasting, laughing after a roast).
- Expose a say(text, mood) function. Add a temporary test: clicking the pet 3 times makes it say a random funny line.
```

---

## Step 5: Activity tracker (the eyes)

```
Add a local activity tracker in the main process:
- Every 5 seconds, get the active app name and window title using the `get-windows` npm package (cross-platform). Detect idle time with Electron's powerMonitor.getSystemIdleTime().
- Categorize activity: productive (VS Code, Word, etc.), distracting (YouTube, Instagram, Netflix, games), neutral. Detect websites from browser window titles. Keep categories in an editable config.
- Store time-per-app per day in a local SQLite database (better-sqlite3) in the app's userData folder.
- PRIVACY: a blocklist of apps/keywords (banking, password managers, WhatsApp, incognito/private windows) that are never recorded at all. Never store full window titles long-term, only app/site name + duration.
- On macOS, detect if Screen Recording/Accessibility permission is missing and show a friendly explanation for how to enable it.
- Add a function getTodaySummary() that returns totals per app and category.
```

---

## Step 6: Roast engine + pre-written roasts

```
Build a trigger/rules engine that decides WHEN the pet reacts:
- Distracting app for 20+ min continuously, switching apps too much, still on the laptop after 1am, idle for a long time then returns, finishing a long productive session (praise!), opening the same distracting site again and again.
- Cooldowns so it never spams (configurable, default max 1 roast every 15 min).
Then create a big library of pre-written lines (at least 150) in a JSON file, grouped by trigger and personality, with placeholders like {app}, {minutes}, {time}. Write them in funny Hinglish and English. Personalities: savage, wholesome, desi mom ("Sharma ji ka beta is coding right now"), gym bro, disappointed professor. Keep it funny, never genuinely hurtful.
Connect triggers -> pick a line -> pet.say() with a matching mood.
```

---

## Step 7: Local AI roasts with Ollama

```
Add AI-generated roasts as an optional upgrade over the pre-written lines:
- Default provider: Ollama running locally (http://localhost:11434). Let the user pick the model in settings; recommend a small fast model (3-4B) for laptops without a GPU.
- Optional cloud provider where the user pastes their own API key (off by default).
- Send ONLY a short summary (e.g. "YouTube 47 min, VS Code 12 min, time 1:10am") plus the personality and roast intensity, never raw window titles.
- Write a strong system prompt so roasts are short (max 2 sentences), funny, in the chosen language (English/Hinglish/Hindi), and never cruel about appearance, family, or anything sensitive.
- 15-second timeout; if Ollama isn't running or it fails, silently fall back to the pre-written lines.
- Show a "thinking" animation on the pet while generating.
```

> Install Ollama from ollama.com before testing this step, then pull a small model.

---

## Step 8: Settings, tray menu and reminders

```
Add:
1. A system tray icon (menu bar on mac) with: Show/Hide pet, Snooze 1 hour, Today's report, Settings, Quit.
2. A beautiful settings window (dark, modern, rounded, smooth animations) with:
   - Mode: Roast / Reminder buddy / Focus coach / Mixed
   - Personality, roast intensity slider ("gentle tease" -> "emotional damage"), language
   - Edit which apps are productive/distracting, privacy blocklist
   - Quiet hours, sound on/off, pet size, pet colour theme
   - AI provider settings
   - "What the pet knows" page showing exactly what data is stored, with a delete-all button
3. Reminders: user adds reminders (one-time or repeating, like "drink water every hour"). The pet delivers them in character, and the user can tap "done" or "snooze" in the bubble.
4. Option to launch on startup.
```

---

## Step 9: Make it addictive and shareable (viral features)

```
Add engagement features:
1. First-launch onboarding: the pet hatches from a glowing egg, asks for its name and the user's name, lets them pick a personality, and explains privacy in one friendly screen.
2. Daily "Roast Report": at a set time, the pet presents a stylish shareable card (1080x1920, Instagram story size) with today's screen-time stats, a productivity score, a funny title like "Certified YouTube Scholar", and the best roast of the day. Buttons: Save image, Copy to clipboard.
3. Pet XP and evolution: the pet levels up with productive time and visually evolves (new accessories like glasses, headphones, crown, chai cup) at milestones.
4. Achievements/badges, e.g. "Tab Hoarder", "3AM Coder", "Touch Grass Needed", "Locked In".
5. Streaks for productive days, and the pet gets visibly sad if you break one.
6. Easter eggs: reacts when you open a game, cheers when you open GitHub, falls asleep on your taskbar, etc.
```

---

## Step 10: Performance and polish

```
Do a full polish and performance pass:
- Pet uses under 2% CPU when idle; stop animating when the pet is hidden or a fullscreen game/video is running (auto "do not disturb").
- Check memory leaks, timers, and DB growth (auto-delete data older than 30 days).
- Smooth every transition, add subtle sounds, and make sure nothing looks janky on high-DPI screens.
- Handle errors gracefully everywhere; add a simple log file.
- Review the code and fix anything messy. Update CLAUDE.md.
```

---

## Step 11: Package for Windows + Mac

```
Set up packaging with electron-builder:
- Windows: an NSIS .exe installer with a nice app icon (generate the icon from our blob pet design).
- macOS: a .dmg for both Apple Silicon and Intel, with the right permission descriptions in Info.plist for screen recording/accessibility.
- Add auto-update support using GitHub Releases.
- Write a README with install steps, including how to get past Windows SmartScreen and macOS "unidentified developer" warnings for unsigned builds.
Tell me exactly what I need to build the mac version (I'm on Windows).
```

---

## Notes

- **Mac version:** you need a Mac at the end (yours, a friend's, or a cloud Mac) to build and properly test it. Mac apps can't be properly built and tested from Windows. To ship it without security warnings you need an Apple Developer account (~$99/year).
- **Windows warnings:** unsigned apps show a SmartScreen warning. Users can click "More info → Run anyway".
- **Going viral:** nothing is guaranteed, but the parts most likely to get shared are the **Roast Report card**, the **Hinglish desi-mom personality**, and **short screen recordings of the pet reacting**. Post clips of it roasting you on Instagram Reels, YouTube Shorts and X.
