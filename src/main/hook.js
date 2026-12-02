// Shared global keyboard/mouse hook (uiohook runs its own thread; listening only, never blocking).
let mod = null;
let started = false;

function get() {
  if (mod) return mod;
  try {
    mod = require('uiohook-napi');
  } catch (e) {
    console.warn('[hook] uiohook unavailable:', e.message);
    mod = null;
  }
  return mod;
}

function start() {
  const m = get();
  if (!m || started) return !!m;
  try {
    m.uIOhook.start();
    started = true;
  } catch (e) {
    console.warn('[hook] could not start', e);
    return false;
  }
  return true;
}

function stop() {
  if (mod && started) {
    try {
      mod.uIOhook.stop();
    } catch {}
    started = false;
  }
}

module.exports = { get, start, stop };
