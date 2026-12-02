// Clipboard history: watches the system clipboard and keeps text, links, colors, files and images.
// Electron 45's clipboard is async and W3C-style (read/write/readText/writeText). It can read images
// and file lists on Windows but can't write images, so images and files are written via PowerShell.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { fileURLToPath } = require('url');
const { clipboard, nativeImage, app } = require('electron');
const store = require('./store');
const native = require('./native');

let history = store.load('clipboard', []);
let lastHash = '';
let lastSeq = -1;
let paused = false;
let polling = false;
let timer = null;
let getSettings = () => ({});
let onChange = () => {};

const imgDir = () => {
  const d = path.join(app.getPath('userData'), 'clipboard-images');
  fs.mkdirSync(d, { recursive: true });
  return d;
};

const hash = (s) => crypto.createHash('sha1').update(s).digest('hex');

// ---- low-level clipboard access ----
const readText = () => clipboard.readText().catch(() => '');

function parseUriList(s) {
  return s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => /^file:/i.test(l))
    .map((l) => {
      try {
        return fileURLToPath(l);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

// What's on the clipboard now: { text?, png? (Buffer), files? (paths) }.
async function snapshot() {
  try {
    const [it] = await clipboard.read();
    if (!it) return {};
    const get = (t) => (it.types.includes(t) ? it.getType(t) : null);
    const out = {};
    const txt = await get('text/plain');
    if (txt) out.text = await txt.text();
    const png = await get('image/png');
    if (png) out.png = Buffer.from(await png.arrayBuffer());
    const uri = await get('text/uri-list');
    if (uri) {
      const files = parseUriList(await uri.text());
      if (files.length) out.files = files;
    }
    return out;
  } catch {
    return {};
  }
}
const snapHash = (snap) => (snap.files ? hash(snap.files.join('\n')) : snap.text ? hash(snap.text) : snap.png ? hash(snap.png) : hash(''));

const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;
const ps = (script) =>
  new Promise((resolve) => execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { windowsHide: true }, (e) => resolve(!e)));
const writeImageFile = (file) =>
  ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $i = [System.Drawing.Image]::FromFile(${psQuote(file)}); [System.Windows.Forms.Clipboard]::SetImage($i); $i.Dispose()`);
const writeFiles = (files) => ps(`Set-Clipboard -LiteralPath ${files.map(psQuote).join(',')}`);

// Put a snapshot back (used after Flare borrows the clipboard to paste or copy).
async function restore(snap) {
  try {
    if (snap.files) await writeFiles(snap.files);
    else if (snap.png && !snap.text) {
      const f = path.join(os.tmpdir(), 'flare-clipboard-restore.png');
      fs.writeFileSync(f, snap.png);
      await writeImageFile(f);
    } else await clipboard.writeText(snap.text || '');
  } catch {}
  lastHash = snapHash(snap);
}

function classify(text) {
  const t = text.trim();
  if (/^https?:\/\/\S+$/i.test(t)) return 'link';
  if (/^(#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([^)]*\)|hsla?\([^)]*\))$/i.test(t)) return 'color';
  return 'text';
}

function sourceApp() {
  try {
    const hwnd = native.foreground();
    if (!hwnd) return null;
    const { path: p } = native.processPath(hwnd);
    return p ? path.basename(p, '.exe') : null;
  } catch {
    return null;
  }
}

function persist() {
  const s = getSettings();
  const max = s.clipboardMax || 500;
  const days = s.clipboardDays || 30;
  const cutoff = Date.now() - days * 864e5;
  const keep = [];
  for (const item of history) {
    if (item.pinned || (keep.length < max && item.time >= cutoff)) keep.push(item);
    else if (item.image) fs.rm(item.image, () => {});
  }
  history = keep;
  store.save('clipboard', history);
  onChange();
}

function add(entry) {
  const existing = history.findIndex((h) => h.hash === entry.hash);
  if (existing >= 0) {
    const [old] = history.splice(existing, 1);
    old.time = Date.now();
    old.count = (old.count || 1) + 1;
    history.unshift(old);
  } else {
    history.unshift({ id: entry.hash.slice(0, 12) + Date.now().toString(36), time: Date.now(), count: 1, ...entry });
  }
  persist();
}

async function poll() {
  if (paused || polling) return;
  const s = getSettings();
  if (s.clipboardEnabled === false) return;
  const seq = native.clipboardSeq();
  if (seq && seq === lastSeq) return; // nothing new was copied
  polling = true;
  try {
    const snap = await snapshot();
    if (paused) return; // Flare itself is using the clipboard; look again afterwards
    lastSeq = seq;
    const src = sourceApp();
    const ignore = (s.clipboardIgnoreApps || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
    if (snap.files) {
      const h = snapHash(snap);
      if (h === lastHash) return;
      lastHash = h;
      if (src && ignore.includes(src.toLowerCase())) return;
      add({ hash: h, type: 'file', text: snap.files.join('\n'), files: snap.files, source: src });
    } else if (snap.png && !(snap.text && snap.text.trim())) {
      const h = hash(snap.png);
      if (h === lastHash) return;
      lastHash = h;
      if (src && ignore.includes(src.toLowerCase())) return;
      const img = nativeImage.createFromBuffer(snap.png);
      if (img.isEmpty()) return;
      const file = path.join(imgDir(), h + '.png');
      if (!fs.existsSync(file)) fs.writeFileSync(file, snap.png);
      const size = img.getSize();
      const thumb = img.resize({ width: Math.min(size.width, 360) }).toDataURL();
      add({ hash: h, type: 'image', image: file, thumb, width: size.width, height: size.height, source: src });
    } else {
      const text = snap.text;
      if (!text || !text.trim()) return;
      const h = hash(text);
      if (h === lastHash) return;
      lastHash = h;
      if (src && ignore.includes(src.toLowerCase())) return;
      let type = classify(text);
      let files = null;
      if (/^[a-z]:\\[^\n]+$/i.test(text.trim()) && fs.existsSync(text.trim())) {
        type = 'file';
        files = [text.trim()];
      }
      add({ hash: h, type, text: text.slice(0, 200000), files, source: src });
    }
  } catch (e) {
    // clipboard can be locked by other apps; try again next tick
  } finally {
    polling = false;
  }
}

async function start(settingsGetter, changed) {
  getSettings = settingsGetter;
  onChange = changed || (() => {});
  lastSeq = native.clipboardSeq();
  lastHash = snapHash(await snapshot());
  timer = setInterval(poll, 500);
}

// Write an entry to the clipboard without recording it again.
async function write(item, plain = false) {
  paused = true;
  try {
    if (item.type === 'image') {
      await writeImageFile(item.image);
      lastHash = item.hash;
    } else if (item.type === 'file' && item.files?.length && item.files.every((f) => fs.existsSync(f))) {
      await writeFiles(item.files);
      lastHash = item.hash;
    } else {
      const text = plain ? item.text.replace(/\r?\n/g, '\n') : item.text;
      await clipboard.writeText(text);
      lastHash = hash(text);
    }
  } finally {
    setTimeout(() => (paused = false), 300);
  }
}

// Temporarily set the clipboard, run fn (usually a Ctrl+V), then restore what was there.
async function withTemporary(text, fn, restoreDelay = 400) {
  paused = true;
  const prev = await snapshot();
  await clipboard.writeText(text);
  try {
    await fn();
  } finally {
    setTimeout(async () => {
      await restore(prev);
      paused = false;
    }, restoreDelay);
  }
}

module.exports = {
  start,
  write,
  withTemporary,
  snapshot,
  restore,
  readText,
  list: () => history,
  get: (id) => history.find((h) => h.id === id),
  remove(id) {
    const i = history.findIndex((h) => h.id === id);
    if (i >= 0) {
      const [it] = history.splice(i, 1);
      if (it.image) fs.rm(it.image, () => {});
      persist();
    }
  },
  pin(id) {
    const it = history.find((h) => h.id === id);
    if (it) it.pinned = !it.pinned;
    persist();
  },
  clear() {
    for (const it of history) if (it.image && !it.pinned) fs.rm(it.image, () => {});
    history = history.filter((h) => h.pinned);
    persist();
  },
  setPaused: (v) => (paused = v),
};
