// Dev-only smoke test: FLARE_SMOKE=<output dir> npx electron .
// Drives the launcher through its main views, saving a screenshot of each and logging renderer errors.
const fs = require('fs');
const path = require('path');

module.exports = async function smoke(launcher, show, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const wc = launcher.webContents;
  const errors = [];
  wc.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 3) errors.push(e.message);
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (code) => wc.executeJavaScript(code).catch((e) => errors.push('exec: ' + e.message));
  const shot = async (name) => {
    await wait(700);
    const img = await wc.capturePage();
    fs.writeFileSync(path.join(outDir, name + '.png'), img.toPNG());
  };
  const type = (q) => js(`F.el.search.value=${JSON.stringify(q)};F.el.search.dispatchEvent(new Event('input'));`);
  const key = (k, mods = {}) => js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},code:'',bubbles:true,ctrlKey:${!!mods.ctrl},shiftKey:${!!mods.shift}}))`);

  await wait(2500);
  show();
  // FLARE_SMOKE_LOOK=rosepine shoots everything in that theme without glass (page copy only, nothing saved).
  if (process.env.FLARE_SMOKE_LOOK) await js(`F.settings = { ...F.settings, theme: ${JSON.stringify(process.env.FLARE_SMOKE_LOOK)}, glass: false }; F.applyTheme()`);
  await js('F.popToRoot()');
  await shot('01-root');
  await type('calc');
  await shot('02-search');
  await type('5 km to miles');
  await shot('03-calc-units');
  await type('100 usd to eur');
  await shot('04-calc-currency');
  await type('clip');
  await key('k', { ctrl: true });
  await shot('05-action-panel');
  await key('Escape');
  await js("F.popToRoot(); F.runCommand('clipboard-history')");
  await shot('06-clipboard');
  await js("F.popToRoot(); F.runCommand('emoji')");
  await shot('07-emoji');
  await wait(2500);
  errors.push('emojiProbe: ' + (await js(`JSON.stringify({id: F.view().id, flat: F.view()._flat && F.view()._flat.length, sections: F.view()._sections && F.view()._sections.length, body: F.el.body.className, cells: document.querySelectorAll('.grid-cell').length, loading: !F.el.progress.classList.contains('hidden')})`)));
  await shot('07b-emoji-later');
  await js("F.popToRoot(); F.runCommand('search-snippets')");
  await shot('08-snippets');
  await js("F.popToRoot(); F.runCommand('switch-windows')");
  await shot('09-windows');
  await js("F.popToRoot(); F.runCommand('settings', {tab:'ai'})");
  await shot('10-settings-ai');
  await js("F.popToRoot(); F.runCommand('settings', {tab:'general'})");
  await shot('10b-settings-general');
  await js("F.view().tab='extensions'; F.refresh()");
  await shot('11-settings-ext');
  await js("F.popToRoot(); F.runCommand('feature-tour')");
  await shot('12-tour');
  await js("F.popToRoot(); F.runCommand('ai-chat')");
  await shot('13-ai-chat');
  await js("F.popToRoot(); F.runCommand('search-files', {query:'png'})");
  await wait(800);
  await shot('14-files');
  await js("F.popToRoot(); F.runCommand('create-snippet')");
  await shot('15-form');
  await js("F.popToRoot(); F.push(F.welcomeView())");
  await shot('16-welcome');
  await js("F.popToRoot(); F.runCommand('kill-process')");
  await wait(1500);
  await shot('17-processes');
  // FLARE_SMOKE_THEMES=rosepine,dark,… also shoots root search in each theme, with and without glass.
  // Only the page's copy of the settings changes; nothing is saved.
  for (const theme of (process.env.FLARE_SMOKE_THEMES || '').split(',').filter(Boolean)) {
    for (const glass of [false, true]) {
      await js(`F.settings = { ...F.settings, theme: ${JSON.stringify(theme)}, glass: ${glass} }; F.applyTheme(); F.popToRoot(); F.refresh(true)`);
      await shot(`theme-${theme}${glass ? '-glass' : ''}`);
    }
    await key('k', { ctrl: true });
    await shot(`theme-${theme}-actions`);
    await key('Escape');
  }
  if (process.env.FLARE_SMOKE_THEMES) await js(`F.call('settings.get').then((s) => { F.settings = s; F.applyTheme(); F.popToRoot(); })`);
  const state = await js(`(async () => { const t = performance.now(); const n = (await F.call('emoji.list')).length; return JSON.stringify({apps: F.data.apps.length, cmds: F.allCommands().length, emoji: n, emojiMs: Math.round(performance.now() - t), theme: document.documentElement.dataset.theme, koffi: (await F.call('platform.info')).koffi, forcedColors: matchMedia('(forced-colors: active)').matches, prefersDark: matchMedia('(prefers-color-scheme: dark)').matches}); })()`);
  const { globalShortcut } = require('electron');
  const altSpace = globalShortcut.isRegistered('Alt+Space');
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify({ errors, state, altSpace }, null, 2));
  console.log('[smoke] done', outDir, 'errors:', errors.length);
};
