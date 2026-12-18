/* RPG 成長系統的純邏輯（不碰畫面、不碰存檔），瀏覽器和 node 測試共用。
   - 艦長等級：由經驗值算出（level）；每升 1 級得到 1 點技能點，指定等級解鎖技能槽或大招（UNLOCKS）
   - 四大模組（MODS）：主砲火力、能量護盾、爆擊增幅、充能核心
   - 各科被動技能（PASSIVES）：答到那一科的題目時才會發動
   - 太空船屬性（SHIP_STATS）：價格、基礎火力、愛心上限、爆擊倍率、專屬被動與 ⚡ 大招種類（app.js 的 SHIPS 由這裡產生，存檔照舊只存 emoji）
   - 星核素材（mats）：精熟章節、打倒 Boss 會掉落那一科的星核
   - 戰鬥結算（battleInit／hit／miss）：答對、答錯時的傷害與技能效果，app.js 的戰鬥引擎照這裡算
   - 動作化（提示詞 B）：答對後的瞄準條（AIM、aimZone、needle、aimAt）、⚡ 艦船大招（ULTS、useUlt）、狂暴階段（RAGE）、輸了的安慰獎（consolation）
   存檔 p.rpg = {lv, sp, mats: {科目: 顆數}, mods: {atk, hp, crit, charge}, passives: {科目: 等級}}
   - lv：已經發過技能點的艦長等級（升級彈窗也看這個）。sp：還沒用掉的技能點。
   - 技能點一律「每升 1 級 +1、每升級 1 次模組或被動 −1」，所以 sp ＝ (lv − 1) − 已經花掉的點數（spLeft）。 */
(function (G) {
'use strict';

const level = xp => Math.floor(Math.sqrt(Math.max(0, +xp || 0) / 50)) + 1;   // 和原本 app.js 的公式一樣：50、200、450、800… 經驗各升一級
const levelFloor = lv => (lv - 1) * (lv - 1) * 50;
const SUBJECTS = ['chinese', 'english', 'math', 'biology', 'physchem', 'earth', 'history', 'geography', 'civics'];
const MOD_KEYS = ['atk', 'hp', 'crit', 'charge'];

/* 指定等級解鎖的技能槽與大招 */
const UNLOCKS = [
  {lv: 2, k: 'heal', name: '❤️ 技能槽：緊急修復', desc: '戰鬥中可以回復 1 顆愛心（每場 1 次）'},
  {lv: 3, k: 'pas', name: '📚 各科被動技能', desc: '在機庫用那一科的星核學習，答到那一科的題目時自動發動'},
  {lv: 4, k: 'ult', name: '⚡ 艦船大招', desc: '答對題目會充能，充滿 100% 按「⚡ 艦船大招」：依太空船不同，發動「雷射齊射」（直接打掉 25% HP）或「護盾過載」（回 1 顆愛心、下一題答對傷害 ×2）。同時解鎖「充能核心」模組'},
  {lv: 6, k: 'ult2', name: '🌌 大招進化', desc: '雷射齊射 25% → 35% HP；護盾過載的下一題傷害 ×2 → ×3'},
  {lv: 8, k: 'shield2', name: '🛡️ 技能強化：雙重護盾', desc: '🛡️ 護盾技能每場多 1 次'},
  {lv: 10, k: 'ace', name: '👑 王牌艦長', desc: '每場戰鬥一開始，大招就已經充能 50%'},
];
const unlockLv = k => (UNLOCKS.find(u => u.k === k) || {lv: Infinity}).lv;
const has = (lv, k) => (lv || 1) >= unlockLv(k);

/* 四大模組：max 是最高等級；need 是要先解鎖的能力 */
const MODS = {
  atk: {ic: '🔆', name: '主砲火力', max: 5, desc: '每次命中造成的傷害'},
  hp: {ic: '💖', name: '能量護盾', max: 3, desc: '戰鬥時的愛心上限'},
  crit: {ic: '🔥', name: '爆擊增幅', max: 5, desc: '爆擊時的傷害倍率（瞄準金色區、連擊、幸運爆擊）'},
  charge: {ic: '⚡', name: '充能核心', max: 5, desc: '每答對一題，大招充能多少', need: 'ult'},
};
/* 升到第 to 級的花費：技能點 1；星塵逐級增加；星核（任何一科都可以，從最多的那一科開始扣） */
const modCost = (k, to) => ({sp: 1, coins: (k === 'hp' ? 40 : 20) * to, mats: to - 1});

/* 各科被動技能：t 是說明，{v} 換成這一級的數值 */
const PAS_MAX = 3;
const PASSIVES = {
  math: {name: '驗算護盾', t: '數學題答錯時不扣愛心，每場 {v}', v: L => L + ' 次'},
  chinese: {name: '字字珠璣', t: '國文題答錯時連擊不中斷，每場 {v}', v: L => L + ' 次'},
  english: {name: '單字連鎖', t: '英語題答對時連擊多 +1，每場 {v}', v: L => L + ' 次'},
  biology: {name: '細胞再生', t: '生物題答對時回復 1 顆愛心，每場 {v}', v: L => L + ' 次'},
  physchem: {name: '催化反應', t: '理化題答對時傷害 {v}', v: L => '+' + 20 * L + '%'},
  earth: {name: '流星爆擊', t: '地科題答對時爆擊機率 {v}', v: L => '+' + 20 * L + '%'},
  history: {name: '以史為鏡', t: '歷史題答錯後，下一次答對傷害 {v}', v: L => '+' + 50 * L + '%'},
  geography: {name: '地形掩護', t: '地理題答錯時，閃過反擊的機率 {v}', v: L => 20 * L + '%'},
  civics: {name: '團結護盾', t: '公民題答對、連擊每滿 3 次就得到 1 個 🛡️ 護盾，每場 {v}', v: L => L + ' 次'},
};
/* 被動升到第 to 級：技能點 1、那一科的星核 to + 1 顆、星塵 30 × to */
const pasCost = (sid, to) => ({sp: 1, coins: 30 * to, mats: to + 1, sid});

/* 太空船屬性（emoji 對應，舊存檔的 p.ship、p.ships 不用改）。atk：火力；hp：多幾顆愛心；combo：爆擊倍率；pas：專屬被動；ult：⚡ 艦船大招的種類（ULTS） */
const SHIP_STATS = {
  '🚀': {cost: 0, name: '星航號', atk: 100, hp: 0, combo: 1.5, pas: '', pdesc: '均衡型：沒有特殊能力', ult: 'laser'},
  '🛸': {cost: 60, name: '飛碟', atk: 100, hp: 0, combo: 1.5, pas: 'shield', pdesc: '護盾產生器：🛡️ 護盾技能每場 +1 次', ult: 'overload'},
  '🛰️': {cost: 120, name: '衛星', atk: 105, hp: 0, combo: 1.5, pas: 'precharge', pdesc: '衛星導航：戰鬥開始時大招充能 30%（Lv.4 解鎖大招後生效）', ult: 'laser'},
  '✈️': {cost: 200, name: '噴射機', atk: 110, hp: 0, combo: 1.5, pas: 'first', pdesc: '先制攻擊：每場第一次答對，傷害 ×2', ult: 'laser'},
  '🚁': {cost: 300, name: '救援直升機', atk: 100, hp: 1, combo: 1.5, pas: 'heal', pdesc: '救援艙：❤️ 緊急修復每場 +1 次（Lv.2 解鎖修復後生效）', ult: 'overload'},
  '🦄': {cost: 450, name: '獨角獸', atk: 110, hp: 0, combo: 1.7, pas: 'combo2', pdesc: '彩虹連擊：連擊效果提早 1 題（瞄準時金色區更寬；減少動態時連續答對 2 題就爆擊）', ult: 'laser'},
  '🐉': {cost: 700, name: '神龍', atk: 120, hp: 0, combo: 1.6, pas: 'crit', pdesc: '龍之怒：每次答對有 20% 機率直接爆擊', ult: 'laser'},
  '🧙': {cost: 1000, name: '大法師', atk: 115, hp: 1, combo: 1.6, pas: 'arcane', pdesc: '奧術充能：每答對一題，大招多充能 10%', ult: 'overload'},
};
/* ⚡ 艦船大招：雷射齊射（直接打掉迷霧獸一部分 HP，但最後一擊要靠答對）、護盾過載（回 1 顆愛心，下一題答對傷害加倍）。v(p)：這一級的效果說明 */
const ULTS = {
  laser: {ic: '🔆', name: '雷射齊射', v: p => `直接打掉迷霧獸 ${Math.round(p * 100)}% 的 HP（最後一擊要靠答對）`},
  overload: {ic: '🛡️', name: '護盾過載', v: p => `回復 1 顆愛心，下一題答對傷害 ×${p}`},
};
const shipOf = e => SHIP_STATS[e] || SHIP_STATS['🚀'];
const shipsCost = ships => (ships || []).reduce((s, e) => s + ((SHIP_STATS[e] || {}).cost || 0), 0);   // 擁有的太空船總共花了多少星塵（備份合併用）

/* 星核掉落：精熟一章 3 顆；第一次打倒星球的 Boss 2 顆；全部答對再 +1；星系守護者 1 顆；錯題復仇戰 1 顆；打倒進入狂暴階段的迷霧獸再 +1 */
const DROP = {mast: 3, first: 2, perfect: 1, guard: 1, redo: 1, rage: 1};
const bossDrop = (first, perfect) => (first ? DROP.first : 0) + (perfect ? DROP.perfect : 0);
function drop(r, sid, n) { if (!r || !sid || !(n > 0)) return 0; r.mats[sid] = (r.mats[sid] || 0) + n; return n; }

/* ---------- 存檔 ---------- */
const blank = () => ({lv: 1, sp: 0, mats: {}, mods: {atk: 0, hp: 0, crit: 0, charge: 0}, passives: {}});
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
function norm(r) {                               // 補齊缺少的欄位（原地修改，舊的值不動）
  const b = blank();
  r.lv = Math.max(1, Math.floor(+r.lv) || 1); r.sp = Math.max(0, Math.floor(+r.sp) || 0);
  r.mats = obj(r.mats); r.mods = {...b.mods, ...obj(r.mods)}; r.passives = obj(r.passives);
  return r;
}
/* 舊存檔第一次載入：依現有經驗補算等級與技能點，依精熟過的章節、打倒過的 Boss 補發星核（和之後的掉落規則一樣）。
   sidOf(單元 id) → 科目 id。回傳 true 代表這次才建立。已經有 p.rpg 時只補齊欄位。 */
function migrate(p, sidOf) {
  if (p.rpg) { norm(p.rpg); return false; }
  const r = blank(); r.lv = level(p.xp); r.sp = r.lv - 1;
  const add = (uid, n) => { const s = sidOf ? sidOf(uid) : null; if (s) r.mats[s] = (r.mats[s] || 0) + n; };
  Object.keys(obj(p.mast)).forEach(u => add(u, DROP.mast));
  Object.keys(obj(p.core)).forEach(u => { if (obj(p.core[u]).b) add(u, DROP.first); });
  p.rpg = r; return true;
}
/* 經驗增加後的升級檢查：每升 1 級 +1 技能點；回傳 {from, to, gained, unlocks: 這次新解鎖的能力} */
function levelUp(r, xp) {
  const from = r.lv, to = level(xp);
  if (to <= from) return {from, to: from, gained: 0, unlocks: []};
  r.lv = to; r.sp += to - from;
  return {from, to, gained: to - from, unlocks: UNLOCKS.filter(u => u.lv > from && u.lv <= to)};
}
const sum = o => Object.keys(obj(o)).reduce((a, k) => a + Math.max(0, +o[k] || 0), 0);
const spSpent = r => sum(r.mods) + sum(r.passives);
const spLeft = r => Math.max(0, (r.lv || 1) - 1 - spSpent(r));
const totalMats = m => sum(m);

/* ---------- 戰鬥能力 ---------- */
/* 艦長等級＋模組＋被動＋太空船 → 這一場戰鬥的能力 */
function stats(r, ship) {
  r = obj(r); const lv = r.lv || 1, m = {atk: 0, hp: 0, crit: 0, charge: 0, ...obj(r.mods)}, s = shipOf(ship), ult = has(lv, 'ult'), ultKind = ULTS[s.ult] ? s.ult : 'laser', evo = has(lv, 'ult2');
  return {
    lv, ship: s,
    atk: s.atk + 5 * m.atk,                                      // 火力：100 ＝ 一般命中
    hearts: s.hp + m.hp,                                         // 比這場戰鬥原本的愛心多幾顆
    combo: Math.round((s.combo + 0.1 * m.crit) * 10) / 10,       // 爆擊倍率（瞄準命中金色區、連擊、幸運爆擊都用這個）
    critAt: s.pas === 'combo2' ? 2 : 3,                          // 直接結算（減少動態）時，連續答對幾題開始爆擊
    critPct: s.pas === 'crit' ? 20 : 0,                          // 每次答對直接爆擊的機率（%）
    scan: 1,
    shield: 1 + (s.pas === 'shield' ? 1 : 0) + (has(lv, 'shield2') ? 1 : 0),
    heal: has(lv, 'heal') ? 1 + (s.pas === 'heal' ? 1 : 0) : 0,
    ult, ultKind,                                                // ⚡ 艦船大招（Lv.4 解鎖），種類看太空船
    ultPow: ultKind === 'laser' ? (evo ? 0.35 : 0.25) : (evo ? 3 : 2),   // 雷射齊射：打掉最大 HP 的幾成；護盾過載：下一題傷害倍率（Lv.6 大招進化）
    charge: ult ? 20 + 5 * m.charge + (s.pas === 'arcane' ? 10 : 0) : 0,          // 每答對一題充能幾 %
    charge0: ult ? Math.min(100, (s.pas === 'precharge' ? 30 : 0) + (has(lv, 'ace') ? 50 : 0)) : 0,
    first: s.pas === 'first' ? 2 : 1,
    pas: has(lv, 'pas') ? {...obj(r.passives)} : {},
  };
}
/* 打倒一般 Boss（K 次一般命中的血量）最少要答對幾題（不算爆擊） */
const hitsToWin = (S, K = 8) => Math.ceil(K / (S.atk / 100) - 1e-9);

/* ---------- 升級 ---------- */
function cost(r, kind, key) {
  const cur = kind === 'mod' ? (r.mods[key] || 0) : (r.passives[key] || 0), max = kind === 'mod' ? MODS[key].max : PAS_MAX;
  return cur >= max ? null : kind === 'mod' ? modCost(key, cur + 1) : pasCost(key, cur + 1);
}
/* st = {rpg, coins}（直接傳個人存檔 p）。回傳 {ok, why, cost, max} */
function check(st, kind, key) {
  const r = st.rpg, def = kind === 'mod' ? MODS[key] : kind === 'pas' ? PASSIVES[key] : null;
  if (!r || !def) return {ok: false, why: '沒有這個項目'};
  const need = kind === 'pas' ? 'pas' : def.need;
  if (need && !has(r.lv, need)) return {ok: false, why: `艦長 Lv.${unlockLv(need)} 解鎖`, locked: true};
  const c = cost(r, kind, key);
  if (!c) return {ok: false, why: '已經是最高級', max: true};
  if (r.sp < c.sp) return {ok: false, why: '技能點不夠', cost: c};
  if ((st.coins || 0) < c.coins) return {ok: false, why: '星塵不夠', cost: c};
  if ((kind === 'pas' ? r.mats[key] || 0 : totalMats(r.mats)) < c.mats) return {ok: false, why: '星核不夠', cost: c};
  return {ok: true, cost: c};
}
function takeMats(mats, n) {                     // 模組用的星核：從最多的那一科開始扣（一樣多就照科目順序）
  const taken = {};
  for (; n > 0; n--) {
    const s = Object.keys(mats).filter(k => mats[k] > 0).sort((a, b) => mats[b] - mats[a] || SUBJECTS.indexOf(a) - SUBJECTS.indexOf(b))[0];
    if (!s) break;
    mats[s]--; taken[s] = (taken[s] || 0) + 1;
  }
  return taken;
}
function upgrade(st, kind, key) {                // 成功才扣技能點、星塵、星核；失敗時什麼都不改
  const ck = check(st, kind, key); if (!ck.ok) return ck;
  const r = st.rpg, c = ck.cost;
  r.sp -= c.sp; st.coins -= c.coins;
  const taken = kind === 'pas' ? {[key]: c.mats} : takeMats(r.mats, c.mats);
  if (kind === 'pas') { r.mats[key] -= c.mats; r.passives[key] = (r.passives[key] || 0) + 1; } else r.mods[key]++;
  return {ok: true, cost: c, taken};
}
/* 機庫的「升級前 → 升級後」：a 是現在的能力，b 是再升一級後的能力（不能升級時 b ＝ a） */
function preview(r, ship, kind, key) {
  const a = stats(r, ship), nr = JSON.parse(JSON.stringify(obj(r)));
  nr.mods = {atk: 0, hp: 0, crit: 0, charge: 0, ...obj(nr.mods)}; nr.passives = obj(nr.passives);
  if (kind === 'mod' && (nr.mods[key] || 0) < MODS[key].max) nr.mods[key] = (nr.mods[key] || 0) + 1;
  if (kind === 'pas' && (nr.passives[key] || 0) < PAS_MAX) nr.passives[key] = (nr.passives[key] || 0) + 1;
  return {a, b: stats(nr, ship)};
}

/* ---------- 戰鬥結算 ---------- */
/* 一場戰鬥開始時的狀態（app.js 會再加上 hearts、max 等欄位）。pm／pc／pe／pb／pv：數學、國文、英語、生物、公民被動這場還能用幾次 */
function battleInit(S) {
  const P = S.pas || {};
  return {scan: S.scan, shield: S.shield, shieldOn: false, heal: S.heal, charge: S.charge0, armed: false, armMul: 1, first: true, lesson: 0, combo: 0, rage: false,
    pm: P.math || 0, pc: P.chinese || 0, pe: P.english || 0, pb: P.biology || 0, pv: P.civics || 0};
}
/* ---------- 動作化：答對後的瞄準條 ----------
   指針在瞄準條上來回移動，抓準金色區按下發射（空白鍵或點一下）就爆擊：倍率 ＝ 太空船的爆擊倍率，正中央最多再加 0.5（新手 ×1.5～×2）。
   連擊越多金色區越寬；狂暴階段指針變快、金色區變窄。減少動態、系統減少動態、自動測試時不瞄準，照連擊規則直接結算（和改版前一樣）。 */
const AIM = {T: 1000, win: 2600, grace: 250, w0: 0.14, dw: 0.04, steps: 4, rageT: 0.75, rageW: 0.8, perfect: 0.75, bonus: 0.5};
function aimZone(S, b, sid, rage) {              // 這一擊的金色區寬度 w（瞄準條全長 ＝ 1）和指針走完一趟的毫秒數 T
  const c = (b.combo || 0) + 1 + (sid === 'english' && b.pe > 0 ? 1 : 0) + (S.critAt === 2 ? 1 : 0);   // 答對這題之後的連擊數（獨角獸提早一級）
  let w = AIM.w0 + AIM.dw * Math.min(Math.max(0, c - 1), AIM.steps), T = AIM.T;
  if (rage) { w *= AIM.rageW; T *= AIM.rageT; }
  return {w: Math.round(w * 1000) / 1000, T};
}
const needle = (t, T, ph = 0) => { const u = ((t / T + ph) % 2 + 2) % 2; return u <= 1 ? u : 2 - u; };   // 經過 t 毫秒時指針在哪裡（0～1 來回；ph 是起點 0～2）
function aimAt(x, c, w) {                        // 指針在 x 時按下發射：有沒有在金色區（中心 c、寬 w）裡，prec 是準度（正中央 1、邊緣 0）
  const d = Math.abs(x - c), h = w / 2;
  return d <= h + 1e-9 ? {gold: true, prec: Math.round(Math.max(0, Math.min(1, 1 - d / h)) * 1000) / 1000} : {gold: false, prec: 0};
}
const critMul = (S, aim) => aim && aim.gold ? Math.round((S.combo + AIM.bonus * aim.prec) * 100) / 100 : S.combo;   // 瞄準爆擊的倍率
const luckPct = (S, sid) => S.critPct + (sid === 'earth' ? 20 * ((S.pas || {}).earth || 0) : 0);                   // 幸運爆擊的機率（神龍、地科被動）
/* 答對：b 是戰鬥狀態（會被改動：combo、hearts、charge…），sid 是這題的科目，roll 是 0～1 的亂數（測試時固定）。
   aim：瞄準的結果 {gold, prec}；沒有 aim ＝ 直接結算，照連擊規則（連續答對 critAt 題以上爆擊）。
   回傳 {mul: 這一擊是一般命中的幾倍, crit, perfect, fx: 發動了哪些效果} */
function hit(S, b, sid, roll = Math.random(), aim) {
  const P = S.pas || {}, fx = [];
  b.combo++;
  if (sid === 'english' && b.pe > 0) { b.combo++; b.pe--; fx.push('🔤 單字連鎖：連擊 +1'); }
  const base = aim ? !!aim.gold : b.combo >= S.critAt, luck = luckPct(S, sid), lucky = luck > 0 && roll * 100 < luck, crit = base || lucky;
  if (lucky && !base) fx.push(sid === 'earth' && P.earth ? '🌏 流星爆擊！' : '🐉 龍之怒：爆擊！');
  const cm = crit ? Math.max(S.combo, critMul(S, aim)) : 1, perfect = !!(aim && aim.gold && aim.prec >= AIM.perfect);
  if (aim && aim.gold) fx.push(`🎯 ${perfect ? '完美瞄準' : '瞄準爆擊'} ×${cm}`);
  let mul = S.atk / 100 * cm;
  if (b.first) { b.first = false; if (S.first > 1) { mul *= S.first; fx.push(`✈️ 先制攻擊 ×${S.first}`); } }
  if (sid === 'physchem' && P.physchem) { mul *= 1 + 0.2 * P.physchem; fx.push(`⚗️ 催化反應：傷害 +${20 * P.physchem}%`); }
  if (b.lesson) { mul *= 1 + 0.5 * b.lesson; fx.push(`🏛️ 以史為鏡：傷害 +${50 * b.lesson}%`); b.lesson = 0; }
  if (b.armed) { const m = b.armMul > 1 ? b.armMul : 2; mul *= m; b.armed = false; b.armMul = 1; fx.push(`🛡️ 護盾過載：傷害 ×${m}`); }
  if (sid === 'biology' && b.pb > 0 && b.hearts < b.max) { b.hearts++; b.pb--; fx.push('🧬 細胞再生：愛心 +1'); }
  if (sid === 'civics' && b.pv > 0 && b.combo % 3 === 0) { b.shield++; b.pv--; fx.push('⚖️ 團結護盾：🛡️ 護盾 +1'); }
  if (S.ult) b.charge = Math.min(100, b.charge + S.charge);
  return {mul: Math.round(mul * 1000) / 1000, crit, perfect, fx};
}
/* 答錯：依序看 🛡️ 護盾（擋下並反彈）→ 數學「驗算護盾」→ 地理「地形掩護」，都沒有才扣 1 顆愛心。
   回傳 {hurt: 有沒有扣愛心, reflect: 護盾反彈的傷害（一般命中的幾倍）, fx} */
function miss(S, b, sid, roll = Math.random()) {
  const P = S.pas || {}, fx = [];
  let hurt = true, reflect = 0;
  if (b.shieldOn) { b.shieldOn = false; hurt = false; reflect = S.atk / 100; fx.push('🛡️ 護盾擋下攻擊，還把它反彈回去！'); }
  else if (sid === 'math' && b.pm > 0) { b.pm--; hurt = false; fx.push('📐 驗算護盾：這次不扣愛心'); }
  else if (sid === 'geography' && P.geography && roll * 100 < 20 * P.geography) { hurt = false; fx.push('🗺️ 地形掩護：閃過反擊！'); }
  if (hurt) b.hearts--;
  if (sid === 'chinese' && b.pc > 0 && b.combo > 0) { b.pc--; fx.push(`📖 字字珠璣：連擊 ×${b.combo} 保住了`); } else b.combo = 0;
  if (sid === 'history' && P.history) { b.lesson = P.history; fx.push('🏛️ 以史為鏡：記取教訓，下一次答對傷害提高'); }
  return {hurt, reflect, fx};
}
/* 打倒迷霧獸的條件：傷害夠了，而且答對的題數不少於答錯的。升級讓答錯不扣血之後，亂點也不能贏，答錯的題目要真的答對才行。
   直接結算、沒有任何升級時這條不會擋住勝利：K ≥ 4 的戰鬥最多答錯 3 題（2 顆愛心＋1 次護盾），卻至少要答對 3 題（test-rpg.mjs 逐一檢查）。
   瞄準很準時傷害比較高，小 Boss 可能提早被這條擋住，要再答對才會倒下（規則一樣：答對不少於答錯）。 */
const beat = (b, K) => b.dealt >= K - 1e-9 && b.right * 2 >= b.total;
/* 模組、被動升級總共花了多少星塵（備份合併用：先升級、再匯入舊備份，星塵不會變回來） */
function coinsSpent(r) {
  if (!r) return 0; let s = 0;
  MOD_KEYS.forEach(k => { for (let L = 1; L <= Math.min(+(r.mods || {})[k] || 0, MODS[k].max); L++) s += modCost(k, L).coins; });
  Object.keys(r.passives || {}).forEach(sid => { if (PASSIVES[sid]) for (let L = 1; L <= Math.min(+r.passives[sid] || 0, PAS_MAX); L++) s += pasCost(sid, L).coins; });
  return s;
}
function useHeal(b) { if (!(b.heal > 0) || b.hearts >= b.max) return false; b.heal--; b.hearts++; return true; }     // ❤️ 緊急修復
/* ⚡ 艦船大招（充能 100% 才能用）。K：這隻迷霧獸的 HP（一般命中的幾倍）。成功才把充能歸零。
   雷射齊射：打掉 ultPow × K，但最多打到剩 1 HP（最後一擊要靠答對）；護盾過載：回 1 顆愛心（滿了就不回），下一題答對傷害 × ultPow。
   回傳 {ok, kind, dmg, heal, mul, why} */
function useUlt(S, b, K) {
  if (!S.ult || !(b.charge >= 100)) return {ok: false, why: '大招還沒充滿'};
  if (S.ultKind === 'laser') {
    const room = K - 0.01 - b.dealt;
    if (room <= 1e-9) return {ok: false, why: '迷霧獸只剩 1 HP 了，答對下一題就能打倒它！'};
    const dmg = Math.round(Math.min(S.ultPow * K, room) * 1000) / 1000;
    b.dealt = Math.round((b.dealt + dmg) * 1000) / 1000; b.charge = 0;
    return {ok: true, kind: 'laser', dmg};
  }
  if (b.armed) return {ok: false, why: '護盾過載已經啟動了：下一題答對就會發動'};
  const heal = b.hearts < b.max ? 1 : 0;
  b.hearts += heal; b.armed = true; b.armMul = S.ultPow; b.charge = 0;
  return {ok: true, kind: 'overload', heal, mul: S.ultPow};
}
/* 狂暴階段：迷霧獸的 HP 降到一半以下（打倒時一定會經過）。狂暴時瞄準條變快、金色區變窄，打倒後多掉 1 顆星核 */
const RAGE = 0.5;
const enraged = (b, K) => b.dealt >= K * RAGE - 1e-9;
/* 輸了不歸零：已經答對的題目照樣給安慰獎（每題經驗 3、星塵 2） */
const consolation = right => { const r = Math.max(0, Math.floor(+right) || 0); return {xp: 3 * r, coins: 2 * r}; };

G.RPG = {level, levelFloor, SUBJECTS, MOD_KEYS, UNLOCKS, unlockLv, has, MODS, modCost, PAS_MAX, PASSIVES, pasCost, SHIP_STATS, ULTS, shipOf, shipsCost, coinsSpent,
  DROP, bossDrop, drop, blank, norm, migrate, levelUp, spSpent, spLeft, totalMats, stats, hitsToWin, cost, check, takeMats, upgrade, preview,
  battleInit, AIM, aimZone, needle, aimAt, critMul, luckPct, hit, miss, beat, useHeal, useUlt, RAGE, enraged, consolation};
})(typeof globalThis !== 'undefined' ? globalThis : window);
