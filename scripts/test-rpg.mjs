// RPG 成長系統（js/rpg.js）的測試：node scripts/test-rpg.mjs
// 涵蓋：等級公式、舊存檔補發等級／技能點／星核、升級檢查與解鎖、太空船與模組能力、升級花費與失敗不扣東西、
//       戰鬥結算（連擊爆擊、護盾反彈、各科被動、大招、修復）、沒有升級時戰鬥和原本一模一樣、
//       動作化（瞄準條的指針與金色區、瞄準爆擊倍率、⚡ 艦船大招、狂暴階段、輸了的安慰獎）
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sb = {}; vm.createContext(sb); sb.globalThis = sb;
vm.runInContext(readFileSync(new URL('../js/rpg.js', import.meta.url), 'utf8'), sb);
const R = sb.RPG;
let fails = 0, n = 0;
const canon = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : Array.isArray(v) ? v.map(canon) : v);
const eq = (got, want, name) => { n++; const g = JSON.stringify(canon(got)), w = JSON.stringify(canon(want)); if (g !== w) { fails++; console.error(`✘ ${name}\n   得到 ${g}\n   應為 ${w}`); } };
const clone = o => JSON.parse(JSON.stringify(o));
const sidOf = uid => ({ma: 'math', bi: 'biology', ch: 'chinese', en: 'english', pc: 'physchem', es: 'earth', hi: 'history', ge: 'geography', ci: 'civics'})[uid.slice(0, 2)] || null;

// 等級公式：和原本 app.js 一樣
eq([0, 49, 50, 199, 200, 449, 450, 800, 1250].map(R.level), [1, 1, 2, 2, 3, 3, 4, 5, 6], '等級公式（50、200、450、800、1250 經驗升級）');
eq([1, 2, 3, 6].map(R.levelFloor), [0, 50, 200, 1250], '每一級的起始經驗');
eq(R.level(undefined), 1, '沒有經驗值也是 Lv.1');

// 舊存檔第一次載入：依經驗補算等級與技能點，依精熟與打倒過的 Boss 補發星核
const old = {xp: 900, mast: {ma7a1: '2026-12-01', bi7a1: '2026-12-02'}, core: {ma7a1: {e: 1, g: 1, b: 1}, ma7a2: {e: 1}, ch7a1: {b: 1}}};
eq(R.migrate(old, sidOf), true, '舊存檔：這次才建立 p.rpg');
eq(old.rpg, {lv: 5, sp: 4, mats: {math: 5, biology: 3, chinese: 2}, mods: {atk: 0, hp: 0, crit: 0, charge: 0}, passives: {}}, '舊存檔補發：Lv.5、技能點 4、星核（精熟 3＋打倒 Boss 2）');
eq(R.migrate(old, sidOf), false, '第二次載入不會重複補發');
eq(old.rpg.sp, 4, '第二次載入技能點不變');
const fresh = {xp: 0};
R.migrate(fresh, sidOf);
eq(fresh.rpg, {lv: 1, sp: 0, mats: {}, mods: {atk: 0, hp: 0, crit: 0, charge: 0}, passives: {}}, '新玩家：Lv.1、沒有技能點');
const partial = {xp: 300, rpg: {lv: 3, sp: 1, mods: {atk: 1}}};
R.migrate(partial, sidOf);
eq(partial.rpg, {lv: 3, sp: 1, mats: {}, mods: {atk: 1, hp: 0, crit: 0, charge: 0}, passives: {}}, '已有 p.rpg 但缺欄位：只補齊，不改已有的值');
const weird = {xp: 60, rpg: {lv: 'x', sp: -3, mats: null, mods: [], passives: 5}};
R.migrate(weird, sidOf);
eq(weird.rpg, {lv: 1, sp: 0, mats: {}, mods: {atk: 0, hp: 0, crit: 0, charge: 0}, passives: {}}, '存檔欄位壞掉也能修好');
eq(R.migrate({xp: 100, mast: {zz9z9: '2026-01-01'}}, () => null), true, '找不到科目的章節：不補星核、不報錯');

// 升級檢查
const r1 = R.blank();
eq(R.levelUp(r1, 49), {from: 1, to: 1, gained: 0, unlocks: []}, '經驗不夠：不升級');
const u1 = R.levelUp(r1, 50);
eq([u1.from, u1.to, u1.gained, u1.unlocks.map(u => u.k), r1.lv, r1.sp], [1, 2, 1, ['heal'], 2, 1], 'Lv.1 → Lv.2：+1 技能點、解鎖緊急修復');
const u2 = R.levelUp(r1, 1250);
eq([u2.gained, u2.unlocks.map(u => u.k), r1.lv, r1.sp], [4, ['pas', 'ult', 'ult2'], 6, 5], '一次升 4 級：技能點 +4、解鎖被動、大招與大招進化');
eq(R.levelUp(r1, 1250).gained, 0, '同樣的經驗再檢查一次：不會重複發技能點');
eq(R.levelUp(r1, 10).gained, 0, '經驗變少也不會降級');
eq([R.has(1, 'heal'), R.has(2, 'heal'), R.has(3, 'ult'), R.has(4, 'ult'), R.unlockLv('ace')], [false, true, false, true, 10], '解鎖等級');

// 太空船與模組能力
const base = R.stats(R.blank(), '🚀');
eq([base.atk, base.hearts, base.combo, base.critAt, base.critPct, base.scan, base.shield, base.heal, base.ult, base.charge, base.charge0, base.first, base.pas],
  [100, 0, 1.5, 3, 0, 1, 1, 0, false, 0, 0, 1, {}], '新手：火力 100、連擊 ×1.5、掃描 1、護盾 1，和原本的戰鬥一樣');
eq(R.stats(R.blank(), '❓').ship.name, '星航號', '不認得的太空船：用星航號的能力');
eq(R.stats(R.blank(), undefined).atk, 100, '沒有太空船：用星航號的能力');
const big = R.stats({lv: 6, mods: {atk: 2, hp: 1, crit: 3, charge: 1}, passives: {math: 2}}, '🐉');
eq([big.atk, big.hearts, big.combo, big.critPct, big.heal, big.ult, big.ultKind, big.ultPow, big.charge, big.pas], [130, 1, 1.9, 20, 1, true, 'laser', 0.35, 25, {math: 2}], '神龍＋模組：火力 130、愛心 +1、爆擊 ×1.9、爆擊率 20%、Lv.6 雷射齊射 35%');
eq(R.stats({lv: 2, passives: {math: 1}}, '🚀').pas, {}, 'Lv.3 以前被動不會發動');
eq([R.stats({lv: 1}, '🚁').heal, R.stats({lv: 2}, '🚁').heal, R.stats({lv: 2}, '🚁').hearts], [0, 2, 1], '救援直升機：Lv.2 修復 2 次、愛心 +1');
eq([R.stats({lv: 3}, '🛰️').charge0, R.stats({lv: 4}, '🛰️').charge0, R.stats({lv: 10}, '🛰️').charge0, R.stats({lv: 10}, '🚀').charge0], [0, 30, 80, 50], '開場充能：衛星 30%、王牌艦長 50%');
eq([R.stats({lv: 1}, '🛸').shield, R.stats({lv: 8}, '🛸').shield], [2, 3], '飛碟護盾 +1、Lv.8 再 +1');
eq([R.stats({lv: 4}, '🧙').charge, R.stats({lv: 4, mods: {charge: 5}}, '🚀').charge], [30, 45], '充能速度：大法師 +10%、充能核心每級 +5%');
eq([R.hitsToWin(base), R.hitsToWin({atk: 115}), R.hitsToWin({atk: 135}), R.hitsToWin(base, 6)], [8, 7, 6, 6], '打倒一般 Boss 最少命中次數');

// 升級花費
eq([R.modCost('atk', 1), R.modCost('atk', 5), R.modCost('hp', 3)], [{sp: 1, coins: 20, mats: 0}, {sp: 1, coins: 100, mats: 4}, {sp: 1, coins: 120, mats: 2}], '模組花費');
eq([R.pasCost('math', 1), R.pasCost('math', 3)], [{sp: 1, coins: 30, mats: 2, sid: 'math'}, {sp: 1, coins: 90, mats: 4, sid: 'math'}], '被動花費');

// 升級：成功才扣，失敗什麼都不改
const me = {coins: 100, rpg: {lv: 3, sp: 1, mats: {math: 3}, mods: {atk: 0, hp: 0, crit: 0, charge: 0}, passives: {}}};
eq(R.upgrade(me, 'mod', 'atk').ok, true, '升級主砲火力');
eq([me.rpg.sp, me.coins, me.rpg.mods.atk, me.rpg.mats.math], [0, 80, 1, 3], '扣 1 技能點、20 星塵；第 1 級不用星核');
const snap = clone(me);
eq(R.upgrade(me, 'mod', 'atk').why, '技能點不夠', '沒有技能點：不能升級');
eq(me, snap, '升級失敗：存檔完全不變');
eq(R.check({coins: 5, rpg: {...clone(me.rpg), sp: 1}}, 'mod', 'atk').why, '星塵不夠', '星塵不夠');
eq(R.check({coins: 500, rpg: {...clone(me.rpg), sp: 1, mats: {math: 1}}}, 'pas', 'math').why, '星核不夠', '被動要那一科的星核');
eq(R.check({coins: 500, rpg: {...clone(me.rpg), sp: 1, mats: {biology: 9, math: 1}}}, 'pas', 'math').why, '星核不夠', '別科的星核不能拿來學數學被動');
eq(R.check({coins: 500, rpg: {...clone(me.rpg), lv: 2, sp: 1, mats: {math: 9}}}, 'pas', 'math').why, '艦長 Lv.3 解鎖', '被動在 Lv.3 才解鎖');
eq(R.check({coins: 500, rpg: {...clone(me.rpg), sp: 1}}, 'mod', 'charge').why, '艦長 Lv.4 解鎖', '充能核心在 Lv.4（大招）才解鎖');
eq(R.check({coins: 500, rpg: {...clone(me.rpg), sp: 1, mods: {atk: 5, hp: 0, crit: 0, charge: 0}}}, 'mod', 'atk').max, true, '最高級不能再升');
eq(R.check(me, 'mod', 'nope').ok, false, '不存在的模組');
const mm = {coins: 999, rpg: {lv: 5, sp: 2, mats: {math: 1, biology: 3}, mods: {atk: 1, hp: 0, crit: 0, charge: 0}, passives: {}}};
eq(R.upgrade(mm, 'mod', 'atk').taken, {biology: 1}, '模組的星核：從最多的那一科開始扣');
eq(mm.rpg.mats, {math: 1, biology: 2}, '扣完的星核');
const pp = {coins: 999, rpg: {lv: 5, sp: 2, mats: {math: 5}, mods: {atk: 0, hp: 0, crit: 0, charge: 0}, passives: {}}};
R.upgrade(pp, 'pas', 'math');
eq([pp.rpg.passives.math, pp.rpg.mats.math, pp.coins, pp.rpg.sp], [1, 3, 969, 1], '學會數學被動：扣 2 顆數學星核、30 星塵、1 技能點');
eq(R.takeMats({a: 2, b: 2}, 3), {a: 2, b: 1}, '一樣多時照順序扣');
eq(R.takeMats({math: 1}, 3), {math: 1}, '星核不夠時只扣得到的部分（升級前會先檢查）');

// 機庫的「升級前 → 升級後」
const pv = R.preview({lv: 4, mods: {atk: 2}}, '🚀', 'mod', 'atk');
eq([pv.a.atk, pv.b.atk], [110, 115], '主砲火力 110 → 115');
eq([R.preview({lv: 3}, '🚀', 'pas', 'math').b.pas.math, R.preview({lv: 3, mods: {hp: 3}}, '🚀', 'mod', 'hp').b.hearts], [1, 3], '被動 0 → 1；最高級時升級後 ＝ 升級前');
const keep = {lv: 4, mods: {atk: 2}};
R.preview(keep, '🚀', 'mod', 'atk');
eq(keep, {lv: 4, mods: {atk: 2}}, '預覽不會改到存檔');

// 技能點不變量：sp ＝ (lv − 1) − 已花掉的
eq(R.spSpent({mods: {atk: 2, hp: 1}, passives: {math: 1}}), 4, '已經花掉的技能點');
eq(R.spLeft({lv: 6, mods: {atk: 2, hp: 1}, passives: {math: 1}}), 1, '剩下的技能點');
const inv = {xp: 1250}; R.migrate(inv, sidOf); inv.coins = 999; inv.rpg.mats = {math: 9};
R.upgrade(inv, 'mod', 'atk'); R.upgrade(inv, 'pas', 'math');
eq(inv.rpg.sp, R.spLeft(inv.rpg), '補發與升級之後，技能點仍然 ＝ 等級給的 − 花掉的');

// 戰鬥：沒有任何升級時，和原本一模一樣（連擊 3 開始爆擊 ×1.5；全對 6 題打倒 8 次命中的 Boss）
{
  const S = R.stats(R.blank(), '🚀'), b = {...R.battleInit(S), hearts: 3, max: 3};
  const muls = []; let dealt = 0, q = 0;
  while (dealt < 8 - 1e-9) { const h = R.hit(S, b, 'math', 0.99); muls.push(h.mul); dealt += h.mul; q++; }
  eq([muls, q], [[1, 1, 1.5, 1.5, 1.5, 1.5], 6], '新手全對：1、1、1.5…，6 題打倒 Boss（和原本一樣）');
  const m = R.miss(S, b, 'math', 0);
  eq([m.hurt, b.hearts, b.combo], [true, 2, 0], '答錯：扣 1 顆愛心、連擊歸零');
  b.shield--; b.shieldOn = true;
  const sh = R.miss(S, b, 'math', 0);
  eq([sh.hurt, sh.reflect, b.hearts, b.shieldOn], [false, 1, 2, false], '🛡️ 護盾：擋下攻擊、反彈 1 次命中');
}
// 動作化：瞄準條（答對後抓準金色區按下發射就爆擊）
{
  eq([0, 250, 500, 1000, 1500, 2000, 2500].map(t => R.needle(t, 1000)), [0, 0.25, 0.5, 1, 0.5, 0, 0.5], '指針來回移動：每 1 秒走完一趟');
  eq([R.needle(0, 1000, 1), R.needle(250, 1000, 1.5), R.needle(-250, 1000)], [1, 0.25, 0.25], '指針起點可以不同（ph），時間是負的也不會出錯');
  eq([R.aimAt(0.5, 0.5, 0.2), R.aimAt(0.55, 0.5, 0.2), R.aimAt(0.6, 0.5, 0.2), R.aimAt(0.61, 0.5, 0.2)],
    [{gold: true, prec: 1}, {gold: true, prec: 0.5}, {gold: true, prec: 0}, {gold: false, prec: 0}], '金色區：正中央準度 1、邊緣 0、外面沒中');
  const S = R.stats(R.blank(), '🚀'), b0 = {...R.battleInit(S), hearts: 3, max: 3};
  eq([R.aimZone(S, b0, 'math'), R.aimZone(S, {...b0, combo: 2}, 'math'), R.aimZone(S, {...b0, combo: 9}, 'math')], [{w: 0.14, T: 1000}, {w: 0.22, T: 1000}, {w: 0.3, T: 1000}], '連擊越多金色區越寬（最寬 30%）');
  eq(R.aimZone(S, {...b0, combo: 9}, 'math', true), {w: 0.24, T: 750}, '狂暴階段：金色區變窄、指針變快');
  eq(R.aimZone(R.stats(R.blank(), '🦄'), b0, 'math').w, 0.18, '獨角獸：金色區提早一級變寬');
  eq(R.aimZone(R.stats({lv: 3, passives: {english: 1}}, '🚀'), {...R.battleInit(R.stats({lv: 3, passives: {english: 1}}, '🚀')), hearts: 3, max: 3}, 'english').w, 0.18, '英語單字連鎖會讓金色區一起變寬');
  const b = {...R.battleInit(S), hearts: 3, max: 3};
  const muls = [0, 1, 2, 3, 4].map(() => R.hit(S, b, 'math', 0.99, {gold: false, prec: 0}).mul);
  eq(muls, [1, 1, 1, 1, 1], '瞄準沒中：連擊再高也是一般命中（連擊改成讓金色區變寬）');
  b.combo = 0;
  const h1 = R.hit(S, b, 'math', 0.99, {gold: true, prec: 1}), h2 = R.hit(S, b, 'math', 0.99, {gold: true, prec: 0}), h3 = R.hit(S, b, 'math', 0.99, {gold: true, prec: 0.6});
  eq([h1.mul, h1.crit, h1.perfect, h2.mul, h2.perfect, h3.mul], [2, true, true, 1.5, false, 1.8], '瞄準命中金色區：新手爆擊 ×1.5～×2，正中央是「完美」');
  eq(h1.fx, ['🎯 完美瞄準 ×2'], '瞄準結果寫在發動的效果裡');
  const D = R.stats({lv: 1, mods: {crit: 5}}, '🐉'), d = {...R.battleInit(D), hearts: 3, max: 3};
  eq([R.hit(D, d, 'math', 0.1, {gold: false, prec: 0}).mul, R.hit(D, d, 'math', 0.1, {gold: true, prec: 1}).mul, R.hit(D, d, 'math', 0.9, {gold: false, prec: 0}).mul], [2.52, 3.12, 1.2], '神龍：幸運爆擊照樣發動；瞄準更準時取比較大的倍率');
  let full = 0, q = 0; const bb = {...R.battleInit(S), hearts: 3, max: 3};
  while (full < 8 - 1e-9) { full += R.hit(S, bb, 'math', 0.99, {gold: true, prec: 1}).mul; q++; }
  let none = 0, q2 = 0; const bn = {...R.battleInit(S), hearts: 3, max: 3};
  while (none < 8 - 1e-9) { none += R.hit(S, bn, 'math', 0.99, {gold: false, prec: 0}).mul; q2++; }
  eq([q, q2], [4, 8], '新手打 800 HP 的 Boss：每次都完美要 4 題、完全沒瞄準要 8 題（直接結算是 6 題）');
}
// 狂暴階段、安慰獎
eq([R.enraged({dealt: 3.99}, 8), R.enraged({dealt: 4}, 8), R.enraged({dealt: 0.5}, 1), R.RAGE], [false, true, true, 0.5], '狂暴階段：HP 降到一半以下');
eq([R.DROP.rage, R.bossDrop(false, false) + R.DROP.rage], [1, 1], '打倒狂暴的迷霧獸多掉 1 顆星核');
eq([R.consolation(4), R.consolation(0), R.consolation(-2), R.consolation('x')], [{xp: 12, coins: 8}, {xp: 0, coins: 0}, {xp: 0, coins: 0}, {xp: 0, coins: 0}], '輸了的安慰獎：每答對 1 題經驗 3、星塵 2');
// 各科被動
{
  const S = R.stats({lv: 3, passives: {math: 2, chinese: 1, english: 1, biology: 1, physchem: 2, earth: 1, history: 1, geography: 2, civics: 1}}, '🚀');
  const b = {...R.battleInit(S), hearts: 3, max: 3};
  eq([R.miss(S, b, 'math').hurt, R.miss(S, b, 'math').hurt, R.miss(S, b, 'math').hurt, b.hearts], [false, false, true, 2], '數學驗算護盾 Lv.2：前 2 次數學答錯不扣愛心');
  eq(R.miss(S, b, 'biology').hurt, true, '驗算護盾只對數學題有效');
  b.hearts = 3; b.combo = 2;
  R.miss(S, b, 'chinese', 0.99); eq(b.combo, 2, '國文字字珠璣：答錯時連擊保住');
  R.miss(S, b, 'chinese', 0.99); eq(b.combo, 0, '字字珠璣用完就會中斷連擊');
  b.hearts = 3; b.combo = 0;
  R.hit(S, b, 'english', 0.99); eq(b.combo, 2, '英語單字連鎖：連擊多 +1');
  eq(R.hit(S, b, 'english', 0.99).crit, true, '連擊到 3：爆擊');
  b.combo = 0; b.hearts = 2;
  R.hit(S, b, 'biology', 0.99); eq([b.hearts, b.pb], [3, 0], '生物細胞再生：回復 1 顆愛心');
  R.hit(S, b, 'biology', 0.99); eq(b.hearts, 3, '細胞再生用完就不再回復');
  const S2 = R.stats({lv: 3, passives: {biology: 1}}, '🚀'), b2 = {...R.battleInit(S2), hearts: 3, max: 3};
  R.hit(S2, b2, 'biology', 0.99); eq(b2.pb, 1, '愛心滿的時候不會浪費細胞再生');
  b.combo = 0; eq(R.hit(S, b, 'physchem', 0.99).mul, 1.4, '理化催化反應 Lv.2：傷害 ×1.4');
  b.combo = 0; eq([R.hit(S, b, 'earth', 0.1).crit, R.hit(S, b, 'earth', 0.5).crit], [true, false], '地科流星爆擊 Lv.1：20% 機率爆擊');
  b.combo = 0; R.miss(S, b, 'history', 0.99); b.hearts = 3;
  eq([b.lesson, R.hit(S, b, 'math', 0.99).mul, b.lesson], [1, 1.5, 0], '歷史以史為鏡：答錯後下一次答對傷害 +50%');
  eq([R.miss(S, b, 'geography', 0.3).hurt, R.miss(S, b, 'geography', 0.5).hurt], [false, true], '地理地形掩護 Lv.2：40% 機率閃過反擊');
  b.combo = 0; b.pv = 1; const sh0 = b.shield;
  ['civics', 'civics', 'civics'].forEach(s => R.hit(S, b, s, 0.99));
  eq([b.shield - sh0, b.pv], [1, 0], '公民團結護盾：連擊滿 3 次得到 1 個護盾');
}
// 太空船被動、大招、修復
{
  const S = R.stats({lv: 1}, '✈️'), b = {...R.battleInit(S), hearts: 3, max: 3};
  eq([R.hit(S, b, 'math', 0.99).mul, R.hit(S, b, 'math', 0.99).mul], [2.2, 1.1], '噴射機先制攻擊：第一次答對 ×2，之後火力 110');
  const D = R.stats({lv: 1}, '🐉'), d = {...R.battleInit(D), hearts: 3, max: 3};
  eq([R.hit(D, d, 'math', 0.19).crit, (d.combo = 0, R.hit(D, d, 'math', 0.2).crit)], [true, false], '神龍龍之怒：20% 機率爆擊');
  const U = R.stats({lv: 1}, '🦄'), u = {...R.battleInit(U), hearts: 3, max: 3};
  eq([R.hit(U, u, 'math', 0.99).crit, R.hit(U, u, 'math', 0.99).mul], [false, 1.87], '獨角獸：連續答對 2 題就爆擊（×1.7）');
  const A = R.stats({lv: 4}, '🚀'), a = {...R.battleInit(A), hearts: 3, max: 3, dealt: 0};
  eq(R.useUlt(A, a, 8).ok, false, '充能不到 100%：不能發動大招');
  for (let i = 0; i < 5; i++) R.hit(A, a, 'math', 0.99);
  eq(a.charge, 100, '答對 5 題充滿');
  a.dealt = 1; const L1 = R.useUlt(A, a, 8);
  eq([L1.ok, L1.kind, L1.dmg, a.dealt, a.charge], [true, 'laser', 2, 3, 0], '星航號雷射齊射：直接打掉 25% HP（800 HP 的 Boss −200）、充能歸零');
  a.charge = 100; a.dealt = 7.5; const L2 = R.useUlt(A, a, 8);
  eq([L2.ok, L2.dmg, a.dealt], [true, 0.49, 7.99], '雷射齊射最多打到剩 1 HP：最後一擊要靠答對');
  a.charge = 100; const L3 = R.useUlt(A, a, 8);
  eq([L3.ok, a.charge, a.dealt], [false, 100, 7.99], '只剩 1 HP 時雷射齊射不能用，也不會浪費充能');
  eq([R.stats({lv: 6}, '🚀').ultPow, R.stats({lv: 4}, '🛸').ultKind, R.stats({lv: 4}, '🛸').ultPow, R.stats({lv: 6}, '🧙').ultPow], [0.35, 'overload', 2, 3], 'Lv.6 大招進化：雷射 35%、護盾過載 ×3；飛碟、大法師是護盾過載');
  eq(Object.keys(R.SHIP_STATS).map(e => R.SHIP_STATS[e].ult), ['laser', 'overload', 'laser', 'laser', 'overload', 'laser', 'laser', 'overload'], '每艘太空船的大招種類');
  const O = R.stats({lv: 4}, '🛸'), o = {...R.battleInit(O), hearts: 2, max: 3, dealt: 0, charge: 100};
  const o1 = R.useUlt(O, o, 8);
  eq([o1.ok, o1.kind, o1.heal, o.hearts, o.armed, o.armMul, o.charge], [true, 'overload', 1, 3, true, 2, 0], '護盾過載：回 1 顆愛心、下一題傷害 ×2');
  o.charge = 100; eq([R.useUlt(O, o, 8).ok, o.charge], [false, 100], '護盾過載還沒用掉時不能再發動');
  R.miss(O, o, 'math', 0.99); o.hearts = 3;
  eq(o.armed, true, '護盾過載後答錯：保留到下一次答對');
  eq([R.hit(O, o, 'math', 0.99).mul, o.armed, o.armMul], [2, false, 1], '下一題答對傷害 ×2，用掉之後恢復');
  const o2 = {...R.battleInit(O), hearts: 3, max: 3, dealt: 0, charge: 100};
  eq([R.useUlt(O, o2, 8).heal, o2.hearts], [0, 3], '愛心滿的時候護盾過載不會超過上限');
  const N = R.stats({lv: 3}, '🚀'), nn = {...R.battleInit(N), hearts: 3, max: 3};
  R.hit(N, nn, 'math', 0.99); eq(nn.charge, 0, '還沒解鎖大招：不會充能');
  const H = R.stats({lv: 2}, '🚀'), h = {...R.battleInit(H), hearts: 3, max: 3};
  eq(R.useHeal(h), false, '愛心滿的時候不能修復');
  h.hearts = 1; eq([R.useHeal(h), h.hearts, h.heal, R.useHeal(h)], [true, 2, 0, false], '緊急修復：回復 1 顆，每場 1 次');
}
// 打倒迷霧獸的條件：傷害夠了，而且答對不少於答錯
{
  eq([R.beat({dealt: 8, right: 6, total: 8}, 8), R.beat({dealt: 8.5, right: 5, total: 11}, 8), R.beat({dealt: 7.9, right: 9, total: 9}, 8), R.beat({dealt: 4, right: 3, total: 6}, 4)],
    [true, false, false, true], '打倒條件：傷害夠、答對不少於答錯（一樣多也可以）');
  let blocked = 0, wins = 0; const S = R.stats(R.blank(), '🚀');   // 沒有任何升級時，逐一走過每一種答對／答錯的順序和護盾時機：這條規則不會擋住任何一場原本會贏的戰鬥
  const go = (K, b) => [[true, false], [false, false], [false, true]].forEach(([ok, sh]) => {
    if (sh && !b.shield) return;
    const c = {...b}; c.total++;
    if (ok) { c.right++; c.dealt += R.hit(S, c, 'math', 0.99).mul; }
    else { if (sh) { c.shield--; c.shieldOn = true; } c.dealt += R.miss(S, c, 'math', 0.99).reflect || 0; }
    if (c.hearts <= 0) return;
    if (c.dealt >= K - 1e-9) { wins++; if (!R.beat(c, K)) blocked++; return; }
    go(K, c);
  });
  for (let K = 4; K <= 15; K++) go(K, {...R.battleInit(S), hearts: 3, max: 3, dealt: 0, right: 0, total: 0});
  eq([blocked, wins > 1000], [0, true], `沒有升級時（${wins} 種會贏的打法），「答對不少於答錯」一場都沒有擋住`);
}
// 備份合併用：已經花掉的星塵
eq(Object.entries(R.SHIP_STATS).map(([e, s]) => [e, s.cost]), [['🚀', 0], ['🛸', 60], ['🛰️', 120], ['✈️', 200], ['🚁', 300], ['🦄', 450], ['🐉', 700], ['🧙', 1000]], '太空船價格和原本一樣');
eq([R.coinsSpent({mods: {atk: 2, hp: 1}, passives: {math: 1}}), R.coinsSpent(undefined), R.coinsSpent({mods: {atk: 99}, passives: {nope: 2}})], [130, 0, 300], '升級花掉的星塵（超過最高級、不認得的科目不多算）');
eq(R.shipsCost(['🚀', '🦄', '不明']), 450, '太空船花掉的星塵（不認得的不算）');
{
  const st = {xp: 4050, coins: 2000}; R.migrate(st, sidOf); st.rpg.mats = {math: 20, english: 9};
  [['mod', 'atk'], ['mod', 'atk'], ['mod', 'hp'], ['mod', 'charge'], ['pas', 'math'], ['pas', 'math'], ['pas', 'english']].forEach(([k, key]) => R.upgrade(st, k, key));
  eq(2000 - st.coins, R.coinsSpent(st.rpg), '升級實際扣掉的星塵 ＝ coinsSpent 算出來的');
}
// 星核掉落
eq([R.bossDrop(true, false), R.bossDrop(true, true), R.bossDrop(false, true), R.bossDrop(false, false)], [2, 3, 1, 0], 'Boss 掉落：第一次 2 顆、全對 +1、重打沒全對不掉');
const dr = R.blank();
eq([R.drop(dr, 'math', 2), R.drop(dr, 'math', 1), R.drop(dr, '', 3), R.drop(dr, 'math', 0), dr.mats], [2, 1, 0, 0, {math: 3}], '掉落累加到那一科');

if (fails) { console.error(`\n${fails} / ${n} 項測試失敗`); process.exit(1); }
console.log(`OK：RPG 成長系統 ${n} 項測試全部通過。`);
