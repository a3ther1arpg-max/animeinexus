import * as Phaser from "phaser";
import {
  SHADOWS,
  SUNG_FEET_Y,
  SUNG_SCALE,
  shadowKey,
  type ShadowIntent,
  type ShadowKind,
  type ShadowStats,
} from "../sungRules";

type State = "spawn" | "live" | "attack" | "dying";

/**
 * Sombra invocada pelo Sung: sai da poça, luta sozinha (a cena decide com shadowThink) e se desfaz
 * ao morrer ou quando a energia do Sung acaba. Pode apanhar: serve de escudo para ele.
 */
export class Shadow extends Phaser.Physics.Arcade.Sprite {
  readonly stats: ShadowStats;
  hp: number;
  readonly maxHp: number;
  facing: -1 | 1;
  private phase: State = "spawn";
  private cooldown = 0;
  private stun = 0;
  private attack = -1;
  private struck = false;
  private bar: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    readonly kind: ShadowKind,
    /** Lugar na fila atrás do Sung. */
    readonly slot: number,
    /** Id da sombra na rede (único por dono). */
    readonly sid: string,
    facing: -1 | 1,
  ) {
    super(scene, x, y, shadowKey(kind, "spawn"), 0);
    this.stats = SHADOWS[kind];
    this.hp = this.maxHp = this.stats.hp;
    this.facing = facing;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setScale(SUNG_SCALE)
      .setOrigin(0.5, SUNG_FEET_Y / 300)
      .setDepth(4.4)
      .setFlipX(facing < 0)
      .setCollideWorldBounds(true);
    const { w, h } = this.stats.body;
    (this.body as Phaser.Physics.Arcade.Body).setSize(w, h, false).setDragX(600);
    this.fitBody();
    this.bar = scene.add.graphics().setDepth(6);
    this.playIf("spawn");
    this.on("animationupdate", (_: unknown, f: Phaser.Animations.AnimationFrame) => this.onFrame(f.index));
    this.on("animationcomplete", () => {
      if (this.phase === "dying") {
        this.destroy();
        return;
      }
      if (this.phase === "spawn" || this.phase === "attack") {
        this.phase = "live";
        this.playIf("idle");
      }
    });
  }

  /** Viva e já fora da poça (pode bater e apanhar). */
  get alive(): boolean {
    return this.active && this.phase !== "dying";
  }
  get fighting(): boolean {
    return this.active && (this.phase === "live" || this.phase === "attack");
  }

  override destroy(fromScene?: boolean): void {
    this.bar?.destroy();
    super.destroy(fromScene);
  }

  bounds(): Phaser.Geom.Rectangle {
    const b = this.body as Phaser.Physics.Arcade.Body | null;
    if (!b) return new Phaser.Geom.Rectangle(this.x, this.y, 0, 0);
    return new Phaser.Geom.Rectangle(b.x, b.y, b.width, b.height);
  }

  /** Apanhou. As grandes (Igris, Beru) quase não são empurradas nem param de atacar. */
  hit(dmg: number, dir: number, knockback = 260): void {
    if (!this.fighting) return;
    this.hp = Math.max(0, this.hp - dmg);
    const k = this.stats.knockback;
    this.setVelocity(dir * knockback * k, -140 * k);
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(70, () => this.active && this.clearTint());
    if (k >= 1) {
      this.stun = 220;
      if (this.phase === "attack") {
        this.phase = "live";
        this.playIf("idle");
      }
    }
    if (this.hp <= 0) this.vanish();
  }

  /** Desfaz a sombra (morreu, foi dispensada ou a energia acabou). */
  vanish(): void {
    if (this.phase === "dying" || !this.active) return;
    this.phase = "dying";
    this.setVelocityX(0);
    this.bar.clear();
    if (!this.playIf("death")) this.destroy();
  }

  /** Volta para perto do dono (caiu do mapa ou ficou longe demais). */
  warp(x: number, y: number): void {
    (this.body as Phaser.Physics.Arcade.Body).reset(x, y);
  }

  /** Aplica a decisão da IA neste quadro. */
  step(delta: number, intent: ShadowIntent): void {
    this.cooldown = Math.max(0, this.cooldown - delta);
    this.fitBody();
    this.drawBar();
    if (this.phase !== "live") {
      if (this.phase !== "attack") this.setVelocityX(0);
      return;
    }
    if (this.stun > 0) {
      this.stun -= delta;
      return;
    }
    const b = this.body as Phaser.Physics.Arcade.Body;
    if (intent.attack >= 0 && this.cooldown <= 0) {
      const atk = this.stats.attacks[intent.attack]!;
      this.face(intent.face);
      this.phase = "attack";
      this.attack = intent.attack;
      this.struck = false;
      this.cooldown = this.stats.cooldownMs;
      this.setVelocityX(atk.lunge ? this.facing * atk.lunge : 0);
      if (atk.lunge) b.setVelocityY(-320);
      if (!this.playIf(atk.anim)) this.phase = "live";
      return;
    }
    const speed = this.stats.speed * (intent.hurry ? 1.6 : 1);
    this.setVelocityX(intent.move * speed);
    this.face(intent.move || intent.face);
    const ground = b.blocked.down || b.touching.down;
    if (intent.jump && ground) b.setVelocityY(-this.stats.jump);
    if (intent.drop && ground) {
      this.setData("dropUntil", this.scene.time.now + 260);
      b.setVelocityY(Math.max(b.velocity.y, 120));
    }
    const anim = intent.move ? this.stats.move : "idle";
    if (this.anims.currentAnim?.key !== `shadow_${this.kind}:${anim}`) this.playIf(anim);
  }

  /** Pronta para golpear (para a IA). */
  get ready(): boolean {
    return this.cooldown <= 0;
  }

  private onFrame(index: number) {
    if (this.phase !== "attack" || this.struck) return;
    const atk = this.stats.attacks[this.attack];
    if (!atk || index !== atk.hit) return;
    this.struck = true;
    const h = this.stats.body.h * SUNG_SCALE;
    const rect = new Phaser.Geom.Rectangle(
      this.facing > 0 ? this.x - 10 : this.x - atk.reach + 10,
      this.y - h * 0.85,
      atk.reach,
      h * 0.8,
    );
    if (atk.lunge) this.setVelocityX(this.facing * atk.lunge * 0.3);
    this.emit("melee", rect, atk.dmg, this.facing, atk.kb);
  }

  private face(dir: number) {
    if (!dir) return;
    this.facing = dir < 0 ? -1 : 1;
    this.setFlipX(this.facing < 0);
  }

  /** Corpo centrado nos pés mesmo nas tiras mais largas (golpe de espada do Igris). */
  private fitBody() {
    const b = this.body as Phaser.Physics.Arcade.Body | null;
    if (!b) return;
    const { w, h } = this.stats.body;
    b.setOffset(this.frame.width / 2 - w / 2, SUNG_FEET_Y - h);
  }

  private drawBar() {
    const g = this.bar.clear();
    if (this.hp >= this.maxHp || !this.fighting) return;
    const top = this.y - this.stats.body.h * SUNG_SCALE - 12;
    g.fillStyle(0x000000, 0.6).fillRect(this.x - 20, top, 40, 5);
    g.fillStyle(0xa86bff).fillRect(this.x - 19, top + 1, 38 * (this.hp / this.maxHp), 3);
  }

  private playIf(anim: string): boolean {
    const key = `shadow_${this.kind}:${anim}`;
    if (!this.scene.anims.exists(key)) return false;
    this.play(key);
    return true;
  }
}
