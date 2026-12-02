// Clipboard history: watches the system clipboard and keeps text, links, colors, files and images.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { clipboard, nativeImage, app } = require('electron');
const store = require('./store');
const native = require('./native');

let history = store.load('clipboard', []);
let lastHash = '';
let paused = false;
let timer = null;
let getSettings = () => ({});
let onChange = () => {};

const imgDir = () => {
  const d = path.join(app.getPath('userData'), 'clipboard-images');
  fs.mkdirSync(d, { recursive: true });
  return d;
};

const hash = (s) => crypto.createHash('sha1').update(s).digest('hex');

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

function poll() {
  if (paused) return;
  const s = getSettings();
  if (s.clipboardEnabled === false) return;
  try {
    const formats = clipboard.availableFormats();
    if (formats.some((f) => f.includes('image'))) {
      const img = clipboard.readImage();
      if (!img.isEmpty()) {
        const png = img.toPNG();
        const h = hash(png);
        if (h === lastHash) return;
        lastHash = h;
        const file = path.join(imgDir(), h + '.png');
        if (!fs.existsSync(file)) fs.writeFileSync(file, png);
        const size = img.getSize();
        const thumb = img.resize({ width: Math.min(size.width, 360) }).toDataURL();
        add({ hash: h, type: 'image', image: file, thumb, width: size.width, height: size.height, source: sourceApp() });
        return;
      }
    }
    const text = clipboard.readText();
    if (!text || !text.trim()) return;
    const h = hash(text);
    if (h === lastHash) return;
    lastHash = h;
    const ignore = (s.clipboardIgnoreApps || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
    const src = sourceApp();
    if (src && ignore.includes(src.toLowerCase())) return;
    let type = classify(text);
    let files = null;
    if (formats.includes('text/uri-list') || /^[a-z]:\\[^\n]+$/i.test(text.trim())) {
      if (fs.existsSync(text.trim())) {
        type = 'file';
        files = [text.trim()];
      }
    }
    add({ hash: h, type, text: text.slice(0, 200000), files, source: src });
  } catch (e) {
    // clipboard can be locked by other apps; try again next tick
  }
}

function start(settingsGetter, changed) {
  getSettings = settingsGetter;
  onChange = changed || (() => {});
  try {
    const t = clipboard.readText();
    if (t) lastHash = hash(t);
  } catch {}
  timer = setInterval(poll, 600);
}

// Write an entry to the clipboard without recording it again.
function write(item, plain = false) {
  paused = true;
  try {
    if (item.type === 'image') {
      clipboard.writeImage(nativeImage.createFromPath(item.image));
      lastHash = item.hash;
    } else {
      clipboard.writeText(plain ? item.text.replace(/\r?\n/g, '\n') : item.text);
      lastHash = hash(clipboard.readText());
    }
  } finally {
    setTimeout(() => (paused = false), 300);
  }
}

// Temporarily set the clipboard, run fn, then restore what was there.
async function withTemporary(text, fn, restoreDelay = 400) {
  paused = true;
  const prevText = clipboard.readText();
  const prevImg = clipboard.readImage();
  clipboard.writeText(text);
  try {
    await fn();
  } finally {
    setTimeout(() => {
      if (!prevImg.isEmpty() && !prevText) clipboard.writeImage(prevImg);
      else clipboard.writeText(prevText || '');
      lastHash = hash(clipboard.readText() || '');
      paused = false;
    }, restoreDelay);
  }
}

module.exports = {
  start,
  write,
  withTemporary,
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
