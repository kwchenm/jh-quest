// 題庫品質檢查：node scripts/quality.mjs [--all]
// 列出「正確答案是最長選項」（容易被猜中）與「正解說明太短」的題目。validate.mjs 也會用這裡的函式，以警告輸出。
// 題目 ID 的算法必須和 js/app.js 的 loadBank() 一致：題庫題 uid + ':' + (raw[9] || hash(題目))，快問 uid + '#' + hash(chk 題目)。
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const readJSON = f => JSON.parse(readFileSync(join(DATA, f), 'utf8'));

export const LIMIT_ALL = 0.30, LIMIT_SUBJECT = 0.35, SHORT_EXP = 15;

export const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const nq = t => String(t).replace(/[\s　，。、？！：；「」『』（）()…_—\-]+/g, '');
const bigram = t => { t = nq(t); const b = new Set(); for (let i = 0; i < t.length - 1; i++) b.add(t.slice(i, i + 2)); return b; };
export const sameQ = (a, b) => {                 // 和 js/app.js 的 sameQ 相同：題目很像、答案一樣就算重複
  if (nq(a.q) === nq(b.q)) return true;
  if (nq(a.right) !== nq(b.right)) return false;
  const A = bigram(a.q), B = bigram(b.q); let n = 0; A.forEach(t => { if (B.has(t)) n++; });
  return n / ((A.size + B.size - n) || 1) >= 0.25;
};
const len = s => [...String(s)].length;
// 正解「不比任何錯誤選項短，且至少比一個長」就算最長（和最長的同長也算；四個一樣長不算）
export const answerIsLongest = raw => { const a = len(raw[1]), w = raw.slice(2, 5).map(len); return w.every(v => a >= v) && w.some(v => a > v); };

// 讀出全部題目：bank = 題庫題，chk = 課程卡快問
export function loadAll() {
  const man = readJSON('manifest.json'), bank = [], chk = [];
  for (const s of man.subjects) {
    const b = readJSON(s.file), les = s.lessons ? readJSON(s.lessons).lessons : {};
    for (const u of b.units) {
      u.q.flatMap(it => Array.isArray(it) ? [[it, null]] : it.qs.map(r => [r, it])).forEach(([raw, set], i) =>   // 題組攤平成一題一題
        bank.push({sid: s.id, name: s.name, uid: u.id, g: u.g, i, raw, set, id: u.id + ':' + (raw[9] || hash(raw[0])), q: raw[0], right: raw[1]}));
      ((les[u.id] || {}).cards || []).forEach((c, ci) => {
        if (Array.isArray(c.chk)) chk.push({sid: s.id, uid: u.id, card: ci, raw: c.chk, id: u.id + '#' + hash(c.chk[0]), q: c.chk[0], right: c.chk[1]});
      });
    }
  }
  return {man, bank, chk};
}

export function quality({man, bank, chk} = loadAll()) {
  const longest = bank.filter(x => answerIsLongest(x.raw));
  const bySubject = man.subjects.map(s => {
    const all = bank.filter(x => x.sid === s.id), l = all.filter(x => answerIsLongest(x.raw));
    return {sid: s.id, name: s.name, n: all.length, long: l.length, ratio: all.length ? l.length / all.length : 0};
  });
  const shortExp = bank.filter(x => len(x.raw[5]) < SHORT_EXP);
  const ids = new Map(), dupIds = [];
  [...bank, ...chk].forEach(x => { if (ids.has(x.id)) dupIds.push([ids.get(x.id), x]); else ids.set(x.id, x); });
  const overlap = chk.filter(c => bank.some(b => b.uid === c.uid && sameQ(b, c)));   // 快問和同單元題庫題重複（遊戲裡會自動去掉）
  return {n: bank.length, longest, ratio: longest.length / bank.length, bySubject, shortExp, dupIds, overlap, chk};
}

const pc = r => (r * 100).toFixed(1) + '%';

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = quality(), all = process.argv.includes('--all');
  console.log(`正確答案是最長選項：${r.longest.length} / ${r.n} 題（${pc(r.ratio)}，目標低於 ${pc(LIMIT_ALL)}；每科低於 ${pc(LIMIT_SUBJECT)}）`);
  r.bySubject.forEach(s => console.log(`  ${s.ratio >= LIMIT_SUBJECT ? '✘' : '✔'} ${s.name}：${s.long} / ${s.n}（${pc(s.ratio)}）`));
  if (all) r.longest.forEach(x => console.log(`  ${x.id}  ${x.uid} q[${x.i}]  ${x.q}\n      正解：${x.raw[1]}\n      錯誤：${x.raw.slice(2, 5).join(' ／ ')}`));
  console.log(`正解說明少於 ${SHORT_EXP} 字：${r.shortExp.length} 題`);
  if (all) r.shortExp.forEach(x => console.log(`  ${x.id}  ${x.uid} q[${x.i}]  ${x.q}｜${x.raw[5]}`));
  console.log(`快問和同單元題庫題重複：${r.overlap.length} / ${r.chk.length} 題（遊戲會自動去掉重複的）`);
  if (r.dupIds.length) console.log(`題目 ID 重複：${r.dupIds.map(([a, b]) => a.id).join('、')}`);
  if (!all) console.log('加上 --all 可以列出每一題。');
}
