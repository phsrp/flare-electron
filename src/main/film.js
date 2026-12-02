// Dev-only screen recorder for inspecting how the launcher opens, frame by frame (~60fps).
//   FLARE_FILM=<dir> npx electron .                    opens the launcher twice by itself and films it
//   FLARE_FILM=<dir> FLARE_FILM_LIVE=1 npx electron .  films every real open (Win tap / Alt+Space) until 3 opens (max 3 minutes)
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, desktopCapturer, screen, ipcMain } = require('electron');

module.exports = async function film(launcher, show, hide, outDir, live) {
  fs.mkdirSync(outDir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(2500);
  const displays = screen.getAllDisplays();
  const sources = await desktopCapturer.getSources({ types: ['screen'] });
  const ids = displays.map((d) => (sources.find((s) => s.display_id === String(d.id)) || sources[0]).id);

  const rec = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false } });
  const page = path.join(outDir, 'recorder.html');
  fs.writeFileSync(page, '<canvas></canvas>');
  await rec.loadFile(page); // file:// is a secure context, so mediaDevices exists
  let frames = [];
  ipcMain.on('film-frame', (_e, f) => frames.push(f));
  await rec.webContents.executeJavaScript(`(async () => {
    const { ipcRenderer } = require('electron');
    const c = document.querySelector('canvas'); const g = c.getContext('2d');
    window.crop = null;
    for (const [i, id] of ${JSON.stringify(ids)}.entries()) {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: {
        chromeMediaSource: 'desktop', chromeMediaSourceId: id, minFrameRate: 60, maxFrameRate: 60 } } });
      // MediaStreamTrackProcessor hands over every captured frame, even though this window is never shown.
      const reader = new MediaStreamTrackProcessor({ track: s.getVideoTracks()[0] }).readable.getReader();
      (async () => {
        for (;;) {
          const { value: frame, done } = await reader.read();
          if (done) break;
          const cr = window.crop;
          if (cr && cr.display === i) {
            c.width = cr.w; c.height = cr.h;
            g.drawImage(frame, cr.x, cr.y, cr.w, cr.h, 0, 0, cr.w, cr.h);
            ipcRenderer.send('film-frame', { ts: performance.now(), img: c.toDataURL('image/jpeg', 0.8) });
          }
          frame.close();
        }
      })();
    }
    return true;
  })()`);
  await wait(800);
  const now = () => rec.webContents.executeJavaScript('performance.now()');

  // Point the recorder at the area around where the launcher appears, on the display under the cursor.
  const aim = () => {
    const cursor = screen.getCursorScreenPoint();
    const di = displays.findIndex((d) => d.id === screen.getDisplayNearestPoint(cursor).id);
    const d = displays[di];
    const pad = 60;
    const x = Math.round(d.workArea.x + (d.workArea.width - 780) / 2) - pad;
    const y = Math.round(d.workArea.y + d.workArea.height * 0.22) - pad;
    const sf = d.scaleFactor;
    const crop = { display: di, x: (x - d.bounds.x) * sf, y: (y - d.bounds.y) * sf, w: (780 + pad * 2) * sf, h: (500 + pad * 2) * sf };
    return rec.webContents.executeJavaScript(`window.crop = ${JSON.stringify(crop)}; true`);
  };
  const stop = () => rec.webContents.executeJavaScript('window.crop = null; true');
  const save = (label, t0) => {
    const dir = path.join(outDir, label);
    fs.mkdirSync(dir, { recursive: true });
    frames.forEach((f, i) => fs.writeFileSync(path.join(dir, `${String(i).padStart(3, '0')}_${Math.round(f.ts - t0)}ms.jpg`), Buffer.from(f.img.split(',')[1], 'base64')));
    const n = frames.length;
    frames = [];
    return n;
  };
  const report = { displays: displays.map((d) => ({ bounds: d.bounds, scaleFactor: d.scaleFactor })), takes: {} };
  const writeReport = () => fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

  if (live) {
    // Film continuously; each real open keeps the ~250ms before it and ~700ms after it.
    let n = 0;
    let busy = false;
    const keep = setInterval(async () => {
      if (busy) return;
      await aim();
      const t = await now();
      frames = frames.filter((f) => f.ts > t - 250);
    }, 100);
    const onShown = async () => {
      if (busy) return;
      busy = true;
      const t0 = await now();
      await wait(700);
      await stop();
      await wait(100);
      n += 1;
      report.takes['live' + n] = save('live' + n, t0);
      writeReport();
      busy = false;
    };
    app.on('flare-shown', onShown);
    // Stop after 3 opens, or 3 minutes.
    for (let i = 0; i < 1800 && (n < 3 || busy); i++) await wait(100);
    clearInterval(keep);
    app.removeListener('flare-shown', onShown);
  } else {
    for (const label of ['open1', 'open2']) {
      hide(true);
      await wait(600);
      frames = [];
      await aim();
      await wait(150);
      const t0 = await now();
      show();
      await wait(700);
      await stop();
      await wait(100);
      report.takes[label] = save(label, t0);
    }
  }
  writeReport();
  rec.destroy();
};
