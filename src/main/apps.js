// Application index: Start Menu shortcuts + packaged (UWP/Store) apps.
const fs = require('fs');
const path = require('path');
const { app, shell, nativeImage } = require('electron');
const { execFile } = require('child_process');
const store = require('./store');

let apps = [];
const iconCache = store.load('app-icons', {});

const START_DIRS = () => [
  path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft\\Windows\\Start Menu\\Programs'),
  path.join(process.env.APPDATA || '', 'Microsoft\\Windows\\Start Menu\\Programs'),
];

const SKIP = /\b(uninstall|uninstaller|readme|help|license|documentation|website|release notes|changelog)\b/i;

function walk(dir, depth = 0, out = []) {
  if (depth > 5) return out;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, depth + 1, out);
    else if (/\.(lnk|url|appref-ms)$/i.test(e.name)) out.push(full);
  }
  return out;
}

function ps(script) {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { maxBuffer: 64 * 1024 * 1024, windowsHide: true },
      (err, stdout) => resolve(err ? '' : stdout)
    );
  });
}

// Maps "PackageFamilyName!AppId" -> logo PNG path for Store apps.
const UWP_SCRIPT = `
$ErrorActionPreference='SilentlyContinue'
$out=@{}
foreach($p in Get-AppxPackage){
  $loc=$p.InstallLocation; if(-not $loc){continue}
  $mf=Join-Path $loc 'AppxManifest.xml'; if(-not (Test-Path $mf)){continue}
  try{[xml]$x=Get-Content $mf -Raw}catch{continue}
  foreach($a in $x.Package.Applications.Application){
    $ve=$a.VisualElements; if(-not $ve){$ve=$a.ChildNodes|?{$_.LocalName -eq 'VisualElements'}|select -first 1}
    $logo=$ve.Square44x44Logo; if(-not $logo){$logo=$ve.Square150x150Logo}
    if(-not $logo){continue}
    $base=Join-Path $loc $logo; $dir=Split-Path $base; $name=[IO.Path]::GetFileNameWithoutExtension($base)
    $cand=Get-ChildItem $dir -Filter "$name*.png" | Sort-Object @{e={ if($_.Name -match 'targetsize-48(?!.*unplated)'){0}elseif($_.Name -match 'targetsize-48'){1}elseif($_.Name -match 'scale-200'){2}elseif($_.Name -match 'targetsize'){3}else{4}}} | select -first 1
    if($cand){$out[$p.PackageFamilyName+'!'+$a.Id]=$cand.FullName}
  }
}
$out | ConvertTo-Json -Compress`;

// Load an .ico/.png/.exe icon file directly (sharper than the shell's icon for the file).
function icoImage(file) {
  if (iconCache[file]) return iconCache[file];
  if (!/\.(ico|png)$/i.test(file)) return null;
  try {
    const img = nativeImage.createFromPath(file);
    if (img.isEmpty()) return null;
    const url = img.resize({ width: 64, height: 64, quality: 'best' }).toDataURL();
    iconCache[file] = url;
    return url;
  } catch {
    return null;
  }
}

async function iconFor(file) {
  if (iconCache[file]) return iconCache[file];
  try {
    const img = await app.getFileIcon(file, { size: 'large' });
    const url = img.toDataURL();
    if (url.length > 100) {
      iconCache[file] = url;
      return url;
    }
  } catch {}
  return null;
}

async function index() {
  const byName = new Map();

  for (const root of START_DIRS()) {
    for (const file of walk(root)) {
      const name = path.basename(file).replace(/\.(lnk|url|appref-ms)$/i, '');
      if (SKIP.test(name)) continue;
      let target = file;
      let iconFile = null;
      if (file.toLowerCase().endsWith('.url')) {
        // Internet shortcuts (Steam, Epic, Battle.net games) name their real icon in IconFile=.
        try {
          const m = fs.readFileSync(file, 'utf8').match(/^IconFile=(.+)$/m);
          if (m && fs.existsSync(m[1].trim())) iconFile = m[1].trim();
        } catch {}
      }
      if (file.toLowerCase().endsWith('.lnk')) {
        try {
          const link = shell.readShortcutLink(file);
          if (link.target && /\.(chm|txt|html?|pdf|url)$/i.test(link.target)) continue;
          target = link.target || file;
        } catch {}
      }
      if (!byName.has(name.toLowerCase())) {
        byName.set(name.toLowerCase(), { id: 'app:' + file, name, path: file, target, iconFile, kind: 'desktop' });
      }
    }
  }

  // Store / packaged apps via Get-StartApps.
  const raw = await ps('Get-StartApps | ConvertTo-Json -Compress');
  let start = [];
  try {
    start = JSON.parse(raw || '[]');
    if (!Array.isArray(start)) start = [start];
  } catch {}
  let logos = store.load('uwp-logos', null);
  const needLogos = !logos || start.some((s) => s.AppID.includes('!') && !(s.AppID in logos));
  if (needLogos) {
    try {
      logos = JSON.parse((await ps(UWP_SCRIPT)) || '{}');
      store.save('uwp-logos', logos);
    } catch {
      logos = logos || {};
    }
  }
  for (const s of start) {
    if (!s.Name || !s.AppID) continue;
    const key = s.Name.toLowerCase();
    if (byName.has(key) || SKIP.test(s.Name)) continue;
    if (!s.AppID.includes('!')) continue; // desktop apps already covered by shortcuts
    byName.set(key, {
      id: 'uwp:' + s.AppID,
      name: s.Name,
      appId: s.AppID,
      kind: 'uwp',
      logo: logos[s.AppID] || null,
    });
  }

  const list = [...byName.values()];
  await Promise.all(
    list.map(async (a) => {
      // Prefer the shortcut's target .exe: .lnk icons often come back as the generic shortcut arrow.
      if (a.kind === 'desktop')
        a.icon =
          (a.iconFile && (icoImage(a.iconFile) || (await iconFor(a.iconFile)))) ||
          (a.target && /\.exe$/i.test(a.target) && fs.existsSync(a.target) && (await iconFor(a.target))) ||
          (await iconFor(a.path));
      else if (a.logo) {
        try {
          a.icon = 'data:image/png;base64,' + fs.readFileSync(a.logo).toString('base64');
        } catch {}
      }
    })
  );
  store.save('app-icons', iconCache);
  apps = list.sort((a, b) => a.name.localeCompare(b.name));
  return apps;
}

function list() {
  return apps.map(({ id, name, icon, kind, path: p, target }) => ({ id, name, icon, kind, path: p, target }));
}

function open(id) {
  const a = apps.find((x) => x.id === id);
  if (!a) return false;
  if (a.kind === 'uwp') {
    execFile('explorer.exe', ['shell:AppsFolder\\' + a.appId]);
  } else {
    shell.openPath(a.path);
  }
  return true;
}

function openAsAdmin(id) {
  const a = apps.find((x) => x.id === id);
  if (!a || a.kind === 'uwp') return false;
  const p = (a.target || a.path).replace(/'/g, "''");
  execFile('powershell.exe', ['-NoProfile', '-Command', `Start-Process -FilePath '${p}' -Verb RunAs`], { windowsHide: true });
  return true;
}

module.exports = { index, list, open, openAsAdmin, iconFor };
