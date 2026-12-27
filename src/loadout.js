// Attachments: what exists, which meshes it shows, how it changes the weapon. Pure data + one resolver.
import * as THREE from 'three';
import { frame } from './rig.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** options: m = meshes, f = factors on the stats below, the rest is copied onto the weapon definition */
const FINISH = [
  { id: 'black', name: '黒', sw: '#26282a', note: '標準の黒' },
  { id: 'tan', name: '砂色', sw: '#9a7f59', c: [[.225, .165, .105]], note: '乾いた土地向けの塗装' },
  { id: 'green', name: '濃緑', sw: '#4d5838', c: [[.054, .062, .034]], note: '森林向けの塗装' },
  { id: 'gray', name: '灰', sw: '#74797c', c: [[.165, .175, .182]], note: '市街地向けの塗装' },
  { id: 'camo', name: '迷彩', sw: 'linear-gradient(120deg,#8a7650 0 34%,#4c5835 34% 67%,#43301f 67%)', c: [[.205, .160, .102], [.054, .062, .034], [.050, .033, .021]], note: '砂・緑・茶の3色' },
  { id: 'winter', name: '雪', sw: 'linear-gradient(120deg,#dcdedd 0 40%,#9aa1a4 40% 70%,#5b6164 70%)', c: [[.60, .62, .62], [.30, .33, .35], [.10, .11, .12]], note: '白と灰の冬季迷彩' },
];
const tone = (std, note, ...o) => [{ id: 'std', name: std, sw: '#6b3d1f', note }, ...o]; // t = tint multiplied onto wood / bakelite
const WOOD = tone('くるみ', '油仕上げのくるみ材', { id: 'light', name: '明るい木', sw: '#a9713d', t: [1.75, 1.95, 2.0], note: '色の薄い木材' }, { id: 'dark', name: '黒ずんだ木', sw: '#33211a', t: [.42, .46, .56], note: '長く使い込まれ、油と手の汚れで黒ずんだ木' }, { id: 'red', name: '赤みの木', sw: '#7a2f18', t: [1.35, .85, .70], note: '赤褐色の合板' });
const BAKE = tone('茶', '茶色のベークライト', { id: 'black', name: '黒', sw: '#1d1c1b', t: [.32, .75, 1.15], note: '黒いベークライト' }, { id: 'red', name: '赤茶', sw: '#7a2a1a', t: [2.1, 1.25, 1.1], note: '赤みの強いベークライト' });
const SLING = m => ({ id: 'sling', name: '負い革', o: [{ id: 'none', name: 'なし', note: '軽い', m: [] }, { id: 'leather', name: '革', note: '構えた時に少し安定する', f: { rec: .95, ads: 1.04 }, m: [m] }] });
const SHELL = { id: 'shell', name: '弾', o: [{ id: 'buck', name: '散弾', note: '9粒の大粒散弾。近いほど多く当たる' }, { id: 'slug', name: '一発弾', note: '大きな鉛の塊を1つ撃つ。散らばらず、遠くまで届く', f: { dmg: 6.2, rec: 1.06 }, pel: 1, cone: 0, drag: .0021, speed: 470 }] };
const BIPOD = (m, off) => ({ id: 'bipod', name: '二脚', o: [{ id: 'fold', name: 'たたむ', note: '持ち歩く時の形', m: [m + '_fold'] }, { id: 'open', name: '開く', note: '先が重くなって反動が減るが、取り回しは悪い', f: { rec: .84, ads: 1.10, spr: 1.08 }, m: [m + '_open'] }, ...(off ? [{ id: 'none', name: '外す', note: '重い二脚を外した身軽な形。多くの兵士がこうして使った', f: { rec: 1.08, ads: .86, spr: .94 }, m: [] }] : [])] });
const DOT = (y, z0, z1, m, sightY) => ({ id: 'dot', name: 'ドットサイト', note: '赤い点を合わせるだけで狙える。少し重い', f: { ads: 1.08 }, m: [m], sightY, vm: 40, lens: { kind: 0, y, z: z0, r: [.0156, .0156], c: .0156, glass: [0, y, z1, .0158, 0xb06a3a, .16] } });
/** which weapons can be carried in each hand slot */
export const PRI = ['rifle', 'akm', 'mp5', 'm870', 'm249', 'pkm', 'svd', 'sniper', 'rpg7', 'm79', 'faust', 'juteki', 'garand', 'bar', 'thompson', 'kar98k', 'stg44', 'mp40', 'mg42', 'ppsh', 'type99', 'type100', 'type99mg', 'type11'], SEC = ['pistol', 'm19', 'sawn', 'colt', 'luger', 'nambu'];
export const L_VERT = frame([1, .02, -.22], [.06, 1, .10], [.001, -.066, -.226], -1);
const L_ANGLE = frame([-.30, .92, .06], [-.62, -.12, -.78], [0, -.014, -.236], -1);
export const SLOTS = {
  rifle: [
    { id: 'optic', name: '照準器', o: [
      { id: 'dot', name: 'ドットサイト', note: '素直で見やすい等倍の赤い点', m: ['r_dot', 'r_irons_dn'], lens: { kind: 0, y: .0725, z: -.066, r: [.0144, .0144], c: .0144, glass: [0, .0725, -.012, .0148, 0xb06a3a, .16] } },
      { id: 'holo', name: 'ホロサイト', note: '窓が広く、輪と点で素早く狙える', f: { ads: .94 }, m: ['r_holo', 'r_irons_dn'], adsZ: -.115, vm: 34, lens: { kind: 1, y: .0726, z: .002, r: [.0166, .0140], c: .004, glass: [0, .0726, -.030, .0166, 0x6a7fb0, .10, .0140] } },
      { id: 'scope', name: '3.5倍スコープ', note: '遠くの敵を拡大。構えは遅い', f: { ads: 1.28, spr: 1.12 }, m: ['r_scope', 'r_irons_dn'], adsZ: -.150, adsFov: 62, sens: .36, lens: { kind: 2, y: .0725, z: .0585, r: [.0164, .0164], c: .0164, fov: 7.4, glass: [0, .0725, -.156, .0150, 0x5a2f86, .96] } },
      { id: 'iron', name: '照門と照星', note: '軽い。照準器なしの基本装備', f: { ads: .86, spr: .95 }, m: ['r_irons_up'], sightY: .0635, vm: 44 },
    ] },
    { id: 'muzzle', name: '銃口', o: [
      { id: 'fh', name: '消炎器', note: '標準の装備', m: ['r_fh'] },
      { id: 'brake', name: '制退器', note: '反動を減らすが、音が大きく遠くまで届く', f: { rec: .74, loud: 1.35 }, m: ['r_brake'], bore: -.522, flash: 1.25 },
      { id: 'supp', name: '消音器', note: '敵に気づかれにくい。銃が長く重くなる', f: { rec: .90, loud: .26, ads: 1.10, dmg: .95 }, m: ['r_supp'], bore: -.612, quiet: true, flash: 0 },
    ] },
    { id: 'grip', name: '前方の握り', o: [
      { id: 'stop', name: '指掛け', note: '標準の装備', m: ['r_stop'] },
      { id: 'vert', name: '垂直グリップ', note: '連射の反動を抑えやすい', f: { rec: .82, ads: 1.06 }, m: ['r_vert'], L: L_VERT, hand: 'rifleV' },
      { id: 'angled', name: '斜めグリップ', note: '構えが速い', f: { rec: .94, ads: .88 }, m: ['r_angled'], L: L_ANGLE },
      { id: 'none', name: 'なし', note: 'わずかに軽い', f: { rec: 1.06, ads: .94 }, m: [] },
    ] },
    { id: 'mag', name: '弾倉', o: [
      { id: '30', name: '30発', note: '標準の弾倉', mag: 'mag', cap: 30 },
      { id: '20', name: '20発', note: '軽く、交換が速い', f: { rel: .86, ads: .94 }, mag: 'mag20', cap: 20 },
      { id: '45', name: '45発', note: '長く撃てるが、少し重い', f: { rel: 1.12, ads: 1.07 }, mag: 'mag45', cap: 45 },
      { id: '60', name: '60発ドラム', note: '大容量。重く、交換に時間がかかる', f: { rel: 1.38, ads: 1.18, rec: .95 }, mag: 'mag60', cap: 60 },
    ] },
    { id: 'rail', name: 'ライト・レーザー', o: [
      { id: 'light', name: 'ライト', note: '暗い屋内を照らす', m: ['r_light'], light: true },
      { id: 'laser', name: 'レーザー', note: '着弾点を緑の光で示し、腰だめが正確になる', f: { spr: .55 }, m: ['r_laser'], laser: V(-.003, .047, -.32) },
      { id: 'none', name: 'なし', note: 'わずかに軽い', f: { ads: .96 }, m: [] },
    ] },
    { id: 'stock', name: '銃床', o: [
      { id: 'std', name: '標準', note: '扱いやすい長さ', m: ['r_stock'] },
      { id: 'heavy', name: '精密', note: '反動に強いが重い', f: { rec: .80, ads: 1.14 }, m: ['r_stock2'] },
      { id: 'short', name: '短縮', note: '縮めて取り回しを優先', f: { rec: 1.18, ads: .84, spr: .92 }, m: ['r_stock'], stockZ: -.062 },
    ] },
    { id: 'finish', name: '塗装', o: FINISH },
  ],
  pistol: [
    { id: 'optic', name: '照準器', o: [
      { id: 'iron', name: '照門と照星', note: '標準の装備', m: [] },
      { id: 'dot', name: '小型ドット', note: '赤い点を合わせるだけで狙える', f: { ads: 1.06 }, m: ['p_dot'], sightY: .0263, lens: { kind: 0, y: .0263, z: .0345, r: [.0115, .0081], c: .0034, slide: true, glass: [0, .0263, .0335, .0115, 0x6a7fb0, .12, .0081] } },
    ] },
    { id: 'muzzle', name: '銃口', o: [
      { id: 'none', name: 'なし', note: '標準の装備', m: [] },
      { id: 'supp', name: '消音器', note: '敵に気づかれにくい', f: { rec: .88, loud: .22, ads: 1.12, dmg: .95 }, m: ['p_supp'], bore: -.225, quiet: true, flash: 0 },
    ] },
    { id: 'mag', name: '弾倉', o: [
      { id: '17', name: '17発', note: '標準の弾倉', mag: 'pmag', cap: 17 },
      { id: '24', name: '24発', note: '底が伸びた大きめの弾倉', f: { rel: 1.08, ads: 1.04 }, mag: 'pmag24', cap: 24 },
    ] },
    { id: 'rail', name: 'ライト・レーザー', o: [
      { id: 'none', name: 'なし', note: '軽い', m: [] },
      { id: 'light', name: 'ライト', note: '暗い屋内を照らす', f: { ads: 1.04 }, m: ['p_light'], light: true },
      { id: 'laser', name: 'レーザー', note: '着弾点を緑の光で示し、腰だめが正確になる', f: { spr: .6, ads: 1.03 }, m: ['p_laser'], laser: V(0, -.037, -.083) },
    ] },
    { id: 'finish', name: '塗装', o: FINISH },
  ],
  sniper: [
    { id: 'optic', name: '照準線', o: [
      { id: 'mil', name: 'ミル目盛り', note: '距離や風に合わせてずらして狙える目盛り付き。5〜25倍', m: [], adsZ: -.172, adsFov: 62, vm: 33, lens: { kind: 5, zoom: [5, 25], y: .0660, z: .0840, r: [.0190, .0190], c: .0190, fov: 4.7, glass: [0, .0660, -.268, .0290, 0x3a2f66, .95] } },
      { id: 'plain', name: '細い十字', note: '視界を隠さない簡素な照準線。5〜25倍', m: [], adsZ: -.172, adsFov: 62, vm: 33, lens: { kind: 6, zoom: [5, 25], y: .0660, z: .0840, r: [.0190, .0190], c: .0190, fov: 4.7, glass: [0, .0660, -.268, .0290, 0x3a2f66, .95] } },
    ] },
    { id: 'muzzle', name: '銃口', o: [
      { id: 'brake', name: '制退器', note: '反動を減らすが、音が大きく遠くまで届く', f: { rec: .72, loud: 1.2 }, m: ['s_brake'], bore: -.905, flash: 1.25 },
      { id: 'supp', name: '消音器', note: '遠くの敵に気づかれにくい。銃が長く重くなる', f: { rec: .82, loud: .24, ads: 1.12 }, m: ['s_supp'], bore: -1.055, quiet: true, flash: 0 },
    ] },
    { id: 'bipod', name: '二脚', o: [{ id: 'fold', name: 'たたむ', note: '持ち歩く時の形', m: ['s_fold'] }, { id: 'open', name: '開く', note: '反動が減るが、取り回しは悪い', f: { rec: .86, ads: 1.1, spr: 1.08 }, m: ['s_open'] }] },
    { id: 'finish', name: '塗装', o: FINISH },
  ],
  akm: [
    { id: 'optic', name: '照準器', o: [{ id: 'iron', name: '照門と照星', note: '標準の装備', m: [] }, DOT(.064, -.070, -.018, 'a_dot', .064)] },
    { id: 'mag', name: '弾倉', o: [{ id: '30', name: '30発', note: '標準の湾曲した弾倉', mag: 'a_mag', cap: 30 }, { id: '75', name: '75発ドラム', note: '大容量。重く、交換に時間がかかる', f: { rel: 1.35, ads: 1.18, rec: .94 }, mag: 'a_drum', cap: 75 }] },
    { id: 'finish', name: '木部の色', o: WOOD },
  ],
  mp5: [
    { id: 'optic', name: '照準器', o: [{ id: 'iron', name: '照門と照星', note: '標準の装備。丸い照門をのぞく', m: [] }, DOT(.076, -.070, -.018, 'u_dot', .076)] },
    { id: 'muzzle', name: '銃口', o: [{ id: 'none', name: 'なし', note: '標準の装備', m: [] }, { id: 'supp', name: '消音器', note: '敵に気づかれにくい。銃が長く重くなる', f: { rec: .90, loud: .24, ads: 1.10, dmg: .95 }, m: ['u_supp'], bore: -.488, quiet: true, flash: 0 }] },
    { id: 'mag', name: '弾倉', o: [{ id: '30', name: '30発', note: '標準の弾倉', mag: 'u_mag', cap: 30 }, { id: '15', name: '15発', note: '短く軽い。構えと交換が速い', f: { rel: .84, ads: .92 }, mag: 'u_mag15', cap: 15 }] },
    { id: 'finish', name: '塗装', o: FINISH },
  ],
  m870: [
    SHELL, { id: 'choke', name: '絞り', o: [{ id: 'open', name: 'なし', note: '散弾が広がりやすく、近距離向き' }, { id: 'full', name: '全絞り', note: '散弾がまとまり、少し遠くまで届く', f: { ads: 1.03 }, cone: .0095 }] },
    { id: 'finish', name: '木部の色', o: WOOD },
  ],
  svd: [
    { id: 'optic', name: '照準器', o: [
      { id: 'scope', name: '4倍スコープ', note: '山形の印で狙う。下の印は遠くを撃つ時に使う', m: ['d_scope'], adsZ: -.172, adsFov: 62, sens: .32, vm: 40, lens: { kind: 2, y: .072, z: .0822, r: [.0150, .0150], c: .0150, fov: 6.3, glass: [0, .072, -.192, .0171, 0x5a2f86, .95] } },
      { id: 'iron', name: '照門と照星', note: 'スコープを外した軽い形', f: { ads: .76, spr: .9 }, m: [] },
    ] },
    { id: 'finish', name: '木部の色', o: WOOD },
  ],
  m249: [
    { id: 'mag', name: '弾薬', o: [{ id: '100', name: '100発の布袋', note: '軽い布の弾薬袋', mag: 'b_pouch', cap: 100 }, { id: '200', name: '200発の箱', note: '長く撃ち続けられるが、とても重い', f: { rel: 1.12, ads: 1.14, rec: .93 }, mag: 'b_box', cap: 200 }] },
    { id: 'bipod', name: '二脚', o: [{ id: 'fold', name: 'たたむ', note: '持ち歩く時の形', m: ['b_fold'] }, { id: 'open', name: '開く', note: '先が重くなって反動が減るが、取り回しは悪い', f: { rec: .84, ads: 1.10, spr: 1.08 }, m: ['b_open'] }] },
    { id: 'finish', name: '塗装', o: FINISH },
  ],
  pkm: [
    { id: 'mag', name: '弾薬', o: [{ id: '100', name: '100発の箱', note: '銃の下に付く標準の弾薬箱', mag: 'pk_box', cap: 100 }, { id: '200', name: '200発の箱', note: '長く撃ち続けられるが、とても重い', f: { rel: 1.12, ads: 1.16, rec: .92 }, mag: 'pk_box2', cap: 200 }] },
    BIPOD('pk'), { id: 'finish', name: '銃床の色', o: WOOD },
  ],
  m79: [
    { id: 'shell', name: '弾', o: [{ id: 'he', name: '榴弾', note: '当たると爆発する。14m以上飛ばないと信管が働かない' }, { id: 'buck', name: '散弾', note: '20粒の散弾。爆発しないので、目の前の敵にも使える', rocket: null, pel: 20, cone: .042, dmg: 19, speed: 270, drag: .0046, elev: 0 }] },
    { id: 'range', name: '照尺', o: [{ id: '50', name: '50m', note: '近い距離に合わせた照門。50mで狙った所に落ちる', el: .0425 }, { id: '100', name: '100m', note: '100mで狙った所に落ちる。近くの敵には狙いより上に飛ぶ', el: .0853 }, { id: '150', name: '150m', note: '遠くの敵に撃ち込むための角度', el: .1288 }] },
    { id: 'finish', name: '木部の色', o: WOOD },
  ],
  mg42: [BIPOD('mg'), { id: 'finish', name: '銃床の色', o: WOOD }],
  stg44: [{ id: 'finish', name: '木部の色', o: WOOD }],
  ppsh: [
    { id: 'mag', name: '弾倉', o: [{ id: '71', name: '71発ドラム', note: '大容量のドラム弾倉。重い', mag: 'pp_drum', cap: 71 }, { id: '35', name: '35発', note: '軽い箱形の弾倉。構えと交換が速い', f: { rel: .82, ads: .84, rec: 1.05 }, mag: 'pp_stick', cap: 35 }] },
    { id: 'finish', name: '銃床の色', o: WOOD },
  ],
  bar: [BIPOD('ba', true), { id: 'finish', name: '木部の色', o: WOOD }],
  rpg7: [{ id: 'finish', name: '木部の色', o: WOOD }],
  juteki: [{ id: 'finish', name: '塗装', o: FINISH }],
  faust: [
    { id: 'model', name: '型', o: [{ id: '60', name: '60型', note: '標準の型。60mまで届く', m: ['fa_sight60', 'fa_lever'], leaf: 'fa_sight60', speed: 45, maxR: 60 }, { id: '30', name: '30型', note: '初期の軽い型。弾が遅く、30mまで', m: ['fa_sight30', 'fa_button'], trig: 'fa_button', leaf: 'fa_sight30', speed: 30, maxR: 30, f: { ads: .90, rel: .92 } }, { id: '100', name: '100型', note: '後期の型。弾が速く、100mまで届く。少し重い', m: ['fa_sight100', 'fa_lever'], leaf: 'fa_sight100', speed: 60, maxR: 100, f: { ads: 1.08 } }] },
    { id: 'hole', name: '照準の穴', o: [{ id: '60', name: '60m', note: '60mに合わせた穴。型の届く距離を超える時は、一番遠い穴になる', hole: 60 }, { id: '30', name: '30m', note: '一番低い穴。近い戦車向け', hole: 30 }, { id: '100', name: '100m', note: '100型だけにある穴。ほかの型では一番遠い穴になる', hole: 100 }] },
    { id: 'finish', name: '塗装', o: [{ id: 'std', name: '暗黄色', sw: '#a5813f', note: '大戦後期の標準の塗装' }, ...FINISH.filter(o => ['green', 'gray', 'camo', 'winter'].includes(o.id))] },
  ],
  m19: [{ id: 'finish', name: '握りの色', o: WOOD }],
  sawn: [SHELL, { id: 'finish', name: '木部の色', o: WOOD }],
  garand: [
    { id: 'muzzle', name: '銃口', o: [{ id: 'none', name: 'なし', note: '標準の装備', m: [] }, { id: 'cone', name: '朝顔形の消炎器', note: '銃口の炎を隠す。先が重くなり、跳ね上がりも減る', f: { rec: .90, ads: 1.10 }, m: ['ga_fh'], bore: -.820, flash: .25 }] },
    SLING('ga_sling'), { id: 'finish', name: '銃床の色', o: WOOD },
  ],
  kar98k: [
    { id: 'optic', name: '照準器', o: [
      { id: 'iron', name: '照門と照星', note: '標準の装備。5発をクリップで一気に込められる', m: [] },
      { id: 'scope', name: '4倍スコープ', note: '遠くの敵を拡大。クリップが使えず、1発ずつ込める', f: { ads: 1.25, spr: 1.15 }, m: ['k_scope'], strip: false, adsZ: -.170, adsFov: 62, sens: .32, vm: 40, lens: { kind: 3, y: .060, z: .0775, r: [.0150, .0150], c: .0150, fov: 6.5, glass: [0, .060, -.270, .0204, 0x3a4a6a, .94] } },
    ] },
    SLING('k_sling'), { id: 'finish', name: '銃床の色', o: WOOD },
  ],
  thompson: [
    { id: 'mag', name: '弾倉', o: [{ id: '30', name: '30発', note: '標準の弾倉', mag: 't_mag30', cap: 30 }, { id: '20', name: '20発', note: '軽く、交換が速い', f: { rel: .88, ads: .94 }, mag: 't_mag20', cap: 20 }] },
    { id: 'finish', name: '銃床の色', o: WOOD },
  ],
  mp40: [
    { id: 'stock', name: '銃床', o: [{ id: 'ext', name: '伸ばす', note: '肩に当てて安定させる', m: ['m_st_ext'], stockZ: 0 }, { id: 'fold', name: '折りたたむ', note: '取り回しは良いが、反動が大きい', f: { rec: 1.30, ads: .80, spr: .90 }, m: ['m_st_fold'], stockZ: -.200 }] },
    { id: 'finish', name: '樹脂部の色', o: BAKE },
  ],
  type99: [
    { id: 'optic', name: '照準器', o: [
      { id: 'iron', name: '照門と照星', note: '標準の装備。穴の照門をのぞいて狙う', m: [] },
      { id: 'scope', name: '4倍眼鏡', note: '狙撃用。左にずれて付くので、クリップもそのまま使える', f: { ads: 1.25, spr: 1.15 }, m: ['j_scope'], adsZ: -.150, adsFov: 62, sens: .32, vm: 40, lens: { kind: 4, x: -.0235, y: .047, z: .0530, r: [.0132, .0132], c: .0132, fov: 6.5, glass: [-.0235, .047, -.092, .0142, 0x3a4a6a, .94] } },
    ] },
    { id: 'cover', name: '遊底覆い', o: [{ id: 'on', name: 'あり', note: '砂や泥を防ぐ薄い鉄板。ボルトと一緒に動く', m: ['j_cover'] }, { id: 'off', name: 'なし', note: '音が鳴るのを嫌って外した兵士も多い。わずかに軽い', f: { ads: .97 }, m: [] }] },
    { id: 'muzzle', name: '銃口', o: [{ id: 'none', name: 'なし', note: '標準の装備', m: [] }, { id: 'bayonet', name: '三十年式銃剣', note: '見た目の装備。先が重くなり、跳ね上がりが少し減る', f: { rec: .94, ads: 1.12 }, m: ['j_bayo'], tip: -1.162 }] },
    SLING('j_sling'), { id: 'finish', name: '銃床の色', o: WOOD },
  ],
  type100: [SLING('h_sling'), { id: 'finish', name: '銃床の色', o: WOOD }],
  type11: [BIPOD('el'), { id: 'finish', name: '銃床の色', o: WOOD }],
  type99mg: [
    { id: 'bipod', name: '二脚', o: [{ id: 'fold', name: 'たたむ', note: '持ち歩く時の形', m: ['l_fold'] }, { id: 'open', name: '開く', note: '先が重くなって反動が減るが、取り回しは悪い', f: { rec: .84, ads: 1.12, spr: 1.08 }, m: ['l_open'] }] },
    { id: 'finish', name: '銃床の色', o: WOOD },
  ],
  colt: [{ id: 'finish', name: '握りの色', o: BAKE }],
  luger: [{ id: 'finish', name: '握りの色', o: WOOD }],
  nambu: [{ id: 'finish', name: '握りの色', o: WOOD }],
};
export const STANDARD = () => ({ ...Object.fromEntries(Object.entries(SLOTS).map(([k, s]) => [k, Object.fromEntries(s.map(x => [x.id, x.o[0].id]))])), pri: PRI[0], sec: SEC[0] });
export const pick = (slot, id) => slot.o.find(o => o.id === id) || slot.o[0];
/** drops anything unknown, so an old or damaged save can never break a weapon */
export function clean(lo) { const r = STANDARD(); for (const k in SLOTS) for (const s of SLOTS[k]) r[k][s.id] = pick(s, lo?.[k]?.[s.id]).id; if (PRI.includes(lo?.pri)) r.pri = lo.pri; if (SEC.includes(lo?.sec)) r.sec = lo.sec; return r; }
/** base definition + chosen parts -> the definition the game plays with */
export function resolve(base, k, lo) {
  const f = { rec: 1, spr: 1, ads: 1, rel: 1, loud: 1, dmg: 1 }, d = { ...base, meshes: [...base.core], lens: null, flash: 1, quiet: false, light: false, laser: null, stockZ: 0, sens: .62, strip: base.strip ?? true, tint: null, finish: null, hand: base.set }, mags = [];
  for (const s of SLOTS[k]) {
    const o = pick(s, lo[s.id]); for (const q in o.f || {}) f[q] *= o.f[q]; d.meshes.push(...(o.m || [])); for (const q of ['lens', 'flash', 'quiet', 'light', 'laser', 'stockZ', 'sens', 'hand', 'L', 'cap', 'strip', 'tip', 'pel', 'cone', 'drag', 'speed', 'rocket', 'leaf', 'hole', 'maxR', 'trig']) if (o[q] !== undefined) d[q] = q === 'lens' ? { ...o.lens } : o[q];
    if (o.dmg) d.shot = o.dmg; if (o.el && d.rocket) d.elev = o.el; if (o.elev === 0) d.elev = 0; if (o.mag) mags.push(o.mag); if (o.bore) d.bore = V(0, 0, o.bore); if (s.id === 'finish') { d.finish = o.c || null; d.tint = o.t || null; }
    if (s.id === 'optic') { const y = o.sightY ?? o.lens?.y ?? -base.ads.y; d.ads = V(-(o.lens?.x || 0), -y, o.adsZ ?? base.ads.z); if (o.vm) d.vmFov = [base.vmFov[0], o.vm]; if (o.adsFov) d.fov = o.adsFov; d.zero = y / (base.long ? 60 : 30); }
  }
  if (d.single) d.tube = [...base.tube, d.trig]; // the spent tube keeps its lever or its button
  if (d.single) { const th = .5 * Math.asin(Math.min(1, 9.81 * Math.min(d.hole, d.maxR) / d.speed ** 2)), h = .075 + .30 * Math.tan(th); d.elev = th; d.ads = V(0, -(h * Math.cos(th) + .10 * Math.sin(th)), -.20 - h * Math.sin(th) + .10 * Math.cos(th)); } // the eye behind the hole, the hole on the rim of the charge
  d.magMesh = mags[0] || base.magMesh; d.f = f; d.kick = base.kick.map(x => x * f.rec); d.push = base.push * (.35 + .65 * f.rec); d.rot = base.rot * f.rec; d.spread = base.spread * f.spr; d.reload = base.reload * f.rel; d.adsT = (base.adsT || .20) * f.ads; d.dmg = (d.shot || base.dmg) * f.dmg; d.loud = f.loud; return d;
}
/** 0..1 bars for the menus; longer is always better */
export function stats(base, k, lo) { const d = resolve(base, k, lo), q = base.q, c = d.cap, f = Object.fromEntries(Object.entries(d.f).map(([n, v]) => [n, v * (q[n] || 1)])), b = (v, lo_, hi) => Math.min(1, Math.max(.04, (hi - v) / (hi - lo_))); return [['威力', Math.min(1, d.dmg * (d.pel || 1) / 160)], ['反動の小ささ', b(f.rec, .35, 1.35)], ['腰だめの精度', b(f.spr, .4, 1.3)], ['構える速さ', b(f.ads, .55, 1.75)], ['弾倉交換の速さ', b(f.rel, .7, 1.5)], ['静かさ', b(f.loud, .1, 1.45)], ['装弾数', Math.min(1, c / (base.long ? 60 : 30)), c + '発']]; }
