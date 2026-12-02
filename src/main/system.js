// System commands, window layouts, processes, browser bookmarks, Windows settings pages.
const fs = require('fs');
const path = require('path');
const { execFile, exec } = require('child_process');
const { screen, shell } = require('electron');
const native = require('./native');

function run(cmd, args) {
  return new Promise((resolve) => execFile(cmd, args, { windowsHide: true }, (err, out) => resolve(err ? '' : out)));
}

const REG_THEME = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';

async function isLightMode() {
  const out = await run('reg', ['query', REG_THEME, '/v', 'AppsUseLightTheme']);
  return /0x1\b/.test(out);
}

const commands = {
  lock: () => native.lock(),
  sleep: () => native.sleep(false),
  hibernate: () => native.sleep(true),
  restart: () => run('shutdown', ['/r', '/t', '0']),
  shutdown: () => run('shutdown', ['/s', '/t', '0']),
  logout: () => run('shutdown', ['/l']),
  emptyTrash: () => native.emptyRecycleBin(),
  openTrash: () => run('explorer.exe', ['shell:RecycleBinFolder']),
  mute: () => native.tap(native.VK.VOLUME_MUTE),
  volumeUp: () => native.tap(native.VK.VOLUME_UP, 5),
  volumeDown: () => native.tap(native.VK.VOLUME_DOWN, 5),
  playPause: () => native.tap(native.VK.MEDIA_PLAY_PAUSE),
  nextTrack: () => native.tap(native.VK.MEDIA_NEXT),
  prevTrack: () => native.tap(native.VK.MEDIA_PREV),
  screenSaver: () => exec('"%windir%\\System32\\scrnsave.scr" /s'),
  turnOffDisplay: () =>
    run('powershell.exe', [
      '-NoProfile', '-Command',
      "(Add-Type '[DllImport(\"user32.dll\")]public static extern int SendMessage(int h,int m,int w,int l);' -Name a -Pas)::SendMessage(-1,0x0112,0xF170,2)",
    ]),
  async toggleDarkMode() {
    const light = await isLightMode();
    const v = light ? '0' : '1';
    await run('reg', ['add', REG_THEME, '/v', 'AppsUseLightTheme', '/t', 'REG_DWORD', '/d', v, '/f']);
    await run('reg', ['add', REG_THEME, '/v', 'SystemUsesLightTheme', '/t', 'REG_DWORD', '/d', v, '/f']);
    return light ? 'Dark mode on' : 'Light mode on';
  },
  async toggleHiddenFiles() {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced';
    const out = await run('reg', ['query', key, '/v', 'Hidden']);
    const shown = /0x1\b/.test(out);
    await run('reg', ['add', key, '/v', 'Hidden', '/t', 'REG_DWORD', '/d', shown ? '2' : '1', '/f']);
    return shown ? 'Hidden files hidden (refresh Explorer)' : 'Hidden files shown (refresh Explorer)';
  },
  startMenu: () => native.combo(native.VK.CONTROL, 0x1b), // Ctrl+Esc opens the real Start menu
  showDesktop: () => run('powershell.exe', ['-NoProfile', '-Command', '(New-Object -ComObject Shell.Application).ToggleDesktop()']),
  taskManager: () => exec('start taskmgr'),
  flushDns: () => run('ipconfig', ['/flushdns']).then(() => 'DNS cache flushed'),
  ipAddress: async () => {
    const nets = require('os').networkInterfaces();
    const ips = [];
    for (const list of Object.values(nets)) for (const n of list || []) if (n.family === 'IPv4' && !n.internal) ips.push(n.address);
    return ips.join(', ') || 'No network';
  },
};

// ---------- window management ----------
function displayFor(rect) {
  const dip = screen.screenToDipRect(null, rect);
  return screen.getDisplayMatching(dip);
}

function workArea(display) {
  return screen.dipToScreenRect(null, display.workArea);
}

const GAP = () => 0;

const LAYOUTS = {
  leftHalf: (a) => ({ x: a.x, y: a.y, width: a.width / 2, height: a.height }),
  rightHalf: (a) => ({ x: a.x + a.width / 2, y: a.y, width: a.width / 2, height: a.height }),
  topHalf: (a) => ({ x: a.x, y: a.y, width: a.width, height: a.height / 2 }),
  bottomHalf: (a) => ({ x: a.x, y: a.y + a.height / 2, width: a.width, height: a.height / 2 }),
  centerHalf: (a) => ({ x: a.x + a.width / 4, y: a.y, width: a.width / 2, height: a.height }),
  topLeft: (a) => ({ x: a.x, y: a.y, width: a.width / 2, height: a.height / 2 }),
  topRight: (a) => ({ x: a.x + a.width / 2, y: a.y, width: a.width / 2, height: a.height / 2 }),
  bottomLeft: (a) => ({ x: a.x, y: a.y + a.height / 2, width: a.width / 2, height: a.height / 2 }),
  bottomRight: (a) => ({ x: a.x + a.width / 2, y: a.y + a.height / 2, width: a.width / 2, height: a.height / 2 }),
  firstThird: (a) => ({ x: a.x, y: a.y, width: a.width / 3, height: a.height }),
  centerThird: (a) => ({ x: a.x + a.width / 3, y: a.y, width: a.width / 3, height: a.height }),
  lastThird: (a) => ({ x: a.x + (2 * a.width) / 3, y: a.y, width: a.width / 3, height: a.height }),
  firstTwoThirds: (a) => ({ x: a.x, y: a.y, width: (2 * a.width) / 3, height: a.height }),
  lastTwoThirds: (a) => ({ x: a.x + a.width / 3, y: a.y, width: (2 * a.width) / 3, height: a.height }),
  firstFourth: (a) => ({ x: a.x, y: a.y, width: a.width / 4, height: a.height }),
  lastFourth: (a) => ({ x: a.x + (3 * a.width) / 4, y: a.y, width: a.width / 4, height: a.height }),
  maximize: (a) => ({ ...a }),
  almostMaximize: (a) => ({ x: a.x + a.width * 0.05, y: a.y + a.height * 0.05, width: a.width * 0.9, height: a.height * 0.9 }),
  maximizeHeight: (a, r) => ({ x: r.x, y: a.y, width: r.width, height: a.height }),
  maximizeWidth: (a, r) => ({ x: a.x, y: r.y, width: a.width, height: r.height }),
  reasonableSize: (a) => ({ x: a.x + a.width * 0.2, y: a.y + a.height * 0.15, width: a.width * 0.6, height: a.height * 0.7 }),
  center: (a, r) => ({ x: a.x + (a.width - r.width) / 2, y: a.y + (a.height - r.height) / 2, width: r.width, height: r.height }),
  makeLarger: (a, r) => grow(a, r, 1),
  makeSmaller: (a, r) => grow(a, r, -1),
  moveUp: (a, r) => ({ ...r, y: a.y }),
  moveDown: (a, r) => ({ ...r, y: a.y + a.height - r.height }),
  moveLeft: (a, r) => ({ ...r, x: a.x }),
  moveRight: (a, r) => ({ ...r, x: a.x + a.width - r.width }),
};

function grow(a, r, dir) {
  const dx = a.width * 0.05 * dir;
  const dy = a.height * 0.05 * dir;
  const x = Math.max(a.x, r.x - dx), y = Math.max(a.y, r.y - dy);
  return {
    x, y,
    width: Math.min(a.width, Math.max(200, r.width + dx * 2)),
    height: Math.min(a.height, Math.max(150, r.height + dy * 2)),
  };
}

const restoreRects = new Map();

function layout(hwnd, name) {
  if (!hwnd || !native.available()) return 'No window to arrange';
  const r = native.visibleRect(hwnd);
  if (name === 'minimize') return native.show(hwnd, 6);
  if (name === 'close') return native.closeWindow(hwnd);
  if (name === 'restore') {
    const prev = restoreRects.get(hwnd);
    if (prev) native.place(hwnd, prev);
    else native.show(hwnd, 9);
    return;
  }
  if (name === 'nextDisplay' || name === 'previousDisplay') {
    const displays = screen.getAllDisplays().sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y);
    if (displays.length < 2) return 'Only one display';
    const cur = displayFor(r);
    const i = displays.findIndex((d) => d.id === cur.id);
    const next = displays[(i + (name === 'nextDisplay' ? 1 : -1) + displays.length) % displays.length];
    const from = workArea(cur);
    const to = workArea(next);
    const fx = (r.x - from.x) / from.width, fy = (r.y - from.y) / from.height;
    const fw = r.width / from.width, fh = r.height / from.height;
    restoreRects.set(hwnd, r);
    native.place(hwnd, { x: to.x + fx * to.width, y: to.y + fy * to.height, width: fw * to.width, height: fh * to.height });
    return;
  }
  const fn = LAYOUTS[name];
  if (!fn) return 'Unknown layout';
  const area = workArea(displayFor(r));
  if (!restoreRects.has(hwnd)) restoreRects.set(hwnd, r);
  const g = GAP();
  const t = fn(area, r);
  native.place(hwnd, { x: t.x + g, y: t.y + g, width: t.width - g * 2, height: t.height - g * 2 });
}

// ---------- processes ----------
async function processes() {
  const out = await run('powershell.exe', [
    '-NoProfile', '-Command',
    'Get-Process | Select-Object Id,ProcessName,Path,@{n="Mem";e={$_.WorkingSet64}},@{n="CPU";e={[math]::Round($_.CPU,1)}},MainWindowTitle | ConvertTo-Json -Compress',
  ]);
  try {
    const list = JSON.parse(out);
    return (Array.isArray(list) ? list : [list])
      .filter((p) => p.Id > 4)
      .map((p) => ({ pid: p.Id, name: p.ProcessName, path: p.Path, mem: p.Mem, cpu: p.CPU, title: p.MainWindowTitle }))
      .sort((a, b) => b.mem - a.mem);
  } catch {
    return [];
  }
}

function kill(pid, force = true) {
  return run('taskkill', force ? ['/PID', String(pid), '/F'] : ['/PID', String(pid)]);
}

// ---------- browser bookmarks (Chromium family) ----------
function bookmarks() {
  const local = process.env.LOCALAPPDATA || '';
  const browsers = {
    Chrome: 'Google\\Chrome\\User Data',
    Edge: 'Microsoft\\Edge\\User Data',
    Brave: 'BraveSoftware\\Brave-Browser\\User Data',
    Vivaldi: 'Vivaldi\\User Data',
    Opera: '..\\Roaming\\Opera Software\\Opera Stable',
    Arc: 'Packages\\TheBrowserCompany.Arc_ttt1ap7aakyb4\\LocalCache\\Local\\Arc\\User Data',
  };
  const out = [];
  for (const [browser, rel] of Object.entries(browsers)) {
    const base = path.join(local, rel);
    if (!fs.existsSync(base)) continue;
    let profiles = ['Default'];
    try {
      profiles = fs.readdirSync(base).filter((d) => d === 'Default' || /^Profile \d+$/.test(d));
      if (fs.existsSync(path.join(base, 'Bookmarks'))) profiles.push('.');
    } catch {}
    for (const p of profiles) {
      const file = path.join(base, p, 'Bookmarks');
      try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        const walk = (node, folder) => {
          if (!node) return;
          if (node.type === 'url') out.push({ title: node.name, url: node.url, folder, browser });
          for (const c of node.children || []) walk(c, node.type === 'folder' ? node.name : folder);
        };
        for (const root of Object.values(data.roots || {})) walk(root, '');
      } catch {}
    }
  }
  // Firefox-family exports (bookmarkbackups jsonlz4 is compressed; skip) — Chromium only for now.
  const seen = new Set();
  return out.filter((b) => (seen.has(b.url) ? false : seen.add(b.url)));
}

// ---------- Windows settings pages ----------
const SETTINGS_PAGES = [
  ['Display', 'ms-settings:display'], ['Sound', 'ms-settings:sound'], ['Notifications', 'ms-settings:notifications'],
  ['Focus Assist / Do Not Disturb', 'ms-settings:quiethours'], ['Power & Battery', 'ms-settings:powersleep'],
  ['Storage', 'ms-settings:storagesense'], ['Multitasking', 'ms-settings:multitasking'], ['Clipboard', 'ms-settings:clipboard'],
  ['About this PC', 'ms-settings:about'], ['Bluetooth & Devices', 'ms-settings:bluetooth'], ['Printers & Scanners', 'ms-settings:printers'],
  ['Mouse', 'ms-settings:mousetouchpad'], ['Touchpad', 'ms-settings:devices-touchpad'], ['Wi-Fi', 'ms-settings:network-wifi'],
  ['Ethernet', 'ms-settings:network-ethernet'], ['VPN', 'ms-settings:network-vpn'], ['Proxy', 'ms-settings:network-proxy'],
  ['Personalization', 'ms-settings:personalization'], ['Background', 'ms-settings:personalization-background'],
  ['Colors', 'ms-settings:colors'], ['Themes', 'ms-settings:themes'], ['Lock Screen', 'ms-settings:lockscreen'],
  ['Taskbar', 'ms-settings:taskbar'], ['Start', 'ms-settings:personalization-start'], ['Fonts', 'ms-settings:fonts'],
  ['Installed Apps', 'ms-settings:appsfeatures'], ['Default Apps', 'ms-settings:defaultapps'], ['Startup Apps', 'ms-settings:startupapps'],
  ['Accounts', 'ms-settings:yourinfo'], ['Sign-in Options', 'ms-settings:signinoptions'], ['Date & Time', 'ms-settings:dateandtime'],
  ['Language & Region', 'ms-settings:regionlanguage'], ['Typing', 'ms-settings:typing'], ['Gaming', 'ms-settings:gaming-gamebar'],
  ['Accessibility', 'ms-settings:easeofaccess'], ['Privacy & Security', 'ms-settings:privacy'], ['Windows Security', 'windowsdefender:'],
  ['Windows Update', 'ms-settings:windowsupdate'], ['Night Light', 'ms-settings:nightlight'], ['Microphone Privacy', 'ms-settings:privacy-microphone'],
  ['Camera Privacy', 'ms-settings:privacy-webcam'], ['Location', 'ms-settings:privacy-location'], ['Recovery', 'ms-settings:recovery'],
  ['Developer Settings', 'ms-settings:developers'], ['Control Panel', 'control'], ['Device Manager', 'devmgmt.msc'],
  ['Disk Management', 'diskmgmt.msc'], ['Services', 'services.msc'], ['Event Viewer', 'eventvwr.msc'], ['Registry Editor', 'regedit'],
  ['Environment Variables', 'rundll32 sysdm.cpl,EditEnvironmentVariables'],
];

function openSetting(target) {
  if (/^(ms-settings|windowsdefender):/.test(target)) return shell.openExternal(target);
  exec(target.endsWith('.msc') ? `mmc ${target}` : `start "" ${target}`);
}

module.exports = { commands, layout, LAYOUTS, processes, kill, bookmarks, SETTINGS_PAGES, openSetting };
