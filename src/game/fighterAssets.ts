// Recortes gerados por tools/prepare_fighters.py (células 256x300, pés em y=280).
import naruto_idle from './assets/naruto_idle.png.asset.json';
import naruto_walk from './assets/naruto_walk.png.asset.json';
import naruto_run from './assets/naruto_run.png.asset.json';
import naruto_air from './assets/naruto_air.png.asset.json';
import naruto_rasengan_a from './assets/naruto_rasengan_a.png.asset.json';
import naruto_rasengan_b from './assets/naruto_rasengan_b.png.asset.json';
import naruto_rasengan_c from './assets/naruto_rasengan_c.png.asset.json';
import naruto_punch from './assets/naruto_punch.png.asset.json';
import naruto_charge_a from './assets/naruto_charge_a.png.asset.json';
import naruto_charge_b from './assets/naruto_charge_b.png.asset.json';
import naruto_kyubi_idle from './assets/naruto_kyubi_idle.png.asset.json';
import naruto_kyubi_walk from './assets/naruto_kyubi_walk.png.asset.json';
import naruto_kyubi_run from './assets/naruto_kyubi_run.png.asset.json';
import naruto_kyubi_air from './assets/naruto_kyubi_air.png.asset.json';
import naruto_kyubi_punch from './assets/naruto_kyubi_punch.png.asset.json';
import naruto_kyubi_ras_a from './assets/naruto_kyubi_ras_a.png.asset.json';
import naruto_kyubi_ras_b from './assets/naruto_kyubi_ras_b.png.asset.json';
import naruto_kyubi_ras_c from './assets/naruto_kyubi_ras_c.png.asset.json';
import naruto_kyubi_transform from './assets/naruto_kyubi_transform.png.asset.json';
import naruto_kyubi_charge from './assets/naruto_kyubi_charge.png.asset.json';
import goku_punch_normal from './assets/goku_punch_normal.png.asset.json';
import goku_punch_ssj from './assets/goku_punch_ssj.png.asset.json';
import goku_punch_kaioken from './assets/goku_punch_kaioken.png.asset.json';
import hud_naruto from './assets/hud_naruto.png.asset.json';
import hud_goku from './assets/hud_goku.png.asset.json';
import btn_up from './assets/btn_up.png.asset.json';
import btn_left from './assets/btn_left.png.asset.json';
import btn_right from './assets/btn_right.png.asset.json';
import btn_special from './assets/btn_special.png.asset.json';
import btn_punch from './assets/btn_punch.png.asset.json';
import arena from './assets/arena.jpg.asset.json';
import select_base from './assets/select_base.jpg.asset.json';
import select_naruto from './assets/select_naruto.jpg.asset.json';
import select_goku from './assets/select_goku.jpg.asset.json';
import { UPDATE_ASSETS, updateAsset } from './updateAssets';

export const FIGHTER_STRIPS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(UPDATE_ASSETS).filter(([key]) => !key.startsWith('touch_') && !['menu_new', 'select_new', 'select_luffy_new', 'select_naruto_highlight', 'select_goku_highlight', 'select_luffy_highlight', 'training_new', 'hud_luffy'].includes(key))),
  naruto_idle: naruto_idle.url,
  naruto_walk: naruto_walk.url,
  naruto_run: naruto_run.url,
  naruto_air: naruto_air.url,
  naruto_rasengan_a: naruto_rasengan_a.url,
  naruto_rasengan_b: naruto_rasengan_b.url,
  naruto_rasengan_c: naruto_rasengan_c.url,
  naruto_punch: naruto_punch.url,
  naruto_charge_a: naruto_charge_a.url,
  naruto_charge_b: naruto_charge_b.url,
  naruto_kyubi_idle: naruto_kyubi_idle.url,
  naruto_kyubi_walk: naruto_kyubi_walk.url,
  naruto_kyubi_run: naruto_kyubi_run.url,
  naruto_kyubi_air: naruto_kyubi_air.url,
  naruto_kyubi_punch: naruto_kyubi_punch.url,
  naruto_kyubi_ras_a: naruto_kyubi_ras_a.url,
  naruto_kyubi_ras_b: naruto_kyubi_ras_b.url,
  naruto_kyubi_ras_c: naruto_kyubi_ras_c.url,
  naruto_kyubi_transform: naruto_kyubi_transform.url,
  naruto_kyubi_charge: naruto_kyubi_charge.url,
  goku_punch_normal: goku_punch_normal.url,
  goku_punch_ssj: goku_punch_ssj.url,
  goku_punch_kaioken: goku_punch_kaioken.url,
};

export const SCREEN_IMAGES = {
  menu: updateAsset('menu_new'),
  training: updateAsset('training_new'),
  select_new: updateAsset('select_new'),
  select_naruto_new: updateAsset('select_naruto_highlight'),
  select_goku_new: updateAsset('select_goku_highlight'),
  select_luffy: '/fighters-v2/select_luffy.webp',
  select_frieren: '/fighters-v2/select_frieren.webp',
  // Página direita da seleção: cartas Luffy, Frieren e Jotaro (destacado) já na arte.
  select_jotaro: '/fighters-v2/jotaro/select.webp',
  select_itadori: '/fighters-v2/itadori/select.webp',
  hud_luffy: updateAsset('hud_luffy'),
  touch_left: updateAsset('touch_left'),
  touch_right: updateAsset('touch_right'),
  touch_jump: updateAsset('touch_jump'),
  touch_run: updateAsset('touch_run'),
  touch_punch: updateAsset('touch_punch'),
  touch_special: updateAsset('touch_special'),
  touch_k: updateAsset('touch_k'),
  touch_g: updateAsset('touch_g'),
  hud_naruto: hud_naruto.url,
  hud_goku: hud_goku.url,
  btn_up: btn_up.url,
  btn_left: btn_left.url,
  btn_right: btn_right.url,
  btn_special: btn_special.url,
  btn_punch: btn_punch.url,
  arena: arena.url,
  select_base: select_base.url,
  select_naruto: select_naruto.url,
  select_goku: select_goku.url,
};
