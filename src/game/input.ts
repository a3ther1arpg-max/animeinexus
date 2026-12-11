import * as Phaser from "phaser";

import { consumeTouchPress, touchState, type Action } from "./touch";
export { touchState, type Action };

const KEYMAP: Record<Action, string[]> = {
  left: ["LEFT", "A"],
  right: ["RIGHT", "D"],
  jump: ["SPACE", "UP", "W"],
  run: ["SHIFT"],
  charge: ["C"],
  shoot: ["Q"],
  punch: [],
  ssj: ["G"],
  kaioken: ["K"],
  restore: ["H"],
  // S / seta para baixo: desce de plataformas flutuantes.
  drop: ["S", "DOWN"],
  // F segurado: escudo de defesa na frente do lutador.
  block: ["F"],
  // E: esquiva intangível (escapa de combo), com recarga.
  dodge: ["E"],
};

/** O que um lutador lê para agir: teclado/toque do jogador ou a IA de um bot. */
export interface Controls {
  update(): void;
  down(a: Action): boolean;
  pressed(a: Action): boolean;
  nextHit(form: string): boolean;
  resetCombo(): void;
}

/** Quanto tempo um Q apertado no meio de um golpe continua valendo. */
export const SHOOT_BUFFER_MS = 400;

/** Teclado + toque juntos; `pressed` = apertou neste frame. */
export class KeyboardControls implements Controls {
  private keys: Record<Action, Phaser.Input.Keyboard.Key[]>;
  private prev: Partial<Record<Action, boolean>> = {};
  private now: Partial<Record<Action, boolean>> = {};

  private attackUntil = 0;
  /** Q apertado durante um golpe fica guardado um pouco, para sair assim que o golpe deixar. */
  private shootUntil = 0;
  private comboUntil = 0;
  private comboForm = "";
  resetCombo() {
    this.comboUntil = this.attackUntil = this.shootUntil = 0;
  }
  nextHit(form: string) {
    const follow = this.comboForm === form && performance.now() < this.comboUntil;
    this.comboForm = form;
    this.comboUntil = follow ? 0 : performance.now() + 1050;
    return follow;
  }

  constructor(
    scene: Phaser.Scene,
    private training = true,
  ) {
    const canvas = scene.game.canvas;
    const attack = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button === 0) this.attackUntil = performance.now() + 480;
    };
    const clear = () => this.resetCombo();
    canvas.addEventListener("pointerdown", attack);
    window.addEventListener("blur", clear);
    const cleanup = () => {
      canvas.removeEventListener("pointerdown", attack);
      window.removeEventListener("blur", clear);
      scene.events.off("destroy", cleanup);
    };
    scene.events.once("shutdown", cleanup);
    scene.events.once("destroy", cleanup);
    const kb = scene.input.keyboard;
    if (!kb) throw new Error("Keyboard input is unavailable");
    const K = Phaser.Input.Keyboard.KeyCodes as unknown as Record<string, number>;
    this.keys = Object.fromEntries(
      (Object.keys(KEYMAP) as Action[]).map((a) => [a, KEYMAP[a].map((k) => kb.addKey(K[k] ?? 0))]),
    ) as Record<Action, Phaser.Input.Keyboard.Key[]>;
  }

  update(): void {
    this.prev = this.now;
    this.now = {};
    for (const a of Object.keys(KEYMAP) as Action[]) {
      const tapped = consumeTouchPress(a);
      if (a === "punch" && tapped) this.attackUntil = performance.now() + 480;
      this.now[a] = tapped || touchState[a] || this.keys[a].some((k) => k.isDown);
      if (a === "shoot" && this.now[a] && !this.prev[a]) this.shootUntil = performance.now() + SHOOT_BUFFER_MS;
    }
  }

  down(a: Action): boolean {
    return !!this.now[a];
  }
  pressed(a: Action): boolean {
    if (a === "restore" && !this.training) return false;
    if (a === "punch") {
      const buffered = performance.now() < this.attackUntil;
      this.attackUntil = 0;
      return buffered;
    }
    if (a === "shoot") {
      const buffered = performance.now() < this.shootUntil;
      this.shootUntil = 0;
      return buffered;
    }
    return !!this.now[a] && !this.prev[a];
  }
}
