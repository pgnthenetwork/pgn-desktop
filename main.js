// PGN for Windows and Mac: a window around the PGN web app, with a tray / menu bar icon,
// unread count on the icon and "open at sign-in".
const { app, BrowserWindow, Menu, Tray, nativeImage, shell, ipcMain, dialog, net, desktopCapturer, systemPreferences } = require("electron");
const path = require("path");
const fs = require("fs");

const cfgFile = path.join(__dirname, "config.json");
const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, "utf8")) : {};
let PGN_URL = process.env.PGN_URL || cfg.url || "https://pgnhq.us";
// 🌐 PGN's addresses, best first. The program opens the first one that really answers as PGN
// (a new domain's "parked" page doesn't count), and follows the admin "PGN web address" setting too.
const CANDIDATES = [...new Set([PGN_URL, ...(cfg.fallbacks || []), "https://pgnhq.us", "https://pgn-hub.emergent.host"])];
const HOSTS = new Set(CANDIDATES.map((u) => new URL(u).host).concat(["www.pgnhq.us"]));
const isPgn = (u) => { try { return HOSTS.has(new URL(u).host); } catch { return false; } };
const get = (u) => net.fetch(u, { signal: AbortSignal.timeout(4000) }); // never hold up opening PGN for long
const isPgnSite = (base) => get(`${base.replace(/\/$/, "")}/api/settings`).then(async (x) => (x.ok ? await x.json() : null)).then((j) => (j && "agency_link" in j ? j : null)).catch(() => null);
async function resolveSite() {
  for (const base of CANDIDATES) {
    const j = await isPgnSite(base);
    if (!j) continue;
    PGN_URL = base;
    const site = j.site_url;
    if (site && /^https:\/\//.test(site) && site.replace(/\/$/, "") !== base.replace(/\/$/, "") && (await isPgnSite(site))) {
      HOSTS.add(new URL(site).host);
      PGN_URL = site;
    }
    return;
  }
  PGN_URL = "https://pgn-hub.emergent.host"; // nothing answered (offline?): the address that has always worked
}

let win = null;
let tray = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.on("second-instance", () => { if (win) { win.show(); win.focus(); } });

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 880, minWidth: 1024, minHeight: 640,
    backgroundColor: "#0D0B1A", title: "PGN", autoHideMenuBar: true,
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true },
  });
  win.loadURL(`${PGN_URL.replace(/\/$/, "")}/feed`);
  // Links to other sites open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isPgn(url)) { shell.openExternal(url); return { action: "deny" }; }
    return { action: "allow" };
  });
  win.webContents.on("will-navigate", (e, url) => { if (!isPgn(url)) { e.preventDefault(); shell.openExternal(url); } });
  // Closing the window keeps PGN running in the tray / menu bar
  win.on("close", (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.webContents.session.setPermissionRequestHandler((_wc, perm, done) => done(["notifications", "media", "clipboard-read", "fullscreen", "display-capture"].includes(perm)));
  // 🎬 Movie Night "Share": our own picker for a whole screen or one app (sound included on Windows)
  win.webContents.session.setDisplayMediaRequestHandler(async (_req, callback) => {
    try {
      if (process.platform === "darwin" && systemPreferences.getMediaAccessStatus("screen") !== "granted") {
        // first time on a Mac: macOS asks; PGN must be switched on in Screen Recording, then reopened
        await desktopCapturer.getSources({ types: ["screen"] }).catch(() => {});
      }
      const id = await pickSource();
      if (!id) return callback({});
      const src = (await desktopCapturer.getSources({ types: ["screen", "window"] })).find((s) => s.id === id);
      if (!src) return callback({});
      callback({ video: src, ...(process.platform === "win32" ? { audio: "loopback" } : {}) });
    } catch { callback({}); }
  }, { useSystemPicker: false });
  win.webContents.session.setPermissionCheckHandler((_wc, perm) => ["notifications", "media", "clipboard-read", "fullscreen", "display-capture"].includes(perm));
  if (process.platform === "darwin") systemPreferences.askForMediaAccess("microphone").catch(() => {});
}

let picker = null;
function pickSource() {
  return new Promise((resolve) => {
    if (picker) { picker.focus(); return resolve(""); }
    picker = new BrowserWindow({ width: 760, height: 600, parent: win, modal: true, resizable: false, minimizable: false, title: "Share with PGN Movie Night",
      backgroundColor: "#0D0B1A", autoHideMenuBar: true, webPreferences: { preload: path.join(__dirname, "picker-preload.js"), contextIsolation: true, sandbox: true } });
    let done = false;
    const finish = (id) => { if (done) return; done = true; ipcMain.removeAllListeners("picker:pick"); ipcMain.removeHandler("picker:list"); const p = picker; picker = null; p?.destroy(); resolve(id); };
    ipcMain.handle("picker:list", async () => (await desktopCapturer.getSources({ types: ["screen", "window"], thumbnailSize: { width: 320, height: 200 }, fetchWindowIcons: true }))
      .filter((s) => !/^PGN$|Share with PGN/.test(s.name))
      .map((s) => ({ id: s.id, name: s.name, thumb: s.thumbnail.toDataURL(), icon: s.appIcon ? s.appIcon.toDataURL() : null })));
    ipcMain.on("picker:pick", (_e, id) => finish(id));
    picker.on("closed", () => finish(""));
    picker.loadFile(path.join(__dirname, "picker.html"));
  });
}

function createTray() {
  const img = nativeImage.createFromPath(path.join(__dirname, "build", "tray.png")).resize({ width: 18, height: 18 });
  tray = new Tray(img);
  tray.setToolTip("PGN");
  const openAtLogin = () => app.getLoginItemSettings().openAtLogin;
  const menu = () => Menu.buildFromTemplate([
    { label: "Open PGN", click: () => { win.show(); win.focus(); } },
    { label: "Open at sign-in", type: "checkbox", checked: openAtLogin(), click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked, openAsHidden: true }) },
    { type: "separator" },
    { label: `PGN ${app.getVersion()}`, enabled: false },
    { label: "Check for updates", click: () => checkUpdates(true) },
    { type: "separator" },
    { label: "Quit PGN", click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu());
  tray.on("click", () => { win.isVisible() ? win.focus() : win.show(); });
}

// The web app tells us the unread total (window.pgnDesktop.setBadge)
ipcMain.on("pgn:badge", (_e, n) => {
  const count = Math.max(0, Number(n) || 0);
  if (process.platform === "darwin") app.dock.setBadge(count ? String(count > 99 ? "99+" : count) : "");
  else if (process.platform === "win32" && win) {
    // Windows: a small red dot over the taskbar icon
    win.setOverlayIcon(count ? nativeImage.createFromPath(path.join(__dirname, "build", "dot.png")) : null, count ? `${count} unread` : "");
  } else app.setBadgeCount(count);
  if (tray) tray.setToolTip(count ? `PGN · ${count} unread` : "PGN");
  if (count && win && !win.isFocused() && process.platform === "win32") win.flashFrame(true);
});

// ⬆️ Updates. Windows and signed Mac builds download new versions by themselves and ask to restart.
// An unsigned Mac build can't install by itself, so it shows a pop-up that opens the download page instead.
const REPO = "pgnthenetwork/pgn-desktop";
const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
let updater = null;
let macManual = process.platform === "darwin" && !process.env.PGN_FORCE_UPDATER;
let macSnoozed = ""; // the Mac version someone said "Later" to: don't ask again until a newer one
let updateReady = false;
function setupUpdates() {
  updater = require("electron-updater").autoUpdater;
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on("update-downloaded", async (info) => {
    if (updateReady) return;
    updateReady = true;
    const r = await dialog.showMessageBox(win, { type: "info", buttons: ["Restart now", "Later"], defaultId: 0, cancelId: 1,
      title: "PGN update", message: `PGN ${info.version} is ready`, detail: "Restart PGN to finish updating. If you pick Later, it installs the next time PGN closes." });
    if (r.response === 0) { quitting = true; updater.quitAndInstall(); }
  });
  updater.on("error", (e) => { if (process.platform === "darwin" && /sign|code ?signature|SecCode/i.test(String(e && e.message))) macManual = true; });
}
async function macSigned() {
  try {
    const { execFile } = require("child_process");
    const appPath = path.resolve(process.execPath, "../../..");
    return await new Promise((ok) => execFile("/usr/bin/codesign", ["-dv", "--verbose=2", appPath], (err, _o, se) => ok(!err && /Authority=Developer ID Application/.test(String(se)))));
  } catch { return false; }
}
async function checkUpdates(manual = false) {
  if (!app.isPackaged) return;
  try {
    if (!macManual && updater) {
      if (updateReady && manual) { updateReady = false; updater.emit("update-downloaded", { version: "update" }); return; } // already downloaded: ask to restart again
      const r = await updater.checkForUpdates();
      if (manual && (!r || !newer(r.updateInfo.version, app.getVersion()))) dialog.showMessageBox(win, { type: "info", message: "PGN is up to date", detail: `You have PGN ${app.getVersion()}.` });
      return;
    }
    const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { "User-Agent": "PGN" } });
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    const rel = await res.json();
    const latest = String(rel.tag_name || "").replace(/^[^0-9]*/, "");
    if (latest && newer(latest, app.getVersion()) && (manual || latest !== macSnoozed)) {
      const r = await dialog.showMessageBox(win, { type: "info", buttons: ["Download", "Later"], defaultId: 0, cancelId: 1,
        title: "PGN update", message: `PGN ${latest} is out`, detail: "Download the new PGN.dmg and drag it into Applications to replace this version." });
      if (r.response === 0) shell.openExternal(rel.html_url || `https://github.com/${REPO}/releases/latest`);
      else macSnoozed = latest;
    } else if (manual && !newer(latest, app.getVersion())) {
      dialog.showMessageBox(win, { type: "info", message: "PGN is up to date", detail: `You have PGN ${app.getVersion()}.` });
    }
  } catch {
    if (manual) dialog.showMessageBox(win, { type: "warning", message: "Couldn't check for updates", detail: "Check your internet and try again." });
  }
}

// 🌐 Website updates. The app shows pgnhq.us live, so each time the website is published
// PGN reloads itself to the newest version (right away if PGN is in the background, otherwise the next time you switch away).
let siteBuild = "";
let siteReloadPending = false;
async function checkSite() {
  try {
    const res = await net.fetch(`${PGN_URL.replace(/\/$/, "")}/asset-manifest.json`, { cache: "no-store" });
    if (!res.ok) return;
    const m = await res.json();
    const build = JSON.stringify(m.entrypoints || m.files || m);
    if (siteBuild && build !== siteBuild) {
      siteReloadPending = true;
      if (win && !win.isFocused()) reloadSite();
    }
    siteBuild = build;
  } catch {}
}
function reloadSite() {
  if (!siteReloadPending || !win) return;
  siteReloadPending = false;
  win.webContents.reloadIgnoringCache();
}

app.whenReady().then(async () => {
  await resolveSite();
  app.setAppUserModelId("com.pgn.desktop");
  createWindow();
  createTray();
  if (app.isPackaged) {
    if (process.platform === "darwin") macManual = !(await macSigned());
    setupUpdates();
  }
  checkSite();
  setInterval(checkSite, 5 * 60 * 1000); // every 5 minutes: is there a newer published website?
  win.on("blur", reloadSite);
  setTimeout(() => checkUpdates(), 10_000); // shortly after opening…
  setInterval(() => checkUpdates(), 6 * 60 * 60 * 1000); // …and every 6 hours while running
  app.on("activate", () => { win.show(); });
});
app.on("before-quit", () => { quitting = true; });
