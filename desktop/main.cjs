// Anime Nexus para Windows. A janela abre o jogo publicado (por isso novidades do jogo chegam
// sem reinstalar); o próprio app se atualiza pelas Releases do GitHub (electron-updater).
const { app, BrowserWindow, ipcMain, screen, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const display = require("./display.cjs");

/** Endereço do jogo. NEXUS_URL troca para testar (ex.: http://localhost:5173/jogar). */
const GAME_URL = process.env.NEXUS_URL || "https://animeninexus.lovable.app/jogar";
const GAME_ORIGIN = new URL(GAME_URL).origin;

/** Páginas que abrem dentro da janela: o jogo e o login com Google (Lovable Cloud). */
const INSIDE_HOSTS = [/^oauth\.lovable\.app$/, /(^|\.)google\.com$/, /(^|\.)supabase\.co$/];
const opensInside = (url) => {
  try {
    const u = new URL(url);
    return u.origin === GAME_ORIGIN || INSIDE_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
};

if (!app.requestSingleInstanceLock()) app.quit();

// O login do Google recusa navegadores "embutidos"; sem as marcas do Electron, a janela se
// apresenta como o Chrome em que ela é baseada.
app.userAgentFallback = app.userAgentFallback.replace(/\s(Electron|anime-nexus-desktop|Anime ?Nexus)\/\S+/gi, "");

const settingsFile = () => path.join(app.getPath("userData"), "display.json");
function loadSettings() {
  try {
    return display.parse(JSON.parse(fs.readFileSync(settingsFile(), "utf8")));
  } catch {
    return { ...display.DEFAULT };
  }
}
function saveSettings(s) {
  try {
    fs.writeFileSync(settingsFile(), JSON.stringify(s));
  } catch {
    /* sem gravar: vale até fechar */
  }
}

let settings = display.DEFAULT;
/** @type {BrowserWindow | null} */
let win = null;

function createWindow(url = GAME_URL) {
  const frame = display.needsFrame(settings.mode);
  const area = screen.getPrimaryDisplay().workArea;
  const size = display.windowSize(settings.resolution, area);
  const w = new BrowserWindow({
    ...size,
    minWidth: display.MIN_SIZE.width,
    minHeight: display.MIN_SIZE.height,
    frame,
    show: false,
    backgroundColor: "#000000",
    autoHideMenuBar: true,
    title: "Anime Nexus",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  w.removeMenu();
  // O tamanho/modo só "pega" com a janela pronta (principalmente a sem bordas, recriada).
  w.once("ready-to-show", () => {
    applyMode(w);
    w.show();
  });

  // Links de fora (GitHub, Discord...) abrem no navegador do sistema.
  w.webContents.setWindowOpenHandler(({ url: target }) => {
    if (!opensInside(target)) void shell.openExternal(target);
    return { action: "deny" };
  });
  w.webContents.on("will-navigate", (e, target) => {
    if (opensInside(target) || target.startsWith("file:")) return;
    e.preventDefault();
    void shell.openExternal(target);
  });
  // Sem internet: tela própria com "tentar de novo".
  w.webContents.on("did-fail-load", (_e, code, _desc, failedUrl, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = navegação cancelada (normal)
    void w.loadFile(path.join(__dirname, "offline.html"), { query: { url: failedUrl || GAME_URL } });
  });
  // F11 alterna tela cheia, como em qualquer jogo de PC.
  w.webContents.on("before-input-event", (e, input) => {
    if (input.type === "keyDown" && input.key === "F11") {
      e.preventDefault();
      w.setFullScreen(!w.isFullScreen());
    }
  });
  w.on("closed", () => {
    if (win === w) win = null;
  });
  void w.loadURL(url);
  return w;
}

function applyMode(w) {
  const d = screen.getDisplayMatching(w.getBounds());
  if (settings.mode === "fullscreen") {
    w.setFullScreen(true);
    return;
  }
  if (w.isFullScreen()) w.setFullScreen(false);
  if (settings.mode === "borderless") {
    w.setBounds(d.bounds);
    return;
  }
  if (w.isMaximized()) w.unmaximize();
  const size = display.windowSize(settings.resolution, d.workArea);
  w.setContentSize(size.width, size.height);
  w.center();
}

ipcMain.on("nexus:version", (e) => {
  e.returnValue = app.getVersion();
});
ipcMain.on("nexus:display", (e, raw) => {
  if (!win || e.sender !== win.webContents) return;
  const next = display.parse(raw);
  const frameChanged = display.needsFrame(next.mode) !== display.needsFrame(settings.mode);
  settings = next;
  saveSettings(settings);
  if (!frameChanged) return applyMode(win);
  // A borda só muda criando a janela de novo (na mesma página).
  const old = win;
  win = createWindow(old.webContents.getURL() || GAME_URL);
  old.destroy();
});

app.on("second-instance", () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  settings = loadSettings();
  win = createWindow();
  if (app.isPackaged) {
    // Baixa a versão nova em segundo plano e instala ao fechar o app (com aviso do Windows).
    const { autoUpdater } = require("electron-updater");
    const check = () => autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    check();
    setInterval(check, 4 * 60 * 60 * 1000);
  }
});

app.on("window-all-closed", () => app.quit());
