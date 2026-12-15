import { guardStance, steerDuringAttack } from "../guard";
import type { Tier } from "../transformRules";
import * as Phaser from "phaser";
import { PowerState } from "../forms";
import type { Controls } from "../input";
import { M1_STEPS } from "../m1Combo";
import {
  Cooldown,
  JOTARO_ANIMS,
  JOTARO_CHARGE,
  JOTARO_DASH,
  JOTARO_FEET_Y,
  JOTARO_FORMS,
  JOTARO_FORM_COST,
  JOTARO_SCALE,
  JOTARO_SPEED,
  JOTARO_STRIKE,
  ORA_RUSH,
  THE_WORLD,
  jotaroChargeRelease,
  jotaroDeathKey,
  jotaroStripKey,
  jotaroTarget,
  transitionFrames,
  type JotaroForm,
} from "../jotaroRules";

type Action = "" | "strike" | "dash" | "theworld" | "ora" | "transform";

/** Jotaro: base, K = Star Platinum rápido (braço), G = Star Platinum ultimate (Stand completo). */
export class Jotaro extends Phaser.Physics.Arcade.Sprite {
  readonly character = "jotaro";
  readonly power = new PowerState();
  form: JotaroForm = "base";
  facing: -1 | 1 = 1;
  private action: Action = "";
  private nextForm: JotaroForm = "base";
  private charging = false;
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
  private m1Step = 0;
  private readonly theWorld = new Cooldown();
  get hp() {
    return this.power.hp;
  }
  /** Energia do Stand (barra do HUD). */
  get energy() {
    return this.power.ki;
  }

  static createAnimations(scene: Phaser.Scene) {
    const make = (
      key: string,
      frames: { key: string; frame: number }[],
      fps: number,
      repeat = 0,
    ) => {
      if (!scene.anims.exists(key)) scene.anims.create({ key, frames, frameRate: fps, repeat });
    };
    const strip = (form: JotaroForm, anim: (typeof JOTARO_ANIMS)[number], list: number[]) =>
      list.map((frame) => ({ key: jotaroStripKey(form, anim), frame }));
    const four = [0, 1, 2, 3];
    for (const f of JOTARO_FORMS) {
      const p = "jotaro_" + f;
      make(p + ":idle", strip(f, "idle", four), 6, -1);
      make(p + ":walk", strip(f, "walk", four), f === "quick" ? 10 : 8, -1);
      make(p + ":run", strip(f, "run", four), f === "quick" ? 14 : 11, -1);
      make(p + ":jump", strip(f, "air", [0, 1]), 10);
      make(p + ":fall", strip(f, "air", [2, 3]), 7);
      make(p + ":m1a", strip(f, "m1a", four), 13);
      make(p + ":m1b", strip(f, "m1b", four), 12);
      make(p + ":m1c", strip(f, "m1c", four), 11);
      if (scene.textures.exists(jotaroDeathKey(f)))
        make(
          p + ":death",
          four.map((frame) => ({ key: jotaroDeathKey(f), frame })),
          6,
        );
      make(p + ":charge-start", strip(f, "charge", JOTARO_CHARGE.start), 10);
      make(p + ":charge", strip(f, "charge", JOTARO_CHARGE.loop), 8, -1);
      make(p + ":charge-end", strip(f, "charge", JOTARO_CHARGE.end), 12);
      for (const to of JOTARO_FORMS)
        if (to !== f)
          make(
            `jotaro:${f}>${to}`,
            transitionFrames(f, to).map((t) => ({
              key: jotaroStripKey(t.form, t.anim),
              frame: t.frame,
            })),
            11,
          );
    }
    make("jotaro_base:special", strip("base", "special", four), 10);
    make("jotaro_quick:special", strip("quick", "special", four), 8);
    make("jotaro_ultimate:special", strip("ultimate", "special", ORA_RUSH.frames), ORA_RUSH.fps);
  }

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private controls: Controls,
  ) {
    super(scene, x, y, jotaroStripKey("base", "idle"), 0);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setScale(JOTARO_SCALE)
      .setOrigin(0.5, JOTARO_FEET_Y / 300)
      .setCollideWorldBounds(true);
    (this.body as Phaser.Physics.Arcade.Body)
      .setSize(55, 180, false)
      .setOffset(100.5, JOTARO_FEET_Y - 180);
    this.power.restore();
    this.on("animationupdate", (_: unknown, f: Phaser.Animations.AnimationFrame) =>
      this.onFrame(f.index),
    );
    // Golpes em célula larga (448): a caixa de colisão continua embaixo dos pés (centro da célula).
    this.on("animationstart", () =>
      (this.body as Phaser.Physics.Arcade.Body | null)?.setOffset(this.frame.width / 2 - 27.5, JOTARO_FEET_Y - 180),
    );
    this.on("animationcomplete", () => {
      if (this.action === "transform") this.form = this.nextForm;
      if (this.action === "dash") this.setVelocityX(0);
      this.action = "";
    });
  }

  private get prefix() {
    return "jotaro_" + this.form;
  }

  /** Golpes sincronizados com o quadro da arte em que o soco/gancho/Stand está esticado. */
  private onFrame(index: number) {
    if (this.action === "strike") {
      const s = JOTARO_STRIKE[this.form];
      const i = this.m1Step;
      if (index === s.hit[i]) {
        this.hitBox(s.reach[i] ?? 84, s.dmg[i] ?? 6, s.kb[i] ?? 70);
        this.strikeLanded = true;
      }
    } else if (this.action === "dash") {
      if (index === JOTARO_DASH.dashFrame) this.setVelocityX(this.facing * JOTARO_DASH.speed);
      if (index === JOTARO_DASH.hitFrame) {
        this.hitBox(JOTARO_DASH.reach, JOTARO_DASH.dmg, JOTARO_DASH.kb);
        this.setVelocityX(this.facing * JOTARO_DASH.speed * 0.35);
      }
    } else if (this.action === "theworld") {
      if (index !== THE_WORLD.castFrame) return;
      this.power.spendKi(THE_WORLD.cost);
      this.theWorld.start(THE_WORLD.cooldownMs);
      this.emit("timestop", THE_WORLD.durationMs);
    } else if (this.action === "ora") {
      if (index < ORA_RUSH.hitFrom) return;
      const last = index === ORA_RUSH.frames.length;
      this.hitBox(
        ORA_RUSH.reach,
        last ? ORA_RUSH.finalDmg : ORA_RUSH.dmg,
        last ? ORA_RUSH.finalKb : ORA_RUSH.kb,
        !last,
      );
    }
  }

  private hitBox(reach: number, dmg: number, kb: number, quiet = false) {
    const rect = new Phaser.Geom.Rectangle(
      this.facing > 0 ? this.x : this.x - reach,
      this.y - 100,
      reach,
      84,
    );
    if (!quiet) this.scene.cameras.main.shake(70, 0.004);
    this.emit("melee", rect, dmg, this.facing, kb);
  }

  takeHit(dmg: number, dir: number, kb = 260) {
    this.action = "";
    this.charging = false;
    this.anims.stop();
    this.stun = 260;
    this.setVelocity(dir * kb, -180).setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => this.clearTint());
    return this.power.damage(dmg);
  }
  die() {
    this.charging = false;
    this.power.hp = 0;
    this.action = "";
    this.setVelocityX(0);
    // Cai com a arte da forma em que estava; depois volta à base.
    const fall = `jotaro_${this.form}:death`;
    if (this.scene.anims.exists(fall)) this.play(fall);
    else this.anims.stop();
    this.form = "base";
    this.scene.tweens.add({ targets: this, alpha: 0, delay: 1100, duration: 450 });
  }
  respawn(x: number, y: number, hp: number) {
    this.power.restore();
    this.power.hp = hp;
    this.stun = 0;
    this.form = "base";
    this.setAlpha(1).setPosition(x, y).setVelocity(0, 0);
    this.play("jotaro_base:idle");
  }

  // ---- transformações em sequência (formGate.ts): K = Star Platinum rápido, G = força total
  get formTier(): Tier {
    return this.form === "ultimate" ? 2 : this.form === "quick" ? 1 : 0;
  }
  get transforming(): boolean {
    return this.action === "transform";
  }
  readonly chargeUpgrade = true;
  upgrade(): boolean {
    const b = this.body as Phaser.Physics.Arcade.Body;
    if (this.form !== "quick" || this.action || this.stun > 0 || !(b.blocked.down || b.touching.down)) return false;
    return this.transform("G");
  }

  private transform(key: "K" | "G") {
    const to = jotaroTarget(this.form, key);
    const cost = JOTARO_FORM_COST[to];
    if (this.energy < cost) {
      this.emit("no-ki");
      this.emit("hint", `Precisa de ${cost} de energia de Stand`);
      return false;
    }
    this.power.spendKi(cost);
    this.charging = false;
    this.action = "transform";
    this.nextForm = to;
    this.setVelocityX(0).play(`jotaro:${this.form}>${to}`);
    if (to !== "base")
      this.emit("hint", to === "quick" ? "Star Platinum!" : "Star Platinum — força total!");
    return true;
  }

  /** O quadro do soco já passou: dá para emendar o Q. */
  private strikeLanded = false;

  private special(): boolean {
    const p = this.prefix;
    if (this.form === "quick") {
      if (!this.theWorld.ready) {
        this.emit("hint", `The World recarregando: ${Math.ceil(this.theWorld.remaining / 1000)}s`);
        return false;
      }
      if (this.energy < THE_WORLD.cost) {
        this.emit("no-ki");
        this.emit("hint", `The World precisa de ${THE_WORLD.cost} de energia de Stand`);
        return false;
      }
      this.action = "theworld";
    } else {
      const cost = this.form === "base" ? JOTARO_DASH.cost : ORA_RUSH.cost;
      if (this.energy < cost) {
        this.emit("no-ki");
        this.emit("hint", "Carregue a energia do Stand (C)");
        return false;
      }
      this.power.spendKi(cost);
      this.action = this.form === "base" ? "dash" : "ora";
      if (this.form === "ultimate") this.emit("hint", "ORA ORA ORA!");
    }
    this.charging = false;
    this.setVelocityX(0).play(p + ":special");
    return true;
  }

  override update(delta: number) {
    this.guardUp = false;
    this.theWorld.tick(delta);
    if (!this.hp) return;
    const c = this.controls,
      b = this.body as Phaser.Physics.Arcade.Body;
    const ground = b.blocked.down || b.touching.down;
    if (c.pressed("restore")) {
      this.power.restore();
      this.theWorld.start(0);
    }
    if (this.stun > 0) {
      this.charging = false;
      this.stun -= delta;
      return;
    }
    // Depois que o M1 acerta, o Q corta o resto do golpe (combo M1 → Q).
    if (this.action === "strike" && this.strikeLanded && c.pressed("shoot") && this.special()) return;
    if (this.action) {
      if (this.action === "strike") steerDuringAttack(this, c, ...JOTARO_SPEED[this.form]);
      return;
    }
    if (this.wantGuard && ground) {
      this.charging = false;
      this.guardUp = true;
      guardStance(this, c, this.prefix + ":idle");
      return;
    }
    const dir = Number(c.down("right")) - Number(c.down("left"));
    if (dir) this.facing = dir < 0 ? -1 : 1;
    this.setFlipX(this.facing < 0);
    if (ground && c.pressed("kaioken") && this.transform("K")) return;
    if (ground && c.pressed("ssj") && this.transform("G")) return;
    const p = this.prefix;
    if (c.pressed("punch")) {
      this.m1Step = c.comboStep("jotaro_" + this.form);
      this.action = "strike";
      this.strikeLanded = false;
      this.charging = false;
      this.setVelocityX(0).play(`${p}:${M1_STEPS[this.m1Step] ?? "m1a"}`);
      return;
    }
    if (c.pressed("shoot") && this.special()) return;
    // C: início → loop → saída ao soltar.
    if (ground && c.down("charge")) {
      this.power.charge(delta);
      this.setVelocityX(0);
      const key = this.anims.currentAnim?.key ?? "";
      if (!this.charging || !key.startsWith(p + ":charge")) {
        this.charging = true;
        this.play(p + ":charge-start");
      } else if (!this.anims.isPlaying) this.play(p + ":charge");
      return;
    }
    if (this.charging) {
      this.charging = false;
      const early = this.anims.currentAnim?.key === p + ":charge-start";
      this.play({
        key: p + ":charge-end",
        startFrame: jotaroChargeRelease(early, this.anims.currentFrame?.index ?? 1),
      });
    }
    if (
      ground &&
      !dir &&
      !c.down("jump") &&
      this.anims.isPlaying &&
      this.anims.currentAnim?.key === p + ":charge-end"
    )
      return;
    const [walk, run] = JOTARO_SPEED[this.form];
    this.setVelocityX(dir * (c.down("run") ? run : walk));
    if (ground && c.down("jump")) this.setVelocityY(-660);
    const key =
      p +
      ":" +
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
