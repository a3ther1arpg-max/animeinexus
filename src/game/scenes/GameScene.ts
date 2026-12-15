import * as Phaser from 'phaser';
import { FORM_SHEETS } from '../sheets';
import { GAME_ASSETS } from '../assets';
import { FIGHTER_STRIPS, SCREEN_IMAGES } from '../fighterAssets';
import type { FormId } from '../forms';
import { FORM_IDS, FORM_LABEL, KI_BALL_DAMAGE, RESPAWN_FALL_DAMAGE, attackDamage } from '../forms';
import { GOKU_M1_SHEETS, Player, SCALE } from '../entities/Player';
import { FRIEREN_FX, FRIEREN_STRIPS, Frieren, frierenFxKey, frierenStripKey } from '../entities/Frieren';
import { Ichigo, SwordFighter, Tanjiro } from '../entities/SwordFighter';
import { swordKey, swordSheets } from '../swordRules';
import { sheetCell } from '../gptSheetWidths';
import { Luffy } from '../entities/Luffy';
import { Jotaro } from '../entities/Jotaro';
import { Itadori, type MeleeOpts } from '../entities/Itadori';
import { Sung } from '../entities/Sung';
import { Shadow } from '../entities/Shadow';
import { SHADOWS, SHADOW_REVENGE_MS, SHADOW_TELEPORT, SUNG_FEET_Y, SUNG_SCALE, SUNG_SHEETS, pickShadowTarget, shadowDrain, shadowThink, sungKey, type ShadowFoe, type ShadowKind } from '../sungRules';
import { DIVERGENT, DOMAIN, ITADORI_IMAGES, ITADORI_SHEETS, SLASH, divergentExtra, domainBackdrop, domainSlots, inDomainRange, itadoriFxKey, itadoriKey, slashTtlMs } from '../itadoriRules';
import { COMBO_GAP_MS, ENERGY_ON_HIT, hitstopMs, outgoingDamage } from '../balance';
import { TRAINING_DEFAULTS, applyPatch, fromPct, type TrainingCommand, type TrainingSettings } from '../training';
import { FreezeState, JOTARO_DEATH_PATHS, JOTARO_STRIP_PATHS, THE_WORLD, jotaroStripKey } from '../jotaroRules';
import { MATCH_DEATH_LIMIT, remainingLives } from '../combatRules';
import { AirJumps, AIR_JUMP_SPEED, TIRED_TINT, tiredVx } from '../airJumps';
import { BotBrain, BotControls } from '../ai';
import { GUARD, Guard, blocksFrom } from '../guard';
import { Dodge, dodgeLook } from '../dodge';
import { FormGate } from '../formGate';
import { energyBlink, isFull } from '../transformRules';
import { pickHost, survivors, type RosterEntry } from '../lobby';
import { NARUTO_M1_SHEETS, Naruto } from '../entities/Naruto';
import { OVERRIDE_ANCHOR, SPRITE_OVERRIDES, stripFrameWidth } from '../spriteOverrides';
import { LUFFY_GRAB, luffyGrabBox } from '../luffyAnimationRules';
import { KeyboardControls, type Controls } from '../input';
import { Hud } from '../ui/Hud';
import type { CharacterId, NetMsg, PartyGame, PartyLink, Peer } from '../net';
import { spriteSizeCorrection, worldBoundsCollision } from '../spriteGeometry';
import { ARENA_H, ARENA_W, DEFAULT_GRAVITY, findMap, mainFloor, mapImage, resolveMap, spawnLayout, type MapDef } from '../maps';
import { cachedImage, rememberImage, type AssetEntry } from '../assetCache';

export interface GameConfig {
  mode: 'single' | 'multi';
  character: CharacterId;
  /** Partida online: sala + lista de lutadores (jogadores e bots). */
  party?: PartyGame;
  /** Id do mapa (src/game/maps.ts). Online vale o do anfitrião; no treino, vazio = campo de treino. */
  map?: string;
}

type Fighter = Player | Naruto | Luffy | Frieren | Jotaro | Itadori | Sung | SwordFighter;
interface Target {
  hp: number;
  bounds(): Phaser.Geom.Rectangle;
  hit(dmg: number, dir: number, knockback?: number): void;
}

/** Monta o lutador de qualquer personagem (jogador ou bot). */
function makeFighter(scene: Phaser.Scene, ch: CharacterId, x: number, y: number, controls: Controls): Fighter {
  const C = ch === 'tanjiro' ? Tanjiro : ch === 'ichigo' ? Ichigo : ch === 'sung' ? Sung : ch === 'itadori' ? Itadori : ch === 'jotaro' ? Jotaro : ch === 'frieren' ? Frieren : ch === 'naruto' ? Naruto : ch === 'luffy' ? Luffy : Player;
  return new C(scene, x, y, controls);
}
/** Textura inicial de um lutador visto pela rede (até chegar o primeiro estado). */
function idleTexture(ch: CharacterId): string {
  if (ch === 'tanjiro') return swordKey('tanjiro', 'base', 'idle');
  if (ch === 'ichigo') return swordKey('ichigo', 'shikai', 'idle');
  return ch === 'sung' ? sungKey('base', 'idle') : ch === 'frieren' ? frierenStripKey('sleepy/idle') : ch === 'jotaro' ? jotaroStripKey('base', 'idle') : ch === 'itadori' ? itadoriKey('base', 'idle') : ch === 'naruto' ? 'naruto_idle' : ch === 'luffy' ? 'luffy_idle' : 'movement_walk';
}
/** Escudo de hexágonos da Frieren ligado (defende de todos os lados). */
function hasBarrier(f: Fighter): boolean {
  return f instanceof Frieren && f.barrier;
}
/** O escudo segura este golpe? O normal só pela frente; o de hexágonos, de qualquer lado. */
function guardBlocks(f: Fighter, dir: number): boolean {
  return f.guardUp && (hasBarrier(f) || blocksFrom(f.facing, dir));
}
/** Retângulo de corpo de um lutador (pés no y). */
function fighterBounds(x: number, y: number): Phaser.Geom.Rectangle {
  const w = 55 * SCALE, h = 180 * SCALE;
  return new Phaser.Geom.Rectangle(x - w / 2, y - h, w, h);
}
/** Nome sobre a cabeça (online). */
function nameTag(scene: Phaser.Scene, text: string, color: string): Phaser.GameObjects.Text {
  return scene.add.text(0, 0, text, { fontFamily: 'monospace', fontSize: '12px', fontStyle: 'bold', color }).setOrigin(0.5, 1).setShadow(1, 1, '#000', 2).setDepth(21);
}
/**
 * Projéteis animados (folhas de efeito): textura, animação, tamanho na tela, velocidade e dano.
 * `origin` 0 = o desenho começa na mão e vai para a frente (feixe do Zoltraak).
 */
/** Raio do Zoltraak: alcance e tempos (cresce, fica aceso, apaga). */
const ZOLTRAAK_BEAM = { circleMs: 290, range: 620, h: 60, growMs: 140, holdMs: 260, fadeMs: 200 };

/** O raio ainda não acertou esse alvo (projétil comum: sempre). */
function beamFresh(ball: Phaser.GameObjects.GameObject, target: unknown): boolean {
  const hit = ball.getData('beam') as Set<unknown> | undefined;
  return !hit || ((ball as Phaser.GameObjects.Sprite).visible && !hit.has(target));
}
/** Projétil comum sempre acerta; o raio que atravessa acerta cada alvo só uma vez. */
function firstBeamHit(ball: Phaser.GameObjects.GameObject, target: unknown): boolean {
  const hit = ball.getData('beam') as Set<unknown> | undefined;
  if (!hit) return true;
  if (!(ball as Phaser.GameObjects.Sprite).visible || hit.has(target)) return false;
  hit.add(target);
  return true;
}

const FX_SHOTS: Record<string, { tex: string; anim: string; w: number; h: number; speed: number; dmg?: number; origin?: number; ttl?: number }> = {
  manabolt: { tex: frierenFxKey('mana-bolt'), anim: 'frieren_fx:mana-bolt', w: 60, h: 44, speed: 760 },
  zoltraak: { tex: frierenFxKey('zoltraak-beam'), anim: 'frieren_fx:zoltraak-beam', w: 250, h: 52, speed: 980, origin: 0 },
  getsuga: { tex: 'ichigo_fx_getsuga', anim: 'ichigo_fx:getsuga', w: 78, h: 128, speed: 640, dmg: 18 },
  'getsuga-black': { tex: 'ichigo_fx_getsuga-black', anim: 'ichigo_fx:getsuga-black', w: 96, h: 124, speed: 700, dmg: 24 },
};

/** Dano de um projétil pelo tipo (igual para jogador e bot). */
function ballDamage(form: string, size: number): number {
  const fx = FX_SHOTS[form];
  if (fx?.dmg) return fx.dmg;
  if (form === 'manabolt') return Math.round(size * 14);
  return form === 'dismantle' ? SLASH.dmg : form === 'magic' ? Math.round(size * 14) : form === 'zoltraak' ? Math.round(size * 16) : form === 'rasenshuriken' ? 24 : attackDamage(KI_BALL_DAMAGE * size, form as FormId);
}

const GROUND_HEIGHT = 90;
const kiBallTexture = (form: string) => `ki_ball_${form}`;
const KI_BALL_SPEED = 720;
const SEND_MS = 50;
/** Cor de quem está com o tempo parado (The World). */
const FROZEN_TINT = 0x9aa8ff;

/** Para/retoma o movimento de um corpo sem apagar a velocidade (o empurrão dos golpes sai na retomada). */
function setBodyFrozen(obj: Phaser.GameObjects.GameObject, frozen: boolean): void {
  const body = obj.body as Phaser.Physics.Arcade.Body | null;
  if (body) body.moves = !frozen;
}

/** Boneco de treino (modo single). */
class Dummy implements Target {
  sprite: Phaser.Physics.Arcade.Sprite;
  hp: number;
  maxHp: number;
  readonly frozen = new FreezeState();
  private bar: Phaser.GameObjects.Graphics;
  constructor(private scene: Phaser.Scene, x: number, y: number, colliders: Phaser.GameObjects.GameObject[], private settings: () => TrainingSettings) {
    this.hp = this.maxHp = settings().dummyHp;
    this.sprite = scene.physics.add.sprite(x, y, 'dummy').setOrigin(0.5, 1).setDepth(4);
    (this.sprite.body as Phaser.Physics.Arcade.Body).setDragX(900);
    this.sprite.setCollideWorldBounds(true);
    for (const c of colliders) scene.physics.add.collider(this.sprite, c);
    this.bar = scene.add.graphics().setDepth(6);
  }
  bounds() {
    return this.sprite.getBounds();
  }
  hit(dmg: number, dir: number, knockback = 260) {
    if (this.hp <= 0) return;
    // Ajustes: "golpe mata na hora".
    if (this.settings().oneHitKill) dmg = Math.max(dmg, this.hp);
    this.hp = Math.max(0, this.hp - dmg);
    this.sprite.setVelocity(dir * knockback, -160);
    this.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(70, () => (this.frozen.active ? this.sprite.setTint(FROZEN_TINT) : this.sprite.clearTint()));
    const t = this.scene.add
      .text(this.sprite.x, this.sprite.y - 120, `-${dmg}`, { fontFamily: 'monospace', fontSize: '20px', color: '#ffdd44', fontStyle: 'bold' })
      .setOrigin(0.5)
      .setShadow(2, 2, '#000', 2)
      .setDepth(20);
    this.scene.tweens.add({ targets: t, y: t.y - 40, alpha: 0, duration: 700, onComplete: () => t.destroy() });
    if (this.hp <= 0) {
      this.scene.events.emit('hint', 'Boneco nocauteado! Ele volta em 1s');
      this.scene.time.delayedCall(1000, () => (this.hp = this.maxHp));
    }
  }
  /** The World: para no lugar; continua levando dano e voa com o último golpe ao retomar. */
  freeze(ms: number) {
    this.frozen.start(ms);
    setBodyFrozen(this.sprite, true);
    this.sprite.setTint(FROZEN_TINT);
  }
  tick(delta: number) {
    if (this.frozen.tick(delta)) {
      setBodyFrozen(this.sprite, false);
      this.sprite.clearTint();
    }
  }
  draw() {
    const { x, y } = this.sprite;
    this.bar.clear().fillStyle(0x000000, 0.6).fillRect(x - 32, y - 118, 64, 8);
    this.bar.fillStyle(this.hp > 30 ? 0x4cd964 : 0xff4444).fillRect(x - 31, y - 117, 62 * (this.hp / this.maxHp), 6);
  }
  /** Ajustes: muda a vida máxima e enche. */
  setMaxHp(hp: number) {
    this.hp = this.maxHp = hp;
  }
  destroy() {
    this.sprite.destroy();
    this.bar.destroy();
  }
}

/** Outro lutador da sala (jogador ou bot de outro aparelho): só desenha o que chega pela rede. */
class Remote implements Target {
  sprite: Phaser.GameObjects.Sprite;
  private tag: Phaser.GameObjects.Text;
  hp = 150;
  maxHp = 150;
  energy = 0;
  maxEn = 100;
  form = 'normal';
  /** Tempo parado do outro jogador (só visual aqui; quem congela de fato é o aparelho dele). */
  readonly frozen = new FreezeState();
  /** Escudo levantado do outro lado (0–1), ou undefined. */
  guard: number | undefined;
  dodging = false;
  private tx = 0;
  private ty = 0;
  constructor(private scene: Phaser.Scene, private link: PartyLink, readonly id: string, readonly ch: CharacterId, readonly name: string, x: number, y: number) {
    this.sprite = scene.add.sprite(x, y, idleTexture(ch), 0).setScale(SCALE).setDepth(4);
    this.sprite.setOrigin(0.5, OVERRIDE_ANCHOR.feetY / OVERRIDE_ANCHOR.h);
    this.tag = nameTag(scene, name, '#ff9b9b');
    this.tx = x;
    this.ty = y;
  }
  destroy() {
    this.sprite.destroy();
    this.tag.destroy();
  }
  apply(m: Extract<NetMsg, { t: 's' }>) {
    this.tx = m.x;
    this.ty = m.y;
    if (this.scene.textures.exists(m.tex)) this.sprite.setTexture(m.tex, m.fr);
    this.sprite.setFlipX(m.flip).setOrigin(m.ox, m.oy);
    this.sprite.setScale(m.scale ?? SCALE * spriteSizeCorrection(m.tex));
    this.hp = m.hp;
    this.maxHp = m.hm ?? 150;
    this.energy = m.en;
    this.maxEn = m.em ?? 100;
    this.form = m.form;
    this.guard = m.gd;
    this.dodging = m.dg === 1;
  }
  step(delta: number) {
    dodgeLook(this.sprite, this.dodging);
    if (this.frozen.tick(delta)) this.sprite.clearTint();
    else if (this.frozen.active && !this.sprite.tintFill) this.sprite.setTint(FROZEN_TINT);
    // Entrou/saiu da Expansão de Domínio (área longe do mapa): pula direto, sem rastro.
    if (Math.abs(this.tx - this.sprite.x) > 1500) this.sprite.setPosition(this.tx, this.ty);
    this.sprite.x += (this.tx - this.sprite.x) * 0.45;
    this.sprite.y += (this.ty - this.sprite.y) * 0.45;
    this.tag.setPosition(this.sprite.x, this.sprite.y - 108).setVisible(this.sprite.visible && this.sprite.alpha > 0.2);
  }
  bounds() {
    return fighterBounds(this.sprite.x, this.sprite.y);
  }
  hit(dmg: number, dir: number, knockback = 260) {
    this.link.send({ t: 'hit', to: this.id, dmg, dir, knockback });
    this.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(70, () => this.sprite.clearTint());
  }
}

/**
 * Bot controlado por IA neste aparelho (só no anfitrião): um lutador de verdade, com os golpes do
 * personagem, que aperta botões pelo BotBrain. Também assume quem sai no meio da partida.
 */
class BotFighter implements Target {
  readonly brain: BotBrain;
  readonly air = new AirJumps();
  readonly guard = new Guard();
  readonly dodge = new Dodge();
  /** The World de alguém: parado no lugar. */
  readonly frozen = new FreezeState();
  /** Quando levou o último golpe (para a IA esquivar no meio do combo). */
  lastHitAt = -1e9;
  ko = false;
  invulnerable = 0;
  held = false;
  /** Quem este bot (Luffy) está segurando no Sino. */
  grabbing: Target | undefined = undefined;
  /** Dentro de um domínio até esta hora (fica preso no domo, não na arena). */
  domainUntil = 0;
  /** Onde estava antes de ser puxado (volta para cá quando o domínio acaba). */
  domainBack: { x: number; y: number } | undefined = undefined;
  private tag: Phaser.GameObjects.Text;
  constructor(readonly scene: Phaser.Scene, readonly id: string, readonly ch: CharacterId, readonly name: string, readonly f: Fighter, readonly controls: BotControls, readonly gate: FormGate) {
    this.brain = new BotBrain(controls);
    this.tag = nameTag(scene, name + ' · ' + this.brain.personality.label, '#ffd27a');
    f.setDepth(4.5);
  }
  get hp() {
    return this.f.hp;
  }
  get sprite() {
    return this.f as Phaser.Physics.Arcade.Sprite;
  }
  bounds() {
    return fighterBounds(this.f.x, this.f.y);
  }
  hit(dmg: number, dir: number, knockback = 260) {
    this.scene.events.emit('bot-hit', this, dmg, dir, knockback);
  }
  syncTag() {
    this.tag.setPosition(this.f.x, this.f.y - 108).setVisible(this.f.visible && this.f.alpha > 0.2);
  }
  destroy() {
    this.tag.destroy();
    this.f.destroy();
  }
}

/** Sombra do Sung de outro aparelho: só desenha o que chega; golpes nela vão para o dono. */
class RemoteShadow implements Target {
  sprite: Phaser.GameObjects.Sprite;
  hp = 1;
  /** Última vez que veio na lista (some se o dono parar de mandar). */
  seen = 0;
  private tx: number;
  private ty: number;
  constructor(private scene: Phaser.Scene, private link: PartyLink, readonly owner: string, readonly sid: string, readonly kind: ShadowKind, x: number, y: number) {
    this.sprite = scene.add.sprite(x, y, `shadow_${kind}_idle`, 0).setScale(SUNG_SCALE).setOrigin(0.5, SUNG_FEET_Y / 300).setDepth(4.4);
    this.tx = x;
    this.ty = y;
  }
  apply(e: Extract<NetMsg, { t: 'sh' }>['l'][number], now: number) {
    const [, , x, y, tex, fr, flip, hp] = e;
    this.tx = x;
    this.ty = y;
    this.hp = hp;
    this.seen = now;
    if (this.scene.textures.exists(tex)) this.sprite.setTexture(tex, fr);
    this.sprite.setFlipX(flip === 1);
  }
  step() {
    this.sprite.x += (this.tx - this.sprite.x) * 0.45;
    this.sprite.y += (this.ty - this.sprite.y) * 0.45;
  }
  bounds() {
    const { w, h } = SHADOWS[this.kind].body;
    return new Phaser.Geom.Rectangle(this.sprite.x - (w * SUNG_SCALE) / 2, this.sprite.y - h * SUNG_SCALE, w * SUNG_SCALE, h * SUNG_SCALE);
  }
  hit(dmg: number, dir: number, knockback = 260) {
    if (this.hp <= 0) return;
    this.link.send({ t: 'hit', to: this.owner, dmg, dir, knockback, sh: this.sid });
    this.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(70, () => this.sprite.active && this.sprite.clearTint());
  }
  destroy() {
    this.sprite.destroy();
  }
}

/** Sombras de um Sung (jogador ou bot deste aparelho) e de quem elas se vingam. */
class Squad {
  shadows: Shadow[] = [];
  revengeId: string | undefined;
  revengeAt = -1e9;
  /** A última lista mandada pela rede tinha sombras (para avisar quando esvaziar). */
  sent = false;
  private nextId = 0;
  constructor(readonly owner: Sung, readonly ownerId: string, readonly enemies: () => Target[], readonly mine: boolean) {}
  newId(): string {
    return (this.nextId++).toString(36);
  }
  get live(): Shadow[] {
    return this.shadows.filter((s) => s.alive);
  }
}

/** Sombra (daqui ou de outro aparelho): não vira alvo da IA dos bots nem das outras sombras. */
const isShadow = (t: Target) => t instanceof Shadow || t instanceof RemoteShadow;
/** Quem dá para agarrar agora (bot esquivando ou transformando escapa). */
function grabbable(t: Target): boolean {
  if (t.hp <= 0) return false;
  if (t instanceof BotFighter) return !t.held && !t.ko && !t.invulnerable && !t.dodge.on && !t.f.transforming;
  return true;
}
/** O alvo mais perto dentro da área do agarrão do Luffy. */
function nearestInGrab(x: number, y: number, facing: number, list: Target[]): Target | undefined {
  const b = luffyGrabBox(x, y, facing);
  const area = new Phaser.Geom.Rectangle(b.x, b.y, b.w, b.h);
  let best: Target | undefined;
  let bestD = Infinity;
  for (const t of list) {
    const r = t.bounds();
    if (!Phaser.Geom.Rectangle.Overlaps(area, r)) continue;
    const d = Math.abs(r.centerX - x);
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}
/** Segura um alvo local (boneco ou bot) parado na frente de quem agarrou, sem escudo. */
function holdLocal(t: Target, x: number, y: number): void {
  if (!(t instanceof Dummy || t instanceof BotFighter)) return;
  if (t instanceof BotFighter) { t.held = true; t.f.guardUp = false; t.f.wantGuard = false; }
  t.sprite.disableBody(false, false);
  t.sprite.setPosition(x, y);
}
function dropLocal(t: Target): void {
  if (!(t instanceof Dummy || t instanceof BotFighter)) return;
  if (t instanceof BotFighter) t.held = false;
  t.sprite.enableBody(true, t.sprite.x, t.sprite.y, true, true);
}

const SINGLE_HINTS: Record<CharacterId, string> = {
  naruto: 'Rasengan/Rasenshuriken · K Sábio · G 1 cauda',
  luffy: 'Bazooka/Gatling/Sino · K Haki · G Gear Second',
  frieren: 'magia (Zoltraak no cajado) · K despertar · G cajado',
  jotaro: 'investida / The World (K) / ORA (G) · K Star Platinum · G Ultimate',
  goku: 'ki (segure) · G SSJ · K Kaioken',
  itadori: 'Punho Divergente / Kokusen (Q de novo no impacto) / Domínio · K Shibuya · S descer',
  sung: 'invocar sombras (Q de novo dispensa) · K Monarca Incompleto · G Monarca',
  tanjiro: "Roda d'Água / Sol Ardente (K) / Garras (G) · K Hinokami · G Demônio",
  ichigo: 'Getsuga Tenshō / Corte Relâmpago (K) / Getsuga Negro (G) · K Bankai · G Hollow',
};
const FORM_TEXT: Record<string, string> = {
  staff: 'CAJADO', sleepy: 'SONOLENTA', awake: 'DESPERTA', sage: 'MODO SÁBIO', kyubi: '1 CAUDA',
  haki: 'HAKI', gear: 'GEAR SECOND', quick: 'STAR PLATINUM', ultimate: 'STAR PLATINUM · ULTIMATE',
  shibuya: 'SHIBUYA', sukuna: 'RYOMEN SUKUNA', incompleto: 'MONARCA INCOMPLETO', monarca: 'MONARCA DAS SOMBRAS',
  hinokami: 'HINOKAMI KAGURA', demon: 'TANJIRO DEMÔNIO', bankai: 'BANKAI · TENSA ZANGETSU', hollow: 'MÁSCARA HOLLOW',
};
const SHADOW_NAME: Record<ShadowKind, string> = { soldado: 'SOLDADOS', igris: 'IGRIS', beru: 'BERU' };
const BLUE = 0x3aa0ff;
const RED = 0xff2a2a;

/** Expansão de Domínio em andamento (quem lançou ou quem foi puxado). */
interface DomainState {
  caster: boolean;
  until: number;
  nextTick: number;
  /** Onde cada um estava no mapa (volta para lá ao acabar). */
  back: { obj: Phaser.Physics.Arcade.Sprite; x: number; y: number }[];
  fx: Phaser.GameObjects.GameObject[];
}

/**
 * Todas as imagens que uma partida usa (todos os lutadores, porque bots e oponentes podem ser
 * qualquer um) mais a arte do mapa. O menu usa a mesma lista para aquecer o cache.
 */
export function gameAssetList(map?: MapDef): AssetEntry[] {
  const out: AssetEntry[] = [];
  const sheet = (key: string, url: string, frameWidth: number, frameHeight: number) => out.push({ kind: 'sheet', key, url, frameWidth, frameHeight });
  const image = (key: string, url: string) => out.push({ kind: 'image', key, url });
  for (const id of FORM_IDS) {
    const { body, aura, shot } = FORM_SHEETS[id];
    for (const sh of [body, aura, shot]) {
      if (sh) sheet(sh.texture, GAME_ASSETS[sh.texture] ?? sh.file, sh.w, sh.h);
    }
    image(kiBallTexture(id), GAME_ASSETS[kiBallTexture(id)] ?? '');
  }
  for (const sh of new Map(SPRITE_OVERRIDES.map((s) => [s.texture, s])).values()) {
    sheet(sh.texture, sh.url, OVERRIDE_ANCHOR.w, OVERRIDE_ANCHOR.h);
  }
  // M1 de 3 golpes do Goku e do Naruto (folhas novas; algumas com célula larga).
  for (const s of GOKU_M1_SHEETS) sheet(s.key, s.url, s.w, s.h);
  for (const s of NARUTO_M1_SHEETS) sheet(s.key, s.url, s.w, s.h);
  const newSheets = ['naruto_walk','naruto_run','naruto_air','naruto_combo','sage_punch','sage_combo',
    'luffy_kick','luffy_haki_kick','luffy_gear_kick','bell','gatling','frieren_idle','frieren_walk',
    'frieren_run','frieren_air','frieren_cast','staff_walk','staff_run','staff_air','summon'];
  for (const key of newSheets) sheet(key, '/fighters-v2/' + key + '.webp', 256, 300);
  image('hud_frieren', '/fighters-v2/hud.webp');
  // frieren_mana.png: rebuilt from the new art with boots centred like frieren_idle (x≈142) and feet at y=460.
  for (const [key, file] of [['frieren_mana', 'frieren_mana.png'], ['frieren_hold', 'frieren_hold.webp']] as const) {
    sheet(key, '/fighters-v2/' + file, 256, 512);
  }
  // Frieren sonolenta / desperta / cajado: folhas de 4 quadros 256x300, pés em 280.
  // (Os golpes largos têm célula de 448: sheetCell diz o tamanho de cada folha.)
  for (const path of FRIEREN_STRIPS) {
    const url = '/fighters-v2/frieren/' + path + '.webp';
    sheet(frierenStripKey(path), url, ...sheetCell(url));
  }
  for (const name of FRIEREN_FX) {
    const url = '/fighters-v2/frieren/fx/' + name + '.webp';
    sheet(frierenFxKey(name), url, ...sheetCell(url));
  }
  // Jotaro: base / rápido (K) / ultimate (G), folhas de 4 quadros, pés em 280.
  for (const { key, url } of [...JOTARO_STRIP_PATHS, ...JOTARO_DEATH_PATHS]) sheet(key, url, ...sheetCell(url));
  image('hud_jotaro', '/fighters-v2/jotaro/hud.webp');
  // Itadori: tiras 256x300 (pés em 280), técnicas, efeitos, fundo do domínio e HUD.
  for (const sh of ITADORI_SHEETS) sheet(sh.key, sh.url, sh.frameWidth, sh.frameHeight);
  for (const img of Object.values(ITADORI_IMAGES)) image(img.key, img.url);
  // Sung e as sombras: tiras 256x300 (o golpe de espada do Igris é 448), pés em 280.
  for (const sh of SUNG_SHEETS) sheet(sh.key, sh.url, sh.frameWidth, sh.frameHeight);
  image('hud_sung', '/fighters-v2/sung/hud.webp');
  // Tanjiro e Ichigo: 3 formas, transformações e efeitos.
  for (const ch of ['tanjiro', 'ichigo'] as const) {
    for (const sh of swordSheets(ch)) sheet(sh.key, sh.url, sh.frameWidth, sh.frameHeight);
    image('hud_' + ch, `/fighters-v2/${ch}/hud.webp`);
  }
  image('ki_ball_magic', '/fighters-v2/magic.webp');
  image('ki_ball_zoltraak', '/fighters-v2/magic.webp');
  for (const [tex, url] of Object.entries(FIGHTER_STRIPS)) {
    if (newSheets.includes(tex) || ['luffy_gear_elastic', 'luffy_haki_gatling_a', 'luffy_haki_gatling_b'].includes(tex)) continue;
    sheet(tex, url, stripFrameWidth(tex), OVERRIDE_ANCHOR.h);
  }
  image('hud_naruto', SCREEN_IMAGES.hud_naruto);
  image('hud_goku', SCREEN_IMAGES.hud_goku);
  if (map) image('map_' + map.id, mapImage(map.id));
  image('training', SCREEN_IMAGES.training);
  image('hud_luffy', SCREEN_IMAGES.hud_luffy);
  image('ki_ball_rasenshuriken', FIGHTER_STRIPS['rasenshuriken'] ?? '');
  return out;
}

/** Lista para aquecer no menu: os lutadores. Os mapas ficam de fora (são muitos e grandes);
 *  cada partida carrega só o seu, e ele fica guardado para a próxima vez. */
export function warmupAssetList(): AssetEntry[] {
  return gameAssetList();
}

export class GameScene extends Phaser.Scene {
  private cfg!: GameConfig;
  private grabbed: Target | undefined;
  private heldMs = 0;
  private controls!: Controls;
  /** Portão de transformações / esquiva do jogador (é o `controls` que o lutador recebe). */
  private gate!: FormGate;
  private player!: Fighter;
  private spawn = { x: 480, y: 300 };
  private kiBalls!: Phaser.Physics.Arcade.Group;
  private remoteBalls!: Phaser.Physics.Arcade.Group;
  private solids: Phaser.GameObjects.GameObject[] = [];
  private dummies: Dummy[] = [];
  /** Ajustes do treino (botão "Ajustes" no single). */
  private training: TrainingSettings = TRAINING_DEFAULTS;
  /** Mapa da partida (undefined = campo de treino original). */
  private map: MapDef | undefined;
  /** Lutadores dos outros aparelhos, pelo id. */
  private remotes = new Map<string, Remote>();
  /** Bots que este aparelho controla (só o anfitrião tem). */
  private bots = new Map<string, BotFighter>();
  private botBalls!: Phaser.Physics.Arcade.Group;
  private roster: RosterEntry[] = [];
  private myId = 'me';
  private present = new Set<string>();
  /** Vidas: mortes de cada lutador (id). */
  private deathsOf = new Map<string, number>();
  /** Fui eliminado: assisto o resto da partida. */
  private spectating = false;
  /** Paredes da arena para os bots (eles não usam os limites do mundo, que mudam no domínio). */
  private arenaX: [number, number] = [0, ARENA_W];
  /** Lados com parede (mapas sem parede: dá para cair pelo lado). */
  private arenaWalls = { left: true, right: true };
  private air = new AirJumps();
  /** Escudo do meu lutador (F). */
  private guard = new Guard();
  /** Esquiva do meu lutador (E). */
  private dodge = new Dodge();
  /** Desenho dos escudos de todos os lutadores (refeito a cada quadro). */
  private shieldG!: Phaser.GameObjects.Graphics;
  private hud!: Hud;
  /** Painéis de vida dos outros lutadores. */
  private panels: { id: string; hud: Hud; lives: Phaser.GameObjects.Text }[] = [];
  private myLives?: Phaser.GameObjects.Text;
  private hintText!: Phaser.GameObjects.Text;
  private formText!: Phaser.GameObjects.Text;
  private hintTime = 0;
  private sendTimer = 0;
  private ko = false;
  private ended = false;
  private invulnerable = 0;
  private stockText!: Phaser.GameObjects.Text;
  /** Margem extra de cada lado quando a tela é mais larga que 16:9 (arena fica centralizada). */
  private ox = 0;
  /** Tela mais estreita que 16:9: altura a mais (em cima da arena, céu). */
  private oy = 0;
  /** The World: tempo parado do MEU lutador (fui congelado pelo Jotaro do outro jogador). */
  private playerFrozen = new FreezeState();
  /** Combo do meu lutador: acertos seguidos e quando foi o último. */
  private combo = 0;
  private lastHitAt = -99999;
  private comboText!: Phaser.GameObjects.Text;
  private hitstopUntil = 0;
  private domain: DomainState | undefined;
  /** Área do domínio (montada na primeira vez que alguém expande). */
  private domainBuilt = false;
  /** Sombras de cada Sung que este aparelho simula (eu e meus bots). */
  private squads = new Map<Sung, Squad>();
  /** Sombras dos Sungs de outros aparelhos (dono:id). */
  private remoteShadows = new Map<string, RemoteShadow>();

  constructor() {
    super('GameScene');
  }

  init(data: GameConfig): void {
    this.cfg = data;
    this.grabbed = undefined; this.heldMs = this.invulnerable = 0;
    this.solids = [];
    this.dummies = [];
    this.remotes = new Map(); this.bots = new Map(); this.panels = []; this.deathsOf = new Map();
    this.roster = data.party?.roster ?? []; this.myId = data.party?.link.me ?? 'me'; this.present = new Set([this.myId]);
    this.spectating = false; this.air = new AirJumps(); this.guard = new Guard(); this.dodge = new Dodge(); this.training = TRAINING_DEFAULTS;
    this.playerFrozen = new FreezeState();
    this.combo = 0; this.lastHitAt = -99999; this.hitstopUntil = 0; this.domain = undefined; this.domainBuilt = false;
    this.squads = new Map(); this.remoteShadows = new Map();
    this.ko = false; this.ended = false;
  }

  preload(): void {
    // Imagens já decodificadas (partida anterior ou aquecidas no menu) viram textura na hora;
    // só o que faltar passa pelo carregador do Phaser, e depois também fica guardado.
    const map = this.cfg.mode === 'multi' ? resolveMap(this.cfg.map) : findMap(this.cfg.map);
    const urlOf = new Map<string, string>();
    for (const e of gameAssetList(map)) {
      if (this.textures.exists(e.key)) continue;
      const img = cachedImage(e.url);
      if (img) {
        if (e.kind === 'sheet') this.textures.addSpriteSheet(e.key, img, { frameWidth: e.frameWidth, frameHeight: e.frameHeight });
        else this.textures.addImage(e.key, img);
        continue;
      }
      urlOf.set(e.key, e.url);
      if (e.kind === 'sheet') this.load.spritesheet(e.key, e.url, { frameWidth: e.frameWidth, frameHeight: e.frameHeight });
      else this.load.image(e.key, e.url);
    }
    this.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => {
      const url = urlOf.get(key);
      if (url && this.textures.exists(key)) rememberImage(url, this.textures.get(key).getSourceImage());
    });
    this.load.on(Phaser.Loader.Events.PROGRESS, (p: number) => this.game.events.emit('load-progress', p));
  }

  create(): void {
    this.events.once(Phaser.Scenes.Events.CREATE, () => this.game.events.emit('match-ready'));
    const { width, height } = this.scale;
    this.gate = new FormGate(new KeyboardControls(this, this.cfg.mode === 'single'), () => this.player, {
      now: () => this.time.now,
      hint: (t) => this.showHint(t),
      dodging: () => this.dodge.on,
      free: () => this.cfg.mode === 'single' && this.training.freeForms,
    });
    this.controls = this.gate;
    Frieren.createAnimations(this);
    Player.createAnimations(this);
    Naruto.createAnimations(this);
    Luffy.createAnimations(this);
    Jotaro.createAnimations(this);
    Itadori.createAnimations(this);
    Sung.createAnimations(this);
    Tanjiro.createAnimations(this);
    Ichigo.createAnimations(this);
    this.makeDummyTexture();

    this.map = this.cfg.mode === 'multi' ? resolveMap(this.cfg.map) : findMap(this.cfg.map);
    this.ox = this.map ? (width - ARENA_W) / 2 : 0;
    this.oy = this.map ? Math.max(0, height - ARENA_H) : 0;
    this.physics.world.gravity.y = this.map?.gravity ?? DEFAULT_GRAVITY;
    if (this.map) {
      // Coordenadas do mapa continuam 0..960 x 0..540 em qualquer aparelho; a câmera centraliza
      // na largura e, em tela mais estreita, mostra céu a mais em cima.
      this.cameras.main.setScroll(-this.ox, -this.oy);
      this.physics.world.setBounds(-this.ox, -this.oy, width, height);
      this.buildMap(this.map);
    } else this.buildTrainingGround();

    this.player = makeFighter(this, this.cfg.character, this.spawn.x, this.spawn.y, this.controls);
    this.player.setDepth(5);
    this.addSolidColliders(this.player);
    this.physics.world.setBoundsCollision(...worldBoundsCollision(this.cfg.mode, this.map));

    this.kiBalls = this.physics.add.group({ allowGravity: false });
    this.remoteBalls = this.physics.add.group({ allowGravity: false });
    this.botBalls = this.physics.add.group({ allowGravity: false });

    this.player.on('fire', (x: number, y: number, dir: 1 | -1, size: number, form: string) => {
      this.spawnKiBall(this.kiBalls, x, y, dir, size, form).setData('dmg', ballDamage(form, size));
      this.cfg.party?.link.send({ t: 'ball', x, y, dir, size, form });
    });
    this.player.on('grab',()=>this.grab());
    this.player.on('headbutt',()=>this.releaseGrab(LUFFY_GRAB.damage));
    this.player.on('melee', (rect: Phaser.Geom.Rectangle, dmg: number, dir: number, knockback = 260, opts: MeleeOpts = {}) =>
      this.landMelee(rect, dmg, dir, knockback, opts));
    if (this.player instanceof Itadori) {
      this.player.inRange = (r) => this.domainTargets(r).length;
      this.player.on('domain', () => this.openDomain());
      // Brilho no punho: é a hora do segundo Q (Kokusen).
      this.player.on('kokusen-cue', () => {
        const p = this.player;
        const star = this.add.star(p.x + p.facing * 52, p.y - 92, 4, 4, 16, 0xffffff).setDepth(9).setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({ targets: star, scale: 1.8, alpha: 0, angle: 45, duration: 180, onComplete: () => star.destroy() });
      });
    }
    if (this.player instanceof Sung) this.wireSung(this.player, this.myId, () => this.targets(), true);
    this.player.on('timestop', (ms: number) => this.timeStop(ms));
    this.player.on('no-ki', () => (this.hud.flash = 350));
    this.player.on('hint', (text: string) => this.showHint(text));
    this.events.on('hint', (text: string) => this.showHint(text));

    this.hud = new Hud(this, this.cfg.character, 8, 6, 340);
    this.comboText = this.add.text(width / 2, 92, '', { fontFamily: 'monospace', fontSize: '26px', fontStyle: 'bold', color: '#ffd23f' })
      .setOrigin(0.5).setShadow(2, 2, '#000', 3).setDepth(40).setScrollFactor(0).setAlpha(0);
    this.formText = this.add.text(18, 72, '', { fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: '#fff' }).setShadow(1, 1, '#000', 3).setDepth(33).setScrollFactor(0);
    this.hintText = this.add
      .text(width / 2, 150, '', { fontFamily: 'monospace', fontSize: '20px', fontStyle: 'bold', align: 'center', color: '#fff' })
      .setOrigin(0.5)
      .setShadow(2, 2, '#000', 3)
      .setDepth(40)
      .setScrollFactor(0)
      .setAlpha(0);

    if (this.cfg.mode === 'single') {
      this.add
        .text(width - 12, height - 10,
          '← → andar · Shift correr · Espaço pular · M1 combo · C carregar · Q ' + SINGLE_HINTS[this.cfg.character] + ' · H restaurar',
          { fontFamily: 'monospace', fontSize: '12px', color: '#fff' })
        .setOrigin(1, 1)
        .setShadow(1, 1, '#000', 2)
        .setDepth(30)
        .setScrollFactor(0);
      this.game.events.on('spawn-dummy', this.spawnDummy, this);
      this.game.events.on('training', this.onTraining, this);
      this.events.once('shutdown', () => {
        this.game.events.off('spawn-dummy', this.spawnDummy, this);
        this.game.events.off('training', this.onTraining, this);
        this.setGameSpeed(1);
      });
    }

    this.stockText = this.add.text(width / 2, 18, '', { fontFamily: 'monospace', fontSize: '16px', color: '#ffffff' }).setOrigin(.5).setDepth(34).setScrollFactor(0);
    this.shieldG = this.add.graphics().setDepth(6);
    this.events.on('bot-hit', (b: BotFighter, dmg: number, dir: number, kb: number) => this.damageBot(b, dmg, dir, kb));
    const party = this.cfg.party;
    if (party) this.setupParty(party, width);
  }

  /** Colisão com o chão/plataformas; cada lutador desce das plataformas com S por conta própria. */
  private addSolidColliders(obj: Phaser.Physics.Arcade.Sprite): void {
    const holds = (p: unknown, s: unknown) =>
      !((s as Phaser.GameObjects.GameObject).getData('oneWay') && this.time.now < (((p as Phaser.GameObjects.GameObject).getData('dropUntil') as number | undefined) ?? 0));
    for (const s of this.solids) this.physics.add.collider(obj, s, undefined, holds);
  }

  // ── Partida online (2 a 4 lutadores) ───────────────────────────────────────

  private setupParty(party: PartyGame, width: number): void {
    const link = party.link;
    const wb = this.physics.world.bounds;
    this.arenaX = [wb.x, wb.right];
    this.arenaWalls = { left: this.physics.world.checkCollision.left, right: this.physics.world.checkCollision.right };
    // Painéis: 1v1 = um de cada lado (como antes); 3–4 lutadores = faixa de painéis menores.
    const many = this.roster.length > 2;
    const w = many ? Math.min(232, (width - 16) / this.roster.length - 8) : 340;
    if (many) { this.hud.destroy(); this.hud = new Hud(this, this.cfg.character, 8, 6, w); }
    const label = (x: number) => this.add.text(x + w / 2, many ? 54 : 74, '', { fontFamily: 'monospace', fontSize: '13px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0.5, 0).setShadow(1, 1, '#000', 2).setDepth(34).setScrollFactor(0);
    this.myLives = label(8);
    let k = 1;
    for (const r of this.roster) {
      if (r.id === this.myId) continue;
      const x = many ? 8 + k++ * (w + 8) : width - 348;
      this.panels.push({ id: r.id, hud: new Hud(this, r.ch, x, 6, w), lives: label(x) });
      const at = this.spawnFor(r.id);
      this.remotes.set(r.id, new Remote(this, link, r.id, r.ch, r.name, at.x, at.y));
    }
    this.spawn = this.spawnFor(this.myId);
    (this.player.body as Phaser.Physics.Arcade.Body).reset(this.spawn.x, this.spawn.y);
    const offMsg = link.onMessage((m, from) => this.onNet(m, from));
    const offPeers = link.onPeers((peers) => this.onPeers(peers));
    this.onPeers(link.peers());
    const cleanup = () => { offMsg(); offPeers(); };
    this.events.once('shutdown', cleanup);
    this.events.once('destroy', cleanup);
  }

  /** Quem está na sala mudou: o anfitrião assume bots e quem saiu (com o mesmo id, vira IA). */
  private onPeers(peers: Peer[]): void {
    const before = this.present;
    this.present = new Set(peers.map((p) => p.id));
    for (const id of before) {
      if (this.present.has(id) || id === this.myId) continue;
      const r = this.roster.find((x) => x.id === id);
      if (r && this.alive(id)) this.showHint(r.name + ' saiu — a IA assumiu o lutador');
    }
    if (pickHost(this.roster, this.present) !== this.myId || this.ended) return;
    for (const r of this.roster) {
      if (r.id === this.myId || this.bots.has(r.id) || !this.alive(r.id)) continue;
      if (!r.bot && this.present.has(r.id)) continue;
      this.adoptBot(r);
    }
  }

  private alive(id: string): boolean {
    return (this.deathsOf.get(id) ?? 0) < MATCH_DEATH_LIMIT;
  }

  /** Cria o bot onde o lutador estava (ou no ponto dele), com a vida que tinha. */
  private adoptBot(r: RosterEntry): void {
    const remote = this.remotes.get(r.id);
    const at = remote ? { x: remote.sprite.x, y: remote.sprite.y } : this.spawnFor(r.id);
    const controls = new BotControls();
    let bot: BotFighter | undefined;
    const gate = new FormGate(controls, () => bot?.f, { now: () => this.time.now, dodging: () => !!bot?.dodge.on });
    const f = makeFighter(this, r.ch, at.x, at.y - 4, gate);
    f.setCollideWorldBounds(false);
    bot = new BotFighter(this, r.id, r.ch, r.name, f, controls, gate);
    if (remote) {
      f.power.hp = Math.max(1, Math.min(remote.hp, f.power.maxHp));
      remote.destroy();
      this.remotes.delete(r.id);
    }
    this.addSolidColliders(f);
    this.wireBot(bot);
    this.bots.set(r.id, bot);
  }

  /** Golpes do bot acertam todo mundo menos ele mesmo (jogador local, outros aparelhos e outros bots). */
  private botTargets(bot: BotFighter): Target[] {
    const list: Target[] = [];
    if (!this.ko && !this.spectating) list.push(this.selfTarget);
    for (const r of this.remotes.values()) if (this.alive(r.id)) list.push(r);
    for (const b of this.bots.values()) if (b !== bot && !b.ko) list.push(b);
    list.push(...this.enemyShadows(bot.f));
    return list;
  }

  /** Sombras que `me` pode acertar: as dos outros Sungs daqui e as que chegam pela rede. */
  private enemyShadows(me: Fighter): Target[] {
    const list: Target[] = [];
    for (const sq of this.squads.values()) if (sq.owner !== me) list.push(...sq.shadows.filter((s) => s.fighting));
    for (const r of this.remoteShadows.values()) if (r.hp > 0) list.push(r);
    return list;
  }

  /** Eu como alvo dos bots (vida 0 quando caído ou eliminado). */
  private readonly selfTarget: Target = Object.defineProperty(
    {
      bounds: () => fighterBounds(this.player.x, this.player.y),
      hit: (dmg: number, dir: number, kb?: number) => this.damagePlayer(dmg, dir, kb),
    },
    'hp',
    { get: () => (this.ko || this.spectating ? 0 : this.player.hp), enumerable: true },
  ) as Target;

  private wireBot(bot: BotFighter): void {
    const f = bot.f;
    f.on('melee', (rect: Phaser.Geom.Rectangle, dmg: number, dir: number, kb = 260, opts: MeleeOpts = {}) => {
      if (bot.dodge.on) return;
      let hits = 0;
      for (const t of this.botTargets(bot)) {
        if (!Phaser.Geom.Rectangle.Overlaps(rect, t.bounds())) continue;
        hits++;
        t.hit(outgoingDamage(dmg), dir, kb);
        if (opts.divergent) this.time.delayedCall(DIVERGENT.delayMs, () => { if (!bot.ko && t.hp > 0) t.hit(outgoingDamage(divergentExtra(dmg)), dir, 70); });
      }
      // Só o Itadori ganha energia acertando (energia amaldiçoada); os outros carregam com C.
      if (hits && f instanceof Itadori) f.onLandHit(opts);
    });
    f.on('grab', () => this.botGrab(bot));
    f.on('headbutt', () => this.botRelease(bot, LUFFY_GRAB.damage));
    f.on('fire', (x: number, y: number, dir: 1 | -1, size: number, form: string) => {
      this.spawnKiBall(this.botBalls, x, y, dir, size, form).setData('owner', bot.id).setData('dmg', ballDamage(form, size));
      this.cfg.party?.link.send({ t: 'ball', id: bot.id, x, y, dir, size, form });
    });
    if (f instanceof Sung) this.wireSung(f, bot.id, () => this.botTargets(bot), false);
    if (f instanceof Itadori) {
      f.inRange = () => this.botDomainTargets(bot).length;
      f.on('domain', () => this.botDomain(bot));
    }
    f.on('timestop', (ms: number) => {
      this.cfg.party?.link.send({ t: 'freeze', ms, id: bot.id });
      const cap = Math.min(ms, THE_WORLD.maxNetMs);
      this.freezePlayer(cap);
      for (const b of this.bots.values()) if (b !== bot && !b.ko) b.frozen.start(cap);
      for (const r of this.remotes.values()) r.frozen.start(cap);
      for (const ball of this.remoteBalls.getChildren()) setBodyFrozen(ball, true);
    });
  }

  /** Quem está no raio do domínio de um bot Sukuna. */
  private botDomainTargets(bot: BotFighter): Target[] {
    const { x, y } = bot.f;
    return this.botTargets(bot).filter((t) => t.hp > 0 && inDomainRange(x, y - 60, this.center(t).x, this.center(t).y));
  }

  /** Bot Sukuna expandiu o domínio: puxa quem está no raio (aqui, pela rede e outros bots) e corta até acabar. */
  private botDomain(bot: BotFighter): void {
    const caught = this.botDomainTargets(bot);
    if (!caught.length) return;
    const ms = DOMAIN.durationMs;
    const ids = caught.filter((t): t is Remote => t instanceof Remote).map((r) => r.id);
    if (ids.length) this.cfg.party?.link.send({ t: 'domain', ms, to: ids });
    if (caught.includes(this.selfTarget)) this.enterDomain(false, ms);
    this.pullBot(bot, ms, true);
    for (const t of caught) if (t instanceof BotFighter) this.pullBot(t, ms);
    const end = this.time.now + ms;
    const ev = this.time.addEvent({
      delay: DOMAIN.tickMs, loop: true, callback: () => {
        if (this.time.now >= end || bot.ko || this.ended || this.bots.get(bot.id) !== bot) { ev.remove(); return; }
        for (const t of caught) {
          if (t.hp <= 0 || this.center(t).x < DOMAIN.originX - 100) continue;
          t.hit(DOMAIN.tickDmg, Math.random() < 0.5 ? -1 : 1, 40);
          this.slashFx(t);
        }
      },
    });
  }

  /** Bot apanhou (de mim, de outro aparelho ou de outro bot). */
  private damageBot(bot: BotFighter, dmg: number, dir: number, kb: number): void {
    // Transformando: invencível até a animação acabar.
    if (bot.ko || bot.invulnerable > 0 || this.ended || bot.dodge.on || bot.f.transforming) return;
    // Apanhou segurando alguém no Sino: solta (sem cabeçada).
    if (bot.grabbing) this.botRelease(bot);
    if (guardBlocks(bot.f, dir)) {
      this.blockHit(bot.f, bot.guard, dmg, dir);
      return;
    }
    bot.controls.resetCombo();
    bot.lastHitAt = this.time.now;
    if (bot.f instanceof Sung) this.noteRevenge(bot.f, dir);
    const ko = bot.f.takeHit(dmg, dir, kb);
    if (!(bot.f instanceof Itadori)) bot.f.power.ki = Math.min(bot.f.power.maxKi, bot.f.power.ki + ENERGY_ON_HIT.taken);
    if (ko) this.knockOutBot(bot);
  }

  /** Esquiva: sai do atordoamento e fica intangível (o visual é aplicado a cada quadro). */
  private startDodge(f: Fighter): void {
    f.dodgeOut();
    f.guardUp = false;
    const r = fighterBounds(f.x, f.y);
    const puff = this.add.ellipse(r.centerX, r.centerY, r.width * 1.3, r.height * 1.05, 0xffffff, 0.35).setDepth(3);
    this.tweens.add({ targets: puff, scale: 1.5, alpha: 0, duration: 260, onComplete: () => puff.destroy() });
  }

  /** Golpe no escudo: gasta o escudo, empurra um pouco; quebrou = tonto. Devolve se quebrou. */
  private blockHit(f: Fighter, guard: Guard, dmg: number, dir: number): boolean {
    const broke = guard.absorb(dmg);
    f.setVelocityX(Math.sign(dir) * GUARD.pushback);
    const r = fighterBounds(f.x, f.y);
    const spark = this.add.circle(r.centerX + f.facing * (r.width / 2 + 10), r.centerY, broke ? 26 : 14, broke ? 0xff5a4a : 0xbfe8ff, 0.9).setDepth(7);
    this.tweens.add({ targets: spark, scale: broke ? 2.6 : 1.8, alpha: 0, duration: broke ? 380 : 200, onComplete: () => spark.destroy() });
    if (broke) {
      f.guardUp = false;
      f.wantGuard = false;
      f.guardBreak(GUARD.breakStunMs);
      const t = this.add.text(f.x, f.y - 130, 'ESCUDO QUEBROU!', { fontFamily: 'monospace', fontSize: '15px', fontStyle: 'bold', color: '#ff6a5a' }).setOrigin(0.5).setStroke('#000', 4).setDepth(40);
      this.tweens.add({ targets: t, y: t.y - 30, alpha: 0, delay: 500, duration: 500, onComplete: () => t.destroy() });
      this.cameras.main.shake(140, 0.004);
    }
    return broke;
  }

  /** Escudos na frente de quem está defendendo: azul cheio → vermelho quase quebrando. */
  private drawShields(): void {
    const g = this.shieldG;
    g.clear();
    const draw = (x: number, y: number, facing: number, pct: number) => {
      const r = fighterBounds(x, y);
      const h = r.height * (0.55 + 0.4 * pct);
      const cx = r.centerX + facing * (r.width / 2 + 10);
      const color = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(0xff4a3a), Phaser.Display.Color.ValueToColor(0x7fd4ff), 100, Math.round(pct * 100));
      const c = Phaser.Display.Color.GetColor(color.r, color.g, color.b);
      g.fillStyle(c, 0.32).fillEllipse(cx, r.centerY, 22, h);
      g.lineStyle(3, c, 0.9).strokeEllipse(cx, r.centerY, 22, h);
      g.lineStyle(2, 0xffffff, 0.55).strokeEllipse(cx - facing * 3, r.centerY, 10, h * 0.8);
    };
    dodgeLook(this.player, this.dodge.on);
    for (const b of this.bots.values()) dodgeLook(b.f, b.dodge.on);
    // Recarga da esquiva: barrinha embaixo do meu lutador.
    if (!this.dodge.ready && !this.ko && this.player.visible) {
      const r = fighterBounds(this.player.x, this.player.y);
      g.fillStyle(0x000000, 0.5).fillRect(r.centerX - 22, r.bottom + 6, 44, 5);
      g.fillStyle(0xd9c9ff, 0.95).fillRect(r.centerX - 22, r.bottom + 6, 44 * this.dodge.charge, 5);
    }
    // O escudo de hexágonos da Frieren tem desenho próprio (efeito em volta dela).
    if (this.player.guardUp && this.player.visible && !hasBarrier(this.player)) draw(this.player.x, this.player.y, this.player.facing, this.guard.pct);
    for (const b of this.bots.values()) if (b.f.guardUp && !b.ko && !hasBarrier(b.f)) draw(b.f.x, b.f.y, b.f.facing, b.guard.pct);
    for (const r of this.remotes.values()) if (r.guard !== undefined && r.sprite.visible) draw(r.sprite.x, r.sprite.y, r.sprite.flipX ? -1 : 1, r.guard);
  }

  private knockOutBot(bot: BotFighter): void {
    if (bot.ko || this.ended) return;
    if (bot.grabbing) this.botRelease(bot);
    const f = bot.f;
    if (f instanceof Itadori && f.cheatDeath()) {
      const at = this.spawnFor(bot.id);
      if (f.y > this.scale.height) (f.body as Phaser.Physics.Arcade.Body).reset(at.x, at.y - 20);
      bot.invulnerable = 4200;
      return;
    }
    bot.ko = true;
    if (f instanceof Sung) this.dismissSquad(f);
    f.die();
    const deaths = (this.deathsOf.get(bot.id) ?? 0) + 1;
    this.deathsOf.set(bot.id, deaths);
    this.cfg.party?.link.send({ t: 'death', id: bot.id, deaths });
    this.checkEnd();
    this.time.delayedCall(2300, () => {
      if (this.ended || this.bots.get(bot.id) !== bot) return;
      if (!this.alive(bot.id)) { f.setVisible(false).disableBody(true, true); return; }
      const at = this.spawnFor(bot.id);
      bot.domainUntil = 0; bot.domainBack = undefined; // renasce na arena, fora de qualquer domínio
      bot.guard.reset(); bot.dodge.reset(); bot.frozen.clear(); setBodyFrozen(f, false); f.anims.resume();
      f.respawn(at.x, at.y - 70, f.power.maxHp);
      bot.invulnerable = 1200;
      bot.ko = false;
    });
  }

  private spawnFor(id: string) {
    const spots = spawnLayout(this.map ?? resolveMap(undefined), Math.max(1, this.roster.length));
    return spots[Math.max(0, this.roster.findIndex((r) => r.id === id))] ?? this.spawn;
  }

  /** Bots pensam e agem; usam os mesmos pulos no ar e o S para descer. */
  private stepBots(delta: number): void {
    const { height } = this.scale;
    const floor = this.map ? mainFloor(this.map) : { x0: 0, x1: ARENA_W, y: this.spawn.y };
    for (const bot of this.bots.values()) {
      const f = bot.f;
      if (bot.domainUntil && this.time.now >= bot.domainUntil) {
        bot.domainUntil = 0;
        if (bot.domainBack && f.body) (f.body as Phaser.Physics.Arcade.Body).reset(bot.domainBack.x, bot.domainBack.y - 10);
        bot.domainBack = undefined;
      }
      bot.syncTag();
      bot.invulnerable = Math.max(0, bot.invulnerable - delta);
      bot.dodge.tick(delta);
      // The World: parado no lugar (continua apanhando), volta sozinho quando o tempo acaba.
      if (bot.frozen.active) {
        if (bot.frozen.tick(delta) || bot.ko) {
          setBodyFrozen(f, false);
          f.anims.resume();
          f.clearTint();
          bot.controls.resetCombo();
        } else {
          setBodyFrozen(f, true);
          f.anims.pause();
          if (!f.tintFill) f.setTint(FROZEN_TINT);
          bot.controls.release();
          continue;
        }
      }
      if (bot.ko || this.ended || bot.held || !f.body) continue;
      const b = f.body as Phaser.Physics.Arcade.Body;
      const ground = b.blocked.down || b.touching.down;
      const foes = this.botTargets(bot).filter((t) => !isShadow(t)).map((t) => {
        const r = t.bounds();
        const human = t === this.selfTarget || t instanceof Remote;
        const id = t === this.selfTarget ? this.myId : t instanceof Remote || t instanceof BotFighter ? t.id : undefined;
        return { x: r.centerX, y: r.bottom, human, ...(id ? { id } : {}) };
      });
      bot.brain.think(this.time.now, {
        x: f.x, y: f.y, vy: b.velocity.y, ground, energy: f.energy, airLeft: bot.air.left,
        ch: bot.ch, form: f.form, tier: f.formTier, chargeUpgrade: f.chargeUpgrade, hp: f.hp, maxHp: f.power.maxHp, guard: bot.guard.ready ? bot.guard.pct : 0,
        hurtMs: this.time.now - bot.lastHitAt, dodgeReady: bot.dodge.ready, ...(f instanceof Itadori ? { divergent: f.divergent } : {}),
        maxEnergy: f.power.maxKi, ...(f instanceof Sung ? { squad: !!f.squad } : {}), ...(f instanceof Frieren ? { barrier: f.barrier } : {}),
      },
        foes, { x0: floor.x0, x1: floor.x1, floorY: floor.y, onPlatform: this.onPlatform(f) });
      bot.gate.update();
      if (bot.controls.pressed('dodge') && bot.domainUntil <= this.time.now && bot.dodge.start()) this.startDodge(f);
      this.tryDrop(f, bot.controls);
      f.wantGuard = (bot.controls.down('block') || hasBarrier(f)) && bot.domainUntil <= this.time.now && (bot.guard.ready || (f.guardUp && bot.guard.broken <= 0 && bot.guard.hp > 0));
      f.update(delta);
      bot.guard.tick(delta, f.guardUp);
      this.airControl(f, bot.controls, bot.air);
      const inDomain = bot.domainUntil > this.time.now;
      const [lo, hi] = inDomain ? [DOMAIN.originX, DOMAIN.originX + DOMAIN.width] : this.arenaX;
      const cx = Phaser.Math.Clamp(f.x, inDomain || this.arenaWalls.left ? lo + 20 : -Infinity, inDomain || this.arenaWalls.right ? hi - 20 : Infinity);
      if (cx !== f.x) { f.x = cx; b.setVelocityX(0); }
      if (f.y > height + 120) this.knockOutBot(bot);
    }
  }

  /** Projéteis dos bots: quem é atingido apanha (aqui ou pela rede). */
  private stepBotBalls(): void {
    for (const ball of this.botBalls.getChildren().slice() as Phaser.Physics.Arcade.Sprite[]) {
      const owner = this.bots.get(ball.getData('owner') as string);
      if (!owner) { ball.destroy(); continue; }
      const beam = ball.getData('beam') !== undefined;
      const t = this.botTargets(owner).find((tg) => Phaser.Geom.Rectangle.Overlaps(ball.getBounds(), tg.bounds()) && firstBeamHit(ball, tg));
      if (!t) continue;
      t.hit(outgoingDamage(ball.getData('dmg') as number), beam ? (ball.flipX ? -1 : 1) : Math.sign(ball.body?.velocity.x ?? 1), 260);
      if (!beam) ball.destroy();
    }
  }

  /** Pulos no ar: 2 extras; no último o lutador cansa e cai quase reto. O chão devolve os pulos. */
  private airControl(f: Fighter, c: Controls, air: AirJumps): void {
    if (!f.hp || !f.body) return;
    const b = f.body as Phaser.Physics.Arcade.Body;
    if (b.blocked.down || b.touching.down) {
      if (air.tired && !f.tintFill) f.clearTint();
      air.land();
      return;
    }
    if (c.pressed('jump') && air.tryJump()) {
      b.setVelocityY(-AIR_JUMP_SPEED);
      const puff = this.add.ellipse(f.x, f.y + 2, 46, 12, 0xffffff, 0.55).setDepth(3);
      this.tweens.add({ targets: puff, scaleX: 1.8, alpha: 0, duration: 260, onComplete: () => puff.destroy() });
    }
    if (air.tired) {
      b.setVelocityX(tiredVx(b.velocity.x));
      if (!f.tintFill && !f.isTinted) f.setTint(TIRED_TINT);
    }
  }

  /** A partida acaba quando sobra um lutador com vidas. */
  private checkEnd(): void {
    if (this.ended || !this.roster.length) return;
    const left = survivors(this.roster, this.deathsOf, MATCH_DEATH_LIMIT);
    if (left.length > 1) return;
    const winner = this.roster.find((r) => r.id === left[0]);
    this.endMatch(left[0] === this.myId, winner?.name ?? '');
  }

  /** Sino do Luffy (Gear): os braços de borracha pegam o mais perto à frente, até LUFFY_GRAB.reach. */
  private grab() {
    if(this.grabbed || this.ended || this.heldMs) return;
    const {x,y,facing} = this.player;
    const target = nearestInGrab(x,y,facing,this.targets().filter(t=>!isShadow(t) && grabbable(t)));
    if(!target) return;
    if(target instanceof BotFighter && target.grabbing) this.botRelease(target);
    this.grabbed=target;
    const tx=x+facing*LUFFY_GRAB.holdDx;
    if(target instanceof Remote) this.cfg.party?.link.send({t:'grab',to:target.id,x:tx,y});
    else holdLocal(target,tx,y);
  }

  /** Cabeçada (ou soltou): o preso cai e, com dano, leva a cabeçada sem poder defender. */
  private releaseGrab(damage=0) {
    const t=this.grabbed;
    this.grabbed=undefined;
    if(!t)return;
    const dir=this.player.facing;
    if(t instanceof Remote) this.cfg.party?.link.send({t:'release',to:t.id,damage,dir});
    else if(t instanceof Dummy || t instanceof BotFighter){
      dropLocal(t);
      if(damage)this.strike(t,damage,dir,LUFFY_GRAB.knockback,true);
    }
  }

  /** O Sino de um bot Luffy: pega o mais perto à frente (eu, outro bot ou alguém da rede). */
  private botGrab(bot: BotFighter) {
    if(bot.grabbing || bot.ko || this.ended) return;
    const f=bot.f;
    const target = nearestInGrab(f.x,f.y,f.facing,this.botTargets(bot).filter(t=>!isShadow(t) && grabbable(t)));
    if(!target) return;
    const tx=f.x+f.facing*LUFFY_GRAB.holdDx;
    if(target===this.selfTarget){
      if(this.ko || this.invulnerable || this.dodge.on || this.player.transforming || this.heldMs) return;
      this.holdPlayer(tx,f.y);
    } else if(target instanceof Remote) this.cfg.party?.link.send({t:'grab',to:target.id,x:tx,y:f.y});
    else if(target instanceof BotFighter) holdLocal(target,tx,f.y);
    else return;
    bot.grabbing=target;
  }

  private botRelease(bot: BotFighter, damage=0) {
    const t=bot.grabbing;
    bot.grabbing=undefined;
    if(!t)return;
    const dir=bot.f.facing;
    if(t===this.selfTarget){
      if(!this.heldMs)return;
      this.freePlayer();
      if(damage){ this.player.guardUp=false; this.damagePlayer(outgoingDamage(damage),dir,LUFFY_GRAB.knockback); }
    } else if(t instanceof Remote) this.cfg.party?.link.send({t:'release',to:t.id,damage:outgoingDamage(damage),dir});
    else if(t instanceof BotFighter){
      dropLocal(t);
      if(damage && !t.ko) t.hit(outgoingDamage(damage),dir,LUFFY_GRAB.knockback);
    }
  }

  /** Eu preso no Sino de alguém: parado, sem escudo, até a cabeçada (ou o tempo acabar). */
  private holdPlayer(x: number, y: number) {
    this.heldMs=LUFFY_GRAB.maxHoldMs;
    this.player.guardUp=false;
    this.player.disableBody(false,false);
    this.player.setPosition(x,y);
    this.player.anims.pause();
  }

  private freePlayer() {
    if(!this.heldMs)return;
    this.heldMs=0;
    this.player.enableBody(true,this.player.x,this.player.y,true,true);
    this.player.anims.resume();
  }

  /** Em quem o MEU lutador pode bater. */
  private targets(): Target[] {
    if (!this.cfg.party) return this.dummies;
    return [...[...this.remotes.values()].filter((r) => this.alive(r.id)), ...[...this.bots.values()].filter((b) => !b.ko), ...this.enemyShadows(this.player)];
  }

  private onNet(m: NetMsg, from: string): void {
    if ('to' in m && typeof m.to === 'string' && m.to !== this.myId) {
      // Golpe num bot que eu controlo (sou o anfitrião).
      const bot = this.bots.get(m.to);
      if (bot && m.t === 'hit') {
        if (m.sh) this.hitShadow(bot.f, m.sh, m.dmg, m.dir, m.knockback);
        else this.damageBot(bot, m.dmg, m.dir, m.knockback ?? 260);
      }
      return;
    }
    if(m.t==='grab' && !this.ko && !this.ended && !this.invulnerable && !this.grabbed && !this.dodge.on && !this.player.transforming){
      this.holdPlayer(m.x,m.y);
    }else if(m.t==='release' && this.heldMs){
      this.freePlayer();
      // a cabeçada não é defendida: o escudo cai junto com o agarrão
      if(m.damage){ this.player.guardUp=false; this.damagePlayer(m.damage,m.dir,LUFFY_GRAB.knockback); }
    }
    if (m.t === 's') {
      const id = m.id ?? from;
      if (!this.bots.has(id)) this.remotes.get(id)?.apply(m);
    }
    else if (m.t === 'hit') {
      if (m.sh) this.hitShadow(this.player, m.sh, m.dmg, m.dir, m.knockback);
      else this.damagePlayer(m.dmg, m.dir, m.knockback);
    }
    else if (m.t === 'sh') this.syncRemoteShadows(m.id ?? from, m.l);
    else if (m.t === 'ball') {
      const ball = this.spawnKiBall(this.remoteBalls, m.x, m.y, m.dir as 1 | -1, m.size, m.form);
      if (this.remotes.get(m.id ?? from)?.frozen.active) setBodyFrozen(ball, true);
    }
    else if (m.t === 'death') { this.deathsOf.set(m.id, Math.max(m.deaths, this.deathsOf.get(m.id) ?? 0)); this.checkEnd(); }
    else if (m.t === 'freeze') {
      const caster = m.id ?? from;
      if (caster !== this.myId) this.freezePlayer(Math.min(m.ms, THE_WORLD.maxNetMs));
      // Bots que eu simulo param também (menos o próprio Jotaro bot que parou o tempo).
      for (const b of this.bots.values()) if (b.id !== caster && !b.ko) b.frozen.start(Math.min(m.ms, THE_WORLD.maxNetMs));
      for (const r of this.remotes.values()) if (r.id !== caster) r.frozen.start(Math.min(m.ms, THE_WORLD.maxNetMs));
    }
    else if (m.t === 'domain') {
      if (m.to.includes(this.myId) && !this.ko && !this.ended) this.enterDomain(false, Math.min(m.ms, DOMAIN.durationMs));
      for (const id of m.to) { const bot = this.bots.get(id); if (bot) this.pullBot(bot, Math.min(m.ms, DOMAIN.durationMs)); }
    }
    else if (m.t === 'domain-end') this.exitDomain();
  }

  /** Bot meu puxado para o domínio de outro jogador: vai para dentro e volta depois. */
  private pullBot(bot: BotFighter, ms: number, caster = false): void {
    this.buildDomain();
    const back = { x: bot.f.x, y: bot.f.y };
    const slots = domainSlots(1);
    const slot = caster ? slots.caster : slots.targets[0]! + Phaser.Math.Between(-40, 120);
    (bot.f.body as Phaser.Physics.Arcade.Body).reset(slot, DOMAIN.floorY - 10);
    // A volta é feita em stepBots pelo mesmo relógio do prazo (timers atrasam com o jogo lento).
    bot.domainUntil = this.time.now + ms;
    bot.domainBack = back;
  }

  private damagePlayer(dmg: number, dir: number, knockback = 260): void {
    if (this.ko || this.ended || this.invulnerable > 0 || this.dodge.on || this.player.transforming) return;
    if (guardBlocks(this.player, dir)) {
      if (this.blockHit(this.player, this.guard, dmg, dir)) this.showHint('Seu escudo quebrou!');
      return;
    }
    this.controls.resetCombo(); this.releaseGrab(); this.freePlayer();
    if (this.player instanceof Sung) this.noteRevenge(this.player, dir);
    const ko = this.player.takeHit(dmg, dir, knockback);
    // Apanhar também enche um pouco a energia (o Itadori só ganha acertando).
    if (!(this.player instanceof Itadori)) this.player.power.ki = Math.min(this.player.power.maxKi, this.player.power.ki + ENERGY_ON_HIT.taken);
    if (ko) this.knockOut();
  }

  private endMatch(won: boolean, winner = ''): void {
    if (this.ended) return;
    this.releaseGrab(); this.freePlayer(); this.unfreezePlayer();
    this.ended = true;
    this.game.events.emit('match-end', won, winner);
  }

  private knockOut(): void {
    if (this.ko || this.ended) return;
    // Itadori com energia amaldiçoada cheia: Sukuna desperta, a morte não conta.
    if (this.player instanceof Itadori && this.player.cheatDeath()) {
      this.controls.resetCombo(); this.releaseGrab(); this.freePlayer(); this.unfreezePlayer();
      if (this.player.y > this.scale.height) (this.player.body as Phaser.Physics.Arcade.Body).reset(this.spawn.x, this.spawn.y - 20);
      this.invulnerable = 4200;
      this.cameras.main.flash(450, 140, 0, 0);
      this.cameras.main.shake(300, 0.008);
      return;
    }
    if (this.domain) {
      if (this.domain.caster) this.cfg.party?.link.send({ t: 'domain-end' });
      this.exitDomain(false);
    }
    this.ko = true;
    this.controls.resetCombo(); this.releaseGrab(); this.freePlayer(); this.unfreezePlayer();
    if (this.player instanceof Sung) this.dismissSquad(this.player);
    this.player.die();
    this.showHint('K.O.!');
    this.cameras.main.shake(250, 0.01);
    if (this.cfg.party) {
      const deaths = (this.deathsOf.get(this.myId) ?? 0) + 1;
      this.deathsOf.set(this.myId, deaths);
      this.cfg.party.link.send({ t: 'death', id: this.myId, deaths });
      this.checkEnd();
    }
    // tempo para destransformar + animação de queda
    this.time.delayedCall(2300, () => {
      if (this.ended) return;
      if (this.cfg.party && !this.alive(this.myId)) {
        // Eliminado: assiste o resto (os outros continuam lutando).
        this.spectating = true;
        this.player.setVisible(false).disableBody(true, true);
        this.showHint('Você foi eliminado — assistindo a partida');
        return;
      }
      this.player.respawn(this.spawn.x, this.spawn.y - 70, this.player.power.maxHp);
      this.invulnerable = 1200;
      this.ko = false;
    });
  }

  /** Star Platinum: The World — só o inimigo para; o Jotaro e a cena continuam. */
  private timeStop(ms: number): void {
    const { x, y } = this.player;
    const ring = this.add.circle(x, y - 60, 20, 0xb9a6ff, 0.35).setStrokeStyle(4, 0xffffff, 0.9).setDepth(8);
    this.tweens.add({ targets: ring, scale: 30, alpha: 0, duration: 650, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
    this.showHint('Star Platinum: The World!');
    for (const d of this.dummies) d.freeze(ms);
    // Bots (simulados aqui) também param — antes só o desenho dos outros jogadores parava.
    for (const b of this.bots.values()) if (!b.ko) b.frozen.start(ms);
    if (this.cfg.party) {
      for (const r of this.remotes.values()) r.frozen.start(ms);
      this.cfg.party.link.send({ t: 'freeze', ms, id: this.myId });
      // Projéteis que os alvos já tinham lançado também param na minha tela.
      for (const b of this.remoteBalls.getChildren()) setBodyFrozen(b, true);
    }
  }

  /** Fui congelado: não ajo, minhas magias/tiros param, mas continuo levando dano. */
  private freezePlayer(ms: number): void {
    if (this.ko || this.ended || ms <= 0) return;
    this.releaseGrab();
    this.playerFrozen.start(ms);
    setBodyFrozen(this.player, true);
    this.player.anims.pause();
    for (const b of this.kiBalls.getChildren()) setBodyFrozen(b, true);
    this.showHint('O tempo parou!');
  }

  /** Retomada segura: corpo, animação, projéteis e combo voltam ao normal. */
  private unfreezePlayer(): void {
    if (!this.playerFrozen.clear()) return;
    this.resumePlayer();
  }

  private resumePlayer(): void {
    setBodyFrozen(this.player, false);
    this.player.anims.resume();
    if (!this.player.tintFill) this.player.clearTint();
    for (const b of this.kiBalls.getChildren()) setBodyFrozen(b, false);
    this.controls.resetCombo();
  }

  /** Comandos do painel "Ajustes" (só no single). */
  private onTraining(cmd: TrainingCommand): void {
    if (this.cfg.mode !== 'single' || this.ended) return;
    const p = this.player.power;
    switch (cmd.t) {
      case 'settings': {
        const before = this.training;
        this.training = applyPatch(before, cmd.patch);
        if (this.training.dummyHp !== before.dummyHp) for (const d of this.dummies) d.setMaxHp(this.training.dummyHp);
        if (this.training.speed !== before.speed) this.setGameSpeed(this.training.speed);
        break;
      }
      case 'set-hp':
        if (!this.ko) p.hp = fromPct(cmd.pct, p.maxHp, 1);
        break;
      case 'set-ki':
        p.ki = fromPct(cmd.pct, p.maxKi);
        break;
      case 'restore':
        if (!this.ko) p.restore();
        this.guard = new Guard();
        this.dodge = new Dodge();
        this.showHint('Vida e energia restauradas');
        break;
      case 'kill-self':
        if (this.ko) break;
        p.hp = 0;
        this.knockOut();
        break;
      case 'kill-dummies':
        for (const d of this.dummies) d.hit(d.hp, this.player.facing, 300);
        break;
      case 'clear-dummies':
        for (const d of this.dummies) d.destroy();
        this.dummies = [];
        break;
    }
  }

  /** Câmera lenta do treino: física, animações, timers e tweens juntos. */
  private setGameSpeed(speed: number): void {
    this.time.timeScale = speed;
    this.physics.world.timeScale = 1 / speed;
    this.anims.globalTimeScale = speed;
    this.tweens.timeScale = speed;
  }

  private spawnDummy(): void {
    if(this.grabbed)return;
    if (this.dummies.length >= 3) this.dummies.shift()?.destroy();
    const x = this.map
      ? Phaser.Math.Clamp(this.player.x + this.player.facing * 160, 40, ARENA_W - 40)
      : Phaser.Math.Clamp(this.player.x + this.player.facing * 160, 60, this.scale.width - 60);
    this.dummies.push(new Dummy(this, x, this.player.y - 40, this.solids, () => this.training));
    this.showHint('Boneco de treino! Use ataque ou especial');
  }

  private buildTrainingGround(): void {
    const { width, height } = this.scale;
    this.add.image(0, 0, 'training').setOrigin(0).setDisplaySize(width, height).setDepth(-10);
    // The near edge of the stone floor is the only solid surface in this artwork.
    // Só o topo do piso de pedra é chão (borda da frente em ~66% da altura da arte).
    const floorY = height * .665;
    const ground = this.add.rectangle(width / 2, floorY + 30, width, 60, 0, 0);
    this.physics.add.existing(ground, true);
    this.solids.push(ground);
    this.spawn = { x: width / 2, y: floorY };

  }

  /** Mapa escolhido: arte esticada em 960x540 + superfícies medidas (src/game/maps.ts). */
  private buildMap(map: MapDef): void {
    const key = 'map_' + map.id;
    // Laterais extras (telas 19.5:9–21:9): cópia esticada e escurecida atrás do mapa exato.
    // (e em telas mais estreitas que 16:9, a mesma cópia cobre a faixa de cima)
    if (this.ox > 0 || this.oy > 0) this.add.image(-this.ox, -this.oy, key).setOrigin(0).setDisplaySize(ARENA_W + this.ox * 2, ARENA_H + this.oy).setDepth(-11).setTint(0x8a8a9a);
    this.add.image(0, 0, key).setOrigin(0).setDisplaySize(ARENA_W, ARENA_H).setDepth(-10);
    for (const l of map.ledges) {
      // floor: laje grossa (quedas rápidas não atravessam); block: até o fim da tela; platform: só por cima.
      const h = l.kind === 'block' ? ARENA_H + 60 - l.y : l.kind === 'floor' ? 40 : 20;
      const r = this.add.rectangle((l.x0 + l.x1) / 2, l.y + h / 2, l.x1 - l.x0, h, 0, 0);
      this.physics.add.existing(r, true);
      if (l.kind === 'platform') {
        const b = r.body as Phaser.Physics.Arcade.StaticBody;
        b.checkCollision.down = false;
        b.checkCollision.left = false;
        b.checkCollision.right = false;
        r.setData('oneWay', true);
      }
      this.solids.push(r);
    }
    this.spawn = spawnLayout(map, 1)[0]!;
  }

  /** S: em cima de plataforma flutuante, solta o lutador para baixo (a queda usa a animação de cair). */
  private tryDrop(f: Fighter = this.player, c: Controls = this.controls): void {
    if (!this.map || !c.down('drop')) return;
    const body = f.body as Phaser.Physics.Arcade.Body;
    if (!body.blocked.down && !body.touching.down) return;
    if (!this.onPlatform(f)) return;
    f.setData('dropUntil', this.time.now + 260);
    body.setVelocityY(Math.max(body.velocity.y, 120));
  }

  /** Em pé numa plataforma flutuante (dá para descer com S). */
  private onPlatform(f: Fighter): boolean {
    const body = f.body as Phaser.Physics.Arcade.Body | null;
    if (!body) return false;
    const feet = body.bottom;
    return this.solids.some((s) => {
      if (!s.getData('oneWay')) return false;
      const b = s.body as Phaser.Physics.Arcade.StaticBody;
      return Math.abs(b.top - feet) <= 6 && body.right > b.left && body.left < b.right;
    });
  }

  private makeDummyTexture(): void {
    if (this.textures.exists('dummy')) return;
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x5d3a1a).fillRect(26, 70, 8, 40);
    g.fillStyle(0x3b2410).fillRect(10, 106, 40, 6);
    g.fillStyle(0xc9a26b).fillRoundedRect(8, 12, 44, 62, 14);
    g.lineStyle(3, 0x7a5528).strokeRoundedRect(8, 12, 44, 62, 14);
    g.fillStyle(0xd94040).fillCircle(30, 40, 9);
    g.fillStyle(0xffffff).fillCircle(30, 40, 4);
    g.fillStyle(0x7a5528).fillRect(26, 0, 8, 14);
    g.generateTexture('dummy', 60, 112);
    g.destroy();
  }

  override update(_time: number, delta: number): void {
    this.controls.update();
    if (this.training.infiniteHp && !this.ko) this.player.power.hp = this.player.power.maxHp;
    if (this.training.infiniteKi) this.player.power.ki = this.player.power.maxKi;
    this.invulnerable = Math.max(0, this.invulnerable - delta);
    if(this.heldMs>0){ if(delta>=this.heldMs)this.freePlayer(); else this.heldMs-=delta; }
    if (this.playerFrozen.tick(delta)) this.resumePlayer();
    const frozen = this.playerFrozen.active;
    this.dodge.tick(delta);
    if (this.controls.pressed('dodge') && !frozen && !this.heldMs && !this.ko && !this.ended && !this.spectating) {
      if (this.dodge.start()) this.startDodge(this.player);
      else if (!this.dodge.on) this.showHint('Esquiva em ' + (this.dodge.cooldown / 1000).toFixed(1) + 's');
    }
    if (frozen && !this.player.tintFill) this.player.setTint(FROZEN_TINT);
    if (!frozen && !this.heldMs && !this.ko && !this.ended) this.tryDrop();
    // F: defesa. Não vale dentro do domínio de outro (acerto garantido).
    const victimOfDomain = !!this.domain && !this.domain.caster;
    const holdingGuard = (this.controls.down('block') || hasBarrier(this.player)) && !victimOfDomain && !this.ko && !this.ended;
    this.player.wantGuard = holdingGuard && (this.guard.ready || (this.player.guardUp && this.guard.broken <= 0 && this.guard.hp > 0));
    if (this.controls.pressed('block') && this.guard.broken > 0) this.showHint('Escudo quebrado: ' + Math.ceil(this.guard.broken / 1000) + 's');
    if (!frozen && !this.heldMs && !this.spectating && (!this.ended || this.ko)) {
      this.player.update(delta);
      if (!this.ko && !this.ended) this.airControl(this.player, this.controls, this.air);
    }
    this.guard.tick(delta, this.player.guardUp);
    this.stepBots(delta);
    this.stepSquads(delta);
    if (this.ended && !this.ko) this.player.setVelocityX(0);
    if (!frozen && !this.heldMs && !this.ko && !this.ended && this.player instanceof Naruto) {
      for (const target of this.targets()) if (this.player.tryRasenganContact(target.bounds())) break;
    }
    const { width, height } = this.scale;

    // caiu da arena
    // void do multiplayer: caiu da plataforma, morre
    if (this.player.y > height + 120 && !this.ko && !this.ended && !this.spectating) this.knockOut();
    // Boneco que caiu do mapa volta ao ponto de nascimento.
    for (const d of this.dummies) if (d.sprite.y > height + 200) { d.sprite.setPosition(this.spawn.x, this.spawn.y - 60).setVelocity(0, 0); d.hp = d.maxHp; }
    this.tickDomain();
    if (this.combo && this.time.now - this.lastHitAt > COMBO_GAP_MS) { this.combo = 0; this.tweens.add({ targets: this.comboText, alpha: 0, duration: 250 }); }

    const viewX = this.cameras.main.scrollX;
    for (const ball of [...this.kiBalls.getChildren(), ...this.remoteBalls.getChildren(), ...this.botBalls.getChildren()] as Phaser.Physics.Arcade.Sprite[]) {
      const ttl = ball.getData('ttl') as number | undefined;
      if (ttl !== undefined) { if (ttl <= delta) { ball.destroy(); continue; } ball.setData('ttl', ttl - delta); }
      if (ball.x < viewX - 150 || ball.x > viewX + width + 150) ball.destroy();
    }
    for (const ball of this.kiBalls.getChildren().slice() as Phaser.Physics.Arcade.Sprite[]) {
      if (frozen) continue;
      const b = ball.getBounds();
      const t = this.targets().find((tg) => Phaser.Geom.Rectangle.Overlaps(b, tg.bounds()) && beamFresh(ball, tg));
      const hitBox = ball.getData('slash') ? Phaser.Geom.Rectangle.Inflate(Phaser.Geom.Rectangle.Clone(b), -b.width * 0.25, -b.height * 0.3) : b;
      const t2 = t && Phaser.Geom.Rectangle.Overlaps(hitBox, t.bounds()) ? t : undefined;
      if (t2 && !firstBeamHit(ball, t2)) continue;
      if (t2) {
        const beam = ball.getData('beam') !== undefined;
        const slash = !!ball.getData('slash');
        this.strike(t2, ball.getData('dmg') as number, beam ? (ball.flipX ? -1 : 1) : Math.sign(ball.body?.velocity.x ?? 1), slash ? 220 : 260);
        this.landed();
        if (slash) this.slashFx(t2);
        if (!beam) ball.destroy();
      }
    }
    // Projéteis dos outros: o dono aplica o dano; aqui só somem ao tocar alguém.
    for (const ball of this.remoteBalls.getChildren().slice() as Phaser.Physics.Arcade.Sprite[]) {
      if (ball.getData('beam') !== undefined) continue; // o raio atravessa e apaga sozinho
      const bb = ball.getBounds();
      if ((!this.spectating && Phaser.Geom.Rectangle.Overlaps(bb, this.player.getBounds())) || [...this.bots.values()].some((b) => !b.ko && Phaser.Geom.Rectangle.Overlaps(bb, b.bounds()))) ball.destroy();
    }
    this.stepBotBalls();

    for (const d of this.dummies) { d.tick(delta); d.draw(); }
    const wasFrozen = [...this.remotes.values()].some((r) => r.frozen.active);
    for (const r of this.remotes.values()) r.step(delta);
    for (const [k, r] of this.remoteShadows) {
      if (this.time.now - r.seen > 1200) { r.destroy(); this.remoteShadows.delete(k); } else r.step();
    }
    if (wasFrozen && ![...this.remotes.values()].some((r) => r.frozen.active)) {
      for (const ball of this.remoteBalls.getChildren()) setBodyFrozen(ball, false);
    }

    this.sendTimer -= delta;
    const link = this.cfg.party?.link;
    if (link && this.sendTimer <= 0) {
      this.sendTimer = SEND_MS;
      const state = (p: Fighter, id?: string): NetMsg => ({
        t: 's', ...(id ? { id } : {}), x: Math.round(p.x), y: Math.round(p.y), tex: p.frame.texture.key, fr: p.frame.name,
        flip: p.flipX, ox: p.originX, oy: p.originY, scale: p.scaleX, hp: p.hp, hm: p.power.maxHp, en: p.energy, form: p.form,
        ...(p.power.maxKi !== 100 ? { em: p.power.maxKi } : {}),
        ...((p === this.player ? this.dodge : [...this.bots.values()].find((b) => b.f === p)?.dodge)?.on ? { dg: 1 as const } : {}),
        ...(p.guardUp ? { gd: Math.round((p === this.player ? this.guard : [...this.bots.values()].find((b) => b.f === p)?.guard ?? this.guard).pct * 100) / 100 } : {}),
      });
      if (!this.spectating) link.send(state(this.player));
      for (const b of this.bots.values()) if (b.f.visible) link.send(state(b.f, b.id));
      this.sendShadows(link);
    }

    this.drawShields();
    const pw = this.player.power;
    this.hud.update(this.player.hp, this.player.energy, this.player.form, delta, pw.maxHp, pw.maxKi,
      energyBlink(this.player.formTier, isFull(pw.ki, pw.maxKi), this.gate.meter.progress, this.time.now, this.player.chargeUpgrade));
    const hearts = (id: string) => '♥'.repeat(remainingLives(this.deathsOf.get(id) ?? 0)) || 'ELIMINADO';
    for (const p of this.panels) {
      const bot = this.bots.get(p.id), r = this.remotes.get(p.id);
      const name = this.roster.find((x) => x.id === p.id)?.name ?? '';
      if (bot) p.hud.update(bot.f.hp, bot.f.energy, bot.f.form, delta, bot.f.power.maxHp, bot.f.power.maxKi,
        energyBlink(bot.f.formTier, isFull(bot.f.power.ki, bot.f.power.maxKi), bot.gate.meter.progress, this.time.now, bot.f.chargeUpgrade));
      else if (r) p.hud.update(r.hp, r.energy, r.form, delta, r.maxHp, r.maxEn);
      p.lives.setText(name + ' ' + hearts(p.id));
    }
    this.myLives?.setText('VOCÊ ' + hearts(this.myId));
    this.formText.setText(
      this.player.character === 'goku' ? FORM_LABEL[this.player.form as FormId]
      : this.player instanceof Itadori && this.player.divergent ? 'PUNHO DIVERGENTE'
      : this.player instanceof Sung && this.player.squad ? [FORM_TEXT[this.player.form], 'SOMBRAS: ' + SHADOW_NAME[this.player.squad]].filter(Boolean).join(' · ')
      : FORM_TEXT[this.player.form] ?? '');
    this.stockText.setText('');
    if (this.hintTime > 0) {
      this.hintTime -= delta;
      this.hintText.setAlpha(Phaser.Math.Clamp(this.hintTime / 400, 0, 1));
    }
  }

  private spawnKiBall(group: Phaser.Physics.Arcade.Group, x: number, y: number, dir: 1 | -1, size: number, form: string) {
    // Corte do Sukuna: efeito vermelho (quadro mais aberto), alcance médio, igual nas duas telas.
    if (form === 'dismantle') {
      const cut = group.create(x, y, itadoriFxKey('slash'), 2) as Phaser.Physics.Arcade.Sprite;
      cut.setScale(SCALE * 1.05).setData('slash', true).setData('ttl', slashTtlMs());
      cut.setVelocityX(dir * SLASH.speed).setFlipX(dir === -1).setDepth(6);
      return cut;
    }
    // Projéteis com folha de efeito própria (bolinha de mana, Zoltraak, Getsuga).
    const fx = FX_SHOTS[form];
    if (fx && this.textures.exists(fx.tex)) {
      if (form === 'zoltraak' && this.anims.exists('frieren_fx:zoltraak-circle')) {
        // Círculo mágico na ponta do cajado; o feixe sai dele.
        const ring = this.add.sprite(x, y, frierenFxKey('zoltraak-circle'), 0).setDepth(6.5).setDisplaySize(46 * size, 70 * size).setFlipX(dir === -1);
        // O círculo se forma primeiro e fica parado enquanto o raio sai dele; apaga junto com o raio.
        const z = ZOLTRAAK_BEAM;
        ring.play('frieren_fx:zoltraak-circle');
        this.tweens.add({ targets: ring, alpha: 0, delay: z.circleMs + z.growMs + z.holdMs, duration: z.fadeMs, onComplete: () => ring.destroy() });
      }
      const shot = group.create(x, y, fx.tex, 0) as Phaser.Physics.Arcade.Sprite;
      const k = form === 'zoltraak' || form === 'manabolt' ? Math.max(0.7, size) : 1;
      if (form === 'zoltraak') return this.zoltraakBeam(shot, dir, k, fx.anim);
      shot.setDisplaySize(fx.w * k, fx.h * k).setFlipX(dir === -1).setDepth(6);
      if (fx.origin === 0) shot.setOrigin(dir === 1 ? 0 : 1, 0.5);
      if (this.anims.exists(fx.anim)) shot.play({ key: fx.anim, repeat: -1 });
      shot.setVelocityX(dir * fx.speed);
      return shot;
    }
    const ball = group.create(x, y, kiBallTexture(form)) as Phaser.Physics.Arcade.Sprite;
    ball.setScale(SCALE * size);
    // Zoltraak antigo (sem a folha nova): feixe esticado e lilás.
    if (form === 'zoltraak') ball.setScale(SCALE * size * 1.8, SCALE * size * 0.6).setTint(0xd9c8ff);
    ball.setFlipX(dir === -1);
    ball.setVelocityX(dir * KI_BALL_SPEED * (size > 1 ? 0.85 : 1));
    ball.setDepth(6);
    return ball;
  }

  /**
   * Zoltraak: um raio de verdade. Preso ao círculo, estica até o alcance quase na hora, fica aceso
   * um instante e apaga. Atravessa: acerta cada alvo na linha uma vez (beamHits) em vez de sumir.
   */
  private zoltraakBeam(shot: Phaser.Physics.Arcade.Sprite, dir: 1 | -1, k: number, anim: string): Phaser.Physics.Arcade.Sprite {
    const z = ZOLTRAAK_BEAM;
    const h = z.h * k;
    shot.setOrigin(dir === 1 ? 0 : 1, 0.5).setFlipX(dir === -1).setDepth(6).setDisplaySize(24, h);
    // Escondido (e sem acertar) até o círculo terminar de se formar.
    shot.setVisible(false).setData('beam', new Set<unknown>()).setData('ttl', z.circleMs + z.growMs + z.holdMs + z.fadeMs);
    shot.setVelocity(0, 0);
    this.time.delayedCall(z.circleMs, () => {
      if (!shot.active) return;
      shot.setVisible(true);
      if (this.anims.exists(anim)) shot.play({ key: anim, repeat: -1 });
      this.tweens.add({ targets: shot, displayWidth: z.range * k, duration: z.growMs, ease: 'Cubic.easeOut' });
      this.tweens.add({ targets: shot, alpha: 0, displayHeight: h * 0.3, delay: z.growMs + z.holdMs, duration: z.fadeMs });
    });
    return shot;
  }

  // ── Combate: acerto, combo, pausa de impacto e energia ────────────────────────

  /** Golpe corpo a corpo do meu lutador (todos os personagens passam por aqui). */
  private landMelee(rect: Phaser.Geom.Rectangle, dmg: number, dir: number, kb: number, opts: MeleeOpts): void {
    // Intangível na esquiva: golpe que começou antes não acerta.
    if (this.dodge.on) return;
    let hits = 0;
    for (const t of this.targets()) {
      if (!Phaser.Geom.Rectangle.Overlaps(rect, t.bounds())) continue;
      hits++;
      this.strike(t, dmg, dir, kb, !!opts.blackFlash);
      if (opts.blackFlash) this.blackFlashFx(t);
      else if (opts.kokusen) { this.burst(t, BLUE, 26); this.fx(t, 'echo', 0.55); }
      if (opts.divergent) {
        // Punho Divergente: o mesmo golpe "atrasado" acerta sozinho logo depois.
        this.time.delayedCall(DIVERGENT.delayMs, () => {
          if (this.ended || this.ko || !t.hp || !this.targets().includes(t)) return;
          this.fx(t, 'echo', 0.7);
          this.strike(t, divergentExtra(dmg), dir, 70);
          if (this.player instanceof Itadori) this.player.onLandHit(opts, true);
        });
      }
    }
    if (hits) this.landed(opts);
  }

  /** Dano que sai (escala geral + queda do combo), pausa de impacto e contador. */
  private strike(t: Target, base: number, dir: number, kb: number, heavy = false, fixed = false): number {
    const now = this.time.now;
    if (!fixed) {
      this.combo = now - this.lastHitAt <= COMBO_GAP_MS ? this.combo + 1 : 1;
      this.lastHitAt = now;
    }
    const dmg = outgoingDamage(base, fixed ? 1 : this.combo);
    t.hit(dmg, dir, kb);
    if (!fixed) this.hitstop(hitstopMs(base, heavy));
    if (this.combo >= 2 && !fixed) {
      this.comboText.setText(this.combo + ' HITS').setAlpha(1).setScale(1.25);
      this.tweens.add({ targets: this.comboText, scale: 1, duration: 120 });
    }
    return dmg;
  }

  /** Acertou um golpe: só o Itadori ganha energia assim (energia amaldiçoada); os outros carregam com C. */
  private landed(opts: MeleeOpts = {}): void {
    const p = this.player;
    if (p instanceof Itadori) p.onLandHit(opts);
  }

  /** Pausa de impacto: física e animação do meu lutador param por alguns ms. */
  private hitstop(ms: number): void {
    const now = this.time.now;
    if (now < this.hitstopUntil) return;
    this.hitstopUntil = now + ms;
    this.physics.world.pause();
    this.player.anims.pause();
    this.time.delayedCall(ms, () => {
      this.physics.world.resume();
      if (!this.playerFrozen.active && !this.heldMs) this.player.anims.resume();
    });
  }

  private center(t: Target) {
    const b = t.bounds();
    return { x: b.centerX, y: b.centerY };
  }

  /** Anel de energia saindo do alvo (Punho Divergente / soco azul). */
  private burst(t: Target, color: number, r: number): void {
    const { x, y } = this.center(t);
    const ring = this.add.circle(x, y, r * 0.4, color, 0.35).setStrokeStyle(4, color, 0.95).setDepth(9).setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({ targets: ring, scale: 2.6, alpha: 0, duration: 260, ease: 'Cubic.easeOut', onComplete: () => ring.destroy() });
  }

  /** Kokusen: clarão, raios vermelhos e pretos, tela tremendo. */
  private blackFlashFx(t: Target): void {
    const { x, y } = this.center(t);
    this.cameras.main.flash(140, 255, 30, 30);
    this.cameras.main.shake(260, 0.012);
    const g = this.add.graphics().setDepth(9);
    for (let i = 0; i < 9; i++) {
      const a = (Math.PI * 2 * i) / 9 + Math.random() * 0.5;
      let px = x, py = y;
      g.lineStyle(i % 3 === 0 ? 5 : 3, i % 2 ? RED : 0x1a0000, 1).beginPath().moveTo(px, py);
      for (let k = 0; k < 4; k++) {
        px += Math.cos(a) * 22 + (Math.random() - 0.5) * 26;
        py += Math.sin(a) * 22 + (Math.random() - 0.5) * 26;
        g.lineTo(px, py);
      }
      g.strokePath();
    }
    this.burst(t, RED, 40);
    this.tweens.add({ targets: g, alpha: 0, duration: 380, delay: 90, onComplete: () => g.destroy() });
    const txt = this.add.text(x, y - 70, 'KOKUSEN!', { fontFamily: 'monospace', fontSize: '30px', fontStyle: 'bold', color: '#ff3030' })
      .setOrigin(0.5).setStroke('#000', 6).setDepth(41);
    this.tweens.add({ targets: txt, y: y - 110, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => txt.destroy() });
  }

  /** Efeito do Itadori tocado uma vez sobre o alvo (echo = 2º impacto azul, slash = corte). */
  private fx(t: Target, name: 'echo' | 'slash', scale: number, angle = 0): void {
    const { x, y } = this.center(t);
    if (!this.anims.exists('itadori_fx:' + name)) return;
    const s = this.add.sprite(x, y, itadoriFxKey(name), 0).setScale(scale).setAngle(angle).setDepth(9);
    s.setOrigin(0.5, name === 'echo' ? 0.5 : 0.5).play('itadori_fx:' + name);
    s.once('animationcomplete', () => s.destroy());
  }

  /** Corte do Sukuna riscando o alvo, cada vez num ângulo. */
  private slashFx(t: Target): void {
    this.fx(t, 'slash', 0.55, Phaser.Math.Between(-50, 50));
  }

  // ── Expansão de Domínio do Sukuna ──────────────────────────────────────────

  /** Alvos dentro do raio do Sukuna (bonecos ou o outro jogador). */
  private domainTargets(radius: number = DOMAIN.radius): Target[] {
    const { x, y } = this.player;
    void radius;
    return this.targets().filter((t) => t.hp > 0 && inDomainRange(x, y - 60, this.center(t).x, this.center(t).y));
  }

  /** Sukuna lançou: puxa quem está no raio para dentro do domínio. */
  private openDomain(): void {
    const caught = this.domainTargets();
    if (!caught.length || this.domain) return;
    this.enterDomain(true, DOMAIN.durationMs, caught);
    const ids = caught.filter((t): t is Remote => t instanceof Remote).map((r) => r.id);
    if (ids.length) this.cfg.party?.link.send({ t: 'domain', ms: DOMAIN.durationMs, to: ids });
  }

  /** Monta uma vez a área separada: fundo (arte ou desenhado), chão e domo. */
  private buildDomain(): void {
    if (this.domainBuilt) return;
    this.domainBuilt = true;
    const x0 = DOMAIN.originX, w = DOMAIN.width, floor = DOMAIN.floorY, H = ARENA_H;
    const margin = 220;
    if (this.textures.exists(ITADORI_IMAGES.domain.key)) {
      const bd = domainBackdrop(margin, H);
      this.add.image(bd.x, bd.y, ITADORI_IMAGES.domain.key).setOrigin(0).setDisplaySize(bd.w, bd.h).setDepth(-10);
    } else {
      const g = this.add.graphics().setDepth(-10);
      g.fillGradientStyle(0x2a0005, 0x2a0005, 0x7a0a12, 0x7a0a12, 1).fillRect(x0 - margin, 0, w + margin * 2, floor);
      g.fillStyle(0x120004, 1).fillRect(x0 - margin, floor, w + margin * 2, H - floor);
      g.fillStyle(0x4a0008, 1).fillEllipse(x0 + w / 2, floor + 40, w * 0.95, 70);
      // Santuário: silhueta de templo com telhados em camadas.
      const cx = x0 + w / 2;
      g.fillStyle(0x0a0002, 1);
      g.fillRect(cx - 90, floor - 170, 180, 170);
      for (let i = 0; i < 3; i++) {
        const yy = floor - 170 - i * 46, half = 150 - i * 34;
        g.fillTriangle(cx - half, yy, cx + half, yy, cx, yy - 40);
        g.fillRect(cx - half * 0.6, yy - 6, half * 1.2, 8);
      }
      g.fillStyle(0x8a0010, 1).fillRect(cx - 22, floor - 70, 44, 70);
      for (let i = 0; i < 14; i++) g.fillStyle(0xeae0d0, 0.85).fillCircle(x0 + 40 + Math.random() * (w - 80), floor + 12 + Math.random() * 30, 3 + Math.random() * 5);
    }
    const ground = this.add.rectangle(x0 + w / 2, floor + 20, w, 40, 0, 0);
    this.physics.add.existing(ground, true);
    this.physics.add.collider(this.player, ground);
    for (const d of this.dummies) this.physics.add.collider(d.sprite, ground);
    for (const b of this.bots.values()) this.physics.add.collider(b.f, ground);
    ground.setData('domainFloor', true);
    this.solids.push(ground);
  }

  /** Entra no domínio: quem lançou fica à esquerda, os puxados à direita, todos dentro do domo. */
  private enterDomain(caster: boolean, ms: number, caught: Target[] = []): void {
    if (this.domain) return;
    this.buildDomain();
    const { width, height } = this.scale;
    const local = caught.filter((t): t is Dummy | BotFighter => t instanceof Dummy || t instanceof BotFighter);
    const slots = domainSlots(Math.max(1, local.length));
    const back: DomainState['back'] = [{ obj: this.player, x: this.player.x, y: this.player.y }];
    this.releaseGrab(); this.freePlayer();
    this.physics.world.setBounds(DOMAIN.originX - this.ox, -this.oy, width, height);
    this.physics.world.setBoundsCollision(true, true, false, false);
    (this.player.body as Phaser.Physics.Arcade.Body).reset(caster ? slots.caster : slots.targets[0]!, DOMAIN.floorY - 10);
    local.forEach((d, i) => {
      if (d instanceof BotFighter) d.domainUntil = this.time.now + ms;
      back.push({ obj: d.sprite, x: d.sprite.x, y: d.sprite.y });
      (d.sprite.body as Phaser.Physics.Arcade.Body).reset(slots.targets[i]!, DOMAIN.floorY - 10);
    });
    this.cameras.main.setScroll(DOMAIN.originX - this.ox, -this.oy);
    this.cameras.main.flash(500, 60, 0, 0);
    const cx = DOMAIN.originX + DOMAIN.width / 2;
    // Domo (effects/dome) crescendo em volta de todos; o último quadro fica.
    const dome = this.add.sprite(cx, DOMAIN.floorY + 4, itadoriFxKey('dome'), 0).setOrigin(0.5, 280 / 300).setScale(4.6).setAlpha(0.6).setDepth(-5);
    if (this.anims.exists('itadori_fx:dome')) dome.play('itadori_fx:dome');
    const title = this.add.text(width / 2, 120, 'EXPANSÃO DE DOMÍNIO\nSANTUÁRIO MALEVOLENTE', { fontFamily: 'monospace', fontSize: '24px', fontStyle: 'bold', align: 'center', color: '#ff4a5a' })
      .setOrigin(0.5).setStroke('#000', 6).setDepth(41).setScrollFactor(0);
    this.tweens.add({ targets: title, alpha: 0, delay: 1500, duration: 600 });
    this.domain = { caster, until: this.time.now + ms, nextTick: this.time.now + 700, back, fx: [dome, title] };
    if (!caster) this.showHint('Você foi puxado para o domínio do Sukuna!');
  }

  /** Cortes garantidos dentro do domo; ao acabar, todos voltam ao mapa. */
  private tickDomain(): void {
    const d = this.domain;
    if (!d) return;
    const now = this.time.now;
    if (now >= d.until) { this.exitDomain(); return; }
    if (!d.caster || now < d.nextTick) return;
    d.nextTick = now + DOMAIN.tickMs;
    for (const t of this.targets()) {
      if (t.hp <= 0 || this.center(t).x < DOMAIN.originX - 100) continue;
      this.strike(t, DOMAIN.tickDmg, Math.random() < 0.5 ? -1 : 1, 40, false, true);
      this.slashFx(t);
    }
  }

  /** Sai do domínio. `restore` = devolver cada um à posição de antes (não ao morrer). */
  private exitDomain(restore = true): void {
    const d = this.domain;
    if (!d) return;
    this.domain = undefined;
    for (const o of d.fx) o.destroy();
    for (const b of this.bots.values()) if (d.back.some((x) => x.obj === b.f)) { b.domainUntil = 0; b.domainBack = undefined; }
    // Limites da arena antes de trazer todos de volta: Body.reset prende o corpo nos limites atuais.
    const { width, height } = this.scale;
    if (this.map) this.physics.world.setBounds(-this.ox, -this.oy, width, height);
    else this.physics.world.setBounds(0, 0, width, height);
    this.physics.world.setBoundsCollision(...worldBoundsCollision(this.cfg.mode, this.map));
    for (const b of d.back) {
      if (!restore && b.obj === this.player) continue;
      (b.obj.body as Phaser.Physics.Arcade.Body).reset(b.x, b.y - 10);
    }
    this.cameras.main.setScroll(this.map ? -this.ox : 0, this.map ? -this.oy : 0);
    this.cameras.main.flash(250, 40, 0, 0);
  }

  // ── Sung: sombras invocadas ────────────────────────────────────────────────

  /** Liga o Q do Sung (jogador ou bot) às sombras que esta cena cria e controla. */
  private wireSung(f: Sung, ownerId: string, enemies: () => Target[], mine: boolean): void {
    const squad = new Squad(f, ownerId, enemies, mine);
    this.squads.set(f, squad);
    f.on('summon', (kind: ShadowKind, count: number) => this.summon(squad, kind, count));
    f.on('dismiss', () => this.dismissSquad(f));
  }

  /** Sombras saem da poça na frente do Sung (as antigas se desfazem). */
  private summon(squad: Squad, kind: ShadowKind, count: number): void {
    const o = squad.owner;
    this.dismissSquad(o);
    const [lo, hi] = this.map ? this.arenaX : [20, this.scale.width - 20];
    for (let i = 0; i < count; i++) {
      const x = Phaser.Math.Clamp(o.x + o.facing * (70 + i * 60), lo + 30, hi - 30);
      const s = new Shadow(this, x, o.y, kind, i, squad.newId(), o.facing);
      this.addSolidColliders(s);
      s.on('melee', (rect: Phaser.Geom.Rectangle, dmg: number, dir: number, kb: number) => {
        for (const t of squad.enemies()) {
          if (t.hp <= 0 || !Phaser.Geom.Rectangle.Overlaps(rect, t.bounds())) continue;
          // Golpe das sombras não conta no combo do Sung (nem segura a tela).
          if (squad.mine) this.strike(t, dmg, dir, kb, false, true);
          else t.hit(outgoingDamage(dmg), dir, kb);
        }
      });
      squad.shadows.push(s);
    }
    if (squad.mine) this.cameras.main.shake(120, 0.003);
  }

  /** Todas as sombras do Sung se desfazem (Q de novo, sem energia ou ele caiu). */
  private dismissSquad(owner: Sung): void {
    const squad = this.squads.get(owner);
    if (!squad) return;
    for (const s of squad.shadows) s.vanish();
    owner.squad = undefined;
  }

  /** Apanhou: as sombras vão atrás de quem bateu (o mais perto do lado de onde veio o golpe). */
  private noteRevenge(owner: Sung, dir: number): void {
    const squad = this.squads.get(owner);
    if (!squad?.live.length) return;
    const foes = this.shadowFoes(squad).filter((f) => (f.x - owner.x) * dir <= 20);
    const best = foes.sort((a, b) => Math.abs(a.x - owner.x) - Math.abs(b.x - owner.x))[0];
    if (!best) return;
    squad.revengeId = best.id;
    squad.revengeAt = this.time.now;
  }

  /** Inimigos (lutadores, não sombras) que as sombras de um Sung enxergam. */
  private shadowFoes(squad: Squad): ShadowFoe[] {
    return squad.enemies().filter((t) => t.hp > 0 && !isShadow(t)).map((t, i) => {
      const r = t.bounds();
      const id = t === this.selfTarget ? this.myId : t instanceof Remote || t instanceof BotFighter ? t.id : 'alvo' + i;
      return { id, x: r.centerX, y: r.bottom };
    });
  }

  /** Golpe numa sombra minha (ou de um bot meu) que veio de outro aparelho. */
  private hitShadow(owner: Fighter, sid: string, dmg: number, dir: number, kb = 260): void {
    if (!(owner instanceof Sung)) return;
    this.squads.get(owner)?.shadows.find((s) => s.sid === sid)?.hit(dmg, dir, kb);
  }

  /** IA, gasto de energia e volta para perto do dono, a cada quadro. */
  private stepSquads(delta: number): void {
    const { height } = this.scale;
    for (const squad of this.squads.values()) {
      const o = squad.owner;
      squad.shadows = squad.shadows.filter((s) => s.active);
      const live = squad.live;
      o.squad = live[0]?.kind;
      if (!live.length) continue;
      // Quanto mais tempo em campo, mais mana vai embora; zerou, elas somem.
      if (!this.ended) {
        o.power.ki = Math.max(0, o.power.ki - shadowDrain(live.map((s) => s.kind), delta));
        if (o.power.ki <= 0) {
          this.dismissSquad(o);
          if (squad.mine) this.showHint('Sem mana: as sombras se desfizeram');
          continue;
        }
      }
      const revenge = this.time.now - squad.revengeAt < SHADOW_REVENGE_MS ? squad.revengeId : undefined;
      const target = o.hp > 0 && !this.ended ? pickShadowTarget({ x: o.x, y: o.y }, this.shadowFoes(squad), revenge) : undefined;
      for (const s of live) {
        if (s.y > height + 100 || Math.abs(s.x - o.x) > SHADOW_TELEPORT) {
          s.warp(o.x - o.facing * 60, o.y - 30);
          this.pool(s.x, o.y);
        }
        const b = s.body as Phaser.Physics.Arcade.Body;
        const intent = shadowThink(s.kind, { x: s.x, y: s.y, ground: b.blocked.down || b.touching.down, ready: s.ready, slot: s.slot },
          { x: o.x, y: o.y, facing: o.facing }, target);
        s.step(delta, intent);
      }
    }
  }

  /** Poça de sombra no chão (quando uma sombra reaparece do lado do Sung). */
  private pool(x: number, y: number): void {
    if (!this.anims.exists('sung_fx:poca')) return;
    const p = this.add.sprite(x, y, 'sung_fx_poca', 0).setScale(SUNG_SCALE).setOrigin(0.5, SUNG_FEET_Y / 300).setDepth(4.3).play('sung_fx:poca');
    p.once('animationcomplete', () => p.destroy());
  }

  /** Manda as sombras de cada Sung daqui (lista vazia uma vez quando todas somem). */
  private sendShadows(link: PartyLink): void {
    for (const squad of this.squads.values()) {
      if (squad.owner === this.player && this.spectating) continue;
      const list = squad.shadows.filter((s) => s.active);
      if (!list.length && !squad.sent) continue;
      link.send({
        t: 'sh', ...(squad.mine ? {} : { id: squad.ownerId }),
        l: list.map((s) => [s.sid, s.kind, Math.round(s.x), Math.round(s.y), s.frame.texture.key, s.frame.name, s.flipX ? 1 : 0, s.alive ? Math.ceil(s.hp) : 0]),
      });
      squad.sent = list.length > 0;
    }
  }

  /** Lista de sombras de um Sung de outro aparelho: cria, move e apaga as que sumiram. */
  private syncRemoteShadows(owner: string, list: Extract<NetMsg, { t: 'sh' }>['l']): void {
    if (this.bots.has(owner) || owner === this.myId) return;
    const now = this.time.now;
    const keep = new Set<string>();
    for (const e of list) {
      const key = owner + ':' + e[0];
      keep.add(key);
      let r = this.remoteShadows.get(key);
      if (!r) {
        const kind = (e[1] in SHADOWS ? e[1] : 'soldado') as ShadowKind;
        r = new RemoteShadow(this, this.cfg.party!.link, owner, e[0], kind, e[2], e[3]);
        this.remoteShadows.set(key, r);
      }
      r.apply(e, now);
    }
    for (const [key, r] of this.remoteShadows) if (key.startsWith(owner + ':') && !keep.has(key)) { r.destroy(); this.remoteShadows.delete(key); }
  }

  private showHint(text: string): void {
    this.hintText.setText(text);
    this.hintTime = 2200;
  }
}
