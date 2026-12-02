/* AI features: Quick AI, AI Chat, AI Commands — Claude and Gemini. */
(() => {
  const T = (name, tint) => ({ name, tint });
  F.models = { claude: [], gemini: [] };

  // ---------- streaming plumbing ----------
  const handlers = new Map();
  F.on('ai:chunk', (p) => handlers.get(p.id)?.chunk(p.text));
  F.on('ai:done', (p) => handlers.get(p.id)?.done(p));
  F.on('ai:error', (p) => handlers.get(p.id)?.error(p.error));
  // MCP: Claude wants to run a tool that could change something — ask first.
  F.on('ai-approval', async ({ reqId, server, title, input }) => {
    const args = JSON.stringify(input, null, 1).replace(/\s+/g, ' ');
    const ok = await F.confirm({
      title: `Let Claude use “${title}”?`,
      message: `From @${server}. This tool can make changes.\n${args.length > 300 ? args.slice(0, 300) + '…' : args}`,
      primary: 'Allow',
      icon: { name: 'Wrench', tint: 'orange' },
    });
    F.call('ai.approve', reqId, ok);
  });

  F.aiStream = (opts, onChunk) => {
    const id = F.uid();
    const promise = new Promise((resolve, reject) => {
      handlers.set(id, {
        chunk: (t) => onChunk?.(t),
        done: (p) => (handlers.delete(id), resolve(p)),
        error: (e) => (handlers.delete(id), reject(new Error(e))),
      });
    });
    F.call('ai.stream', id, opts);
    return { id, promise, cancel: () => F.call('ai.cancel', id) };
  };

  F.loadModels = async () => {
    F.models = await F.call('ai.models');
  };

  const modelOptions = () => [
    ...F.models.claude.map((m) => ({ value: m.id, title: 'Claude · ' + m.name.replace(/^Claude /, '') })),
    ...F.models.gemini.map((m) => ({ value: m.id, title: 'Gemini · ' + m.name.replace(/^Gemini /, '') })),
  ];
  F.modelOptions = modelOptions;
  const modelName = (id) => modelOptions().find((o) => o.value === id)?.title || id;

  function needsKey(model) {
    const gem = /^gemini|^gemma/i.test(model);
    if (gem && !F.settings.hasGemini) return 'Gemini';
    if (!gem && !F.settings.hasAnthropic) return 'Claude';
    return null;
  }

  function missingKeyView(provider) {
    return {
      type: 'detail',
      title: 'API key needed',
      icon: T('KeyRound', 'orange'),
      markdown: `## Add your ${provider} API key\n\nFlare talks to ${provider} directly with your own key — nothing goes through a middleman.\n\n- **Claude:** get a key at console.anthropic.com → API Keys\n- **Gemini:** get a key at aistudio.google.com → Get API key\n\nPress **Enter** to open Settings → AI.`,
      actions: [{ title: 'Open AI Settings', icon: 'Settings', run: () => F.replace(F.settingsView('ai')) }],
    };
  }

  // ================================================================ Quick AI
  F.register({ id: 'quick-ai', title: 'Ask AI', subtitle: 'Quick AI', icon: T('Sparkles', 'purple'), keywords: ['ai', 'question', 'claude', 'gemini', 'gpt'], run: (o) => (o.query ? F.push(quickAiView(o.query)) : F.push(askForm())) });

  function askForm() {
    return {
      type: 'form',
      title: 'Ask AI',
      icon: T('Sparkles', 'purple'),
      enterSubmits: true,
      fields: [{ id: 'q', title: 'Question', placeholder: 'Ask anything…' }],
      actions: [{ title: 'Ask', icon: 'Sparkles', run: (_, v) => v.values.q && F.replace(quickAiView(v.values.q)) }],
    };
  }

  function quickAiView(question) {
    const model = F.settings.quickAiModel || F.settings.aiModel;
    const missing = needsKey(model);
    if (missing) return missingKeyView(missing);
    const view = {
      type: 'detail',
      id: 'quick-ai',
      title: 'Quick AI',
      icon: T('Sparkles', 'purple'),
      placeholder: 'Ask a follow-up…',
      messages: [{ role: 'user', content: question }],
      model,
      markdown: '',
      accessory: { value: model, options: modelOptions(), onChange: (v) => ((view.model = v), regenerate()) },
      actions: () => {
        const followUp = F.el.search.value.trim();
        const last = lastAnswer();
        return [
          followUp ? { title: 'Ask Follow-up', icon: 'Send', run: () => ask(followUp) } : { title: 'Copy Answer', icon: 'Copy', run: () => F.hudCopy(last) },
          { title: 'Paste Answer', icon: 'ClipboardPaste', run: () => F.call('launcher.paste', last) },
          followUp && { title: 'Copy Answer', icon: 'Copy', shortcut: 'ctrl+shift+c', run: () => F.hudCopy(last) },
          { title: 'Continue in Chat', icon: 'MessagesSquare', shortcut: 'ctrl+j', run: () => F.replace(chatView({ messages: view.messages, model: view.model })) },
          view.stream ? { title: 'Stop Generating', icon: 'Square', shortcut: 'ctrl+.', run: () => view.stream.cancel() } : { title: 'Regenerate', icon: 'RefreshCw', shortcut: 'ctrl+r', run: regenerate },
        ].filter(Boolean);
      },
      onQuery: () => F.updateActionBar(),
      onMount: () => run(),
      onUnmount: () => view.stream?.cancel(),
    };
    const lastAnswer = () => [...view.messages].reverse().find((m) => m.role === 'assistant')?.content || '';
    const renderMd = (live = '') => {
      view.markdown = view.messages
        .map((m, i) => (m.role === 'user' ? (i === 0 ? `<div class="qa-q">${F.esc(m.content)}</div>` : `<div class="qa-q follow">${F.esc(m.content)}</div>`) : m.content))
        .join('\n\n') + (live ? '\n\n' + live : '');
      F.updateDetail(view);
    };
    async function run() {
      let live = '';
      renderMd('<span class="typing"></span>');
      F.loading(true);
      view.stream = F.aiStream({ model: view.model, messages: view.messages, effort: F.settings.aiEffort }, (t) => {
        live += t;
        renderMd(live);
      });
      try {
        const res = await view.stream.promise;
        view.messages.push({ role: 'assistant', content: res.text });
      } catch (e) {
        view.messages.push({ role: 'assistant', content: `> ⚠️ ${e.message}` });
      }
      view.stream = null;
      F.loading(false);
      renderMd();
    }
    function ask(text) {
      F.el.search.value = '';
      view.query = '';
      view.messages.push({ role: 'user', content: text });
      run();
    }
    function regenerate() {
      view.stream?.cancel();
      if (view.messages[view.messages.length - 1]?.role === 'assistant') view.messages.pop();
      run();
    }
    return view;
  }

  // ================================================================ AI Chat
  F.register({ id: 'ai-chat', title: 'AI Chat', subtitle: 'AI', icon: T('MessagesSquare', 'purple'), keywords: ['chat', 'claude', 'gemini', 'conversation', 'gpt'], run: (o) => F.push(chatView(o)) });
  F.register({ id: 'ai-chat-history', title: 'AI Chat History', subtitle: 'AI', icon: T('History', 'purple'), keywords: ['conversations'], run: () => F.push(chatHistoryView()) });

  function chatView(o = {}) {
    const model = o.chat?.model || o.model || F.settings.aiModel;
    const missing = needsKey(model);
    if (missing) return missingKeyView(missing);
    const chat = o.chat ? structuredClone(o.chat) : { id: null, title: 'New Chat', model, messages: o.messages ? structuredClone(o.messages) : [], created: Date.now() };
    const view = {
      type: 'custom',
      id: 'ai-chat',
      className: 'chat-body',
      title: 'AI Chat',
      icon: T('MessagesSquare', 'purple'),
      placeholder: 'Ask anything…  (Enter to send)',
      chat,
      pending: { images: [], text: o.attachText || '' },
      webSearch: !!F.settings.aiWebSearch,
      accessory: { value: chat.model, options: modelOptions(), onChange: (v) => ((chat.model = v), save()) },
      render(body) {
        if (!chat.messages.length && !view.live) {
          body.innerHTML = `<div class="empty chat-empty">${F.icon(T('Sparkles', 'purple'), 44)}
            <div class="empty-title">${F.esc(modelName(chat.model))}</div>
            <div class="empty-desc">Ask anything. Ctrl+K for actions — attach clipboard image (Ctrl+Shift+I), web search, history.</div>
            <div class="chips">${['Explain quantum computing simply', 'Write a haiku about Mondays', 'Plan a 3-day trip to Tokyo', 'Help me write a cover letter'].map((s) => `<button class="chip">${F.esc(s)}</button>`).join('')}</div></div>`;
          body.querySelectorAll('.chip').forEach((b) => (b.onclick = () => send(b.textContent)));
        } else {
          body.innerHTML = `<div class="messages">${chat.messages.map(msgHTML).join('')}${view.live !== undefined && view.live !== null ? msgHTML({ role: 'assistant', content: view.live || '<span class="typing"></span>' }) : ''}</div>`;
          F.enhanceCode(body);
          body.scrollTop = body.scrollHeight;
        }
        renderAttachments();
      },
      actions: () => [
        { title: 'Send Message', icon: 'Send', run: () => send(F.el.search.value) },
        view.stream && { title: 'Stop Generating', icon: 'Square', shortcut: 'ctrl+.', run: () => view.stream.cancel() },
        { title: 'Copy Last Response', icon: 'Copy', shortcut: 'ctrl+shift+c', run: () => F.hudCopy(lastAnswer()) },
        { title: 'Paste Last Response', icon: 'ClipboardPaste', shortcut: 'ctrl+shift+v', run: () => F.call('launcher.paste', lastAnswer()) },
        { title: 'New Chat', icon: 'Plus', shortcut: 'ctrl+n', run: () => F.replace(chatView({ model: chat.model })) },
        { title: 'Chat History', icon: 'History', shortcut: 'ctrl+p', run: () => F.push(chatHistoryView()) },
        { title: 'Attach Clipboard Image', icon: 'Image', shortcut: 'ctrl+shift+i', run: attachClipboardImage },
        { title: 'Attach Clipboard Text', icon: 'Paperclip', shortcut: 'ctrl+shift+t', run: attachClipboardText },
        { title: view.webSearch ? 'Turn Off Web Search' : 'Turn On Web Search', icon: 'Globe', shortcut: 'ctrl+shift+w', run: () => ((view.webSearch = !view.webSearch), F.toast(view.webSearch ? 'Web search on' : 'Web search off'), renderAttachments()) },
        chat.messages.length && { title: 'Regenerate Last Response', icon: 'RefreshCw', shortcut: 'ctrl+r', run: regenerate },
        chat.id && { title: 'Delete Chat', icon: 'Trash2', style: 'destructive', shortcut: 'ctrl+x', run: async () => (await F.confirm({ title: 'Delete this chat?', primary: 'Delete', destructive: true })) && (await F.call('chats.remove', chat.id), F.replace(chatView({ model: chat.model }))) },
      ],
      onKey(e, combo) {
        if (combo === 'arrowup' && !F.el.search.value) {
          const lastUser = [...chat.messages].reverse().find((m) => m.role === 'user');
          if (lastUser) F.el.search.value = lastUser.content;
          return true;
        }
      },
      onMount() {
        F.el.search.focus();
        if (o.query && o.send) setTimeout(() => send(o.query), 0);
        else if (o.query) F.el.search.value = o.query;
        if (o.attachImage) view.pending.images.push(o.attachImage);
      },
      onUnmount: () => view.stream?.cancel(),
    };

    const lastAnswer = () => [...chat.messages].reverse().find((m) => m.role === 'assistant')?.content || '';

    function msgHTML(m) {
      const user = m.role === 'user';
      const imgs = (m.images || []).map((src) => `<img class="msg-img" src="${F.esc(src)}"/>`).join('');
      const ctx = m.context ? `<details class="msg-ctx"><summary>${F.svg('Paperclip', 12)} Attached text (${m.context.length.toLocaleString()} chars)</summary><pre>${F.esc(m.context.slice(0, 3000))}</pre></details>` : '';
      return `<div class="msg ${user ? 'user' : 'bot'}">
        <div class="msg-head">${user ? F.icon(T('User', 'gray'), 18) + '<span>You</span>' : F.icon(T('Sparkles', 'purple'), 18) + `<span>${F.esc(modelName(m.model || chat.model))}</span>`}</div>
        <div class="msg-body markdown">${imgs}${ctx}${user ? F.esc(m.content).replace(/\n/g, '<br/>') : F.md(m.content)}</div>
      </div>`;
    }

    function renderAttachments() {
      if (F.view() !== view) return;
      const chips = [];
      view.pending.images.forEach((src, i) => chips.push(`<span class="att" data-img="${i}"><img src="${F.esc(src)}"/>×</span>`));
      if (view.pending.text) chips.push(`<span class="att" data-txt="1">${F.svg('Paperclip', 12)} Text ×</span>`);
      if (view.webSearch) chips.push(`<span class="att web">${F.svg('Globe', 12)} Web</span>`);
      F.el.attachments.innerHTML = chips.join('');
      F.el.attachments.querySelectorAll('[data-img]').forEach((n) => (n.onclick = () => (view.pending.images.splice(+n.dataset.img, 1), renderAttachments())));
      F.el.attachments.querySelectorAll('[data-txt]').forEach((n) => (n.onclick = () => ((view.pending.text = ''), renderAttachments())));
    }

    async function attachClipboardImage() {
      const list = await F.call('clipboard.list');
      const img = list.find((c) => c.type === 'image');
      if (!img) return F.toast('No image in clipboard history', 'failure');
      view.pending.images.push(img.thumb.length > 50 ? await imageDataUrl(img) : img.thumb);
      renderAttachments();
      F.toast('Image attached');
    }
    async function imageDataUrl(img) {
      return img.thumb; // thumbnails are ≤360px wide, plenty for vision and cheap on tokens
    }
    async function attachClipboardText() {
      const list = await F.call('clipboard.list');
      const t = list.find((c) => c.type !== 'image');
      if (!t) return F.toast('No text in clipboard history', 'failure');
      view.pending.text = t.text;
      renderAttachments();
      F.toast('Text attached');
    }

    async function save() {
      if (!chat.messages.length) return;
      chat.updated = Date.now();
      const saved = await F.call('chats.save', JSON.parse(JSON.stringify(chat)));
      chat.id = saved.id;
    }

    function apiMessages() {
      return chat.messages.map((m) => ({ role: m.role, content: m.context ? `${m.content}\n\n<attached>\n${m.context}\n</attached>` : m.content, images: m.images }));
    }

    async function generate() {
      view.live = '';
      F.refresh();
      F.loading(true);
      view.stream = F.aiStream({ model: chat.model, messages: apiMessages(), webSearch: view.webSearch, effort: F.settings.aiEffort === 'low' ? 'medium' : F.settings.aiEffort }, (t) => {
        view.live += t;
        if (F.view() === view) F.refresh();
      });
      F.updateActionBar();
      try {
        const res = await view.stream.promise;
        chat.messages.push({ role: 'assistant', content: res.text || '_(no response)_', model: chat.model });
      } catch (e) {
        chat.messages.push({ role: 'assistant', content: `> ⚠️ ${e.message}`, model: chat.model, error: true });
      }
      view.stream = null;
      view.live = null;
      F.loading(false);
      if (chat.title === 'New Chat') autoTitle();
      await save();
      if (F.view() === view) F.refresh();
    }

    async function autoTitle() {
      const first = chat.messages.find((m) => m.role === 'user')?.content || '';
      chat.title = first.slice(0, 50) || 'New Chat';
      try {
        const s = F.aiStream({ model: chat.model, effort: 'low', messages: [{ role: 'user', content: `Give a 2-5 word title for a chat that starts with this message. Reply with the title only, no quotes.\n\n${first.slice(0, 1000)}` }] });
        const r = await s.promise;
        if (r.text && r.text.length < 80) chat.title = r.text.trim().replace(/^["']|["']$/g, '');
        save();
      } catch {}
    }

    function send(text) {
      text = (text || '').trim();
      if (!text && !view.pending.images.length) return;
      if (view.stream) return F.toast('Wait for the current response, or press Ctrl+. to stop', 'failure');
      chat.messages.push({ role: 'user', content: text, images: view.pending.images.length ? [...view.pending.images] : undefined, context: view.pending.text || undefined });
      view.pending = { images: [], text: '' };
      F.el.search.value = '';
      view.query = '';
      generate();
    }

    function regenerate() {
      if (view.stream) view.stream.cancel();
      if (chat.messages[chat.messages.length - 1]?.role === 'assistant') chat.messages.pop();
      if (chat.messages.length) generate();
    }

    return view;
  }

  function chatHistoryView() {
    return {
      id: 'chat-history',
      type: 'list',
      title: 'AI Chat History',
      icon: T('History', 'purple'),
      detail: (it) => `<div class="chat-preview">${it.c.messages.slice(-6).map((m) => `<div class="cp ${m.role}"><b>${m.role === 'user' ? 'You' : 'AI'}</b> ${F.esc(m.content.slice(0, 400))}</div>`).join('')}</div>`,
      empty: { icon: T('MessagesSquare', 'purple'), title: 'No chats yet' },
      async load() {
        const list = await F.call('chats.list');
        return [
          {
            items: list
              .sort((a, b) => (b.updated || 0) - (a.updated || 0))
              .map((c) => ({
                id: c.id,
                c,
                title: c.title,
                subtitle: `${c.messages.length} messages`,
                icon: 'MessagesSquare',
                keywords: c.messages.map((m) => m.content.slice(0, 500)),
                accessories: [{ text: F.timeAgo(c.updated || c.created) }],
                actions: [
                  { title: 'Open Chat', icon: 'MessagesSquare', run: () => F.push(chatView({ chat: c })) },
                  { title: 'Copy Transcript', icon: 'Copy', shortcut: 'ctrl+shift+c', run: () => F.hudCopy(c.messages.map((m) => `${m.role === 'user' ? 'You' : 'AI'}: ${m.content}`).join('\n\n')) },
                  { title: 'Delete Chat', icon: 'Trash2', style: 'destructive', shortcut: 'ctrl+x', run: async () => (await F.confirm({ title: `Delete “${c.title}”?`, primary: 'Delete', destructive: true })) && (await F.call('chats.remove', c.id), F.refresh()) },
                ],
              })),
          },
        ];
      },
      extraActions: () => [{ title: 'New Chat', icon: 'Plus', shortcut: 'ctrl+n', run: () => F.push(chatView()) }],
    };
  }

  // ================================================================ AI Commands
  F.register({ id: 'ai-commands', title: 'Search AI Commands', subtitle: 'AI', icon: T('Wand2', 'purple'), keywords: ['ai', 'prompts'], run: () => F.push(aiCommandsView()) });
  F.register({ id: 'create-ai-command', title: 'Create AI Command', subtitle: 'AI', icon: T('WandSparkles', 'purple'), keywords: ['prompt'], run: () => F.push(aiCommandForm()) });
  F.register({
    id: 'translate',
    title: 'Translate',
    subtitle: 'AI',
    icon: T('Languages', 'purple'),
    keywords: ['language', 'spanish', 'french', 'german'],
    run: () =>
      F.push(
        F.argumentsForm({
          title: 'Translate',
          icon: T('Languages', 'purple'),
          args: [{ placeholder: 'Text' }, { placeholder: 'To language (default English)', optional: true }],
          submitTitle: 'Translate',
          submit: ([text, lang]) =>
            F.replace(aiResultView({ name: 'Translate', icon: 'Languages', prompt: `Translate the text to ${lang || 'English'}. Reply with only the translation.\n\nText:\n"""\n{selection}\n"""` }, text, false)),
        })
      ),
  });

  F.runAiCommand = async (c, o = {}) => {
    const model = c.model || F.settings.aiModel;
    const missing = needsKey(model);
    if (missing) return F.push(missingKeyView(missing));
    let text = o.selection;
    let fromSelection = !!text;
    if (text === undefined || text === null) {
      F.toast('Reading selected text…', 'animated');
      text = await F.call('launcher.selection');
      fromSelection = !!text;
      F.hideToast();
    }
    if (!text && c.prompt.includes('{selection}')) {
      const list = await F.call('clipboard.list');
      const clip = list.find((x) => x.type !== 'image')?.text || '';
      return F.push({
        type: 'form',
        title: c.name,
        icon: T(c.icon || 'Sparkles', 'purple'),
        fields: [
          { id: 'text', type: 'textarea', title: 'Text', value: clip, rows: 10, info: 'No text was selected, so your latest clipboard text is filled in. Edit it or paste something else.' },
        ],
        actions: [{ title: 'Run ' + c.name, icon: 'Sparkles', run: (_, v) => v.values.text && F.replace(aiResultView(c, v.values.text, false)) }],
      });
    }
    F.push(aiResultView(c, text, fromSelection));
  };

  function aiResultView(c, text, fromSelection) {
    const model = c.model || F.settings.aiModel;
    const prompt = c.prompt.includes('{selection}') ? c.prompt.replace(/\{selection\}/g, text) : c.prompt + (text ? `\n\n${text}` : '');
    const view = {
      type: 'detail',
      title: c.name,
      icon: T(c.icon || 'Sparkles', 'purple'),
      placeholder: 'Ask a follow-up…',
      markdown: '',
      model,
      accessory: { value: model, options: modelOptions(), onChange: (v) => ((view.model = v), go()) },
      metadata: [
        { label: 'Command', value: c.name },
        { label: 'Model', value: modelName(model) },
        { label: 'Input', value: fromSelection ? 'Selected text' : 'Typed text' },
        { label: 'Characters', value: text.length.toLocaleString() },
      ],
      actions: () => {
        const follow = F.el.search.value.trim();
        return [
          follow && { title: 'Continue in Chat', icon: 'MessagesSquare', run: () => F.replace(chatView({ model: view.model, messages: [{ role: 'user', content: prompt }, { role: 'assistant', content: view.result || '' }], query: follow, send: true })) },
          fromSelection ? { title: 'Paste Response', icon: 'ClipboardPaste', run: () => F.call('launcher.paste', view.result || '') } : { title: 'Copy Response', icon: 'Copy', run: () => F.hudCopy(view.result || '') },
          fromSelection ? { title: 'Copy Response', icon: 'Copy', run: () => F.hudCopy(view.result || '') } : { title: 'Paste Response', icon: 'ClipboardPaste', run: () => F.call('launcher.paste', view.result || '') },
          !follow && { title: 'Continue in Chat', icon: 'MessagesSquare', shortcut: 'ctrl+j', run: () => F.replace(chatView({ model: view.model, messages: [{ role: 'user', content: prompt }, { role: 'assistant', content: view.result || '' }] })) },
          view.stream ? { title: 'Stop Generating', icon: 'Square', shortcut: 'ctrl+.', run: () => view.stream.cancel() } : { title: 'Regenerate', icon: 'RefreshCw', shortcut: 'ctrl+r', run: go },
          { title: 'Copy Original Text', icon: 'Copy', shortcut: 'ctrl+shift+o', run: () => F.hudCopy(text) },
        ].filter(Boolean);
      },
      onQuery: () => F.updateActionBar(),
      onMount: () => go(),
      onUnmount: () => view.stream?.cancel(),
    };
    async function go() {
      view.result = '';
      view.markdown = '<span class="typing"></span>';
      F.updateDetail(view);
      F.loading(true);
      view.stream = F.aiStream({ model: view.model, messages: [{ role: 'user', content: prompt }], system: 'You are a writing and coding assistant inside a desktop launcher. Follow the instruction exactly. Never add preambles like "Here is".' }, (t) => {
        view.result += t;
        view.markdown = view.result;
        F.updateDetail(view);
      });
      try {
        const r = await view.stream.promise;
        view.result = r.text;
        view.markdown = r.text;
        if (c.mode === 'paste' && fromSelection && !r.cancelled) {
          view.stream = null;
          F.loading(false);
          F.call('launcher.paste', r.text.trim());
          return;
        }
      } catch (e) {
        view.markdown = `> ⚠️ ${e.message}`;
      }
      view.stream = null;
      F.loading(false);
      F.updateDetail(view);
    }
    return view;
  }

  function aiCommandsView() {
    return {
      id: 'ai-commands',
      type: 'list',
      title: 'AI Commands',
      icon: T('Wand2', 'purple'),
      detail: (it) => `<pre class="preview-text">${F.esc(it.c.prompt)}</pre>` + `<div class="meta"><div class="meta-row"><div class="meta-label">Output</div><div class="meta-value">${it.c.mode === 'paste' ? 'Replace selected text' : 'Show result'}</div></div><div class="meta-row"><div class="meta-label">Model</div><div class="meta-value">${F.esc(it.c.model ? modelName(it.c.model) : 'Default')}</div></div></div>`,
      async load() {
        F.data.aiCommands = await F.call('aiCommands.list');
        return [
          {
            items: F.data.aiCommands.map((c) => ({
              id: c.id,
              c,
              title: c.name,
              icon: T(c.icon || 'Sparkles', 'purple'),
              accessories: c.mode === 'paste' ? [{ tag: 'Replaces selection' }] : [],
              actions: [
                { title: 'Run AI Command', icon: 'Sparkles', run: () => F.runAiCommand(c) },
                { title: 'Edit AI Command', icon: 'Pencil', shortcut: 'ctrl+e', run: () => F.push(aiCommandForm(c)) },
                { title: 'Duplicate', icon: 'Copy', shortcut: 'ctrl+d', run: () => F.push(aiCommandForm({ ...c, id: undefined, name: c.name + ' Copy' })) },
                { title: 'Delete AI Command', icon: 'Trash2', style: 'destructive', shortcut: 'ctrl+x', run: async () => (await F.confirm({ title: `Delete “${c.name}”?`, primary: 'Delete', destructive: true })) && (await F.call('aiCommands.remove', c.id), await F.loadData(), F.refresh(true)) },
              ],
            })),
          },
        ];
      },
      extraActions: () => [
        { title: 'Create AI Command', icon: 'Plus', shortcut: 'ctrl+n', run: () => F.push(aiCommandForm()) },
        { title: 'Restore Default AI Commands', icon: 'RotateCcw', run: async () => (await F.confirm({ title: 'Restore the default AI commands?', message: 'Your custom AI commands will be removed.', primary: 'Restore', destructive: true })) && (await F.call('aiCommands.reset'), await F.loadData(), F.refresh()) },
      ],
    };
  }

  function aiCommandForm(c = {}) {
    return {
      type: 'form',
      title: c.id ? 'Edit AI Command' : 'Create AI Command',
      icon: T('WandSparkles', 'purple'),
      fields: [
        { id: 'name', title: 'Name', value: c.name || '', placeholder: 'Convert to Bullet Points' },
        { id: 'prompt', type: 'textarea', title: 'Prompt', rows: 8, value: c.prompt || 'Rewrite the text as concise bullet points.\n\nText:\n"""\n{selection}\n"""', info: '{selection} is replaced with the selected text (or text you type when nothing is selected).' },
        { id: 'mode', type: 'dropdown', title: 'Output', value: c.mode || 'detail', options: [{ value: 'detail', title: 'Show result in Flare' }, { value: 'paste', title: 'Replace selected text automatically' }] },
        { id: 'model', type: 'dropdown', title: 'Model', value: c.model || '', options: [{ value: '', title: 'Default model' }, ...modelOptions()] },
        { id: 'icon', title: 'Icon', value: c.icon || 'Sparkles', placeholder: 'Lucide icon name, e.g. Sparkles, PenLine, Code', info: 'Browse names at lucide.dev/icons (PascalCase).' },
      ],
      actions: [
        {
          title: 'Save AI Command',
          icon: 'Check',
          run: async (_, v) => {
            if (!v.values.name || !v.values.prompt) return F.toast('Name and prompt are required', 'failure');
            await F.call('aiCommands.save', { id: c.id, ...v.values });
            await F.loadData();
            F.toast('AI command saved');
            F.pop();
          },
        },
      ],
    };
  }

  F.chatView = chatView;
})();
