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
/* 提示詞 5：家長週報、30 秒教學、設定、備份提醒、離線快取：__newOne() */
window.__newOne = async () => {
  window.__fast = true; const errs = [], DBm = () => window.__db(), me = () => DBm().profiles[DBm().cur];
  const back = k => new Date(Date.now() - k * 864e5).toLocaleDateString('sv');
  // 0) 準備：最近 3 天有練習紀錄（直接寫進目前的存檔）
  const savedLog = me().log; me().log = {}; [0, 1, 2].forEach(k => { me().log[back(k)] = {n: 10 + k, right: 8, mins: 4}; });
  // 1) 週報：數字要和 p.log 對得上，也要和「我的」頁的累計一致
  location.hash = '#/report'; await sleep(200);
  if (!$('#cpy')) errs.push('週報沒有「複製文字」按鈕');
  const txt = $('#rtx') ? $('#rtx').textContent : '';
  const weekN = Number((txt.match(/練習：(\d+) 題/) || [])[1]);
  const want = [0, 1, 2, 3, 4, 5, 6].reduce((a, k) => a + (((me().log || {})[back(k)] || {}).n || 0), 0);
  if (weekN !== want) errs.push(`週報練習題數 ${weekN} 和每日紀錄加總 ${want} 不一樣`);
  if (!/答對率：/.test(txt) || !/最弱 3 章/.test(txt)) errs.push('週報文字缺少段落');
  const cum = me().done;
  if (!txt.includes(`累計練習 ${cum} 題`)) errs.push('週報的累計題數和存檔不一樣');
  location.hash = '#/me'; await sleep(200);
  if (!tx(document.querySelector('main')).includes(`累計練習 ${cum} 題`)) errs.push('「我的」頁的累計題數和週報不一樣');
  // 2) 30 秒教學：選 → 確定作答 → 看說明 → 下一題 → 完成
  const tb = $('#tutb'); if (!tb) errs.push('設定裡沒有「再看一次教學」');
  else {
    tb.click(); await sleep(150);
    if (!document.querySelector('.ov .tut')) errs.push('教學沒有打開');
    const cf0 = $('#tcf'); if (!cf0 || !cf0.disabled) errs.push('沒選答案時「確定作答」應該不能按');
    document.querySelector('.ov .opt[data-i="1"]').click(); await sleep(60);
    $('#tcf').click(); await sleep(60);
    if (document.querySelectorAll('.ov .why').length !== 3) errs.push('看說明時每個選項都要有原因');
    $('#tnx').click(); await sleep(60); $('#tdone').click(); await sleep(60);
    if (document.querySelector('.ov')) errs.push('教學完成後沒有關閉');
    if (DBm().tut !== 1) errs.push('教學完成沒有記錄 DB.tut');
  }
  // 3) 設定：文字大小立即生效，音量與震動存在 DB.settings
  const fb = $('[data-font="130"]'); if (!fb) errs.push('沒有文字大小設定');
  else { fb.click(); await sleep(60); if (document.documentElement.style.fontSize !== '130%') errs.push('文字大小沒有生效'); $('[data-font="100"]').click(); await sleep(60); }
  if (!DBm().settings || DBm().settings.vol === undefined) errs.push('DB.settings 沒有預設值');
  // 4) 備份提醒：7 天沒備份就出現，「稍後再說」會再等 7 天
  const savedBk = DBm().bk; DBm().bk = back(8);
  location.hash = '#/'; await sleep(250);
  if (!$('.bkup')) errs.push('7 天沒備份沒有出現提醒');
  if ($('#bkl')) { $('#bkl').click(); await sleep(200); if ($('.bkup')) errs.push('按了「稍後再說」提醒還在'); if (DBm().bk !== back(0)) errs.push('「稍後再說」沒有重設備份日期'); }
  // 5) 離線快取：Service Worker 要已註冊
  const reg = navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null;
  if (!reg) errs.push('Service Worker 沒有註冊（離線無法使用）');
  me().log = savedLog || {};
  window.__fast = false;
  return {ok: !errs.length, errs, weekN, cum, sw: !!reg};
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
