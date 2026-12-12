import { guardStance, steerDuringAttack } from "../guard";
import type { Tier } from "../transformRules";
import * as Phaser from "phaser";
import { PowerState } from "../forms";
import type { Controls } from "../input";
import {
  SHADOW_ANIMS,
  SHADOW_KINDS,
  SUMMONS,
  SUMMON_CAST_FRAME,
  SUNG_CHARGE,
  SUNG_FEET_Y,
  SUNG_FORMS,
  SUNG_FORM_COST,
  SUNG_FX_POOL,
  SUNG_HP,
  SUNG_KI,
  SUNG_SCALE,
  SUNG_SPEED,
  SUNG_STRIKE,
  shadowKey,
  sungChargeRelease,
  sungKey,
  sungTarget,
  sungTransition,
  type ShadowKind,
  type SungAnim,
  type SungForm,
} from "../sungRules";

type Action = "" | "strike" | "summon" | "transform";

/**
 * Sung Jinwoo: base, K = Monarca Incompleto, G = Monarca. M1 = soco/chute; Q em toda forma invoca
 * sombras (a cena cria e controla as sombras; aqui só a pose e o custo).
 */
export class Sung extends Phaser.Physics.Arcade.Sprite {
  readonly character = "sung";
  readonly power = new PowerState();
  form: SungForm = "base";
  facing: -1 | 1 = 1;
  /** Sombras em campo agora (a cena atualiza): Q de novo com elas fora = dispensar. */
  squad: ShadowKind | undefined;
  private action: Action = "";
  private nextForm: SungForm = "base";
  private charging = false;
  private stun = 0;
  private follow = false;
  /** O quadro do soco já passou: dá para emendar o Q. */
  private strikeLanded = false;

  wantGuard = false;
  guardUp = false;
  guardBreak = (ms: number) => {
    this.stun = Math.max(this.stun, ms);
  };
  dodgeOut = () => {
    this.stun = 0;
  };
  get hp() {
    return this.power.hp;
  }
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
      if (!scene.anims.exists(key) && frames.every((f) => scene.textures.exists(f.key)))
        scene.anims.create({ key, frames, frameRate: fps, repeat });
    };
    const strip = (form: SungForm, anim: SungAnim, list: number[]) =>
      list.map((frame) => ({ key: sungKey(form, anim), frame }));
    const four = [0, 1, 2, 3];
    for (const f of SUNG_FORMS) {
      const p = "sung_" + f;
      make(p + ":idle", strip(f, "idle", four), 6, -1);
      make(p + ":walk", strip(f, "walk", four), 8, -1);
      make(p + ":run", strip(f, "run", four), 12, -1);
      make(p + ":jump", strip(f, "air", [0, 1]), 10);
      make(p + ":fall", strip(f, "air", [2, 3]), 7);
      make(p + ":m1a", strip(f, "m1a", four), 13);
      make(p + ":m1b", strip(f, "m1b", four), 12);
      make(p + ":summon", strip(f, "summon", [0, 1, 2, 3, 3]), 10);
      make(p + ":death", strip(f, "death", four), 6);
      make(p + ":charge-start", strip(f, "charge", SUNG_CHARGE.start), 10);
      make(p + ":charge", strip(f, "charge", SUNG_CHARGE.loop), 8, -1);
      make(p + ":charge-end", strip(f, "charge", SUNG_CHARGE.end), 12);
      for (const to of SUNG_FORMS)
        if (to !== f)
          make(
            `sung:${f}>${to}`,
            sungTransition(f, to).map((t) => ({ key: sungKey(t.form, "transform"), frame: t.frame })),
            10,
          );
    }
    for (const kind of SHADOW_KINDS)
      for (const anim of SHADOW_ANIMS[kind]) {
        const loop = anim === "idle" || anim === "move" || anim === "walk";
        const fps = anim === "idle" ? 6 : anim === "spawn" || anim === "death" ? 8 : loop ? 9 : 11;
        make(`shadow_${kind}:${anim}`, strip4(shadowKey(kind, anim)), fps, loop ? -1 : 0);
      }
    make("sung_fx:poca", strip4(SUNG_FX_POOL), 8);
  }

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private controls: Controls,
  ) {
    super(scene, x, y, sungKey("base", "idle"), 0);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setScale(SUNG_SCALE)
      .setOrigin(0.5, SUNG_FEET_Y / 300)
      .setCollideWorldBounds(true);
    (this.body as Phaser.Physics.Arcade.Body)
      .setSize(55, 180, false)
      .setOffset(128 - 27.5, SUNG_FEET_Y - 180);
    this.power.maxHp = SUNG_HP;
    this.power.maxKi = SUNG_KI;
    this.power.restore();
    this.on("animationupdate", (_: unknown, f: Phaser.Animations.AnimationFrame) =>
      this.onFrame(f.index),
    );
    this.on("animationcomplete", () => {
      if (this.action === "transform") this.form = this.nextForm;
      this.action = "";
    });
  }

  private get prefix() {
    return "sung_" + this.form;
  }

  private onFrame(index: number) {
    if (this.action === "strike") {
      const s = SUNG_STRIKE[this.form];
      const i = this.follow ? 1 : 0;
      if (index === s.hit[i]) {
        this.hitBox(s.reach[i], s.dmg[i], s.kb[i]);
        this.strikeLanded = true;
      }
    } else if (this.action === "summon" && index === SUMMON_CAST_FRAME) {
      const s = SUMMONS[this.form];
      this.emit("summon", s.kind, s.count);
    }
  }

  private hitBox(reach: number, dmg: number, kb: number) {
    const rect = new Phaser.Geom.Rectangle(
      this.facing > 0 ? this.x : this.x - reach,
      this.y - 100,
      reach,
      84,
    );
    this.scene.cameras.main.shake(60, 0.003);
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
    const fall = `sung_${this.form}:death`;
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
    this.play("sung_base:idle");
  }

  // ---- transformações em sequência (formGate.ts): K = Monarca Incompleto, G = Monarca
  get formTier(): Tier {
    return this.form === "monarca" ? 2 : this.form === "incompleto" ? 1 : 0;
  }
  get transforming(): boolean {
    return this.action === "transform";
  }
  readonly chargeUpgrade = true;
  upgrade(): boolean {
    const b = this.body as Phaser.Physics.Arcade.Body;
    if (this.form !== "incompleto" || this.action || this.stun > 0 || !(b.blocked.down || b.touching.down)) return false;
    return this.transform("G");
  }

  private transform(key: "K" | "G") {
    const to = sungTarget(this.form, key);
    const cost = SUNG_FORM_COST[to];
    if (this.energy < cost) {
      this.emit("no-ki");
      this.emit("hint", `Precisa de ${cost} de energia`);
      return false;
    }
    this.power.spendKi(cost);
    this.charging = false;
    this.action = "transform";
    this.nextForm = to;
    this.setVelocityX(0).play(`sung:${this.form}>${to}`);
    if (to !== "base") this.emit("hint", to === "incompleto" ? "Monarca Incompleto" : "Monarca das Sombras!");
    return true;
  }

  /** Q: invoca as sombras da forma. Com elas em campo, o Q as dispensa (para poupar energia). */
  private special(): boolean {
    const s = SUMMONS[this.form];
    if (this.squad === s.kind) {
      this.emit("dismiss");
      this.emit("hint", "Sombras dispensadas");
      return true;
    }
    if (this.energy < s.cost) {
      this.emit("no-ki");
      this.emit("hint", `${s.label}: precisa de ${s.cost} de energia (C)`);
      return false;
    }
    this.power.spendKi(s.cost);
    this.action = "summon";
    this.charging = false;
    this.setVelocityX(0).play(this.prefix + ":summon");
    this.emit("hint", "Levante-se! — " + s.label);
    return true;
  }

  override update(delta: number) {
    this.guardUp = false;
    if (!this.hp) return;
    const c = this.controls,
      b = this.body as Phaser.Physics.Arcade.Body;
    const ground = b.blocked.down || b.touching.down;
    if (c.pressed("restore")) this.power.restore();
    if (this.stun > 0) {
      this.charging = false;
      this.stun -= delta;
      return;
    }
    // Depois que o M1 acerta, o Q corta o resto do golpe (combo M1 → Q).
    if (this.action === "strike" && this.strikeLanded && c.pressed("shoot") && this.special()) return;
    if (this.action) {
      if (this.action === "strike") steerDuringAttack(this, c, ...SUNG_SPEED[this.form]);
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
      this.follow = c.nextHit("sung_" + this.form);
      this.action = "strike";
      this.strikeLanded = false;
      this.charging = false;
      this.setVelocityX(0).play(p + (this.follow ? ":m1b" : ":m1a"));
      return;
    }
    if (c.pressed("shoot") && this.special()) return;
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
        startFrame: sungChargeRelease(early, this.anims.currentFrame?.index ?? 1),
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
    const [walk, run] = SUNG_SPEED[this.form];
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

/** Os 4 quadros de uma folha. */
function strip4(key: string) {
  return [0, 1, 2, 3].map((frame) => ({ key, frame }));
}
