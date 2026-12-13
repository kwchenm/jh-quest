// 題庫與課程格式檢查：node scripts/validate.mjs
// 題庫 data/<科目>.json 每題格式：["題目", "正確答案", "錯誤1", "錯誤2", "錯誤3", "正解說明", "錯1原因", "錯2原因", "錯3原因", "穩定key（選填）"]
// 第 10 欄是選填的穩定 key：改題目文字時填入「舊題目文字的 hash」，題目 ID 就不變，錯題本不會失效。
// 課程卡的 chk 格式：["題目", "正解", "錯1", "錯2", "正解說明", "錯1原因", "錯2原因"]
// 課程 data/lessons/<科目>.json：每個單元一份 {ic, hook, cards[], game}
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { quality, LIMIT_ALL, LIMIT_SUBJECT, SHORT_EXP } from './quality.mjs';

export const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
export const readJSON = f => JSON.parse(readFileSync(join(DATA, f), 'utf8'));

const isStr = x => typeof x === 'string' && x.trim().length > 0;
const distinct = arr => new Set(arr.map(x => x.trim())).size === arr.length;
const boldOK = s => (s.match(/\*\*/g) || []).length % 2 === 0;

export function checkQuestion(q) {
  if (!Array.isArray(q) || q.length < 9 || q.length > 11) return '必須是 9～11 個欄位的陣列（題目、4 個選項、正解說明、3 個錯誤原因、選填的穩定 key、選填的難度）';
  if (q.slice(0, 10).some(x => typeof x !== 'string')) return '前 10 個欄位都必須是字串';
  if (q.length === 11 && ![1, 2, 3].includes(q[10])) return '第 11 欄（難度）只能是 1 暖身、2 進階、3 挑戰';
  if (q.slice(0, 5).some(x => !x.trim())) return '題目與選項不可空白';
  if (q.slice(5, 9).some(x => !x.trim())) return '正解說明與每個錯誤選項的原因都不可空白';
  if (!distinct(q.slice(1, 5))) return '四個選項不可重複';
  if (!q.slice(1, 5).includes(q[1])) return '正確答案不在選項中';
  if (q.length >= 10 && !(q.length === 11 && q[9] === '') && !/^[0-9A-Za-z_-]{1,32}$/.test(q[9])) return '第 10 欄（穩定 key）只能是英文字母、數字、_ 或 -（只填難度時可以是空字串）';
  if (q[0].length > 300 || q.slice(1, 5).some(x => x.length > 120)) return '題目或選項過長';
  if (q.slice(5).some(x => x.length > 160)) return '說明過長';
  return null;
}

// 題組：{type:'set', title?, passage, fig?, src?, 'todo-verify'?, qs:[題目, …]}
export function checkSet(t) {
  if (t.type !== 'set') return 'type 必須是 set';
  if (!isStr(t.passage) || t.passage.length > 900) return 'passage（文章）不可空白，且不超過 900 字';
  if (!Array.isArray(t.qs) || t.qs.length < 2 || t.qs.length > 4) return 'qs 必須有 2～4 題';
  if (t.fig !== undefined && !(isStr(t.fig) && /^<(svg|table)[\s>]/.test(t.fig.trim()) && /<\/(svg|table)>$/.test(t.fig.trim()))) return 'fig 必須是完整的 <svg>…</svg> 或 <table>…</table>';
  if (t.fig !== undefined && /<script|\son\w+=/i.test(t.fig)) return 'fig 不可以有 script 或事件屬性';
  if (t.src !== undefined && (!isStr(t.src) || (/會考/.test(t.src) && !t.src.includes('依 108 課綱會考出題方式改編')))) return 'src 提到會考時只能寫「依 108 課綱會考出題方式改編」，不可編造年份題號';
  if (t['todo-verify'] !== undefined && typeof t['todo-verify'] !== 'boolean') return 'todo-verify 必須是 true / false';
  return null;
}
const checkRef = r => r === undefined || (r && typeof r === 'object' && Object.keys(r).every(k => k === 'est' ? typeof r[k] === 'boolean' : isStr(r[k])));

export function checkLesson(L) {
  const errs = [];
  if (!isStr(L.ic)) errs.push('缺少 ic（單元圖示）');
  if (!isStr(L.hook)) errs.push('缺少 hook（任務故事）');
  if (!Array.isArray(L.cards) || L.cards.length < 3 || L.cards.length > 5) errs.push('cards 必須有 3～5 張');
  else L.cards.forEach((c, i) => {
    const p = `第 ${i + 1} 張卡`;
    if (!isStr(c.e) || !isStr(c.t) || !isStr(c.b)) errs.push(`${p}: 缺少 e / t / b`);
    else if (!boldOK(c.b)) errs.push(`${p}: ** 沒有成對`);
    if (c.flip !== undefined) {
      if (!Array.isArray(c.flip) || c.flip.length < 2 || c.flip.length > 8 || c.flip.some(f => !Array.isArray(f) || f.length !== 2 || !isStr(f[0]) || !isStr(f[1]))) errs.push(`${p}: flip 格式有誤`);
    }
    if (c.chk !== undefined) {
      if (!Array.isArray(c.chk) || c.chk.length !== 7 || c.chk.some(x => !isStr(x))) errs.push(`${p}: chk 必須是 [題目, 正解, 錯1, 錯2, 正解說明, 錯1原因, 錯2原因]`);
      else if (!distinct(c.chk.slice(1, 4))) errs.push(`${p}: chk 選項重複`);
      else if (!c.chk.slice(1, 4).includes(c.chk[1])) errs.push(`${p}: chk 正確答案不在選項中`);
    }
    if (c.chk === undefined && c.flip === undefined) errs.push(`${p}: 至少要有 chk（快問快答）或 flip`);
  });
  const g = L.game;
  if (g !== undefined) {
    if (!g || !['match', 'sort', 'order'].includes(g.type)) errs.push('game.type 必須是 match / sort / order');
    else {
      if (!isStr(g.title)) errs.push('game 缺少 title');
      if (g.type === 'match') {
        const ok = Array.isArray(g.pairs) && g.pairs.length >= 3 && g.pairs.length <= 6 && g.pairs.every(p => Array.isArray(p) && p.length === 2 && isStr(p[0]) && isStr(p[1]));
        if (!ok) errs.push('match.pairs 必須是 3～6 組 [左, 右]');
        else if (!distinct(g.pairs.map(p => p[0])) || !distinct(g.pairs.map(p => p[1]))) errs.push('match 左欄或右欄有重複文字');
      } else if (g.type === 'sort') {
        const b = g.buckets, it = g.items;
        if (!Array.isArray(b) || b.length < 2 || b.length > 4 || b.some(x => !isStr(x))) errs.push('sort.buckets 必須是 2～4 個字串');
        else if (!Array.isArray(it) || it.length < 4 || it.length > 10 || it.some(x => !Array.isArray(x) || !isStr(x[0]) || !Number.isInteger(x[1]) || x[1] < 0 || x[1] >= b.length)) errs.push('sort.items 必須是 4～10 個 [文字, 分類編號]');
        else {
          if (!distinct(it.map(x => x[0]))) errs.push('sort 項目文字重複');
          if (b.some((_, k) => !it.some(x => x[1] === k))) errs.push('sort 有分類沒有任何項目');
        }
      } else if (g.type === 'order') {
        if (!Array.isArray(g.items) || g.items.length < 3 || g.items.length > 10 || g.items.some(x => !isStr(x))) errs.push('order.items 必須是 3～10 個字串');
      }
    }
  }
  return errs;
}

export function validateAll() {
  const errors = [];
  const man = readJSON('manifest.json');
  const ids = new Set();
  let total = 0, lessons = 0;
  for (const s of man.subjects) {
    if (!isStr(s.mascot) || !isStr(s.guide)) errors.push(`${s.id}: manifest 缺少 mascot / guide`);
    let bank;
    try { bank = readJSON(s.file); } catch (e) { errors.push(`${s.file}: 無法解析 (${e.message})`); continue; }
    const unitIds = new Set();
    for (const u of bank.units) {
      if (ids.has(u.id)) errors.push(`${s.file}: 單元代號重複 ${u.id}`);
      ids.add(u.id); unitIds.add(u.id);
      if (![7, 8, 9].includes(u.g) || !['上', '下'].includes(u.s) || !u.t) errors.push(`${u.id}: 年級／學期／標題有誤`);
      if (!checkRef(u.ref)) errors.push(`${u.id}: ref 必須是 {"版本":"冊次章節", "est":true/false}`);
      if (u['todo-verify'] !== undefined && typeof u['todo-verify'] !== 'boolean') errors.push(`${u.id}: todo-verify 必須是 true / false`);
      const seen = new Set(), flat = [];
      u.q.forEach((it, i) => {
        if (Array.isArray(it)) return flat.push([it, `第 ${i + 1} 題`]);
        const e = it && typeof it === 'object' ? checkSet(it) : '必須是題目陣列或題組物件';
        if (e) return errors.push(`${u.id} 第 ${i + 1} 項（題組）: ${e}`);
        it.qs.forEach((q, k) => flat.push([q, `第 ${i + 1} 項題組的第 ${k + 1} 題`]));
      });
      flat.forEach(([q, where]) => {
        const err = checkQuestion(q);
        if (err) errors.push(`${u.id} ${where}: ${err}`);
        else if (seen.has(q[0])) errors.push(`${u.id} ${where}: 題目重複`);
        seen.add(q[0]); total++;
      });
      if (u.g === 7) {                              // 七年級：每章至少 12 題，三種難度都要有
        if (flat.length < 12) errors.push(`${u.id}: 七年級每個單元至少 12 題（目前 ${flat.length} 題）`);
        const lv = flat.map(([q]) => q[10]);
        if (lv.some(x => x === undefined)) errors.push(`${u.id}: 七年級的每一題都要標難度（第 11 欄）`);
        else if ([1, 2, 3].some(x => !lv.includes(x))) errors.push(`${u.id}: 三種難度（1 暖身、2 進階、3 挑戰）都要有`);
      }
    }
    if (!s.lessons) { errors.push(`${s.id}: manifest 沒有 lessons`); continue; }
    let les;
    try { les = readJSON(s.lessons).lessons; } catch (e) { errors.push(`${s.lessons}: 無法解析 (${e.message})`); continue; }
    for (const uid of Object.keys(les)) {
      if (!unitIds.has(uid)) { errors.push(`${s.lessons}: 找不到對應單元 ${uid}`); continue; }
      checkLesson(les[uid]).forEach(e => errors.push(`${uid}: ${e}`)); lessons++;
    }
    for (const uid of unitIds) if (!les[uid]) errors.push(`${uid}: 缺少互動課程`);
  }
  const warnings = [], info = [];
  if (!errors.length) {
    const r = quality();
    r.dupIds.forEach(([a, b]) => errors.push(`題目 ID 重複：${a.id}（${a.uid} 與 ${b.uid}）`));
    const pc = x => (x * 100).toFixed(1) + '%';
    if (r.ratio >= LIMIT_ALL) warnings.push(`正確答案是最長選項的題目占 ${pc(r.ratio)}（${r.longest.length}/${r.n}），應低於 ${pc(LIMIT_ALL)}`);
    r.bySubject.filter(x => x.ratio >= LIMIT_SUBJECT).forEach(x => warnings.push(`${x.name}：正確答案是最長選項占 ${pc(x.ratio)}（${x.long}/${x.n}），應低於 ${pc(LIMIT_SUBJECT)}`));
    if (r.shortExp.length) warnings.push(`正解說明少於 ${SHORT_EXP} 字：${r.shortExp.length} 題（node scripts/quality.mjs --all 可列出）`);
    info.push(`最長選項是正解 ${pc(r.ratio)}；快問與題庫題重複 ${r.overlap.length}/${r.chk.length} 題（遊戲會自動去掉）`);
  }
  return { errors, warnings, info, total, units: ids.size, lessons };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { errors, warnings, info, total, units, lessons } = validateAll();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  warnings.forEach(w => console.warn('警告：' + w));
  info.forEach(w => console.log('資訊：' + w));
  console.log(`OK：${units} 個單元、${lessons} 份互動課程、${total} 題，格式全部正確。`);
}
