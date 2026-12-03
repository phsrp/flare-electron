/* Settings (tabs), Welcome screen and the Feature Tour. */
(() => {
  const T = (name, tint) => ({ name, tint });

  F.register({ id: 'settings', title: 'Flare Settings', subtitle: 'Flare', icon: T('Settings', 'gray'), keywords: ['preferences', 'config', 'api key', 'hotkey'], run: (o) => F.push(F.settingsView(o.tab)) });
  F.register({ id: 'feature-tour', title: 'Feature Tour', subtitle: 'Flare', icon: T('Map', 'red'), keywords: ['help', 'guide', 'tutorial', 'what can'], run: () => F.push(tourView()) });

  // ================================================================ Settings
  const TABS = [
    ['general', 'General', 'Settings'],
    ['ai', 'AI', 'Sparkles'],
    ['clipboard', 'Clipboard', 'Clipboard'],
    ['dictation', 'Dictation', 'Mic'],
    ['extensions', 'Extensions', 'Blocks'],
    ['advanced', 'Advanced', 'Wrench'],
  ];

  // Updates row in Advanced: status text plus the button that fits it.
  const updateText = (u) =>
    ({
      idle: `Version ${u.current}`,
      checking: `Version ${u.current} · checking…`,
      latest: `Version ${u.current} · you're up to date`,
      downloading: `Downloading ${u.version}… ${u.percent || 0}%`,
      ready: `Version ${u.version} is ready`,
      available: `Version ${u.version} is out (you have ${u.current})`,
      error: `Version ${u.current} · couldn't check: ${u.error}`,
    })[u.status] || `Version ${u.current}`;
  function showUpdate(u) {
    const st = document.getElementById('update-status');
    const btn = document.getElementById('update-btn');
    if (!st || !btn) return;
    st.textContent = updateText(u);
    const [act, label, cls] = u.status === 'ready' ? ['installUpdate', 'Restart Now', 'primary'] : u.status === 'available' ? ['openUpdate', 'Download', 'primary'] : ['checkUpdate', 'Check Now', ''];
    btn.innerHTML = `<button class="btn ${cls}" data-act="${act}">${label}</button>`;
    btn.firstChild.disabled = u.status === 'checking' || u.status === 'downloading';
    btn.firstChild.onclick = () => F.call(act === 'installUpdate' ? 'update.install' : act === 'openUpdate' ? 'update.open' : 'update.check');
  }
  F.on('update-state', showUpdate);

  F.settingsView = (tab = 'general') => {
    const view = {
      type: 'custom',
      id: 'settings',
      className: 'settings-body',
      title: 'Settings',
      icon: T('Settings', 'gray'),
      placeholder: 'Search settings and extensions…',
      tab,
      render(body) {
        const s = F.settings;
        const tabs = TABS.map(([id, label, icon]) => `<button class="tab ${view.tab === id ? 'active' : ''}" data-tab="${id}">${F.svg(icon, 15)}<span>${label}</span></button>`).join('');
        body.innerHTML = `<nav class="tabs">${tabs}</nav><section class="pane">${PANES[view.tab](s, view)}</section>`;
        body.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => ((view.tab = b.dataset.tab), F.refresh())));
        bindControls(body, view);
      },
      onQuery(q) {
        if (q && view.tab !== 'extensions') view.tab = 'extensions';
        F.refresh();
      },
      onKey(e, combo) {
        if (combo === 'ctrl+tab' || combo === 'ctrl+shift+tab') {
          const i = TABS.findIndex(([id]) => id === view.tab);
          view.tab = TABS[(i + (combo === 'ctrl+tab' ? 1 : TABS.length - 1)) % TABS.length][0];
          F.refresh();
          return true;
        }
      },
      actions: [{ title: 'Close Settings', icon: 'X', run: () => F.pop() }],
    };
    return view;
  };

  const row = (label, control, info = '') =>
    `<div class="set-row"><label>${F.esc(label)}</label><div class="set-ctl">${control}${info ? `<div class="form-info">${info}</div>` : ''}</div></div>`;
  const input = (key, val, type = 'text', ph = '') => `<input data-set="${key}" type="${type}" value="${F.esc(val ?? '')}" placeholder="${F.esc(ph)}"/>`;
  const check = (key, val, label) => `<label class="check"><input type="checkbox" data-set="${key}" ${val ? 'checked' : ''}/><span>${F.esc(label)}</span></label>`;
  const select = (key, val, opts) => `<select data-set="${key}">${opts.map(([v, t]) => `<option value="${F.esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${F.esc(t)}</option>`).join('')}</select>`;
  const hotkey = (key, val) => `<input data-set="${key}" data-hotkey="1" readonly value="${F.esc(val || '')}" placeholder="Record hotkey"/>`;
  const hotkeyInfo = (s) =>
    s.winKeyOpens !== false ? 'Off while the Windows key opens Flare. Untick “Windows Key” below to use this instead.' : 'Global shortcut that opens Flare from anywhere.';
  const button = (act, label, cls = '') => `<button class="btn ${cls}" data-act="${act}">${F.esc(label)}</button>`;

  const PANES = {
    general: (s) =>
      row('Flare Hotkey', hotkey('hotkey', s.hotkey).replace('<input', s.winKeyOpens !== false ? '<input disabled' : '<input'), `<span id="hotkey-info">${hotkeyInfo(s)}</span>`) +
      row('Windows Key', check('winKeyOpens', s.winKeyOpens !== false, 'Tap the Windows key to open Flare instead of Start'), 'Win + other keys (Win+E, Win+L, Win+Tab…) keep working. Use Ctrl+Esc or the “Open Start Menu” command for the real Start menu.') +
      row('Win + V', check('winVClipboard', s.winVClipboard !== false, "Open Flare Clipboard History instead of Windows'")) +
      row('Win + H', check('winHDictation', s.winHDictation !== false, 'Start Flare Dictation instead of Windows voice typing'), "When Flare isn't running, Windows' own Win+V and Win+H work as usual.") +
      row('Appearance', select('theme', s.theme, [['system', 'Follow Windows'], ['dark', 'Dark'], ['light', 'Light'], ['rosepine', 'Rosé Pine'], ['rosepine-moon', 'Rosé Pine Moon'], ['rosepine-dawn', 'Rosé Pine Dawn (light)']])) +
      row('Liquid Glass', check('glass', s.glass, 'See-through frosted glass window'), 'Your desktop shows through, blurred. Works with dark and light. Flare reopens for a moment when you switch it.') +
      row('Accent Color', `<input data-set="accent" type="color" value="${F.esc(s.accent || '#ff6363')}"/>`) +
      row('Startup', check('launchAtLogin', s.launchAtLogin, 'Launch Flare when you sign in')) +
      row('Pop to Root Search', select('popToRootSeconds', s.popToRootSeconds, [[0, 'Immediately'], [30, 'After 30 seconds'], [90, 'After 90 seconds'], [600, 'After 10 minutes'], [-1, 'Never']]), 'When reopening Flare, go back to root search after this much time.') +
      row('Root Search', check('showRecent', s.showRecent !== false, 'Show suggestions (recently used) when search is empty')) +
      row('Text Expansion', check('snippetExpansion', s.snippetExpansion !== false, 'Expand snippet keywords as you type in any app')),

    ai: (s) => {
      const models = F.modelOptions();
      return (
        `<div class="set-note">${F.svg('ShieldCheck', 14)} Keys are encrypted with Windows' data protection and only ever sent to Anthropic or Google.</div>` +
        row('Claude API Key', input('anthropicKey', s.anthropicKey, 'password', 'sk-ant-…'), `${s.hasAnthropic ? '✓ Saved.' : ''} Get one at console.anthropic.com → API Keys.`) +
        row('Gemini API Key', input('geminiKey', s.geminiKey, 'password', 'AIza…'), `${s.hasGemini ? '✓ Saved.' : ''} Get one at aistudio.google.com → Get API key.`) +
        row('Default Model', select('aiModel', s.aiModel, models.map((m) => [m.value, m.title])) + ' ' + button('refreshModels', 'Refresh models'), 'Used by AI Chat and AI Commands. “Refresh models” lists every model your keys can use.') +
        row('Quick AI Model', select('quickAiModel', s.quickAiModel, [['', 'Same as default'], ...models.map((m) => [m.value, m.title])]), 'Used when you press Tab in root search. A fast model feels snappiest.') +
        row('Thinking Effort', select('aiEffort', s.aiEffort, [['low', 'Low — fastest'], ['medium', 'Medium'], ['high', 'High'], ['xhigh', 'Extra high'], ['max', 'Max — slowest, most thorough']]), 'Claude only. Higher effort thinks longer before answering.') +
        row('Web Search', check('aiWebSearch', s.aiWebSearch, 'Let AI search the web by default (Claude web search / Gemini Google Search)'), 'Can also be toggled per chat with Ctrl+Shift+W.') +
        row('Custom Instructions', `<textarea data-set="aiSystemPrompt" rows="4" placeholder="e.g. I'm a student. Keep answers short and use metric units.">${F.esc(s.aiSystemPrompt || '')}</textarea>`, 'Added to every Quick AI and chat conversation.') +
        row(
          'MCP Servers',
          `<textarea data-set="mcpServers" rows="7" spellcheck="false" style="font-family:Consolas,monospace;font-size:12px" placeholder='{
  "mcpServers": {
    "files": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "C:\\\\Users\\\\you\\\\Documents"] }
  }
}'>${F.esc(s.mcpServers || '')}</textarea> ${button('testMcp', 'Test Servers')}<div id="mcp-status" class="form-info"></div>`,
          'Same format as Claude Desktop. Type <b>@name</b> in AI Chat or Quick AI to give Claude that server’s tools (Claude models only). Tools that only read run on their own; anything that could change something asks you first.'
        )
      );
    },

    dictation: (s) => {
      const claudeModels = F.modelOptions ? F.modelOptions().filter((o) => String(o.value).startsWith('claude')).map((o) => [o.value, o.title]) : [];
      if (!claudeModels.some(([v]) => v === 'claude-haiku-5-5')) claudeModels.unshift(['claude-haiku-5-5', 'Claude Haiku 5.5']);
      return (
        row('Status', `<div id="dict-status" class="form-info" style="margin:7px 0 0">Checking…</div><div id="dict-progress" class="form-info"></div>`) +
        row('How to Use', `<div class="form-info" style="margin-top:7px">Hold <b>Ctrl + Win</b> and talk, then let go. Or press <b>Win + H</b> to start and again to stop. <b>Esc</b> cancels.<br>Your words are typed into whatever app you're using.</div>`) +
        row('Hold to Talk', check('dictationHold', s.dictationHold !== false, 'Hold Ctrl + Win to dictate')) +
        row(
          'Speech Model',
          select('dictationModel', s.dictationModel || 'base.en', [
            ['base.en', 'Base · English · fast (148 MB)'],
            ['small.en', 'Small · English · more accurate (488 MB)'],
            ['base', 'Base · any language · fast (148 MB)'],
            ['large-v3-turbo-q5_0', 'Large v3 Turbo · any language · best (574 MB)'],
          ]),
          'Whisper runs on this PC: your voice never leaves it. A new model downloads once when you pick it.'
        ) +
        row(
          'Language',
          select('dictationLanguage', s.dictationLanguage || 'auto', [['auto', 'Detect automatically'], ['en', 'English'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'], ['nl', 'Dutch'], ['ja', 'Japanese'], ['zh', 'Chinese'], ['ko', 'Korean'], ['hi', 'Hindi'], ['ms', 'Malay'], ['id', 'Indonesian'], ['ta', 'Tamil']]),
          'Only used by the "any language" models.'
        ) +
        row('Claude Cleanup', check('dictationCleanup', s.dictationCleanup !== false, 'Let Claude remove ums, fix punctuation and apply "no wait, I meant…"'), 'Sends the text (not your voice) to Claude. Without a working Claude key the raw text is typed.') +
        row('Cleanup Model', select('dictationCleanupModel', s.dictationCleanupModel || 'claude-haiku-5-5', claudeModels.length ? claudeModels : [['claude-haiku-5-5', 'Claude Haiku 5.5']]), 'Haiku is the fastest and cheapest, and plenty for this.') +
        row('Dictionary', `<textarea data-set="dictationWords" data-list="1" rows="3" placeholder="Flare&#10;Counter-Strike&#10;your friends' names">${F.esc((s.dictationWords || []).join('\n'))}</textarea>`, 'One per line. Names and words Whisper and Claude should spell exactly like this.')
      );
    },
    clipboard: (s) =>
      row('Clipboard History', check('clipboardEnabled', s.clipboardEnabled !== false, 'Save everything you copy')) +
      row('Keep History For', select('clipboardDays', s.clipboardDays, [[1, '1 day'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year'], [36500, 'Forever']])) +
      row('Maximum Entries', select('clipboardMax', s.clipboardMax, [[100, '100'], [250, '250'], [500, '500'], [1000, '1,000'], [5000, '5,000']])) +
      row('Ignore Apps', input('clipboardIgnoreApps', s.clipboardIgnoreApps, 'text', 'KeePassXC,1Password'), 'Comma-separated process names (without .exe). Copies from these apps are never saved.') +
      row('Clear History', button('clearClipboard', 'Clear Clipboard History', 'danger')),

    extensions: (s, view) => {
      const q = (F.el.search.value || '').toLowerCase();
      const cmds = F.allCommands(true)
        .filter((c) => !q || F.match(q, c) > 0)
        .sort((a, b) => (a.subtitle || '').localeCompare(b.subtitle || '') || a.title.localeCompare(b.title));
      let last = null;
      let html = '<div class="ext-head"><span>Command</span><span>Alias</span><span>Hotkey</span><span>Enabled</span></div>';
      for (const c of cmds) {
        if (c.subtitle !== last) html += `<div class="section-title">${F.esc(c.subtitle || 'Other')}</div>`;
        last = c.subtitle;
        const enabled = !(s.disabled || []).includes(c.id);
        html += `<div class="ext-row ${enabled ? '' : 'off'}">
          <div class="ext-name">${F.icon(c.icon, 18)}<span>${F.esc(c.title)}</span></div>
          <input class="ext-alias" data-alias="${F.esc(c.id)}" value="${F.esc((s.aliases || {})[c.id] || '')}" placeholder="Add alias"/>
          <input class="ext-hotkey" data-cmdhotkey="${F.esc(c.id)}" data-hotkey="1" readonly value="${F.esc((s.hotkeys || {})[c.id] || '')}" placeholder="Record hotkey"/>
          <input type="checkbox" data-enable="${F.esc(c.id)}" ${enabled ? 'checked' : ''}/>
        </div>`;
      }
      return html;
    },

    advanced: (s) =>
      row('Updates', `<span id="update-status" class="muted">Checking…</span> <span id="update-btn"></span>`, 'Flare checks for a new version every time it starts. The installed version downloads it in the background and installs when you restart; the portable version links you to the new download.') +
      row('Extra File Search Folders', `<textarea data-set="fileRoots" data-list="1" rows="3" placeholder="D:\\Projects">${F.esc((s.fileRoots || []).join('\n'))}</textarea>`, 'One folder per line, added to Desktop/Documents/Downloads/Pictures/Videos/Music.') +
      row('Script Commands Folder', input('scriptsFolder', s.scriptsFolder, 'text', 'Default: Flare data folder\\scripts') + ' ' + button('openScripts', 'Open')) +
      row('Index', button('reindex', 'Re-index Apps & Files') + `<span class="muted" id="index-status"></span>`) +
      row('Backup', button('export', 'Export Settings…') + ' ' + button('import', 'Import Settings…'), 'Exports quicklinks, snippets, AI commands and preferences (API keys are never exported).') +
      row('Flare', button('tour', 'Open Feature Tour') + ' ' + button('relaunch', 'Restart Flare') + ' ' + button('quit', 'Quit Flare', 'danger')),
  };

  async function set(patch) {
    F.settings = await F.call('settings.set', patch);
    F.applyTheme();
  }

  function bindControls(body, view) {
    body.querySelectorAll('[data-set]').forEach((el) => {
      const key = el.dataset.set;
      if (el.dataset.hotkey) {
        F.bindHotkeyInput(el, async (acc) => {
          if (!acc) return F.toast('The Flare hotkey cannot be empty', 'failure');
          await set({ [key]: acc });
          const failed = await F.call('hotkeys.failed');
          F.toast(failed.includes(acc) ? `${acc} is taken by another app` : `Hotkey set to ${acc}`, failed.includes(acc) ? 'failure' : 'success');
        });
        return;
      }
      const evt = el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'color' ? 'change' : 'change';
      el.addEventListener(evt, async () => {
        let v = el.type === 'checkbox' ? el.checked : el.value;
        if (el.dataset.list) v = v.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
        if (['popToRootSeconds', 'clipboardDays', 'clipboardMax'].includes(key)) v = Number(v);
        await set({ [key]: v });
        if (key === 'winKeyOpens') {
          const info = body.querySelector('#hotkey-info');
          if (info) info.textContent = hotkeyInfo(F.settings);
          const hk = body.querySelector('[data-set="hotkey"]');
          if (hk) hk.disabled = v;
        }
        if (key === 'anthropicKey' || key === 'geminiKey') {
          F.toast('Key saved — loading models…', 'animated');
          await F.loadModels();
          F.toast('Key saved');
          F.refresh();
        } else if (key === 'mcpServers') {
          const r = await F.call('mcp.check');
          if (r.error) F.toast('MCP config: ' + r.error, 'failure');
          else F.toast(r.names.length ? `Saved · ${r.names.map((n) => '@' + n).join(', ')}` : 'Saved');
        } else F.toast('Saved');
      });
    });
    body.querySelectorAll('[data-alias]').forEach((el) =>
      el.addEventListener('change', async () => {
        const aliases = { ...(F.settings.aliases || {}) };
        if (el.value.trim()) aliases[el.dataset.alias] = el.value.trim();
        else delete aliases[el.dataset.alias];
        await set({ aliases });
        F.toast('Alias saved');
      })
    );
    body.querySelectorAll('[data-cmdhotkey]').forEach((el) =>
      F.bindHotkeyInput(el, async (acc) => {
        const hotkeys = { ...(F.settings.hotkeys || {}) };
        if (acc) hotkeys[el.dataset.cmdhotkey] = acc;
        else delete hotkeys[el.dataset.cmdhotkey];
        await set({ hotkeys });
        const failed = await F.call('hotkeys.failed');
        F.toast(acc && failed.includes(acc) ? `${acc} is taken by another app` : acc ? `Hotkey set to ${acc}` : 'Hotkey removed', acc && failed.includes(acc) ? 'failure' : 'success');
      })
    );
    body.querySelectorAll('[data-enable]').forEach((el) =>
      el.addEventListener('change', async () => {
        const id = el.dataset.enable;
        const disabled = new Set(F.settings.disabled || []);
        if (el.checked) disabled.delete(id);
        else disabled.add(id);
        await set({ disabled: [...disabled] });
        el.closest('.ext-row').classList.toggle('off', !el.checked);
      })
    );
    const actions = {
      refreshModels: async () => {
        F.toast('Loading models…', 'animated');
        await F.loadModels();
        F.toast(`Found ${F.models.claude.length} Claude and ${F.models.gemini.length} Gemini models`);
        F.refresh();
      },
      clearClipboard: async () => (await F.confirm({ title: 'Clear clipboard history?', message: 'Pinned entries are kept.', primary: 'Clear', destructive: true })) && (await F.call('clipboard.clear'), F.toast('Cleared')),
      openScripts: () => F.call('scripts.folder'),
      reindex: async () => {
        F.toast('Indexing…', 'animated');
        F.data.apps = await F.call('apps.reindex');
        await F.call('files.reindex');
        const st = await F.call('files.status');
        F.toast(`${F.data.apps.length} apps, ${st.count.toLocaleString()} files indexed`);
      },
      export: async () => (await F.call('settings.export')) && F.toast('Exported'),
      import: async () => {
        if (await F.call('settings.import')) {
          await F.loadData();
          F.toast('Imported');
          F.refresh();
        }
      },
      tour: () => F.replace(tourView()),
      setupDictation: async () => {
        const btn = body.querySelector('[data-act="setupDictation"]');
        if (btn) btn.disabled = true;
        const prog = body.querySelector('#dict-progress');
        const off = F.on('dictation-progress', (p) => prog && (prog.textContent = `${p.step}${p.progress < 1 ? ` · ${Math.round(p.progress * 100)}%` : ''}`));
        try {
          await F.call('dictation.setup');
          F.toast('Dictation is ready. Hold Ctrl + Win and talk.');
        } catch (e) {
          F.toast(String(e.message || e).replace(/^Error invoking remote method 'call': (Error: )?/, ''), 'failure');
        }
        off && off();
        F.refresh();
      },
      testMcp: async () => {
        const out = body.querySelector('#mcp-status');
        const r = await F.call('mcp.check');
        if (r.error) return F.toast('MCP config: ' + r.error, 'failure');
        if (!r.names.length) return F.toast('No MCP servers configured', 'failure');
        out.textContent = 'Starting servers…';
        const res = await F.call('mcp.test');
        out.innerHTML = res
          .map((x) => (x.ok ? `✅ <b>@${F.esc(x.name)}</b> · ${x.tools.length} tools` : `❌ <b>@${F.esc(x.name)}</b> · ${F.esc(x.error)}`))
          .join('<br>');
      },
      checkUpdate: () => F.call('update.check'),
      installUpdate: () => F.call('update.install'),
      openUpdate: () => F.call('update.open'),
      relaunch: () => F.call('launcher.relaunch'),
      quit: () => F.call('launcher.quit'),
    };
    body.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => actions[b.dataset.act]?.()));
    const ds = body.querySelector('#dict-status');
    if (ds)
      F.call('dictation.status').then((x) => {
        ds.innerHTML = x.ready
          ? '✅ Ready. Whisper and the speech model are installed.'
          : `Needs a one-time download of about <b>${x.downloadMb} MB</b>: the Whisper engine from github.com/ggml-org/whisper.cpp and the speech model from huggingface.co. ${button('setupDictation', 'Download & Set Up', 'primary')}`;
        const b = ds.querySelector('[data-act]');
        if (b) b.onclick = () => actions.setupDictation();
      });
    if (body.querySelector('#update-status')) F.call('update.get').then(showUpdate);
    const st = body.querySelector('#index-status');
    if (st) F.call('files.status').then((x) => (st.textContent = ` ${F.data.apps.length} apps · ${x.count.toLocaleString()} files${x.indexing ? ' (indexing…)' : ''}`));
  }

  // ================================================================ Welcome
  F.welcomeView = () => ({
    type: 'detail',
    title: 'Welcome to Flare',
    icon: T('Zap', 'red'),
    markdown: `# Welcome to Flare ⚡

A free, open launcher for Windows inspired by Raycast — with **Claude** and **Gemini** built in.

**Open Flare anytime:** ${F.settings.winKeyOpens !== false ? 'tap the **Windows key**' : `press **${F.esc(F.settings.hotkey || 'Alt+Space')}**`}.

Then just start typing: apps, commands, math, a URL, or a question for AI (press **Tab** to ask).

### Three things to try first
1. **Ctrl+K** on anything shows every action you can take on it.
2. **Ctrl+Shift+V** opens Clipboard History from any app.
3. Select text in any app, open Flare and run **Fix Spelling and Grammar**.

Press **Enter** to add your AI keys, or **Ctrl+T** for the full Feature Tour.`,
    actions: [
      { title: 'Set Up AI Keys', icon: 'KeyRound', run: () => F.replace(F.settingsView('ai')) },
      { title: 'Take the Feature Tour', icon: 'Map', shortcut: 'ctrl+t', run: () => F.replace(tourView()) },
      { title: 'Start Using Flare', icon: 'Zap', run: () => F.popToRoot() },
    ],
  });

  // ================================================================ Feature Tour
  const TOUR = [
    {
      section: 'Basics',
      items: [
        ['Root Search', { name: 'Search', tint: 'red' }, null, `Tap **Win** (or press **Alt+Space** if you turn the Windows key off in Settings). Type a few letters of any app or command — fuzzy matching means \`vsc\` finds *Visual Studio Code*. Results you use often float to the top.\n\n- **↑ ↓** move, **Enter** opens\n- **Esc** goes back / closes\n- Paste a URL like \`github.com\` and press Enter to open it`],
        ['Action Panel', { name: 'Command', tint: 'red' }, null, `Press **Ctrl+K** on any item to see everything you can do with it — copy, paste, pin, delete, edit, show in Explorer…\n\nMost actions have their own shortcut shown on the right, e.g. **Ctrl+Enter** is always the second action.`],
        ['Favorites, Aliases & Hotkeys', { name: 'Star', tint: 'yellow' }, null, `On any root item press **Ctrl+K** and choose:\n\n- **Add to Favorites** (Ctrl+Shift+F) — pinned at the top of root search\n- **Set Alias** — e.g. \`cb\` for Clipboard History\n- **Set Hotkey** — run the command from anywhere, e.g. Ctrl+Alt+G for grammar fixing\n\nManage them all in **Settings → Extensions**.`],
        ['Calculator', { name: 'Calculator', tint: 'orange' }, null, `Type math straight into root search:\n\n- \`2^10 / 4\`, \`sqrt(144) + 5%\`, \`15% of 80\`\n- Units: \`5 km to miles\`, \`72 F to C\`, \`3 cups to ml\`, \`1 GB to MB\`\n- Currency (live rates): \`100 USD to EUR\`, \`$50 in GBP\`\n\nEnter copies the answer.`],
        ['Fallback Commands', { name: 'CornerDownRight', tint: 'gray' }, null, `When you type something, the bottom section offers: **Ask AI**, **Search Google**, **Search Files**, **Start AI Chat** and **Search Clipboard** — all with what you typed.`],
      ],
    },
    {
      section: 'AI',
      items: [
        ['Quick AI', { name: 'Sparkles', tint: 'purple' }, 'quick-ai', `Type a question in root search and press **Tab**. The answer streams in right there. Type a follow-up and press Enter to keep going, or **Ctrl+J** to move it into a full chat.`],
        ['AI Chat', { name: 'MessagesSquare', tint: 'purple' }, 'ai-chat', `A full chat with Claude or Gemini — switch models from the dropdown at the top right at any time. Chats are saved (**Ctrl+P** for history).\n\n- **Ctrl+Shift+I** attach the last image you copied (screenshots work!)\n- **Ctrl+Shift+T** attach clipboard text\n- **Ctrl+Shift+W** web search on/off\n- **↑** on an empty box edits your last message`],
        ['AI Commands', { name: 'Wand2', tint: 'purple' }, 'ai-commands', `Select text in **any** app, open Flare and run an AI command: Fix Spelling and Grammar (replaces the text for you), Improve Writing, Summarize, Explain Code, Find Bugs, Translate, Change Tone, Regex Generator and more.\n\nGive your favorites a hotkey and they work without even opening Flare.`],
        ['Custom AI Commands', { name: 'WandSparkles', tint: 'purple' }, 'create-ai-command', `Write your own prompt with \`{selection}\` where the selected text goes, choose a model and whether it should replace the selection or show the result.`],
        ['Translate', { name: 'Languages', tint: 'purple' }, 'translate', `Translate any text into any language.`],
      ],
    },
    {
      section: 'Productivity',
      items: [
        ['Clipboard History', { name: 'Clipboard', tint: 'orange' }, 'clipboard-history', `Everything you copy — text, images, links, colors, files — saved and searchable. **Ctrl+Shift+V** from anywhere.\n\n- Enter pastes into the app you were using\n- **Ctrl+Shift+P** pin, **Ctrl+X** delete, **Ctrl+S** save as snippet\n- Filter by type with the dropdown\n- Password managers are ignored by default`],
        ['Snippets & Text Expansion', { name: 'FileText', tint: 'yellow' }, 'search-snippets', `Save text you type often and give it a keyword. Type the keyword anywhere (e.g. \`;sig\`, \`;date\`, \`;shrug\`) and it expands automatically.\n\nPlaceholders: \`{date}\` \`{time}\` \`{clipboard}\` \`{uuid}\` \`{cursor}\` (puts the cursor there).`],
        ['Quicklinks', { name: 'Link', tint: 'blue' }, 'search-quicklinks', `Saved links that can take a search term — Search Google, YouTube, GitHub, Wikipedia, Maps, Amazon and more come pre-installed. Make your own with \`{query}\` in the URL. Folders work too (\`C:\\Projects\`).`],
        ['File Search', { name: 'FileSearch', tint: 'teal' }, 'search-files', `Search files in Desktop, Documents, Downloads, Pictures, Videos and Music (add more folders in Settings → Advanced). See previews of images and text files. Type a path like \`C:\\\` to browse.`],
        ['Emoji & Symbols', { name: 'Smile', tint: 'yellow' }, 'emoji', `Search 1,800+ emoji by name or keyword ("party", "heart", "cool") plus handy text symbols like → ✓ ° ™ ¯\\\\_(ツ)_/¯. Enter pastes it where you were typing.`],
        ['Floating Notes', { name: 'StickyNote', tint: 'yellow' }, 'floating-notes', `A small always-on-top notes window for scratch thoughts, with Markdown preview. Several notes, saved automatically. **Search Notes** finds them again.`],
        ['Color Picker', { name: 'Pipette', tint: 'pink' }, 'pick-color', `Grab any color on your screen with a magnifier. The HEX is copied, and **Color History** keeps every pick with HEX / RGB / HSL formats.`],
      ],
    },
    {
      section: 'Windows & System',
      items: [
        ['Window Management', { name: 'PanelLeft', tint: 'indigo' }, 'wm:leftHalf', `Snap the window you were using: halves, thirds, quarters, two-thirds, center, maximize, almost maximize, move to the next monitor, make larger/smaller, restore.\n\nPreset hotkeys: **Ctrl+Alt+←/→** halves, **Ctrl+Alt+Enter** maximize, **Ctrl+Alt+C** center.`],
        ['Switch Windows', { name: 'AppWindow', tint: 'indigo' }, 'switch-windows', `A searchable Alt+Tab. Type part of a window title or app name and press Enter. **Ctrl+W** closes a window.`],
        ['Kill Process', { name: 'Cpu', tint: 'red' }, 'kill-process', `See running apps sorted by memory and force-quit anything frozen.`],
        ['System Commands', { name: 'Power', tint: 'red' }, 'system:lock', `Lock, Sleep, Restart, Shut Down, Log Out, Empty Recycle Bin, Toggle Dark Mode, Volume & Mute, Play/Pause / Next Track, Show Desktop, Turn Off Display, Flush DNS, Show IP Address…`],
        ['Windows Settings & Bookmarks', { name: 'Settings2', tint: 'gray' }, 'windows-settings', `Jump straight to any Windows Settings page (Wi-Fi, Bluetooth, Display, Startup Apps…), or search your Chrome / Edge / Brave bookmarks with **Search Browser Bookmarks**.`],
      ],
    },
    {
      section: 'Power Users',
      items: [
        ['Script Commands', { name: 'Terminal', tint: 'gray' }, 'script-commands', `Turn any PowerShell, JavaScript, Python or Batch script into a Flare command — the same format Raycast uses, so many community scripts work. Two examples are included; **Create Script Command** makes a new one.`],
        ['Utilities', { name: 'Fingerprint', tint: 'green' }, 'uuid', `Generate UUID, Generate Password, Lorem Ipsum — each copies instantly. And for celebrating: **Confetti** 🎉`],
        ['Settings', { name: 'Settings', tint: 'gray' }, 'settings', `**Ctrl+,** anywhere. Change hotkeys, theme and accent color, AI keys & models, clipboard rules, file folders, and enable / alias / hotkey every single command in the Extensions tab. Export everything as a backup.`],
      ],
    },
  ];

  function tourView() {
    return {
      id: 'tour',
      type: 'list',
      title: 'Feature Tour',
      icon: T('Map', 'red'),
      placeholder: 'Search features…',
      detail: (it) => `<article class="markdown tour">${F.md(`## ${it.title}\n\n${it.body}`)}</article>`,
      sections: TOUR.map((s) => ({
        title: s.section,
        items: s.items.map(([title, icon, cmd, body]) => ({
          id: title,
          title,
          icon,
          body,
          keywords: [body],
          actions: [cmd ? { title: 'Try It', icon: 'Play', run: () => F.runCommand(cmd) } : { title: 'Got It', icon: 'Check', run: () => F.popToRoot() }, { title: 'Back to Root Search', icon: 'Search', run: () => F.popToRoot() }],
        })),
      })),
    };
  }
})();
