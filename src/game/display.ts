// Configurações de tela (PC): modo da janela e resolução. Sem Phaser: roda no servidor também.
// No navegador, tela cheia e janela cheia usam a Fullscreen API; a resolução só vale no app
// para PC, que expõe `window.nexusDesktop` e muda a janela de verdade.

export type WindowMode = "windowed" | "fullscreen" | "borderless";

export interface DisplaySettings {
  mode: WindowMode;
  /** "auto" (tamanho do monitor) ou "LxA", por exemplo "1920x1080". */
  resolution: string;
}

export const WINDOW_MODES: { id: WindowMode; label: string; hint: string }[] = [
  { id: "windowed", label: "JANELA", hint: "Janela normal, com bordas" },
  { id: "borderless", label: "JANELA CHEIA", hint: "Janela sem bordas do tamanho da tela" },
  { id: "fullscreen", label: "TELA CHEIA", hint: "Tela cheia exclusiva" },
];

export const RESOLUTIONS = ["auto", "1280x720", "1366x768", "1600x900", "1920x1080", "2560x1440"] as const;

export const DEFAULT_DISPLAY: DisplaySettings = { mode: "windowed", resolution: "auto" };

const KEY = "nexus:display";

export function resolutionLabel(r: string): string {
  return r === "auto" ? "Automática (monitor)" : r.replace("x", " × ");
}

export function parseDisplay(raw: unknown): DisplaySettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<DisplaySettings>;
  const mode = WINDOW_MODES.some((m) => m.id === o.mode) ? (o.mode as WindowMode) : DEFAULT_DISPLAY.mode;
  const resolution = (RESOLUTIONS as readonly string[]).includes(o.resolution ?? "") ? o.resolution! : DEFAULT_DISPLAY.resolution;
  return { mode, resolution };
}

export function loadDisplay(): DisplaySettings {
  try {
    return parseDisplay(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return { ...DEFAULT_DISPLAY };
  }
}

export function saveDisplay(d: DisplaySettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* armazenamento cheio/bloqueado: vale só nesta sessão */
  }
}

/** Ponte do app para PC (Electron): muda a janela de verdade (modo e resolução). */
export interface DesktopBridge {
  setDisplay(d: DisplaySettings): void;
}

export function desktopBridge(): DesktopBridge | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { nexusDesktop?: DesktopBridge }).nexusDesktop;
}

/** A resolução só muda no app para PC (no navegador o jogo acompanha a janela). */
export const resolutionSupported = () => !!desktopBridge();

/** Aplica o modo (precisa de um clique/tecla do jogador no navegador para entrar em tela cheia). */
export function applyDisplay(d: DisplaySettings): void {
  const bridge = desktopBridge();
  if (bridge) return bridge.setDisplay(d);
  if (typeof document === "undefined") return;
  const full = !!document.fullscreenElement;
  if (d.mode === "windowed") {
    if (full) void document.exitFullscreen().catch(() => {});
  } else if (!full && document.documentElement.requestFullscreen) {
    void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  }
}
