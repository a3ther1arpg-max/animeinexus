// Modo da janela e resolução do app para PC (mesmos valores de src/game/display.ts).
// "windowed" = janela com bordas no tamanho escolhido; "borderless" = janela sem bordas do
// tamanho do monitor; "fullscreen" = tela cheia.

const MODES = ["windowed", "borderless", "fullscreen"];
const DEFAULT = { mode: "windowed", resolution: "auto" };
/** Janela padrão quando a resolução é "auto". */
const AUTO_SIZE = { width: 1280, height: 720 };
const MIN_SIZE = { width: 960, height: 540 };

function parse(raw) {
  const o = raw && typeof raw === "object" ? raw : {};
  const mode = MODES.includes(o.mode) ? o.mode : DEFAULT.mode;
  const resolution = typeof o.resolution === "string" && /^(auto|\d{3,4}x\d{3,4})$/.test(o.resolution) ? o.resolution : DEFAULT.resolution;
  return { mode, resolution };
}

/** Tamanho da janela no modo Janela, sem passar da área útil do monitor. */
function windowSize(resolution, workArea) {
  let size = AUTO_SIZE;
  if (resolution !== "auto") {
    const [w, h] = resolution.split("x").map(Number);
    size = { width: w, height: h };
  }
  return {
    width: Math.max(MIN_SIZE.width, Math.min(size.width, workArea.width)),
    height: Math.max(MIN_SIZE.height, Math.min(size.height, workArea.height)),
  };
}

/** A janela sem bordas precisa ser criada de novo (a borda não muda depois de criada). */
const needsFrame = (mode) => mode !== "borderless";

module.exports = { MODES, DEFAULT, MIN_SIZE, parse, windowSize, needsFrame };
