// 間隔複習（js/srs.js）的測試：node scripts/test-srs.mjs
// 涵蓋：升階與間隔、降階、未到期不升階、第 5 階封頂、到期排序、舊存檔遷移、日期跨月跨年
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = {};
vm.runInNewContext(readFileSync(new URL('../js/srs.js', import.meta.url), 'utf8'), { globalThis: ctx });
const S = ctx.SRS;
let fails = 0, n = 0;
const eq = (got, want, name) => { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) { fails++; console.error(`✘ ${name}\n   得到 ${g}\n   應為 ${w}`); } };

// 日期
eq(S.addDays('2026-12-13', 1), '2026-12-14', 'addDays 一般');
eq(S.addDays('2026-12-31', 1), '2027-01-01', 'addDays 跨年');
eq(S.addDays('2028-02-28', 1), '2028-02-29', 'addDays 閏年');
eq(S.daysBetween('2026-12-13', '2027-01-03'), 21, 'daysBetween');

// 答錯建立卡片：第 1 階、1 天後
let srs = {};
eq(S.review(srs, 'q1', false, '2026-12-13'), {box: 1, due: '2026-12-14'}, '答錯建立第 1 階');
// 從來沒答錯的題目答對不建立卡片
eq(S.review(srs, 'q9', true, '2026-12-13'), null, '沒有卡片時答對不建立');
eq('q9' in srs, false, '沒有卡片時答對不建立（確認）');

// 升階：每次都在到期日答對，間隔 1→3→7→14→30
let day = '2026-12-14';
const want = [[2, 3], [3, 7], [4, 14], [5, 30], [5, 30]];
want.forEach(([box, gap], i) => {
  const c = S.review(srs, 'q1', true, day);
  eq(c, {box, due: S.addDays(day, gap)}, `第 ${i + 1} 次到期答對 → 第 ${box} 階、${gap} 天後`);
  day = c.due;
});

// 未到期答對：不變
srs = {q2: {box: 2, due: '2026-12-20'}};
eq(S.review(srs, 'q2', true, '2026-12-15'), {box: 2, due: '2026-12-20'}, '未到期答對不升階');
// 到期當天、過期都算到期
eq(S.review({a: {box: 2, due: '2026-12-15'}}, 'a', true, '2026-12-15'), {box: 3, due: '2026-12-22'}, '到期當天答對升階');
eq(S.review({a: {box: 3, due: '2026-12-01'}}, 'a', true, '2026-12-15'), {box: 4, due: '2026-12-29'}, '過期很久答對也只升一階，從今天算間隔');

// 降階：任何階數答錯都回第 1 階（未到期也一樣）
srs = {q3: {box: 4, due: '2027-01-30'}};
eq(S.review(srs, 'q3', false, '2026-12-15'), {box: 1, due: '2026-12-16'}, '第 4 階答錯回第 1 階');
srs = {q4: {box: 5, due: '2026-12-15'}};
eq(S.review(srs, 'q4', false, '2026-12-15'), {box: 1, due: '2026-12-16'}, '第 5 階答錯回第 1 階');

// 到期排序
srs = {a: {box: 3, due: '2026-12-10'}, b: {box: 1, due: '2026-12-15'}, c: {box: 2, due: '2026-12-10'}, d: {box: 1, due: '2026-12-20'}, e: {box: 1, due: '2026-12-12'}};
eq(S.dueIds(srs, '2026-12-15'), ['c', 'a', 'e', 'b'], '到期清單：日期早的先，同日階數低的先，未到期的不列');
eq(S.byDue(['d', 'b', 'x', 'a'], srs, '2026-12-15'), ['a', 'x', 'b', 'd'], 'byDue：沒有卡片的當成今天到期');
eq(S.isDue(srs.d, '2026-12-15'), false, 'isDue 未到期');
eq(S.isDue(undefined, '2026-12-15'), false, 'isDue 沒有卡片');

// 舊存檔遷移
const p = {wrong: {'ma7a1:abc': 2, 'ch7a1:xyz': 1}};
eq(S.migrate(p, '2026-12-13'), 2, '遷移回傳筆數');
eq(p.srs, {'ma7a1:abc': {box: 1, due: '2026-12-13'}, 'ch7a1:xyz': {box: 1, due: '2026-12-13'}}, '錯題本 → 第 1 階、今天到期');
eq(p.wrong, {'ma7a1:abc': 2, 'ch7a1:xyz': 1}, '遷移不動 p.wrong');
p.wrong.new1 = 2;
eq(S.migrate(p, '2026-12-14'), 0, '已經有 p.srs 不再遷移');
eq(Object.keys(p.srs).length, 2, '已經有 p.srs 不再遷移（確認）');
const q = {};
eq(S.migrate(q, '2026-12-13'), 0, '沒有 wrong 的存檔也能遷移');
eq(q.srs, {}, '沒有 wrong 的存檔得到空的 srs');

if (fails) { console.error(`\n${fails} / ${n} 項失敗`); process.exit(1); }
console.log(`OK：間隔複習 ${n} 項測試全部通過。`);
