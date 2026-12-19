/* 每天的點閱量：畫面上方、站名旁邊的「👀 今天 N」，點一下看最近 7 天。說明見 README「每天的點閱量」。
   - 用免費的計數服務 Abacus（abacus.jasoncameron.dev，不用帳號、不用金鑰）。每天一個計數器：名稱 ＝ 亂數字串 ＋ 台灣日期。
   - 同一台裝置一天只算 1 次：localStorage 的 jhq-vc 記著最後一次算的日期。它不在存檔（jhq-v1）裡，也不會進備份。
   - 只送「某一天的計數器 +1」：不含姓名、學習紀錄、存檔；不帶 cookie、不帶來源網址。
   - 只在正式網站（HOST）計數；本機測試、別人複製去架的網站，不會送出任何請求。
   - 任何失敗（沒網路、服務停了、被限流）都只是不顯示，不影響遊戲。服務有時很慢：等最多 12 秒，失敗隔 5 秒再試 1 次。
   - 自己的裝置不想被算：用 ?nocount=1 開一次網站（?nocount=0 取消）。
   today、week 等純邏輯瀏覽器和 node 測試共用；init 負責畫面，只在頁面有 #vc 時才執行。 */
(function (G) {
'use strict';
const HOST = 'kwchenm.github.io';                       // 只有這個網站才計數
const API = 'https://abacus.jasoncameron.dev';
const NS = 'cf1d01f258a3a562';                          // 計數器的名稱空間：亂數，不含專案名或人名
const FLAG = 'jhq-vc';                                  // localStorage：最後一次算進去的日期；'off' ＝ 這台裝置不計
const DAY = 864e5, WEEKDAYS = '日一二三四五六';
const TIMEOUT = 12000, WEEK_TIMEOUT = 8000, RETRY = 5000;   // 免費服務有時很慢（實測 0.6～5 秒，偶爾卡住或回 500）：等久一點，失敗再試 1 次

const dayKey = t => new Date((t == null ? Date.now() : t) + 8 * 36e5).toISOString().slice(0, 10);   // 台灣日期（UTC+8，台灣沒有夏令時間）
const lastDays = (t, n) => Array.from({length: n}, (_, i) => dayKey(t - i * DAY));                   // 今天、昨天…，由新到舊
const num = j => { const v = j && j.value; return Number.isInteger(v) && v >= 0 && v < 1e9 ? v : null; };
const fmt = n => n.toLocaleString('zh-TW');
const short = n => n < 1e4 ? fmt(n) : (n / 1e4).toFixed(1).replace(/\.0$/, '') + '萬';          // 標籤上用：12345 → 1.2萬（太長會擠壞上方一列）
const label = (key, now) => {
  const gap = Math.round((Date.parse(dayKey(now) + 'T00:00:00Z') - Date.parse(key + 'T00:00:00Z')) / DAY);
  return gap === 0 ? '今天' : gap === 1 ? '昨天' : key.slice(5).replace('-', '/') + '（' + WEEKDAYS[new Date(key + 'T00:00:00Z').getUTCDay()] + '）';
};

/* 呼叫計數服務，回傳數字；任何失敗回 null。讀取（get）時那天還沒有人算過會是 404，當作 0。 */
async function call(env, path, ms) {
  const ctl = env.AbortController ? new env.AbortController() : null, tm = ctl ? env.setTimeout(() => ctl.abort(), ms || TIMEOUT) : 0;
  try {
    const r = await env.fetch(API + path, {referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store', signal: ctl ? ctl.signal : undefined});
    if (r.status === 404 && path.indexOf('/get/') === 0) return 0;
    return r.ok ? num(await r.json()) : null;
  } catch (e) { return null; } finally { if (tm) env.clearTimeout(tm); }
}

/* 今天的數字。這台裝置今天還沒算過 → +1（hit）；算過了、或這台設成不計 → 只讀取（get）。
   回傳 {day, n, counted, off}；不是正式網站、或失敗 → null。 */
async function today(env) {
  if (env.host !== HOST) return null;
  const day = dayKey(env.now()), seen = env.store.get(FLAG), mine = seen !== 'off' && seen !== day;
  if (mine) env.store.set(FLAG, day);                   // 先記下來：同時開兩個分頁，也只算 1 次
  const path = (mine ? '/hit/' : '/get/') + (env.ns || NS) + '/' + day;
  let n = await call(env, path);
  if (n === null && env.wait) { await env.wait(RETRY); n = await call(env, path); }   // 服務剛啟動或很慢：隔幾秒再試 1 次（標籤在這段時間都不顯示）
  if (n === null) { if (mine) env.store.del(FLAG); return null; }   // 還是失敗：不記，下次打開再試
  return {day, n, counted: mine, off: seen === 'off'};
}

/* 最近 7 天（由新到舊）。known ＝ 已經知道的今天的數字，不用再讀一次。失敗的那天 n 是 null。 */
function week(env, known) {
  const now = env.now(), keys = lastDays(now, 7);
  return Promise.all(keys.map((k, i) => i === 0 && known != null ? known : call(env, '/get/' + (env.ns || NS) + '/' + k, WEEK_TIMEOUT)))
    .then(ns => keys.map((k, i) => ({key: k, label: label(k, now), n: ns[i]})));
}

/* 網址有 ?nocount=1 → 這台裝置不再計數；?nocount=0 → 恢復。回傳 true／false；沒有這個參數回 null。 */
function nocount(search, store) {
  const m = /[?&]nocount=([01])(?:&|$)/.exec(search || '');
  if (!m) return null;
  if (m[1] === '1') store.set(FLAG, 'off'); else if (store.get(FLAG) === 'off') store.del(FLAG);
  return m[1] === '1';
}

/* ---------- 畫面（只在瀏覽器、頁面有 #vc 時才用到） ---------- */
function browserEnv() {
  const L = G.location || {}, mem = {};
  return {
    host: L.hostname, search: L.search, doc: G.document, now: Date.now,
    fetch: G.fetch ? G.fetch.bind(G) : null, AbortController: G.AbortController,
    setTimeout: (f, ms) => G.setTimeout(f, ms), clearTimeout: id => G.clearTimeout(id), wait: ms => new Promise(r => G.setTimeout(r, ms)),
    store: {   // localStorage 不能用（隱私模式、被關掉）時，只在這個頁面記著
      get: k => { try { return G.localStorage.getItem(k); } catch (e) { return mem[k] == null ? null : mem[k]; } },
      set: (k, v) => { try { G.localStorage.setItem(k, v); } catch (e) { mem[k] = v; } },
      del: k => { try { G.localStorage.removeItem(k); } catch (e) { delete mem[k]; } }
    }
  };
}

let ctx = null, memo = null;                            // ctx：目前的畫面元素；memo：最近一次讀到的 7 天（1 分鐘內不重讀，免得連按被限流）
const setOpen = open => { ctx.pop.hidden = !open; ctx.chip.setAttribute('aria-expanded', open ? 'true' : 'false'); };

function open() {
  const {env, pop, r} = ctx, head = '<b>每天有幾台裝置打開過</b>';
  const show = rows => {
    if (pop.hidden || ctx.pop !== pop) return;
    const max = Math.max(1, ...rows.map(x => x.n || 0));
    pop.innerHTML = head + '<ul>' + rows.map(x => `<li><span class="d">${x.label}</span><span class="bar"><i style="width:${x.n ? Math.max(4, Math.round(100 * x.n / max)) : 0}%"></i></span><b class="n">${x.n == null ? '—' : fmt(x.n)}</b></li>`).join('') + '</ul>'
      + `<p class="mute sm">同一台裝置一天只算 1 次。${r.off ? '這台裝置不計入。' : ''}只送「+1」給免費的計數服務，不含姓名、學習紀錄。</p>`;
  };
  setOpen(true);
  const vw = env.doc.documentElement.clientWidth || 0;   // 面板對齊標籤，但不超出畫面（寬度同 CSS 的 min(330px, 100vw - 24px)）
  pop.style.left = Math.max(12, Math.min(ctx.chip.offsetLeft, vw - Math.min(330, vw - 24) - 12)) + 'px';
  if (memo && memo.day === r.day && env.now() - memo.t < 6e4) return show(memo.rows);
  pop.innerHTML = head + '<p class="mute sm">讀取中…</p>';
  week(env, r.n).then(rows => { memo = {day: r.day, t: env.now(), rows}; show(rows); });
}

function render(env, chip, pop, r) {
  ctx = {env, chip, pop, r}; memo = null; setOpen(false);
  if (!r) { chip.hidden = true; return; }
  chip.querySelector('b').textContent = short(r.n);
  const tip = `今天有 ${fmt(r.n)} 台裝置打開過，點一下看每天的數字`;
  chip.title = tip; chip.setAttribute('aria-label', tip); chip.hidden = false;
  chip.onclick = e => { e.stopPropagation(); if (ctx.pop.hidden) open(); else setOpen(false); };
  const d = env.doc;
  if (!d.__vcBound) {                                   // init 可以重複呼叫（測試用），文件層級的事件只綁一次
    d.__vcBound = true;
    d.addEventListener('click', e => { if (ctx && !ctx.pop.hidden && !ctx.pop.contains(e.target)) setOpen(false); });
    d.addEventListener('keydown', e => { if (e.key === 'Escape' && ctx && !ctx.pop.hidden) { setOpen(false); ctx.chip.focus(); } });
  }
}

function init(o) {
  const env = Object.assign(browserEnv(), o), d = env.doc, chip = d && d.getElementById('vc'), pop = d && d.getElementById('vcp');
  if (!chip || !pop) return Promise.resolve(null);
  try { nocount(env.search, env.store); } catch (e) { /* 存取不到 localStorage 就算了 */ }
  if (!env.fetch) { render(env, chip, pop, null); return Promise.resolve(null); }
  return today(env).then(r => { render(env, chip, pop, r); return r; }, () => { render(env, chip, pop, null); return null; });
}

G.COUNTER = {HOST, API, NS, FLAG, dayKey, lastDays, label, num, short, call, today, week, nocount, init};
if (G.document && G.document.getElementById) init();
})(typeof globalThis !== 'undefined' ? globalThis : window);
