// 每天的點閱量（js/counter.js）的測試：node scripts/test-counter.mjs
// 涵蓋：台灣日期、最近 7 天、數字檢查、同一台裝置一天只算 1 次、失敗不顯示也不記、非正式網站不送請求、
//       逾時中止、請求不帶多餘資料、整週讀取、?nocount
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const sb = {}; vm.createContext(sb); sb.globalThis = sb;
vm.runInContext(readFileSync(new URL('../js/counter.js', import.meta.url), 'utf8'), sb);
const C = sb.COUNTER;
let fails = 0, n = 0;
const eq = (got, want, name) => { n++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g !== w) { fails++; console.error(`✘ ${name}\n   實際 ${g}\n   應該 ${w}`); } };
const ok = (c, name) => eq(!!c, true, name);

const mem = () => { const m = {}; return {m, get: k => (k in m ? m[k] : null), set: (k, v) => { m[k] = v; }, del: k => { delete m[k]; }}; };
const res = (status, body) => ({status, ok: status >= 200 && status < 300, json: async () => body});
const T0 = Date.UTC(2026, 11, 19, 4, 0, 0);           // 台灣 2026-12-19（六）12:00
/* 假的計數服務：hit ＋1 並回傳；get 沒有就 404。counts 是共用的「伺服器」，store 是這台裝置的 localStorage。 */
function mk(over = {}, counts = {}) {
  const log = [], store = mem();
  const env = {
    host: C.HOST, now: () => T0, store, setTimeout: () => 0, clearTimeout: () => {}, AbortController: undefined,
    fetch: async (url, init) => {
      log.push({url, init});
      const m = /\/(hit|get)\/([^/]+)\/(\d{4}-\d{2}-\d{2})$/.exec(url);
      if (!m) return res(400, {error: 'bad request'});
      if (m[1] === 'hit') { counts[m[3]] = (counts[m[3]] || 0) + 1; return res(200, {value: counts[m[3]]}); }
      return m[3] in counts ? res(200, {value: counts[m[3]]}) : res(404, {error: 'Key not found'});
    },
    ...over
  };
  return {env, log, counts, store};
}

// ---- 日期：台灣時間（UTC+8）
eq(C.dayKey(Date.UTC(2026, 11, 18, 15, 59, 59)), '2026-12-18', '台灣 23:59:59 還是前一天');
eq(C.dayKey(Date.UTC(2026, 11, 18, 16, 0, 0)), '2026-12-19', '台灣 00:00:00 換日');
eq(C.lastDays(Date.UTC(2026, 2, 2, 4), 7), ['2026-03-02', '2026-03-01', '2026-02-28', '2026-02-27', '2026-02-26', '2026-02-25', '2026-02-24'], '最近 7 天：跨月（2026 不是閏年）');
eq(C.lastDays(Date.UTC(2027, 0, 2, 4), 3), ['2027-01-02', '2027-01-01', '2026-12-31'], '最近幾天：跨年');
eq(C.lastDays(Date.UTC(2028, 2, 1, 4), 3), ['2028-03-01', '2028-02-29', '2028-02-28'], '最近幾天：閏年');
eq([C.label('2026-12-19', T0), C.label('2026-12-18', T0), C.label('2026-12-17', T0), C.label('2026-12-13', T0)], ['今天', '昨天', '12/17（四）', '12/13（日）'], '日期標籤');

// ---- 服務回傳的數字
eq([C.num({value: 5}), C.num({value: 0}), C.num({value: -1}), C.num({value: '5'}), C.num({value: 1.5}), C.num({value: 1e12}), C.num(null), C.num({})],
   [5, 0, null, null, null, null, null, null], '只收 0 以上的整數');

eq([C.short(0), C.short(999), C.short(9999), C.short(10000), C.short(12345), C.short(99999), C.short(100234), C.short(123456)],
   ['0', '999', '9,999', '1萬', '1.2萬', '10萬', '10萬', '12.3萬'], '標籤上的數字：一萬以上縮成「萬」，免得擠壞上方一列');

// ---- 名稱與網址格式
ok(/^[A-Za-z0-9_-]{3,64}$/.test(C.NS), '名稱空間符合服務的格式');
ok(/^[0-9a-f]{16}$/.test(C.NS), '名稱空間是 16 個亂數字元（只有 0-9、a-f，不可能含專案名或人名）');
ok(/^[a-z0-9.-]+$/.test(C.HOST) && C.HOST.indexOf('.') > 0, '正式網站網域只有網域（沒有 https:// 和路徑）');
ok(/^https:\/\/[a-z0-9.-]+$/.test(C.API), '計數服務網址是 https、結尾沒有斜線');

// ---- 同一台裝置一天只算 1 次
{
  const t = mk();
  const a = await C.today(t.env);
  eq([a.n, a.counted, a.off, a.day], [1, true, false, '2026-12-19'], '第一次打開：算 1 次');
  eq(t.store.m['jhq-vc'], '2026-12-19', '記下今天已經算過');
  eq(t.log.map(x => x.url.replace(C.API, '')), ['/hit/' + C.NS + '/2026-12-19'], '只送 1 個 hit');
  const b = await C.today(t.env);
  eq([b.n, b.counted], [1, false], '同一天再打開：不再算');
  ok(/\/get\//.test(t.log[1].url) && t.log.length === 2, '再打開只讀取數字');
  const c = await C.today({...t.env, store: mem()});
  eq([c.n, c.counted], [2, true], '另一台裝置：算 +1');
  const d = await C.today({...t.env, now: () => Date.UTC(2026, 11, 20, 4)});
  eq([d.n, d.counted, d.day], [1, true, '2026-12-20'], '隔天再打開：新的一天從 1 開始、再算 1 次');
  const late = mk(); late.store.set('jhq-vc', '2026-12-19');
  const e = await C.today({...late.env, now: () => Date.UTC(2026, 11, 19, 15, 0)});
  eq([e.counted, e.day], [false, '2026-12-19'], '台灣 23:00 還是同一天，不重複算');
  const f = await C.today({...late.env, now: () => Date.UTC(2026, 11, 19, 16, 0)});
  eq([f.counted, f.day], [true, '2026-12-20'], '台灣 00:00 換日，新的一天再算 1 次');
  const ns = mk({ns: 'tmp-test-ns'}); await C.today(ns.env);
  ok(ns.log[0].url.indexOf('/hit/tmp-test-ns/') > 0, 'env.ns 可以換名稱空間（測試用）');
}

// ---- 失敗：不顯示、不記，下次再試
{
  const off = mk({fetch: async () => { throw new Error('offline'); }});
  eq(await C.today(off.env), null, '沒網路：回 null');
  eq(off.store.m['jhq-vc'], undefined, '沒網路：不記日期（下次再試）');
  for (const st of [429, 500, 503, 403]) {
    const u = mk({fetch: async () => res(st, {error: 'x'})});
    eq(await C.today(u.env), null, `HTTP ${st}：回 null`); eq(u.store.m['jhq-vc'], undefined, `HTTP ${st}：不記日期`);
  }
  eq(await C.today(mk({fetch: async () => res(200, {value: 'abc'})}).env), null, '回傳不是數字：回 null');
  eq(await C.today(mk({fetch: async () => ({status: 200, ok: true, json: async () => { throw new Error('bad json'); }})}).env), null, '回傳不是 JSON：回 null');
  const seen = mk({fetch: async () => { throw new Error('offline'); }}); seen.store.set('jhq-vc', '2026-12-19');
  eq(await C.today(seen.env), null, '算過了、讀取失敗：回 null'); eq(seen.store.m['jhq-vc'], '2026-12-19', '讀取失敗不會把「已經算過」弄掉');
  const get404 = mk(); get404.store.set('jhq-vc', '2026-12-19');
  eq((await C.today(get404.env)).n, 0, '算過了、但伺服器沒有這天的資料：顯示 0');
}

// ---- 服務剛啟動或很慢：隔 5 秒再試 1 次（不會一直打）
{
  const waited = []; let calls = 0;
  const flaky = mk({wait: async ms => { waited.push(ms); }, fetch: async () => { calls++; return calls === 1 ? res(500, {error: 'boom'}) : res(200, {value: 7}); }});
  const r = await C.today(flaky.env);
  eq([r.n, r.counted, calls, waited, flaky.store.m['jhq-vc']], [7, true, 2, [5000], '2026-12-19'], '第一次失敗：隔 5 秒再試，成功就算 1 次、記下日期');
  let c2 = 0; const dead = mk({wait: async () => {}, fetch: async () => { c2++; throw new Error('offline'); }});
  eq([await C.today(dead.env), c2, dead.store.m['jhq-vc']], [null, 2, undefined], '連續失敗：只試 2 次，不記日期');
  let c3 = 0; const read = mk({wait: async () => {}, fetch: async () => { c3++; return c3 === 1 ? res(503, {}) : res(200, {value: 9}); }}); read.store.set('jhq-vc', '2026-12-19');
  const rr = await C.today(read.env); eq([rr.n, rr.counted, c3], [9, false, 2], '只讀取的情況也會重試 1 次');
  let waitedOk = 0; const fine = mk({wait: async () => { waitedOk++; }, fetch: async () => res(200, {value: 3})});
  await C.today(fine.env); eq(waitedOk, 0, '成功就不等、不重試');
  let c5 = 0; const noWait = mk({fetch: async () => { c5++; return res(500, {}); }});
  await C.today(noWait.env); eq(c5, 1, '環境沒有 wait 就不重試');
  const ms = [], tt = mk({setTimeout: (f, m) => { ms.push(m); return 1; }, clearTimeout: () => {}, AbortController: class { constructor() { this.signal = {}; } abort() {} }});
  await C.today(tt.env); await C.week(tt.env, 1); eq([ms[0], ms[1]], [12000, 8000], '逾時：今天的數字等 12 秒，7 天面板的讀取等 8 秒');
}

// ---- 不是正式網站：一個請求都不送
for (const h of ['localhost', '127.0.0.1', '', undefined, 'example.com', 'someone.github.io', C.HOST + '.evil.com', 'evil-' + C.HOST]) {
  const t = mk({host: h});
  eq([await C.today(t.env), t.log.length, t.store.m['jhq-vc']], [null, 0, undefined], `網域 ${JSON.stringify(h)}：不計數、不送請求`);
}

// ---- 逾時：中止請求，不會卡住
{
  let aborted = false;
  class AC { constructor() { this.signal = {aborted: false}; } abort() { aborted = true; this.signal.aborted = true; } }
  const t = mk({AbortController: AC, setTimeout: f => { Promise.resolve().then(f); return 1; }, clearTimeout: () => {},
    fetch: (u, init) => new Promise((resolve, reject) => { const iv = setInterval(() => { if (init.signal.aborted) { clearInterval(iv); reject(new Error('AbortError')); } }, 1); })});
  eq(await C.today(t.env), null, '逾時：回 null'); ok(aborted, '逾時有中止請求'); eq(t.store.m['jhq-vc'], undefined, '逾時：不記日期');
}

// ---- 請求只有必要的東西
{
  const t = mk(); const first = await C.today(t.env); await C.week(t.env, first.n);
  ok(t.log.length === 7, '1 個 hit ＋ 6 個 get');
  eq(t.log.map(x => /\/hit\//.test(x.url)), [true, false, false, false, false, false, false], '只有第一個是 hit（增加），其他都是 get（只讀）');
  ok(t.log.every(x => /^https:\/\/[a-z0-9.-]+\/(hit|get)\/[A-Za-z0-9_-]{3,64}\/\d{4}-\d{2}-\d{2}$/.test(x.url)), '網址只有服務、動作、名稱、日期（沒有多餘的參數）');
  ok(t.log.every(x => x.init.referrerPolicy === 'no-referrer' && x.init.credentials === 'omit' && x.init.cache === 'no-store'), '不帶來源網址、不帶 cookie、不用快取');
  ok(t.log.every(x => !('body' in x.init) && !('headers' in x.init) && !('method' in x.init)), '只用 GET：沒有 body、沒有自訂標頭');
}

// ---- 最近 7 天
{
  const t = mk({}, {'2026-12-19': 4, '2026-12-18': 9, '2026-12-15': 2});
  const w = await C.week(t.env, 4);
  eq(w.map(x => x.key), C.lastDays(T0, 7), '7 天由新到舊');
  eq(w.map(x => x.n), [4, 9, 0, 0, 2, 0, 0], '沒人打開的日子是 0；今天用已經知道的數字');
  eq(t.log.length, 6, '今天已知，不再多讀一次'); ok(t.log.every(x => /\/get\//.test(x.url)), '整週只讀取、不增加');
  eq([w[0].label, w[1].label, w[2].label], ['今天', '昨天', '12/17（四）'], '標籤');
  const f = mk({fetch: async url => /2026-12-16$/.test(url) ? res(500, {}) : res(404, {error: 'Key not found'})});
  eq((await C.week(f.env, null)).map(x => x.n), [0, 0, 0, null, 0, 0, 0], '失敗的那天是 null（畫面顯示 —），其他天照常');
}

// ---- ?nocount
{
  const s1 = mem(); eq([C.nocount('?nocount=1', s1), s1.m['jhq-vc']], [true, 'off'], '?nocount=1：這台不計');
  const s2 = mem(); eq([C.nocount('?a=1&nocount=1', s2), s2.m['jhq-vc']], [true, 'off'], '?a=1&nocount=1');
  const s3 = mem(); eq([C.nocount('?nocount=1&a=1', s3), s3.m['jhq-vc']], [true, 'off'], '?nocount=1&a=1');
  const s4 = mem(); s4.set('jhq-vc', 'off'); eq([C.nocount('?nocount=0', s4), s4.m['jhq-vc']], [false, undefined], '?nocount=0：恢復計數');
  const s5 = mem(); s5.set('jhq-vc', '2026-12-18'); eq([C.nocount('?nocount=0', s5), s5.m['jhq-vc']], [false, '2026-12-18'], '?nocount=0 不會動到日期記號');
  for (const s of ['', '?nocount=2', '?xnocount=1', '?nocount=', '?nocount=10']) { const st = mem(); st.set('jhq-vc', 'keep'); eq([C.nocount(s, st), st.m['jhq-vc']], [null, 'keep'], `${JSON.stringify(s)}：不動`); }
  const off = mk(); off.store.set('jhq-vc', 'off'); const o = await C.today(off.env);
  eq([o.counted, o.off, off.log.length, /\/get\//.test(off.log[0].url), off.store.m['jhq-vc']], [false, true, 1, true, 'off'], '設成不計的裝置：只讀取、不增加、記號不變');
}

if (fails) { console.error(`\n${fails} 項失敗（共 ${n} 項）`); process.exit(1); }
console.log(`OK：點閱計數 ${n} 項測試全部通過。`);
