// 學習習慣邏輯（js/habit.js）的測試：node scripts/test-habit.mjs
// 涵蓋：連續天數與護盾、進步幅度、自適應難度、稱號、稀有度、每日遊戲目標
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// 兩個檔案要在同一個環境執行，HABIT 才讀得到 SRS
const sb = {}; vm.createContext(sb); sb.globalThis = sb;
for (const f of ['srs', 'habit']) vm.runInContext(readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'), sb);
const H = sb.HABIT;
let fails = 0, n = 0;
const eq = (got, want, name) => { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) { fails++; console.error(`✘ ${name}\n   得到 ${g}\n   應為 ${w}`); } };
const T = '2026-12-14';

// 連續天數
eq(H.streak({last: '', streak: 0, shields: 0}, T), {streak: 1, shields: 0, used: 0, reset: false}, '第一次練習');
eq(H.streak({last: T, streak: 5, shields: 1}, T), {streak: 5, shields: 1, used: 0, reset: false}, '今天已經練過：不變');
eq(H.streak({last: '2026-12-13', streak: 5, shields: 1}, T), {streak: 6, shields: 1, used: 0, reset: false}, '昨天有練：+1，護盾不動');
eq(H.streak({last: '2026-12-12', streak: 5, shields: 1}, T), {streak: 6, shields: 0, used: 1, reset: false}, '漏一天有護盾：保住、扣 1 個');
eq(H.streak({last: '2026-12-12', streak: 5, shields: 0}, T), {streak: 1, shields: 0, used: 0, reset: true}, '漏一天沒護盾：從 1 重來');
eq(H.streak({last: '2026-12-11', streak: 5, shields: 1}, T), {streak: 1, shields: 1, used: 0, reset: true}, '漏兩天只有 1 個護盾：不夠，重來且護盾保留');
eq(H.streak({last: '2026-12-11', streak: 5, shields: 3}, T), {streak: 6, shields: 1, used: 2, reset: false}, '漏兩天有 3 個護盾：扣 2 個');
eq(H.streak({last: '2026-12-12', streak: 1, shields: 0}, T), {streak: 1, shields: 0, used: 0, reset: false}, '只有 1 天的連續中斷：重來但不算「失去」');
eq(H.streak({last: '2026-12-20', streak: 5, shields: 1}, T), {streak: 5, shields: 1, used: 0, reset: false}, '裝置時間倒退：不動');
eq(H.streak({last: '2026-12-30', streak: 3, shields: 0}, '2027-01-01'), {streak: 1, shields: 0, used: 0, reset: true}, '跨年漏一天沒護盾');
eq(H.streak({last: '2026-12-30', streak: 3, shields: 1}, '2027-01-01'), {streak: 4, shields: 0, used: 1, reset: false}, '跨年漏一天有護盾');

// 進步幅度（最近 7 天 vs 前 7 天）
const hist = {'2026-12-14': [5, 4], '2026-12-10': [5, 4], '2026-12-05': [10, 5], '2026-11-01': [50, 0]};
eq(H.trend(hist, T), {now: {n: 10, acc: .8}, prev: {n: 10, acc: .5}, delta: 30}, '進步 30%');
eq(H.trend({'2026-12-14': [5, 4]}, T).delta, null, '前 7 天沒資料：不顯示進步');
eq(H.trend({'2026-12-14': [2, 2], '2026-12-05': [5, 1]}, T).delta, null, '最近 7 天少於 3 次：不顯示');
eq(H.trend({'2026-12-14': [5, 2], '2026-12-05': [5, 4]}, T).delta, -40, '退步會算出負數（畫面只在進步時才顯示）');
eq(H.trend({}, T).delta, null, '沒有資料');
eq(H.trend({'2026-12-08': [5, 5], '2026-12-07': [5, 0]}, T).now.n, 5, '第 7 天前（12/08）算最近 7 天、12/07 算前 7 天');

// 自適應難度
eq(H.biasOf(''), 0, '沒有紀錄');
eq(H.biasOf('1111'), 0, '少於 5 次不調整');
eq(H.biasOf('11111'), 1, '全對：多出難題');
eq(H.biasOf('1111111110'), 1, '90%：多出難題');
eq(H.biasOf('1111100000'), -1, '50%：多出簡單題');
eq(H.biasOf('1110110110'), 0, '70%：維持');
eq(H.biasOf('1111011110'), 1, '80% 剛好算高');
eq(H.biasOf('1101101110'), 0, '70%');
eq(H.biasOf('1010110100'), -1, '50%');
eq([H.targetLv(1), H.targetLv(0), H.targetLv(-1)], [2.6, 2, 1.4], '各偏向的目標難度');

// 稱號
eq(H.titleOf(0).name, '見習艦員', '0 章');
eq(H.titleOf(2).name, '迷霧偵察兵', '2 章');
eq(H.titleOf(3).name, '星球守護者', '3 章剛好升級');
eq(H.titleOf(3).next, {n: 6, name: '知識領航員', need: 3}, '下一個稱號');
eq(H.titleOf(99).next, null, '最高稱號沒有下一個');
eq(H.titleOf(60).name, '傳說艦長', '60 章');

// 稀有度
eq([0, 49, 50, 79, 80, 94, 95, 99].map(r => H.rarityOf(r)[1]), ['普通', '普通', '稀有', '稀有', '史詩', '史詩', '傳說', '傳說'], '稀有度分界');

// 每日遊戲目標：格式、同一天固定、相鄰兩天不重複、有條件的目標要符合條件才抽得到
eq(H.GOALS.every(g => g.length === 4 && typeof g[0] === 'string' && g[1] && g[2] > 0 && ['', 'ult', 'up'].includes(g[3])), true, '遊戲目標格式');
eq(new Set(H.GOALS.map(g => g[0])).size, H.GOALS.length, '遊戲目標的鍵不重複');
eq(H.goalOf(T, ['ult', 'up']), H.goalOf(T, ['ult', 'up']), '同一天固定同一個目標');
const days = [...Array(30)].map((_, i) => sb.SRS.addDays(T, i));
for (const can of [[], ['ult'], ['up'], ['ult', 'up']]) {
  const gs = days.map(d => H.goalOf(d, can));
  eq(gs.every((g, i) => !i || g !== gs[i - 1]), true, `相鄰兩天不重複（條件 ${can.join('、') || '無'}）`);
  eq(gs.every(g => { const c = H.GOALS.find(x => x[0] === g)[3]; return !c || can.includes(c); }), true, `沒解鎖的目標抽不到（條件 ${can.join('、') || '無'}）`);
  eq([...new Set(gs)].length, H.GOALS.filter(x => !x[3] || can.includes(x[3])).length, `30 天內每個能抽的目標都會輪到（條件 ${can.join('、') || '無'}）`);
}
eq(days.map(d => H.goalOf(d, [])).includes('ult'), false, '還沒解鎖大招：不會抽到「發動大招」');
eq(days.map(d => H.goalOf(d, [])).includes('up'), false, '沒有能升級的東西：不會抽到「機庫升級」');

if (fails) { console.error(`\n${fails} / ${n} 項失敗`); process.exit(1); }
console.log(`OK：學習習慣 ${n} 項測試全部通過。`);
