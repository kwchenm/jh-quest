/* 瀏覽器端自動試玩（開發用，不會部署）：
   在本機開啟網站後，於主控台執行  await import('/scripts/autoplay.js')  再呼叫  await __autoAll()
   會把每顆星球的完整任務（對話 → 實驗室 → 知識碎片 → 小遊戲 → Boss 戰）實際點過一遍。
   每次按「確定作答」後，都會檢查畫面有停下來顯示說明、要按「下一題」才會繼續（不會自動跳題）。
   __autoAll(() => true, {wrong: true})：每個關卡都先故意答錯一次，檢查有沒有顯示「為什麼錯」。 */
(() => {
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = t => String(t).replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
const tx = el => norm(el ? el.textContent : '');
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
let DATA = null;
async function load() {
  if (DATA) return DATA;
  const man = await (await fetch('data/manifest.json')).json(); DATA = { units: {}, lessons: {}, list: [] };
  for (const s of man.subjects) {
    const bank = await (await fetch('data/' + s.file)).json(), les = await (await fetch('data/' + s.lessons)).json();
    bank.units.forEach(u => { DATA.units[u.id] = u; DATA.list.push(u.id); });
    Object.assign(DATA.lessons, les.lessons);
  }
  return DATA;
}
// 公布答案後：每個選項都要有說明（判斷題則看下方說明框）
function whyMissing(root) {
  if (root.querySelector('.tfc')) { const t = tx(root.querySelector('#after .exp')); return t.includes('「') && t.length > 12 ? null : '判斷題沒有說明'; }
  const os = [...root.querySelectorAll('.opt')]; if (!os.length) return '找不到選項';
  const bad = os.find(b => !b.querySelector('.why') || tx(b.querySelector('.why')).replace(/^[✔✘]\s*/, '').length < 2);
  return bad ? '選項缺少說明：' + tx(bad).slice(0, 24) : null;
}
class Stop extends Error {}
async function playOne(uid, part = 'all', wrong = false) {
  const D = await load(), U = D.units[uid], L = D.lessons[uid], seen = new Set(), did = new Set();
  const once = k => wrong && !did.has(k) && !!did.add(k);           // 每個關卡只故意答錯一次
  const qs = U.q.flatMap(q => Array.isArray(q) ? [q] : q.qs).map(q => ({ q: q[0], right: q[1] })).concat(L.cards.filter(c => c.chk).map(c => ({ q: c.chk[0], right: c.chk[1] })));
  let checked = 0, wrongSeen = 0, gw = null;
  const commit = (b, where) => { b.click(); if (!$('#sc #nx')) throw new Stop(where + '：按了確定作答，卻沒有停下來顯示說明'); };
  window.__fast = true;
  const ov = document.querySelector('.ov'); if (ov) ov.remove();
  location.hash = '#/'; await sleep(40); location.hash = `#/play/${uid}/${part}`; await sleep(60);
  try {
    for (let step = 0; step < 3000; step++) {
      await sleep(30);
      const res = $('.result');
      if (res && $('.result .pl.big')) {
        const stars = ($('.result > div.big')?.textContent || '').replace(/\s/g, '');
        return { uid, ok: (stars.startsWith('★★★') || part !== 'all') && (!wrong || wrongSeen >= 3), stars, title: $('.result h1').textContent, seen: [...seen], checked, wrongSeen };
      }
      const nx = $('#sc #nx');                                        // 判定之後：一定要有說明，按「下一題」才繼續
      if (nx) {
        if (nx.disabled) continue;
        const fb = $('#sc .exp.good, #sc .exp.err'); if (!fb) return { uid, err: '判定後沒有說明' };
        if ($('.bt') || $('.chk')) { const e = whyMissing($('.bt') ? $('#qa') : $('.chk')); if (e) return { uid, err: e }; }
        if (fb.classList.contains('err')) wrongSeen++;
        checked++; nx.click(); continue;
      }
      if ($('#bgo')) {                                               // 開戰前的「30 秒重點」：第一次先點開重點看看，之後直接開始
        if ($('#b30') && !seen.has('brief')) { seen.add('brief'); $('#b30').click(); continue; }
        if ($('.brief') && !$$('.bfu li').length) return { uid, err: '30 秒重點沒有內容' };
        $('#bgo').click(); continue;
      }
      if ($('#dn')) { seen.add('dialog'); $('#dn').click(); continue; }
      if ($('.lab')) {
        seen.add('lab'); const h = window.__lab;
        if (h.judged()) continue;
        if (!once('lab')) h.lab.missions[h.mi()].sol(h.s);            // 答錯模式：第一個任務不照解法做就按確定
        h.act(); h.judge(); if (!$('#sc #nx')) return { uid, err: '實驗室按了確定作答，卻沒有停下來說明' };
        continue;
      }
      if ($('.chk')) {                                                // 快問：選 → 確定
        seen.add('quick');
        const cf = $('#cf'); if ($('.chk .opt.sel') && cf && !cf.disabled) { commit(cf, '快問'); continue; }
        const card = L.cards.find(c => c.t === tx($('.lcard h2'))), bad = once('q:' + card.t);
        const o = $$('.chk .opt').find(b => (tx(b.querySelector('.ot')) === norm(card.chk[1])) !== bad); if (!o) return { uid, err: 'quick option missing' }; o.click(); continue;
      }
      if ($('.tiles')) {                                              // 修復關鍵字：全部填好 → 確定
        seen.add('restore');
        const cf = $('#cf'); if (cf && !cf.disabled) { commit(cf, '修復關鍵字'); continue; }
        const cur = $('.blank.cur') || $('.blank[data-b]:not(.full)'); if (!cur) continue;
        const tiles = $$('.tile2:not([disabled])'), answers = $$('.blank[data-a]').map(b => b.dataset.a);
        let t = once('r:' + tx($('.lcard h2'))) ? (tiles.find(b => !answers.includes(b.textContent)) || tiles.find(b => b.textContent !== cur.dataset.a)) : null;
        if (!t) t = tiles.find(b => b.textContent === cur.dataset.a) || tiles[0];
        if (!t) return { uid, err: 'restore 沒有字卡' };
        t.click(); continue;
      }
      if ($('.scan')) {
        seen.add('scan');
        const card = L.cards.find(c => c.t === tx($('.lcard h2')));
        if ($('#go')) { $('#go').click(); continue; }
        const ask = $('.sinfo.ask');
        if (ask) {
          const cf = $('#cf'); if ($('.orb2.sel') && cf && !cf.disabled) { commit(cf, '掃描辨識'); continue; }
          const i = card.flip.findIndex(f => norm(f[1]) === tx(ask)); if (i < 0) return { uid, err: 'scan ask not found' };
          const bad = once('s:' + card.t), o = $$('.orb2').find(x => (+x.dataset.i === i) !== bad); o.click(); continue;
        }
        const o = $('.orb2:not(.seen)'); if (o) o.click(); continue;
      }
      if ($('.lcard') && $('#go')) { $('#go').click(); continue; }  // 「記住了」或收進圖鑑
      if (res && $('#go')) { $('#go').click(); continue; }            // 小遊戲結算
      if ($('.gm')) {
        const g = L.game, cf = $('#cf'), ready = cf && !cf.disabled && !cf.closest('[hidden]');
        if ($('#cover')) { seen.add('memory'); $('#cover').click(); continue; }
        if ($('.mc')) { seen.add('memory');
          if ($('.mc.sel') && ready) { commit(cf, '記憶翻牌'); continue; }
          const p = g.pairs.find(p => norm(p[0]) === tx($('.btarget b'))); if (!p) return { uid, err: 'memory target' };
          const bad = once('game'), c = $$('.mc:not([disabled])').find(b => (tx(b.querySelector('.mb')) === norm(p[1])) !== bad); if (!c) return { uid, err: 'memory card' }; c.click(); continue; }
        if ($('.bb')) { seen.add('bubbles');
          if ($('.bb.sel') && ready) { commit(cf, '泡泡射擊'); continue; }
          const p = g.pairs.find(p => norm(p[0]) === tx($('.btarget b'))); if (!p) return { uid, err: 'bubble target' };
          const bad = once('game'), b = $$('.bb:not([disabled])').find(x => (tx(x) === norm(p[1])) !== bad); if (!b) return { uid, err: 'bubble missing' }; b.click(); continue; }
        if ($('.sky')) { seen.add('meteor');
          if ($('.bk.sel') && ready) { commit(cf, '隕石攔截'); continue; }
          const m = $('.met span'); if (!m) continue;
          const it = g.items.find(x => norm(x[0]) === tx(m)); if (!it) return { uid, err: 'meteor item' };
          const bad = once('game'), b = $$('.bk:not([disabled])').find(x => (+x.dataset.k === it[1]) !== bad); if (b) b.click(); continue; }
        if ($('.st2')) { seen.add('stars');
          if (ready) { commit(cf, '連星座'); continue; }
          if (gw === null) gw = once('game');
          const ord = g.items.map((_, k) => k); if (gw && ord.length > 1) [ord[0], ord[1]] = [ord[1], ord[0]];
          const b = $(`.st2[data-k="${ord[$$('.st2.on').length]}"]`); if (b) b.click(); continue; }
        if ($('.sent')) { seen.add('sentence');
          if (ready) { commit(cf, '拼句子'); continue; }
          if (gw === null) gw = once('game');
          const want = g.items.slice(); if (gw && want.length > 1 && want[0] !== want[1]) [want[0], want[1]] = [want[1], want[0]];
          const b = $$('.chip2:not([disabled])').find(x => x.textContent === want[$$('.sent .w.full').length]); if (b) b.click(); continue; }
        if ($('.tile')) { seen.add('link');
          if (ready) { commit(cf, '連連看'); continue; }
          if (gw === null) gw = once('game');
          const ls = $$('.tile[data-s=l]'), k = +((cf && cf.textContent.match(/已配對 (\d+)/)) || [0, 0])[1];
          const l = ls[k]; if (!l) continue; const partner = gw && k < 2 && ls.length > 1 ? ls[1 - k].dataset.i : l.dataset.i;
          l.click(); const r = $(`.tile[data-s=r][data-i="${partner}"]`); if (r) r.click(); continue; }
      }
      if ($('.bt')) {                                                 // Boss：選 → 確定
        seen.add('boss');
        const qb = $('.qbox'); if (!qb) continue;
        const cf = $('#cf'); if ($('#qa .opt.sel') && cf && !cf.disabled) { commit(cf, 'Boss 戰'); continue; }
        const qt = qb.textContent.trim(), q = qs.find(x => x.q.trim() === qt); if (!q) return { uid, err: 'boss question not found: ' + qt.slice(0, 30) };
        const b = once('boss'), tfc = $('.tfc');
        if (tfc) { seen.add('tf'); const cand = tfc.textContent.replace('👉', '').trim(); $(`.opt[data-tf="${(cand === q.right.trim()) !== b ? 1 : 0}"]`).click(); }
        else { const o = $$('#qa .opts .opt').find(x => (x.querySelector('.ot').textContent.trim() === q.right.trim()) !== b); if (!o) return { uid, err: 'boss option missing' }; o.click(); }
        continue;
      }
    }
  } catch (e) { if (e instanceof Stop) return { uid, err: e.message }; throw e; }
  return { uid, err: 'timeout', at: document.querySelector('#sc')?.textContent.slice(0, 80) };
}
window.__playOne = playOne;
/* 弱點特訓：__trainOne(['ma7a1','ma7a2'], {wrong: true, answer: 'wrong' | 'right' | 'mix'})
   會檢查：每題只出一次、按確定後一定停下來說明、迷霧條的數字和結算一致。 */
async function trainOne(ids, opt = {}) {
  const D = await load(); if (opt.all) ids = D.list;                 // opt.all：今日 10 分鐘、段考複習會跨很多章出題
  const qs = ids.flatMap(id => D.units[id].q.flatMap(q => Array.isArray(q) ? [q] : q.qs).map(q => ({q: q[0], right: q[1], uid: id}))
    .concat(D.lessons[id].cards.filter(c => c.chk).map(c => ({q: c.chk[0], right: c.chk[1], uid: id}))));
  const cards = ids.flatMap(id => D.lessons[id].cards), asked = [], did = new Set();
  const once = k => !!opt.wrong && !did.has(k) && !!did.add(k);
  const bad = () => opt.answer === 'wrong' || (opt.answer === 'mix' && asked.length % 3 === 1) || once('boss');   // 一定要回傳 true/false
  let checked = 0, wrongSeen = 0, right = 0; const seen = new Set();
  const commit = (b, where) => { b.click(); if (!$('#sc #nx')) throw new Stop(where + '：按了確定作答，卻沒有停下來顯示說明'); };
  window.__fast = true;
  if (!opt.here) { location.hash = '#/'; await sleep(40); location.hash = opt.hash || '#/train/' + ids.join(','); await sleep(80); }
  try {
    for (let step = 0; step < 2000; step++) {
      await sleep(30);
      if ($('.rvrep')) {
        const txt = tx($('.rvrep')), m = txt.match(/答對 (\d+) \/ (\d+)/), dup = asked.filter((t, i) => asked.indexOf(t) !== i);
        const errs = [];
        if (!m) errs.push('結算沒有答對題數');
        else { if (+m[2] !== asked.length) errs.push(`結算總題數 ${m[2]}，實際出了 ${asked.length} 題`); if (+m[1] !== right) errs.push(`結算答對 ${m[1]}，實際答對 ${right}`); }
        if (dup.length) errs.push('重複出題：' + dup[0].slice(0, 20));
        if (opt.brief && !seen.has('brief')) errs.push('沒有出現 30 秒重點');
        return {ids: opt.all ? ['(全部)'] : ids, ok: !errs.length, errs, asked: asked.length, right, checked, wrongSeen, brief: seen.has('brief'), report: txt.slice(0, 200)};
      }
      const nx = $('#sc #nx');
      if (nx) {
        if (nx.disabled) continue;
        const fb = $('#sc .exp.good, #sc .exp.err'); if (!fb) return {ids, err: '判定後沒有說明'};
        if ($('.bt')) { const e = whyMissing($('#qa')); if (e) return {ids, err: e};
          const strip = $$('.fogc em').reduce((n, e) => n + +e.textContent.split('/')[0], 0); if (strip !== right) return {ids, err: `迷霧條答對 ${strip}，實際 ${right}`}; }
        if (fb.classList.contains('err')) wrongSeen++;
        checked++; nx.click(); continue;
      }
      if ($('#bgo')) {                                               // 開戰前的「30 秒重點」：第一次先點開重點看看，之後直接開始
        if ($('#b30') && !seen.has('brief')) { seen.add('brief'); $('#b30').click(); continue; }
        if ($('.brief') && !$$('.bfu li').length) return { ids, err: '30 秒重點沒有內容' };
        $('#bgo').click(); continue;
      }
      if ($('.lcard') && $('#go') && !$('.scan')) { $('#go').click(); continue; }
      if ($('.tiles')) {
        const cf = $('#cf'); if (cf && !cf.disabled) { commit(cf, '重點卡'); continue; }
        const cur = $('.blank.cur') || $('.blank[data-b]:not(.full)'); if (!cur) continue;
        const tiles = $$('.tile2:not([disabled])'), answers = $$('.blank[data-a]').map(b => b.dataset.a);
        let t = once('r:' + tx($('.lcard h2'))) ? (tiles.find(b => !answers.includes(b.textContent)) || tiles.find(b => b.textContent !== cur.dataset.a)) : null;
        if (!t) t = tiles.find(b => b.textContent === cur.dataset.a) || tiles[0];
        t.click(); continue;
      }
      if ($('.scan')) {
        const card = cards.find(c => c.t === tx($('.lcard h2')));
        if ($('#go')) { $('#go').click(); continue; }
        const ask = $('.sinfo.ask');
        if (ask) {
          const cf = $('#cf'); if ($('.orb2.sel') && cf && !cf.disabled) { commit(cf, '掃描'); continue; }
          const i = card.flip.findIndex(f => norm(f[1]) === tx(ask)), b = once('s:' + card.t);
          $$('.orb2').find(x => (+x.dataset.i === i) !== b).click(); continue;
        }
        const o = $('.orb2:not(.seen)'); if (o) o.click(); continue;
      }
      if ($('.bt')) {
        const qb = $('.qbox'); if (!qb) continue;
        const cf = $('#cf'); if ($('#qa .opt.sel') && cf && !cf.disabled) { const sel = $('#qa .opt.sel'), tf = $('.tfc');
          const q = qs.find(x => x.q.trim() === qb.lastChild.textContent.trim());
          const ok = tf ? ((tf.textContent.replace('👉', '').trim() === q.right.trim()) === (sel.dataset.tf === '1')) : sel.querySelector('.ot').textContent.trim() === q.right.trim();
          if (ok) right++; commit(cf, '特訓'); continue; }
        const qt = qb.lastChild.textContent.trim(), q = qs.find(x => x.q.trim() === qt); if (!q) return {ids, err: '找不到題目：' + qt.slice(0, 30)};
        if (!qb.querySelector('.qtag')) return {ids, err: '題目沒有標示章節'};
        asked.push(qt); const b = bad(), tfc = $('.tfc');
        if (tfc) { const cand = tfc.textContent.replace('👉', '').trim(); $(`.opt[data-tf="${(cand === q.right.trim()) !== b ? 1 : 0}"]`).click(); }
        else { const o = $$('#qa .opts .opt').find(x => (x.querySelector('.ot').textContent.trim() === q.right.trim()) !== b); if (!o) return {ids, err: 'option missing'}; o.click(); }
        continue;
      }
    }
  } catch (e) { if (e instanceof Stop) return {ids, err: e.message}; throw e; }
  return {ids, err: 'timeout', at: document.querySelector('#sc')?.textContent.slice(0, 80)};
}
window.__trainOne = trainOne;
/* 今日 10 分鐘：__todayOne({answer: 'mix'}) */
window.__todayOne = (opt = {}) => trainOne([], {...opt, all: true, brief: true, hash: '#/today'});
/* 段考倒數：__examOne(['ma7a1','ma7a2','bi7a3'], 5)
   透過畫面選範圍（會切換科目）、填考試日期（5 天後）、建立計畫，再做今天的 10 分鐘；
   檢查倒數天數、每天的安排、範圍掌握度、今天標示完成。 */
async function subjOf(id) {
  const man = await (await fetch('data/manifest.json')).json();
  for (const s of man.subjects) { const b = await (await fetch('data/' + s.file)).json(); if (b.units.some(u => u.id === id)) return s.id; }
  return '';
}
window.__examOne = async (ids, days = 5, opt = {}) => {
  window.__fast = true;
  location.hash = '#/'; await sleep(40); location.hash = '#/exam/edit'; await sleep(150);
  if (!$('#rlist')) return {err: '沒有選章節的畫面'};
  for (const id of ids) {
    if (!$(`[data-u="${id}"]`)) { location.hash = '#/exam/edit/' + await subjOf(id); await sleep(150); }
    const b = $(`[data-u="${id}"]`); if (!b) return {err: '找不到章節 ' + id};
    if (b.getAttribute('aria-pressed') !== 'true') { b.click(); await sleep(40); }
  }
  const inp = $('#exd'); if (!inp) return {err: '沒有考試日期欄位'};
  inp.value = new Date(Date.now() + days * 864e5).toLocaleDateString('sv'); $('#exgo').click(); await sleep(150);
  const head = tx($('.examhd')), errs = [];
  if (!head.includes(`還有 ${days} 天`)) errs.push('倒數天數不對：' + head);
  const rows = $$('.plan li').length; if (rows !== days + 1) errs.push(`每天的安排應該有 ${days + 1} 列（含考試日），實際 ${rows}`);
  if (!$('.mastery')) errs.push('沒有範圍掌握度');
  const go = $('a[href="#/exam/go"]'); if (!go) return {err: '沒有開始按鈕', errs};
  go.click(); await sleep(120);
  const r = await trainOne([], {...opt, all: true, brief: true, here: true});
  if (!/範圍掌握度/.test(tx($('.rvrep')))) errs.push('結算沒有範圍掌握度');
  location.hash = '#/exam'; await sleep(150);
  if (!tx($('.plan li.cur')).includes('✅')) errs.push('今天沒有標示完成');
  return {...r, ok: !!r.ok && !errs.length, errs: [...(r.errs || []), ...errs], head};
};
window.__autoAll = async (filter = () => true, opt = {}) => {
  const D = await load(); window.__auto = { done: false, bad: [], n: 0, kinds: {}, checked: 0, wrongSeen: 0 };
  for (const uid of D.list.filter(filter)) {
    const r = await playOne(uid, 'all', !!opt.wrong); window.__auto.n++; window.__auto.checked += r.checked || 0; window.__auto.wrongSeen += r.wrongSeen || 0;
    (r.seen || []).forEach(k => { window.__auto.kinds[k] = (window.__auto.kinds[k] || 0) + 1; });
    if (!r.ok) window.__auto.bad.push(r);
  }
  window.__auto.done = true; return window.__auto;
};
})();
