/* Startup + window lifecycle wiring. */
(async () => {
  await F.loadData();
  F.applyTheme();
  F.push(F.rootView());
  F.loadModels().catch(() => {});
  F.setupCurrency().catch(() => {});
  setTimeout(() => F.call('emoji.list'), 4000); // warm the emoji data so the picker opens instantly

  let hiddenAt = 0;

  // Once the fresh frame is painted, tell the main process to fade the window in (same quick fade as closing).
  const animateIn = () => requestAnimationFrame(() => requestAnimationFrame(() => F.call('launcher.ready')));

  F.on('shown', async (payload = {}) => {
    if (payload.animate) animateIn();
    F.loadData().then(() => {
      if (F.view()?.id === 'root') F.refresh(true);
    });
    const secs = F.settings.popToRootSeconds ?? 90;
    const stale = secs >= 0 && hiddenAt && Date.now() - hiddenAt > secs * 1000;
    if (payload.command) {
      F.popToRoot();
      await F.runCommand(payload.command, { selection: payload.selection });
    } else if (stale) {
      F.popToRoot();
    } else if (F.view()?.type === 'list' || F.view()?.type === 'grid') {
      F.refresh(true);
    }
    F.el.search.focus();
    F.el.search.select();
  });

  F.on('hidden', () => {
    hiddenAt = Date.now();
    F.closePanel();
    F.hideToast();
  });

  F.on('settings-changed', (s) => {
    F.settings = s;
    F.applyTheme();
  });
  F.on('theme-changed', (dark) => F.applyTheme(dark));
  F.on('apps-changed', async () => {
    F.data.apps = await F.call('apps.list');
    if (F.view()?.id === 'root') F.refresh(true);
  });
})();
