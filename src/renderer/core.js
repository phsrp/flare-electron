/* Flare renderer core: view stack, list/grid/detail/form rendering, actions, keyboard. */
const F = (window.F = {});
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

F.call = (m, ...a) => window.flare.call(m, ...a);
F.on = (e, cb) => window.flare.on(e, cb);
F.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
F.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
F.uid = () => Math.random().toString(36).slice(2, 10);

// ---------------------------------------------------------------- icons
F.svg = (name, size = 16) => {
  const node = window.lucide?.icons?.[name] || window.lucide?.icons?.Circle;
  if (!node) return '';
  const inner = node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
};

const TINTS = {
  red: '#ff5f57', orange: '#ff9f0a', yellow: '#ffd60a', green: '#30d158', mint: '#63e6be', teal: '#40c8e0',
  blue: '#0a84ff', indigo: '#5e5ce6', purple: '#bf5af2', pink: '#ff375f', gray: '#8e8e93', brown: '#ac8e68',
};
F.TINTS = TINTS;

// Rosé Pine (rosepinetheme.com). Theme value -> Windows light/dark mode, accent, and icon tile colors.
const ROSE = {
  base: { love: '#eb6f92', gold: '#f6c177', rose: '#ebbcba', pine: '#31748f', foam: '#9ccfd8', iris: '#c4a7e7', muted: '#6e6a86', ink: '#191724' },
  moon: { love: '#eb6f92', gold: '#f6c177', rose: '#ea9a97', pine: '#3e8fb0', foam: '#9ccfd8', iris: '#c4a7e7', muted: '#6e6a86', ink: '#232136' },
  dawn: { love: '#b4637a', gold: '#ea9d34', rose: '#d7827e', pine: '#286983', foam: '#56949f', iris: '#907aa9', muted: '#9893a5', ink: '#faf4ed' },
};
const roseTints = (c) => ({
  red: c.love, pink: c.love, orange: c.gold, yellow: c.gold, brown: c.rose, green: c.foam, mint: c.foam, teal: c.foam,
  blue: c.pine, indigo: c.iris, purple: c.iris, gray: c.muted,
});
F.THEMES = {
  rosepine: { mode: 'dark', accent: ROSE.base.rose, tints: roseTints(ROSE.base) },
  'rosepine-moon': { mode: 'dark', accent: ROSE.moon.rose, tints: roseTints(ROSE.moon) },
  'rosepine-dawn': { mode: 'light', accent: ROSE.dawn.rose, tints: roseTints(ROSE.dawn) },
};
// White glyphs on dark tiles, dark glyphs on pale ones (Rosé Pine's gold/foam/rose are light).
const glyphOn = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? '#191724' : '#fff';
};

F.icon = (spec, size = 20) => {
  if (!spec) return `<span class="ic" style="width:${size}px;height:${size}px"></span>`;
  if (typeof spec === 'string') {
    if (/^(data:|file:|https?:)/.test(spec)) return `<img class="ic" src="${F.esc(spec)}" width="${size}" height="${size}" draggable="false"/>`;
    if (/^[A-Z][A-Za-z0-9]+$/.test(spec)) return `<span class="ic plain" style="width:${size}px;height:${size}px">${F.svg(spec, Math.round(size * 0.8))}</span>`;
    return `<span class="ic emoji" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.82)}px">${F.esc(spec)}</span>`;
  }
  if (spec.color) return `<span class="ic swatch" style="width:${size}px;height:${size}px;background:${F.esc(spec.color)}"></span>`;
  if (spec.name) {
    const palette = F.THEMES[F.settings?.theme]?.tints;
    const tint = palette?.[spec.tint] || TINTS[spec.tint] || spec.tint || TINTS.gray;
    const fg = palette && /^#[0-9a-f]{6}$/i.test(tint) ? `;color:${glyphOn(tint)}` : '';
    return `<span class="ic tile" style="width:${size}px;height:${size}px;background:${tint}${fg}">${F.svg(spec.name, Math.round(size * 0.62))}</span>`;
  }
  return '';
};

F.kbd = (shortcut) =>
  (shortcut || '')
    .split('+')
    .map((k) => `<kbd>${F.esc({ ctrl: 'Ctrl', shift: '⇧', alt: 'Alt', enter: '↵', backspace: '⌫', delete: 'Del', escape: 'Esc', arrowup: '↑', arrowdown: '↓', space: 'Space', tab: 'Tab' }[k] || k.toUpperCase())}</kbd>`)
    .join('');

// ---------------------------------------------------------------- markdown
if (window.marked) marked.setOptions({ gfm: true, breaks: true });
F.md = (text) => {
  const html = window.marked ? marked.parse(String(text || '')) : F.esc(text);
  return window.DOMPurify ? DOMPurify.sanitize(html) : html;
};

// ---------------------------------------------------------------- fuzzy matching
F.score = (q, text) => {
  if (!q) return 1;
  if (!text) return -1;
  const t = String(text).toLowerCase();
  const idx = t.indexOf(q);
  if (idx === 0) return 100 - Math.min(t.length, 50) * 0.2;
  if (idx > 0) return /[\s\-_./(]/.test(t[idx - 1]) ? 80 - idx * 0.1 : 55 - idx * 0.1;
  // subsequence / acronym match
  let ti = 0, s = 0, run = 0;
  for (const ch of q) {
    if (ch === ' ') continue;
    const f = t.indexOf(ch, ti);
    if (f < 0) return -1;
    const wordStart = f === 0 || /[\s\-_./]/.test(t[f - 1]);
    run = f === ti ? run + 1 : 0;
    s += (wordStart ? 4 : 1) + run;
    ti = f + 1;
  }
  return Math.min(45, 10 + s);
};

F.match = (q, item) => {
  if (!q) return 1;
  q = q.toLowerCase().trim();
  let best = F.score(q, item.title);
  for (const k of item.keywords || []) best = Math.max(best, F.score(q, k) - 5);
  if (item.subtitle) best = Math.max(best, F.score(q, item.subtitle) - 25);
  if (item.alias && item.alias.toLowerCase() === q) best = 200;
  else if (item.alias && item.alias.toLowerCase().startsWith(q)) best = Math.max(best, 120);
  return best;
};

// ---------------------------------------------------------------- state
F.stack = [];
F.settings = {};
F.view = () => F.stack[F.stack.length - 1];

const el = {
  app: $('#app'), search: $('#search'), back: $('#back'), accessory: $('#accessory'), body: $('#body'),
  progress: $('#progress'), navTitle: $('#nav-title'), toast: $('#toast'), primary: $('#primary-action'),
  actionsBtn: $('#actions-btn'), panel: $('#action-panel'), actionList: $('#action-list'),
  actionSearch: $('#action-search'), modal: $('#modal'), attachments: $('#attachments'),
};
F.el = el;
el.back.innerHTML = F.svg('ArrowLeft', 16);

F.push = (view) => {
  const cur = F.view();
  if (cur) cur.query = el.search.value;
  view.query = view.query || '';
  view.selected = view.selected || 0;
  F.stack.push(view);
  F.mount(view);
};

F.pop = () => {
  if (F.stack.length <= 1) return F.hide();
  const v = F.stack.pop();
  v.onUnmount?.();
  F.mount(F.view(), true);
};

F.popToRoot = (clear = true) => {
  while (F.stack.length > 1) F.stack.pop().onUnmount?.();
  const root = F.view();
  if (clear) {
    root.query = '';
    root.selected = 0;
  }
  F.mount(root);
};

F.replace = (view) => {
  const v = F.stack.pop();
  v?.onUnmount?.();
  F.push(view);
};

F.hide = () => F.call('launcher.hide');

F.mount = (view, returning = false) => {
  closePanel();
  el.search.value = view.query || '';
  el.search.placeholder = view.placeholder || (view.type === 'list' || view.type === 'grid' ? 'Search…' : '');
  el.search.readOnly = !!view.readOnlySearch;
  el.app.dataset.view = view.type;
  el.app.dataset.id = view.id || '';
  el.back.classList.toggle('hidden', F.stack.length <= 1);
  el.navTitle.innerHTML = view.navTitle === false ? '' : `${F.icon(view.icon || { name: 'Zap', tint: 'red' }, 18)}<span>${F.esc(view.title || 'Flare')}</span>`;
  el.attachments.innerHTML = '';
  if (!returning && view.load) el.body.innerHTML = '';
  F.renderAccessory();
  if (!returning) view.onMount?.(view);
  F.refresh();
  el.search.focus();
};

F.renderAccessory = () => {
  const view = F.view();
  const acc = view.accessory;
  if (!acc) {
    el.accessory.innerHTML = '';
    return;
  }
  const opts = acc.options.map((o) => `<option value="${F.esc(o.value)}" ${o.value === acc.value ? 'selected' : ''}>${F.esc(o.title)}</option>`);
  el.accessory.innerHTML = `<select class="dropdown" title="${F.esc(acc.tooltip || '')}">${opts.join('')}</select>`;
  $('select', el.accessory).onchange = (e) => {
    acc.value = e.target.value;
    acc.onChange?.(acc.value);
    view.selected = 0;
    F.refresh();
    el.search.focus();
  };
};

F.loading = (on) => el.progress.classList.toggle('hidden', !on);

// ---------------------------------------------------------------- refresh
let loadToken = 0;
F.refresh = async (keepSelection = false) => {
  const view = F.view();
  if (!view) return;
  if (view.type === 'list' || view.type === 'grid') {
    const token = ++loadToken;
    let sections;
    const q = el.search.value;
    if (view.load) {
      const r = view.load(q, view);
      if (r && typeof r.then === 'function') {
        F.loading(true);
        sections = await r.catch((e) => {
          F.toast(e.message || String(e), 'failure');
          return [];
        });
        if (token !== loadToken) return;
        F.loading(false);
      } else sections = r;
    } else sections = view.sections || [{ items: view.items || [] }];
    if (view.filter !== false && q && !view.load?.filtersItself) sections = filterSections(sections, q);
    view._sections = (sections || []).filter((s) => s.items && s.items.length);
    view._flat = view._sections.flatMap((s) => s.items);
    if (!keepSelection) view.selected = 0;
    view.selected = Math.max(0, Math.min(view.selected, view._flat.length - 1));
    if (view.type === 'list') renderList(view);
    else renderGrid(view);
  } else if (view.type === 'detail') {
    renderDetail(view);
  } else if (view.type === 'form') {
    renderForm(view);
  } else if (view.type === 'custom') {
    el.body.innerHTML = '';
    el.body.className = 'body custom ' + (view.className || '');
    view.render(el.body, view);
  }
  updateActionBar();
};

function filterSections(sections, q) {
  return sections.map((s) => ({
    ...s,
    items: s.items
      .map((it) => [F.match(q, it), it])
      .filter(([sc]) => sc > 0)
      .sort((a, b) => b[0] - a[0])
      .map(([, it]) => it),
  }));
}
F.filterSections = filterSections;

// ---------------------------------------------------------------- list
function accessoriesHTML(item) {
  return (item.accessories || [])
    .map((a) => {
      if (typeof a === 'string') a = { text: a };
      if (a.tag) return `<span class="tag" style="${a.color ? `color:${a.color};background:${a.color}22` : ''}">${F.esc(a.tag)}</span>`;
      return `<span class="acc">${a.icon ? F.icon(a.icon, 14) : ''}${a.text ? F.esc(a.text) : ''}</span>`;
    })
    .join('');
}

function itemHTML(item, i, selected) {
  if (item.html) return `<div class="item custom ${i === selected ? 'selected' : ''}" data-i="${i}">${item.html}</div>`;
  return `<div class="item ${i === selected ? 'selected' : ''}" data-i="${i}"${item.drag ? ' draggable="true"' : ''}>
    ${F.icon(item.icon, 20)}
    <span class="title">${F.esc(item.title)}</span>
    ${item.subtitle ? `<span class="subtitle">${F.esc(item.subtitle)}</span>` : ''}
    <span class="spacer"></span>
    ${accessoriesHTML(item)}
  </div>`;
}

function emptyHTML(view) {
  const e = view.empty || {};
  const q = el.search.value;
  return `<div class="empty">
    ${F.icon(e.icon || { name: 'Search', tint: 'gray' }, 44)}
    <div class="empty-title">${F.esc(e.title || (q ? 'No Results' : 'Nothing here yet'))}</div>
    ${e.description ? `<div class="empty-desc">${F.esc(e.description)}</div>` : ''}
  </div>`;
}

function renderList(view) {
  el.body.className = 'body list-body' + (view.detail ? ' with-detail' : '');
  let html = '';
  let i = 0;
  for (const s of view._sections) {
    if (s.title) html += `<div class="section-title">${F.esc(s.title)}${s.subtitle ? `<span>${F.esc(s.subtitle)}</span>` : ''}</div>`;
    for (const it of s.items) html += itemHTML(it, i++, view.selected);
  }
  if (!view._flat.length) html = emptyHTML(view);
  el.body.innerHTML = view.detail ? `<div class="list">${html}</div><div class="detail-pane" id="detail-pane"></div>` : `<div class="list">${html}</div>`;
  bindItems(view);
  renderSideDetail(view);
}

// One set of delegated listeners for every list/grid item (cheap even with thousands of cells).
let lastMove = '';
const itemIndex = (e) => {
  const node = e.target.closest?.('.item[data-i], .grid-cell[data-i]');
  return node && el.body.contains(node) ? +node.dataset.i : -1;
};
el.body.addEventListener('mousemove', (e) => {
  const v = F.view();
  if (!v || !v._flat) return;
  const k = e.screenX + ',' + e.screenY;
  if (k === lastMove) return;
  lastMove = k;
  const i = itemIndex(e);
  if (i >= 0 && v.selected !== i) F.select(i, false);
});
el.body.addEventListener('click', (e) => {
  const i = itemIndex(e);
  if (i < 0) return;
  // A single click runs the item's main action, same as pressing Enter.
  F.select(i, false);
  F.runAction(0);
});
// Drag to reorder: items with the same `drag` group call view.onReorder(fromItem, toItem).
let dragFrom = -1;
el.body.addEventListener('dragstart', (e) => {
  dragFrom = itemIndex(e);
  if (dragFrom < 0) return;
  e.dataTransfer.effectAllowed = 'move';
  e.target.closest('.item')?.classList.add('dragging');
});
el.body.addEventListener('dragover', (e) => {
  const v = F.view();
  const to = itemIndex(e);
  if (dragFrom < 0 || to < 0 || !v?._flat) return;
  if (v._flat[to]?.drag !== v._flat[dragFrom]?.drag) return;
  e.preventDefault();
  el.body.querySelectorAll('.item.drop-target').forEach((n) => n.classList.remove('drop-target'));
  if (to !== dragFrom) e.target.closest('.item')?.classList.add('drop-target');
});
el.body.addEventListener('drop', (e) => {
  const v = F.view();
  const to = itemIndex(e);
  e.preventDefault();
  if (dragFrom >= 0 && to >= 0 && to !== dragFrom && v?.onReorder && v._flat[to]?.drag === v._flat[dragFrom]?.drag) v.onReorder(v._flat[dragFrom], v._flat[to]);
});
el.body.addEventListener('dragend', () => {
  dragFrom = -1;
  el.body.querySelectorAll('.item.dragging, .item.drop-target').forEach((n) => n.classList.remove('dragging', 'drop-target'));
});
function bindItems() {}

let detailToken = 0;
async function renderSideDetail(view) {
  if (!view.detail) return;
  const pane = $('#detail-pane');
  if (!pane) return;
  const item = view._flat[view.selected];
  const token = ++detailToken;
  if (!item) {
    pane.innerHTML = '';
    return;
  }
  let content = typeof view.detail === 'function' ? view.detail(item) : item.detail;
  if (content && typeof content.then === 'function') {
    pane.innerHTML = '<div class="detail-loading"></div>';
    content = await content;
    if (token !== detailToken) return;
  }
  pane.innerHTML = content || '';
}

F.select = (i, scroll = true) => {
  const view = F.view();
  if (!view._flat || !view._flat.length) return;
  i = Math.max(0, Math.min(i, view._flat.length - 1));
  view.selected = i;
  $$('.item.selected, .grid-cell.selected', el.body).forEach((n) => n.classList.remove('selected'));
  const node = $(`[data-i="${i}"]`, el.body);
  if (node) {
    node.classList.add('selected');
    if (scroll) node.scrollIntoView({ block: 'nearest' });
  }
  if (i === 0 && scroll) $('.list', el.body)?.scrollTo?.({ top: 0 });
  renderSideDetail(view);
  updateActionBar();
  view.onSelect?.(view._flat[i]);
};

// ---------------------------------------------------------------- grid
function renderGrid(view) {
  el.body.className = 'body grid-body';
  const cols = view.columns || 8;
  // Build one HTML chunk per section; paint the first ~250 cells now and the rest on idle frames.
  const chunks = [];
  let i = 0;
  for (const s of view._sections) {
    let html = s.title ? `<div class="section-title">${F.esc(s.title)}</div>` : '';
    html += `<div class="grid" style="grid-template-columns:repeat(${cols},1fr)">`;
    for (const it of s.items) {
      html += `<div class="grid-cell ${i === view.selected ? 'selected' : ''}" data-i="${i}" title="${F.esc(it.title)}">
        <div class="cell-content">${it.content ?? F.icon(it.icon, 36)}</div>
        ${view.showTitles ? `<div class="cell-title">${F.esc(it.title)}</div>` : ''}
      </div>`;
      i++;
    }
    chunks.push({ html: html + '</div>', count: s.items.length });
  }
  if (!view._flat.length) {
    el.body.innerHTML = `<div class="list">${emptyHTML(view)}</div>`;
    return;
  }
  el.body.innerHTML = '<div class="list"></div>';
  const list = $('.list', el.body);
  const token = ++gridToken;
  let painted = 0;
  const paint = () => {
    if (token !== gridToken) return;
    let budget = 250;
    while (chunks.length && (budget > 0 || painted === 0)) {
      const c = chunks.shift();
      list.insertAdjacentHTML('beforeend', c.html);
      budget -= c.count;
      painted += c.count;
    }
    if (chunks.length) requestAnimationFrame(paint);
  };
  paint();
}
let gridToken = 0;

function gridMove(dir) {
  const view = F.view();
  const cells = $$('.grid-cell', el.body);
  const cur = cells[view.selected];
  if (!cur) return;
  if (dir === 'left') return F.select(view.selected - 1);
  if (dir === 'right') return F.select(view.selected + 1);
  const r = cur.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  let best = -1, bestD = Infinity;
  cells.forEach((c, i) => {
    const b = c.getBoundingClientRect();
    const dy = dir === 'down' ? b.top - r.top : r.top - b.top;
    if (dy <= 5) return;
    const d = dy * 4 + Math.abs(b.left + b.width / 2 - cx);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  if (best >= 0) F.select(best);
}

// ---------------------------------------------------------------- detail
function renderDetail(view) {
  el.body.className = 'body detail-body' + (view.metadata ? ' with-meta' : '');
  const meta = view.metadata
    ? `<aside class="metadata">${view.metadata.map((m) => (m.separator ? '<hr/>' : `<div class="meta-row"><div class="meta-label">${F.esc(m.label)}</div><div class="meta-value">${m.html || F.esc(m.value)}</div></div>`)).join('')}</aside>`
    : '';
  el.body.innerHTML = `<article class="markdown">${view.html || F.md(view.markdown)}</article>${meta}`;
  enhanceCode(el.body);
}

F.updateDetail = (view) => {
  if (F.view() !== view) return;
  const art = $('.markdown', el.body);
  if (!art) return renderDetail(view);
  const atBottom = el.body.scrollHeight - el.body.scrollTop - el.body.clientHeight < 40;
  art.innerHTML = view.html || F.md(view.markdown);
  enhanceCode(art);
  if (atBottom && view.autoscroll !== false) el.body.scrollTop = el.body.scrollHeight;
  updateActionBar();
};

function enhanceCode(root) {
  $$('pre', root).forEach((pre) => {
    if (pre.querySelector('.copy-code')) return;
    const b = document.createElement('button');
    b.className = 'copy-code';
    b.innerHTML = F.svg('Copy', 13);
    b.title = 'Copy code';
    b.onclick = () => {
      F.call('launcher.copy', pre.innerText.replace(/\n$/, ''));
      F.toast('Copied code');
    };
    pre.appendChild(b);
  });
  $$('a', root).forEach((a) => (a.onclick = (e) => {
    e.preventDefault();
    if (/^https?:/.test(a.href)) F.call('shell.openUrl', a.href);
  }));
}
F.enhanceCode = enhanceCode;

// ---------------------------------------------------------------- form
function renderForm(view) {
  el.body.className = 'body form-body';
  view.values = view.values || {};
  for (const f of view.fields) if (!(f.id in view.values) && f.value !== undefined) view.values[f.id] = f.value;
  const rows = view.fields.map((f) => {
    const v = view.values[f.id] ?? '';
    let input = '';
    if (f.type === 'description') return `<div class="form-desc">${f.html || F.esc(f.text)}</div>`;
    if (f.type === 'separator') return '<hr class="form-sep"/>';
    if (f.type === 'textarea') input = `<textarea data-f="${f.id}" rows="${f.rows || 6}" placeholder="${F.esc(f.placeholder || '')}">${F.esc(v)}</textarea>`;
    else if (f.type === 'dropdown') input = `<select data-f="${f.id}">${(f.options || []).map((o) => `<option value="${F.esc(o.value)}" ${String(o.value) === String(v) ? 'selected' : ''}>${F.esc(o.title)}</option>`).join('')}</select>`;
    else if (f.type === 'checkbox') input = `<label class="check"><input type="checkbox" data-f="${f.id}" ${v ? 'checked' : ''}/><span>${F.esc(f.label || '')}</span></label>`;
    else if (f.type === 'hotkey') input = `<input data-f="${f.id}" data-hotkey="1" readonly value="${F.esc(v)}" placeholder="Click and press a shortcut…"/>`;
    else input = `<input data-f="${f.id}" type="${f.type === 'password' ? 'password' : f.type === 'number' ? 'number' : 'text'}" value="${F.esc(v)}" placeholder="${F.esc(f.placeholder || '')}"/>`;
    return `<div class="form-row"><label class="form-label">${F.esc(f.title || '')}</label><div class="form-field">${input}${f.info ? `<div class="form-info">${F.esc(f.info)}</div>` : ''}</div></div>`;
  });
  el.body.innerHTML = `<form class="form">${rows.join('')}</form>`;
  $('form', el.body).addEventListener('submit', (e) => e.preventDefault());
  $$('[data-f]', el.body).forEach((input) => {
    const id = input.dataset.f;
    const field = view.fields.find((x) => x.id === id);
    const upd = () => {
      view.values[id] = input.type === 'checkbox' ? input.checked : input.value;
      field.onChange?.(view.values[id], view);
    };
    input.addEventListener('input', upd);
    input.addEventListener('change', upd);
    if (input.dataset.hotkey) bindHotkeyInput(input, (acc) => {
      view.values[id] = acc;
      field.onChange?.(acc, view);
    });
  });
  const first = $('[data-f]:not([readonly])', el.body);
  if (view.focusFirst !== false && first && !view.searchAsField) setTimeout(() => first.focus(), 0);
}

F.formValues = (view) => view.values || {};

// Accelerator recorder used by forms and settings.
function bindHotkeyInput(input, cb) {
  input.addEventListener('keydown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') return input.blur();
    if (e.key === 'Backspace' || e.key === 'Delete') {
      input.value = '';
      return cb('');
    }
    const acc = F.accelerator(e);
    if (acc) {
      input.value = acc;
      cb(acc);
      input.blur();
    }
  });
}
F.bindHotkeyInput = bindHotkeyInput;

F.accelerator = (e) => {
  const mods = [];
  if (e.ctrlKey) mods.push('Control');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');
  const k = e.key;
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(k)) return '';
  let key = k.length === 1 ? k.toUpperCase() : k;
  const map = { ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Enter: 'Enter', Escape: 'Esc' };
  key = map[k] || key;
  if (e.code.startsWith('Digit')) key = e.code.slice(5);
  if (e.code.startsWith('Key')) key = e.code.slice(3);
  if (!mods.length && !/^F\d+$/.test(key)) return '';
  return [...mods, key].join('+');
};

// ---------------------------------------------------------------- actions
F.currentItem = () => {
  const v = F.view();
  return v && v._flat ? v._flat[v.selected] : null;
};

F.currentActions = () => {
  const v = F.view();
  if (!v) return [];
  let acts;
  if (v.type === 'list' || v.type === 'grid') {
    const it = F.currentItem();
    acts = it ? (typeof it.actions === 'function' ? it.actions(it) : it.actions) || [] : [];
    if (v.extraActions) acts = [...acts, ...(typeof v.extraActions === 'function' ? v.extraActions(it) : v.extraActions)];
  } else {
    acts = (typeof v.actions === 'function' ? v.actions(v) : v.actions) || [];
  }
  return acts.filter(Boolean).map((a, i) => (i === 1 && !a.shortcut && !acts.some((x) => x?.shortcut === 'ctrl+enter') ? { ...a, shortcut: 'ctrl+enter' } : a));
};

function updateActionBar() {
  const acts = F.currentActions();
  const p = acts[0];
  el.primary.innerHTML = p ? `${F.esc(p.title)} ${F.kbd(F.view().type === 'form' && !p.shortcut ? 'ctrl+enter' : 'enter')}` : '';
  el.primary.classList.toggle('hidden', !p);
  el.actionsBtn.classList.toggle('hidden', acts.length < 2);
  $('.actionbar .divider').classList.toggle('hidden', !p || acts.length < 2);
}
F.updateActionBar = updateActionBar;

F.runAction = async (idx, action) => {
  const acts = F.currentActions();
  const a = action || acts[idx];
  if (!a) return;
  closePanel();
  const item = F.currentItem();
  try {
    await a.run(item, F.view());
  } catch (e) {
    console.error(e);
    F.toast(e.message || String(e), 'failure');
  }
};

// ---------------------------------------------------------------- action panel
let panelIdx = 0;
let panelActions = [];

function openPanel() {
  panelActions = F.currentActions();
  if (!panelActions.length) return;
  panelIdx = 0;
  el.actionSearch.value = '';
  el.panel.classList.remove('hidden');
  renderPanel();
  el.actionSearch.focus();
}

function closePanel() {
  if (el.panel.classList.contains('hidden')) return;
  el.panel.classList.add('hidden');
  el.search.focus();
}
F.closePanel = closePanel;

function panelFiltered() {
  const q = el.actionSearch.value.toLowerCase();
  return panelActions.filter((a) => !q || F.score(q, a.title) > 0);
}

function renderPanel() {
  const list = panelFiltered();
  panelIdx = Math.max(0, Math.min(panelIdx, list.length - 1));
  let html = '';
  let lastSection = null;
  list.forEach((a, i) => {
    if (a.section && a.section !== lastSection) html += `<div class="section-title">${F.esc(a.section)}</div>`;
    lastSection = a.section;
    const sc = i === 0 && !el.actionSearch.value ? 'enter' : a.shortcut;
    html += `<div class="item ${i === panelIdx ? 'selected' : ''} ${a.style === 'destructive' ? 'destructive' : ''}" data-p="${i}">
      ${F.icon(a.icon || 'ChevronRight', 16)}<span class="title">${F.esc(a.title)}</span><span class="spacer"></span>${sc ? `<span class="shortcut">${F.kbd(sc)}</span>` : ''}
    </div>`;
  });
  el.actionList.innerHTML = html || '<div class="empty-small">No actions</div>';
  $$('[data-p]', el.actionList).forEach((n) => {
    n.onclick = () => F.runAction(null, list[+n.dataset.p]);
    n.onmousemove = () => {
      if (panelIdx === +n.dataset.p) return;
      panelIdx = +n.dataset.p;
      $$('.item', el.actionList).forEach((x) => x.classList.toggle('selected', +x.dataset.p === panelIdx));
    };
  });
  $(`[data-p="${panelIdx}"]`, el.actionList)?.scrollIntoView({ block: 'nearest' });
}

el.actionSearch.addEventListener('input', () => {
  panelIdx = 0;
  renderPanel();
});
el.actionsBtn.onclick = () => (el.panel.classList.contains('hidden') ? openPanel() : closePanel());
el.primary.onclick = () => F.runAction(0);
el.back.onclick = () => F.pop();

// ---------------------------------------------------------------- toast / modal
let toastTimer;
F.toast = (text, style = 'success') => {
  clearTimeout(toastTimer);
  const icon = style === 'failure' ? F.svg('TriangleAlert', 14) : style === 'animated' ? '<span class="spinner"></span>' : F.svg('CircleCheck', 14);
  el.toast.className = 'toast ' + style;
  el.toast.innerHTML = `${icon}<span>${F.esc(text)}</span>`;
  el.navTitle.classList.add('hidden');
  if (style !== 'animated') toastTimer = setTimeout(F.hideToast, style === 'failure' ? 4500 : 2200);
};
F.hideToast = () => {
  el.toast.className = 'toast hidden';
  el.navTitle.classList.remove('hidden');
};

F.hud = (text) => {
  F.call('launcher.hud', text);
  F.hide();
};

let modalResolve = null;
F.confirm = ({ title, message = '', primary = 'Confirm', destructive = false, icon }) =>
  new Promise((resolve) => {
    modalResolve = resolve;
    el.modal.innerHTML = `<div class="dialog">
      ${F.icon(icon || { name: destructive ? 'TriangleAlert' : 'Info', tint: destructive ? 'red' : 'blue' }, 40)}
      <div class="dialog-title">${F.esc(title)}</div>
      ${message ? `<div class="dialog-msg">${F.esc(message)}</div>` : ''}
      <div class="dialog-buttons">
        <button class="btn" data-r="0">Cancel <kbd>Esc</kbd></button>
        <button class="btn ${destructive ? 'danger' : 'primary'}" data-r="1">${F.esc(primary)} <kbd>↵</kbd></button>
      </div></div>`;
    el.modal.classList.remove('hidden');
    $$('[data-r]', el.modal).forEach((b) => (b.onclick = () => closeModal(b.dataset.r === '1')));
  });

function closeModal(result) {
  el.modal.classList.add('hidden');
  el.modal.innerHTML = '';
  const r = modalResolve;
  modalResolve = null;
  r?.(result);
  el.search.focus();
}

// ---------------------------------------------------------------- keyboard
function comboOf(e) {
  const parts = [];
  if (e.ctrlKey) parts.push('ctrl');
  if (e.shiftKey) parts.push('shift');
  if (e.altKey) parts.push('alt');
  let k = e.key.toLowerCase();
  if (k === ' ') k = 'space';
  if (/^key[a-z]$/i.test(e.code) && (e.ctrlKey || e.altKey)) k = e.code.slice(3).toLowerCase();
  if (/^digit\d$/i.test(e.code) && (e.ctrlKey || e.altKey)) k = e.code.slice(5);
  if (!['control', 'shift', 'alt', 'meta'].includes(k)) parts.push(k);
  return parts.join('+');
}
F.comboOf = comboOf;

document.addEventListener(
  'keydown',
  (e) => {
    const combo = comboOf(e);
    const view = F.view();
    if (!view) return;

    if (!el.modal.classList.contains('hidden')) {
      if (combo === 'escape') closeModal(false);
      else if (combo === 'enter') closeModal(true);
      else return;
      e.preventDefault();
      return;
    }

    if (!el.panel.classList.contains('hidden')) {
      const list = panelFiltered();
      if (combo === 'escape' || combo === 'ctrl+k') closePanel();
      else if (combo === 'arrowdown') panelIdx = (panelIdx + 1) % Math.max(1, list.length);
      else if (combo === 'arrowup') panelIdx = (panelIdx - 1 + list.length) % Math.max(1, list.length);
      else if (combo === 'enter') return e.preventDefault(), F.runAction(null, list[panelIdx]);
      else {
        const hit = panelActions.find((a) => a.shortcut === combo);
        if (hit) {
          e.preventDefault();
          return F.runAction(null, hit);
        }
        return;
      }
      e.preventDefault();
      if (!el.panel.classList.contains('hidden')) renderPanel();
      return;
    }

    if (e.target.dataset?.hotkey) return; // recording a shortcut

    if (view.onKey && view.onKey(e, combo) === true) {
      e.preventDefault();
      return;
    }

    if (combo === 'ctrl+k') {
      e.preventDefault();
      return openPanel();
    }
    if (combo === 'escape') {
      e.preventDefault();
      if ((view.type === 'list' || view.type === 'grid') && el.search.value && view.escapeClears !== false) {
        el.search.value = '';
        view.query = '';
        return F.refresh();
      }
      return F.stack.length > 1 ? F.pop() : F.hide();
    }
    if (combo === 'ctrl+,') {
      e.preventDefault();
      return F.runCommand('settings');
    }
    const inTextArea = e.target.tagName === 'TEXTAREA';
    const inFormField = e.target !== el.search && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);

    if (view.type === 'list' || view.type === 'grid') {
      if (combo === 'arrowdown') return e.preventDefault(), view.type === 'grid' ? gridMove('down') : F.select(view.selected + 1);
      if (combo === 'arrowup') return e.preventDefault(), view.type === 'grid' ? gridMove('up') : F.select(view.selected - 1);
      if (view.type === 'grid' && (combo === 'arrowleft' || combo === 'arrowright') && !el.search.value) {
        e.preventDefault();
        return gridMove(combo === 'arrowleft' ? 'left' : 'right');
      }
      if (combo === 'pagedown') return e.preventDefault(), F.select(view.selected + 8);
      if (combo === 'pageup') return e.preventDefault(), F.select(view.selected - 8);
      if (combo === 'backspace' && !el.search.value && F.stack.length > 1 && e.target === el.search && view.backspacePops !== false) {
        e.preventDefault();
        return F.pop();
      }
    }

    const acts = F.currentActions();
    if (combo === 'enter' && !inTextArea && !(e.target.tagName === 'SELECT')) {
      if (view.type === 'form' && inFormField && !view.enterSubmits) return;
      e.preventDefault();
      return F.runAction(0);
    }
    const hit = acts.find((a) => a.shortcut === combo);
    if (hit) {
      e.preventDefault();
      return F.runAction(null, hit);
    }
    if (combo === 'ctrl+enter' && view.type === 'form') {
      e.preventDefault();
      return F.runAction(0);
    }
  },
  true
);

let searchTimer;
el.search.addEventListener('input', () => {
  const view = F.view();
  view.query = el.search.value;
  view.onQuery?.(el.search.value, view);
  if (view.type !== 'list' && view.type !== 'grid') return;
  clearTimeout(searchTimer);
  if (view.debounce) searchTimer = setTimeout(() => F.refresh(), view.debounce);
  else F.refresh();
});

document.addEventListener('mousedown', (e) => {
  if (!el.panel.classList.contains('hidden') && !el.panel.contains(e.target) && e.target !== el.actionsBtn) closePanel();
});

// ---------------------------------------------------------------- theme
F.applyTheme = (dark) => {
  const t = F.settings.theme || 'system';
  const named = F.THEMES[t];
  const fixed = named ? named.mode : t === 'dark' || t === 'light' ? t : null;
  const isDark = fixed ? fixed === 'dark' : dark ?? window.matchMedia('(prefers-color-scheme: dark)').matches;
  const root = document.documentElement;
  root.dataset.theme = isDark ? 'dark' : 'light';
  if (named) root.dataset.palette = t;
  else delete root.dataset.palette;
  root.classList.toggle('glass', !!F.settings.glass);
  // A named theme brings its own accent unless you picked a custom one.
  const accent = F.settings.accent || '#ff6363';
  root.style.setProperty('--accent', named && accent.toLowerCase() === '#ff6363' ? named.accent : accent);
};
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => F.applyTheme(e.matches));

// ---------------------------------------------------------------- formatting helpers
F.timeAgo = (t) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  if (s < 604800) return Math.floor(s / 86400) + 'd ago';
  return new Date(t).toLocaleDateString();
};
F.bytes = (n) => {
  if (n == null) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) (n /= 1024), i++;
  return (i ? n.toFixed(1) : n) + ' ' + u[i];
};
