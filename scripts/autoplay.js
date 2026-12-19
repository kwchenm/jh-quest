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
        if ($('.bt') || $('.chk') || $('.gq')) { const e = whyMissing($('.bt') ? $('#qa') : $('.chk') || $('.gq')); if (e) return { uid, err: e }; }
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
        if (once('lab')) {                                             // 答錯模式：第一個任務先答錯，檢查漸進提示；一半的星球連錯 3 次（公布答案），另一半第 2 次改對
          const three = [...uid].reduce((a, c) => a + c.charCodeAt(0), 0) % 2 === 0, m = h.lab.missions[h.mi()];
          for (let k = 1; k <= (three ? 3 : 1); k++) {
            if (m.ok(h.s)) return { uid, err: '實驗室任務一開始就是對的，沒辦法測答錯' };
            h.act(); h.judge(); const f = tx($('#lf'));
            if (k < 3) {
              if (h.judged() || $('#sc #nx')) return { uid, err: `實驗室第 ${k} 次答錯就結束了（應該還能再試）` };
              if (!/還不對|還是不對/.test(f) || !/提示|哪裡不對/.test(f) || /undefined|NaN|null/.test(f)) return { uid, err: `實驗室第 ${k} 次答錯沒有好的提示：${f.slice(0, 80)}` };
              if (!$('#lok') || !$('#lok').disabled) return { uid, err: '實驗室答錯後，沒改一改就能再按確定' };
              wrongSeen++;
            } else if (!h.judged() || !$('#sc #nx') || !/正確答案/.test(f)) return { uid, err: '實驗室答錯 3 次後沒有公布答案' };
          }
          continue;
        }
        h.lab.missions[h.mi()].sol(h.s); h.act(); h.judge();
        if (!$('#sc #nx')) return { uid, err: '實驗室按了確定作答，卻沒有停下來說明' };
        if (h.tries() > 1 && !/改對了/.test(tx($('#lf')))) return { uid, err: '實驗室改對了，卻沒有顯示「改對了」' };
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
      if ($('.gm')) {                                                // 試煉：3～5 回合（每回合先按「開始」）
        const g = L.game, cf = $('#cf'), ready = cf && !cf.disabled && !cf.closest('[hidden]');
        if ($('#rgo')) { seen.add('round'); $('#rgo').click(); continue; }
        if ($('.gq')) { seen.add('quick2');                           // 快問快答（再挑戰回合也是）：答案由畫面上的 __right 提供
          if ($('.gq .opt.sel') && ready) { commit(cf, '快問快答'); continue; }
          const right = $('.gq').__right, bad = once('game'), o = $$('.gq .opt').find(x => (tx(x.querySelector('.ot')) === norm(right)) !== bad); if (!o) return { uid, err: 'quick2 option' }; o.click(); continue; }
        if ($('.tl')) { seen.add('timeline');                         // 時間軸：正確的空格由 __ans 提供
          if (ready) { commit(cf, '時間軸'); continue; }
          const want = $('.tl').__ans, gs = $$('.tlg:not([disabled])'), bad = once('game') && gs.length > 1, b = gs.find(x => (+x.dataset.g === want) !== bad); if (b) b.click(); continue; }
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
/* 提示詞 6：RPG 成長系統：__rpgOne()
   用一個暫時的使用者檢查：舊存檔遷移（補等級、技能點、星核）、升級（技能點 +1、解鎖、彈窗）、
   機庫升級（扣技能點、星塵、星核，卡片寫出「升級前 → 升級後」）、不夠時按不下去、
   Boss 戰套用能力（愛心上限、HP 數字、火力、數學「驗算護盾」）、第一次打倒 Boss 掉落星核。
   做完會刪掉暫時的使用者、切回原本的使用者。 */
window.__rpgOne = async () => {
  window.__fast = true; window.__lvlog = [];
  const errs = [], DBm = () => window.__db(), me = () => DBm().profiles[DBm().cur], D = await load(), A = {}, was = DBm().cur, name = '__rpg測試';
  const chk = (ok, msg) => { if (!ok) errs.push(msg); };
  D.list.forEach(id => {
    D.units[id].q.flatMap(q => Array.isArray(q) ? [q] : q.qs).forEach(q => { A[norm(q[0])] = norm(q[1]); });
    D.lessons[id].cards.filter(c => c.chk).forEach(c => { A[norm(c.chk[0])] = norm(c.chk[1]); });
  });
  const qtext = () => { const qb = $('.qbox'); return qb ? norm([...qb.childNodes].filter(n => !(n.classList && n.classList.contains('qtag'))).map(n => n.textContent).join('')) : ''; };
  async function answer(ok) {                       // Boss 戰答一題（ok：要不要答對），回傳這一題的畫面變化
    const right = A[qtext()]; if (!right) throw new Stop('Boss 題目找不到答案：' + qtext().slice(0, 30));
    const tfc = $('.tfc');
    if (tfc) { const cand = norm(tfc.textContent.replace('👉', '')); $(`.opt[data-tf="${(cand === right) === ok ? 1 : 0}"]`).click(); }
    else { const o = $$('#qa .opts .opt').find(x => (tx(x.querySelector('.ot')) === right) === ok); if (!o) throw new Stop('Boss 選項找不到'); o.click(); }
    await sleep(30); $('#cf').click(); await sleep(40);
    if (!$('#sc #nx')) throw new Stop('Boss 戰按了確定作答，卻沒有停下來顯示說明');
    const r = {pop: tx([...document.querySelectorAll('.dmg')].pop()), hp: tx($('#hpn')), hearts: tx($('#hearts')), rfx: tx($('.rfx'))};
    for (let i = 0; i < 60 && $('#sc #nx').disabled; i++) await sleep(50);
    $('#sc #nx').click(); await sleep(60); return r;
  }
  const hpOf = s => Number((s.match(/HP (\d+)/) || [])[1]);
  try {
    // 1) 舊存檔遷移：沒有 rpg 的存檔（經驗 900、精熟 1 章、打倒 2 個 Boss）
    DBm().profiles[name] = {xp: 900, coins: 500, streak: 0, lastDay: '', core: {ma7a1: {e: 1, g: 1, b: 1}, bi7a1: {b: 1}}, wrong: {}, best: {}, at: {}, done: 0, right: 0, ship: '🚀', ships: ['🚀'], daily: {d: ''}, mast: {ma7a1: '2026-01-01'}};
    DBm().cur = name; location.hash = '#/'; await sleep(40); location.hash = '#/me'; await sleep(200);
    const r0 = me().rpg || {};
    chk(r0.lv === 5 && r0.sp === 4, `遷移：經驗 900 應該是 Lv.5、技能點 4，實際 Lv.${r0.lv}、${r0.sp} 點`);
    chk(JSON.stringify(r0.mats) === JSON.stringify({math: 5, biology: 2}), '遷移：星核應該是數學 5（精熟 3＋Boss 2）、生物 2，實際 ' + JSON.stringify(r0.mats));
    chk(window.__lvlog.some(x => x.intro), '遷移：沒有排進「艦長系統上線」彈窗');
    // 2) 升級：經驗到 1250 → Lv.6，技能點 +1，解鎖大招進化
    me().xp = 1250; location.hash = '#/me/ship'; await sleep(200);
    const up = window.__lvlog.find(x => x.to === 6);
    chk(me().rpg.lv === 6 && me().rpg.sp === 5, `升級：應該是 Lv.6、技能點 5，實際 Lv.${me().rpg.lv}、${me().rpg.sp} 點`);
    chk(up && up.gained === 1 && up.unlocks.some(u => u.k === 'ult2'), '升級：彈窗資料沒有「+1 技能點、解鎖大招進化」');
    chk(!!$('.shipb .sst'), '機庫的太空船卡片沒有顯示屬性');
    // 3) 機庫升級：主砲火力、數學被動、能量護盾
    location.hash = '#/me/mod'; await sleep(200);
    me().daily = {d: new Date().toLocaleDateString('sv'), got: {}, goal: 'up'};   // 今天的遊戲目標設成「機庫升級」：升級一次就完成（+30 ✨），之後不會再發
    chk($$('.modc').length === 13, `機庫「升級」應該有 4 個模組＋9 個被動，實際 ${$$('.modc').length} 張`);
    chk(tx($('[data-card="mod:atk"] .mba')).startsWith('火力 100 → 105'), '主砲火力卡片沒有寫「火力 100 → 105」：' + tx($('[data-card="mod:atk"] .mba')).slice(0, 30));
    $('[data-up="mod:atk"]').click(); await sleep(150);
    chk(me().rpg.mods.atk === 1 && me().rpg.sp === 4 && me().coins === 510, `升級主砲火力後應該是 Lv.1、技能點 4、星塵 480＋遊戲目標 30＝510，實際 Lv.${me().rpg.mods.atk}、${me().rpg.sp}、${me().coins}`);
    chk(me().daily.got.goal === 1 && me().daily.up === 1, '在機庫升級後，今天的遊戲目標「機庫升級」應該完成');
    me().coins = me().coins - 30;                                    // 扣回遊戲目標的獎勵，後面的花費檢查照舊
    chk(tx($('[data-card="mod:atk"] .mba')).startsWith('火力 105 → 110'), '升級後卡片沒有變成「火力 105 → 110」');
    chk(!!$('.modc.flash'), '剛升級的卡片沒有閃一下');
    $('[data-up="pas:math"]').click(); await sleep(150);
    chk(me().rpg.passives.math === 1 && me().rpg.mats.math === 3, `學習數學被動後應該是 Lv.1、數學星核剩 3（5 − 2），實際 ${me().rpg.passives.math}、${me().rpg.mats.math}`);
    $('[data-up="mod:hp"]').click(); await sleep(150);
    chk(me().rpg.mods.hp === 1 && me().rpg.sp === 2, '升級能量護盾後應該是 Lv.1、技能點剩 2');
    const coins = me().coins; me().coins = 0; location.hash = '#/me/ship'; await sleep(60); location.hash = '#/me/mod'; await sleep(200);
    const nb = $('[data-up="mod:crit"]');
    chk(nb && nb.disabled && tx(nb) === '星塵不夠', '星塵不夠時，升級按鈕應該按不下去並寫「星塵不夠」');
    chk(!!$('[data-card="mod:crit"] .mcost .lack'), '不夠的花費沒有標紅');
    me().coins = coins;
    // 4) Boss 戰：愛心 4 顆、數學題答錯一次不扣愛心、每次命中 −105、第一次打倒掉落星核
    const m0 = me().rpg.mats.math || 0;
    location.hash = '#/'; await sleep(40); location.hash = '#/play/ma7a2/b'; await sleep(200);
    for (let i = 0; i < 20 && !$('.qbox'); i++) { if ($('#bgo')) $('#bgo').click(); await sleep(80); }
    chk(tx($('#hearts')) === '❤️❤️❤️❤️', 'Boss 戰開始時應該有 4 顆愛心（3＋能量護盾 1），實際 ' + tx($('#hearts')));
    chk(!!$('#sk3') && !!$('#sk4'), 'Lv.6 應該有「修復」和大招按鈕');
    const hp0 = hpOf(tx($('#hpn'))), w = await answer(false);
    chk(w.hearts === '❤️❤️❤️❤️' && w.rfx.includes('驗算護盾'), '數學驗算護盾沒有發動：' + w.hearts + ' ' + w.rfx);
    const r1 = await answer(true);
    chk(r1.pop === '−105' && hpOf(r1.hp) === hp0 - 105, `火力 105 的命中應該是 −105，實際 ${r1.pop}（HP ${hp0} → ${hpOf(r1.hp)}）`);
    for (let i = 0; i < 30 && !$('.result'); i++) await answer(true);
    await sleep(150);
    chk(!!$('.result') && tx($('.drop')).includes('數學星核 ×3') && tx($('.drop')).includes('狂暴'), '第一次打倒 Boss（有答錯）應該掉落數學星核 ×3（2＋打倒狂暴迷霧獸 1）：' + tx($('.drop')));
    chk((me().rpg.mats.math || 0) === m0 + 3, '星核沒有存進 p.rpg.mats');
    // 5) 真正的升級彈窗（關掉快速模式）：顯示等級變化，按「繼續」關閉
    window.__fast = false; me().xp = 1800; location.hash = '#/'; await sleep(400);
    const ov = $('.ov.lvup');
    chk(ov && /艦長升級/.test(tx(ov)) && /Lv\.6 → Lv\.7/.test(tx(ov)), '升級彈窗沒有出現或沒有寫 Lv.6 → Lv.7');
    if ($('#lvok')) { $('#lvok').click(); await sleep(100); }
    chk(!$('.ov'), '按了「繼續」升級彈窗沒有關閉');
    window.__fast = true;
  } catch (e) { if (e instanceof Stop) errs.push(e.message); else throw e; }
  finally {
    delete DBm().profiles[name]; DBm().cur = was;
    localStorage.setItem('jhq-v1', JSON.stringify(DBm()));   // 和 app.js 的 save() 一樣寫回（app.js 包在函式裡，這裡叫不到 save）
    window.__fast = false; location.hash = '#/';
  }
  return {ok: !errs.length, errs};
};
/* 動作化（提示詞 B）：關掉快速模式實際操作——Boss 戰的瞄準條、⚡ 艦船大招、狂暴階段、輸了的安慰獎、減少動態直接結算，
   試煉的多回合（開場、連擊、再挑戰回合、最高紀錄）與節奏隕石（數字鍵選類別、Enter 確定、空白鍵或點一下擊碎、分錯撞毀、落地自動擊碎） */
window.__actionOne = async () => {
  const errs = [], DBm = () => window.__db(), me = () => DBm().profiles[DBm().cur], D = await load(), A = {}, was = DBm().cur, calm0 = !!DBm().settings.calm, name = '__動作測試';
  const chk = (ok, msg) => { if (!ok) errs.push(msg); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return {ok: true, errs, note: '系統開啟了「減少動態效果」：動作化會改成直接結算，這項測試略過'};
  D.list.forEach(id => {
    D.units[id].q.flatMap(q => Array.isArray(q) ? [q] : q.qs).forEach(q => { A[norm(q[0])] = norm(q[1]); });
    D.lessons[id].cards.filter(c => c.chk).forEach(c => { A[norm(c.chk[0])] = norm(c.chk[1]); });
  });
  const qtext = () => { const qb = $('.qbox'); return qb ? norm([...qb.childNodes].filter(n => !(n.classList && n.classList.contains('qtag'))).map(n => n.textContent).join('')) : ''; };
  const pick = ok => {                              // Boss 戰：選答案（ok：要不要答對），按「確定作答」
    const right = A[qtext()]; if (!right) throw new Stop('Boss 題目找不到答案：' + qtext().slice(0, 30));
    const tfc = $('.tfc');
    if (tfc) { const cand = norm(tfc.textContent.replace('👉', '')); $(`.opt[data-tf="${(cand === right) === ok ? 1 : 0}"]`).click(); }
    else { const o = $$('#qa .opts .opt').find(x => (tx(x.querySelector('.ot')) === right) === ok); if (!o) throw new Stop('Boss 選項找不到'); o.click(); }
    $('#cf').click();
  };
  const key = k => document.dispatchEvent(new KeyboardEvent('keydown', {key: k, bubbles: true}));
  const aimFire = where => {                        // 算好指針經過的時間點再按空白鍵（center 正中央、off 金色區外面）
    const el = $('#aim'); if (!el || !el.__aim) throw new Stop('答對後沒有出現瞄準條');
    const {c, w, T, ph, t0} = el.__aim, x = where === 'center' ? c : (c > 0.5 ? c - w - 0.1 : c + w + 0.1), now = performance.now() - t0, ts = [];
    for (let m = -1; m < 4; m++) ts.push((x - ph + 2 * m) * T, (2 - x - ph + 2 * m) * T);
    const t = ts.filter(v => v >= Math.max(now + 5, 260)).sort((a, b) => a - b)[0];
    while (performance.now() - t0 < t) { /* 等指針走到 */ }
    key(' ');
  };
  const lastPop = () => tx([...$$('.dmg')].pop());
  const hpOf = s => Number((s.match(/HP (\d+)/) || [])[1]);
  const nxReady = async () => { for (let i = 0; i < 60 && (!$('#sc #nx') || $('#sc #nx').disabled); i++) await sleep(50); return $('#sc #nx'); };
  const toBoss = async uid => { location.hash = '#/'; await sleep(40); location.hash = `#/play/${uid}/b`; await sleep(200); for (let i = 0; i < 20 && !$('.qbox'); i++) { if ($('#bgo')) $('#bgo').click(); await sleep(80); } };
  window.__fast = false;
  try {
    DBm().settings.calm = false;
    DBm().profiles[name] = {xp: 900, coins: 0, streak: 0, lastDay: '', core: {}, wrong: {}, best: {}, at: {}, done: 0, right: 0, ship: '🚀', ships: ['🚀'], daily: {d: ''},
      rpg: {lv: 5, sp: 4, mats: {}, mods: {atk: 0, hp: 0, crit: 0, charge: 5}, passives: {}}};
    DBm().cur = name;
    // 1) Boss 戰：瞄準條
    await toBoss('ma7a1');
    chk(tx($('#hpn')) === 'HP 800 / 800', 'Boss 血量應該顯示 HP 800 / 800：' + tx($('#hpn')));
    pick(true); await sleep(40);
    chk(!!$('#aim') && !$('#sc #nx'), '答對後應該先出現瞄準條，說明和「下一題」要等發射後才出現');
    chk($$('#qa .opt .why').length >= 2, '瞄準時選項下面就要有每個選項的說明');
    aimFire('center'); await sleep(800);
    chk(/^完美爆擊 −(19\d|200)$/.test(lastPop()), '瞄準正中央應該打出完美爆擊 −190～−200：' + lastPop());
    chk(!!$('#sc #nx') && !!$('#sc .exp.good'), '發射後應該出現說明和「下一題」');
    $('#sc #nx').click(); await sleep(60);
    pick(true); await sleep(40); aimFire('off'); await sleep(800);
    chk(lastPop() === '−100', '沒有瞄準金色區應該是一般命中 −100：' + lastPop());
    $('#sc #nx').click(); await sleep(60);
    pick(true); await sleep(3300);
    chk(lastPop() === '−100' && !!$('#sc #nx'), '瞄準條 2.6 秒沒按應該自動發射一般命中，不會卡住：' + lastPop());
    // 2) ⚡ 艦船大招：雷射齊射、狂暴階段
    const hpA = hpOf(tx($('#hpn')));
    chk(!$('#sk4').disabled && /發動/.test(tx($('#sk4'))), '答對 3 題（每題充能 45%）大招應該充滿：' + tx($('#sk4')));
    chk((me().daily.crit || 0) >= 1, 'Boss 戰的爆擊應該記進今天的遊戲目標進度（daily.crit）');
    me().daily = Object.assign(me().daily, {d: new Date().toLocaleDateString('sv'), got: {}, goal: 'ult', ult: 0});   // 今天的遊戲目標設成「發動大招」
    $('#sk4').click(); await sleep(60);
    chk(lastPop() === '🔆 雷射齊射 −200' && hpOf(tx($('#hpn'))) === hpA - 200, '雷射齊射應該打掉 25%（−200）：' + lastPop() + ' ' + tx($('#hpn')));
    chk(me().daily.got.goal === 1 && me().daily.ult === 1, '發動大招後，今天的遊戲目標「發動大招」應該完成');
    chk($('#bt').classList.contains('rage') && !$('#rbn').hidden && /狂暴階段/.test(tx($('#rbn'))), 'HP 降到一半以下應該進入狂暴階段（變色＋橫幅）');
    for (let i = 0; i < 16 && !$('.result'); i++) {
      if ($('#sc #nx')) { $('#sc #nx').click(); await sleep(80); continue; }
      if ($('.qbox') && !$('#aim')) { pick(true); await sleep(40); aimFire('center'); await sleep(800); continue; }
      await sleep(200);
    }
    await sleep(1200);
    chk(!!$('.result') && /狂暴/.test(tx($('.drop'))), '打倒狂暴的迷霧獸應該寫出「含打倒狂暴迷霧獸 +1」：' + tx($('.drop')));
    // 3) 輸了不歸零：安慰獎、去機庫升級再復仇
    await toBoss('ma7a1');
    pick(true); await sleep(40); aimFire('off'); await sleep(800); $('#sc #nx').click(); await sleep(60);
    for (let i = 0; i < 8 && !$('.result'); i++) { const nx = $('#sc #nx'); if (nx) { (await nxReady()).click(); await sleep(80); continue; } if ($('.qbox')) { pick(false); await sleep(60); } else await sleep(300); }
    await sleep(600);
    chk(/安慰獎：這場答對 1 題 → 經驗 \+3、星塵 \+2/.test(tx($('.result'))), '輸了應該有安慰獎（答對 1 題 → 經驗 +3、星塵 +2）：' + tx($('.cons')));
    const rv = $('.result a[href="#/me/mod"]'); chk(!!rv, '輸了應該有「去機庫升級再復仇」按鈕');
    if (rv) { rv.click(); await sleep(300); chk(!!$('.revg a[href="#/play/ma7a1/b"]'), '機庫應該顯示「回去復仇」'); }
    // 4) 減少動態：不出現瞄準條，答對直接結算
    DBm().settings.calm = true; await toBoss('ma7a1');
    pick(true); await sleep(40);
    chk(!$('#aim') && !!$('#sc #nx'), '減少動態時不出現瞄準條，答對直接結算');
    DBm().settings.calm = false;
    // 5) 試煉：多回合＋節奏隕石（數學：落下 5.2 秒）
    location.hash = '#/'; await sleep(40); location.hash = '#/play/ma7b1/g'; await sleep(200);
    chk(/第 1 \/ 3 回合/.test(tx($('#ghud'))) && !!$('#rgo'), '試煉應該從「第 1 / 3 回合」的開場開始');
    $('#rgo').click(); await sleep(60);
    const g = D.lessons.ma7b1.game, right = () => g.items.find(x => norm(x[0]) === tx($('#met span')))[1];
    key(String(right() + 1)); await sleep(30); key('Enter'); await sleep(40);
    chk($('#met').classList.contains('armed') && !$('#sc #nx'), '分對了隕石應該充能，擊碎之前不出現「下一顆」');
    key(' '); await sleep(80);
    chk(!!$('.lz') && /提早擊碎 \+\d+/.test($$('.gpop').map(tx).join('|')) && !!$('#sc #nx'), '空白鍵擊碎隕石應該有光束、提早擊碎加分，再出現「下一顆」');
    $('#sc #nx').click(); await sleep(60);
    $(`.bk[data-k="${right()}"]`).click(); $('#cf').click(); await sleep(40);
    $('#met').dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0})); await sleep(80);
    chk($('#met').classList.contains('boom') && !!$('#sc #nx'), '點一下隕石應該擊碎它');
    chk(/連擊 2/.test(tx($('#gcb'))), '連續答對 2 次，連擊應該是 2：' + tx($('#gcb')));
    $('#sc #nx').click(); await sleep(60);
    $(`.bk[data-k="${(right() + 1) % g.buckets.length}"]`).click(); $('#cf').click(); await sleep(40);
    chk($('#met').classList.contains('crash') && /屬於/.test(tx($('#sc .exp.err'))), '分錯應該撞毀，並說明正確的類別');
    chk(/連擊 0/.test(tx($('#gcb'))), '答錯連擊應該歸零：' + tx($('#gcb')));
    (await nxReady()).click(); await sleep(80);
    chk(!!$('#rgo') && /第 2 \/ 3 回合/.test(tx($('#ghud'))), '第一波結束應該進入第 2 回合的開場');
    $('#rgo').click(); await sleep(60);
    $(`.bk[data-k="${right()}"]`).click(); $('#cf').click(); await sleep(6600);
    chk(!!$('#sc #nx') && /自動擊碎/.test(tx($('#sc .exp.good'))), '分對了沒點隕石，落地時應該自動擊碎（不卡住）');
    let sawRe = false;
    for (let s = 0; s < 160 && !$('.result'); s++) {
      await sleep(50);
      const nx = $('#sc #nx'); if (nx) { if (!nx.disabled) nx.click(); continue; }
      if ($('#rgo')) { if (/再挑戰/.test(tx($('.ground')))) sawRe = true; $('#rgo').click(); continue; }
      if ($('.gq')) { if ($('.gq .opt.sel')) { $('#cf').click(); continue; } const o = $$('.gq .opt').find(x => tx(x.querySelector('.ot')) === norm($('.gq').__right)); if (o) o.click(); continue; }
      const m = $('#met'); if (m && m.classList.contains('armed')) { m.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0})); continue; }
      if (m && !m.disabled) { $(`.bk[data-k="${right()}"]`).click(); $('#cf').click(); }
    }
    chk(sawRe, '有失誤時應該出現「🔁 再挑戰回合」');
    chk(!!$('.result') && /\d+ 分/.test(tx($('.result'))) && (me().best.gma7b1 || 0) > 0, '試煉結算應該顯示分數，並存下最高紀錄');
  } catch (e) { if (e instanceof Stop) errs.push(e.message); else throw e; }
  finally {
    delete DBm().profiles[name]; DBm().cur = was; DBm().settings.calm = calm0;
    localStorage.setItem('jhq-v1', JSON.stringify(DBm()));   // 和 app.js 的 save() 一樣寫回
    window.__fast = false; location.hash = '#/';
  }
  return {ok: !errs.length, errs};
};
// 版面檢查：在目前的視窗大小下，主要畫面不能出現整頁橫向捲動、超出畫面的元素、被裁切的文字；
// 實驗室：91 個實驗室的每個任務（開始時、完成後）SVG 文字不能超出圖邊、刻度數字（.tn）不能重疊、元件不能超出卡片。
// 用法：把視窗調成手機（375 寬）、平板（768）、寬螢幕（1920）各跑一次 await __layoutOne()
window.__layoutOne = async () => {
  const errs = [], fast0 = window.__fast, DBm = () => window.__db(); if (!DBm().cur) return {ok: false, errs: ['請先建立使用者']};
  window.__fast = true;
  const go = async h => { location.hash = '#/'; await sleep(40); location.hash = h; await sleep(280); };
  const scroller = el => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll') return true; } return false; };
  const ownText = el => [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
  const name = e => e.tagName.toLowerCase() + (e.getAttribute('class') ? '.' + e.getAttribute('class').split(' ')[0] : '');
  const pageCheck = n => {
    const W = innerWidth, sw = document.documentElement.scrollWidth;
    if (sw > W + 1) errs.push(`${n}：整頁可以橫向捲動（${sw} > ${W}）`);
    const out = $$('main *').filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > W + 1 || r.left < -1) && !scroller(e) && getComputedStyle(e).position !== 'fixed'; });
    if (out.length) errs.push(`${n}：${out.length} 個元素超出畫面，例如 ${out.slice(0, 3).map(name).join('、')}`);
    const cut = $$('main *').filter(e => { if (!ownText(e)) return false; const cs = getComputedStyle(e);
      return (/hidden|clip/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1) || (/hidden|clip/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 1); });
    if (cut.length) errs.push(`${n}：${cut.length} 段文字被裁切，例如 ${cut.slice(0, 3).map(e => '「' + tx(e).slice(0, 14) + '」').join('、')}`);
  };
  const toLab = async uid => { await go('#/play/' + uid + '/e'); for (let i = 0; i < 14 && !$('.lab'); i++) { const b = $('#dn') || $('#ds'); if (b) b.click(); await sleep(90); } };
  try {
    for (const [n, h] of [['首頁', '#/'], ['星系', '#/s/math'], ['星球', '#/u/ma7a1'], ['我的', '#/me'], ['機庫升級', '#/me/mod'], ['錯題', '#/wrong'], ['圖鑑', '#/codex'],
      ['章節複習', '#/review'], ['家長週報', '#/report'], ['段考倒數', '#/exam'], ['迷霧突襲', '#/sprint'], ['雙人對戰', '#/duel']]) { await go(h); pageCheck(n); }
    await toLab('ma7a1'); pageCheck('實驗室');
    await go('#/play/ma7b1/g'); pageCheck('試煉開場'); if ($('#rgo')) { $('#rgo').click(); await sleep(150); pageCheck('試煉：隕石攔截'); }
    await go('#/play/hi7a1/g'); if ($('#rgo')) { $('#rgo').click(); await sleep(150); pageCheck('試煉：時間軸'); }
    await go('#/play/ma7a1/b'); if ($('#bgo')) { $('#bgo').click(); await sleep(200); } pageCheck('Boss 戰');
    // 每個實驗室：直接把各任務的畫面畫進同一個 .labview（和 stepLab 一樣算出 --u）
    await toLab('ma7a1'); const lv = $('.labview');
    if (!lv) errs.push('找不到實驗室畫面');
    else {
      const ps = getComputedStyle(lv), cw = lv.clientWidth - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight);
      for (const id of Object.keys(window.LABS)) {
        const lab = window.LABS[id];
        lab.missions.forEach((m, mi) => {
          const s = lab.init(); s.mi = mi; if (m.set) m.set(s);
          ['開始', '完成'].forEach(ph => {
            if (ph === '完成') { m.sol(s); s.judged = true; s.right = true; }
            lv.innerHTML = lab.view(s);
            const g = lv.querySelector('svg'), vb = g && g.viewBox && g.viewBox.baseVal, bad = [];
            if (vb && vb.width) {
              const r = g.getBoundingClientRect(), k = Math.min(r.width / vb.width, r.height / vb.height); lv.style.setProperty('--u', (1 / k).toFixed(3));
              g.querySelectorAll('text').forEach(t => { if (!t.textContent.trim()) return; let b; try { b = t.getBBox(); } catch (e) { return; }
                const tr = getComputedStyle(t).transform, dy = tr && tr !== 'none' ? new DOMMatrix(tr).f : 0;
                if (b.x < -2 || b.y + dy < -2 || b.x + b.width > vb.width + 2 || b.y + dy + b.height > vb.height + 2) bad.push(`「${t.textContent.slice(0, 10)}」超出圖邊`); });
              const tn = [...g.querySelectorAll('.tn')].map(t => t.getBoundingClientRect());
              for (let i = 0; i < tn.length; i++) for (let j = i + 1; j < tn.length; j++) { const A = tn[i], B = tn[j]; if (Math.abs(A.top - B.top) < 2 && A.left < B.right - 1 && B.left < A.right - 1) bad.push('刻度數字重疊'); }
              if ([...g.querySelectorAll('.tn')].some(t => t.getBoundingClientRect().height && parseFloat(getComputedStyle(t).fontSize) * k < 15.5)) bad.push('刻度數字小於 16px');
            }
            const L = lv.getBoundingClientRect(), over = [...lv.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > L.right + 1 || r.left < L.left - 1); });
            if (over.length) bad.push(`${over.length} 個元件超出卡片（${name(over[0])}）`);
            if (ph === '開始' && cw > 0 && lv.querySelector('svg, [data-tap]') && [...lv.children].every(c => c.getBoundingClientRect().width < cw * 0.5)) bad.push('可以點的圖不到卡片寬度的一半');
            if (bad.length) errs.push(`${id} 任務${mi + 1}（${ph}）：${[...new Set(bad)].join('、')}`);
          });
        });
      }
    }
  } finally { window.__fast = fast0; location.hash = '#/'; }
  return {ok: !errs.length, size: innerWidth + '×' + innerHeight, errs};
};
/* 每天的點閱量：__counterOne()
   用假的計數服務（不會連到真的計數器）檢查：標籤與 7 天面板的內容、Esc／點外面關閉、同一台裝置不重複計次、
   ?nocount、失敗時不顯示、玩遊戲時隱藏、本機不送請求；也檢查上方一列在目前視窗大小下沒有擠壞（不重疊、不換行、不超出畫面）。
   用法同 __layoutOne：手機 375、平板 768、寬螢幕 1920 各跑一次 await __counterOne() */
window.__counterOne = async () => {
  const errs = [], C = window.COUNTER, bad = m => errs.push(m);
  const chip = $('#vc'), pop = $('#vcp'), hd = $('header.top');
  if (!C || !chip || !pop || !hd) return {ok: false, errs: ['找不到 COUNTER、#vc、#vcp 或 header']};
  const realSave = localStorage.getItem('jhq-v1'), realFlag = localStorage.getItem('jhq-vc'), W = innerWidth;
  const mkStore = () => { const m = {}; return {m, get: k => (k in m ? m[k] : null), set: (k, v) => { m[k] = v; }, del: k => { delete m[k]; }}; };
  const days = C.lastDays(Date.now(), 7), srv = {[days[0]]: 12, [days[1]]: 30, [days[2]]: 7, [days[4]]: 25, [days[5]]: 100234}, log = [];
  const res = (st, b) => ({status: st, ok: st < 300, json: async () => b});
  const fake = async url => {
    log.push(url); const m = /\/(hit|get)\/[^/]+\/(\d{4}-\d{2}-\d{2})$/.exec(url); if (!m) return res(400, {});
    if (m[2] === days[3]) return res(500, {});                                   // 這一天故意失敗 → 面板顯示 —
    if (m[1] === 'hit') { srv[m[2]] = (srv[m[2]] || 0) + 1; return res(200, {value: srv[m[2]]}); }
    return m[2] in srv ? res(200, {value: srv[m[2]]}) : res(404, {error: 'Key not found'});
  };
  const env = o => ({host: C.HOST, fetch: fake, store: mkStore(), search: '', ...o});
  const R = e => e.getBoundingClientRect(), shown = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const parts = () => ['.brand', '.tabs', '#vc', '#snd'].map(s => [s, $(s)]).filter(([, e]) => e && shown(e) && getComputedStyle(e).position !== 'fixed');
  const tabH = () => Math.max(...$$('.tabs a').map(a => Math.round(R(a).height)));
  const key = e => document.dispatchEvent(new KeyboardEvent('keydown', {key: e, bubbles: true}));
  const bars = () => $$('#vcp li').map(li => [tx(li.querySelector('.d')), tx(li.querySelector('.n')), li.querySelector('.bar i').style.width]);
  try {
    location.hash = '#/'; await sleep(300); document.body.classList.remove('playing');
    // 0) 本機（不是正式網站）：隱藏、不送請求
    const f0 = window.fetch; let sent = 0;              // 包一層 fetch，數有沒有送出計數服務的請求（init 會在這時候綁定 fetch）
    window.fetch = function (u, ...a) { if (/abacus/.test(String(u))) sent++; return f0.call(window, u, ...a); };
    try { await C.init(); } finally { window.fetch = f0; }
    if (!chip.hidden || sent) bad(`本機不該顯示、也不該送請求（hidden=${chip.hidden}，送了 ${sent} 個請求）`);
    const h0 = Math.round(R(hd).height), t0 = tabH(), b0 = Math.round(R($('.brand')).height);
    const tab0 = R($('.tabs')), snd0 = R($('#snd')), mobile = W <= 640;

    // 1) 第一次打開：算 1 次
    const s1 = mkStore(), r1 = await C.init(env({store: s1}));
    if (!r1 || r1.n !== 13 || !r1.counted) bad('第一次打開應該算 1 次，今天變成 13：' + JSON.stringify(r1));
    if (chip.hidden || !/13/.test(tx(chip))) bad('標籤沒有顯示 13：' + tx(chip));
    if (!/13 台裝置/.test(chip.getAttribute('aria-label') || '')) bad('aria-label 沒有寫出數字');
    if (s1.m['jhq-vc'] !== days[0]) bad('沒有記下今天已經算過');
    if (log.length !== 1 || !/\/hit\//.test(log[0])) bad('第一次打開應該只送 1 個 hit：' + log.join(' '));
    await sleep(60);
    // 上方一列：高度不變、分頁不換行、各項不重疊、都在畫面內
    if (Math.round(R(hd).height) !== h0) bad(`標籤出現後上方一列高度變了（${h0} → ${Math.round(R(hd).height)}）`);
    if (tabH() !== t0) bad(`標籤出現後分頁被擠到換行（高度 ${t0} → ${tabH()}）`);
    if (Math.round(R($('.brand')).height) !== b0) bad('標籤出現後站名被擠到換行');
    if (hd.scrollWidth > hd.clientWidth + 1) bad(`上方一列橫向超出（${hd.scrollWidth} > ${hd.clientWidth}）`);
    const ps = parts();
    for (const [n, e] of ps) { const r = R(e); if (r.left < -0.5 || r.right > W + 0.5) bad(`${n} 超出畫面（${Math.round(r.left)}～${Math.round(r.right)}）`); }
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const A = R(ps[i][1]), B = R(ps[j][1]); if (A.left < B.right - 0.5 && B.left < A.right - 0.5 && A.top < B.bottom - 0.5 && B.top < A.bottom - 0.5) bad(`${ps[i][0]} 和 ${ps[j][0]} 重疊`); }
    {   // 位置不能亂：分頁和音效鈕不被推動；站名不被截斷（很窄的視窗除外）；點擊範圍夠大
      const tab1 = R($('.tabs')), snd1 = R($('#snd')), brand = $('.brand');
      if (!mobile && (Math.abs(tab1.left - tab0.left) > 1 || Math.abs(tab1.right - tab0.right) > 1)) bad(`標籤出現時分頁被推動了（${Math.round(tab0.left)} → ${Math.round(tab1.left)}）`);
      if (Math.abs(snd1.left - snd0.left) > 1) bad('標籤出現時音效鈕被推動了');
      if (brand.scrollWidth > brand.clientWidth + 1 && W >= 700) bad(`站名被截斷了（${brand.scrollWidth} > ${brand.clientWidth}）`);
      if (R(brand).width < 30) bad('站名縮到看不見');
      const cr = R(chip), cx = cr.left + cr.width / 2;
      if (cr.height < 26) bad('標籤太矮（' + Math.round(cr.height) + 'px）');
      for (const y of [cr.top - 5, cr.bottom + 5]) { const hit = document.elementFromPoint(cx, y); if (!hit || !chip.contains(hit)) bad('標籤的點擊範圍太小（離邊緣 5px 就點不到）'); }
    }

    // 2) 點開：7 天
    chip.click(); await sleep(200);
    if (pop.hidden || chip.getAttribute('aria-expanded') !== 'true') bad('點標籤沒有打開面板');
    const rows = bars();
    if (rows.length !== 7) bad('面板應該有 7 天，實際 ' + rows.length);
    else {
      const want = [['今天', '13'], ['昨天', '30'], [null, '7'], [null, '—'], [null, '25'], [null, '100,234'], [null, '0']];
      want.forEach(([d, n], i) => { if ((d && rows[i][0] !== d) || rows[i][1] !== n) bad(`第 ${i + 1} 列應該是 ${d || '日期'}／${n}，實際 ${rows[i].slice(0, 2).join('／')}`); });
      if (rows[5][2] !== '100%' || rows[6][2] !== '0%' || rows[3][2] !== '0%') bad('長條圖寬度不對：' + rows.map(x => x[2]).join(' '));
      if (!new RegExp(days[2].slice(5).replace('-', '/')).test(rows[2][0])) bad('第 3 列日期不對：' + rows[2][0]);
    }
    const pr = R(pop);
    if (pr.left < -0.5 || pr.right > W + 0.5 || pr.top < R(hd).bottom - 1 || pr.bottom > innerHeight + 0.5) bad(`面板超出畫面（${Math.round(pr.left)},${Math.round(pr.top)}～${Math.round(pr.right)},${Math.round(pr.bottom)}，視窗 ${W}×${innerHeight}）`);
    if (pop.scrollWidth > pop.clientWidth + 1) bad('面板內容橫向超出');
    { const cl = R(chip).left; if (cl + pr.width <= W - 12 && Math.abs(pr.left - cl) > 2) bad(`面板沒有對齊標籤（${Math.round(pr.left)} ≠ ${Math.round(cl)}）`); }
    if (!/一天只算 1 次/.test(tx(pop)) || !/不含姓名/.test(tx(pop))) bad('面板缺少說明');
    if (log.length !== 7 || log.slice(1).some(u => !/\/get\//.test(u))) bad('點開面板應該再讀 6 天（只 get）：共 ' + log.length + ' 個請求');
    // 3) 關閉：Esc、點外面、點面板裡面不關；再開不重讀
    key('Escape'); if (!pop.hidden || chip.getAttribute('aria-expanded') !== 'false') bad('Esc 沒有關閉面板');
    chip.click(); await sleep(60); if (pop.hidden) bad('再點一次標籤應該重新打開');
    if (log.length !== 7) bad('1 分鐘內再打開不該重讀（請求 ' + log.length + ' 個）');
    pop.click(); if (pop.hidden) bad('點面板裡面不該關閉');
    document.body.click(); if (!pop.hidden) bad('點面板外面沒有關閉');
    chip.click(); await sleep(30); chip.click(); if (!pop.hidden) bad('點標籤兩次應該是開、關');

    // 3b) 大數字：標籤縮成「萬」，上方一列不被擠壞、分頁不被推動
    await C.init(env({fetch: async () => res(200, {value: 123456})})); await sleep(60);
    if (!/12\.3萬/.test(tx(chip))) bad('大數字標籤應該縮成 12.3萬：' + tx(chip));
    if (hd.scrollWidth > hd.clientWidth + 1 || Math.round(R(hd).height) !== h0) bad('大數字把上方一列擠壞了');
    if (!mobile && Math.abs(R($('.tabs')).right - tab0.right) > 1) bad('大數字把分頁推動了');
    if (R(chip).width > 130) bad('大數字的標籤太寬：' + Math.round(R(chip).width) + 'px');
    // 4) 同一台裝置再打開：不再算
    const before = srv[days[0]], r2 = await C.init(env({store: s1}));
    if (!r2 || r2.counted || r2.n !== before || srv[days[0]] !== before || !/\/get\//.test(log[log.length - 1])) bad('同一天再打開不該再算：' + JSON.stringify(r2));
    // 5) 另一台裝置：+1
    const r3 = await C.init(env()); if (!r3 || !r3.counted || r3.n !== before + 1) bad('另一台裝置應該 +1：' + JSON.stringify(r3));
    // 6) ?nocount
    const s6 = mkStore(), r4 = await C.init(env({store: s6, search: '?nocount=1'}));
    if (!r4 || r4.counted || !r4.off || s6.m['jhq-vc'] !== 'off' || srv[days[0]] !== before + 1) bad('?nocount=1 應該只讀取、不增加：' + JSON.stringify(r4));
    chip.click(); await sleep(200); if (!/這台裝置不計入/.test(tx(pop))) bad('不計數的裝置，面板應該寫「這台裝置不計入」'); key('Escape');
    const r5 = await C.init(env({store: s6, search: '?nocount=0'})); if (!r5 || !r5.counted || s6.m['jhq-vc'] !== days[0]) bad('?nocount=0 應該恢復計數：' + JSON.stringify(r5));
    // 7) 失敗：不顯示、不記
    const s7 = mkStore(), r6 = await C.init(env({store: s7, fetch: async () => { throw new Error('offline'); }}));
    if (r6 !== null || !chip.hidden || !pop.hidden || s7.m['jhq-vc'] !== undefined) bad('失敗時標籤應該隱藏、不記日期');
    // 8) 玩遊戲時隱藏
    await C.init(env()); chip.click(); await sleep(150);
    document.body.classList.add('playing');
    if (getComputedStyle(chip).display !== 'none' || getComputedStyle(pop).display !== 'none') bad('玩遊戲時標籤和面板應該隱藏');
    document.body.classList.remove('playing');
  } finally {
    document.body.classList.remove('playing'); await C.init();
    if (localStorage.getItem('jhq-v1') !== realSave) bad('存檔 jhq-v1 被改到了！');
    if (localStorage.getItem('jhq-vc') !== realFlag) bad('真正的 localStorage 被寫進計數記號（應該只寫假的）');
  }
  return {ok: !errs.length, size: innerWidth + '×' + innerHeight, errs};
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
