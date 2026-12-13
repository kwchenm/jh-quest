/* 間隔複習（Leitner 五階）：瀏覽器和 node 測試（scripts/test-srs.mjs）共用。
   卡片 = p.srs[題目 id] = {box: 1～5, due: 'YYYY-MM-DD'}
   - 答錯：回到第 1 階，1 天後再複習（不論原本在哪一階、有沒有到期）。
   - 答對：只有「已經到期」的卡片才升一階，下次複習的間隔依階數是 1、3、7、14、30 天；第 5 階答對維持第 5 階。
     還沒到期就答對（例如在 Boss 戰剛好遇到）不改變，避免一天內連續答對就直接跳到第 5 階。
   - 從來沒答錯的題目不會建立卡片。 */
(function (G) {
'use strict';
const GAPS = [1, 3, 7, 14, 30];
const addDays = (d, n) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };
const daysBetween = (a, b) => { const t = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((t(b) - t(a)) / 864e5); };
const isDue = (c, today) => !!c && c.due <= today;
function review(srs, id, ok, today) {
  const c = srs[id];
  if (!ok) return (srs[id] = {box: 1, due: addDays(today, GAPS[0])});
  if (!c || !isDue(c, today)) return c || null;
  const box = Math.min(GAPS.length, c.box + 1);
  return (srs[id] = {box, due: addDays(today, GAPS[box - 1])});
}
// 依到期日排序：越早到期越前面；同一天的話，階數低（比較不熟）的優先。沒有卡片的題目排在最前面（當成今天到期）。
function byDue(ids, srs, today) {
  const k = id => srs[id] || {box: 0, due: today};
  return ids.slice().sort((a, b) => { const A = k(a), B = k(b); return A.due < B.due ? -1 : A.due > B.due ? 1 : A.box - B.box; });
}
const dueIds = (srs, today) => byDue(Object.keys(srs).filter(id => isDue(srs[id], today)), srs, today);
// 舊存檔第一次載入：錯題本裡的題目都變成第 1 階、今天到期。已經有 p.srs 就不再遷移。
function migrate(p, today) {
  if (p.srs && typeof p.srs === 'object') return 0;
  p.srs = {};
  Object.keys(p.wrong || {}).forEach(id => { p.srs[id] = {box: 1, due: today}; });
  return Object.keys(p.srs).length;
}
G.SRS = {GAPS, addDays, daysBetween, isDue, review, byDue, dueIds, migrate};
})(typeof globalThis !== 'undefined' ? globalThis : window);
