const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const {
  app, BrowserWindow, globalShortcut, ipcMain, screen, Tray, Menu, nativeImage, shell,
  clipboard, safeStorage, desktopCapturer, nativeTheme, Notification, dialog,
} = require('electron');

const store = require('./store');
const native = require('./native');
const apps = require('./apps');
const files = require('./files');
const clip = require('./clipboard');
const snippets = require('./snippets');
const winkey = require('./winkey');
const winshortcuts = require('./winshortcuts');
const dictation = require('./dictation');
const ai = require('./ai');
const mcp = require('./mcp');
const { createUpdater } = require('./updater');
const scripts = require('./scripts');
const system = require('./system');
const defaults = require('./defaults');
const { png } = require('./icon');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

app.setAppUserModelId('com.phsrp.flare'); // matches the installer's appId so notification clicks work
const DEV = process.argv.includes('--dev');
const RENDERER = path.join(__dirname, '..', 'renderer');
const PRELOAD = path.join(__dirname, '..', 'preload.js');

let launcher, notesWin, pickerWin, hudWin, confettiWin, pillWin, tray;
let prevHwnd = 0;
let pinnedOpen = false;

// ---------------- settings (API keys encrypted at rest) ----------------
const SECRET_KEYS = ['anthropicKey', 'geminiKey', 'mcpServers']; // MCP configs often hold tokens in env

function encrypt(v) {
  if (!v || !safeStorage.isEncryptionAvailable()) return v;
  return 'enc:' + safeStorage.encryptString(v).toString('base64');
}
function decrypt(v) {
  if (typeof v !== 'string' || !v.startsWith('enc:')) return v;
  try {
    return safeStorage.decryptString(Buffer.from(v.slice(4), 'base64'));
  } catch {
    return '';
  }
}

let settingsCache = null;
function getSettings() {
  if (settingsCache) return settingsCache;
  const raw = store.load('settings', defaults.SETTINGS);
  const s = { ...defaults.SETTINGS, ...raw, hotkeys: { ...raw.hotkeys } };
  for (const k of SECRET_KEYS) s[k] = decrypt(s[k]);
  // Environment variables work as a fallback for keys.
  if (!s.anthropicKey && process.env.ANTHROPIC_API_KEY) s.anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!s.geminiKey && (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)) s.geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  settingsCache = s;
  return s;
}

function setSettings(patch) {
  const next = { ...getSettings(), ...patch };
  settingsCache = next;
  const toSave = { ...next };
  for (const k of SECRET_KEYS) toSave[k] = encrypt(next[k]);
  store.save('settings', toSave);
  if ('hotkey' in patch || 'hotkeys' in patch || 'winKeyOpens' in patch) registerHotkeys();
  if ('launchAtLogin' in patch) app.setLoginItemSettings({ openAtLogin: !!next.launchAtLogin });
  if ('snippetExpansion' in patch) snippets.setEnabled(!!next.snippetExpansion);
  if ('winKeyOpens' in patch) winkey.setEnabled(!!next.winKeyOpens);
  if ('winVClipboard' in patch || 'winHDictation' in patch) applyWinShortcuts();
  if ('theme' in patch) {
    nativeTheme.themeSource = themeMode(next.theme);
    if (isGlass() && launcher && !launcher.isDestroyed()) native.borderColor(ownHwnd(launcher), themeFrame(next.theme));
  }
  if ('glass' in patch) setTimeout(rebuildLauncher, 50);
  if ('fileRoots' in patch) files.index(next.fileRoots);
  if ('mcpServers' in patch) applyMcpConfig();
  broadcast('settings-changed', publicSettings());
  return publicSettings();
}

// Named themes (Rosé Pine) map onto Windows' dark/light mode for native parts and the other windows.
// Glass windows get their outer edge from Windows, so named themes color it to match.
const themeFrame = (t) => ({ rosepine: '#ebbcba', 'rosepine-moon': '#ea9a97', 'rosepine-dawn': '#d7827e' })[t] || null;
const themeMode = (t) => ({ rosepine: 'dark', 'rosepine-moon': 'dark', 'rosepine-dawn': 'light' })[t] || t || 'system';

function publicSettings() {
  const s = getSettings();
  return { ...s, hasAnthropic: !!s.anthropicKey, hasGemini: !!s.geminiKey };
}

// ---------------- windows ----------------
function broadcast(event, payload) {
  for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(event, payload);
}

const SIZE = { width: 780, height: 500 };
// Liquid Glass: an opaque window with Windows' acrylic backdrop, native rounded corners and shadow.
// It has no transparent margin, so it is 12px smaller on each side than the normal window.
const GLASS_INSET = 12;
const isGlass = () => !!getSettings().glass;
const launcherSize = () => (isGlass() ? { width: SIZE.width - GLASS_INSET * 2, height: SIZE.height - GLASS_INSET * 2 } : SIZE);

function createLauncher() {
  const glass = isGlass();
  launcher = new BrowserWindow({
    ...launcherSize(),
    show: false,
    frame: false,
    transparent: !glass,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    hasShadow: glass,
    type: 'toolbar', // tool window: stays out of Alt+Tab while parked
    backgroundColor: '#00000000',
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  launcher.setAlwaysOnTop(true, 'pop-up-menu');
  native.disableTransitions(ownHwnd(launcher));
  if (glass) {
    launcher.setBackgroundMaterial('acrylic');
    native.roundCorners(ownHwnd(launcher));
    native.borderColor(ownHwnd(launcher), themeFrame(getSettings().theme));
  }
  launcher.loadFile(path.join(RENDERER, 'index.html'));
  // Show it once, parked (invisible), so even the first open skips Windows' fade-in.
  launcher.once('ready-to-show', () => {
    if (launcher.isVisible()) return;
    parked = true;
    launcher.setOpacity(0);
    launcher.setIgnoreMouseEvents(true);
    launcher.showInactive();
  });
  launcher.on('blur', () => {
    if (pinnedOpen || DEV || !isShown()) return;
    // Opened from the Win key, Windows sometimes hands focus back to the previous app a moment later.
    // That isn't you clicking away, so take focus back instead of hiding.
    if (Date.now() - shownAt < 600) {
      setTimeout(() => isShown() && !launcher.isFocused() && native.focus(ownHwnd(launcher)), 20);
      return;
    }
    hideLauncher();
  });
  if (DEV) {
    launcher.webContents.on('console-message', (e) => {
      const { level, message, lineNumber, sourceId } = e;
      if (level === 'warning' || level === 'error' || level >= 2) console.log(`[renderer:${level}] ${message} (${(sourceId || '').split('/').pop()}:${lineNumber})`);
    });
    launcher.webContents.on('preload-error', (_e, p, err) => console.log('[preload-error]', p, err));
  }
  launcher.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  launcher.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
}

// The glass and normal windows are built differently, so switching recreates the launcher and reopens Settings.
function rebuildLauncher() {
  const old = launcher;
  parked = false;
  hiding = false;
  createLauncher();
  launcher.once('ready-to-show', () => showLauncher({ command: 'settings' }));
  if (old && !old.isDestroyed()) old.destroy();
}

const ownHwnd = (w) => Number(w.getNativeWindowHandle().readBigUInt64LE(0));

// Windows fades a window in every time it is shown, so after its first show the launcher is never really
// hidden: "hidden" means parked: fully transparent, click-through, with focus handed back to the previous app.
let parked = false;
let fadeTimer, readyTimer, hiding = false;
const FADE_MS = 110; // open and close fade at the same speed
const isShown = () => !!launcher && launcher.isVisible() && !parked && !hiding;

function park() {
  hiding = false;
  parked = true;
  launcher.setOpacity(0);
  launcher.setIgnoreMouseEvents(true);
  // A real hide would activate the window underneath; do the same.
  if (launcher.isFocused() && !(prevHwnd && native.focus(prevHwnd))) launcher.blur();
}

let shownAt = 0;
let lastCommand = null; // the command the launcher was last opened straight into (for Win+V toggling)
function showLauncher(payload) {
  if (!launcher) return;
  lastCommand = payload?.command || null;
  const fg = native.foreground();
  const own = BrowserWindow.getAllWindows().map(ownHwnd);
  if (fg && !own.includes(fg)) prevHwnd = fg;
  const cursor = screen.getCursorScreenPoint();
  const d = screen.getDisplayNearestPoint(cursor).workArea;
  const size = launcherSize();
  const x = Math.round(d.x + (d.width - size.width) / 2);
  const y = Math.round(d.y + d.height * 0.22) + (isGlass() ? GLASS_INSET : 0);
  const wasShown = isShown();
  if (!wasShown) shownAt = Date.now();
  const midFade = hiding; // reopened while still fading out: fade straight back in, content is still current
  clearInterval(fadeTimer);
  hiding = false;
  if (!wasShown && !midFade) launcher.setOpacity(0); // stay invisible until the fresh view is painted
  parked = false;
  launcher.setIgnoreMouseEvents(false);
  launcher.setBounds({ x, y, ...size });
  if (!launcher.isVisible()) launcher.show();
  launcher.focus();
  // Opened from the keyboard hook (Win key) Windows may refuse focus; force it.
  if (!launcher.isFocused()) native.focus(ownHwnd(launcher));
  launcher.webContents.send('shown', { ...(payload || {}), animate: !wasShown && !midFade });
  if (wasShown) launcher.setOpacity(1);
  else if (midFade) fade(launcher, launcher.getOpacity(), 1, FADE_MS);
  else {
    app.emit('flare-shown');
    // The renderer calls launcher.ready once the fresh view is painted; fall back in case it doesn't.
    clearTimeout(readyTimer);
    readyTimer = setTimeout(reveal, 100);
  }
}

// Fade in once the renderer has painted the fresh view (so the old view never shows).
function reveal() {
  clearTimeout(readyTimer);
  if (launcher && !parked && !hiding && launcher.getOpacity() === 0) fade(launcher, 0, 1, FADE_MS);
}

function fade(win, from, to, ms, done) {
  clearInterval(fadeTimer);
  const start = Date.now();
  win.setOpacity(from);
  fadeTimer = setInterval(() => {
    if (win.isDestroyed()) return clearInterval(fadeTimer);
    const t = Math.min(1, (Date.now() - start) / ms);
    win.setOpacity(from + (to - from) * (1 - Math.pow(1 - t, 3)));
    if (t >= 1) {
      clearInterval(fadeTimer);
      if (done) done();
    }
  }, 8);
}

function hideLauncher(instant = false) {
  if (!launcher || !launcher.isVisible() || parked) return;
  clearTimeout(readyTimer);
  const finish = () => {
    park();
    launcher.webContents.send('hidden');
  };
  if (instant) {
    clearInterval(fadeTimer);
    return finish();
  }
  if (hiding) return;
  hiding = true;
  fade(launcher, launcher.getOpacity(), 0, FADE_MS, finish);
}

function toggleLauncher() {
  if (isShown() && launcher.isFocused()) hideLauncher();
  else showLauncher();
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function returnToPrevious() {
  hideLauncher(true);
  await wait(60);
  if (prevHwnd) native.focus(prevHwnd);
  await wait(90);
}

async function pasteToFront(text) {
  await returnToPrevious();
  await clip.withTemporary(text, async () => {
    await wait(40);
    native.paste();
  });
  return true;
}

// Grab the selected text in the front-most app by simulating Ctrl+C.
async function grabSelection(fromLauncher = true) {
  if (!native.available()) return '';
  const wasVisible = fromLauncher && isShown();
  if (wasVisible) {
    pinnedOpen = true;
    launcher.setOpacity(0);
    launcher.setIgnoreMouseEvents(true);
    await wait(50);
    if (prevHwnd) native.focus(prevHwnd);
    await wait(120);
  }
  clip.setPaused(true);
  const prev = await clip.snapshot();
  const sentinel = '__flare_sel_' + Date.now();
  await clipboard.writeText(sentinel);
  native.copy();
  let text = '';
  for (let i = 0; i < 10; i++) {
    await wait(30);
    const cur = await clip.readText();
    if (cur !== sentinel) {
      text = cur;
      break;
    }
  }
  await clip.restore(prev);
  setTimeout(() => clip.setPaused(false), 300);
  if (wasVisible) {
    launcher.setIgnoreMouseEvents(false);
    launcher.setOpacity(1);
    launcher.focus();
    if (!launcher.isFocused()) native.focus(ownHwnd(launcher));
    pinnedOpen = false;
  }
  return text;
}

function createHud() {
  hudWin = new BrowserWindow({
    width: 420, height: 64, show: false, frame: false, transparent: true, resizable: false, skipTaskbar: true,
    alwaysOnTop: true, focusable: false, hasShadow: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true },
  });
  hudWin.setIgnoreMouseEvents(true);
  hudWin.setAlwaysOnTop(true, 'screen-saver');
  native.disableTransitions(ownHwnd(hudWin));
  hudWin.loadFile(path.join(RENDERER, 'hud.html'));
}

let hudTimer;
function hud(text) {
  if (!hudWin) return;
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  hudWin.setBounds({ x: Math.round(d.x + (d.width - 420) / 2), y: Math.round(d.y + d.height - 120), width: 420, height: 64 });
  hudWin.webContents.send('hud', { text, theme: nativeTheme.shouldUseDarkColors ? 'dark' : 'light' });
  hudWin.showInactive();
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => hudWin.hide(), 1600);
}

function toggleNotes() {
  if (notesWin && !notesWin.isDestroyed()) {
    if (notesWin.isVisible()) notesWin.hide();
    else {
      notesWin.show();
      notesWin.focus();
    }
    return;
  }
  const b = store.load('notes-bounds', null);
  notesWin = new BrowserWindow({
    width: 380, height: 460, minWidth: 260, minHeight: 200, ...(b || {}),
    frame: false, transparent: false, alwaysOnTop: true, skipTaskbar: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1c1c1e' : '#ffffff',
    title: 'Flare Notes',
    webPreferences: { preload: PRELOAD, contextIsolation: true, spellcheck: true },
  });
  notesWin.loadFile(path.join(RENDERER, 'notes.html'));
  const saveBounds = () => store.save('notes-bounds', notesWin.getBounds());
  notesWin.on('moved', saveBounds);
  notesWin.on('resized', saveBounds);
}

async function pickColor() {
  hideLauncher(true);
  await wait(150);
  const point = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(point);
  const { width, height } = display.size;
  const sf = display.scaleFactor;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.round(width * sf), height: Math.round(height * sf) },
  });
  const src = sources.find((s) => s.display_id === String(display.id)) || sources[0];
  if (!src) return hud('Could not capture the screen');
  pickerWin = new BrowserWindow({
    ...display.bounds, frame: false, transparent: false, alwaysOnTop: true, skipTaskbar: true, resizable: false,
    movable: false, fullscreenable: false, enableLargerThanScreen: true, show: false,
    webPreferences: { preload: PRELOAD, contextIsolation: true },
  });
  pickerWin.setAlwaysOnTop(true, 'screen-saver');
  pickerWin.loadFile(path.join(RENDERER, 'picker.html'));
  pickerWin.webContents.once('did-finish-load', () => {
    pickerWin.webContents.send('capture', { image: src.thumbnail.toDataURL(), scale: sf });
    pickerWin.setBounds(display.bounds);
    pickerWin.show();
    pickerWin.focus();
  });
}

function confetti() {
  hideLauncher();
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  if (confettiWin && !confettiWin.isDestroyed()) confettiWin.close();
  confettiWin = new BrowserWindow({
    ...d.bounds, frame: false, transparent: true, alwaysOnTop: true, skipTaskbar: true, focusable: false,
    resizable: false, hasShadow: false, webPreferences: { contextIsolation: true },
  });
  confettiWin.setIgnoreMouseEvents(true);
  confettiWin.setAlwaysOnTop(true, 'screen-saver');
  confettiWin.loadFile(path.join(RENDERER, 'confetti.html'));
  confettiWin.showInactive();
  setTimeout(() => confettiWin && !confettiWin.isDestroyed() && confettiWin.close(), 4500);
}

// ---------------- dictation ----------------
// idle -> recording -> processing -> idle. The pill never takes focus, so the app you were
// typing in stays in front and the text is pasted straight into it.
let dict = { state: 'idle', mode: null, startedAt: 0 };

function createPill() {
  pillWin = new BrowserWindow({
    width: 360, height: 72, show: false, frame: false, transparent: true, resizable: false, skipTaskbar: true,
    alwaysOnTop: true, focusable: false, hasShadow: false, type: 'toolbar',
    webPreferences: { preload: PRELOAD, contextIsolation: true, backgroundThrottling: false },
  });
  pillWin.setAlwaysOnTop(true, 'screen-saver');
  pillWin.setIgnoreMouseEvents(true);
  native.disableTransitions(ownHwnd(pillWin));
  pillWin.loadFile(path.join(RENDERER, 'pill.html'));
}

function placePill() {
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  pillWin.setBounds({ x: Math.round(d.x + (d.width - 360) / 2), y: d.y + d.height - 72 - 24, width: 360, height: 72 });
}

function dictationToggle() {
  if (dict.state === 'recording') dictationStop();
  else if (dict.state === 'idle') dictationStart('toggle');
}

function dictationStart(mode) {
  if (dict.state !== 'idle') return;
  const s = getSettings();
  if (!dictation.status(s.dictationModel).ready) {
    // First use: open the Dictation settings with the one-time download.
    return showLauncher({ command: 'dictation-setup' });
  }
  if (isShown()) hideLauncher(true);
  native.tap(0xe8); // keep Start closed when Win comes back up
  dict = { state: 'recording', mode, startedAt: Date.now() };
  placePill();
  pillWin.showInactive();
  pillWin.webContents.send('dict-start');
  winshortcuts.setEsc(dictationCancel);
}

function dictationStop() {
  if (dict.state !== 'recording') return;
  winshortcuts.setEsc(null);
  // A quick tap of Ctrl+Win is almost always an accident, not speech.
  if (dict.mode === 'hold' && Date.now() - dict.startedAt < 350) return dictationCancel();
  dict.state = 'processing';
  pillWin.webContents.send('dict-stop'); // the pill replies with dictation.audio
}

function dictationCancel() {
  winshortcuts.setEsc(null);
  if (dict.state === 'idle') return;
  dict = { state: 'idle', mode: null, startedAt: 0 };
  pillWin.webContents.send('dict-cancel');
  setTimeout(() => dict.state === 'idle' && pillWin.hide(), 160);
}

function dictationDone(message) {
  dict = { state: 'idle', mode: null, startedAt: 0 };
  pillWin.webContents.send('dict-hide');
  setTimeout(() => dict.state === 'idle' && pillWin.hide(), 160);
  if (message) hud(message);
}

async function dictationAudio(wav) {
  if (dict.state !== 'processing') return;
  if (!wav) return dictationDone("Didn't catch that");
  const s = getSettings();
  try {
    const words = (s.dictationWords || []).filter(Boolean);
    let text = await dictation.transcribe(Buffer.from(wav), { modelName: s.dictationModel, language: s.dictationLanguage, prompt: words.join(', ') });
    if (dict.state !== 'processing') return;
    if (!text) return dictationDone("Didn't catch that");
    let note = null;
    if (s.dictationCleanup !== false && s.anthropicKey) {
      pillWin.webContents.send('dict-state', { text: 'Polishing', busy: true });
      try {
        text = await dictation.cleanup(text, s, ai.complete);
      } catch (e) {
        note = 'Typed without Claude cleanup: ' + e.message;
      }
    }
    if (dict.state !== 'processing') return;
    dictationDone(note);
    await clip.withTemporary(text, async () => {
      await wait(30);
      native.paste();
    });
  } catch (e) {
    dictationDone(e.message);
  }
}

// ---------------- Win+V / Win+H ----------------
function applyWinShortcuts() {
  const s = getSettings();
  const ok = winshortcuts.set(
    {
      // Pressing Win+V again closes it, like Windows' own clipboard panel.
      V: s.winVClipboard !== false ? () => (isShown() && lastCommand === 'clipboard-history' ? hideLauncher() : showLauncher({ command: 'clipboard-history' })) : null,
      H: s.winHDictation !== false ? () => dictationToggle() : null,
      hold: s.dictationHold !== false ? { start: () => dictationStart('hold'), end: () => dictationStop(), cancel: () => dictationCancel() } : null,
    },
    winkey.markCombo
  );
  if (!ok) console.warn('[winshortcuts] keyboard hook unavailable');
}

// ---------------- hotkeys ----------------
const DIRECT = /^(wm:|system:)/;

const winKeyActive = (s = getSettings()) => s.winKeyOpens !== false && winkey.available();

function registerHotkeys() {
  globalShortcut.unregisterAll();
  const s = getSettings();
  const failed = [];
  // While the Windows key opens Flare, the Flare hotkey (Alt+Space) is left free for other apps.
  if (!winKeyActive(s)) {
    try {
      if (!globalShortcut.register(s.hotkey || 'Alt+Space', toggleLauncher)) failed.push(s.hotkey);
    } catch {
      failed.push(s.hotkey);
    }
  }
  for (const [id, acc] of Object.entries(s.hotkeys || {})) {
    if (!acc) continue;
    try {
      const ok = globalShortcut.register(acc, () => runHotkey(id));
      if (!ok) failed.push(acc);
    } catch {
      failed.push(acc);
    }
  }
  if (failed.length) console.warn('Hotkeys not registered (in use by another app?):', failed.join(', '));
  return failed;
}

async function runHotkey(id) {
  if (id.startsWith('wm:')) {
    const fg = native.foreground();
    const msg = system.layout(fg, id.slice(3));
    if (typeof msg === 'string') hud(msg);
    return;
  }
  if (id.startsWith('system:')) {
    const out = await system.commands[id.slice(7)]?.();
    if (typeof out === 'string') hud(out);
    return;
  }
  if (id === 'pick-color') return pickColor();
  if (id === 'floating-notes') return toggleNotes();
  if (id === 'confetti') return confetti();
  let selection;
  if (id.startsWith('ai-cmd:')) {
    prevHwnd = native.foreground();
    selection = await grabSelection(false);
  }
  showLauncher({ command: id, selection });
}

// ---------------- data collections ----------------
function collection(name, fallback) {
  return {
    list: () => store.load(name, fallback),
    save(item) {
      const items = store.load(name, fallback);
      if (!item.id) item.id = name.slice(0, 2) + '-' + crypto.randomUUID().slice(0, 8);
      const i = items.findIndex((x) => x.id === item.id);
      if (i >= 0) items[i] = { ...items[i], ...item };
      else items.unshift(item);
      store.save(name, items);
      return item;
    },
    remove(id) {
      store.save(name, store.load(name, fallback).filter((x) => x.id !== id));
    },
    replace(items) {
      store.save(name, items);
    },
  };
}

const quicklinks = collection('quicklinks', defaults.QUICKLINKS);
const aiCommands = collection('ai-commands', defaults.AI_COMMANDS);
const chats = collection('chats', []);
const notes = collection('notes', [{ id: 'note-1', content: '# Welcome to Floating Notes\n\nJot anything down. Notes save automatically.', updated: Date.now() }]);
const colors = collection('colors', []);

// ---------------- currency ----------------
async function currencyRates() {
  const cached = store.load('currency', null);
  if (cached && Date.now() - cached.time < 12 * 3600e3) return cached;
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    const json = await res.json();
    if (json && json.rates) {
      const data = { time: Date.now(), base: 'USD', rates: json.rates };
      store.save('currency', data);
      return data;
    }
  } catch {}
  return cached;
}

// ---------------- IPC method table ----------------
const methods = {
  'settings.get': () => publicSettings(),
  'settings.set': (patch) => setSettings(patch),
  'settings.export': async () => {
    const { filePath } = await dialog.showSaveDialog(launcher, { defaultPath: 'flare-settings.json' });
    if (!filePath) return false;
    const s = { ...getSettings() };
    for (const k of SECRET_KEYS) delete s[k];
    const data = {
      settings: s, quicklinks: quicklinks.list(), snippets: snippets.list(), aiCommands: aiCommands.list(),
    };
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    return true;
  },
  'settings.import': async () => {
    const { filePaths } = await dialog.showOpenDialog(launcher, { filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!filePaths?.[0]) return false;
    const data = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
    if (data.settings) setSettings(data.settings);
    if (data.quicklinks) quicklinks.replace(data.quicklinks);
    if (data.aiCommands) aiCommands.replace(data.aiCommands);
    if (data.snippets) for (const s of data.snippets) snippets.save(s);
    return true;
  },
  'hotkeys.failed': () => registerHotkeys(),

  'launcher.hide': () => hideLauncher(),
  'launcher.ready': () => reveal(),
  'launcher.pin': (v) => (pinnedOpen = !!v),
  'launcher.paste': (text) => pasteToFront(text),
  'launcher.copy': async (text) => {
    await clipboard.writeText(String(text));
    return true;
  },
  'launcher.hud': (text) => hud(text),
  'launcher.selection': () => grabSelection(true),
  'launcher.quit': () => app.quit(),
  'dictation.status': () => dictation.status(getSettings().dictationModel),
  'dictation.setup': async () => {
    const send = (p) => launcher && !launcher.isDestroyed() && launcher.webContents.send('dictation-progress', p);
    return dictation.setup(getSettings().dictationModel, send);
  },
  'dictation.toggle': async () => {
    if (isShown()) {
      // Started from the launcher: go back to the app you were in, then listen.
      await returnToPrevious();
    }
    dictationToggle();
  },
  'dictation.audio': (wav) => dictationAudio(wav),
  'dictation.error': (msg) => {
    winshortcuts.setEsc(null);
    dictationDone(msg);
  },
  'launcher.relaunch': () => {
    app.relaunch();
    app.quit();
  },

  'apps.list': () => apps.list(),
  'apps.reindex': async () => {
    await apps.index();
    return apps.list();
  },
  'apps.open': (id) => {
    hideLauncher();
    return apps.open(id);
  },
  'apps.openAsAdmin': (id) => {
    hideLauncher();
    return apps.openAsAdmin(id);
  },

  'files.search': (q) => files.search(q),
  'files.status': () => files.status(),
  'files.reindex': () => files.index(getSettings().fileRoots),
  'files.icon': async (p) => {
    try {
      return (await app.getFileIcon(p, { size: 'normal' })).toDataURL();
    } catch {
      return null;
    }
  },
  'files.stat': (p) => files.stat(p),
  'files.preview': (p) => files.preview(p),
  'files.open': (p) => {
    hideLauncher();
    return shell.openPath(p);
  },
  'files.reveal': (p) => {
    hideLauncher();
    shell.showItemInFolder(p);
  },
  'files.trash': (p) => shell.trashItem(p),
  'files.copyFile': (p) => {
    // CF_HDROP-style copy via PowerShell so Explorer can paste the file
    require('child_process').execFile('powershell.exe', ['-NoProfile', '-Command', `Set-Clipboard -LiteralPath '${p.replace(/'/g, "''")}'`], { windowsHide: true });
    return true;
  },

  'shell.openUrl': (url) => {
    hideLauncher();
    return shell.openExternal(url);
  },
  'shell.openPath': (p) => {
    hideLauncher();
    return shell.openPath(p);
  },

  'clipboard.list': () => clip.list(),
  'clipboard.copy': async (id) => {
    const it = clip.get(id);
    if (it) await clip.write(it);
    return !!it;
  },
  'clipboard.paste': async (id, plain) => {
    const it = clip.get(id);
    if (!it) return false;
    await returnToPrevious();
    await clip.write(it, plain);
    await wait(40);
    native.paste();
    return true;
  },
  'clipboard.remove': (id) => clip.remove(id),
  'clipboard.pin': (id) => clip.pin(id),
  'clipboard.clear': () => clip.clear(),

  'snippets.list': () => snippets.list(),
  'snippets.save': (s) => snippets.save(s),
  'snippets.remove': (id) => snippets.remove(id),
  'snippets.render': async (text) => (await snippets.render(text)).text,
  'snippets.paste': async (id) => {
    const s = snippets.list().find((x) => x.id === id);
    if (!s) return false;
    await returnToPrevious();
    await snippets.pasteText(s.text);
    return true;
  },

  'quicklinks.list': () => quicklinks.list(),
  'quicklinks.save': (q) => quicklinks.save(q),
  'quicklinks.remove': (id) => quicklinks.remove(id),

  'aiCommands.list': () => aiCommands.list(),
  'aiCommands.save': (c) => aiCommands.save(c),
  'aiCommands.remove': (id) => aiCommands.remove(id),
  'aiCommands.reset': () => aiCommands.replace(defaults.AI_COMMANDS),

  'chats.list': () => chats.list(),
  'chats.save': (c) => chats.save(c),
  'chats.remove': (id) => chats.remove(id),

  'notes.list': () => notes.list(),
  'notes.save': (n) => {
    const r = notes.save(n);
    broadcast('notes-changed');
    return r;
  },
  'notes.remove': (id) => {
    notes.remove(id);
    broadcast('notes-changed');
  },
  'notes.toggle': () => {
    hideLauncher();
    toggleNotes();
  },
  'notes.open': (id) => {
    hideLauncher();
    store.save('notes-active', id);
    if (!notesWin || notesWin.isDestroyed()) toggleNotes();
    else {
      notesWin.show();
      notesWin.focus();
    }
    broadcast('notes-select', id);
  },
  'notes.active': () => store.load('notes-active', null),
  'notes.setActive': (id) => store.save('notes-active', id),
  'notes.window': (action) => {
    if (!notesWin || notesWin.isDestroyed()) return;
    if (action === 'close') notesWin.hide();
    if (action === 'pin') {
      notesWin.setAlwaysOnTop(!notesWin.isAlwaysOnTop());
      return notesWin.isAlwaysOnTop();
    }
    if (action === 'isPinned') return notesWin.isAlwaysOnTop();
  },

  'colors.list': () => colors.list(),
  'colors.remove': (id) => colors.remove(id),
  'colors.pick': () => pickColor(),
  'colors.picked': (hex) => {
    if (pickerWin && !pickerWin.isDestroyed()) pickerWin.close();
    if (!hex) return;
    if (prevHwnd) native.focus(prevHwnd);
    clipboard.writeText(hex);
    colors.save({ hex, time: Date.now() });
    hud(`Copied ${hex}`);
  },

  'confetti.show': () => confetti(),

  'ai.stream': async (id, opts, sender) => {
    const send = (type, payload) => {
      if (!sender.isDestroyed()) sender.send('ai:' + type, payload);
    };
    let hooks = {};
    try {
      hooks = await mcpHooks(opts, sender, send, id);
    } catch (e) {
      send('chunk', { id, text: `> ⚠️ MCP: ${e.message}\n\n` });
    }
    ai.stream(id, opts, getSettings(), send, hooks);
    return true;
  },
  'ai.approve': (reqId, ok) => {
    const r = approvals.get(reqId);
    approvals.delete(reqId);
    r?.(!!ok);
  },
  'update.get': () => updater.get(),
  'update.check': () => updater.check(),
  'update.install': () => updater.install(),
  'update.open': () => {
    hideLauncher();
    return shell.openExternal(updater.get().url || updater.releasesUrl);
  },
  'mcp.check': () => ({ error: applyMcpConfig(), names: mcp.names() }),
  'mcp.test': () => mcp.test(),
  'ai.cancel': (id) => ai.cancel(id),
  'ai.models': () => ai.models(getSettings()),

  'scripts.list': () => scripts.list(getSettings().scriptsFolder || undefined),
  'scripts.run': async (file, args, mode) => {
    if (mode === 'silent') hideLauncher();
    const res = await scripts.run(file, args);
    if (mode === 'silent' || mode === 'compact') {
      const last = (res.out || res.err).trim().split('\n').pop() || (res.code === 0 ? 'Done' : 'Script failed');
      if (mode === 'compact') hideLauncher();
      hud(last);
    }
    return res;
  },
  'scripts.folder': () => {
    hideLauncher();
    return shell.openPath(scripts.folder(getSettings().scriptsFolder || undefined));
  },
  'scripts.create': (spec) => {
    const file = scripts.create(spec, getSettings().scriptsFolder || undefined);
    shell.openPath(file);
    return file;
  },

  'system.run': async (name) => {
    hideLauncher(true);
    const out = await system.commands[name]?.();
    if (typeof out === 'string') hud(out);
    return out;
  },
  'system.layout': async (name) => {
    hideLauncher(true);
    await wait(60);
    const msg = system.layout(prevHwnd, name);
    if (typeof msg === 'string') hud(msg);
  },
  'system.processes': () => system.processes(),
  'system.kill': (pid) => system.kill(pid),
  'system.bookmarks': () => system.bookmarks(),
  'system.settingsPages': () => system.SETTINGS_PAGES,
  'system.openSetting': (target) => {
    hideLauncher();
    return system.openSetting(target);
  },

  'windows.list': () => native.listWindows([process.pid]),
  'windows.focus': async (hwnd) => {
    hideLauncher(true);
    await wait(40);
    return native.focus(hwnd);
  },
  'windows.close': (hwnd) => native.closeWindow(hwnd),
  'windows.iconFor': async (exe) => {
    try {
      return (await app.getFileIcon(exe, { size: 'normal' })).toDataURL();
    } catch {
      return null;
    }
  },

  'usage.get': () => store.load('usage', {}),
  'usage.bump': (id) => {
    const u = store.load('usage', {});
    const e = u[id] || { count: 0, last: 0 };
    e.count++;
    e.last = Date.now();
    u[id] = e;
    store.save('usage', u);
  },

  'currency.rates': () => currencyRates(),
  'emoji.list': () => {
    // Segoe UI Emoji on Windows 11 covers Emoji 14; newer ones render as empty boxes.
    const data = require('emojibase-data/en/data.json');
    return data
      .filter((e) => e.group !== 2 && e.group !== undefined && Number(e.version) <= 14)
      .map((e) => ({ u: e.emoji, l: e.label, t: (e.tags || []).join(' '), g: e.group }));
  },
  'platform.info': () => ({ koffi: native.available(), version: app.getVersion() }),
};

// ---------------- updates ----------------
// Checks GitHub releases on startup. The installed version downloads in the background; a notification
// says when it's ready (click it, or run "Restart to Update"). Portable/source builds link to the download.
let notifiedVersion = null;
const updater = createUpdater((s) => {
  broadcast('update-state', s);
  if ((s.status === 'ready' || s.status === 'available') && s.version !== notifiedVersion) {
    notifiedVersion = s.version;
    const ready = s.status === 'ready';
    const n = new Notification({
      title: ready ? `Flare ${s.version} is ready` : `Flare ${s.version} is out`,
      body: ready ? 'Click to restart and update now, or it installs the next time Flare quits.' : 'Click to open the download page.',
    });
    n.on('click', () => (ready ? updater.install() : shell.openExternal(s.url || updater.releasesUrl)));
    n.show();
  }
});

// ---------------- MCP ----------------
// @server mentions in the latest user message switch that server's tools on for the request.
const approvals = new Map(); // reqId -> resolve(bool)
function applyMcpConfig() {
  try {
    mcp.configure(mcp.parse(getSettings().mcpServers));
    return null;
  } catch (e) {
    mcp.configure({});
    return e.message;
  }
}

async function mcpHooks(opts, sender, send, id) {
  const names = mcp.names();
  if (!names.length || ai.providerOf(opts.model || getSettings().aiModel || '') !== 'claude') return {};
  const last = [...(opts.messages || [])].reverse().find((m) => m.role === 'user');
  const text = String(last?.content || '');
  const wanted = names.filter((n) => new RegExp(`(^|\\s)@${n.replace(/[-]/g, '\\-')}\\b`, 'i').test(text));
  if (!wanted.length) return {};
  const { tools, errors } = await mcp.toolsFor(wanted);
  if (errors.length) send('chunk', { id, text: `> ⚠️ Couldn't start ${errors.join('; ')}\n\n` });
  return {
    tools,
    callTool: (tool, input) => mcp.call(tool, input),
    approve: (tool, input) =>
      new Promise((resolve) => {
        if (sender.isDestroyed()) return resolve(false);
        const reqId = crypto.randomUUID();
        approvals.set(reqId, resolve);
        sender.send('ai-approval', { reqId, server: tool._server, title: tool._title, input });
      }),
  };
}

ipcMain.handle('call', async (e, method, args) => {
  const fn = methods[method];
  if (!fn) throw new Error('Unknown method ' + method);
  if (method === 'ai.stream') return fn(args[0], args[1], e.sender);
  return fn(...args);
});

// ---------------- tray ----------------
function createTray() {
  const img = nativeImage.createFromBuffer(png(32));
  tray = new Tray(img);
  tray.setToolTip('Flare — ' + (winKeyActive() ? 'tap Win' : getSettings().hotkey || 'Alt+Space'));
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Flare', click: () => showLauncher() },
      { label: 'AI Chat', click: () => showLauncher({ command: 'ai-chat' }) },
      { label: 'Clipboard History', click: () => showLauncher({ command: 'clipboard-history' }) },
      { label: 'Floating Notes', click: () => toggleNotes() },
      { type: 'separator' },
      { label: 'Settings', click: () => showLauncher({ command: 'settings' }) },
      { label: 'Quit Flare', click: () => app.quit() },
    ])
  );
  tray.on('click', () => showLauncher());
}

// ---------------- lifecycle ----------------
app.on('second-instance', () => showLauncher());

app.whenReady().then(async () => {
  const s = getSettings();
  nativeTheme.themeSource = themeMode(s.theme);
  try {
    const iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.png');
    if (!fs.existsSync(iconPath)) {
      fs.mkdirSync(path.dirname(iconPath), { recursive: true });
      fs.writeFileSync(iconPath, png(256));
    }
  } catch {}

  createLauncher();
  createHud();
  createPill();
  createTray();
  const failed = registerHotkeys();

  clip.start(getSettings, () => {
    if (isShown()) launcher.webContents.send('clipboard-changed');
  });
  snippets.startExpansion(s.snippetExpansion !== false);
  winkey.start(s.winKeyOpens !== false, () => setTimeout(toggleLauncher, 10));
  applyWinShortcuts();
  applyMcpConfig();

  apps.index().then(() => broadcast('apps-changed'));
  files.index(s.fileRoots);
  setInterval(() => files.index(getSettings().fileRoots), 15 * 60e3);
  setInterval(() => apps.index().then(() => broadcast('apps-changed')), 30 * 60e3);

  nativeTheme.on('updated', () => broadcast('theme-changed', nativeTheme.shouldUseDarkColors));

  const first = !store.load('welcomed', false);
  launcher.webContents.once('did-finish-load', () => {
    if (first || DEV) {
      store.save('welcomed', true);
      showLauncher({ command: first ? 'welcome' : undefined });
    }
    if (process.env.FLARE_FILM) {
      const live = !!process.env.FLARE_FILM_LIVE;
      if (!live) pinnedOpen = true;
      require('./film')(launcher, () => showLauncher(), (i) => hideLauncher(i), process.env.FLARE_FILM, live).then(() => app.quit(), (e) => (console.log(e), app.quit()));
      return;
    }
    if (process.env.FLARE_SMOKE) {
      pinnedOpen = true;
      require('./smoke')(launcher, () => showLauncher(), process.env.FLARE_SMOKE).then(() => app.quit());
      return;
    }
    setTimeout(() => updater.check(), 3000);
    if (failed.length) {
      new Notification({ title: 'Flare', body: `Couldn't register hotkey(s): ${failed.join(', ')}. Change them in Settings.` }).show();
    }
  });
});

app.on('window-all-closed', (e) => e.preventDefault());
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  snippets.stop();
  mcp.shutdown();
  store.flush();
});
