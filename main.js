// PGN for Windows and Mac: a window around the PGN web app, with a tray / menu bar icon,
// unread count on the icon and "open at sign-in".
const { app, BrowserWindow, Menu, Tray, nativeImage, shell, ipcMain } = require("electron");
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

app.whenReady().then(() => {
  app.setAppUserModelId("com.pgn.desktop");
  createWindow();
  createTray();
  app.on("activate", () => { win.show(); });
});
app.on("before-quit", () => { quitting = true; });
