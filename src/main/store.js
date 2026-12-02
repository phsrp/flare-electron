// Tiny JSON persistence layer living in Electron's userData folder.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const cache = new Map();
const timers = new Map();

function dir() {
  const d = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function file(name) {
  return path.join(dir(), name + '.json');
}

function load(name, fallback) {
  if (cache.has(name)) return cache.get(name);
  let value = fallback;
  try {
    value = JSON.parse(fs.readFileSync(file(name), 'utf8'));
    if (fallback && typeof fallback === 'object' && !Array.isArray(fallback)) {
      value = { ...fallback, ...value };
    }
  } catch {
    value = structuredClone(fallback);
  }
  cache.set(name, value);
  return value;
}

function save(name, value) {
  cache.set(name, value);
  clearTimeout(timers.get(name));
  timers.set(
    name,
    setTimeout(() => {
      try {
        const tmp = file(name) + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
        fs.renameSync(tmp, file(name));
      } catch (e) {
        console.error('store save failed', name, e);
      }
    }, 150)
  );
  return value;
}

function flush() {
  for (const [name, t] of timers) {
    clearTimeout(t);
    try {
      fs.writeFileSync(file(name), JSON.stringify(cache.get(name), null, 2));
    } catch {}
  }
  timers.clear();
}

module.exports = { load, save, flush, dir };
