// PGN for Windows and Mac: a window around the PGN web app, with a tray / menu bar icon,
// unread count on the icon and "open at sign-in".
const { app, BrowserWindow, Menu, Tray, nativeImage, shell, ipcMain, dialog, net } = require("electron");
const path = require("path");
const fs = require("fs");

const cfgFile = path.join(__dirname, "config.json");
const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, "utf8")) : {};
const PGN_URL = process.env.PGN_URL || cfg.url || "https://pgn-hub.emergent.host";
const HOST = new URL(PGN_URL).host;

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
    if (new URL(url).host !== HOST) { shell.openExternal(url); return { action: "deny" }; }
    return { action: "allow" };
  });
  win.webContents.on("will-navigate", (e, url) => { if (new URL(url).host !== HOST) { e.preventDefault(); shell.openExternal(url); } });
  // Closing the window keeps PGN running in the tray / menu bar
  win.on("close", (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.webContents.session.setPermissionRequestHandler((_wc, perm, done) => done(["notifications", "media", "clipboard-read", "fullscreen"].includes(perm)));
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

// ⬆️ Updates. Windows downloads new versions by itself and asks to restart;
// Mac (unsigned, so it can't install by itself) shows a pop-up that opens the download page.
const REPO = "pgnthenetwork/pgn-desktop";
const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
let winUpdater = null;
let macSnoozed = ""; // the Mac version someone said "Later" to: don't ask again until a newer one
let updateReady = false;
function setupWindowsUpdates() {
  winUpdater = require("electron-updater").autoUpdater;
  winUpdater.autoDownload = true;
  winUpdater.autoInstallOnAppQuit = true;
  winUpdater.on("update-downloaded", async (info) => {
    if (updateReady) return;
    updateReady = true;
    const r = await dialog.showMessageBox(win, { type: "info", buttons: ["Restart now", "Later"], defaultId: 0, cancelId: 1,
      title: "PGN update", message: `PGN ${info.version} is ready`, detail: "Restart PGN to finish updating. If you pick Later, it installs the next time PGN closes." });
    if (r.response === 0) { quitting = true; winUpdater.quitAndInstall(); }
  });
  winUpdater.on("error", () => {});
}
async function checkUpdates(manual = false) {
  if (!app.isPackaged) return;
  try {
    if (process.platform === "win32") {
      if (updateReady && manual) { updateReady = false; winUpdater.emit("update-downloaded", { version: "update" }); return; } // already downloaded: ask to restart again
      const r = await winUpdater.checkForUpdates();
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

app.whenReady().then(() => {
  app.setAppUserModelId("com.pgn.desktop");
  createWindow();
  createTray();
  if (process.platform === "win32" && app.isPackaged) setupWindowsUpdates();
  setTimeout(() => checkUpdates(), 10_000); // shortly after opening…
  setInterval(() => checkUpdates(), 6 * 60 * 60 * 1000); // …and every 6 hours while running
  app.on("activate", () => { win.show(); });
});
app.on("before-quit", () => { quitting = true; });
