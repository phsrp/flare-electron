// In-memory file index over the user's common folders, refreshed periodically.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { app } = require('electron');

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.svn', '.hg', '__pycache__', '.venv', 'venv', '.cache', '.next', 'dist-electron',
  'appdata', '$recycle.bin', 'system volume information', '.gradle', '.idea', '.vs', 'target', 'obj', 'bin',
]);

let entries = []; // { name, lower, path, dir }
let indexing = false;
let lastIndexed = 0;

function roots(extra = []) {
  const home = os.homedir();
  const dirs = ['desktop', 'documents', 'downloads', 'pictures', 'videos', 'music'].map((d) => {
    try {
      return app.getPath(d);
    } catch {
      return path.join(home, d);
    }
  });
  return [...new Set([...dirs, ...extra].filter((d) => d && fs.existsSync(d)))];
}

async function walk(dir, depth, out, limit) {
  if (depth > 8 || out.length >= limit) return;
  let list;
  try {
    list = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  const subdirs = [];
  for (const e of list) {
    if (e.name.startsWith('.') && e.name !== '.config') continue;
    const full = path.join(dir, e.name);
    const isDir = e.isDirectory();
    out.push({ name: e.name, lower: e.name.toLowerCase(), path: full, dir: isDir });
    if (isDir && !SKIP_DIRS.has(e.name.toLowerCase())) subdirs.push(full);
  }
  for (const d of subdirs) await walk(d, depth + 1, out, limit);
}

async function index(extraRoots = []) {
  if (indexing) return;
  indexing = true;
  const out = [];
  for (const r of roots(extraRoots)) await walk(r, 0, out, 250000);
  entries = out;
  lastIndexed = Date.now();
  indexing = false;
}

function search(query, limit = 60) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  // Direct path browsing: "C:\foo" lists that folder.
  if (/^[a-z]:[\\/]/i.test(query) || query.startsWith('~')) {
    let p = query.replace(/^~/, os.homedir());
    let dir = p;
    let filter = '';
    if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) {
      dir = path.dirname(p);
      filter = path.basename(p).toLowerCase();
    }
    try {
      return fs
        .readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.name.toLowerCase().includes(filter))
        .slice(0, 200)
        .map((e) => ({ name: e.name, path: path.join(dir, e.name), dir: e.isDirectory() }));
    } catch {
      return [];
    }
  }
  const words = q.split(/\s+/);
  const scored = [];
  for (const e of entries) {
    if (!words.every((w) => e.lower.includes(w))) continue;
    let s = 0;
    if (e.lower === q) s += 100;
    if (e.lower.startsWith(words[0])) s += 40;
    s -= e.path.length / 20;
    if (e.dir) s += 5;
    scored.push([s, e]);
    if (scored.length > 5000) break;
  }
  return scored
    .sort((a, b) => b[0] - a[0])
    .slice(0, limit)
    .map(([, e]) => ({ name: e.name, path: e.path, dir: e.dir }));
}

function stat(p) {
  try {
    const s = fs.statSync(p);
    return { size: s.size, mtime: s.mtimeMs, ctime: s.birthtimeMs, dir: s.isDirectory() };
  } catch {
    return null;
  }
}

function preview(p) {
  const s = stat(p);
  if (!s || s.dir || s.size > 512 * 1024) return null;
  if (/\.(png|jpe?g|gif|webp|bmp|svg|ico)$/i.test(p)) {
    const ext = path.extname(p).slice(1).toLowerCase().replace('jpg', 'jpeg').replace('svg', 'svg+xml');
    return { image: `data:image/${ext};base64,` + fs.readFileSync(p).toString('base64') };
  }
  if (/\.(txt|md|json|js|ts|tsx|jsx|css|html?|py|java|c|cpp|h|cs|go|rs|rb|php|sh|ps1|bat|yml|yaml|toml|ini|xml|csv|log)$/i.test(p)) {
    return { text: fs.readFileSync(p, 'utf8').slice(0, 4000) };
  }
  return null;
}

module.exports = { index, search, stat, preview, status: () => ({ count: entries.length, indexing, lastIndexed }) };
