import { guardStance, steerDuringAttack } from "../guard";
import type { Tier } from "../transformRules";
import * as Phaser from "phaser";
import { PowerState } from "../forms";
import type { Controls } from "../input";
import {
  CURSED_GAIN,
  CURSED_MAX,
  DIVERGENT,
  DOMAIN,
  DomainCharges,
  ITADORI_CHAIN,
  ITADORI_EFFECTS,
  ITADORI_FEET_Y,
  ITADORI_FORMS,
  ITADORI_HP,
  ITADORI_SCALE,
  ITADORI_SPEED,
  KOKUSEN,
  SHIBUYA_COST,
  SHIBUYA_TRANSFORM_FPS,
  SLASH,
  SUKUNA_HP,
  itadoriFxKey,
  itadoriKey,
  itadoriTechKey,
  kokusenTiming,
  nextChainIndex,
  sukunaAwakens,
  type ItadoriForm,
} from "../itadoriRules";

type Action =
  "" | "pose" | "strike" | "kokusen" | "blackflash" | "domain" | "transform" | "awaken" | "dead";

/** Opções extras de um golpe, lidas pelo GameScene ao acertar. */
export interface MeleeOpts {
  /** Punho Divergente: segundo impacto sozinho depois de um tempo. */
  divergent?: boolean;
  /** Soco do Q do Shibuya que NÃO virou Kokusen (aura azul). */
  kokusen?: boolean;
  /** Kokusen acertado: raios vermelhos, pausa de impacto longa. */
  blackFlash?: boolean;
}

const RED = 0xff2a2a;

/**
 * Itadori Yuji: base → K Shibuya; Sukuna desperta ao morrer com a energia cheia.
 * Regras e números em itadoriRules.ts.
 */
export class Itadori extends Phaser.Physics.Arcade.Sprite {
  readonly character = "itadori";
  readonly power = new PowerState();
  form: ItadoriForm = "base";
  facing: -1 | 1 = 1;
  /** Punho Divergente ligado (Q da forma base). */
  divergent = false;
  /** Quantos alvos estão no raio do domínio (o GameScene preenche). */
  inRange?: (radius: number) => number;
  readonly domain = new DomainCharges();
  private action: Action = "";
  private chainIdx = -1;
  private lastStrikeAt = -9999;
  private stun = 0;

  /** Defesa (F): a cena pede, o lutador levanta o escudo quando está livre no chão. */
  wantGuard = false;
  guardUp = false;
  /** Escudo quebrou: fica tonto. */
  guardBreak = (ms: number) => {
    this.stun = Math.max(this.stun, ms);
  };
  /** Esquiva (E): sai do atordoamento para escapar do combo. */
  dodgeOut = () => {
    this.stun = 0;
  };
  private kokusenAt = 0;
  private kokusenPress: number | null = null;
  private kokusenReadyAt = 0;
  private glow: Phaser.FX.Glow | undefined;
  private glowColor = 0;

  get hp() {
    return this.power.hp;
  }
  /** Energia amaldiçoada (barra do HUD). */
  get energy() {
    return this.power.ki;
  }

  static createAnimations(scene: Phaser.Scene) {
    const make = (key: string, tex: string, fps: number, repeat = 0, frames = [0, 1, 2, 3]) => {
      if (!scene.anims.exists(key) && scene.textures.exists(tex))
        scene.anims.create({
          key,
          frames: frames.map((frame) => ({ key: tex, frame })),
          frameRate: fps,
          repeat,
        });
    };
    const moves = (p: string, form: ItadoriForm | "divergent") => {
      make(p + "idle", itadoriKey(form, "idle"), 6, -1);
      make(p + "walk", itadoriKey(form, "walk"), 9, -1);
      make(p + "run", itadoriKey(form, "run"), 13, -1);
      make(p + "jump", itadoriKey(form, "air"), 10, 0, [0, 1]);
      make(p + "fall", itadoriKey(form, "air"), 7, 0, [2, 3]);
    };
    for (const f of ITADORI_FORMS) {
      const p = `itadori_${f}:`;
      moves(p, f);
      make(p + "m1a", itadoriKey(f, "m1a"), 14);
      make(p + "m1b", itadoriKey(f, "m1b"), 12);
      make(p + "death", itadoriKey(f, "death"), 6);
    }
    moves("itadori_divergent:", "divergent");
    make("itadori_base:special", itadoriKey("base", "special"), 10);
    make("itadori_shibuya:special", itadoriKey("shibuya", "special"), KOKUSEN.fps);
    make("itadori_sukuna:special", itadoriKey("sukuna", "special"), 6);
    make("itadori_sukuna:slash", itadoriTechKey("slash"), 11);
    make("itadori:blue-jab", itadoriTechKey("blue-jab"), 14);
    make("itadori:blue-kick", itadoriTechKey("blue-kick"), 12);
    make("itadori:black-flash", itadoriTechKey("black-flash"), KOKUSEN.fps);
    make("itadori:todo", itadoriTechKey("todo"), SHIBUYA_TRANSFORM_FPS);
    make("itadori:resolve", itadoriTechKey("resolve"), 5);
    make("itadori:revive", itadoriTechKey("revive"), 4);
    for (const e of ITADORI_EFFECTS)
      make("itadori_fx:" + e, itadoriFxKey(e), e === "dome" ? 8 : 16);
  }

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private controls: Controls,
  ) {
    super(scene, x, y, itadoriKey("base", "idle"), 0);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setScale(ITADORI_SCALE)
      .setOrigin(0.5, ITADORI_FEET_Y / 300)
      .setCollideWorldBounds(true);
    (this.body as Phaser.Physics.Arcade.Body)
      .setSize(55, 180, false)
      .setOffset(128 - 27.5, ITADORI_FEET_Y - 180);
    this.power.maxHp = ITADORI_HP;
    this.power.restore();
    this.power.ki = 0;
    this.on("animationupdate", (_: unknown, f: Phaser.Animations.AnimationFrame) =>
      this.onFrame(f.index),
    );
    this.on("animationcomplete", (anim: Phaser.Animations.Animation) => this.onComplete(anim.key));
  }

  /** Prefixo das animações de movimento: Punho Divergente ligado troca para os punhos em chama. */
  private get prefix() {
    return this.form === "base" && this.divergent ? "itadori_divergent:" : `itadori_${this.form}:`;
  }

  private setGlow(color: number) {
    if (color === this.glowColor) return;
    this.glowColor = color;
    if (!this.preFX) return; // Canvas: sem efeitos, segue sem brilho.
    if (this.glow) {
      this.preFX.remove(this.glow);
      this.glow = undefined;
    }
    if (color) this.glow = this.preFX.addGlow(color, 5, 0, false, 0.12, 12);
  }

  private onFrame(index: number) {
    if (this.action === "strike") {
      const s = ITADORI_CHAIN[this.form][this.chainIdx]!;
      if (index !== s.hit) return;
      this.strikeLanded = true;
      if (s.anim === "slash") {
        // Recua e lança o corte do Sukuna.
        this.setVelocityX(-this.facing * SLASH.recoil);
        this.emit("fire", this.x + this.facing * 50, this.y - 88, this.facing, 1, "dismantle");
      } else
        this.hitBox(
          s.reach,
          s.dmg,
          s.kb,
          this.divergent && this.form === "base" ? { divergent: true } : {},
        );
    } else if (this.action === "kokusen") {
      if (index === 2) this.emit("kokusen-cue");
      if (index !== KOKUSEN.impactFrame) return;
      if (kokusenTiming(this.kokusenPress) === "perfect") {
        // Acertou o tempo: o soco azul vira o Kokusen (quadro do impacto vermelho em diante).
        this.action = "blackflash";
        this.play({ key: "itadori:black-flash", startFrame: 2 });
        this.hitBox(KOKUSEN.reach, KOKUSEN.blackFlashDmg, KOKUSEN.blackFlashKb, {
          blackFlash: true,
        });
      } else this.hitBox(KOKUSEN.reach, KOKUSEN.dmg, KOKUSEN.kb, { kokusen: true });
    } else if (this.action === "domain" && index === DOMAIN.castFrame) {
      this.emit("domain");
    }
  }

  private onComplete(key: string) {
    if (this.action === "transform") {
      if (key === "itadori:todo") {
        // Rosto machucado e sério: a partir daqui ele já é o Itadori de Shibuya.
        this.form = "shibuya";
        this.play("itadori:resolve");
        return;
      }
      this.emit("hint", "Itadori — Shibuya");
    }
    if (this.action === "awaken") {
      if (key.endsWith(":death")) {
        this.play("itadori:revive");
        return;
      }
      this.form = "sukuna";
      this.power.maxHp = SUKUNA_HP;
      this.power.hp = SUKUNA_HP;
      this.domain.reset();
      this.emit("hint", "Ryomen Sukuna despertou!");
    }
    if (this.action === "dead") return;
    this.setGlow(0);
    this.action = "";
  }

  private hitBox(reach: number, dmg: number, kb: number, opts: MeleeOpts) {
    const rect = new Phaser.Geom.Rectangle(
      this.facing > 0 ? this.x : this.x - reach,
      this.y - 100,
      reach,
      84,
    );
    this.emit("melee", rect, dmg, this.facing, kb, opts);
  }

  /** O GameScene avisa quando um golpe/corte acertou: é assim que a energia amaldiçoada sobe. */
  onLandHit(opts: MeleeOpts = {}, delayed = false) {
    const gain = opts.blackFlash
      ? CURSED_GAIN.kokusen
      : delayed
        ? CURSED_GAIN.divergent
        : this.form === "sukuna"
          ? CURSED_GAIN.sukuna
          : CURSED_GAIN.hit;
    this.power.ki = Math.min(CURSED_MAX, this.power.ki + gain);
  }

  takeHit(dmg: number, dir: number, kb = 260) {
    if (this.action === "awaken" || this.action === "dead") return false;
    // A transformação não é interrompida (ele leva o dano mas não sai da cena).
    if (this.action !== "transform") {
      this.action = "";
      this.setGlow(0);
      this.stun = 240;
      this.setVelocity(dir * kb, -180);
    }
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => this.clearTint());
    return this.power.damage(dmg);
  }

  /**
   * Chamado pelo GameScene no nocaute. Itadori com energia cheia não morre: cai, levanta como
   * Sukuna com a vida cheia e a morte não conta. Devolve true quando isso acontece.
   */
  cheatDeath(): boolean {
    if (!sukunaAwakens(this.form, this.energy)) return false;
    const fell = `itadori_${this.form}:death`;
    this.divergent = false;
    this.setGlow(0);
    this.stun = 0;
    this.power.hp = 1;
    this.action = "awaken";
    this.setVelocity(0, 0).setAlpha(1);
    this.play(fell);
    return true;
  }

  die() {
    const fell = `itadori_${this.form}:death`;
    this.divergent = false;
    this.setGlow(0);
    this.power.hp = 0;
    this.action = "dead";
    this.setVelocityX(0);
    this.play(fell);
    this.scene.tweens.add({ targets: this, alpha: 0, delay: 1300, duration: 450 });
  }

  /** Volta sempre como Itadori base, com a vida dele e sem energia (ela só sobe acertando). */
  respawn(x: number, y: number, hp: number) {
    this.form = "base";
    this.action = "";
    this.stun = 0;
    this.chainIdx = -1;
    this.divergent = false;
    this.setGlow(0);
    this.power.maxHp = ITADORI_HP;
    this.power.hp = Math.min(hp, ITADORI_HP);
    this.power.ki = 0;
    this.domain.reset();
    this.setAlpha(1).setPosition(x, y).setVelocity(0, 0);
    this.play("itadori_base:idle");
  }

  /** O quadro do golpe já passou: dá para emendar o Q. */
  private strikeLanded = false;

  private special(): boolean {
    const now = this.scene.time.now;
    if (this.form === "base") {
      // Punho Divergente: liga/desliga.
      if (this.divergent) {
        this.divergent = false;
        this.emit("hint", "Punho Divergente desligado");
        return false;
      }
      if (this.energy < DIVERGENT.activateCost) {
        this.emit("no-ki");
        this.emit("hint", "Acerte golpes para ganhar energia amaldiçoada");
        return false;
      }
      this.power.spendKi(DIVERGENT.activateCost);
      this.divergent = true;
      this.emit("hint", "Punho Divergente!");
      this.action = "pose";
      this.setVelocityX(0).play("itadori_base:special");
      return true;
    }
    if (this.form === "shibuya") {
      if (now < this.kokusenReadyAt) return false;
      if (this.energy < KOKUSEN.cost) {
        this.emit("no-ki");
        this.emit("hint", `O soco precisa de ${KOKUSEN.cost} de energia amaldiçoada`);
        return false;
      }
      this.power.spendKi(KOKUSEN.cost);
      this.kokusenReadyAt = now + KOKUSEN.cooldownMs;
      this.kokusenAt = now;
      this.kokusenPress = null;
      this.action = "kokusen";
      this.setVelocityX(this.facing * 120).play("itadori_shibuya:special");
      return true;
    }
    // Sukuna: Expansão de Domínio.
    if (this.domain.spent) {
      this.emit("hint", "Domínio esgotado nesta vida");
      return false;
    }
    if (!this.domain.ready) {
      this.emit("hint", `Domínio recarregando: ${Math.ceil(this.domain.remaining / 1000)}s`);
      return false;
    }
    if (this.energy < DOMAIN.cost) {
      this.emit("no-ki");
      this.emit("hint", `Expansão de Domínio precisa de ${DOMAIN.cost} de energia`);
      return false;
    }
    if (this.inRange && this.inRange(DOMAIN.radius) === 0) {
      this.emit("hint", "Ninguém no alcance do domínio");
      return false;
    }
    this.power.spendKi(DOMAIN.cost);
    this.domain.use();
    this.action = "domain";
    this.setVelocityX(0).play("itadori_sukuna:special");
    return true;
  }

  // ---- transformações em sequência (formGate.ts): K = Shibuya; o Sukuna vem no nocaute (não sobe carregando)
  get formTier(): Tier {
    return this.form === "sukuna" ? 2 : this.form === "shibuya" ? 1 : 0;
  }
  get transforming(): boolean {
    return this.action === "transform" || this.action === "awaken";
  }
  readonly chargeUpgrade = false;
  upgrade(): boolean {
    return false;
  }

  private transformShibuya(): boolean {
    if (this.form !== "base") {
      if (this.form === "shibuya") this.emit("hint", "O Itadori de Shibuya não volta atrás");
      return false;
    }
    if (this.energy < SHIBUYA_COST) {
      this.emit("no-ki");
      this.emit("hint", `Shibuya precisa de ${SHIBUYA_COST} de energia amaldiçoada`);
      return false;
    }
    this.power.spendKi(SHIBUYA_COST);
    this.divergent = false;
    this.action = "transform";
    this.setVelocityX(0).play("itadori:todo");
    return true;
  }

  override update(delta: number) {
    this.guardUp = false;
    this.domain.tick(delta);
    if (this.action === "dead" || this.action === "awaken" || !this.hp) return;
    const c = this.controls,
      b = this.body as Phaser.Physics.Arcade.Body;
    const ground = b.blocked.down || b.touching.down;
    if (c.pressed("restore")) {
      this.power.restore();
      this.power.ki = CURSED_MAX;
      this.domain.reset();
    }
    if (this.divergent) {
      this.power.ki = Math.max(0, this.power.ki - (DIVERGENT.drainPerSec * delta) / 1000);
      if (this.power.ki <= 0) {
        this.divergent = false;
        this.emit("hint", "Energia amaldiçoada acabou");
      }
    }
    if (this.stun > 0) {
      this.stun -= delta;
      return;
    }
    // Segundo Q durante o soco do Shibuya: no tempo certo vira Kokusen (azul → vermelho).
    if (this.action === "kokusen") {
      if (this.kokusenPress === null && c.pressed("shoot")) {
        this.kokusenPress = this.scene.time.now - this.kokusenAt;
        if (kokusenTiming(this.kokusenPress) === "perfect") this.setGlow(RED);
      }
      return;
    }
    // Depois que o M1 acerta, o Q corta o resto do golpe (combo M1 → Q).
    if (this.action === "strike" && this.strikeLanded && c.pressed("shoot") && this.special()) return;
    if (this.action) {
      if (this.action === "strike") steerDuringAttack(this, c, ...ITADORI_SPEED[this.form]);
      else if (ground && this.action !== "transform") this.setVelocityX(b.velocity.x * 0.85);
      return;
    }
    if (this.wantGuard && ground) {
      this.guardUp = true;
      guardStance(this, c, this.prefix + "idle");
      return;
    }
    const dir = Number(c.down("right")) - Number(c.down("left"));
    if (dir) this.facing = dir < 0 ? -1 : 1;
    this.setFlipX(this.facing < 0);
    if (ground && c.pressed("kaioken") && this.transformShibuya()) return;
    if (c.pressed("ssj"))
      this.emit(
        "hint",
        this.form === "sukuna"
          ? "Sukuna já está no controle"
          : "Sukuna só desperta se o Itadori cair com a energia em 100%",
      );
    if (c.pressed("charge")) this.emit("hint", "Energia amaldiçoada sobe acertando golpes");
    if (c.pressed("punch")) {
      const now = this.scene.time.now;
      this.chainIdx = nextChainIndex(this.form, this.chainIdx, now - this.lastStrikeAt);
      this.lastStrikeAt = now;
      const s = ITADORI_CHAIN[this.form][this.chainIdx]!;
      const blue = this.form === "base" && this.divergent;
      const key =
        s.anim === "slash"
          ? "itadori_sukuna:slash"
          : blue
            ? s.anim === "m1a"
              ? "itadori:blue-jab"
              : "itadori:blue-kick"
            : `itadori_${this.form}:${s.anim}`;
      this.action = "strike";
      this.strikeLanded = false;
      this.setVelocityX(dir * 40).play({ key, frameRate: s.fps });
      return;
    }
    if (c.pressed("shoot") && this.special()) return;
    const [walk, run] = ITADORI_SPEED[this.form];
    this.setVelocityX(dir * (c.down("run") ? run : walk));
    if (ground && c.down("jump")) this.setVelocityY(-660);
    const p = this.prefix;
    const key =
      p +
      (!ground
        ? b.velocity.y < 0
          ? "jump"
          : "fall"
        : dir
          ? c.down("run")
            ? "run"
            : "walk"
          : "idle");
    if (this.anims.currentAnim?.key !== key || (ground && !this.anims.isPlaying)) this.play(key);
  }
}
