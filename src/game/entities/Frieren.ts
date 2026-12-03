import * as Phaser from "phaser";
import { PowerState } from "../forms";
import type { Controls } from "../input";
import { SCALE } from "./Player";

export class Frieren extends Phaser.Physics.Arcade.Sprite {
  readonly character = "frieren";
  readonly power = new PowerState();
  form: "staff" | "normal" = "normal";
  facing: -1 | 1 = 1;
  private action = "";
  private stun = 0;
  private follow = false;
  get hp() {
    return this.power.hp;
  }
  get energy() {
    return this.power.ki;
  }

  static createAnimations(scene: Phaser.Scene) {
    const make = (key: string, texture: string, frames: number[], fps: number, repeat = 0) => {
      if (!scene.anims.exists(key))
        scene.anims.create({
          key,
          frames: frames.map((frame) => ({ key: texture, frame })),
          frameRate: fps,
          repeat,
        });
    };
    const all = [0, 1, 2, 3, 4, 5, 6, 7];
    for (const p of ["frieren", "staff"]) {
      make(p + ":walk", p + "_walk", p === "staff" ? all.slice(0, 7) : all, 10, -1);
      make(p + ":run", p + "_run", all, 14, -1);
      make(p + ":jump", p + "_air", [2, 3, 4], 11);
      make(p + ":fall", p + "_air", [5, 6], 9);
    }
    make("frieren:idle", "frieren_idle", all, 6, -1);
    make("staff:idle", "staff_walk", [0], 1, -1);
    make("frieren:cast", "frieren_cast", all, 18);
    make("staff:cast", "summon", [9, 8, 7, 6, 5, 6, 7, 9], 18);
    make("frieren:charge", "frieren_mana", all, 8, -1);
    make("staff:charge", "staff_mana", all, 8, -1);
    make("frieren:summon", "summon", [...all, 8, 9], 10);
    make("frieren:revert", "summon", [9, 8, ...all.slice().reverse()], 13);
  }
  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private controls: Controls,
  ) {
    super(scene, x, y, "frieren_idle", 0);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setScale(SCALE)
      .setOrigin(0.5, 280 / 300)
      .setCollideWorldBounds(true);
    (this.body as Phaser.Physics.Arcade.Body).setSize(55, 180, false).setOffset(100.5, 100);
    // The taller mana frames leave room for the aura above the same body.
    this.on(Phaser.Animations.Events.ANIMATION_START, () => {
      const feet = this.frame.height === 512 ? 460 : 280;
      this.setOrigin(0.5, feet / this.frame.height);
      (this.body as Phaser.Physics.Arcade.Body).setOffset(100.5, feet - 180);
    });
    this.power.restore();
    this.on("animationupdate", (_: unknown, f: Phaser.Animations.AnimationFrame) => {
      if (f.index !== 5) return;
      if (this.action === "spell") {
        this.power.spendKi(20);
        this.emit(
          "fire",
          this.x + this.facing * 32,
          this.y - (this.form === "staff" ? 85 : 59),
          this.facing,
          this.form === "staff" ? 1.45 : 1,
          "magic",
        );
      } else if (this.action === "strike") {
        const reach = this.follow ? 96 : 70;
        const rect = new Phaser.Geom.Rectangle(
          this.facing > 0 ? this.x : this.x - reach,
          this.y - 100,
          reach,
          84,
        );
        const fx = scene.add
          .image(rect.centerX, rect.centerY, "ki_ball_magic")
          .setDepth(7)
          .setFlipX(this.facing < 0);
        scene.tweens.add({
          targets: fx,
          alpha: 0,
          scale: 1.6,
          duration: 200,
          onComplete: () => fx.destroy(),
        });
        this.emit("melee", rect, this.follow ? 10 : 6, this.facing, this.follow ? 300 : 65);
      }
    });
    this.on("animationcomplete", () => {
      if (this.action === "transform") this.form = this.form === "staff" ? "normal" : "staff";
      this.action = "";
    });
  }
  takeHit(dmg: number, dir: number, kb = 260) {
    this.action = "";
    this.anims.stop();
    this.stun = 260;
    this.setVelocity(dir * kb, -180).setTintFill(0xffffff);
    this.scene.time.delayedCall(80, () => this.clearTint());
    return this.power.damage(dmg);
  }
  die() {
    this.power.hp = 0;
    this.action = "";
    this.setVelocityX(0);
    if (this.form === "staff") this.play("frieren:revert");
    else this.anims.stop();
    this.form = "normal";
    this.scene.tweens.add({ targets: this, alpha: 0, delay: 800, duration: 450 });
  }
  respawn(x: number, y: number, hp: number) {
    this.power.restore();
    this.power.hp = hp;
    this.stun = 0;
    this.setAlpha(1).setPosition(x, y).setVelocity(0, 0);
  }
  override update(delta: number) {
    if (!this.hp) return;
    const c = this.controls,
      b = this.body as Phaser.Physics.Arcade.Body;
    const ground = b.blocked.down || b.touching.down;
    if (c.pressed("restore")) this.power.restore();
    if (this.stun > 0) {
      this.stun -= delta;
      return;
    }
    if (this.action) return;
    const p = this.form === "staff" ? "staff" : "frieren";
    const dir = Number(c.down("right")) - Number(c.down("left"));
    if (dir) this.facing = dir < 0 ? -1 : 1;
    this.setFlipX(this.facing < 0);
    if (ground && c.pressed("kaioken")) {
      this.action = "transform";
      this.setVelocityX(0).play(this.form === "staff" ? "frieren:revert" : "frieren:summon");
      return;
    }
    if (c.pressed("punch")) {
      this.follow = c.nextHit(this.form);
      this.action = "strike";
    } else if (c.pressed("shoot")) {
      if (this.energy >= 20) this.action = "spell";
      else {
        this.emit("no-ki");
        this.emit("hint", "Carregue mana para lançar magia");
      }
    }
    if (this.action) {
      this.setVelocityX(0).play(p + ":cast");
      return;
    }
    if (ground && c.down("charge")) {
      this.power.charge(delta);
      this.setVelocityX(0).play(p + ":charge", true);
      return;
    }
    this.setVelocityX(dir * (c.down("run") ? 320 : 160));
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
