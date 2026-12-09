import * as Phaser from 'phaser';
import { FORM_SHEETS } from '../sheets';
import { GAME_ASSETS } from '../assets';
import { FIGHTER_STRIPS, SCREEN_IMAGES } from '../fighterAssets';
import type { FormId } from '../forms';
import { FORM_IDS, FORM_LABEL, KI_BALL_DAMAGE, RESPAWN_FALL_DAMAGE, attackDamage } from '../forms';
import { Player, SCALE } from '../entities/Player';
import { FRIEREN_STRIPS, Frieren, frierenStripKey } from '../entities/Frieren';
import { Luffy } from '../entities/Luffy';
import { Jotaro } from '../entities/Jotaro';
import { Itadori, type MeleeOpts } from '../entities/Itadori';
import { DIVERGENT, DOMAIN, ITADORI_IMAGES, ITADORI_SHEETS, SLASH, divergentExtra, domainBackdrop, domainSlots, inDomainRange, itadoriFxKey, itadoriKey, slashTtlMs } from '../itadoriRules';
import { COMBO_GAP_MS, DUMMY_HP, ENERGY_ON_HIT, hitstopMs, outgoingDamage } from '../balance';
import { FreezeState, JOTARO_DEATH_PATHS, JOTARO_STRIP_PATHS, THE_WORLD, jotaroStripKey } from '../jotaroRules';
import { MATCH_DEATH_LIMIT, remainingLives } from '../combatRules';
import { Naruto } from '../entities/Naruto';
import { OVERRIDE_ANCHOR, SPRITE_OVERRIDES, stripFrameWidth } from '../spriteOverrides';
import { Controls } from '../input';
import { Hud } from '../ui/Hud';
import type { CharacterId, NetLink, NetMsg } from '../net';
import { spriteSizeCorrection, worldBoundsCollision } from '../spriteGeometry';
import { ARENA_H, ARENA_W, DEFAULT_GRAVITY, findMap, mapImage, resolveMap, spawnPoints, type MapDef } from '../maps';

export interface GameConfig {
  mode: 'single' | 'multi';
  character: CharacterId;
  net?: NetLink;
  /** Id do mapa (src/game/maps.ts). Online vale o do anfitrião; no treino, vazio = campo de treino. */
  map?: string;
}

type Fighter = Player | Naruto | Luffy | Frieren | Jotaro | Itadori;
interface Target {
  bounds(): Phaser.Geom.Rectangle;
  hit(dmg: number, dir: number, knockback?: number): void;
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
  hp = DUMMY_HP;
  readonly frozen = new FreezeState();
  private bar: Phaser.GameObjects.Graphics;
  constructor(private scene: Phaser.Scene, x: number, y: number, colliders: Phaser.GameObjects.GameObject[]) {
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
      this.scene.time.delayedCall(1000, () => (this.hp = DUMMY_HP));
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
    this.bar.fillStyle(this.hp > 30 ? 0x4cd964 : 0xff4444).fillRect(x - 31, y - 117, 62 * (this.hp / DUMMY_HP), 6);
  }
  destroy() {
    this.sprite.destroy();
    this.bar.destroy();
  }
}

/** O outro jogador (multiplayer): só desenha o que chega pela rede. */
class Remote implements Target {
  sprite: Phaser.GameObjects.Sprite;
  hp = 150;
  maxHp = 150;
  energy = 0;
  form = 'normal';
  /** Tempo parado do outro jogador (só visual aqui; quem congela de fato é o aparelho dele). */
  readonly frozen = new FreezeState();
  private tx = 0;
  private ty = 0;
  constructor(private scene: Phaser.Scene, private net: NetLink, x: number, y: number) {
    this.sprite = scene.add.sprite(x, y, net.remoteCharacter === 'frieren' ? frierenStripKey('sleepy/idle') : net.remoteCharacter === 'jotaro' ? jotaroStripKey('base', 'idle') : net.remoteCharacter === 'itadori' ? itadoriKey('base', 'idle') : net.remoteCharacter === 'naruto' ? 'naruto_idle' : net.remoteCharacter === 'luffy' ? 'luffy_idle' : 'movement_walk', 0).setScale(SCALE).setDepth(4);
    this.sprite.setOrigin(0.5, OVERRIDE_ANCHOR.feetY / OVERRIDE_ANCHOR.h);
    this.tx = x;
    this.ty = y;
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
    this.form = m.form;
  }
  step(delta: number) {
    if (this.frozen.tick(delta)) this.sprite.clearTint();
    else if (this.frozen.active && !this.sprite.tintFill) this.sprite.setTint(FROZEN_TINT);
    // Entrou/saiu da Expansão de Domínio (área longe do mapa): pula direto, sem rastro.
    if (Math.abs(this.tx - this.sprite.x) > 1500) this.sprite.setPosition(this.tx, this.ty);
    this.sprite.x += (this.tx - this.sprite.x) * 0.45;
    this.sprite.y += (this.ty - this.sprite.y) * 0.45;
  }
  bounds() {
    const w = 55 * SCALE, h = 180 * SCALE;
    return new Phaser.Geom.Rectangle(this.sprite.x - w / 2, this.sprite.y - h, w, h);
  }
  hit(dmg: number, dir: number, knockback = 260) {
    this.net.send({ t: 'hit', dmg, dir, knockback });
    this.sprite.setTintFill(0xffffff);
    this.scene.time.delayedCall(70, () => this.sprite.clearTint());
  }
}

const SINGLE_HINTS: Record<CharacterId, string> = {
  naruto: 'Rasengan/Rasenshuriken · K Sábio · G 1 cauda',
  luffy: 'Bazooka/Gatling/Sino · K Haki · G Gear Second',
  frieren: 'magia (Zoltraak no cajado) · K despertar · G cajado',
  jotaro: 'investida / The World (K) / ORA (G) · K Star Platinum · G Ultimate',
  goku: 'ki (segure) · G SSJ · K Kaioken',
  itadori: 'Punho Divergente / Kokusen (Q de novo no impacto) / Domínio · K Shibuya · S descer',
};
const FORM_TEXT: Record<string, string> = {
  staff: 'CAJADO', sleepy: 'SONOLENTA', awake: 'DESPERTA', sage: 'MODO SÁBIO', kyubi: '1 CAUDA',
  haki: 'HAKI', gear: 'GEAR SECOND', quick: 'STAR PLATINUM', ultimate: 'STAR PLATINUM · ULTIMATE',
  shibuya: 'SHIBUYA', sukuna: 'RYOMEN SUKUNA',
};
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

export class GameScene extends Phaser.Scene {
  private cfg!: GameConfig;
  private grabbed: Dummy | Remote | undefined;
  private heldMs = 0;
  private controls!: Controls;
  private player!: Fighter;
  private spawn = { x: 480, y: 300 };
  private kiBalls!: Phaser.Physics.Arcade.Group;
  private remoteBalls!: Phaser.Physics.Arcade.Group;
  private solids: Phaser.GameObjects.GameObject[] = [];
  private dummies: Dummy[] = [];
  /** Mapa da partida (undefined = campo de treino original). */
  private map: MapDef | undefined;
  /** S: até quando o lutador atravessa plataformas flutuantes para descer. */
  private dropUntil = 0;
  private remote: Remote | undefined;
  private hud!: Hud;
  private enemyHud?: Hud;
  private hintText!: Phaser.GameObjects.Text;
  private formText!: Phaser.GameObjects.Text;
  private hintTime = 0;
  private sendTimer = 0;
  private ko = false;
  private deaths = 0;
  private enemyDeaths = 0;
  private ended = false;
  private invulnerable = 0;
  private ownPick: CharacterId | undefined;
  private otherPick: CharacterId | undefined;
  private stockText!: Phaser.GameObjects.Text;
  private offNet?: () => void;
  /** Margem extra de cada lado quando a tela é mais larga que 16:9 (arena fica centralizada). */
  private ox = 0;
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

  constructor() {
    super('GameScene');
  }

  init(data: GameConfig): void {
    this.cfg = data;
    this.grabbed = undefined; this.heldMs = this.invulnerable = 0;
    this.solids = [];
    this.dummies = [];
    this.remote = undefined;
    this.playerFrozen = new FreezeState();
    this.combo = 0; this.lastHitAt = -99999; this.hitstopUntil = 0; this.domain = undefined; this.domainBuilt = false;
    this.ko = false; this.deaths = 0; this.enemyDeaths = 0; this.ended = false; this.ownPick = undefined; this.otherPick = undefined;
  }

  preload(): void {
    for (const id of FORM_IDS) {
      const { body, aura, shot } = FORM_SHEETS[id];
      for (const sheet of [body, aura, shot]) {
        if (sheet) this.load.spritesheet(sheet.texture, GAME_ASSETS[sheet.texture] ?? sheet.file, { frameWidth: sheet.w, frameHeight: sheet.h });
      }
      this.load.image(kiBallTexture(id), GAME_ASSETS[kiBallTexture(id)] ?? '');
    }
    for (const sheet of new Map(SPRITE_OVERRIDES.map((s) => [s.texture, s])).values()) {
      this.load.spritesheet(sheet.texture, sheet.url, { frameWidth: OVERRIDE_ANCHOR.w, frameHeight: OVERRIDE_ANCHOR.h });
    }
    const newSheets = ['naruto_walk','naruto_run','naruto_air','naruto_combo','sage_punch','sage_combo',
      'luffy_kick','luffy_haki_kick','luffy_gear_kick','bell','gatling','frieren_idle','frieren_walk',
      'frieren_run','frieren_air','frieren_cast','staff_walk','staff_run','staff_air','summon'];
    for(const key of newSheets) this.load.spritesheet(key,'/fighters-v2/'+key+'.webp',{frameWidth:256,frameHeight:300});
    this.load.image('hud_frieren','/fighters-v2/hud.webp');
    // frieren_mana.png: rebuilt from the new art with boots centred like frieren_idle (x≈142) and feet at y=460.
    for (const [key, file] of [['frieren_mana', 'frieren_mana.png'], ['frieren_hold', 'frieren_hold.webp']] as const) {
      this.load.spritesheet(key, '/fighters-v2/' + file, { frameWidth: 256, frameHeight: 512 });
    }
    // Frieren sonolenta / desperta / cajado: folhas de 4 quadros 256x300, pés em 280.
    for (const path of FRIEREN_STRIPS) {
      this.load.spritesheet(frierenStripKey(path), '/fighters-v2/frieren/' + path + '.webp', { frameWidth: 256, frameHeight: 300 });
    }
    // Jotaro: base / rápido (K) / ultimate (G), folhas de 4 quadros 256x300, pés em 280.
    for (const { key, url } of [...JOTARO_STRIP_PATHS, ...JOTARO_DEATH_PATHS]) this.load.spritesheet(key, url, { frameWidth: 256, frameHeight: 300 });
    this.load.image('hud_jotaro', '/fighters-v2/jotaro/hud.webp');
    // Itadori: tiras 256x300 (pés em 280), técnicas, efeitos, fundo do domínio e HUD.
    for (const sh of ITADORI_SHEETS) this.load.spritesheet(sh.key, sh.url, { frameWidth: sh.frameWidth, frameHeight: sh.frameHeight });
    for (const img of Object.values(ITADORI_IMAGES)) this.load.image(img.key, img.url);
    this.load.image('ki_ball_magic','/fighters-v2/magic.webp');
    this.load.image('ki_ball_zoltraak','/fighters-v2/magic.webp');
    for (const [tex, url] of Object.entries(FIGHTER_STRIPS)) {
      if(newSheets.includes(tex) || ['luffy_gear_elastic','luffy_haki_gatling_a','luffy_haki_gatling_b'].includes(tex)) continue;
      this.load.spritesheet(tex, url, { frameWidth: stripFrameWidth(tex), frameHeight: OVERRIDE_ANCHOR.h });
    }
    this.load.image('hud_naruto', SCREEN_IMAGES.hud_naruto);
    this.load.image('hud_goku', SCREEN_IMAGES.hud_goku);
    const map = this.cfg.mode === 'multi' ? resolveMap(this.cfg.map) : findMap(this.cfg.map);
    if (map) this.load.image('map_' + map.id, mapImage(map.id));
    this.load.image('training', SCREEN_IMAGES.training);
    this.load.image('hud_luffy', SCREEN_IMAGES.hud_luffy);
    this.load.image('ki_ball_rasenshuriken', FIGHTER_STRIPS['rasenshuriken'] ?? '');
  }

  create(): void {
    const { width, height } = this.scale;
    this.controls = new Controls(this,this.cfg.mode==='single');
    Frieren.createAnimations(this);
    Player.createAnimations(this);
    Naruto.createAnimations(this);
    Luffy.createAnimations(this);
    Jotaro.createAnimations(this);
    Itadori.createAnimations(this);
    this.makeDummyTexture();

    this.map = this.cfg.mode === 'multi' ? resolveMap(this.cfg.map) : findMap(this.cfg.map);
    this.ox = this.map ? (width - ARENA_W) / 2 : 0;
    this.physics.world.gravity.y = this.map?.gravity ?? DEFAULT_GRAVITY;
    if (this.map) {
      // Coordenadas do mapa continuam 0..960 em qualquer aparelho; a câmera centraliza.
      this.cameras.main.setScroll(-this.ox, 0);
      this.physics.world.setBounds(-this.ox, 0, width, height);
      this.buildMap(this.map);
    } else this.buildTrainingGround();

    const C = this.cfg.character === 'itadori' ? Itadori : this.cfg.character === 'jotaro' ? Jotaro : this.cfg.character === 'frieren' ? Frieren : this.cfg.character === 'naruto' ? Naruto : this.cfg.character === 'luffy' ? Luffy : Player;
    this.player = new C(this, this.spawn.x, this.spawn.y, this.controls);
    this.player.setDepth(5);
    // Plataformas flutuantes deixam de segurar o lutador enquanto ele desce com S.
    const holds = (_p: unknown, s: unknown) => !((s as Phaser.GameObjects.GameObject).getData('oneWay') && this.time.now < this.dropUntil);
    for (const s of this.solids) this.physics.add.collider(this.player, s, undefined, holds);
    this.physics.world.setBoundsCollision(...worldBoundsCollision(this.cfg.mode, this.map));

    this.kiBalls = this.physics.add.group({ allowGravity: false });
    this.remoteBalls = this.physics.add.group({ allowGravity: false });

    this.player.on('fire', (x: number, y: number, dir: 1 | -1, size: number, form: string) => {
      this.spawnKiBall(this.kiBalls, x, y, dir, size, form).setData('dmg', form === 'dismantle' ? SLASH.dmg : form === 'magic' ? Math.round(size*14) : form === 'zoltraak' ? Math.round(size*16) : form === 'rasenshuriken' ? 24 : attackDamage(KI_BALL_DAMAGE * size, form as FormId));
      this.cfg.net?.send({ t: 'ball', x, y, dir, size, form });
    });
    this.player.on('grab',()=>this.grab());
    this.player.on('headbutt',()=>this.releaseGrab(18));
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
      this.events.once('shutdown', () => this.game.events.off('spawn-dummy', this.spawnDummy, this));
    }

    this.stockText = this.add.text(width / 2, 18, '', { fontFamily: 'monospace', fontSize: '16px', color: '#ffffff' }).setOrigin(.5).setDepth(34).setScrollFactor(0);
    const pick = (ch: CharacterId) => { this.ownPick = ch; this.cfg.net?.send({ t: 'pick', ch }); this.tryRematch(); };
    this.game.events.on('rematch-pick', pick);
    this.events.once('shutdown', () => this.game.events.off('rematch-pick', pick));
    const net = this.cfg.net;
    if (net) {
      const [hostSpawn, guestSpawn] = spawnPoints(this.map ?? resolveMap(undefined));
      const other = net.isHost ? guestSpawn : hostSpawn;
      this.remote = new Remote(this, net, other.x, other.y);
      this.enemyHud = new Hud(this, net.remoteCharacter, width - 348, 6, 340);
      this.offNet = net.onMessage((m) => this.onNet(m));
      const offClose = net.onClose(() => this.showHint('O outro jogador saiu da sala'));
      const cleanup = () => { this.offNet?.(); offClose(); };
      this.events.once('shutdown', cleanup);
      this.events.once('destroy', cleanup);
    }
  }

  private grab() {
    const {x,y,facing} = this.player;
    const area = new Phaser.Geom.Rectangle(facing>0?x:x-85,y-92,85,83);
    const target = this.targets().find(t=>t.hp>0 && Phaser.Geom.Rectangle.Overlaps(area,t.bounds()));
    if(!target || this.ended || this.heldMs) return;
    this.grabbed=target;
    const tx=x+facing*44;
    if(target instanceof Dummy){
      target.sprite.disableBody(false,false);
      target.sprite.setPosition(tx,y);
    }else this.cfg.net?.send({t:'grab',x:tx,y});
  }

  private releaseGrab(damage=0) {
    const t=this.grabbed;
    this.grabbed=undefined;
    if(!t)return;
    const dir=this.player.facing;
    if(t instanceof Dummy){
      t.sprite.enableBody(true,t.sprite.x,t.sprite.y,true,true);
      if(damage)this.strike(t,damage,dir,420);
    }else this.cfg.net?.send({t:'release',damage,dir});
  }

  private freePlayer() {
    if(!this.heldMs)return;
    this.heldMs=0;
    this.player.enableBody(true,this.player.x,this.player.y,true,true);
    this.player.anims.resume();
  }

  private targets(): (Dummy|Remote)[] {
    return this.remote ? [this.remote] : this.dummies;
  }

  private onNet(m: NetMsg): void {
    if(m.t==='grab' && !this.ko && !this.ended && !this.invulnerable && !this.grabbed){
      this.heldMs=1300;
      this.player.disableBody(false,false);
      this.player.setPosition(m.x,m.y);
      this.player.anims.pause();
    }else if(m.t==='release' && this.heldMs){
      this.freePlayer();
      if(m.damage)this.damagePlayer(m.damage,m.dir,420);
    }
    if (m.t === 's') this.remote?.apply(m);
    else if (m.t === 'hit') this.damagePlayer(m.dmg, m.dir, m.knockback);
    else if (m.t === 'ball') {
      const ball = this.spawnKiBall(this.remoteBalls, m.x, m.y, m.dir as 1 | -1, m.size, m.form);
      if (this.remote?.frozen.active) setBodyFrozen(ball, true);
    }
    else if (m.t === 'death') { this.enemyDeaths = m.deaths; if (m.deaths >= MATCH_DEATH_LIMIT) this.endMatch(true); }
    else if (m.t === 'pick') { this.otherPick = m.ch; this.tryRematch(); }
    else if (m.t === 'freeze') this.freezePlayer(Math.min(m.ms, THE_WORLD.maxNetMs));
    else if (m.t === 'domain' && !this.ko && !this.ended) this.enterDomain(false, Math.min(m.ms, DOMAIN.durationMs));
    else if (m.t === 'domain-end') this.exitDomain();
  }

  private damagePlayer(dmg: number, dir: number, knockback = 260): void {
    if (this.ko || this.ended || this.invulnerable > 0) return;
    this.controls.resetCombo(); this.releaseGrab(); this.freePlayer();
    const ko = this.player.takeHit(dmg, dir, knockback);
    // Apanhar também enche um pouco a energia (o Itadori só ganha acertando).
    if (!(this.player instanceof Itadori)) this.player.power.ki = Math.min(100, this.player.power.ki + ENERGY_ON_HIT.taken);
    if (ko) this.knockOut();
  }

  private endMatch(won: boolean): void {
    if (this.ended) return;
    this.releaseGrab(); this.freePlayer(); this.unfreezePlayer();
    this.ended = true;
    this.game.events.emit('match-end', won);
  }

  private tryRematch(): void {
    if (!this.ownPick || !this.otherPick || !this.cfg.net) return;
    this.cfg.character = this.ownPick;
    this.cfg.net.remoteCharacter = this.otherPick;
    this.game.events.emit('round-ready', this.ownPick);
    this.scene.restart(this.cfg);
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
      if (this.domain.caster) this.cfg.net?.send({ t: 'domain-end' });
      this.exitDomain(false);
    }
    this.ko = true;
    this.controls.resetCombo(); this.releaseGrab(); this.freePlayer(); this.unfreezePlayer();
    this.player.die();
    this.showHint('K.O.!');
    this.cameras.main.shake(250, 0.01);
    if (this.cfg.mode === 'multi') {
      this.deaths++;
      this.cfg.net?.send({ t: 'death', deaths: this.deaths });
    }
    // tempo para destransformar + animação de queda
    this.time.delayedCall(2300, () => {
      if (this.cfg.mode === 'multi' && this.deaths >= MATCH_DEATH_LIMIT) { this.endMatch(false); return; }
      if (this.ended) return;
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
    if (this.remote && this.cfg.net) {
      this.remote.frozen.start(ms);
      this.cfg.net.send({ t: 'freeze', ms });
      // Projéteis que o alvo já tinha lançado também param na minha tela.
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

  private spawnDummy(): void {
    if(this.grabbed)return;
    if (this.dummies.length >= 3) this.dummies.shift()?.destroy();
    const x = this.map
      ? Phaser.Math.Clamp(this.player.x + this.player.facing * 160, 40, ARENA_W - 40)
      : Phaser.Math.Clamp(this.player.x + this.player.facing * 160, 60, this.scale.width - 60);
    this.dummies.push(new Dummy(this, x, this.player.y - 40, this.solids));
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
    if (this.ox > 0) this.add.image(-this.ox, 0, key).setOrigin(0).setDisplaySize(ARENA_W + this.ox * 2, ARENA_H).setDepth(-11).setTint(0x8a8a9a);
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
    const [host, guest] = spawnPoints(map);
    this.spawn = this.cfg.net?.isHost === false ? guest : host;
  }

  /** S: em cima de plataforma flutuante, solta o lutador para baixo (a queda usa a animação de cair). */
  private tryDrop(): void {
    if (!this.map || !this.controls.down('drop')) return;
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (!body.blocked.down && !body.touching.down) return;
    const feet = body.bottom;
    const onPlatform = this.solids.some((s) => {
      if (!s.getData('oneWay')) return false;
      const b = s.body as Phaser.Physics.Arcade.StaticBody;
      return Math.abs(b.top - feet) <= 6 && body.right > b.left && body.left < b.right;
    });
    if (!onPlatform) return;
    this.dropUntil = this.time.now + 260;
    body.setVelocityY(Math.max(body.velocity.y, 120));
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
    this.invulnerable = Math.max(0, this.invulnerable - delta);
    if(this.heldMs>0){ if(delta>=this.heldMs)this.freePlayer(); else this.heldMs-=delta; }
    if (this.playerFrozen.tick(delta)) this.resumePlayer();
    const frozen = this.playerFrozen.active;
    if (frozen && !this.player.tintFill) this.player.setTint(FROZEN_TINT);
    if (!frozen && !this.heldMs && !this.ko && !this.ended) this.tryDrop();
    if (!frozen && !this.heldMs && (!this.ended || this.ko)) this.player.update(delta);
    if (this.ended && !this.ko) this.player.setVelocityX(0);
    if (!frozen && !this.heldMs && !this.ko && !this.ended && this.player instanceof Naruto) {
      for (const target of this.targets()) if (this.player.tryRasenganContact(target.bounds())) break;
    }
    const { width, height } = this.scale;

    // caiu da arena
    // void do multiplayer: caiu da plataforma, morre
    if (this.player.y > height + 120 && !this.ko && !this.ended) this.knockOut();
    // Boneco que caiu do mapa volta ao ponto de nascimento.
    for (const d of this.dummies) if (d.sprite.y > height + 200) { d.sprite.setPosition(this.spawn.x, this.spawn.y - 60).setVelocity(0, 0); d.hp = DUMMY_HP; }
    this.tickDomain();
    if (this.combo && this.time.now - this.lastHitAt > COMBO_GAP_MS) { this.combo = 0; this.tweens.add({ targets: this.comboText, alpha: 0, duration: 250 }); }

    const viewX = this.cameras.main.scrollX;
    for (const ball of [...this.kiBalls.getChildren(), ...this.remoteBalls.getChildren()] as Phaser.Physics.Arcade.Sprite[]) {
      const ttl = ball.getData('ttl') as number | undefined;
      if (ttl !== undefined) { if (ttl <= delta) { ball.destroy(); continue; } ball.setData('ttl', ttl - delta); }
      if (ball.x < viewX - 150 || ball.x > viewX + width + 150) ball.destroy();
    }
    for (const ball of this.kiBalls.getChildren().slice() as Phaser.Physics.Arcade.Sprite[]) {
      if (frozen) continue;
      const b = ball.getBounds();
      const t = this.targets().find((tg) => Phaser.Geom.Rectangle.Overlaps(b, tg.bounds()));
      const hitBox = ball.getData('slash') ? Phaser.Geom.Rectangle.Inflate(Phaser.Geom.Rectangle.Clone(b), -b.width * 0.25, -b.height * 0.3) : b;
      const t2 = t && Phaser.Geom.Rectangle.Overlaps(hitBox, t.bounds()) ? t : undefined;
      if (t2) {
        const slash = !!ball.getData('slash');
        this.strike(t2, ball.getData('dmg') as number, Math.sign(ball.body?.velocity.x ?? 1), slash ? 220 : 260);
        this.landed();
        if (slash) this.slashFx(t2);
        ball.destroy();
      }
    }
    for (const ball of this.remoteBalls.getChildren().slice() as Phaser.Physics.Arcade.Sprite[]) {
      if (this.remote?.frozen.active) continue;
      if (Phaser.Geom.Rectangle.Overlaps(ball.getBounds(), this.player.getBounds())) ball.destroy();
    }

    for (const d of this.dummies) { d.tick(delta); d.draw(); }
    const enemyWasFrozen = this.remote?.frozen.active;
    this.remote?.step(delta);
    if (enemyWasFrozen && !this.remote?.frozen.active) {
      for (const ball of this.remoteBalls.getChildren()) setBodyFrozen(ball, false);
    }

    this.sendTimer -= delta;
    if (this.cfg.net && this.sendTimer <= 0) {
      this.sendTimer = SEND_MS;
      const p = this.player;
      this.cfg.net.send({
        t: 's', x: Math.round(p.x), y: Math.round(p.y), tex: p.frame.texture.key, fr: p.frame.name,
        flip: p.flipX, ox: p.originX, oy: p.originY, scale: p.scaleX, hp: p.hp, hm: p.power.maxHp, en: p.energy, form: p.form,
      });
    }

    this.hud.update(this.player.hp, this.player.energy, this.player.form, delta, this.player.power.maxHp);
    if (this.remote && this.enemyHud) this.enemyHud.update(this.remote.hp, this.remote.energy, this.remote.form, delta, this.remote.maxHp);
    this.formText.setText(
      this.player.character === 'goku' ? FORM_LABEL[this.player.form as FormId]
      : this.player instanceof Itadori && this.player.divergent ? 'PUNHO DIVERGENTE'
      : FORM_TEXT[this.player.form] ?? '');
    this.stockText.setText(this.cfg.mode === 'multi' ? `${remainingLives(this.deaths)} VIDAS × ${remainingLives(this.enemyDeaths)} VIDAS` : '');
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
    const ball = group.create(x, y, kiBallTexture(form)) as Phaser.Physics.Arcade.Sprite;
    ball.setScale(SCALE * size);
    // Zoltraak: feixe esticado e lilás (mesma arte da magia, local e online).
    if (form === 'zoltraak') ball.setScale(SCALE * size * 1.8, SCALE * size * 0.6).setTint(0xd9c8ff);
    ball.setFlipX(dir === -1);
    ball.setVelocityX(dir * KI_BALL_SPEED * (size > 1 ? 0.85 : 1));
    ball.setDepth(6);
    return ball;
  }

  // ── Combate: acerto, combo, pausa de impacto e energia ────────────────────────

  /** Golpe corpo a corpo do meu lutador (todos os personagens passam por aqui). */
  private landMelee(rect: Phaser.Geom.Rectangle, dmg: number, dir: number, kb: number, opts: MeleeOpts): void {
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

  /** Quem acerta ganha energia (o Itadori ganha a energia amaldiçoada dele por aqui). */
  private landed(opts: MeleeOpts = {}): void {
    const p = this.player;
    if (p instanceof Itadori) p.onLandHit(opts);
    else p.power.ki = Math.min(100, p.power.ki + ENERGY_ON_HIT.dealt);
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
  private domainTargets(radius: number = DOMAIN.radius): (Dummy | Remote)[] {
    const { x, y } = this.player;
    void radius;
    return this.targets().filter((t) => t.hp > 0 && inDomainRange(x, y - 60, this.center(t).x, this.center(t).y));
  }

  /** Sukuna lançou: puxa quem está no raio para dentro do domínio. */
  private openDomain(): void {
    const caught = this.domainTargets();
    if (!caught.length || this.domain) return;
    this.enterDomain(true, DOMAIN.durationMs, caught);
    if (caught.some((t) => t instanceof Remote)) this.cfg.net?.send({ t: 'domain', ms: DOMAIN.durationMs });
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
    ground.setData('domainFloor', true);
    this.solids.push(ground);
  }

  /** Entra no domínio: quem lançou fica à esquerda, os puxados à direita, todos dentro do domo. */
  private enterDomain(caster: boolean, ms: number, caught: (Dummy | Remote)[] = []): void {
    if (this.domain) return;
    this.buildDomain();
    const { width, height } = this.scale;
    const slots = domainSlots(Math.max(1, caught.filter((t) => t instanceof Dummy).length));
    const back: DomainState['back'] = [{ obj: this.player, x: this.player.x, y: this.player.y }];
    this.releaseGrab(); this.freePlayer();
    (this.player.body as Phaser.Physics.Arcade.Body).reset(caster ? slots.caster : slots.targets[0]!, DOMAIN.floorY - 10);
    caught.filter((t): t is Dummy => t instanceof Dummy).forEach((d, i) => {
      back.push({ obj: d.sprite, x: d.sprite.x, y: d.sprite.y });
      (d.sprite.body as Phaser.Physics.Arcade.Body).reset(slots.targets[i]!, DOMAIN.floorY - 10);
    });
    this.physics.world.setBounds(DOMAIN.originX - this.ox, 0, width, height);
    this.physics.world.setBoundsCollision(true, true, false, false);
    this.cameras.main.setScroll(DOMAIN.originX - this.ox, 0);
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
    for (const b of d.back) {
      if (!restore && b.obj === this.player) continue;
      (b.obj.body as Phaser.Physics.Arcade.Body).reset(b.x, b.y - 10);
    }
    const { width, height } = this.scale;
    if (this.map) this.physics.world.setBounds(-this.ox, 0, width, height);
    else this.physics.world.setBounds(0, 0, width, height);
    this.physics.world.setBoundsCollision(...worldBoundsCollision(this.cfg.mode, this.map));
    this.cameras.main.setScroll(this.map ? -this.ox : 0, 0);
    this.cameras.main.flash(250, 40, 0, 0);
  }

  private showHint(text: string): void {
    this.hintText.setText(text);
    this.hintTime = 2200;
  }
}
