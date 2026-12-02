// Snippets: saved text with keywords that expand anywhere you type.
const crypto = require('crypto');
const { clipboard } = require('electron');
const store = require('./store');
const native = require('./native');
const clip = require('./clipboard');

let snippets = store.load('snippets', [
  { id: 's-email', name: 'Email signature', keyword: ';sig', text: 'Best regards,\n{cursor}' },
  { id: 's-date', name: "Today's date", keyword: ';date', text: '{date}' },
  { id: 's-shrug', name: 'Shrug', keyword: ';shrug', text: '¯\\_(ツ)_/¯' },
]);

function save(s) {
  if (!s.id) s.id = 's-' + crypto.randomUUID().slice(0, 8);
  const i = snippets.findIndex((x) => x.id === s.id);
  if (i >= 0) snippets[i] = { ...snippets[i], ...s };
  else snippets.push(s);
  store.save('snippets', snippets);
  return s;
}

function remove(id) {
  snippets = snippets.filter((s) => s.id !== id);
  store.save('snippets', snippets);
}

// Expand placeholders. Returns { text, cursorBack } where cursorBack = chars after {cursor}.
async function render(text) {
  const now = new Date();
  const clipText = /\{clipboard\}/.test(text) ? await clipboard.readText().catch(() => '') : '';
  let out = text
    .replace(/\{clipboard\}/g, () => clipText)
    .replace(/\{date\}/g, now.toLocaleDateString())
    .replace(/\{time\}/g, now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
    .replace(/\{datetime\}/g, now.toLocaleString())
    .replace(/\{day\}/g, now.toLocaleDateString([], { weekday: 'long' }))
    .replace(/\{iso\}/g, now.toISOString())
    .replace(/\{uuid\}/g, () => crypto.randomUUID())
    .replace(/\{random:(\d+)-(\d+)\}/g, (_, a, b) => String(Math.floor(+a + Math.random() * (+b - +a + 1))));
  const idx = out.indexOf('{cursor}');
  let cursorBack = 0;
  if (idx >= 0) {
    out = out.replace('{cursor}', '');
    cursorBack = out.length - idx;
  }
  return { text: out, cursorBack };
}

async function pasteText(raw, { placeholders = true } = {}) {
  const { text, cursorBack } = placeholders ? await render(raw) : { text: raw, cursorBack: 0 };
  await clip.withTemporary(text, async () => {
    await new Promise((r) => setTimeout(r, 60));
    native.paste();
    await new Promise((r) => setTimeout(r, 80));
    if (cursorBack) native.tap(native.VK.LEFT, cursorBack);
  });
}

// ---- global text expansion via uiohook ----
let hook = null;
let buffer = '';
let expanding = false;
let enabled = true;

function startExpansion(isEnabled) {
  enabled = isEnabled;
  if (hook) return;
  const mod = require('./hook').get();
  if (!mod) return;
  const { uIOhook, UiohookKey: K } = mod;
  const map = {};
  const shifted = {};
  for (let c = 65; c <= 90; c++) {
    const ch = String.fromCharCode(c);
    map[K[ch]] = ch.toLowerCase();
    shifted[K[ch]] = ch;
  }
  const digitsShift = ')!@#$%^&*(';
  for (let d = 0; d <= 9; d++) {
    map[K[String(d)]] = String(d);
    shifted[K[String(d)]] = digitsShift[d];
  }
  const punct = {
    Semicolon: [';', ':'], Equal: ['=', '+'], Comma: [',', '<'], Minus: ['-', '_'], Period: ['.', '>'],
    Slash: ['/', '?'], Backquote: ['`', '~'], BracketLeft: ['[', '{'], Backslash: ['\\', '|'],
    BracketRight: [']', '}'], Quote: ["'", '"'], Space: [' ', ' '],
  };
  for (const [name, [a, b]] of Object.entries(punct)) {
    map[K[name]] = a;
    shifted[K[name]] = b;
  }
  const modifiers = new Set([K.Shift, K.ShiftRight, K.Ctrl, K.CtrlRight, K.Alt, K.AltRight, K.Meta, K.MetaRight, K.CapsLock]);

  uIOhook.on('keydown', (e) => {
    if (expanding || !enabled) return;
    if (modifiers.has(e.keycode)) return;
    if (e.ctrlKey || e.altKey || e.metaKey) {
      buffer = '';
      return;
    }
    if (e.keycode === K.Backspace) {
      buffer = buffer.slice(0, -1);
      return;
    }
    const ch = (e.shiftKey ? shifted : map)[e.keycode];
    if (ch === undefined) {
      buffer = '';
      return;
    }
    buffer = (buffer + ch).slice(-64);
    for (const s of snippets) {
      if (s.keyword && s.keyword.length >= 2 && buffer.endsWith(s.keyword)) {
        buffer = '';
        expand(s);
        break;
      }
    }
  });
  uIOhook.on('mousedown', () => (buffer = ''));
  if (require('./hook').start()) hook = uIOhook;
}

async function expand(s) {
  expanding = true;
  try {
    await new Promise((r) => setTimeout(r, 30));
    native.tap(native.VK.BACK, s.keyword.length);
    await pasteText(s.text);
  } finally {
    setTimeout(() => (expanding = false), 250);
  }
}

module.exports = {
  list: () => snippets,
  save,
  remove,
  render,
  pasteText,
  startExpansion,
  setEnabled: (v) => (enabled = v),
  stop: () => require('./hook').stop(),
};
