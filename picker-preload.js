// Bridge for the "What do you want to share?" picker window only.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("pgnPicker", {
  list: () => ipcRenderer.invoke("picker:list"),
  pick: (id) => ipcRenderer.send("picker:pick", String(id)),
  cancel: () => ipcRenderer.send("picker:pick", ""),
  soundNote: process.platform === "win32" ? "🔊 Sound from your computer is shared too." : "🔇 Sound isn't shared from the Mac program yet (picture only).",
});
