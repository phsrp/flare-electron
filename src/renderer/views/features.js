/* Built-in commands and their views. */
(() => {
  const T = (name, tint) => ({ name, tint });
  const copy = (text, msg) => F.hudCopy(text, msg);

  const metaHTML = (rows) =>
    `<div class="meta">${rows
      .filter((r) => r && r[1] !== undefined && r[1] !== null && r[1] !== '')
      .map(([k, v]) => `<div class="meta-row"><div class="meta-label">${F.esc(k)}</div><div class="meta-value">${F.esc(v)}</div></div>`)
      .join('')}</div>`;

  // ================================================================ Clipboard History
  F.register({
    id: 'clipboard-history',
    title: 'Clipboard History',
    subtitle: 'Clipboard',
    icon: T('Clipboard', 'orange'),
    keywords: ['paste', 'copy', 'history'],
    run: (o) => F.push(clipboardView(o.query)),
  });

  function clipboardView(query = '') {
    const filter = { value: 'all' };
    const view = {
      id: 'clipboard',
      type: 'list',
      title: 'Clipboard History',
      icon: T('Clipboard', 'orange'),
      placeholder: 'Type to filter entries…',
      query,
      detail: (it) => it.detailHTML,
      accessory: {
        value: 'all',
        tooltip: 'Filter by type',
        options: [
          { value: 'all', title: 'All Types' }, { value: 'pinned', title: 'Pinned' }, { value: 'text', title: 'Text' },
          { value: 'image', title: 'Images' }, { value: 'link', title: 'Links' }, { value: 'color', title: 'Colors' }, { value: 'file', title: 'Files' },
        ],
        onChange: (v) => (filter.value = v),
      },
      empty: { icon: T('Clipboard', 'orange'), title: 'Clipboard is empty', description: 'Copy something and it will show up here.' },
      async load() {
        const list = await F.call('clipboard.list');
        const f = filter.value;
        const items = list
          .filter((c) => f === 'all' || (f === 'pinned' ? c.pinned : c.type === f))
          .map(clipItem);
        const pinned = items.filter((i) => i.entry.pinned);
        const rest = items.filter((i) => !i.entry.pinned);
        return [
          { title: 'Pinned', items: pinned },
          { title: rest.length ? `Today & Earlier · ${rest.length} entries` : '', items: rest },
        ];
      },
      onMount() {
        view.off = F.on('clipboard-changed', () => F.refresh(true));
      },
      onUnmount() {
        view.off?.();
      },
    };
    return view;
  }

  function clipItem(c) {
    const isImg = c.type === 'image';
    const title = isImg ? `Image (${c.width}×${c.height})` : c.text.replace(/\s+/g, ' ').trim().slice(0, 120);
    const icon =
      c.type === 'color' ? { color: c.text.trim() } : isImg ? 'Image' : c.type === 'link' ? 'Link' : c.type === 'file' ? 'File' : 'Type';
    const words = isImg ? null : (c.text.trim().match(/\S+/g) || []).length;
    const preview = isImg
      ? `<div class="preview-img"><img src="${F.esc(c.thumb)}"/></div>`
      : c.type === 'color'
        ? `<div class="preview-color" style="background:${F.esc(c.text.trim())}"></div><pre class="preview-text">${F.esc(c.text)}</pre>`
        : `<pre class="preview-text">${F.esc(c.text.slice(0, 5000))}</pre>`;
    return {
      id: c.id,
      entry: c,
      title,
      icon,
      keywords: isImg ? ['image', c.source || ''] : [c.text.slice(0, 2000), c.source || ''],
      accessories: c.pinned ? [{ icon: 'Pin' }] : [],
      detailHTML:
        preview +
        metaHTML([
          ['Application', c.source],
          ['Content type', { text: 'Text', image: 'Image', link: 'Link', color: 'Color', file: 'File' }[c.type]],
          isImg ? ['Dimensions', `${c.width}×${c.height}`] : ['Characters', c.text.length.toLocaleString()],
          ['Words', words],
          ['Times copied', c.count],
          ['Last copied', new Date(c.time).toLocaleString()],
        ]),
      actions: [
        { title: 'Paste to Active App', icon: 'ClipboardPaste', run: () => F.call('clipboard.paste', c.id) },
        { title: 'Copy to Clipboard', icon: 'Copy', run: async () => (await F.call('clipboard.copy', c.id), F.hud('Copied to Clipboard')) },
        !isImg && { title: 'Paste as Plain Text', icon: 'Type', shortcut: 'ctrl+shift+enter', run: () => F.call('clipboard.paste', c.id, true) },
        c.type === 'link' && { title: 'Open Link', icon: 'Globe', shortcut: 'ctrl+o', run: () => F.call('shell.openUrl', c.text.trim()) },
        c.type === 'file' && { title: 'Open File', icon: 'File', shortcut: 'ctrl+o', run: () => F.call('files.open', c.files[0]) },
        { title: c.pinned ? 'Unpin Entry' : 'Pin Entry', icon: c.pinned ? 'PinOff' : 'Pin', shortcut: 'ctrl+shift+p', run: async () => (await F.call('clipboard.pin', c.id), F.refresh(true)) },
        !isImg && { title: 'Save as Snippet', icon: 'FileText', shortcut: 'ctrl+s', run: () => F.push(snippetForm({ text: c.text, name: c.text.slice(0, 30) })) },
        !isImg && { title: 'Ask AI About This', icon: 'Sparkles', shortcut: 'ctrl+j', run: () => F.runCommand('ai-chat', { attachText: c.text }) },
        { title: 'Delete Entry', icon: 'Trash2', style: 'destructive', shortcut: 'ctrl+x', run: async () => (await F.call('clipboard.remove', c.id), F.refresh(true)) },
        {
          title: 'Delete All Entries',
          icon: 'Trash2',
          style: 'destructive',
          shortcut: 'ctrl+shift+x',
          run: async () => {
            if (await F.confirm({ title: 'Delete all clipboard history?', message: 'Pinned entries are kept. This cannot be undone.', primary: 'Delete All', destructive: true })) {
              await F.call('clipboard.clear');
              F.refresh();
            }
          },
        },
      ].filter(Boolean),
    };
  }

  // ================================================================ Snippets
  F.register({ id: 'search-snippets', title: 'Search Snippets', subtitle: 'Snippets', icon: T('FileText', 'yellow'), keywords: ['text expansion', 'template'], run: () => F.push(snippetsView()) });
  F.register({ id: 'create-snippet', title: 'Create Snippet', subtitle: 'Snippets', icon: T('FilePlus', 'yellow'), run: () => F.push(snippetForm()) });

  function snippetsView() {
    return {
      id: 'snippets',
      type: 'list',
      title: 'Search Snippets',
      icon: T('FileText', 'yellow'),
      placeholder: 'Search snippets…',
      detail: (it) => `<pre class="preview-text">${F.esc(it.s.text)}</pre>` + metaHTML([['Name', it.s.name], ['Keyword', it.s.keyword]]),
      empty: { icon: T('FileText', 'yellow'), title: 'No snippets', description: 'Press Ctrl+N to create one.' },
      async load() {
        const list = await F.call('snippets.list');
        return [{ items: list.map(snippetItem) }];
      },
      extraActions: () => [{ title: 'Create Snippet', icon: 'Plus', shortcut: 'ctrl+n', run: () => F.push(snippetForm()) }],
    };
  }

  function snippetItem(s) {
    return {
      id: s.id,
      s,
      title: s.name,
      subtitle: s.text.replace(/\s+/g, ' ').slice(0, 60),
      icon: 'FileText',
      keywords: [s.keyword || '', s.text],
      accessories: s.keyword ? [{ tag: s.keyword }] : [],
      actions: [
        { title: 'Paste Snippet', icon: 'ClipboardPaste', run: () => F.call('snippets.paste', s.id) },
        { title: 'Copy Snippet', icon: 'Copy', run: async () => copy(await F.call('snippets.render', s.text)) },
        { title: 'Edit Snippet', icon: 'Pencil', shortcut: 'ctrl+e', run: () => F.push(snippetForm(s)) },
        { title: 'Duplicate Snippet', icon: 'Copy', shortcut: 'ctrl+d', run: () => F.push(snippetForm({ ...s, id: undefined, name: s.name + ' copy', keyword: '' })) },
        {
          title: 'Delete Snippet',
          icon: 'Trash2',
          style: 'destructive',
          shortcut: 'ctrl+x',
          run: async () => {
            if (await F.confirm({ title: `Delete “${s.name}”?`, primary: 'Delete', destructive: true })) {
              await F.call('snippets.remove', s.id);
              F.refresh(true);
            }
          },
        },
      ],
    };
  }

  function snippetForm(s = {}) {
    return {
      type: 'form',
      title: s.id ? 'Edit Snippet' : 'Create Snippet',
      icon: T('FileText', 'yellow'),
      fields: [
        { id: 'name', title: 'Name', value: s.name || '', placeholder: 'Email signature' },
        { id: 'text', type: 'textarea', title: 'Snippet', value: s.text || '', rows: 8, info: 'Placeholders: {clipboard} {date} {time} {datetime} {day} {iso} {uuid} {random:1-100} {cursor}' },
        { id: 'keyword', title: 'Keyword', value: s.keyword || '', placeholder: ';sig', info: 'Type this keyword anywhere to expand the snippet.' },
      ],
      actions: [
        {
          title: 'Save Snippet',
          icon: 'Check',
          run: async (_, v) => {
            const { name, text, keyword } = v.values;
            if (!name || !text) return F.toast('Name and snippet are required', 'failure');
            await F.call('snippets.save', { id: s.id, name, text, keyword: (keyword || '').trim() });
            F.toast('Snippet saved');
            F.pop();
          },
        },
      ],
    };
  }

  // ================================================================ Quicklinks
  F.register({ id: 'search-quicklinks', title: 'Search Quicklinks', subtitle: 'Quicklinks', icon: T('Link', 'blue'), run: () => F.push(quicklinksView()) });
  F.register({ id: 'create-quicklink', title: 'Create Quicklink', subtitle: 'Quicklinks', icon: T('Link2', 'blue'), run: () => F.push(quicklinkForm()) });

  F.openQuicklink = (q, o = {}) => {
    const fill = (val) => {
      const url = q.url.replace(/\{query\}/g, /^https?:/.test(q.url) ? encodeURIComponent(val) : val);
      if (/^https?:|^[a-z-]+:/i.test(url)) F.call('shell.openUrl', url);
      else F.call('shell.openPath', url);
    };
    if (!q.url.includes('{query}')) return fill('');
    if (o.query) return fill(o.query);
    F.push(F.argumentsForm({ title: q.name, icon: { name: 'Link', tint: 'blue' }, args: [{ placeholder: 'Query' }], submitTitle: 'Open Quicklink', submit: ([v]) => fill(v) }));
  };

  function quicklinksView() {
    return {
      id: 'quicklinks',
      type: 'list',
      title: 'Search Quicklinks',
      icon: T('Link', 'blue'),
      async load() {
        const list = await F.call('quicklinks.list');
        return [
          {
            items: list.map((q) => ({
              id: q.id,
              title: q.name,
              subtitle: q.url,
              icon: q.icon && /^[A-Z]/.test(q.icon) ? q.icon : q.icon || 'Link',
              actions: [
                { title: 'Open Quicklink', icon: 'Globe', run: () => F.openQuicklink(q) },
                { title: 'Edit Quicklink', icon: 'Pencil', shortcut: 'ctrl+e', run: () => F.push(quicklinkForm(q)) },
                { title: 'Copy Link', icon: 'Copy', shortcut: 'ctrl+shift+c', run: () => copy(q.url) },
                {
                  title: 'Delete Quicklink',
                  icon: 'Trash2',
                  style: 'destructive',
                  shortcut: 'ctrl+x',
                  run: async () => {
                    if (await F.confirm({ title: `Delete “${q.name}”?`, primary: 'Delete', destructive: true })) {
                      await F.call('quicklinks.remove', q.id);
                      await F.loadData();
                      F.refresh(true);
                    }
                  },
                },
              ],
            })),
          },
        ];
      },
      extraActions: () => [{ title: 'Create Quicklink', icon: 'Plus', shortcut: 'ctrl+n', run: () => F.push(quicklinkForm()) }],
    };
  }

  function quicklinkForm(q = {}) {
    return {
      type: 'form',
      title: q.id ? 'Edit Quicklink' : 'Create Quicklink',
      icon: T('Link', 'blue'),
      enterSubmits: true,
      fields: [
        { id: 'name', title: 'Name', value: q.name || '', placeholder: 'Search Docs' },
        { id: 'url', title: 'Link', value: q.url || '', placeholder: 'https://example.com/search?q={query}', info: 'Use {query} where the search text goes. Folders and files (C:\\…) work too.' },
        { id: 'icon', title: 'Icon', value: q.icon || '', placeholder: 'Emoji or Lucide icon name, e.g. 🔎 or Globe' },
      ],
      actions: [
        {
          title: 'Save Quicklink',
          icon: 'Check',
          run: async (_, v) => {
            if (!v.values.name || !v.values.url) return F.toast('Name and link are required', 'failure');
            await F.call('quicklinks.save', { id: q.id, name: v.values.name, url: v.values.url, icon: v.values.icon });
            await F.loadData();
            F.toast('Quicklink saved');
            F.pop();
          },
        },
      ],
    };
  }

  // ================================================================ File search
  F.register({ id: 'search-files', title: 'Search Files', subtitle: 'File Search', icon: T('FileSearch', 'teal'), keywords: ['find', 'documents', 'folder'], run: (o) => F.push(filesView(o.query)) });

  const iconCache = new Map();
  async function fileIcon(p) {
    const ext = p.includes('.') ? p.split('.').pop().toLowerCase() : '';
    const key = ['exe', 'lnk', 'ico'].includes(ext) ? p : ext || p;
    if (!iconCache.has(key)) iconCache.set(key, await F.call('files.icon', p));
    return iconCache.get(key);
  }

  function filesView(query = '') {
    return {
      id: 'files',
      type: 'list',
      title: 'Search Files',
      icon: T('FileSearch', 'teal'),
      placeholder: 'Search files, or type a path like C:\\…',
      query,
      filter: false,
      debounce: 120,
      empty: { icon: T('FileSearch', 'teal'), title: 'Search your files', description: 'Desktop, Documents, Downloads, Pictures, Videos, Music and extra folders from Settings are indexed.' },
      detail: async (it) => {
        const [st, pv] = await Promise.all([F.call('files.stat', it.path), F.call('files.preview', it.path)]);
        const top = pv?.image ? `<div class="preview-img"><img src="${pv.image}"/></div>` : pv?.text ? `<pre class="preview-text">${F.esc(pv.text)}</pre>` : `<div class="preview-icon">${F.icon(it.icon, 72)}</div>`;
        return top + metaHTML([['Name', it.title], ['Where', it.path.replace(/[\\/][^\\/]+$/, '')], ['Kind', it.dir ? 'Folder' : (it.title.split('.').pop() || '').toUpperCase() + ' file'], st && !st.dir ? ['Size', F.bytes(st.size)] : null, st ? ['Modified', new Date(st.mtime).toLocaleString()] : null, st ? ['Created', new Date(st.ctime).toLocaleString()] : null].filter(Boolean));
      },
      async load(q) {
        if (!q.trim()) return [];
        const results = await F.call('files.search', q);
        const items = await Promise.all(
          results.map(async (r) => ({
            id: r.path,
            path: r.path,
            dir: r.dir,
            title: r.name,
            subtitle: r.path.replace(/^C:\\Users\\[^\\]+/i, '~').replace(/[\\/][^\\/]+$/, ''),
            icon: r.dir ? T('Folder', 'blue') : (await fileIcon(r.path)) || 'File',
            actions: [
              { title: 'Open', icon: 'FolderOpen', run: () => F.call('files.open', r.path) },
              { title: 'Show in Explorer', icon: 'Folder', run: () => F.call('files.reveal', r.path) },
              { title: 'Copy Path', icon: 'Copy', shortcut: 'ctrl+shift+c', run: () => copy(r.path) },
              { title: 'Copy File', icon: 'Files', shortcut: 'ctrl+shift+.', run: async () => (await F.call('files.copyFile', r.path), F.hud('File copied')) },
              { title: 'Copy Name', icon: 'Type', shortcut: 'ctrl+shift+n', run: () => copy(r.name) },
              !r.dir && {
                title: 'Ask AI About This File',
                icon: 'Sparkles',
                shortcut: 'ctrl+j',
                run: async () => {
                  const pv = await F.call('files.preview', r.path);
                  if (pv?.text) F.runCommand('ai-chat', { attachText: `File: ${r.name}\n\n${pv.text}` });
                  else if (pv?.image) F.runCommand('ai-chat', { attachImage: pv.image });
                  else F.toast('Only text and image files can be sent to AI', 'failure');
                },
              },
              {
                title: 'Move to Recycle Bin',
                icon: 'Trash2',
                style: 'destructive',
                shortcut: 'ctrl+x',
                run: async () => {
                  if (await F.confirm({ title: `Move “${r.name}” to the Recycle Bin?`, primary: 'Move to Recycle Bin', destructive: true })) {
                    await F.call('files.trash', r.path);
                    F.toast('Moved to Recycle Bin');
                    F.refresh();
                  }
                },
              },
            ].filter(Boolean),
          }))
        );
        return [{ title: `${items.length} results`, items }];
      },
    };
  }

  // ================================================================ Emoji & Symbols
  F.register({ id: 'emoji', title: 'Search Emoji & Symbols', subtitle: 'Emoji', icon: T('Smile', 'yellow'), keywords: ['emoji', 'symbol', 'unicode'], run: () => F.push(emojiView()) });

  let emojiCache = null;
  const GROUPS = ['Smileys & Emotion', 'People & Body', '', 'Animals & Nature', 'Food & Drink', 'Travel & Places', 'Activities', 'Objects', 'Symbols', 'Flags'];
  const SYMBOLS = '→ ← ↑ ↓ ↔ ⇒ ⇐ ⇧ ⌘ ⌥ ⌃ ⏎ ⌫ ✓ ✔ ✗ ✘ • · … — – ° ± × ÷ ≈ ≠ ≤ ≥ ∞ √ ∑ π µ Ω ∆ € £ ¥ ¢ © ® ™ § ¶ † ‡ ★ ☆ ♥ ♦ ♣ ♠ ☀ ☁ ☂ ☃ ⚡ ♪ ♫ ☑ ☐ ¯\\_(ツ)_/¯ ( ͡° ͜ʖ ͡°) (╯°□°)╯︵ ┻━┻'.split(' ');

  function emojiView() {
    const group = { value: 'all' };
    return {
      id: 'emoji',
      type: 'grid',
      columns: 9,
      title: 'Search Emoji & Symbols',
      icon: T('Smile', 'yellow'),
      placeholder: 'Search emoji and symbols…',
      filter: false,
      accessory: {
        value: 'all',
        options: [{ value: 'all', title: 'All Categories' }, { value: 'recent', title: 'Recently Used' }, ...GROUPS.map((g, i) => g && { value: String(i), title: g }).filter(Boolean), { value: 'sym', title: 'Text Symbols' }],
        onChange: (v) => (group.value = v),
      },
      async load(q) {
        if (!emojiCache) emojiCache = await F.call('emoji.list');
        const recent = JSON.parse(localStorage.getItem('recentEmoji') || '[]');
        const ql = q.toLowerCase().trim();
        const toItem = (e) => ({
          id: e.u,
          title: e.l,
          content: `<span class="emoji-big">${F.esc(e.u)}</span>`,
          actions: [
            { title: 'Paste Emoji', icon: 'ClipboardPaste', run: () => useEmoji(e.u, true) },
            { title: 'Copy Emoji', icon: 'Copy', run: () => useEmoji(e.u, false) },
            { title: 'Copy Name', icon: 'Type', shortcut: 'ctrl+shift+c', run: () => copy(e.l) },
          ],
        });
        const symbols = SYMBOLS.map((s) => ({ u: s, l: 'symbol ' + s, t: '' }));
        if (group.value === 'sym') return [{ title: 'Text Symbols', items: symbols.map(toItem) }];
        if (group.value === 'recent') return [{ title: 'Recently Used', items: recent.map((u) => emojiCache.find((e) => e.u === u) || { u, l: u, t: '' }).map(toItem) }];
        let list = emojiCache;
        if (group.value !== 'all') list = list.filter((e) => String(e.g) === group.value);
        if (ql) {
          list = [...list, ...symbols]
            .map((e) => [Math.max(F.score(ql, e.l), F.score(ql, e.t) - 10), e])
            .filter(([s]) => s > 20)
            .sort((a, b) => b[0] - a[0])
            .map(([, e]) => e);
          return [{ items: list.slice(0, 300).map(toItem) }];
        }
        const sections = [];
        if (group.value === 'all' && recent.length) sections.push({ title: 'Recently Used', items: recent.slice(0, 18).map((u) => emojiCache.find((e) => e.u === u) || { u, l: u }).map(toItem) });
        const byGroup = new Map();
        for (const e of list) {
          if (!byGroup.has(e.g)) byGroup.set(e.g, []);
          byGroup.get(e.g).push(e);
        }
        for (const [g, es] of byGroup) sections.push({ title: GROUPS[g], items: es.map(toItem) });
        return sections;
      },
    };
  }

  function useEmoji(u, paste) {
    const recent = JSON.parse(localStorage.getItem('recentEmoji') || '[]').filter((x) => x !== u);
    recent.unshift(u);
    localStorage.setItem('recentEmoji', JSON.stringify(recent.slice(0, 36)));
    if (paste) F.call('launcher.paste', u);
    else copy(u);
  }

  // ================================================================ Window switcher
  F.register({ id: 'switch-windows', title: 'Switch Windows', subtitle: 'Window Management', icon: T('AppWindow', 'indigo'), keywords: ['alt tab', 'focus', 'windows'], run: () => F.push(windowsView()) });

  function windowsView() {
    return {
      id: 'windows',
      type: 'list',
      title: 'Switch Windows',
      icon: T('AppWindow', 'indigo'),
      placeholder: 'Search open windows…',
      async load() {
        const wins = await F.call('windows.list');
        const items = await Promise.all(
          wins.map(async (w) => ({
            id: String(w.hwnd),
            title: w.title,
            subtitle: (w.path.split('\\').pop() || '').replace(/\.exe$/i, ''),
            icon: (w.path && (await fileIcon(w.path))) || 'AppWindow',
            keywords: [w.path.split('\\').pop() || ''],
            accessories: w.minimized ? [{ text: 'Minimized' }] : [],
            actions: [
              { title: 'Switch to Window', icon: 'AppWindow', run: () => F.call('windows.focus', w.hwnd) },
              { title: 'Close Window', icon: 'X', shortcut: 'ctrl+w', style: 'destructive', run: async () => (await F.call('windows.close', w.hwnd), await F.sleep(250), F.refresh(true)) },
              { title: 'Copy Title', icon: 'Copy', shortcut: 'ctrl+shift+c', run: () => copy(w.title) },
            ],
          }))
        );
        return [{ title: `${items.length} windows`, items }];
      },
    };
  }

  // ================================================================ Processes
  F.register({ id: 'kill-process', title: 'Kill Process', subtitle: 'System', icon: T('Cpu', 'red'), keywords: ['task manager', 'quit app', 'end task', 'force quit'], run: () => F.push(processView()) });

  function processView() {
    return {
      id: 'processes',
      type: 'list',
      title: 'Kill Process',
      icon: T('Cpu', 'red'),
      placeholder: 'Search processes…',
      async load() {
        const list = await F.call('system.processes');
        const groups = new Map();
        for (const p of list) {
          const g = groups.get(p.name) || { ...p, pids: [], mem: 0 };
          g.pids.push(p.pid);
          g.mem += p.mem || 0;
          groups.set(p.name, g);
        }
        const items = await Promise.all(
          [...groups.values()]
            .sort((a, b) => b.mem - a.mem)
            .map(async (p) => ({
              id: p.name,
              title: p.name,
              subtitle: p.title || (p.pids.length > 1 ? `${p.pids.length} processes` : `PID ${p.pid}`),
              icon: (p.path && (await fileIcon(p.path))) || 'Cpu',
              accessories: [{ text: F.bytes(p.mem) }],
              actions: [
                {
                  title: 'Kill Process',
                  icon: 'X',
                  style: 'destructive',
                  run: async () => {
                    if (!(await F.confirm({ title: `Kill ${p.name}?`, message: `Ends ${p.pids.length} process(es). Unsaved work will be lost.`, primary: 'Kill', destructive: true }))) return;
                    for (const pid of p.pids) await F.call('system.kill', pid);
                    F.toast(`Killed ${p.name}`);
                    F.refresh();
                  },
                },
                p.path && { title: 'Show in Explorer', icon: 'Folder', run: () => F.call('files.reveal', p.path) },
                { title: 'Copy PID', icon: 'Copy', shortcut: 'ctrl+shift+c', run: () => copy(p.pids.join(', ')) },
                { title: 'Refresh', icon: 'RefreshCw', shortcut: 'ctrl+r', run: () => F.refresh(true) },
              ].filter(Boolean),
            }))
        );
        return [{ title: `${items.length} apps`, items }];
      },
    };
  }

  // ================================================================ System commands
  const SYSTEM = [
    ['lock', 'Lock Screen', 'Lock', 'gray', ['lock computer']],
    ['sleep', 'Sleep', 'Moon', 'indigo', ['suspend']],
    ['hibernate', 'Hibernate', 'Moon', 'indigo', []],
    ['restart', 'Restart', 'RotateCcw', 'orange', ['reboot'], true],
    ['shutdown', 'Shut Down', 'Power', 'red', ['power off', 'turn off'], true],
    ['logout', 'Log Out', 'LogOut', 'orange', ['sign out'], true],
    ['emptyTrash', 'Empty Recycle Bin', 'Trash2', 'red', ['trash', 'empty trash'], true],
    ['openTrash', 'Open Recycle Bin', 'Trash', 'gray', ['trash']],
    ['startMenu', 'Open Start Menu', 'LayoutGrid', 'blue', ['windows start']],
    ['toggleDarkMode', 'Toggle System Appearance', 'SunMoon', 'indigo', ['dark mode', 'light mode', 'theme']],
    ['toggleHiddenFiles', 'Toggle Hidden Files', 'EyeOff', 'gray', ['show hidden']],
    ['mute', 'Toggle Mute', 'VolumeX', 'pink', ['volume', 'sound']],
    ['volumeUp', 'Volume Up', 'Volume2', 'pink', ['sound louder']],
    ['volumeDown', 'Volume Down', 'Volume1', 'pink', ['sound quieter']],
    ['playPause', 'Play / Pause Media', 'Play', 'green', ['music', 'pause']],
    ['nextTrack', 'Next Track', 'SkipForward', 'green', ['music', 'skip']],
    ['prevTrack', 'Previous Track', 'SkipBack', 'green', ['music']],
    ['showDesktop', 'Show Desktop', 'Monitor', 'blue', ['minimize all']],
    ['turnOffDisplay', 'Turn Off Display', 'MonitorOff', 'gray', ['screen off']],
    ['screenSaver', 'Start Screen Saver', 'MonitorPlay', 'gray', []],
    ['taskManager', 'Open Task Manager', 'Activity', 'green', ['processes']],
    ['flushDns', 'Flush DNS Cache', 'Network', 'teal', ['dns']],
  ];
  for (const [id, title, icon, tint, keywords, confirm] of SYSTEM) {
    F.register({
      id: 'system:' + id,
      title,
      subtitle: 'System',
      icon: T(icon, tint),
      keywords,
      run: async () => {
        if (confirm && !(await F.confirm({ title: `${title}?`, message: id === 'emptyTrash' ? 'Files in the Recycle Bin are permanently deleted.' : 'Unsaved work in open apps may be lost.', primary: title, destructive: true }))) return;
        F.call('system.run', id);
      },
    });
  }
  F.register({
    id: 'ip-address',
    title: 'Show IP Address',
    subtitle: 'System',
    icon: T('Network', 'teal'),
    keywords: ['network', 'local ip'],
    run: async () => {
      const ip = await F.call('system.run', 'ipAddress');
      copy(ip, 'Copied ' + ip);
    },
  });

  // ================================================================ Window management
  const LAYOUTS = [
    ['leftHalf', 'Left Half', 'PanelLeft'], ['rightHalf', 'Right Half', 'PanelRight'], ['topHalf', 'Top Half', 'PanelTop'],
    ['bottomHalf', 'Bottom Half', 'PanelBottom'], ['centerHalf', 'Center Half', 'Columns3'], ['topLeft', 'Top Left Quarter', 'Grid2x2'],
    ['topRight', 'Top Right Quarter', 'Grid2x2'], ['bottomLeft', 'Bottom Left Quarter', 'Grid2x2'], ['bottomRight', 'Bottom Right Quarter', 'Grid2x2'],
    ['firstThird', 'First Third', 'Columns3'], ['centerThird', 'Center Third', 'Columns3'], ['lastThird', 'Last Third', 'Columns3'],
    ['firstTwoThirds', 'First Two Thirds', 'Columns2'], ['lastTwoThirds', 'Last Two Thirds', 'Columns2'], ['firstFourth', 'First Fourth', 'Columns4'],
    ['lastFourth', 'Last Fourth', 'Columns4'], ['maximize', 'Maximize', 'Maximize'], ['almostMaximize', 'Almost Maximize', 'Expand'],
    ['maximizeHeight', 'Maximize Height', 'MoveVertical'], ['maximizeWidth', 'Maximize Width', 'MoveHorizontal'], ['reasonableSize', 'Reasonable Size', 'Square'],
    ['center', 'Center', 'AlignCenter'], ['makeLarger', 'Make Larger', 'ZoomIn'], ['makeSmaller', 'Make Smaller', 'ZoomOut'],
    ['moveUp', 'Move Up', 'ArrowUp'], ['moveDown', 'Move Down', 'ArrowDown'], ['moveLeft', 'Move Left', 'ArrowLeft'], ['moveRight', 'Move Right', 'ArrowRight'],
    ['nextDisplay', 'Next Display', 'MonitorUp'], ['previousDisplay', 'Previous Display', 'MonitorDown'], ['restore', 'Restore', 'Undo2'],
    ['minimize', 'Minimize', 'Minimize2'], ['close', 'Close Window', 'X'],
  ];
  for (const [id, title, icon] of LAYOUTS) {
    F.register({ id: 'wm:' + id, title, subtitle: 'Window Management', icon: T(icon, 'indigo'), keywords: ['window', 'snap', 'resize'], run: () => F.call('system.layout', id) });
  }

  // ================================================================ Script commands
  F.register({ id: 'script-commands', title: 'Search Script Commands', subtitle: 'Script Commands', icon: T('Terminal', 'gray'), keywords: ['scripts', 'powershell'], run: () => F.push(scriptsView()) });
  F.register({ id: 'create-script', title: 'Create Script Command', subtitle: 'Script Commands', icon: T('SquareTerminal', 'gray'), run: () => F.push(scriptForm()) });
  F.register({ id: 'scripts-folder', title: 'Open Script Commands Folder', subtitle: 'Script Commands', icon: T('FolderOpen', 'gray'), run: () => F.call('scripts.folder') });

  F.runScript = (sc, o = {}) => {
    const exec = async (args) => {
      if (sc.mode === 'silent' || sc.mode === 'compact' || sc.mode === 'inline') {
        F.toast('Running ' + sc.title + '…', 'animated');
        const r = await F.call('scripts.run', sc.file, args, sc.mode === 'inline' ? 'compact' : sc.mode);
        if (r.code !== 0) F.toast(`Script failed (exit ${r.code})`, 'failure');
        return;
      }
      const view = {
        type: 'detail',
        title: sc.title,
        icon: sc.icon,
        markdown: '_Running…_',
        actions: () => [
          { title: 'Copy Output', icon: 'Copy', run: () => copy(view.output || '') },
          { title: 'Run Again', icon: 'RefreshCw', shortcut: 'ctrl+r', run: () => go() },
          { title: 'Edit Script', icon: 'Pencil', shortcut: 'ctrl+e', run: () => F.call('shell.openPath', sc.file) },
        ],
      };
      const go = async () => {
        view.markdown = '_Running…_';
        F.updateDetail(view);
        F.loading(true);
        const r = await F.call('scripts.run', sc.file, args, 'fullOutput');
        F.loading(false);
        view.output = r.out;
        const looksMd = /^#|\n#|\*\*|^- /m.test(r.out);
        view.markdown = (looksMd ? r.out : '```\n' + (r.out || '(no output)') + '\n```') + (r.err ? '\n\n**stderr**\n```\n' + r.err + '\n```' : '') + (r.code ? `\n\n_Exited with code ${r.code}_` : '');
        F.updateDetail(view);
      };
      F.push(view);
      go();
    };
    if (sc.args.length) F.push(F.argumentsForm({ title: sc.title, icon: sc.icon, args: sc.args, submit: (vals) => (F.pop(), exec(vals)) }));
    else exec([]);
  };

  function scriptsView() {
    return {
      id: 'scripts',
      type: 'list',
      title: 'Script Commands',
      icon: T('Terminal', 'gray'),
      empty: { icon: T('Terminal', 'gray'), title: 'No script commands', description: 'Create one with Ctrl+N or drop scripts in the scripts folder.' },
      async load() {
        F.data.scripts = await F.call('scripts.list');
        return [
          {
            items: F.data.scripts.map((sc) => ({
              id: sc.id,
              title: sc.title,
              subtitle: sc.description || sc.packageName,
              icon: sc.icon,
              accessories: [{ text: sc.mode }],
              actions: [
                { title: 'Run Script', icon: 'Play', run: () => F.runScript(sc) },
                { title: 'Edit Script', icon: 'Pencil', shortcut: 'ctrl+e', run: () => F.call('shell.openPath', sc.file) },
                { title: 'Show in Explorer', icon: 'Folder', run: () => F.call('files.reveal', sc.file) },
              ],
            })),
          },
        ];
      },
      extraActions: () => [
        { title: 'Create Script Command', icon: 'Plus', shortcut: 'ctrl+n', run: () => F.push(scriptForm()) },
        { title: 'Open Scripts Folder', icon: 'FolderOpen', shortcut: 'ctrl+shift+o', run: () => F.call('scripts.folder') },
      ],
    };
  }

  function scriptForm() {
    return {
      type: 'form',
      title: 'Create Script Command',
      icon: T('SquareTerminal', 'gray'),
      fields: [
        { id: 'title', title: 'Title', placeholder: 'My Script' },
        { id: 'language', type: 'dropdown', title: 'Language', value: 'ps1', options: [{ value: 'ps1', title: 'PowerShell' }, { value: 'js', title: 'JavaScript (Node)' }, { value: 'py', title: 'Python' }, { value: 'bat', title: 'Batch' }] },
        { id: 'mode', type: 'dropdown', title: 'Mode', value: 'fullOutput', options: [{ value: 'fullOutput', title: 'Full Output' }, { value: 'compact', title: 'Compact (last line as HUD)' }, { value: 'silent', title: 'Silent' }] },
        { id: 'icon', title: 'Icon', value: '⚡', placeholder: 'Emoji' },
        { id: 'description', title: 'Description', placeholder: 'What does it do?' },
      ],
      actions: [
        {
          title: 'Create Script',
          icon: 'Check',
          run: async (_, v) => {
            if (!v.values.title) return F.toast('Title is required', 'failure');
            await F.call('scripts.create', v.values);
            await F.loadData();
            F.toast('Script created — opened in your editor');
            F.pop();
          },
        },
      ],
    };
  }

  // ================================================================ Color picker
  F.register({ id: 'pick-color', title: 'Pick Color', subtitle: 'Color Picker', icon: T('Pipette', 'pink'), keywords: ['eyedropper', 'color', 'hex'], run: () => F.call('colors.pick') });
  F.register({ id: 'color-history', title: 'Color History', subtitle: 'Color Picker', icon: T('Palette', 'pink'), run: () => F.push(colorsView()) });

  const hexToRgb = (h) => {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const rgbToHsl = (r, g, b) => {
    (r /= 255), (g /= 255), (b /= 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0;
    const l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h /= 6;
    }
    return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
  };

  function colorsView() {
    return {
      id: 'colors',
      type: 'list',
      title: 'Color History',
      icon: T('Palette', 'pink'),
      detail: (it) => `<div class="preview-color big" style="background:${it.hex}"></div>` + metaHTML(it.formats.map((f) => [f[0], f[1]])),
      empty: { icon: T('Pipette', 'pink'), title: 'No colors yet', description: 'Run “Pick Color” to grab a color from your screen.' },
      async load() {
        const list = await F.call('colors.list');
        return [
          {
            items: list.map((c) => {
              const [r, g, b] = hexToRgb(c.hex);
              const [h, s, l] = rgbToHsl(r, g, b);
              const formats = [['HEX', c.hex.toUpperCase()], ['RGB', `rgb(${r}, ${g}, ${b})`], ['HSL', `hsl(${h}, ${s}%, ${l}%)`], ['Swift', `Color(red: ${(r / 255).toFixed(3)}, green: ${(g / 255).toFixed(3)}, blue: ${(b / 255).toFixed(3)})`]];
              return {
                id: c.id,
                hex: c.hex,
                formats,
                title: c.hex.toUpperCase(),
                subtitle: F.timeAgo(c.time),
                icon: { color: c.hex },
                actions: [
                  ...formats.map(([n, v]) => ({ title: `Copy ${n}`, icon: 'Copy', run: () => copy(v) })),
                  { title: 'Pick Another Color', icon: 'Pipette', shortcut: 'ctrl+p', run: () => F.call('colors.pick') },
                  { title: 'Delete Color', icon: 'Trash2', style: 'destructive', shortcut: 'ctrl+x', run: async () => (await F.call('colors.remove', c.id), F.refresh(true)) },
                ],
              };
            }),
          },
        ];
      },
    };
  }

  // ================================================================ Floating notes
  F.register({ id: 'floating-notes', title: 'Toggle Floating Notes', subtitle: 'Floating Notes', icon: T('StickyNote', 'yellow'), keywords: ['notes', 'scratchpad'], run: () => F.call('notes.toggle') });
  F.register({ id: 'search-notes', title: 'Search Notes', subtitle: 'Floating Notes', icon: T('NotebookText', 'yellow'), run: () => F.push(notesView()) });

  function notesView() {
    return {
      id: 'notes',
      type: 'list',
      title: 'Search Notes',
      icon: T('NotebookText', 'yellow'),
      detail: (it) => `<article class="markdown small">${F.md(it.n.content)}</article>`,
      async load() {
        const list = await F.call('notes.list');
        return [
          {
            items: list
              .sort((a, b) => b.updated - a.updated)
              .map((n) => ({
                id: n.id,
                n,
                title: (n.content.split('\n').find((l) => l.trim()) || 'Untitled').replace(/^#+\s*/, '').slice(0, 60),
                keywords: [n.content],
                accessories: [{ text: F.timeAgo(n.updated) }],
                actions: [
                  { title: 'Open Note', icon: 'StickyNote', run: () => F.call('notes.open', n.id) },
                  { title: 'Copy Note', icon: 'Copy', run: () => copy(n.content) },
                  { title: 'Delete Note', icon: 'Trash2', style: 'destructive', shortcut: 'ctrl+x', run: async () => (await F.confirm({ title: 'Delete this note?', primary: 'Delete', destructive: true })) && (await F.call('notes.remove', n.id), F.refresh()) },
                ],
              })),
          },
        ];
      },
      extraActions: () => [{ title: 'New Note', icon: 'Plus', shortcut: 'ctrl+n', run: async () => { const n = await F.call('notes.save', { content: '', updated: Date.now() }); F.call('notes.open', n.id); } }],
    };
  }

  // ================================================================ Bookmarks
  F.register({ id: 'bookmarks', title: 'Search Browser Bookmarks', subtitle: 'Browser', icon: T('Bookmark', 'blue'), keywords: ['chrome', 'edge', 'brave', 'favorites'], run: () => F.push(bookmarksView()) });

  function bookmarksView() {
    return {
      id: 'bookmarks',
      type: 'list',
      title: 'Browser Bookmarks',
      icon: T('Bookmark', 'blue'),
      empty: { icon: T('Bookmark', 'blue'), title: 'No bookmarks found', description: 'Chrome, Edge, Brave, Vivaldi, Opera and Arc bookmarks are supported.' },
      async load() {
        const list = await F.call('system.bookmarks');
        return [
          {
            items: list.map((b) => {
              let host = '';
              try {
                host = new URL(b.url).hostname.replace(/^www\./, '');
              } catch {}
              return {
                id: b.url,
                title: b.title || b.url,
                subtitle: host,
                icon: 'Globe',
                keywords: [b.url, b.folder],
                accessories: [b.folder ? { text: b.folder } : null, { tag: b.browser }].filter(Boolean),
                actions: [
                  { title: 'Open in Browser', icon: 'Globe', run: () => F.call('shell.openUrl', b.url) },
                  { title: 'Copy URL', icon: 'Copy', shortcut: 'ctrl+shift+c', run: () => copy(b.url) },
                ],
              };
            }),
          },
        ];
      },
    };
  }

  // ================================================================ Windows settings
  F.register({ id: 'windows-settings', title: 'Search Windows Settings', subtitle: 'System', icon: T('Settings2', 'gray'), keywords: ['control panel', 'preferences', 'ms-settings'], run: () => F.push(settingsPagesView()) });

  function settingsPagesView() {
    return {
      id: 'win-settings',
      type: 'list',
      title: 'Windows Settings',
      icon: T('Settings2', 'gray'),
      async load() {
        const pages = await F.call('system.settingsPages');
        return [{ items: pages.map(([t, target]) => ({ id: target, title: t, subtitle: target, icon: 'Settings', actions: [{ title: 'Open', icon: 'ArrowUpRight', run: () => F.call('system.openSetting', target) }] })) }];
      },
    };
  }

  // ================================================================ Generators & fun
  F.register({ id: 'uuid', title: 'Generate UUID', subtitle: 'Utilities', icon: T('Fingerprint', 'green'), keywords: ['guid', 'random id'], run: () => copy(crypto.randomUUID(), 'Copied new UUID') });
  F.register({
    id: 'password',
    title: 'Generate Password',
    subtitle: 'Utilities',
    icon: T('KeyRound', 'green'),
    keywords: ['random', 'secure'],
    run: () => {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+';
      const buf = crypto.getRandomValues(new Uint32Array(20));
      copy([...buf].map((n) => chars[n % chars.length]).join(''), 'Copied a 20-character password');
    },
  });
  F.register({ id: 'lorem', title: 'Lorem Ipsum', subtitle: 'Utilities', icon: T('Pilcrow', 'green'), keywords: ['placeholder text'], run: () => copy('Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.', 'Copied a paragraph of Lorem Ipsum') });
  F.register({ id: 'confetti', title: 'Confetti', subtitle: 'Fun', icon: T('PartyPopper', 'pink'), keywords: ['celebrate', 'party'], run: () => F.call('confetti.show') });

  // ================================================================ Flare itself
  F.register({ id: 'reload-apps', title: 'Reload Applications', subtitle: 'Flare', icon: T('RefreshCw', 'red'), run: async () => { F.toast('Re-indexing applications…', 'animated'); F.data.apps = await F.call('apps.reindex'); F.call('files.reindex'); F.toast(`Indexed ${F.data.apps.length} apps`); } });
  // ---------- Dictation ----------
  F.register({ id: 'dictation', title: 'Start Dictation', subtitle: 'Dictation', icon: T('Mic', 'red'), keywords: ['voice', 'speech', 'talk', 'whisper', 'speak', 'type'], run: () => F.call('dictation.toggle') });
  F.register({ id: 'dictation-setup', title: 'Dictation Settings', subtitle: 'Dictation', icon: T('Mic', 'gray'), keywords: ['voice', 'whisper', 'microphone'], run: () => F.push(F.settingsView('dictation')) });

  // ---------- Updates ----------
  F.register({
    id: 'check-updates', title: 'Check for Updates', subtitle: 'Flare', icon: T('RefreshCw', 'blue'), keywords: ['update', 'version', 'upgrade', 'new'],
    run: async () => {
      const u = await F.call('update.get');
      if (u.status === 'ready') return F.call('update.install');
      if (u.status === 'available') return F.call('update.open');
      F.push(F.settingsView('advanced'));
      F.call('update.check');
    },
  });

  F.register({ id: 'quit', title: 'Quit Flare', subtitle: 'Flare', icon: T('Power', 'red'), run: () => F.call('launcher.quit') });
})();
