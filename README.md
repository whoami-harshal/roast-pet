# Roast Pet 🟢

A cute, wobbly blob that lives on your desktop, watches which apps you're in, and **roasts you for slacking** (or hypes you up when you're productive). It also does reminders, levels up, collects accessories and makes you a daily Roast Report card.

**Everything runs on your computer.** It only ever stores app names, site names and minutes, never window titles, URLs or what you type. Banking, password managers, private windows and chats are ignored completely.

Windows 10/11 and macOS 12+.

---

## Install

### Download

| Your computer | Download |
| --- | --- |
| **Windows** 10 / 11 | [Roast-Pet-Setup.exe](https://github.com/whoami-harshal/roast-pet/releases/latest/download/Roast-Pet-Setup.exe) |
| **Mac with Apple Silicon** (M1, M2, M3, M4…) | [Roast-Pet-Mac-arm64.dmg](https://github.com/whoami-harshal/roast-pet/releases/latest/download/Roast-Pet-Mac-arm64.dmg) |
| **Mac with Intel** | [Roast-Pet-Mac-x64.dmg](https://github.com/whoami-harshal/roast-pet/releases/latest/download/Roast-Pet-Mac-x64.dmg) |

These links always give the newest version. Not sure which Mac you have? Apple menu → **About This Mac**: "Chip: Apple M…" means Apple Silicon, "Processor: Intel" means Intel. All versions and release notes are on the [Releases page](https://github.com/whoami-harshal/roast-pet/releases).

### Windows

1. Download **[Roast-Pet-Setup.exe](https://github.com/whoami-harshal/roast-pet/releases/latest/download/Roast-Pet-Setup.exe)** and run it.
2. Windows may show **"Windows protected your PC"** (SmartScreen). That's because the app isn't code-signed (a certificate costs a few hundred dollars a year), not because anything is wrong.
   Click **More info** → **Run anyway**.
3. Pick a folder (or keep the default) and finish. No admin rights needed.
4. Your egg hatches. 🥚

Uninstall from **Settings → Apps → Installed apps → Roast Pet**. Your pet's level, streak and settings are kept in `%APPDATA%\Roast Pet` in case you come back. Delete that folder to remove them too.

### macOS

1. Download the right `.dmg`:
   - **Apple Silicon** (M1, M2, M3, M4…): [Roast-Pet-Mac-arm64.dmg](https://github.com/whoami-harshal/roast-pet/releases/latest/download/Roast-Pet-Mac-arm64.dmg)
   - **Intel**: [Roast-Pet-Mac-x64.dmg](https://github.com/whoami-harshal/roast-pet/releases/latest/download/Roast-Pet-Mac-x64.dmg)

   (Not sure? Apple menu → **About This Mac**. "Chip: Apple M…" means Apple Silicon.)
2. Open the dmg and drag **Roast Pet** into **Applications**.
3. The first time, macOS says it **"cannot be opened because the developer cannot be verified"** (the app isn't signed with a paid Apple Developer ID). To open it anyway:
   - **Right-click** (or Control-click) Roast Pet in Applications → **Open** → **Open**, or
   - on newer macOS: try to open it once, then go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**.
4. If macOS says the app **"is damaged and can't be opened"**, it's the quarantine flag on downloaded unsigned apps. Run this once in Terminal, then open it again:
   ```sh
   xattr -cr "/Applications/Roast Pet.app"
   ```
5. Let the pet see which app you're in. It explains this itself, but in short:
   - **System Settings → Privacy & Security → Screen Recording** → turn on **Roast Pet** (needed to read the active window's name; nothing is ever recorded).
   - **Accessibility** → turn on **Roast Pet** (to know which app is in front).
   - Restart Roast Pet after granting them.

The pet lives in the **menu bar** (no Dock icon).

### Optional: AI-written roasts (local)

Roast Pet works fine with its 176 pre-written lines. For fresh AI-written roasts that still never leave your computer:

1. Install [Ollama](https://ollama.com).
2. In a terminal: `ollama pull llama3.2:3b`
3. Right-click the pet → **AI roasts**, or **Settings → AI roasts**.

You can also use Claude in the cloud with your own Anthropic API key. It's off by default, and even then only a one-line summary like "YouTube 47 min, VS Code 12 min, 1:10 AM" is sent.

---

## Updates

The installed app checks GitHub Releases every few hours (turn it off in **Settings → General → Check for updates**). Only the "is there a newer version?" request is made, nothing about you is sent.

- **Windows:** the update downloads in the background and installs the next time Roast Pet restarts (or click **Restart to update** in the tray menu).
- **macOS:** unsigned apps can't replace themselves, so the pet tells you, and **Download v…** in the menu bar menu opens the download page. Install it like the first time.

---

## Using it

- **Tray / menu bar icon:** show or hide the pet, snooze it for an hour, today's Roast Report, settings, check for updates, quit.
- **The pet:** drag it anywhere. Click it, double-click it, triple-click it (it fights back). Shake it while dragging. Right-click it for personality and AI options.
- **Do not disturb:** the pet hides during fullscreen games, videos and presentations, and whatever it wanted to say waits.
- **Settings:** personality (savage, wholesome, desi mom, gym bro, professor), mode, quiet hours, reminders, which apps count as productive, privacy blocklist, and what the pet knows about you (with a delete-everything button).
- **Your data** lives in `%APPDATA%\Roast Pet` (Windows) or `~/Library/Application Support/Roast Pet` (macOS). Logs (errors only, no activity) are in its `logs` folder; Settings → Privacy has buttons to open both.

---

## Building from source

Needs [Node.js](https://nodejs.org) 22.12 or newer and git. **On Windows** you also need the C++ build tools, because get-windows compiles its small Windows helper when it's installed: install [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with the **Desktop development with C++** workload, and Python 3. On macOS nothing extra is needed.

```sh
git clone https://github.com/whoami-harshal/roast-pet.git
cd roast-pet
npm install
npm run dev          # run with hot reload
npm run typecheck    # type-check everything
```

Newer npm versions don't run packages' install scripts until you allow them. If `npm install` warns about get-windows, allow it and run its build:

```sh
npm install-scripts approve get-windows
npm rebuild get-windows
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Run the app in development mode (dev-only test items in the pet's right-click menu) |
| `npm run build` | Production build into `out/` |
| `npm run dist:win` | Windows installer → `release/<version>/Roast-Pet-Setup.exe` (run on Windows) |
| `npm run dist:mac` | macOS dmg + zip for Apple Silicon and Intel → `release/<version>/` (run on a Mac) |
| `npm run icon` | Redraw `resources/icon.png/.ico/.icns` from the pet's own drawing code |

better-sqlite3 ships ready-made binaries for every platform; get-windows ships its macOS helper ready-made and compiles the Windows one during `npm install` (see above). Packaging itself compiles nothing.

### Building the Mac version

Mac apps have to be built on macOS. You have two options:

**A. GitHub Actions (no Mac needed to build).** Push the project to GitHub. The included workflow (`.github/workflows/release.yml`) builds Windows *and* macOS on GitHub's machines whenever you push a version tag:

```sh
npm version patch        # 0.1.0 -> 0.1.1, makes a commit and a v0.1.1 tag
git push --follow-tags
```

After ~10 minutes the release appears on the Releases page with the `.exe`, both `.dmg`s and the update files. GitHub's macOS machines are free for public repositories. Private repositories get a monthly allowance, and macOS minutes count 10×. You still need a Mac (yours, a friend's or a rented cloud Mac) to *test* the Mac version.

**B. On any Mac** (macOS 12+, Apple Silicon or Intel):

1. Install Node.js 22+ (from nodejs.org or `brew install node`) and git (`xcode-select --install` installs it).
2. `git clone …`, `cd roast-pet`, `npm install`
3. `npm run dist:mac`
4. The dmgs are in `release/<version>/`.

The build is ad-hoc signed, which is enough to run on Apple Silicon. To get rid of the "unidentified developer" warning for everyone, you need an [Apple Developer account](https://developer.apple.com/programs/) ($99/year). Then remove `identity: '-'` from `electron-builder.yml`, set `CSC_LINK`/`CSC_KEY_PASSWORD` to your Developer ID certificate, and add notarization (`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`). Signed Mac builds can also auto-update like Windows does.

### Publishing a release by hand

The workflow above is the easy way. To publish from your own machine instead:

1. Create a GitHub token with `repo` access and set it: `$env:GH_TOKEN = "..."` (PowerShell) or `export GH_TOKEN=...` (macOS).
2. Bump `version` in `package.json`.
3. Windows: `npm run release:win`. Mac: `npm run release:mac`. Both upload into the same draft `v<version>` release.
4. On GitHub, open the draft release and click **Publish release**. Installed apps only see published releases.

The repository is set in `electron-builder.yml` under `publish` (owner `whoami-harshal`, repo `roast-pet`). Change it there and in `src/main/updater.ts` (`RELEASES_URL`) if yours is different.

---

## Privacy, in one place

- Stored locally: day, app or site name, category, seconds. Kept 30 days.
- Never stored: window titles, URLs, keystrokes, screenshots.
- Never recorded at all: banking, password managers, private/incognito windows, messaging apps (editable blocklist).
- Leaves your computer only if you turn it on: the one-line summary for Claude AI roasts, and the update check (a plain request to GitHub).
- Pet and user names are never sent anywhere.
