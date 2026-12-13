// Ponte segura entre o site e o app: só o que o jogo precisa (src/game/display.ts).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("nexusDesktop", {
  /** Muda o modo da janela e a resolução (Configurações > TELA). */
  setDisplay: (d) => ipcRenderer.send("nexus:display", { mode: d?.mode, resolution: d?.resolution }),
  /** Versão do app instalado. */
  version: ipcRenderer.sendSync("nexus:version"),
});
