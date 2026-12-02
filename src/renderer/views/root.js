/* Root search: commands registry, apps, calculator, fallback commands, favorites, frecency. */
(() => {
  F.builtins = [];
  F.data = { apps: [], quicklinks: [], aiCommands: [], scripts: [], usage: {}, snippets: [] };

  // register({ id, title, subtitle, icon, keywords, run(opts), group })
  F.register = (cmd) => F.builtins.push(cmd);

  F.loadData = async () => {
    const [apps, quicklinks, aiCommands, scripts, usage, settings] = await Promise.all([
      F.call('apps.list'), F.call('quicklinks.list'), F.call('aiCommands.list'), F.call('scripts.list'),
      F.call('usage.get'), F.call('settings.get'),
    ]);
    Object.assign(F.data, { apps, quicklinks, aiCommands, scripts, usage });
    F.settings = settings;
  };

  // ---------- unified command list ----------
  F.allCommands = (includeDisabled = false) => {
    const s = F.settings;
    const list = [...F.builtins];
    for (const c of F.data.aiCommands) {
      list.push({
        id: 'ai-cmd:' + c.id,
        title: c.name,
        subtitle: 'AI Command',
        icon: { name: c.icon || 'Sparkles', tint: 'purple' },
        keywords: ['ai', 'gpt', 'claude', 'gemini'],
        run: (o) => F.runAiCommand(c, o),
      });
    }
    for (const q of F.data.quicklinks) {
      list.push({
        id: 'ql:' + q.id,
        title: q.name,
        subtitle: 'Quicklink',
        icon: q.icon && /^[A-Z]/.test(q.icon) ? { name: q.icon, tint: 'blue' } : q.icon || { name: 'Link', tint: 'blue' },
        keywords: [q.url],
        run: (o) => F.openQuicklink(q, o),
      });
    }
    for (const sc of F.data.scripts) {
      list.push({
        id: sc.id,
        title: sc.title,
        subtitle: sc.packageName,
        icon: sc.icon,
        keywords: ['script', sc.description],
        run: (o) => F.runScript(sc, o),
      });
    }
    return list
      .filter((c) => includeDisabled || !(s.disabled || []).includes(c.id))
      .map((c) => ({ ...c, alias: (s.aliases || {})[c.id], hotkey: (s.hotkeys || {})[c.id] }));
  };

  F.findCommand = (id) => F.allCommands().find((c) => c.id === id);

  F.runCommand = async (id, opts = {}) => {
    if (id === 'welcome') return F.push(F.welcomeView());
    const app = F.data.apps.find((a) => a.id === id);
    if (app) return openApp(app);
    const cmd = F.findCommand(id) || F.builtins.find((c) => c.id === id);
    if (!cmd) return F.toast('Command not found: ' + id, 'failure');
    F.call('usage.bump', id);
    const u = F.data.usage[id] || { count: 0 };
    F.data.usage[id] = { count: u.count + 1, last: Date.now() };
    return cmd.run(opts);
  };

  function openApp(app) {
    F.call('usage.bump', app.id);
    F.data.usage[app.id] = { count: (F.data.usage[app.id]?.count || 0) + 1, last: Date.now() };
    F.call('apps.open', app.id);
  }

  function frecency(id) {
    const u = F.data.usage[id];
    if (!u) return 0;
    const ageH = (Date.now() - u.last) / 3600e3;
    const recency = ageH < 1 ? 12 : ageH < 24 ? 8 : ageH < 168 ? 4 : 1;
    return Math.min(25, Math.log2(u.count + 1) * 5) + recency;
  }

  // ---------- favorites order ----------
  async function saveFavorites(favorites, focusId) {
    F.settings = await F.call('settings.set', { favorites });
    await F.refresh(true);
    const v = F.view();
    const i = v?._flat ? v._flat.findIndex((x) => x.id === focusId) : -1;
    if (i >= 0) F.select(i);
  }
  function moveFavorite(id, delta) {
    const favs = [...(F.settings.favorites || [])];
    const i = favs.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= favs.length) return;
    [favs[i], favs[j]] = [favs[j], favs[i]];
    return saveFavorites(favs, id);
  }
  F.reorderFavorites = (fromId, toId) => {
    const favs = (F.settings.favorites || []).filter((x) => x !== fromId);
    const at = favs.indexOf(toId);
    const oldAt = (F.settings.favorites || []).indexOf(fromId);
    const newAt = (F.settings.favorites || []).indexOf(toId);
    favs.splice(oldAt < newAt ? at + 1 : at, 0, fromId); // dropping below when dragging down, above when dragging up
    return saveFavorites(favs, fromId);
  };

  // ---------- item builders ----------
  function commonActions(id, title) {
    const s = F.settings;
    const fav = (s.favorites || []).includes(id);
    return [
      {
        title: fav ? 'Remove from Favorites' : 'Add to Favorites',
        icon: fav ? 'StarOff' : 'Star',
        shortcut: 'ctrl+shift+f',
        section: 'Root',
        run: async () => {
          const favorites = fav ? s.favorites.filter((x) => x !== id) : [...(s.favorites || []), id];
          F.settings = await F.call('settings.set', { favorites });
          F.toast(fav ? 'Removed from favorites' : 'Added to favorites');
          F.refresh(true);
        },
      },
      ...(fav
        ? [
            { title: 'Move Up in Favorites', icon: 'ArrowUp', shortcut: 'ctrl+alt+arrowup', section: 'Root', run: () => moveFavorite(id, -1) },
            { title: 'Move Down in Favorites', icon: 'ArrowDown', shortcut: 'ctrl+alt+arrowdown', section: 'Root', run: () => moveFavorite(id, 1) },
          ]
        : []),
      { title: 'Set Alias', icon: 'Type', section: 'Root', run: () => F.push(aliasForm(id, title)) },
      { title: 'Set Hotkey', icon: 'Keyboard', section: 'Root', run: () => F.push(hotkeyForm(id, title)) },
      {
        title: 'Reset Ranking',
        icon: 'RotateCcw',
        section: 'Root',
        run: async () => {
          delete F.data.usage[id];
          F.toast('Ranking reset');
          F.refresh(true);
        },
      },
      {
        title: 'Disable Command',
        icon: 'EyeOff',
        section: 'Root',
        style: 'destructive',
        run: async () => {
          if (!(await F.confirm({ title: `Disable “${title}”?`, message: 'You can re-enable it in Settings → Extensions.', primary: 'Disable', destructive: true }))) return;
          F.settings = await F.call('settings.set', { disabled: [...(s.disabled || []), id] });
          F.refresh();
        },
      },
    ];
  }

  function aliasForm(id, title) {
    return {
      type: 'form',
      title: 'Set Alias — ' + title,
      icon: { name: 'Type', tint: 'gray' },
      enterSubmits: true,
      fields: [{ id: 'alias', title: 'Alias', value: (F.settings.aliases || {})[id] || '', placeholder: 'e.g. ch', info: 'Type the alias in root search to jump straight to this command.' }],
      actions: [
        {
          title: 'Save Alias',
          icon: 'Check',
          run: async (_, v) => {
            const aliases = { ...(F.settings.aliases || {}) };
            const a = (v.values.alias || '').trim();
            if (a) aliases[id] = a;
            else delete aliases[id];
            F.settings = await F.call('settings.set', { aliases });
            F.toast('Alias saved');
            F.pop();
          },
        },
      ],
    };
  }

  function hotkeyForm(id, title) {
    return {
      type: 'form',
      title: 'Set Hotkey — ' + title,
      icon: { name: 'Keyboard', tint: 'gray' },
      fields: [
        { id: 'hotkey', type: 'hotkey', title: 'Hotkey', value: (F.settings.hotkeys || {})[id] || '', info: 'Click the field, then press a key combination (e.g. Ctrl+Alt+G). Backspace clears it. Works system-wide.' },
      ],
      enterSubmits: true,
      actions: [
        {
          title: 'Save Hotkey',
          icon: 'Check',
          run: async (_, v) => {
            const hotkeys = { ...(F.settings.hotkeys || {}) };
            if (v.values.hotkey) hotkeys[id] = v.values.hotkey;
            else delete hotkeys[id];
            F.settings = await F.call('settings.set', { hotkeys });
            const failed = await F.call('hotkeys.failed');
            if (v.values.hotkey && failed.includes(v.values.hotkey)) F.toast('That hotkey is taken by another app', 'failure');
            else {
              F.toast('Hotkey saved');
              F.pop();
            }
          },
        },
      ],
    };
  }

  function commandItem(c) {
    const fav = (F.settings.favorites || []).includes(c.id);
    const acc = [];
    if (c.alias) acc.push({ tag: c.alias });
    if (c.hotkey) acc.push({ text: c.hotkey.replace(/Control/g, 'Ctrl') });
    if (fav) acc.push({ icon: 'Star' });
    acc.push({ text: c.kind === 'app' ? 'Application' : 'Command' });
    return {
      id: c.id,
      title: c.title,
      subtitle: c.subtitle,
      icon: c.icon,
      keywords: c.keywords,
      alias: c.alias,
      accessories: acc,
      actions: [{ title: c.kind === 'app' ? 'Open Application' : 'Open Command', icon: 'CornerDownLeft', run: () => c.run({}) }, ...(c.extraActions || []), ...commonActions(c.id, c.title)],
    };
  }

  function appCommands() {
    const s = F.settings;
    return F.data.apps
      .filter((a) => !(s.disabled || []).includes(a.id))
      .map((a) => ({
        id: a.id,
        kind: 'app',
        title: a.name,
        icon: a.icon || { name: 'AppWindow', tint: 'gray' },
        alias: (s.aliases || {})[a.id],
        hotkey: (s.hotkeys || {})[a.id],
        keywords: [a.name.replace(/[^A-Z]/g, '').toLowerCase()],
        run: () => openApp(a),
        extraActions: [
          a.kind !== 'uwp' && { title: 'Show in Explorer', icon: 'FolderOpen', shortcut: 'ctrl+shift+e', run: () => F.call('files.reveal', a.path) },
          a.kind !== 'uwp' && { title: 'Run as Administrator', icon: 'Shield', shortcut: 'ctrl+shift+enter', run: () => F.call('apps.openAsAdmin', a.id) },
          a.kind !== 'uwp' && { title: 'Copy Path', icon: 'Copy', shortcut: 'ctrl+shift+c', run: () => (F.call('launcher.copy', a.target || a.path), F.toast('Copied path')) },
        ].filter(Boolean),
      }));
  }

  // ---------- calculator ----------
  let currencyReady = false;
  F.setupCurrency = async () => {
    if (currencyReady || !window.math) return;
    const data = await F.call('currency.rates');
    if (!data?.rates) return;
    currencyReady = true;
    try {
      math.createUnit('USD', { aliases: ['usd', 'dollar', 'dollars'] });
    } catch {}
    for (const [code, rate] of Object.entries(data.rates)) {
      if (code === 'USD' || !rate) continue;
      try {
        math.createUnit(code, { definition: `${1 / rate} USD` });
      } catch {}
      try {
        math.createUnit(code.toLowerCase(), { definition: `1 ${code}` });
      } catch {}
    }
    for (const [alias, code] of [['euro', 'EUR'], ['euros', 'EUR'], ['pound', 'GBP'], ['pounds', 'GBP'], ['yen', 'JPY'], ['rupee', 'INR'], ['rupees', 'INR']]) {
      try {
        math.createUnit(alias, { definition: `1 ${code}` });
      } catch {}
    }
  };

  const CURRENCY_CODES = /\b[A-Z]{3}\b/;

  F.calculate = (q) => {
    if (!window.math) return null;
    const raw = q.trim();
    if (!raw || raw.length > 200) return null;
    if (!/\d|\bpi\b|\be\b/.test(raw)) return null;
    if (/^\d+(\.\d+)?$/.test(raw)) return null;
    let expr = raw
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/(\d+(?:\.\d+)?)\s*%\s*of\s*/gi, '($1/100)*')
      .replace(/(\d),(\d{3})\b/g, '$1$2')
      .replace(/\$(\d+(?:\.\d+)?)/g, '$1 USD')
      .replace(/€(\d+(?:\.\d+)?)/g, '$1 EUR')
      .replace(/£(\d+(?:\.\d+)?)/g, '$1 GBP')
      // temperatures: "72 F to C", "20°C in F" (mathjs would read F/C as farad/coulomb)
      .replace(/(\d)\s*°?\s*([FCK])\b/g, (_, d, u) => `${d} ${u === 'K' ? 'K' : 'deg' + u}`)
      .replace(/\b(to|in)\s+°?([FC])\b/gi, (_, w, u) => `${w} deg${u.toUpperCase()}`)
      .replace(/°([FC])\b/g, 'deg$1');
    // upper-case currency codes typed in lower case
    expr = expr.replace(/\b(usd|eur|gbp|jpy|inr|cad|aud|chf|cny|sek|nok|dkk|pln|brl|mxn|krw|try|zar|nzd|sgd|hkd)\b/gi, (m) => m.toUpperCase());
    try {
      const r = math.evaluate(expr);
      if (r === undefined || typeof r === 'function' || r === null) return null;
      let out;
      if (typeof r === 'number') {
        if (!isFinite(r)) return null;
        out = math.format(r, { precision: 14, lowerExp: -9, upperExp: 15 });
      } else if (r && r.type === 'Unit') {
        const isMoney = CURRENCY_CODES.test(r.formatUnits()) && /\b[A-Z]{3}\b/.test(expr);
        out = isMoney ? `${r.toNumber(r.formatUnits()).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${r.formatUnits()}` : math.format(r, { precision: 10 });
      } else if (typeof r === 'boolean') out = String(r);
      else if (r && r.isBigNumber) out = r.toString();
      else if (r && r.isComplex) out = r.toString();
      else return null;
      if (out === raw) return null;
      return { question: raw, answer: out, numeric: typeof r === 'number' ? r : null };
    } catch {
      return null;
    }
  };

  function calcItem(c) {
    const words = c.numeric != null && Math.abs(c.numeric) < 1e15 && Number.isInteger(c.numeric) ? numberToWords(c.numeric) : '';
    return {
      id: 'calc',
      title: c.answer,
      keywords: [],
      html: `<div class="calc" data-calc>
        <div class="calc-side"><div class="calc-val">${F.esc(c.question)}</div><div class="calc-label">Question</div></div>
        <div class="calc-arrow">${F.svg('ArrowRight', 22)}</div>
        <div class="calc-side"><div class="calc-val">${F.esc(c.answer)}</div><div class="calc-label">${F.esc(words || 'Answer')}</div></div>
      </div>`,
      actions: [
        { title: 'Copy Answer', icon: 'Copy', run: () => F.hudCopy(c.answer.replace(/,(?=\d{3})/g, '')) },
        { title: 'Paste Answer', icon: 'ClipboardPaste', run: () => F.call('launcher.paste', c.answer) },
        { title: 'Copy Question and Answer', icon: 'Copy', shortcut: 'ctrl+shift+c', run: () => F.hudCopy(`${c.question} = ${c.answer}`) },
      ],
    };
  }

  function numberToWords(n) {
    if (Math.abs(n) > 999999999999) return '';
    const a = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    const b = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    const chunk = (x) => {
      let s = '';
      if (x >= 100) (s += a[Math.floor(x / 100)] + ' hundred'), (x %= 100), x && (s += ' ');
      if (x >= 20) (s += b[Math.floor(x / 10)]), (x %= 10), x && (s += '-' + a[x]);
      else if (x) s += a[x];
      return s;
    };
    if (n === 0) return 'zero';
    const neg = n < 0;
    n = Math.abs(n);
    const parts = [];
    for (const [v, w] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand'], [1, '']]) {
      if (n >= v) {
        parts.push(chunk(Math.floor(n / v)) + (w ? ' ' + w : ''));
        n %= v;
      }
    }
    const s = (neg ? 'minus ' : '') + parts.join(' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  F.hudCopy = async (text, msg = 'Copied to Clipboard') => {
    await F.call('launcher.copy', text);
    F.hud(msg);
  };

  // ---------- fallback commands ----------
  function fallbacks(q) {
    const items = [
      {
        id: 'fb-ai',
        title: `Ask AI`,
        subtitle: q,
        icon: { name: 'Sparkles', tint: 'purple' },
        accessories: [{ text: 'Tab' }],
        actions: [{ title: 'Ask AI', icon: 'Sparkles', run: () => F.runCommand('quick-ai', { query: q }) }],
      },
      {
        id: 'fb-google',
        title: 'Search Google',
        subtitle: q,
        icon: { name: 'Search', tint: 'blue' },
        actions: [{ title: 'Search Google', icon: 'Globe', run: () => F.call('shell.openUrl', 'https://www.google.com/search?q=' + encodeURIComponent(q)) }],
      },
      {
        id: 'fb-files',
        title: 'Search Files',
        subtitle: q,
        icon: { name: 'FileSearch', tint: 'teal' },
        actions: [{ title: 'Search Files', icon: 'Search', run: () => F.runCommand('search-files', { query: q }) }],
      },
      {
        id: 'fb-chat',
        title: 'Start AI Chat',
        subtitle: q,
        icon: { name: 'MessagesSquare', tint: 'purple' },
        actions: [{ title: 'Start AI Chat', icon: 'MessagesSquare', run: () => F.runCommand('ai-chat', { query: q, send: true }) }],
      },
      {
        id: 'fb-clip',
        title: 'Search Clipboard History',
        subtitle: q,
        icon: { name: 'Clipboard', tint: 'orange' },
        actions: [{ title: 'Search Clipboard', icon: 'Clipboard', run: () => F.runCommand('clipboard-history', { query: q }) }],
      },
    ];
    return items;
  }

  function urlItem(q) {
    const t = q.trim();
    if (/\s/.test(t)) return null;
    let url = null;
    if (/^https?:\/\/\S+$/i.test(t)) url = t;
    else if (/^(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?(\/\S*)?$/i.test(t) && /\.[a-z]{2,}(?::\d+)?(\/|$)/i.test(t)) url = 'https://' + t;
    else if (/^localhost:\d+/.test(t)) url = 'http://' + t;
    if (!url) return null;
    return {
      id: 'open-url',
      title: 'Open URL',
      subtitle: url,
      icon: { name: 'Globe', tint: 'blue' },
      actions: [
        { title: 'Open in Browser', icon: 'Globe', run: () => F.call('shell.openUrl', url) },
        { title: 'Copy URL', icon: 'Copy', run: () => F.hudCopy(url) },
      ],
    };
  }

  // ---------- root view ----------
  F.rootView = () => ({
    id: 'root',
    type: 'list',
    title: 'Flare',
    icon: { name: 'Zap', tint: 'red' },
    placeholder: 'Search for apps and commands…',
    filter: false,
    onReorder: (from, to) => F.reorderFavorites(from.id, to.id),
    backspacePops: false,
    load(q) {
      const s = F.settings;
      const cmds = F.allCommands();
      const appsList = appCommands();
      const all = [...cmds, ...appsList];
      const sections = [];
      const query = q.trim();

      if (!query) {
        const favIds = s.favorites || [];
        const favs = favIds.map((id) => all.find((c) => c.id === id)).filter(Boolean);
        if (favs.length) sections.push({ title: 'Favorites', items: favs.map((c) => ({ ...commandItem(c), drag: 'favorites' })) });
        if (s.showRecent !== false) {
          const recent = Object.entries(F.data.usage)
            .filter(([id]) => !favIds.includes(id))
            .sort((a, b) => b[1].last - a[1].last)
            .slice(0, 6)
            .map(([id]) => all.find((c) => c.id === id))
            .filter(Boolean);
          if (recent.length) sections.push({ title: 'Suggestions', items: recent.map(commandItem) });
        }
        const rest = cmds.filter((c) => !favIds.includes(c.id)).sort((a, b) => a.title.localeCompare(b.title));
        sections.push({ title: 'Commands', items: rest.map(commandItem) });
        return sections;
      }

      const calc = F.calculate(query);
      if (calc) sections.push({ title: 'Calculator', items: [calcItem(calc)] });
      const url = urlItem(query);
      if (url) sections.push({ items: [url] });

      const scored = [];
      for (const c of all) {
        const sc = F.match(query, c);
        if (sc > 0) scored.push([sc + frecency(c.id) + (c.kind === 'app' ? 2 : 0), c]);
      }
      scored.sort((a, b) => b[0] - a[0]);
      if (scored.length) sections.push({ title: 'Results', items: scored.slice(0, 40).map(([, c]) => commandItem(c)) });

      sections.push({ title: `Use “${query.length > 30 ? query.slice(0, 30) + '…' : query}” with…`, items: fallbacks(query) });
      return sections;
    },
    onKey(e, combo) {
      if (combo === 'tab' && F.el.search.value.trim()) {
        F.runCommand('quick-ai', { query: F.el.search.value.trim() });
        return true;
      }
    },
  });

  // ---------- generic argument form for commands with inputs ----------
  F.argumentsForm = ({ title, icon, args, submit, submitTitle = 'Run' }) => ({
    type: 'form',
    title,
    icon,
    enterSubmits: true,
    fields: args.map((a, i) => ({ id: 'a' + i, title: a.placeholder || 'Argument ' + (i + 1), placeholder: a.placeholder + (a.optional ? ' (optional)' : ''), type: a.type === 'password' ? 'password' : 'text' })),
    actions: [
      {
        title: submitTitle,
        icon: 'CornerDownLeft',
        run: (_, v) => {
          const vals = args.map((a, i) => v.values['a' + i] || '');
          const missing = args.findIndex((a, i) => !a.optional && !vals[i]);
          if (missing >= 0) return F.toast(`${args[missing].placeholder || 'Argument'} is required`, 'failure');
          submit(vals);
        },
      },
    ],
  });
})();
