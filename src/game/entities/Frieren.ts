import { guardStance, steerDuringAttack } from "../guard";
import type { Tier } from "../transformRules";
import * as Phaser from "phaser";
import { PowerState } from "../forms";
import type { Controls } from "../input";
import { SCALE } from "./Player";
import {
  FRIEREN_CHARGE,
  FRIEREN_SLEEP_FRAMES,
  FRIEREN_WAKE_FRAMES,
  chargeReleaseFrame,
  staffSummonCost,
  type FrierenForm,
} from "../frierenAnimationRules";

/** sleepy = base (sonolenta), awake = K (desperta, a antiga base), staff = G (cajado). */
export type { FrierenForm };

/** Prefixo das animações de cada forma. A desperta mantém as chaves antigas "frieren:*". */
const PREFIX: Record<FrierenForm, string> = { sleepy: "sleepy", awake: "frieren", staff: "staff" };

/** Recortes novos: public/fighters-v2/frieren/<pasta>/<nome>.webp, 4 quadros 256x300, pés em 280. */
export const FRIEREN_STRIPS = [
  "sleepy/idle",
  "sleepy/walk",
  "sleepy/run",
  "sleepy/air",
  "sleepy/m1a",
  "sleepy/m1b",
  "sleepy/cast",
  "sleepy/mana",
  "awake/m1a",
  "awake/m1b",
  "awake/wake",
  "staff/idle",
  "staff/m1a",
  "staff/m1b",
  "staff/cast",
  "staff/hold",
  "staff/mana",
  // Queda ao morrer, uma por forma.
  "sleepy/death",
  "awake/death",
  "staff/death",
] as const;
export const frierenStripKey = (path: string) => "frieren_" + path.replace("/", "_");

/**
 * Quadro (índice do Phaser, começa em 1) em que cada golpe acerta, conforme a arte:
 * M1 = dois golpes alternados (a, b); Q = magia, com o custo de mana gasto no mesmo quadro do disparo.
 */
const STRIKE: Record<
  FrierenForm,
  { hit: [number, number]; reach: [number, number]; dmg: [number, number]; kb: [number, number] }
> = {
  sleepy: { hit: [3, 3], reach: [64, 86], dmg: [5, 9], kb: [60, 260] },
  awake: { hit: [3, 3], reach: [70, 96], dmg: [6, 10], kb: [65, 300] },
  staff: { hit: [3, 4], reach: [96, 118], dmg: [8, 12], kb: [80, 340] },
};
const SPELL: Record<
  FrierenForm,
  { hit: number; cost: number; size: number; kind: string; dx: number; dy: number }
> = {
  sleepy: { hit: 3, cost: 15, size: 0.85, kind: "magic", dx: 34, dy: 58 },
  awake: { hit: 5, cost: 20, size: 1, kind: "magic", dx: 32, dy: 59 },
  // Zoltraak: o feixe sai da ponta do cajado no último quadro.
  staff: { hit: 4, cost: 30, size: 1.5, kind: "zoltraak", dx: 40, dy: 58 },
};

export class Frieren extends Phaser.Physics.Arcade.Sprite {
  readonly character = "frieren";
  readonly power = new PowerState();
  form: FrierenForm = "sleepy";
  facing: -1 | 1 = 1;
  private action: "" | "strike" | "spell" | "transform" = "";
  /** Forma de destino da transformação em andamento; forma de onde o cajado foi invocado. */
  private nextForm: FrierenForm = "staff";
  private baseForm: Exclude<FrierenForm, "staff"> = "sleepy";
  private charging = false;
  /** Invocação do cajado já paga nesta ativação (vale até guardar o cajado ou morrer). */
  private staffPaid = false;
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
    const four = [0, 1, 2, 3];
    const strip = frierenStripKey;

    // Sonolenta (base): só recortes novos.
    make("sleepy:idle", strip("sleepy/idle"), four, 4, -1);
    make("sleepy:walk", strip("sleepy/walk"), four, 7, -1);
    make("sleepy:run", strip("sleepy/run"), four, 10, -1);
    make("sleepy:jump", strip("sleepy/air"), [0, 1], 10);
    make("sleepy:fall", strip("sleepy/air"), [2, 3], 6);
    make("sleepy:m1a", strip("sleepy/m1a"), four, 12);
    make("sleepy:m1b", strip("sleepy/m1b"), four, 12);
    make("sleepy:cast", strip("sleepy/cast"), four, 10);
    make("sleepy:charge-start", strip("sleepy/mana"), FRIEREN_CHARGE.sleepy.start, 10);
    make("sleepy:charge", strip("sleepy/mana"), FRIEREN_CHARGE.sleepy.loop, 6, -1);
    make("sleepy:charge-end", strip("sleepy/mana"), FRIEREN_CHARGE.sleepy.end, 12);

    // Desperta (K): movimentos, Q e mana da antiga base + M1 novo.
    make("frieren:walk", "frieren_walk", all, 10, -1);
    make("frieren:run", "frieren_run", all, 14, -1);
    make("frieren:jump", "frieren_air", [2, 3, 4], 11);
    make("frieren:fall", "frieren_air", [5, 6], 9);
    make("frieren:idle", "frieren_idle", all, 6, -1);
    make("frieren:m1a", strip("awake/m1a"), four, 12);
    make("frieren:m1b", strip("awake/m1b"), four, 12);
    make("frieren:cast", "frieren_cast", all, 18);
    make("frieren:charge-start", "frieren_mana", FRIEREN_CHARGE.awake.start, 12);
    make("frieren:charge", "frieren_hold", FRIEREN_CHARGE.awake.loop, 10, -1);
    make("frieren:charge-end", "frieren_mana", FRIEREN_CHARGE.awake.end, 12);

    // Cajado (G): movimentos existentes + M1, Zoltraak e manutenção da carga novos.
    make("staff:walk", "staff_walk", all.slice(0, 7), 10, -1);
    make("staff:run", "staff_run", all, 14, -1);
    make("staff:jump", "staff_air", [2, 3, 4], 11);
    make("staff:fall", "staff_air", [5, 6], 9);
    // Cajado parado: 8 quadros em loop (respiração, cabelo e brilho da gema).
    make("staff:idle", strip("staff/idle"), [0, 1, 2, 3, 4, 5, 6, 7], 7, -1);
    // Mortes: sonolenta, desperta e com cajado, cada uma com a sua queda.
    make("sleepy:death", strip("sleepy/death"), four, 6);
    make("frieren:death", strip("awake/death"), four, 6);
    make("staff:death", strip("staff/death"), four, 6);
    make("staff:m1a", strip("staff/m1a"), four, 12);
    make("staff:m1b", strip("staff/m1b"), four, 11);
    make("staff:cast", strip("staff/cast"), four, 9);
    make("staff:charge-start", strip("staff/mana"), FRIEREN_CHARGE.staff.start, 10);
    make("staff:charge", strip("staff/hold"), FRIEREN_CHARGE.staff.loop, 8, -1);
    make("staff:charge-end", strip("staff/mana"), FRIEREN_CHARGE.staff.end, 12);

    // K: folha awake/wake (sonolenta → desperta) e o reverso para voltar a ter sono.
    make("frieren:wake", strip("awake/wake"), FRIEREN_WAKE_FRAMES, 8);
    make("frieren:doze", strip("awake/wake"), FRIEREN_SLEEP_FRAMES, 8);

    // Transformação original do cajado.
    make("frieren:summon", "summon", [...all, 8, 9], 10);
    make("frieren:revert", "summon", [9, 8, ...all.slice().reverse()], 13);
  }
  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private controls: Controls,
  ) {
    super(scene, x, y, frierenStripKey("sleepy/idle"), 0);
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
      if (this.action === "spell") {
        const s = SPELL[this.form];
        if (f.index !== s.hit) return;
        this.power.spendKi(s.cost);
        this.emit("fire", this.x + this.facing * s.dx, this.y - s.dy, this.facing, s.size, s.kind);
      } else if (this.action === "strike") {
        const s = STRIKE[this.form];
        const i = this.follow ? 1 : 0;
        if (f.index !== s.hit[i]) return;
        const reach = s.reach[i];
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
        this.emit("melee", rect, s.dmg[i], this.facing, s.kb[i]);
      }
    });
    this.on("animationcomplete", (anim: Phaser.Animations.Animation) => {
      if (this.action === "transform") {
        this.form = this.nextForm;
        // Guardou o cajado: a próxima invocação volta a custar mana.
        if (anim.key === "frieren:revert") this.staffPaid = false;
      }
      this.action = "";
    });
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
    // Cai com a arte da forma em que estava.
    this.play(
      this.form === "staff"
        ? "staff:death"
        : this.form === "awake"
          ? "frieren:death"
          : "sleepy:death",
    );
    // A morte sempre devolve a Frieren à base sonolenta.
    this.form = "sleepy";
    this.baseForm = "sleepy";
    this.staffPaid = false;
    this.scene.tweens.add({ targets: this, alpha: 0, delay: 1100, duration: 450 });
  }
  respawn(x: number, y: number, hp: number) {
    this.power.restore();
    this.power.hp = hp;
    this.stun = 0;
    this.form = "sleepy";
    this.baseForm = "sleepy";
    this.setAlpha(1).setPosition(x, y).setVelocity(0, 0);
    this.play("sleepy:idle");
  }
  /** G: invoca / guarda o cajado. false = sem mana. */
  private toggleStaff(): boolean {
    const cost = staffSummonCost(this.form, this.staffPaid);
    if (this.energy < cost) {
      this.emit("no-ki");
      this.emit("hint", `Precisa de ${cost} de mana para invocar o cajado`);
      return false;
    }
    this.charging = false;
    this.action = "transform";
    if (this.form === "staff") {
      this.nextForm = this.baseForm;
      this.setVelocityX(0).play("frieren:revert");
    } else {
      if (cost) this.power.spendKi(cost);
      this.staffPaid = true;
      this.baseForm = this.form;
      this.nextForm = "staff";
      this.setVelocityX(0).play("frieren:summon");
    }
    return true;
  }

  // ---- transformações em sequência (formGate.ts): K = desperta, G = cajado
  get formTier(): Tier {
    return this.form === "staff" ? 2 : this.form === "awake" ? 1 : 0;
  }
  get transforming(): boolean {
    return this.action === "transform";
  }
  readonly chargeUpgrade = true;
  upgrade(): boolean {
    const b = this.body as Phaser.Physics.Arcade.Body;
    if (this.form !== "awake" || this.action || this.stun > 0 || !(b.blocked.down || b.touching.down)) return false;
    return this.toggleStaff();
  }

  /** K: alterna sonolenta ↔ desperta com uma transição curta (bocejo ↔ postura desperta). */
  private toggleAwake() {
    const waking = this.form === "sleepy";
    this.charging = false;
    this.action = "transform";
    this.nextForm = waking ? "awake" : "sleepy";
    this.setVelocityX(0).play(waking ? "frieren:wake" : "frieren:doze");
    this.emit("hint", waking ? "Frieren despertou!" : "Frieren ficou com sono...");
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
    if (this.action) {
      if (this.action === "strike") steerDuringAttack(this, c, 160, 320);
      return;
    }
    if (this.wantGuard && ground) {
      this.charging = false;
      this.guardUp = true;
      guardStance(this, c, PREFIX[this.form] + ":idle");
      return;
    }
    const dir = Number(c.down("right")) - Number(c.down("left"));
    if (dir) this.facing = dir < 0 ? -1 : 1;
    this.setFlipX(this.facing < 0);
    // G: invoca / guarda o cajado com a transformação original.
    // Invocar custa mana uma vez por ativação (repetir após ser interrompida não cobra de novo); guardar é grátis.
    if (ground && c.pressed("ssj") && this.toggleStaff()) return;
    // K: desperta / volta a ter sono (no chão, fora do cajado).
    if (ground && c.pressed("kaioken") && this.form !== "staff") {
      this.toggleAwake();
      return;
    }
    const p = PREFIX[this.form];
    if (c.pressed("punch")) {
      this.follow = c.nextHit(this.form);
      this.action = "strike";
      this.charging = false;
      this.setVelocityX(0).play(p + (this.follow ? ":m1b" : ":m1a"));
      return;
    }
    if (c.pressed("shoot")) {
      if (this.energy >= SPELL[this.form].cost) {
        this.action = "spell";
        this.charging = false;
        this.setVelocityX(0).play(p + ":cast");
        return;
      }
      this.emit("no-ki");
      this.emit(
        "hint",
        this.form === "staff"
          ? "Mana insuficiente para o Zoltraak"
          : "Carregue mana para lançar magia",
      );
    }
    // C: início → manutenção em loop → saída ao soltar, em cada forma.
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
      // Soltou durante o início: a saída começa do tamanho de aura em que o início parou.
      const early = this.anims.currentAnim?.key === p + ":charge-start";
      const startFrame = chargeReleaseFrame(this.form, early, this.anims.currentFrame?.index ?? 1);
      this.play({ key: p + ":charge-end", startFrame });
    }
    if (
      ground &&
      !dir &&
      !c.down("jump") &&
      this.anims.isPlaying &&
      this.anims.currentAnim?.key === p + ":charge-end"
    )
      return;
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
