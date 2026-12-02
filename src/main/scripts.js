// Script Commands: drop scripts in a folder, annotate them with Raycast-style metadata, run them from the launcher.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { app } = require('electron');

function folder(custom) {
  const d = custom || path.join(app.getPath('userData'), 'scripts');
  if (!fs.existsSync(d)) {
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(
      path.join(d, 'hello-world.ps1'),
      `# Required parameters:
# @raycast.schemaVersion 1
# @raycast.title Hello World
# @raycast.mode compact

# Optional parameters:
# @raycast.icon 👋
# @raycast.packageName Examples
# @raycast.argument1 { "type": "text", "placeholder": "Name", "optional": true }
# @raycast.description Says hello from a PowerShell script command.

param([string]$name = "World")
if (-not $name) { $name = "World" }
Write-Output "Hello, $name!"
`
    );
    fs.writeFileSync(
      path.join(d, 'system-info.js'),
      `// @raycast.schemaVersion 1
// @raycast.title System Info
// @raycast.mode fullOutput
// @raycast.icon 💻
// @raycast.packageName Examples
// @raycast.description Shows basic info about this machine (runs with Flare's built-in Node).

const os = require('os');
console.log('# ' + os.hostname());
console.log('');
console.log('- **OS:** ' + os.type() + ' ' + os.release());
console.log('- **CPU:** ' + os.cpus()[0].model + ' × ' + os.cpus().length);
console.log('- **Memory:** ' + (os.totalmem() / 1e9).toFixed(1) + ' GB (' + (os.freemem() / 1e9).toFixed(1) + ' GB free)');
console.log('- **Uptime:** ' + (os.uptime() / 3600).toFixed(1) + ' h');
`
    );
  }
  return d;
}

function parse(file) {
  let src = '';
  try {
    src = fs.readFileSync(file, 'utf8').slice(0, 8000);
  } catch {
    return null;
  }
  const meta = { args: [] };
  const re = /@raycast\.(\w+)\s+(.+)/g;
  let m;
  while ((m = re.exec(src))) {
    const [, key, val] = m;
    const v = val.trim();
    const arg = /^argument(\d)$/.exec(key);
    if (arg) {
      try {
        meta.args[+arg[1] - 1] = JSON.parse(v);
      } catch {}
    } else meta[key] = v;
  }
  if (!meta.title) return null;
  meta.args = meta.args.filter(Boolean);
  return {
    id: 'script:' + file,
    file,
    title: meta.title,
    mode: meta.mode || 'fullOutput',
    icon: meta.icon || '📜',
    packageName: meta.packageName || 'Script Command',
    description: meta.description || '',
    args: meta.args,
    refreshTime: meta.refreshTime,
  };
}

function list(custom) {
  const d = folder(custom);
  const out = [];
  for (const name of fs.readdirSync(d)) {
    if (!/\.(ps1|bat|cmd|js|mjs|py|sh)$/i.test(name)) continue;
    const s = parse(path.join(d, name));
    if (s) out.push(s);
  }
  return out;
}

function command(file, args) {
  const ext = path.extname(file).toLowerCase();
  switch (ext) {
    case '.ps1':
      return ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', file, ...args], {}];
    case '.bat':
    case '.cmd':
      return ['cmd.exe', ['/d', '/c', file, ...args], {}];
    case '.js':
    case '.mjs':
      return [process.execPath, [file, ...args], { ELECTRON_RUN_AS_NODE: '1' }];
    case '.py':
      return ['python', [file, ...args], {}];
    case '.sh':
      return ['bash', [file, ...args], {}];
  }
  return [file, args, {}];
}

function run(file, args = [], timeoutMs = 60000) {
  return new Promise((resolve) => {
    const [cmd, argv, env] = command(file, args.map((a) => a ?? ''));
    let out = '';
    let err = '';
    const child = spawn(cmd, argv, {
      cwd: path.dirname(file),
      env: { ...process.env, ...env },
      windowsHide: true,
    });
    const t = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(t);
      resolve({ code: -1, out, err: err + e.message });
    });
    child.on('close', (code) => {
      clearTimeout(t);
      resolve({ code, out: out.replace(/\r\n/g, '\n'), err: err.replace(/\r\n/g, '\n') });
    });
  });
}

function create({ title, mode = 'fullOutput', language = 'ps1', icon = '⚡', description = '' }, custom) {
  const d = folder(custom);
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'script';
  const c = language === 'js' ? '//' : language === 'bat' ? 'REM' : language === 'py' ? '#' : '#';
  const header = [
    `${c} @raycast.schemaVersion 1`,
    `${c} @raycast.title ${title}`,
    `${c} @raycast.mode ${mode}`,
    `${c} @raycast.icon ${icon}`,
    `${c} @raycast.packageName Custom`,
    description ? `${c} @raycast.description ${description}` : null,
    '',
  ].filter((x) => x !== null);
  const body = {
    ps1: 'Write-Output "Hello from PowerShell"',
    js: "console.log('Hello from Node');",
    py: "print('Hello from Python')",
    bat: 'echo Hello from Batch',
  }[language];
  const file = path.join(d, `${slug}.${language}`);
  const content = (language === 'bat' ? '@echo off\r\n' : '') + header.join(language === 'bat' ? '\r\n' : '\n') + '\n' + body + '\n';
  fs.writeFileSync(file, content);
  return file;
}

module.exports = { list, run, folder, create };
