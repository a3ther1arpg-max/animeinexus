import { guardStance, steerDuringAttack } from "../guard";
import type { Tier } from "../transformRules";
import * as Phaser from "phaser";
import { PowerState } from "../forms";
import type { Controls } from "../input";
import { M1_FPS, M1_HIT_FRAME, M1_STEPS, m1Hit } from "../m1Combo";
import {
  SWORD_ANIMS,
  SWORD_CHARGE,
  SWORD_FEET_Y,
  SWORD_FX,
  SWORD_SCALE,
  SWORD_SPECS,
  swordFxKey,
  swordKey,
  swordTarget,
  type SwordChar,
  type SwordForm,
} from "../swordRules";

type Action = "" | "strike" | "special" | "transform";
const BODY_W = 55;
const BODY_H = 180;

/**
 * Espadachim de 3 formas (Tanjiro e Ichigo): M1 de 3 golpes, Q de cada forma, K/G pelas
 * transformações em sequência e C para carregar. Tudo vem da ficha em swordRules.ts.
 */
export class SwordFighter extends Phaser.Physics.Arcade.Sprite {
  readonly power = new PowerState();
  facing: -1 | 1 = 1;
  tier: Tier = 0;
  private action: Action = "";
  private nextTier: Tier = 0;
  private charging = false;
  private stun = 0;
  private m1Step = 0;
  /** O golpe do M1 já acertou: o Q pode cortar o resto (combo M1 → Q). */
  private strikeLanded = false;
  /** Corte relâmpago: de onde saiu (o golpe pega tudo no caminho). */
  private blinkFrom = 0;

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
  get spec() {
    return SWORD_SPECS[this.character];
  }
  get formDef(): SwordForm {
    return this.spec.forms[this.tier];
  }
  /** Nome da forma atual (base, hinokami, bankai...). */
  get form(): string {
    return this.formDef.id;
  }
  private prefixOf(tier: number) {
    return `${this.character}_${this.spec.forms[tier]?.id ?? "base"}`;
  }
  private get prefix() {
    return this.prefixOf(this.tier);
  }

  static createAnimations(scene: Phaser.Scene, ch: SwordChar) {
    const make = (key: string, tex: string, frames: number[], fps: number, repeat = 0) => {
      if (!scene.anims.exists(key) && scene.textures.exists(tex))
        scene.anims.create({ key, frames: frames.map((frame) => ({ key: tex, frame })), frameRate: fps, repeat });
    };
    const four = [0, 1, 2, 3];
    SWORD_SPECS[ch].forms.forEach((form, tier) => {
      const p = `${ch}_${form.id}`;
      const t = (anim: (typeof SWORD_ANIMS)[number] | "transform") => swordKey(ch, form.id, anim);
      make(p + ":idle", t("idle"), four, 6, -1);
      make(p + ":walk", t("walk"), four, 8, -1);
      make(p + ":run", t("run"), four, 12, -1);
      make(p + ":jump", t("air"), [0, 1, 2], 10);
      make(p + ":fall", t("air"), [3], 7);
      M1_STEPS.forEach((anim, step) => make(`${p}:${anim}`, t(anim), four, M1_FPS[step] ?? 12));
      make(p + ":special", t("special"), four, form.special.fps);
      make(p + ":charge-start", t("charge"), SWORD_CHARGE.start, 10);
      make(p + ":charge", t("charge"), SWORD_CHARGE.loop, 8, -1);
      make(p + ":charge-end", t("charge"), SWORD_CHARGE.end, 12);
      make(p + ":death", t("death"), four, 6);
      if (tier > 0) {
        make(p + ":transform", t("transform"), four, 7);
        make(p + ":revert", t("transform"), [3, 2, 1, 0], 10);
      }
    });
    for (const fx of SWORD_FX[ch]) make(`${ch}_fx:${fx}`, swordFxKey(ch, fx), four, 14);
  }

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private controls: Controls,
    readonly character: SwordChar,
  ) {
    super(scene, x, y, swordKey(character, SWORD_SPECS[character].forms[0].id, "idle"), 0);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setScale(SWORD_SCALE)
      .setOrigin(0.5, SWORD_FEET_Y / 300)
      .setCollideWorldBounds(true);
    (this.body as Phaser.Physics.Arcade.Body).setSize(BODY_W, BODY_H, false);
    this.syncBody();
    this.power.restore();
    this.on("animationupdate", (_: unknown, f: Phaser.Animations.AnimationFrame) => this.onFrame(f.index));
    this.on("animationstart", () => this.syncBody());
    this.on("animationcomplete", () => {
      if (this.action === "transform") this.tier = this.nextTier;
      if (this.action === "special") this.setVelocityX(0);
      if (this.action) this.action = "";
    });
  }

  /** Células de 448 para golpes largos: a caixa de colisão fica sempre embaixo dos pés (centro). */
  private syncBody() {
    (this.body as Phaser.Physics.Arcade.Body | null)?.setOffset(this.frame.width / 2 - BODY_W / 2, SWORD_FEET_Y - BODY_H);
  }

  private onFrame(index: number) {
    if (this.action === "strike") {
      if (index !== M1_HIT_FRAME) return;
      const { dmg, kb } = m1Hit(this.formDef.m1Dmg, this.m1Step);
      this.hitBox(this.formDef.m1Reach[this.m1Step] ?? 100, dmg, kb, this.m1Step < 2);
      this.strikeLanded = true;
      return;
    }
    if (this.action !== "special") return;
    const s = this.formDef.special;
    if (s.kind === "dash" && index === s.dashFrame) this.setVelocityX(this.facing * (s.speed ?? 400));
    if (s.kind === "blink" && index === s.dashFrame) {
      this.blinkFrom = this.x;
      const b = this.scene.physics.world.bounds;
      const to = Phaser.Math.Clamp(this.x + this.facing * (s.distance ?? 200), b.left + 30, b.right - 30);
      this.setX(to);
      this.scene.cameras.main.flash(60, 40, 0, 0);
    }
    if (index !== s.hit) return;
    if (s.kind === "projectile") {
      this.emit("fire", this.x + this.facing * 70, this.y - 72, this.facing, 1, s.projectile);
      return;
    }
    if (s.kind === "blink") {
      const left = Math.min(this.blinkFrom, this.x) - 20;
      const right = Math.max(this.blinkFrom, this.x) + s.reach;
      const rect = new Phaser.Geom.Rectangle(this.facing > 0 ? left : left - s.reach + 20, this.y - 110, right - left, 100);
      this.showFx(s.fx, (this.blinkFrom + this.x) / 2, this.y - 60, (right - left) / 175);
      this.scene.cameras.main.shake(90, 0.005);
      this.emit("melee", rect, s.dmg, this.facing, s.kb);
      return;
    }
    if (s.kind === "dash") this.setVelocityX(this.facing * (s.speed ?? 400) * 0.3);
    const rect = this.hitBox(s.reach, s.dmg, s.kb);
    this.showFx(s.fx, rect.centerX, rect.centerY, 1);
  }

  /** Efeito do Q na frente do golpe (só na tela de quem bate; o resto vê a própria folha do golpe). */
  private showFx(key: string | undefined, x: number, y: number, scale: number) {
    if (!key) return;
    const anim = key.replace("_fx_", "_fx:");
    if (!this.scene.anims.exists(anim)) return;
    const fx = this.scene.add.sprite(x, y, key, 0).setDepth(7).setFlipX(this.facing < 0).setScale(Math.max(0.6, scale));
    fx.play(anim).once("animationcomplete", () => fx.destroy());
  }

  private hitBox(reach: number, dmg: number, kb: number, quiet = false) {
    const rect = new Phaser.Geom.Rectangle(this.facing > 0 ? this.x : this.x - reach, this.y - 104, reach, 92);
    if (!quiet) this.scene.cameras.main.shake(70, 0.004);
    this.emit("melee", rect, dmg, this.facing, kb);
    return rect;
  }

  takeHit(dmg: number, dir: number, kb = 260) {
    if (this.action === "transform") this.tier = this.nextTier;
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
    const fall = this.prefix + ":death";
    if (this.scene.anims.exists(fall)) this.play(fall);
    else this.anims.stop();
    this.tier = 0;
    this.scene.tweens.add({ targets: this, alpha: 0, delay: 1100, duration: 450 });
  }
  respawn(x: number, y: number, hp: number) {
    this.power.restore();
    this.power.hp = hp;
    this.stun = 0;
    this.tier = 0;
    this.action = "";
    this.setAlpha(1).setPosition(x, y).setVelocity(0, 0);
    this.play(this.prefix + ":idle");
  }

  // ---- transformações em sequência (formGate.ts)
  get formTier(): Tier {
    return this.tier;
  }
  get transforming(): boolean {
    return this.action === "transform";
  }
  readonly chargeUpgrade = true;
  upgrade(): boolean {
    const b = this.body as Phaser.Physics.Arcade.Body;
    if (this.tier !== 1 || this.action || this.stun > 0 || !(b.blocked.down || b.touching.down)) return false;
    return this.transform("G");
  }

  private transform(key: "K" | "G") {
    const to = swordTarget(this.tier, key) as Tier;
    this.charging = false;
    this.action = "transform";
    this.nextTier = to;
    // Subindo: a folha de transformação da forma nova. Voltando: a da forma atual ao contrário.
    const anim = to > this.tier ? `${this.prefixOf(to)}:transform` : `${this.prefix}:revert`;
    this.setVelocityX(0);
    if (this.scene.anims.exists(anim)) this.play(anim);
    else {
      this.tier = to;
      this.action = "";
    }
    if (to > 0) this.emit("hint", this.spec.forms[to]?.label + "!");
    return true;
  }

  private special(): boolean {
    const s = this.formDef.special;
    if (this.energy < s.cost) {
      this.emit("no-ki");
      this.emit("hint", `${s.label} precisa de ${s.cost} de energia: segure C`);
      return false;
    }
    this.power.spendKi(s.cost);
    this.charging = false;
    this.action = "special";
    this.setVelocityX(0).play(this.prefix + ":special");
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
    if (this.action === "strike" && this.strikeLanded && c.pressed("shoot") && this.special()) return;
    if (this.action) {
      if (this.action === "strike") steerDuringAttack(this, c, ...this.formDef.speed);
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
      this.m1Step = c.comboStep(p);
      this.action = "strike";
      this.strikeLanded = false;
      this.charging = false;
      this.setVelocityX(0).play(`${p}:${M1_STEPS[this.m1Step] ?? "m1a"}`);
      return;
    }
    if (c.pressed("shoot") && ground && this.special()) return;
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
      this.play(p + ":charge-end");
    }
    if (ground && !dir && !c.down("jump") && this.anims.isPlaying && this.anims.currentAnim?.key === p + ":charge-end") return;
    const [walk, run] = this.formDef.speed;
    this.setVelocityX(dir * (c.down("run") ? run : walk));
    if (ground && c.down("jump")) this.setVelocityY(-660);
    const key = p + ":" + (!ground ? (b.velocity.y < 0 ? "jump" : "fall") : dir ? (c.down("run") ? "run" : "walk") : "idle");
    if (this.anims.currentAnim?.key !== key || (ground && !this.anims.isPlaying)) this.play(key);
  }
}

/** Tanjiro: Respiração da Água, K = Hinokami Kagura, G = demônio. */
export class Tanjiro extends SwordFighter {
  constructor(scene: Phaser.Scene, x: number, y: number, controls: Controls) {
    super(scene, x, y, controls, "tanjiro");
  }
  static override createAnimations(scene: Phaser.Scene) {
    SwordFighter.createAnimations(scene, "tanjiro");
  }
}

/** Ichigo: Zangetsu (Shikai), K = Bankai, G = máscara Hollow. */
export class Ichigo extends SwordFighter {
  constructor(scene: Phaser.Scene, x: number, y: number, controls: Controls) {
    super(scene, x, y, controls, "ichigo");
  }
  static override createAnimations(scene: Phaser.Scene) {
    SwordFighter.createAnimations(scene, "ichigo");
  }
}
