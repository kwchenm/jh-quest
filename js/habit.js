/* 學習習慣的純邏輯（不碰畫面、不碰存檔），瀏覽器和 node 測試共用。需要先載入 js/srs.js。
   - streak：連續天數和護盾（漏一天且有護盾就保住連續天數）
   - trend：這章最近 7 天比前 7 天進步多少
   - biasOf：依最近作答對錯，決定這章該多出簡單題還是困難題
   - titleOf／rarityOf：稱號與圖鑑卡稀有度 */
(function (G) {
'use strict';
const SRS = G.SRS;
const MAX_SHIELDS = 3, SHIELD_COST = 100;

/* 今天第一次練習時，算出新的連續天數。st = {last, streak, shields}；回傳 {streak, shields, used, reset}
   - 昨天有練習：連續 +1
   - 中間漏了 miss 天：有 ≥ miss 個護盾就各扣一個、保住連續天數（再 +1）；護盾不夠就從 1 重來（護盾不扣） */
function streak(st, today) {
  const keep = (n, s, used = 0, reset = false) => ({streak: n, shields: s, used, reset});
  if (st.last === today) return keep(st.streak, st.shields);
  if (!st.last) return keep(1, st.shields);
  const gap = SRS.daysBetween(st.last, today);
  if (gap < 0) return keep(Math.max(1, st.streak), st.shields);       // 裝置時間倒退：不動連續天數
  if (gap <= 1) return keep(st.streak + 1, st.shields);
  const miss = gap - 1;
  if (st.streak > 0 && st.shields >= miss) return keep(st.streak + 1, st.shields - miss, miss);
  return keep(1, st.shields, 0, st.streak > 1);
}

/* hist = {日期: [作答數, 答對數]}。最近 7 天（含今天）和再前 7 天的答對率；兩段都要 ≥ minN 次才算得出進步幅度 */
function trend(hist, today, minN = 3) {
  const sum = (a, b) => { let n = 0, r = 0;
    Object.keys(hist || {}).forEach(d => { const k = SRS.daysBetween(d, today); if (k >= a && k <= b) { n += hist[d][0]; r += hist[d][1]; } });
    return {n, acc: n ? r / n : 0}; };
  const now = sum(0, 6), prev = sum(7, 13);
  return {now, prev, delta: now.n >= minN && prev.n >= minN ? Math.round((now.acc - prev.acc) * 100) : null};
}

/* h = 最近作答（'1' 對、'0' 錯，最新的在後面）：少於 5 次不調整；答對率 ≥ 80% 多出難題（+1）；< 60% 多出簡單題（-1） */
function biasOf(h) {
  h = h || ''; if (h.length < 5) return 0;
  const acc = (h.split('1').length - 1) / h.length;
  return acc >= .8 ? 1 : acc < .6 ? -1 : 0;
}
const targetLv = bias => bias > 0 ? 2.6 : bias < 0 ? 1.4 : 2;        // 期望的題目難度（1 暖身、2 進階、3 挑戰）

const TITLES = [[0, '見習艦員'], [1, '迷霧偵察兵'], [3, '星球守護者'], [6, '知識領航員'], [10, '星系探險家'], [16, '宇宙學者'], [25, '銀河博士'], [40, '星際賢者'], [60, '傳說艦長']];
function titleOf(n) { let t = TITLES[0], next = null;
  TITLES.forEach(x => { if (n >= x[0]) t = x; });
  next = TITLES.find(x => x[0] > n) || null;
  return {n: t[0], name: t[1], next: next && {n: next[0], name: next[1], need: next[0] - n}}; }

const RARITY = [['common', '普通', '⚪'], ['rare', '稀有', '🔵'], ['epic', '史詩', '🟣'], ['legend', '傳說', '🟡']];
const rarityOf = roll => RARITY[roll < 50 ? 0 : roll < 80 ? 1 : roll < 95 ? 2 : 3];    // roll：0～99（由章節 id 算出，固定不變）

G.HABIT = {MAX_SHIELDS, SHIELD_COST, streak, trend, biasOf, targetLv, TITLES, titleOf, RARITY, rarityOf};
})(typeof globalThis !== 'undefined' ? globalThis : window);
