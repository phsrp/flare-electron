// "Tap the Windows key to open Flare" — Raycast-style Start menu replacement.
//
// Windows only opens Start when the Win key is pressed and released with nothing in
// between. As soon as Win goes down we inject an unassigned virtual key (0xE8), so Windows
// treats it as a combo and keeps Start closed. If Win is then released without any other
// key or click, we open Flare, or the real Start menu if Win was held down for a while.
// Win+E, Win+L, Win+Tab etc. keep working as normal.
const hook = require('./hook');
const native = require('./native');

const DUMMY_VK = 0xe8;
const TAP_MS = 450; // released sooner = tap (Flare); held longer = Start menu
let enabled = false;
let onTap = () => {};
let attached = false;
let winDown = false;
let combo = false;
let downAt = 0;

function attach() {
  if (attached) return;
  const m = hook.get();
  if (!m) return;
  attached = true;
  const { uIOhook, UiohookKey: K } = m;
  const known = new Set(Object.values(K));
  const isWin = (c) => c === K.Meta || c === K.MetaRight;

  const debug = !!process.env.FLARE_DEBUG;
  if (debug) {
    uIOhook.on('keydown', (e) => console.log('[winkey] down', e.keycode, 'winDown=', winDown, 'enabled=', enabled));
    uIOhook.on('keyup', (e) => console.log('[winkey] up', e.keycode, 'combo=', combo));
  }
  uIOhook.on('keydown', (e) => {
    if (isWin(e.keycode)) {
      if (!winDown) {
        winDown = true;
        combo = false;
        downAt = Date.now();
        if (enabled) native.tap(DUMMY_VK);
      }
      return;
    }
    // Our injected dummy key isn't a known uiohook key; anything else means a real combo.
    if (winDown && known.has(e.keycode)) combo = true;
  });

  uIOhook.on('keyup', (e) => {
    if (!isWin(e.keycode)) return;
    const alone = winDown && !combo;
    const held = Date.now() - downAt;
    winDown = false;
    if (!enabled || !alone) return;
    if (held < TAP_MS) onTap();
    else native.combo(native.VK.CONTROL, 0x1b); // Ctrl+Esc opens the real Start menu
  });

  uIOhook.on('mousedown', () => {
    if (winDown) combo = true;
  });
  uIOhook.on('wheel', () => {
    if (winDown) combo = true;
  });
}

function start(isEnabled, tapHandler) {
  onTap = tapHandler;
  enabled = !!isEnabled;
  attach();
  hook.start();
}

// Another hook swallowed a Win+letter combo that uiohook never saw.
const markCombo = () => winDown && (combo = true);

module.exports = { start, setEnabled: (v) => (enabled = !!v), available: () => !!hook.get(), markCombo };
