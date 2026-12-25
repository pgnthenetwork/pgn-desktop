// Tiny, safe bridge: the PGN web app can only send its unread count to the desktop program.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("pgnDesktop", {
  isDesktopApp: true,
  setBadge: (n) => ipcRenderer.send("pgn:badge", Number(n) || 0),
});
