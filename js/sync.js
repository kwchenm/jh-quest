/* 每週統計與備份合併的純邏輯（不碰畫面、不碰 localStorage），瀏覽器和 node 測試共用。需要先載入 js/srs.js、js/rpg.js。
   - weekStats：把每日紀錄 p.log 加總成最近 7 天的數字（家長週報用）
   - mergeProfile：匯入備份時，把兩份同名的存檔合併起來（取較大值、取聯集），不覆蓋任何一方的紀錄 */
(function (G) {
'use strict';
const SRS = G.SRS, RPG = G.RPG;

/* log = {日期: {n, right, mins}}；回傳 today 往前 7 天（含今天）的合計 */
function weekStats(log, today, days = 7) {
  const s = {n: 0, right: 0, mins: 0, acc: 0, active: 0};
  Object.keys(log || {}).forEach(d => {
    const k = SRS.daysBetween(d, today);
    if (k < 0 || k >= days) return;
    const e = log[d] || {};
    s.n += e.n || 0; s.right += e.right || 0; s.mins += e.mins || 0;
    if (e.n) s.active++;
  });
  s.acc = s.n ? s.right / s.n : 0;
  s.mins = Math.round(s.mins);
  return s;
}

const later = (a, b) => (a && b ? (a > b ? a : b) : a || b || '');
const mx = (a, b) => Math.max(a || 0, b || 0);
const uni = (a, b) => [...new Set([...(a || []), ...(b || [])])];

/* 兩份同名存檔合併：數字取大、紀錄取聯集、日期取較晚的。a 是目前裝置的存檔，b 是匯入的存檔。回傳新物件，不改動 a、b */
function mergeProfile(a, b) {
  a = JSON.parse(JSON.stringify(a || {})); b = JSON.parse(JSON.stringify(b || {}));
  const o = {...a};
  o.xp = mx(a.xp, b.xp); o.done = mx(a.done, b.done); o.right = mx(a.right, b.right);
  o.streak = mx(a.streak, b.streak); o.maxStreak = mx(a.maxStreak, b.maxStreak); o.shields = mx(a.shields, b.shields);
  o.lastDay = later(a.lastDay, b.lastDay);
  o.ships = uni(a.ships || ['🚀'], b.ships || []);
  o.ship = a.ship || b.ship || '🚀';
  o.core = {...(b.core || {})};
  Object.keys(a.core || {}).forEach(u => { const x = a.core[u] || {}, y = o.core[u] || {}; o.core[u] = {e: x.e || y.e ? 1 : 0, g: x.g || y.g ? 1 : 0, b: x.b || y.b ? 1 : 0}; });
  o.wrong = {...(b.wrong || {})}; Object.keys(a.wrong || {}).forEach(id => { o.wrong[id] = mx(a.wrong[id], o.wrong[id]); });
  o.best = {...(b.best || {})}; Object.keys(a.best || {}).forEach(k => { o.best[k] = mx(a.best[k], o.best[k]); });
  o.at = {...(b.at || {}), ...(a.at || {})};
  o.daily = (a.daily && b.daily && a.daily.d === b.daily.d) ? (() => {
    const g = {...a.daily.got, ...b.daily.got}, r = {d: a.daily.d, got: g};
    ['t10', 'rev', 'lit', 'right', 'boss', 'game', 'dadWin', 'ult', 'up', 'crit'].forEach(k => { r[k] = mx(a.daily[k], b.daily[k]); });
    if (a.daily.goal || b.daily.goal) r.goal = a.daily.goal || b.daily.goal;   // 今天的遊戲目標（同一天兩邊抽到的通常一樣）
    return r; })()
    : ((a.daily && a.daily.d) >= ((b.daily && b.daily.d) || '') ? a.daily : b.daily) || {d: ''};
  o.ust = {...(b.ust || {})};
  Object.keys(a.ust || {}).forEach(u => { const x = a.ust[u], y = o.ust[u]; if (!y || (x.n || 0) >= (y.n || 0)) o.ust[u] = x; });
  o.rv = a.rv || b.rv;
  o.bq = {...(b.bq || {})}; Object.keys(a.bq || {}).forEach(u => { o.bq[u] = uni(a.bq[u], o.bq[u]).slice(0, 60); });
  o.srs = {...(b.srs || {})};
  Object.keys(a.srs || {}).forEach(id => { const x = a.srs[id], y = o.srs[id]; if (!y || x.due > y.due || (x.due === y.due && x.box > y.box)) o.srs[id] = x; });
  o.miss = {...(b.miss || {})};
  Object.keys(a.miss || {}).forEach(id => { const x = a.miss[id], y = o.miss[id] || []; o.miss[id] = x.map((c, i) => mx(c, y[i])); });
  o.t10 = {d: later((a.t10 || {}).d, (b.t10 || {}).d), n: mx((a.t10 || {}).n, (b.t10 || {}).n)};
  o.exam = (a.exam && a.exam.date) ? a.exam : (b.exam || a.exam);
  o.rewards = {list: [], log: [], pin: (a.rewards && a.rewards.pin) || (b.rewards && b.rewards.pin) || ''};
  const byId = {}; [...((a.rewards || {}).list || []), ...((b.rewards || {}).list || [])].forEach(r => { byId[r.id] = byId[r.id] || r; }); o.rewards.list = Object.values(byId);
  const seen = new Set(); [...((a.rewards || {}).log || []), ...((b.rewards || {}).log || [])].forEach(l => { const k = l.d + '|' + l.name + '|' + l.cost; if (!seen.has(k)) { seen.add(k); o.rewards.log.push(l); } });
  o.rewards.log.sort((x, y) => (x.d < y.d ? 1 : -1)); o.rewards.log = o.rewards.log.slice(0, 50);
  o.mast = {...(b.mast || {})}; Object.keys(a.mast || {}).forEach(u => { const x = a.mast[u]; o.mast[u] = o.mast[u] && o.mast[u] < x ? o.mast[u] : x; });
  o.hist = {...(b.hist || {})};
  Object.keys(a.hist || {}).forEach(u => { const h = {...((b.hist || {})[u] || {})}; Object.keys(a.hist[u]).forEach(d => { const x = a.hist[u][d], y = h[d] || [0, 0]; h[d] = [mx(x[0], y[0]), mx(x[1], y[1])]; }); o.hist[u] = h; });
  o.log = {...(b.log || {})};
  Object.keys(a.log || {}).forEach(d => { const x = a.log[d], y = o.log[d] || {}; o.log[d] = {n: mx(x.n, y.n), right: mx(x.right, y.right), mins: mx(x.mins, y.mins)}; });
  if (a.rpg || b.rpg) {                          // RPG：等級、模組、被動取較高的；星核每科取較大值
    const x = a.rpg || {}, y = b.rpg || {}, keys = k => [...new Set([...Object.keys(x[k] || {}), ...Object.keys(y[k] || {})])];
    const r = {lv: Math.max(x.lv || 1, y.lv || 1), mats: {}, mods: {atk: 0, hp: 0, crit: 0, charge: 0}, passives: {}};
    ['mats', 'mods', 'passives'].forEach(k => keys(k).forEach(i => { r[k][i] = mx((x[k] || {})[i], (y[k] || {})[i]); }));
    r.sp = RPG.spLeft(r);                        // 技能點＝等級給的點數 − 已經花掉的：不會因為匯入舊備份而多出來，也不會少
    o.rpg = r;
  }
  // 星塵：不能直接取較大值，否則「先兌換獎勵、升級或買太空船，再匯入舊備份」就能把花掉的星塵變回來。
  // 改成：每一份「賺過的星塵」＝ 現有＋已經花掉的（兌換紀錄、模組與被動升級、太空船），取較大的那份，再減掉合併後已經花掉的。
  // 備份還原時剛好正確；兩台裝置各自賺的星塵只算較多的那一邊（和以前取較大值一樣保守）。買護盾沒有紀錄，所以不算在內。
  const spent = p => ((p.rewards || {}).log || []).reduce((s, l) => s + (+l.cost || 0), 0) + RPG.coinsSpent(p.rpg) + RPG.shipsCost(p.ships);
  o.coins = Math.max(0, Math.max((+a.coins || 0) + spent(a), (+b.coins || 0) + spent(b)) - spent(o));
  return o;
}

G.SYNC = {weekStats, mergeProfile};
})(typeof globalThis !== 'undefined' ? globalThis : window);
