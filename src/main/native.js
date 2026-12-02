// Win32 bindings through koffi (prebuilt FFI, no native rebuild needed).
// Everything degrades gracefully if koffi can't load.
const { execFile } = require('child_process');

let k = null;
let W = {};

try {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const kernel32 = koffi.load('kernel32.dll');
  const dwmapi = koffi.load('dwmapi.dll');
  const shell32 = koffi.load('shell32.dll');
  const powrprof = koffi.load('powrprof.dll');

  const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
  const EnumProc = koffi.proto('bool __stdcall EnumWindowsProc(intptr_t hwnd, intptr_t lParam)');
  const KBD = koffi.struct('KBDLLHOOKSTRUCT', { vkCode: 'uint32', scanCode: 'uint32', flags: 'uint32', time: 'uint32', extra: 'uintptr_t' });
  koffi.proto('intptr_t __stdcall LowLevelKeyboardProc(int nCode, uintptr_t wParam, void *lParam)');

  W = {
    GetForegroundWindow: user32.func('intptr_t __stdcall GetForegroundWindow()'),
    GetClipboardSequenceNumber: user32.func('uint32_t __stdcall GetClipboardSequenceNumber()'),
    SetForegroundWindow: user32.func('bool __stdcall SetForegroundWindow(intptr_t hwnd)'),
    ShowWindow: user32.func('bool __stdcall ShowWindow(intptr_t hwnd, int cmd)'),
    IsWindow: user32.func('bool __stdcall IsWindow(intptr_t hwnd)'),
    IsWindowVisible: user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)'),
    IsIconic: user32.func('bool __stdcall IsIconic(intptr_t hwnd)'),
    IsZoomed: user32.func('bool __stdcall IsZoomed(intptr_t hwnd)'),
    GetWindowTextW: user32.func('int __stdcall GetWindowTextW(intptr_t hwnd, void *buf, int max)'),
    GetWindowTextLengthW: user32.func('int __stdcall GetWindowTextLengthW(intptr_t hwnd)'),
    GetWindowThreadProcessId: user32.func('uint32_t __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32_t *pid)'),
    GetWindow: user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)'),
    GetWindowLongPtrW: user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)'),
    GetWindowRect: user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ RECT *rect)'),
    SetWindowPos: user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)'),
    EnumWindows: user32.func('bool __stdcall EnumWindows(EnumWindowsProc *cb, intptr_t lParam)'),
    PostMessageW: user32.func('bool __stdcall PostMessageW(intptr_t hwnd, uint32_t msg, uintptr_t w, intptr_t l)'),
    keybd_event: user32.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint32_t flags, uintptr_t extra)'),
    GetAsyncKeyState: user32.func('int16_t __stdcall GetAsyncKeyState(int vk)'),
    LockWorkStation: user32.func('bool __stdcall LockWorkStation()'),
    SetWindowsHookExW: user32.func('intptr_t __stdcall SetWindowsHookExW(int idHook, LowLevelKeyboardProc *proc, intptr_t hmod, uint32_t thread)'),
    UnhookWindowsHookEx: user32.func('bool __stdcall UnhookWindowsHookEx(intptr_t hhk)'),
    CallNextHookEx: user32.func('intptr_t __stdcall CallNextHookEx(intptr_t hhk, int nCode, uintptr_t wParam, void *lParam)'),
    GetModuleHandleW: kernel32.func('intptr_t __stdcall GetModuleHandleW(const char16_t *name)'),
    decodeKbd: (p) => koffi.decode(p, KBD),
    registerKeyProc: (fn) => koffi.register(fn, koffi.pointer('LowLevelKeyboardProc')),
    DwmGetWindowAttributeRect: dwmapi.func('long __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32_t attr, _Out_ RECT *rect, uint32_t size)'),
    DwmSetWindowAttributeInt: dwmapi.func('long __stdcall DwmSetWindowAttribute(intptr_t hwnd, uint32_t attr, const int *value, uint32_t size)'),
    DwmGetWindowAttributeInt: dwmapi.func('long __stdcall DwmGetWindowAttribute(intptr_t hwnd, uint32_t attr, _Out_ int *value, uint32_t size)'),
    OpenProcess: kernel32.func('intptr_t __stdcall OpenProcess(uint32_t access, bool inherit, uint32_t pid)'),
    CloseHandle: kernel32.func('bool __stdcall CloseHandle(intptr_t h)'),
    QueryFullProcessImageNameW: kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32_t flags, void *buf, _Inout_ uint32_t *size)'),
    SHEmptyRecycleBinW: shell32.func('long __stdcall SHEmptyRecycleBinW(intptr_t hwnd, const char16_t *root, uint32_t flags)'),
    SetSuspendState: powrprof.func('bool __stdcall SetSuspendState(bool hibernate, bool force, bool disableWake)'),
  };
  k = koffi;
} catch (e) {
  console.warn('[native] koffi unavailable, falling back to shell commands:', e.message);
}

const available = () => !!k;

const VK = {
  BACK: 0x08, TAB: 0x09, RETURN: 0x0d, SHIFT: 0x10, CONTROL: 0x11, MENU: 0x12, LWIN: 0x5b,
  C: 0x43, V: 0x56, A: 0x41, LEFT: 0x25,
  VOLUME_MUTE: 0xad, VOLUME_DOWN: 0xae, VOLUME_UP: 0xaf,
  MEDIA_NEXT: 0xb0, MEDIA_PREV: 0xb1, MEDIA_STOP: 0xb2, MEDIA_PLAY_PAUSE: 0xb3,
};

function tap(vk, times = 1) {
  if (!k) return;
  for (let i = 0; i < times; i++) {
    W.keybd_event(vk, 0, 0, 0);
    W.keybd_event(vk, 0, 2, 0);
  }
}

// Release modifiers that may still be physically "down" from the global hotkey.
function releaseModifiers() {
  if (!k) return;
  for (const vk of [VK.MENU, VK.CONTROL, VK.SHIFT, VK.LWIN]) {
    if (W.GetAsyncKeyState(vk) & 0x8000) W.keybd_event(vk, 0, 2, 0);
  }
}

function combo(mod, key) {
  if (!k) return psSendKeys(mod === VK.CONTROL ? '^' + String.fromCharCode(key).toLowerCase() : '');
  releaseModifiers();
  W.keybd_event(mod, 0, 0, 0);
  W.keybd_event(key, 0, 0, 0);
  W.keybd_event(key, 0, 2, 0);
  W.keybd_event(mod, 0, 2, 0);
}

function psSendKeys(keys) {
  return new Promise((resolve) => {
    execFile(
      'powershell',
      ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${keys}')`],
      () => resolve()
    );
  });
}

const paste = () => combo(VK.CONTROL, VK.V);
const copy = () => combo(VK.CONTROL, VK.C);

// Changes every time anything is copied; lets the clipboard watcher skip reads when nothing changed.
function clipboardSeq() {
  return k ? W.GetClipboardSequenceNumber() : 0;
}

function foreground() {
  return k ? Number(W.GetForegroundWindow()) : 0;
}

function focus(hwnd) {
  if (!k || !hwnd || !W.IsWindow(hwnd)) return false;
  if (W.IsIconic(hwnd)) W.ShowWindow(hwnd, 9); // SW_RESTORE
  // Windows only lets the process that received the last input take the foreground.
  // Tapping an unassigned virtual key (0xE8) makes that us, without side effects in other apps.
  W.keybd_event(0xe8, 0, 0, 0);
  W.keybd_event(0xe8, 0, 2, 0);
  return W.SetForegroundWindow(hwnd);
}

function title(hwnd) {
  const len = W.GetWindowTextLengthW(hwnd);
  if (!len) return '';
  const buf = Buffer.alloc((len + 1) * 2);
  const n = W.GetWindowTextW(hwnd, buf, len + 1);
  return buf.toString('utf16le', 0, n * 2);
}

function processPath(hwnd) {
  const pid = [0];
  W.GetWindowThreadProcessId(hwnd, pid);
  const h = W.OpenProcess(0x1000, false, pid[0]);
  if (!h) return { pid: pid[0], path: '' };
  const buf = Buffer.alloc(1024 * 2);
  const size = [1024];
  let p = '';
  if (W.QueryFullProcessImageNameW(h, 0, buf, size)) p = buf.toString('utf16le', 0, size[0] * 2);
  W.CloseHandle(h);
  return { pid: pid[0], path: p };
}

function listWindows(excludePids = []) {
  if (!k) return [];
  const out = [];
  W.EnumWindows((hwnd) => {
    try {
      if (!W.IsWindowVisible(hwnd)) return true;
      if (W.GetWindow(hwnd, 4)) return true; // owned
      const ex = Number(W.GetWindowLongPtrW(hwnd, -20));
      if (ex & 0x80) return true; // tool window
      const cloaked = [0];
      W.DwmGetWindowAttributeInt(hwnd, 14, cloaked, 4);
      if (cloaked[0]) return true;
      const t = title(hwnd);
      if (!t) return true;
      const proc = processPath(hwnd);
      if (excludePids.includes(proc.pid)) return true;
      out.push({ hwnd: Number(hwnd), title: t, pid: proc.pid, path: proc.path, minimized: W.IsIconic(hwnd) });
    } catch {}
    return true;
  }, 0);
  return out;
}

function frame(hwnd) {
  const win = {};
  W.GetWindowRect(hwnd, win);
  const ext = {};
  const ok = W.DwmGetWindowAttributeRect(hwnd, 9, ext, 16) === 0;
  return { win, ext: ok ? ext : win };
}

// Place hwnd so its *visible* frame covers rect (physical pixels).
function place(hwnd, rect) {
  if (!k || !hwnd) return false;
  if (W.IsZoomed(hwnd) || W.IsIconic(hwnd)) W.ShowWindow(hwnd, 9);
  const { win, ext } = frame(hwnd);
  const l = ext.left - win.left, t = ext.top - win.top;
  const r = win.right - ext.right, b = win.bottom - ext.bottom;
  return W.SetWindowPos(
    hwnd, 0,
    Math.round(rect.x - l), Math.round(rect.y - t),
    Math.round(rect.width + l + r), Math.round(rect.height + t + b),
    0x0014 // SWP_NOZORDER | SWP_NOACTIVATE
  );
}

// Turn off Windows' own zoom-in/zoom-out animation when this window is shown or hidden.
function disableTransitions(hwnd) {
  if (!k) return false;
  try {
    return W.DwmSetWindowAttributeInt(hwnd, 3 /* DWMWA_TRANSITIONS_FORCEDISABLED */, [1], 4) === 0;
  } catch {
    return false;
  }
}

// Low-level keyboard hook that can swallow keys (uiohook can only watch them).
// onKey({ vk, down, injected }) returns true to block the key from reaching Windows and other apps.
// Runs on the main thread's message loop, so the callback must stay tiny.
function keyHook(onKey) {
  if (!k) return null;
  let hhk = 0;
  const proc = W.registerKeyProc((nCode, wParam, lParam) => {
    if (nCode === 0) {
      try {
        const e = W.decodeKbd(lParam);
        const down = wParam === 0x100 || wParam === 0x104;
        if (onKey({ vk: e.vkCode, down, injected: !!(e.flags & 0x10) })) return 1;
      } catch {}
    }
    return W.CallNextHookEx(hhk, nCode, wParam, lParam);
  });
  hhk = W.SetWindowsHookExW(13 /* WH_KEYBOARD_LL */, proc, W.GetModuleHandleW(null), 0);
  if (!hhk) return null;
  return () => W.UnhookWindowsHookEx(hhk);
}

// Windows 11 rounded corners for a frameless window (DWMWA_WINDOW_CORNER_PREFERENCE = DWMWCP_ROUND).
// Windows 11 window border color (DWMWA_BORDER_COLOR). hex like '#ebbcba', or null for the system default.
function borderColor(hwnd, hex) {
  if (!k) return false;
  try {
    const n = hex ? parseInt(hex.slice(1), 16) : -1; // -1 = DWMWA_COLOR_DEFAULT (0xFFFFFFFF)
    const colorref = hex ? ((n >> 16) & 255) | (n & 0xff00) | ((n & 255) << 16) : -1; // COLORREF is 0x00BBGGRR
    return W.DwmSetWindowAttributeInt(hwnd, 34, [colorref], 4) === 0;
  } catch {
    return false;
  }
}

function roundCorners(hwnd) {
  if (!k) return false;
  try {
    return W.DwmSetWindowAttributeInt(hwnd, 33, [2], 4) === 0;
  } catch {
    return false;
  }
}

function visibleRect(hwnd) {
  const { ext } = frame(hwnd);
  return { x: ext.left, y: ext.top, width: ext.right - ext.left, height: ext.bottom - ext.top };
}

function show(hwnd, cmd) {
  if (k && hwnd) W.ShowWindow(hwnd, cmd);
}

function closeWindow(hwnd) {
  if (k && hwnd) W.PostMessageW(hwnd, 0x0010, 0, 0); // WM_CLOSE
}

function lock() {
  if (k) return W.LockWorkStation();
  execFile('rundll32.exe', ['user32.dll,LockWorkStation']);
}

function sleep(hibernate = false) {
  if (k) return W.SetSuspendState(hibernate, false, false);
  execFile('rundll32.exe', ['powrprof.dll,SetSuspendState', hibernate ? '1' : '0', '1', '0']);
}

function emptyRecycleBin() {
  if (k) return W.SHEmptyRecycleBinW(0, null, 0x7);
  execFile('powershell', ['-NoProfile', '-Command', 'Clear-RecycleBin -Force']);
}

module.exports = {
  available, VK, tap, combo, paste, copy, releaseModifiers,
  foreground, clipboardSeq, focus, title, listWindows, place, visibleRect, show, closeWindow,
  lock, sleep, emptyRecycleBin, processPath, disableTransitions, roundCorners, borderColor, keyHook,
};
