// Win+V and Win+H go to Flare (clipboard history, dictation) instead of Windows.
// Win+letter shortcuts fire the moment the letter goes down, so the letter is caught in a
// low-level keyboard hook and swallowed before Windows sees it (the same way AutoHotkey remaps them).
// When Flare isn't running, Windows' own Win+V / Win+H work as usual.
const native = require('./native');

const VK = { LWIN: 0x5b, RWIN: 0x5c, V: 0x56, H: 0x48, ESC: 0x1b };
const CTRL = new Set([0x11, 0xa2, 0xa3]);
const DUMMY_VK = 0xe8;
let handlers = {}; // vk -> function
let unhook = null;
let winDown = false;
const swallowed = new Set();
let onCombo = () => {};
// Hold-to-talk: holding Ctrl+Win (and nothing else) runs hold.start, letting go runs hold.end;
// any other key pressed meanwhile (Ctrl+Win+D, Ctrl+Win+arrows…) runs hold.cancel instead.
let hold = null;
let ctrlDown = false;
let holding = false;
let onEsc = null; // while set, Esc is swallowed and calls this (cancel dictation)

function checkHold() {
  if (!hold) return;
  if (!holding && ctrlDown && winDown) {
    holding = true;
    setImmediate(hold.start);
  } else if (holding && !(ctrlDown && winDown)) {
    holding = false;
    setImmediate(hold.end);
  }
}

function onKey({ vk, down, injected }) {
  if (injected) return false;
  if (vk === VK.LWIN || vk === VK.RWIN) {
    winDown = down;
    checkHold();
    return false;
  }
  if (CTRL.has(vk)) {
    ctrlDown = down;
    checkHold();
    return false;
  }
  if (down && holding) {
    holding = false;
    setImmediate(hold.cancel);
  }
  if (vk === VK.ESC && onEsc) {
    if (down) setImmediate(onEsc);
    return true;
  }
  if (down && winDown && handlers[vk]) {
    swallowed.add(vk);
    const fn = handlers[vk];
    setImmediate(() => {
      native.tap(DUMMY_VK); // Windows never saw the letter: keep Start from opening when Win comes up
      onCombo(); // and tell the Win-tap detector this was a combo, not a tap
      fn();
    });
    return true;
  }
  if (!down && swallowed.has(vk)) {
    swallowed.delete(vk);
    return true;
  }
  return false;
}

// map: { V: fn, H: fn, hold: { start, end, cancel } | null }; pass nulls to release everything.
function set(map, comboHandler) {
  handlers = {};
  for (const [key, fn] of Object.entries(map)) if (fn && VK[key]) handlers[VK[key]] = fn;
  hold = map.hold || null;
  holding = false;
  if (comboHandler) onCombo = comboHandler;
  const want = Object.keys(handlers).length > 0 || !!hold;
  if (want && !unhook) unhook = native.keyHook(onKey);
  if (!want && unhook) {
    unhook();
    unhook = null;
  }
  return !!unhook || !want;
}

module.exports = { set, setEsc: (fn) => (onEsc = fn || null) };
