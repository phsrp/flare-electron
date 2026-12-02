# Flare ⚡

A free, Raycast-style launcher for **Windows**, with **Claude** and **Gemini** AI built in. You bring your own API keys; there's no subscription.

## Getting started

```powershell
npm install
npm start
```

Then **tap the Windows key** to open Flare. On first launch a Welcome screen appears. Press **Enter** to add your AI keys, or **Ctrl+T** for the in-app Feature Tour.

> Note: npm 11 may block install scripts. If `npm start` says Electron failed to install, run `node node_modules/electron/install.js` once.

To build an installer: `npm run dist` (output goes to `dist/`).

---

## Feature tour

### The basics

| What | How |
|---|---|
| **Open Flare** | Tap **Win**. If you turn the Windows key off in Settings → General, **Alt+Space** (or a hotkey you choose) opens Flare instead. While the Windows key is on, Alt+Space is left free for other apps. |
| **Search** | Type part of any app or command name. Fuzzy matching means `vsc` finds *Visual Studio Code*. Things you use often rank higher. |
| **Open things** | A single click (or **Enter**) opens the item. |
| **Action panel** | **Ctrl+K** on any item lists everything you can do with it. **Enter** runs the first action, **Ctrl+Enter** the second. |
| **Go back / close** | **Esc**. Backspace on an empty search bar also goes back. |
| **Favorites** | Ctrl+K → *Add to Favorites* (**Ctrl+Shift+F**) pins a command to the top of root search. Drag favorites to reorder them, or use Ctrl+K → *Move Up / Move Down*. |
| **Aliases** | Ctrl+K → *Set Alias*, e.g. `cb` for Clipboard History. |
| **Hotkeys** | Ctrl+K → *Set Hotkey* lets you run any command from anywhere, e.g. **Ctrl+Alt+G** for grammar fixing. |
| **Open URLs** | Type `github.com` and press Enter. |
| **Fallbacks** | When you type something, the bottom section offers Ask AI · Search Google · Search Files · Start AI Chat · Search Clipboard. |

### Calculator

Type math straight into the search bar:

- `2^10 / 4`, `sqrt(144)`, `15% of 80`, `(3 + 4) * 2`
- Units: `5 km to miles`, `72 degF to degC`, `3 cups to ml`, `1 GB to MB`
- Currency, with live exchange rates: `100 usd to eur`, `$50 in GBP`

Enter copies the answer.

### AI (Claude and Gemini)

| Feature | What it does |
|---|---|
| **Quick AI** | Type a question in root search and press **Tab**. The answer streams in place. Type a follow-up and press Enter, or press **Ctrl+J** to continue in a full chat. |
| **AI Chat** | Full chat with saved history (**Ctrl+P**). Switch models anytime from the top-right dropdown. **Ctrl+Shift+I** attaches the last image you copied (screenshots work). **Ctrl+Shift+T** attaches clipboard text. **Ctrl+Shift+W** toggles web search. **↑** recalls your last message. |
| **AI Commands** | Select text in *any* app, open Flare, then run a command. Fix Spelling and Grammar replaces your selection automatically. Others: Improve Writing · Make Shorter/Longer · Professional / Friendly tone · Summarize · Explain Simply · Explain Code · Find Bugs · Add Code Comments · Action Items · Translate · Write a Reply · Tweet · Regex Generator. |
| **Custom AI Commands** | Write your own prompt with `{selection}` where the selected text goes. Choose a model and whether the result replaces the selection. |
| **Translate** | Translates any text into any language. |
| **MCP servers** | Give Claude tools like Raycast's MCP support: files, GitHub, browsers, databases. Add servers in **Settings → AI → MCP Servers** using the Claude Desktop JSON format, then type **@name** in AI Chat or Quick AI. Tools that only read run on their own; anything that could change something asks you first. Claude models only. |

Set keys in **Settings → AI**. Keys are encrypted with Windows' data protection and sent only to Anthropic or Google.

- **Claude:** console.anthropic.com → API Keys
- **Gemini:** aistudio.google.com → Get API key

*Refresh models* lists every model your keys can use. Other AI settings: effort level, default web search, and custom instructions. Environment variables `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` also work.

### Productivity

| Feature | What it does |
|---|---|
| **Clipboard History** (**Ctrl+Shift+V**) | Also opens with **Win+V** (replacing Windows' clipboard history). Saves everything you copy: text, images, links, colors and files. Enter pastes into the app you were using. **Ctrl+Shift+P** pins, **Ctrl+X** deletes, **Ctrl+S** saves as a snippet. Filter by type from the dropdown. Copies from password managers are ignored. |
| **Snippets** | Saved text with a keyword. Type `;sig`, `;date` or `;shrug` in any app and it expands automatically. Placeholders: `{date}` `{time}` `{datetime}` `{day}` `{clipboard}` `{uuid}` `{random:1-100}` `{cursor}`. |
| **Quicklinks** | Links with a `{query}` slot. Google, YouTube, GitHub, Wikipedia, Maps, Translate, Reddit, Stack Overflow, MDN, npm, Amazon and Gmail come pre-made. Folders work too. |
| **File Search** | Searches Desktop, Documents, Downloads, Pictures, Videos and Music, plus extra folders you add. Shows previews and file details. Type `C:\` to browse a path. |
| **Emoji & Symbols** | Search 1,800+ emoji by name or tag, plus text symbols (→ ✓ ° ™ ¯\\\_(ツ)\_/¯). Recently used emoji appear first. |
| **Floating Notes** | An always-on-top notes window with Markdown preview. Supports multiple notes and saves automatically. Use *Search Notes* to find them. |
| **Dictation** | Hold **Ctrl+Win** and talk, or press **Win+H** to start and stop; **Esc** cancels. Whisper runs on your PC (whisper.cpp, downloaded once from Settings → Dictation), then Claude removes filler words, applies self-corrections ("5, no wait, 6") and fixes punctuation. The text is typed into whatever app you're using. Add names to the Dictionary so they're spelled right. |
| **Color Picker** | Pick any pixel on screen using a magnifier; the HEX code is copied. *Color History* gives HEX / RGB / HSL formats. |

### Windows and system

| Feature | What it does |
|---|---|
| **Window Management** | Left/right/top/bottom half, quarters, thirds, two-thirds, fourths, center, maximize, almost maximize, maximize height/width, make larger/smaller, move to an edge, next/previous display, restore, minimize, close. Default hotkeys: **Ctrl+Alt+←/→** (halves), **Ctrl+Alt+Enter** (maximize), **Ctrl+Alt+C** (center). |
| **Switch Windows** | A searchable Alt+Tab. **Ctrl+W** closes the selected window. |
| **Kill Process** | Lists running apps by memory use and lets you force-quit frozen ones. |
| **System Commands** | Lock · Sleep · Hibernate · Restart · Shut Down · Log Out · Empty / Open Recycle Bin · Open Start Menu · Toggle Dark Mode · Toggle Hidden Files · Mute / Volume · Play-Pause / Next / Previous track · Show Desktop · Turn Off Display · Screen Saver · Task Manager · Flush DNS · Show IP Address |
| **Search Windows Settings** | Jumps to 50+ Settings pages and admin tools: Wi-Fi, Bluetooth, Display, Startup Apps, Device Manager, Environment Variables, and more. |
| **Browser Bookmarks** | Searches Chrome, Edge, Brave, Vivaldi, Opera and Arc bookmarks. |

### Power users

- **Script Commands.** Drop a `.ps1`, `.js`, `.py`, `.bat` or `.cmd` file in the scripts folder and add Raycast-style comments (`@raycast.title`, `@raycast.mode`, `@raycast.argument1`, …). It becomes a command. Two examples are included. *Create Script Command* scaffolds a new one. JavaScript scripts run on Flare's built-in Node.
- **Utilities.** Generate UUID · Generate Password · Lorem Ipsum · **Confetti** 🎉
- **Settings** (**Ctrl+,**):
  - **General:** hotkeys, the Win-key, Win+V and Win+H toggles, theme (Dark, Light, or Rosé Pine / Moon / Dawn), **Liquid Glass** (a frosted see-through window), accent color, launch at login, pop-to-root timing.
  - **AI:** keys, models, effort level and MCP servers.
  - **Dictation:** set up Whisper, speech model, language, Claude cleanup and the dictionary.
  - **Clipboard:** retention and ignored apps.
  - **Extensions:** enable or disable, alias, or set a hotkey for *every* command.
  - **Advanced:** search folders, scripts folder, re-index, and export/import of a settings backup.

### The Windows key

Tapping **Win** on its own opens Flare instead of Start. Win combinations such as Win+E, Win+L, Win+Tab and Win+D still work. For the real Start menu, press **Ctrl+Esc** or run the *Open Start Menu* command. You can turn this off in Settings → General; Alt+Space then opens Flare instead.

How it works: when Win goes down, Flare injects an unassigned key (VK 0xE8). Windows then treats the press as a combination and doesn't open Start. If Win comes back up with nothing else pressed, Flare opens.

Win+V and Win+H work the same way: a low-level keyboard hook swallows the key while Win is held and runs Flare's version instead. When Flare isn't running, Windows' own versions work as usual.

---

## How it's built

- **Electron** app with plain JavaScript and no build step.
- `src/main/`: main process. Covers app indexing, file index, clipboard watcher, snippet expansion, the Win-key hook, AI streaming, window management and system commands.
- `src/renderer/`: the launcher UI. `core.js` contains the view framework (list, grid, detail, form, action panel, keyboard handling). Features live in `views/`.
- Win32 calls go through **koffi**, a prebuilt FFI with no compiler needed. Global keyboard events come from **uiohook-napi**.
- AI uses the official **@anthropic-ai/sdk** and **@google/genai** SDKs, streaming in the main process. Keys never reach the UI process unencrypted on disk.
- Data lives in `%APPDATA%\flare\data` (JSON files) and is never stored in this repo.

Dev helpers:

```powershell
npm run dev                                   # keeps the window open on blur, logs renderer errors
$env:FLARE_DEBUG=1; npm start                 # logs Win-key hook events
$env:FLARE_SMOKE="C:\temp\smoke"; npm start   # screenshots every main view, then quits
$env:FLARE_FILM="C:\temp\film"; npm start     # films the launcher opening at ~60fps, frame by frame
$env:FLARE_FILM_LIVE=1                        # ...add this to film your next 3 real opens instead
```

Why the launcher never really hides: Windows fades a window in every time it's shown. So after startup the launcher stays "shown" but parked, meaning fully transparent and click-through, and opening it just makes it visible in one frame.

## Not included (vs. Raycast)

- **Raycast Store extensions.** They're macOS/React-specific. Script Commands and AI Commands cover most of the same ground.
- **Calendar / My Schedule** and **cloud sync.** These need account integrations.
