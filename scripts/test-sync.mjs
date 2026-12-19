// 每週統計與備份合併（js/sync.js）的測試：node scripts/test-sync.mjs
// 涵蓋：7 天範圍邊界、跨月跨年、合併取大值與聯集、不改動原物件、舊存檔沒有新欄位也能合併
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sb = {}; vm.createContext(sb); sb.globalThis = sb;
for (const f of ['srs', 'rpg', 'sync']) vm.runInContext(readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'), sb);
const S = sb.SYNC;
let fails = 0, n = 0;
const canon = v => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canon(v[k])])) : Array.isArray(v) ? v.map(canon) : v);   // 物件的鍵順序不影響比較
const eq = (got, want, name) => { n++; const g = JSON.stringify(canon(got)), w = JSON.stringify(canon(want)); if (g !== w) { fails++; console.error(`✘ ${name}\n   得到 ${g}\n   應為 ${w}`); } };

// 每週統計：today 往前 7 天（含今天）
const T = '2026-12-14';
const log = {
  '2026-12-14': {n: 10, right: 8, mins: 5},   // 今天
  '2026-12-08': {n: 5, right: 5, mins: 2},    // 6 天前：算在內
  '2026-12-07': {n: 99, right: 0, mins: 99},  // 7 天前：不算
  '2026-12-15': {n: 50, right: 50, mins: 50}, // 未來：不算
};
eq(S.weekStats(log, T), {n: 15, right: 13, mins: 7, acc: 13 / 15, active: 2}, '最近 7 天加總（含今天、不含 7 天前與未來）');
eq(S.weekStats({}, T), {n: 0, right: 0, mins: 0, acc: 0, active: 0}, '沒有紀錄');
eq(S.weekStats({'2026-12-13': {n: 4, right: 1, mins: 1.4}}, T).mins, 1, '分鐘四捨五入');
eq(S.weekStats({'2026-12-31': {n: 3, right: 3, mins: 0}}, '2027-01-03').n, 3, '跨年也算在 7 天內');
eq(S.weekStats({'2026-11-28': {n: 3, right: 3, mins: 0}}, '2026-12-03').n, 3, '跨月也算在 7 天內');
eq(S.weekStats({'2026-12-14': {n: 0, right: 0, mins: 0}}, T).active, 0, '有紀錄但 0 題：不算活躍天');

// 合併：數字取大、紀錄取聯集
const A = {xp: 100, coins: 50, done: 20, right: 15, streak: 3, lastDay: '2026-12-10', core: {ma7a1: {e: 1, g: 0, b: 0}}, wrong: {x: 2}, best: {sprint7: 5},
  ships: ['🚀'], ship: '🛸', ust: {ma7a1: {n: 12, r: 9, h: '1111'}}, srs: {x: {box: 2, due: '2026-12-16'}}, miss: {x: [1, 0, 0]},
  t10: {d: '2026-12-10', n: 3}, daily: {d: '2026-12-14', t10: 1, got: {t10: 1}}, mast: {ma7a1: '2026-12-01'},
  hist: {ma7a1: {'2026-12-14': [5, 4]}}, log: {'2026-12-14': {n: 5, right: 4, mins: 3}}, rewards: {list: [{id: 'r1', name: '電影', cost: 100}], log: [{d: '2026-12-10', name: '電影', cost: 100}], pin: 'h1'}, shields: 1};
const B = {xp: 150, coins: 20, done: 18, right: 17, streak: 5, lastDay: '2026-12-12', core: {ma7a1: {e: 0, g: 1, b: 0}, bi7a3: {e: 1, g: 1, b: 1}}, wrong: {x: 1, y: 2},
  best: {sprint7: 3}, ships: ['🛸', '🦄'], ship: '🦄', ust: {ma7a1: {n: 20, r: 18, h: '11111111'}, bi7a3: {n: 4, r: 4, h: '1111'}},
  srs: {x: {box: 1, due: '2026-12-14'}, y: {box: 3, due: '2026-12-20'}}, miss: {x: [0, 2, 0]}, t10: {d: '2026-12-12', n: 5},
  daily: {d: '2026-12-14', t10: 0, rev: 2, got: {rev: 1}}, mast: {bi7a3: '2026-12-05', ma7a1: '2026-11-30'},
  hist: {ma7a1: {'2026-12-14': [3, 1]}}, log: {'2026-12-14': {n: 2, right: 2, mins: 9}}, rewards: {list: [{id: 'r2', name: '冰淇淋', cost: 30}], log: [{d: '2026-12-11', name: '冰淇淋', cost: 30}], pin: ''}, shields: 2};
const snapA = JSON.stringify(A), snapB = JSON.stringify(B);
const M = S.mergeProfile(A, B);
eq([JSON.stringify(A) === snapA, JSON.stringify(B) === snapB], [true, true], '合併不改動原物件');
eq([M.xp, M.done, M.right, M.streak, M.shields], [150, 20, 17, 5, 2], '數字取較大值（星塵另外算，見下方）');
eq(M.lastDay, '2026-12-12', '日期取較晚的');
eq(M.ships.sort(), ['🦄', '🚀', '🛸'].sort(), '太空船取聯集');
eq(M.ship, '🛸', '目前使用中的太空船保留這台裝置的');
eq(M.core, {ma7a1: {e: 1, g: 1, b: 0}, bi7a3: {e: 1, g: 1, b: 1}}, '能量核心取聯集（任一邊有就算）');
eq(M.wrong, {x: 2, y: 2}, '錯題取聯集，次數取大');
eq(M.ust.ma7a1.n, 20, '章節作答取次數較多的那一份');
eq(M.ust.bi7a3.n, 4, '只有匯入那邊有的章節也保留');
eq(M.srs.x, {box: 2, due: '2026-12-16'}, '複習卡取較晚到期的那張');
eq(M.srs.y.box, 3, '只有一邊有的複習卡保留');
eq(M.miss.x, [1, 2, 0], '錯誤選項次數逐格取大');
eq(M.mast, {bi7a3: '2026-12-05', ma7a1: '2026-11-30'}, '精熟日期取較早的，不會被收回');
eq(M.hist.ma7a1, {'2026-12-14': [5, 4]}, '每日作答取較大值');
eq(M.log['2026-12-14'], {n: 5, right: 4, mins: 9}, '每日練習紀錄逐欄取大');
eq(M.daily, {d: '2026-12-14', t10: 1, rev: 2, lit: 0, right: 0, boss: 0, game: 0, dadWin: 0, ult: 0, up: 0, crit: 0, got: {rev: 1, t10: 1}}, '同一天的每日任務合併');
{ const D = (o, x) => S.mergeProfile({...A, daily: {d: '2026-12-14', got: {}, ...o}}, {...B, daily: {d: '2026-12-14', got: {}, ...x}}).daily;
  const g = D({goal: 'crit', crit: 2}, {crit: 1, got: {goal: 1}});
  eq([g.goal, g.crit, g.got.goal], ['crit', 2, 1], '同一天的遊戲目標：目標保留、進度取大、完成紀錄保留'); }
eq(M.rewards.list.map(r => r.name).sort(), ['冰淇淋', '電影'], '獎勵清單取聯集');
eq(M.rewards.log.length, 2, '兌換紀錄取聯集並按日期排序');
eq(M.rewards.log[0].d, '2026-12-11', '兌換紀錄新的在前');
eq(M.rewards.pin, 'h1', '家長密碼保留已經設定的那一份');
eq(M.t10, {d: '2026-12-12', n: 5}, '今日 10 分鐘取較晚的日期與較大的天數');

// 舊存檔（沒有新欄位）也能合併，不會噴錯
const old = {xp: 10, wrong: {a: 2}, core: {ma7a1: {b: 1}}};
const M2 = S.mergeProfile(old, {xp: 5, wrong: {}});
eq([M2.xp, M2.wrong, M2.core.ma7a1, M2.log, M2.rewards], [10, {a: 2}, {e: 0, g: 0, b: 1}, {}, {list: [], log: [], pin: ''}], '舊存檔與缺欄位的存檔也能合併');
eq(S.mergeProfile({}, {}).mast, {}, '兩邊都是空的');
eq(S.mergeProfile(undefined, B).xp, 150, '沒有本機存檔時直接採用匯入的');

// RPG：等級、模組、被動取較高；星核每科取較大值；技能點重新算（等級給的 − 花掉的）
const RA = {lv: 3, sp: 0, mats: {math: 2}, mods: {atk: 2, hp: 0, crit: 0, charge: 0}, passives: {}};
const RB = {lv: 5, sp: 3, mats: {math: 1, biology: 3}, mods: {atk: 0, hp: 1, crit: 0, charge: 0}, passives: {math: 1}};
const MR = S.mergeProfile({rpg: RA}, {rpg: RB}).rpg;
eq(MR, {lv: 5, sp: 0, mats: {math: 2, biology: 3}, mods: {atk: 2, hp: 1, crit: 0, charge: 0}, passives: {math: 1}}, 'RPG 合併：取較高的等級、模組、被動，星核每科取大，技能點重新算');
eq(S.mergeProfile({rpg: RA}, {}).rpg, {lv: 3, sp: 0, mats: {math: 2}, mods: {atk: 2, hp: 0, crit: 0, charge: 0}, passives: {}}, '匯入沒有 RPG 的舊備份：保留本機的');
eq(S.mergeProfile({}, {rpg: RB}).rpg.lv, 5, '本機還沒有 RPG：採用匯入的');
eq('rpg' in S.mergeProfile({xp: 1}, {xp: 2}), false, '兩邊都沒有 RPG：不會憑空多出欄位（載入時才補算）');
const before = {lv: 3, sp: 2, mats: {}, mods: {atk: 0, hp: 0, crit: 0, charge: 0}, passives: {}};
const spent = {lv: 3, sp: 0, mats: {}, mods: {atk: 2, hp: 0, crit: 0, charge: 0}, passives: {}};
eq(S.mergeProfile({rpg: spent}, {rpg: before}).rpg.sp, 0, '花掉技能點後再匯入舊備份：技能點不會變回來');
eq(S.mergeProfile({rpg: {lv: 4, sp: 3}}, {rpg: {lv: 2, sp: 1}}).rpg.sp, 3, '缺模組欄位的存檔也能合併');

// 星塵：賺過的取較大的那份，再減掉合併後已經花掉的（兌換、升級、太空船），先花掉再匯入舊備份不會變回來
{
  const R = sb.RPG, base = {xp: 900, coins: 500, ships: ['🚀'], rewards: {list: [], log: [], pin: ''}};
  const bak = {...base, rpg: {lv: 5, sp: 4, mats: {math: 5}, mods: {atk: 0, hp: 0, crit: 0, charge: 0}, passives: {}}};
  const up = JSON.parse(JSON.stringify(bak)); R.upgrade(up, 'mod', 'atk'); R.upgrade(up, 'mod', 'hp');      // 升級花掉 20＋40
  const m1 = S.mergeProfile(up, bak), m2 = S.mergeProfile(bak, up);
  eq([up.coins, m1.coins, m2.coins, m1.rpg.mods.atk, m1.rpg.sp], [440, 440, 440, 1, 2], '升級之後匯入舊備份：星塵不會變回 500，模組和技能點也對');
  const red = {...base, coins: 200, rewards: {list: [], log: [{d: '2026-12-15', name: '週末電影', cost: 300}], pin: ''}};
  eq([S.mergeProfile(red, base).coins, S.mergeProfile(base, red).coins], [200, 200], '兌換真實獎勵之後匯入舊備份：星塵不會變回來');
  const ship = {...base, coins: 50, ships: ['🚀', '🦄']};
  eq(S.mergeProfile(ship, base).coins, 50, '買太空船之後匯入舊備份：星塵不會變回來');
  eq([S.mergeProfile({...base, coins: 800}, base).coins, S.mergeProfile(base, {...base, coins: 800}).coins], [800, 800], '多賺的星塵保留（取賺得較多的那份）');
  const a2 = {...base, coins: 200, rewards: {list: [], log: [{d: '2026-12-15', name: '週末電影', cost: 300}], pin: ''}};
  const b2 = {...base, coins: 400, rewards: {list: [], log: [{d: '2026-12-16', name: '冰淇淋', cost: 100}], pin: ''}};
  eq(S.mergeProfile(a2, b2).coins, 100, '兩台裝置各自兌換：兩邊花掉的都要扣（500 − 300 − 100）');
  eq(S.mergeProfile({coins: 30}, {coins: 70}).coins, 70, '沒有任何花費紀錄的舊存檔：和以前一樣取較大值');
}

if (fails) { console.error(`\n${fails} / ${n} 項失敗`); process.exit(1); }
console.log(`OK：每週統計與備份合併 ${n} 項測試全部通過。`);
