/* 國中知識星航 — 遊戲主程式（純前端，無需建置）
   世界：星圖 → 星系 → 星球。每顆星球有三個能量核心：
     📡 探索（任務對話 → 動手實驗室 → 掃描／修復知識碎片）
     🎮 試煉（翻牌、泡泡、隕石攔截、連星座、拼句子）
     👾 Boss 戰（用學到的知識打敗迷霧獸）
   另有雙人對戰、星系守護者、迷霧突襲、錯題復仇戰、圖鑑與機庫。 */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $('#app');
const esc = t => String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const md = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const today = () => new Date().toLocaleDateString('sv');
const CN = {7: '七', 8: '八', 9: '九'};
const GRADES = [[0, '全部年級'], [7, '七年級'], [8, '八年級'], [9, '九年級']];
const LABS = window.LABS || {}, SRS = window.SRS, HABIT = window.HABIT, SYNC = window.SYNC, RPG = window.RPG;
let RUN = 0;                                             // 換頁時遞增，讓上一頁的計時器失效
const tm = ms => window.__fast ? Math.min(ms, 25) : ms;   // 自動測試時加速
const later = (fn, ms) => { const my = RUN; setTimeout(() => { if (my === RUN) fn(); }, tm(ms)); };

/* ---------- 題庫與課程 ---------- */
let SUBJECTS = [], UNITS = {}, QS = {}, LESSONS = {}, META = {};
async function loadBank() {
  const get = u => fetch('data/' + u, {cache: 'no-cache'}).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
  const man = await get('manifest.json');
  META = man;
  const banks = await Promise.all(man.subjects.map(s => get(s.file)));
  const lessons = await Promise.all(man.subjects.map(s => s.lessons ? get(s.lessons).catch(() => ({lessons: {}})) : {lessons: {}}));
  lessons.forEach(l => Object.assign(LESSONS, l.lessons || {}));
  SUBJECTS = man.subjects.map((s, i) => {
    const units = banks[i].units.map(u => {
      const unit = {id: u.id, sid: s.id, g: u.g, s: u.s, t: u.t, k: u.k || '', ref: u.ref || null, qs: []};
      const flat = u.q.flatMap(it => Array.isArray(it) ? [[it, null]] : it.qs.map(r => [r, it]));   // 題組 {type:'set', passage, fig, qs} 攤平成一題一題
      flat.forEach(([raw, st]) => {                                                             // raw[9]（選填）＝穩定 key：改題目文字時填入舊文字的 hash，錯題本才不會失效
        const q = {id: u.id + ':' + (raw[9] || hash(raw[0])), uid: u.id, sid: s.id, q: raw[0], right: raw[1], wrongs: raw.slice(2, 5), exp: raw[5] || '', whys: raw.slice(6, 9), lv: raw[10] || 0};   // lv：難度 1 暖身、2 進階、3 挑戰（選填）
        if (st) q.set = {id: u.id + '~' + hash(st.passage), t: st.title || '', p: st.passage, fig: st.fig || '', src: st.src || ''};
        QS[q.id] = q; unit.qs.push(q);
      });
      unit.cq = ((LESSONS[u.id] || {}).cards || []).filter(c => c.chk)                   // 知識碎片的快問也算進題庫（和題庫重複的不算）
        .map(c => ({...chkQ(c), id: u.id + '#' + hash(c.chk[0]), uid: u.id, sid: s.id})).filter(q => !unit.qs.some(o => sameQ(o, q)));
      unit.cq.forEach(q => { QS[q.id] = q; });
      unit.all = [...unit.qs, ...unit.cq];
      UNITS[u.id] = unit;
      return unit;
    });
    return {...s, units};
  });
}
const subj = id => SUBJECTS.find(s => s.id === id);
const subjName = sid => (subj(sid) || {}).name || sid, subjIcon = sid => (subj(sid) || {}).icon || '🔮';
const dropHTML = (sid, n, rage) => `<p class="drop">🔮 掉落：${subjIcon(sid)} ${esc(subjName(sid))}星核 ×${n}${rage ? '<small>（含打倒狂暴迷霧獸 +1）</small>' : ''}</p>`;

/* ---------- 存檔（localStorage，多人） ---------- */
const KEY = 'jhq-v1';
let DB = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })();
if (!DB.profiles) DB = {cur: '同學', grade: 0, profiles: {}};
DB.settings = {font: 100, vol: 1, vib: true, calm: false, ...(DB.settings || {})};   // settings：文字大小（%）、音量（0～1）、震動回饋、減少動態（新增欄位，預設值如此）
if (DB.bk === undefined) DB.bk = new Date().toLocaleDateString('sv');              // bk：上次匯出備份（或按了「稍後再說」）的日期；舊存檔從今天起算 7 天
const blank = () => ({xp: 0, coins: 0, streak: 0, lastDay: '', core: {}, wrong: {}, best: {}, at: {}, done: 0, right: 0, ship: '🚀', ships: ['🚀'], daily: {d: ''}});
let LVQ = [];                                     // 等待顯示的「艦長升級」彈窗（celebrate() 一次顯示）
function P() {
  let p = DB.profiles[DB.cur]; if (!p) p = DB.profiles[DB.cur] = blank();
  if (!p.core) {                                         // 舊版存檔轉換
    p.core = {};
    Object.keys(p.stars || {}).forEach(u => { if (p.stars[u] > 0) p.core[u] = {b: 1}; });
    Object.keys(p.learned || {}).forEach(u => { (p.core[u] = p.core[u] || {}).e = 1; });
  }
  ['wrong', 'best', 'at', 'ust', 'bq'].forEach(k => { p[k] = p[k] || {}; });   // bq：每章 Boss 戰最近出過的題目（新的在前）
  p.rv = p.rv || {sel: [], n: 10, note: true};            // 章節複習：選了哪些章節、題數、要不要先複習重點
  p.coins = p.coins || 0; p.ship = p.ship || '🚀'; p.ships = p.ships || ['🚀']; p.daily = p.daily || {d: ''};
  SRS.migrate(p, today());                                // srs：間隔複習卡片 {題目 id: {box, due}}；舊存檔把錯題本裡的題目轉成第 1 階、今天到期
  p.miss = p.miss || {};                                  // miss：{題目 id: [選錯誤選項 1、2、3 的次數]}
  p.t10 = p.t10 || {d: '', n: 0};                         // t10：今日 10 分鐘（最後完成的日期、總共完成幾天）
  p.exam = p.exam || {sel: [], date: '', from: '', done: {}};   // exam：段考倒數（章節範圍、考試日期、計畫開始日、哪幾天做完）
  p.shields = p.shields || 0;                             // shields：連續天數護盾（漏一天時自動使用）
  p.maxStreak = Math.max(p.maxStreak || 0, p.streak || 0);   // maxStreak：歷史最長連續天數（徽章用）
  p.rewards = p.rewards || {list: [], log: [], pin: ''};  // rewards：家長自訂的真實獎勵 list、兌換紀錄 log、家長密碼 pin（hash）
  p.mast = p.mast || {};                                  // mast：{單元 id: 精熟日期}，精熟過的章節（圖鑑卡、稱號、金色光環）
  p.hist = p.hist || {};                                  // hist：{單元 id: {日期: [作答數, 答對數]}}，最近 21 天，算「比上週進步」
  p.log = p.log || {};                                    // log：{日期: {n, right, mins}}，每天練習題數、答對數、約幾分鐘（家長週報用，最近 120 天）
  if (RPG.migrate(p, uid => UNITS[uid] && UNITS[uid].sid) && (p.rpg.lv > 1 || RPG.totalMats(p.rpg.mats))) LVQ.push({intro: true});   // rpg：{lv, sp, mats, mods, passives} 艦長等級與養成（js/rpg.js）；舊存檔第一次載入時依經驗補發等級與技能點、依精熟與打倒過的 Boss 補發星核
  return p;
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) {} };
const level = RPG.level, levelFloor = RPG.levelFloor;   // 艦長等級：50、200、450、800… 經驗各升一級（公式在 js/rpg.js）
const stars = uid => { const c = P().core[uid] || {}; return (c.e ? 1 : 0) + (c.g ? 1 : 0) + (c.b ? 1 : 0); };
function setCore(uid, k) { const c = P().core[uid] = P().core[uid] || {}; const first = !c[k]; c[k] = 1; save(); if (first && stars(uid) === 3) bump('lit'); return first; }
function touchStreak() {                         // 今天第一次練習：連續天數 +1；漏掉的日子有護盾就扣護盾保住（規則在 js/habit.js）
  const p = P(), t = today();
  if (p.lastDay === t) return;
  const r = HABIT.streak({last: p.lastDay, streak: p.streak, shields: p.shields}, t);
  p.streak = r.streak; p.shields = r.shields; p.lastDay = t; p.maxStreak = Math.max(p.maxStreak, p.streak);
  if (r.used) later(() => toast(`🛡️ 護盾保住了你的連續 ${p.streak - 1} 天！用掉 ${r.used} 個，還剩 ${r.shields} 個`), 600);
  else if (r.reset) later(() => toast('連續天數重新開始，今天是第 1 天，一起加油！'), 600);
}
function tally(uid, ok) {                        // 每一章最近 20 次作答的對錯，用來找出比較弱的章節
  if (!uid || !UNITS[uid]) return;
  const p = P(), t = p.ust[uid] = p.ust[uid] || {n: 0, r: 0, h: ''};
  t.n++; if (ok) t.r++; t.h = (t.h + (ok ? 1 : 0)).slice(-20);
  const hh = p.hist[uid] = p.hist[uid] || {}, d = hh[today()] = hh[today()] || [0, 0]; d[0]++; if (ok) d[1]++;
  Object.keys(hh).forEach(k => { if (SRS.daysBetween(k, today()) > 20) delete hh[k]; });   // 只留最近 21 天
  save(); checkMast(uid);
}
let LAST_T = 0;                                  // 上一題作答的時間（估計練習分鐘用，不存檔）
function record(q, ok, pick) {                   // pick：選到的選項文字（答錯時用來記錄迷思）
  const p = P(); p.done++; if (ok) p.right++;
  const lg = p.log[today()] = p.log[today()] || {n: 0, right: 0, mins: 0}; lg.n++; if (ok) lg.right++;
  const now = Date.now(); if (LAST_T && now - LAST_T < 180000) lg.mins += Math.min(now - LAST_T, 60000) / 60000; LAST_T = now;   // 兩題間隔 3 分鐘內才算在練習中，每題最多算 1 分鐘
  Object.keys(p.log).forEach(d => { if (SRS.daysBetween(d, today()) > 120) delete p.log[d]; });
  const wasDue = SRS.isDue(p.srs[q.id], today());   // 這題是不是到期的複習題（每日任務「複習到期錯題」用）
  if (!ok) p.wrong[q.id] = 2;
  else if (p.wrong[q.id]) { if (--p.wrong[q.id] <= 0) delete p.wrong[q.id]; }
  SRS.review(p.srs, q.id, ok, today());
  if (ok && wasDue) bump('rev');
  const wi = !ok && pick != null ? (q.wrongs || []).indexOf(pick) : -1;
  if (wi >= 0) { const m = p.miss[q.id] = p.miss[q.id] || [0, 0, 0]; m[wi] = (m[wi] || 0) + 1; }
  tally(q.uid, ok);
}
const WK = [['w0', '⚪ 還沒練習'], ['w1', '🟢 很穩'], ['w2', '🟡 還不穩'], ['w3', '🔴 待加強']];
function weak(uid) {                             // 章節掌握度：lv 3 待加強、2 還不穩、1 很穩、0 還沒練習（或練習太少）
  const p = P(), h = (p.ust[uid] || {}).h || '', n = h.length, r = h.split('1').length - 1, acc = n ? r / n : 0;
  const wr = Object.keys(p.wrong).filter(id => QS[id] && QS[id].uid === uid).length;
  const lv = (n >= 3 && acc < .6) || wr >= 3 ? 3 : (n >= 3 && acc < .8) || wr >= 1 ? 2 : n >= 3 ? 1 : 0;
  return {n, r, acc, wr, lv, cls: WK[lv][0], label: lv || !n ? WK[lv][1] : '⚪ 練習還太少'};
}
const pct = w => Math.round(w.acc * 100);
/* 精熟：這章「很穩」（lv 1：最近答對率 ≥ 80% 且沒有錯題）而且最近至少作答 10 次。精熟過的章節記在 p.mast，之後掌握度掉下來也保留圖鑑卡和稱號 */
const mastered = uid => { const w = weak(uid); return w.lv === 1 && w.n >= 10; };
const isGold = uid => !!P().mast[uid];
const mastCount = () => Object.keys(P().mast).filter(id => UNITS[id]).length;
function checkMast(uid, quiet) {
  const p = P(); if (!UNITS[uid] || p.mast[uid] || !mastered(uid)) return false;
  p.mast[uid] = today(); const got = RPG.drop(p.rpg, UNITS[uid].sid, RPG.DROP.mast); save();   // 精熟一章：掉落那一科的星核
  if (!quiet) { bump('lit'); const t = HABIT.titleOf(mastCount()); later(() => toast(`🏅 精熟「${UNITS[uid].t}」！解鎖一張${cardOf(uid).r[1]}圖鑑卡` + (t.n && t.n === mastCount() ? `・新稱號「${t.name}」` : '') + `・🔮 ${subjName(UNITS[uid].sid)}星核 +${got}`), 800); }
  return true;
}
const syncMast = () => { Object.keys(UNITS).forEach(id => checkMast(id, true)); };   // 舊存檔已經很穩的章節：直接補記，不跳通知
function cardOf(uid) {                           // 圖鑑卡：一句重點（取課程的重點回顧，太長就取第一張知識卡的第一句）＋稀有度（由章節 id 算出，固定不變）
  const u = UNITS[uid], L = LESSONS[uid] || {}, rc = L.game && L.game.recap, c = (L.cards || [])[0];
  return {u, line: rc && rc.length <= 70 ? rc : c ? firstLine(c.b) : u.k, r: HABIT.rarityOf(parseInt(hash(uid + 'r'), 36) % 100)};
}
const cardHTML = uid => { const c = cardOf(uid), L = LESSONS[uid] || {};
  return `<div class="gcard ${c.r[0]}"><div class="gct">${c.r[2]} ${c.r[1]}</div><div class="gci">${L.ic || subj(c.u.sid).icon}</div><b>${esc(c.u.t)}</b><p>${md(c.line)}</p><small>${esc(subj(c.u.sid).name)}・精熟於 ${md5(P().mast[uid] || today())}</small></div>`; };
function lvCheck() {                             // 升級檢查：經驗夠了就升級，每升 1 級 +1 技能點，排進「艦長升級」彈窗
  const r = RPG.levelUp(P().rpg, P().xp); if (r.gained) { LVQ.push(r); save(); } return r.gained;
}
function addXP(n) { P().xp += n; lvCheck(); }     // 所有增加經驗的地方都走這裡（earn、arena、planReport；trainReport 用 earn）
function earn(x, xp, coins = 0) {
  const p = P(); addXP(xp); p.coins += coins;
  if (x) { x.gain.xp += xp; x.gain.coins += coins; }
  save(); toast('+' + xp + ' 經驗' + (coins ? '　+' + coins + ' ✨' : ''));
}
/* 每日任務獎勵「學會」：完成今日 10 分鐘（或段考當天的 10 分鐘）、答對 5 題到期的複習題、點亮或精熟 1 個章節。每項 +30 ✨，三項全完成再送 1 個護盾 */
const QUESTS = [['t10', '完成今日 10 分鐘', 1], ['rev', '複習 5 題到期錯題', 5], ['lit', '點亮或精熟 1 個新章節', 1]];
function daily() { const p = P(); if (p.daily.d !== today()) p.daily = {d: today(), t10: 0, rev: 0, lit: 0, got: {}}; return p.daily; }
/* 每日遊戲目標（habit.js 的 GOALS）：每天輪替一個，第一次用到時才抽、存在 daily.goal（當天不再改變）。完成 +30 ✨，和三項學習任務分開，不影響護盾 */
const canUp = p => RPG.MOD_KEYS.some(k => RPG.check(p, 'mod', k).ok) || Object.keys(RPG.PASSIVES).some(k => RPG.check(p, 'pas', k).ok);
function goalNow(d) {
  d = d || daily();
  if (!HABIT.GOALS.some(g => g[0] === d.goal)) { const p = P(); d.goal = HABIT.goalOf(d.d, [RPG.has(p.rpg.lv, 'ult') ? 'ult' : '', canUp(p) ? 'up' : ''].filter(Boolean)); save(); }
  return HABIT.GOALS.filter(g => g[0] === d.goal)[0];
}
const goalHTML = (d, cls) => { const g = goalNow(d), x = Math.min(d[g[0]] || 0, g[2]);
  return `<span class="${cls} goal ${d.got.goal ? 'ok' : ''}">${d.got.goal ? '✅' : '🎮'} 遊戲目標：${esc(g[1])}（${x}/${g[2]}）</span>`; };
function bump(k, n = 1) {
  const d = daily(), p = P(); d[k] = (d[k] || 0) + n;
  QUESTS.forEach(([q, name, need]) => { if (q === k && d[k] >= need && !d.got[q]) { d.got[q] = 1; p.coins += 30; later(() => toast('🎁 每日任務完成：' + name + '　+30 ✨'), 1000); } });
  const g = goalNow(d);
  if (g[0] === k && d[k] >= g[2] && !d.got.goal) { d.got.goal = 1; p.coins += 30; later(() => toast('🎮 今日遊戲目標完成：' + g[1] + '　+30 ✨'), 1400); }
  if (QUESTS.every(([q]) => d.got[q]) && !d.got.all) {
    d.got.all = 1;
    if (p.shields < HABIT.MAX_SHIELDS) { p.shields++; later(() => toast('🛡️ 今天三項任務全完成！送你 1 個連續天數護盾'), 1800); }
  }
  save();
}

/* ---------- 音效與特效 ---------- */
let AC = null;
const tone = (f, d, type = 'sine', v = .07, t0 = 0) => {
  if (DB.mute || DB.settings.vol <= 0) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + t0;
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(v * DB.settings.vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + d);
  } catch (e) {}
};
window.jhTone = (f, d, v) => tone(f, d, 'sine', v);
const sfx = {
  ok() { tone(660, .12); tone(990, .18, 'sine', .07, .09); },
  no() { tone(160, .28, 'sawtooth', .045); },
  tap() { tone(500, .04, 'sine', .04); },
  zap() { tone(900, .08, 'square', .04); tone(400, .12, 'square', .04, .06); },
  boom() { tone(120, .5, 'sawtooth', .07); tone(70, .6, 'square', .05, .05); },
  crit() { tone(1046, .09, 'square', .045); tone(1568, .18, 'triangle', .065, .07); },
  laser() { tone(1400, .35, 'sawtooth', .035); tone(700, .45, 'square', .03, .05); },
  rage() { tone(90, .5, 'sawtooth', .06); tone(117, .5, 'sawtooth', .05, .16); },
  fly() { tone(300, .25, 'triangle', .03); tone(520, .25, 'triangle', .03, .15); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .22, 'triangle', .07, i * .11)); }
};
function confetti() {
  const box = document.createElement('div'); box.className = 'confetti';
  const em = ['🎉', '⭐', '✨', '🎊', '💫', '🌟'];
  for (let i = 0; i < 36; i++) {
    const s = document.createElement('span'); s.textContent = em[i % em.length];
    s.style.cssText = `left:${Math.random() * 100}%;animation-delay:${Math.random() * .6}s;font-size:${16 + Math.random() * 18}px`;
    box.appendChild(s);
  }
  document.body.appendChild(box); setTimeout(() => box.remove(), 2800);
}
function toast(t) {
  if (!t) return;
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = t;
  const base = innerWidth <= 640 && !document.body.classList.contains('playing') ? 88 : 70;
  d.style.bottom = (base + $$('.toast').length * 40) + 'px';
  document.body.appendChild(d); setTimeout(() => d.remove(), 1500);
}
const bad = b => { b.classList.add('bad'); setTimeout(() => b.classList.remove('bad'), 450); };

/* ---------- 共用畫面元件 ---------- */
const inGrade = u => !DB.grade || u.g === DB.grade;
const say = (s, text) => `<div class="say"><div class="mas">${s.mascot}</div><div class="bub"><small>${esc(s.guide)}</small>${md(text)}</div></div>`;
const starRow = n => `<span>${'★'.repeat(n)}</span><span class="off">${'★'.repeat(3 - n)}</span>`;
const planet = (u, big) => { const s = subj(u.sid), L = LESSONS[u.id];
  return `<span class="pl p${stars(u.id)}${isGold(u.id) ? ' gold' : ''}${big ? ' big' : ''}" style="--c:${s.color}"><i class="halo"></i><i class="ring"></i><b>${L && L.ic ? L.ic : s.icon}</b><i class="fog"></i><i class="moon">🌙</i><i class="flag">🚩</i></span>`; };
const coreDots = uid => { const c = P().core[uid] || {}; return `<span class="cd ${c.e ? 'on' : ''}">📡</span><span class="cd ${c.g ? 'on' : ''}">🎮</span><span class="cd ${c.b ? 'on' : ''}">👾</span>`; };
function heroHTML() {
  const p = P(), lv = level(p.xp), a = levelFloor(lv), b = levelFloor(lv + 1);
  const lit = Object.keys(p.core).filter(id => UNITS[id] && stars(id) === 3).length;
  const ti = HABIT.titleOf(mastCount());
  return `<section class="hero"><div><div class="who">${p.ship} ${esc(DB.cur)}　Lv.${lv} <a class="ttl" href="#/me" title="稱號：精熟 ${mastCount()} 個章節">🏅 ${ti.name}</a>${p.rpg.sp ? ` <a class="spb" href="#/me/mod" title="到機庫用技能點升級太空船">🔧 技能點 ×${p.rpg.sp}</a>` : ''}</div>
    <div class="xpbar"><i style="width:${Math.round((p.xp - a) / (b - a) * 100)}%"></i></div></div>
    <div class="stat"><span>星塵 <b>${p.coins} ✨</b></span><span>連續 <b>${p.streak}</b> 天${p.shields ? ` <span title="護盾：漏一天時自動保住連續天數">🛡️×${p.shields}</span>` : ''}</span>
    <span>點亮星球 <b>${lit}</b></span><span>精熟 <b>${mastCount()}</b></span><span>能量核心 <b>${Object.keys(p.core).reduce((n, id) => n + (UNITS[id] ? stars(id) : 0), 0)}</b></span></div></section>`;
}
function questHTML() {
  const d = daily();
  return `<div class="quests"><b>今日任務</b>${QUESTS.map(([k, name, need]) => `<span class="qst ${d.got[k] ? 'ok' : ''}">${d.got[k] ? '✅' : '🎯'} ${name}（${Math.min(d[k] || 0, need)}/${need}）</span>`).join('')}${goalHTML(d, 'qst')}</div>`;
}
const gradeChips = () => '<div class="chips">' + GRADES.map(([g, n]) => `<button class="chip ${DB.grade === g ? 'on' : ''}" data-grade="${g}">${n}</button>`).join('') + '</div>';
function fly(box, target, cb) {
  const ship = $('.ship', box); if (!ship || !target) return cb && cb();
  const b = box.getBoundingClientRect(), t = target.getBoundingClientRect();
  ship.style.left = (t.left - b.left + t.width / 2) + 'px'; ship.style.top = (t.top - b.top - 6) + 'px';
  if (cb) { sfx.fly(); ship.classList.add('go'); later(cb, 620); }
}
function park(box, target) { const ship = $('.ship', box); if (!ship || !target) return; ship.classList.add('noani'); fly(box, target); void ship.offsetWidth; ship.classList.remove('noani'); }
function nextUnit(u) { const l = subj(u.sid).units.filter(inGrade), i = l.findIndex(x => x.id === u.id); return i >= 0 ? l[i + 1] || null : null; }

/* ---------- 星際航圖（首頁） ---------- */
function nextPick() {
  for (const s of [subj(DB.last), ...SUBJECTS].filter(Boolean)) { const u = s.units.filter(inGrade).find(v => stars(v.id) < 3); if (u) return u; }
  return null;
}
function examPill() { const ex = P().exam, pl = examPlan(ex);
  return pl && pl.left >= 0 ? `<a class="btn ghost" href="#/exam">📅 段考倒數 ${pl.left} 天</a>` : '<a class="btn ghost" href="#/exam">📅 段考倒數</a>'; }
function viewHome() {
  const p = P(), nx = nextPick(), d = daily(), qd = QUESTS.filter(q => d.got[q[0]]).length;
  const nodes = SUBJECTS.map(s => {
    const us = s.units.filter(inGrade); if (!us.length) return '';
    const got = us.reduce((x, u) => x + stars(u.id), 0), max = us.length * 3;
    return `<a class="gnode" href="#/s/${s.id}" data-sid="${s.id}" style="--c:${s.color}"><span class="gorb ${got ? 'lit' : ''}">${s.icon}<i>${s.mascot}</i></span><b>${esc(s.name)}星系</b><small>★ ${got} / ${max}</small><span class="gbar"><i style="width:${max ? got / max * 100 : 0}%"></i></span></a>`;
  }).join('');
  app.innerHTML = heroHTML() +
    (nx ? `<a class="cont" href="#/u/${nx.id}" style="--c:${subj(nx.sid).color}">${planet(nx)}<span class="ct2"><small>${stars(nx.id) ? '繼續點亮' : '下一站'}・${esc(subj(nx.sid).name)}星系</small><b>${esc(nx.t)}</b></span><span class="go">▶</span></a>` : '') +
    t10Card() + backupHTML() +
    `<details class="quests"><summary>🎯 今日任務 <b>${qd} / ${QUESTS.length}</b>　🎮 <b>${d.got.goal ? 1 : 0} / 1</b><span class="mute sm">　每項 +30 ✨・三項學習任務全完成送 1 個護盾・遊戲目標每天換</span></summary><div class="qlist">${QUESTS.map(([k, name, need]) => `<span class="qst ${d.got[k] ? 'ok' : ''}">${d.got[k] ? '✅' : '◻️'} ${name}（${Math.min(d[k] || 0, need)}/${need}）</span>`).join('')}${goalHTML(d, 'qst')}</div></details>
    <h1>星際航圖</h1>` + gradeChips() + `<div class="space gal" id="sp">${nodes}<div class="ship">${p.ship}</div></div>
    <div class="row c">${examPill()}<a class="btn ghost" href="#/report">📊 家長週報</a><a class="btn ghost" href="#/review">🎯 章節複習</a><a class="btn ghost" href="#/sprint">⏱ 迷霧突襲</a><a class="btn ghost" href="#/duel">⚔️ 雙人對戰</a></div>`;
  const sp = $('#sp'), at = () => $(`[data-sid="${DB.last || ''}"] .gorb`, sp) || $('.gorb', sp);
  park(sp, at()); window.__repark = () => park(sp, at());
  sp.onclick = e => { const a = e.target.closest('.gnode'); if (!a) return; e.preventDefault(); DB.last = a.dataset.sid; save(); fly(sp, $('.gorb', a), () => { location.hash = a.getAttribute('href'); }); };
}

/* ---------- 星系：星球航線 ---------- */
function viewSubject(sid) {
  const s = subj(sid); if (!s) return viewHome();
  const p = P(), us = s.units.filter(inGrade), groups = {};
  us.forEach(u => (groups[u.g + u.s] = groups[u.g + u.s] || []).push(u));
  const next = us.find(u => stars(u.id) < 3);
  const html = Object.keys(groups).sort().map(k => {
    const list = groups[k];
    return `<h2>${CN[list[0].g]}年級${list[0].s}學期</h2><div class="path">` + list.map(u => { const w = weak(u.id);
      return `<a class="node ${next && next.id === u.id ? 'next' : ''}" href="#/u/${u.id}" data-uid="${u.id}">${planet(u)}<span class="nlab"><b>${esc(u.t)}</b><small>${esc(u.k)}</small><em>${coreDots(u.id)}${LABS[u.id] ? '<span class="labtag">🧪 實驗</span>' : ''}${w.lv >= 2 ? `<span class="wtag ${w.cls}">${w.lv === 3 ? '待加強' : '還不穩'}</span>` : ''}</em></span></a>`; }).join('') + '</div>';
  }).join('');
  app.innerHTML = `<a class="back" href="#/">← 回星際航圖</a><h1>${s.icon} ${esc(s.name)}星系</h1>` +
    say(s, next ? `我是${s.guide}！點一顆星球，太空船就會飛過去。每顆星球有 **📡 探索、🎮 試煉、👾 Boss** 三個能量核心，全部拿到星球就會完全點亮。下一站建議：**${next.t}**。` : `這個年級的星球全部點亮了，太厲害了！去挑戰星系守護者吧。`) +
    gradeChips() + `<div class="row"><a class="btn" href="#/mix/${s.id}">👑 挑戰星系守護者</a><a class="btn ghost" href="#/review/${s.id}">🎯 章節複習${(() => { const n = us.filter(u => weak(u.id).lv >= 2).length; return n ? `<i class="wn">${n}</i>` : ''; })()}</a></div>
    <div class="space" id="sp">${html || '<p class="mute">這個年級沒有此科目的星球。</p>'}<div class="ship">${p.ship}</div></div>`;
  const sp = $('#sp'), at = () => $(`[data-uid="${p.at[sid] || (next && next.id) || ''}"] .pl`, sp) || $('.node .pl', sp);
  park(sp, at()); window.__repark = () => park(sp, at());
  sp.onclick = e => { const a = e.target.closest('.node'); if (!a) return; e.preventDefault(); p.at[sid] = a.dataset.uid; save(); fly(sp, $('.pl', a), () => { location.hash = a.getAttribute('href'); }); };
}

/* ---------- 星球頁 ---------- */
const BOSSES = [['👾', '迷霧獸'], ['🐙', '遺忘章魚'], ['👹', '粗心鬼'], ['🤖', '亂碼機兵'], ['🦑', '墨汁怪'], ['🐲', '瞌睡龍'], ['👻', '恍神幽靈'], ['🦂', '陷阱蠍'], ['🕷️', '混淆蛛'], ['🦇', '夜盲蝠']];
const bossOf = uid => { const b = BOSSES[parseInt(hash(uid), 36) % BOSSES.length]; return {e: b[0], n: b[1]}; };
const isWords = g => g.items.every(t => /^[\x20-\x7e]+$/.test(t));
function gameKind(u, g) {
  if (g.type === 'sort') return 'meteor';
  if (g.type === 'order') return isWords(g) ? 'sentence' : 'stars';
  return g.pairs.length > 5 ? 'link' : (parseInt(hash(u.id), 36) % 2 ? 'memory' : 'bubbles');
}
const GK = {
  meteor: {ic: '☄️', name: '隕石攔截', ask: () => actOK() ? '選隕石上的東西屬於哪一類，按「確定分類」。分對了就充能：點隕石（或按空白鍵）擊碎它，越早擊碎加分越多！每顆只有一次機會。' : '選隕石上的東西屬於哪一類，按「確定分類」，分對了就擊碎它！每顆只有一次機會。', run: gMeteor},
  stars: {ic: '✨', name: '連星座', ask: g => (g.ask || '依正確順序點亮星星。') + ' 連成一個星座，排好再按「確定作答」。', run: gStars},
  sentence: {ic: '🧩', name: '拼句子', ask: g => (g.ask || '依正確順序點選。') + ' 排好再按「確定作答」。', run: gSentence},
  memory: {ic: '🃏', name: '記憶翻牌', ask: () => '先記住每張說明牌的位置，蓋牌後依照題目找出對的那一張，選好再按「翻開它」。每張只有一次機會！', run: gMemory},
  bubbles: {ic: '🫧', name: '泡泡射擊', ask: () => '看上方的目標，點和它相配的泡泡瞄準，再按「發射」。每個目標只有一次機會！', run: gBubbles},
  link: {ic: '🔗', name: '連連看', ask: () => '先點左邊，再點右邊相配的卡片，全部配好再按「確定作答」。', run: gLink},
  timeline: {ic: '🕰️', name: '時間軸', ask: g => (g.ask ? '排序規則：' + g.ask + ' ' : '') + '卡片一張一張來：點時間軸上的「＋」選位置，再按「放在這裡」。每張只有一次機會！', run: gTimeline},
  quick: {ic: '⚡', name: '快問快答', ask: () => '四選一：選好再按「確定作答」，每個選項都會說明對錯原因。', run: gQuick}
};
function viewUnit(uid) {
  const u = UNITS[uid]; if (!u) return viewHome();
  const s = subj(u.sid), L = LESSONS[uid], c = P().core[uid] || {}, n = stars(uid), lab = LABS[uid], boss = bossOf(uid);
  const g = L && L.game ? GK[gameKind(u, L.game)] : null, w = weak(uid);
  const row = (k, ic, name, desc, done) => `<a class="corerow ${done ? 'ok' : ''}" href="#/play/${uid}/${k}"><span class="ci">${ic}</span><span class="ct"><b>${name}</b><small>${esc(desc)}</small></span><span class="cs">${done ? '⭐' : '▶'}</span></a>`;
  app.innerHTML = `<a class="back" href="#/s/${s.id}">← 回${esc(s.name)}星系</a>
  <section class="mission" style="--c:${s.color}">
    <div class="mhead">${planet(u, true)}<div><div class="mtag">${CN[u.g]}年級${u.s}學期・${esc(s.name)}</div><h1>${esc(u.t)}</h1>
      <div class="mst">${starRow(n)} ${isGold(uid) ? '<span class="goldtag">🏅 精熟</span>' : ''} <small>${n === 3 ? '完全點亮！' : n ? '正在甦醒…' : '被迷霧籠罩中'}</small></div></div></div>
    ${L ? say(s, L.hook) : ''}
    <a class="btn wide" href="#/play/${uid}/all">${n ? '重新完整探險' : '降落！開始任務'} 🚀</a>
    <div class="cores">
      ${row('e', '📡', '探索', (lab ? '🧪 ' + lab.name + '＋' : '') + (L ? L.cards.length : 0) + ' 個知識碎片', c.e)}
      ${g ? row('g', g.ic, '試煉：' + g.name, (L.game.title ? L.game.title + '・' : '') + '3～5 回合連擊關卡' + (RH[u.sid] ? '・' + RH[u.sid].name : '') + (P().best['g' + uid] ? `・最高 ${P().best['g' + uid]} 分` : ''), c.g) : ''}
      ${row('b', boss.e, 'Boss 戰：' + boss.n, '用學到的知識打敗牠', c.b)}
    </div>
    <div class="ust"><em class="wk ${w.cls}">${w.label}</em><span class="mute sm">${w.n ? `最近 ${w.n} 次作答答對 ${pct(w)}%` : '還沒有作答紀錄'}${w.wr ? `・錯題 ${w.wr} 題` : ''}${isGold(uid) ? '' : `・精熟條件：最近 10 次作答、答對率 80% 以上、沒有錯題（目前 ${Math.min(w.n, 10)}/10 次）`}</span></div>
    <div class="row">${n ? `<a class="btn ghost" href="#/codex/${uid}">📔 這顆星球的圖鑑筆記</a>` : ''}<a class="btn ghost" href="#/train/${uid}">🎯 這一章弱點特訓</a></div>
  </section>`;
}

/* ---------- 任務流程 ---------- */
function play(uid, part) {
  const u = UNITS[uid]; if (!u) return viewHome();
  const s = subj(u.sid), L = LESSONS[uid] || {cards: [], hook: ''}, all = part === 'all';
  const terms = [...new Set(L.cards.flatMap(c => (c.b.match(/\*\*(.+?)\*\*/g) || []).map(t => t.slice(2, -2))))];
  const x = {u, s, L, terms, gain: {xp: 0, coins: 0}, got: [], lost: false};
  const steps = [];
  if (all || part === 'e') {
    steps.push({f: stepDialog}); if (LABS[uid]) steps.push({f: stepLab});
    L.cards.forEach(c => steps.push({f: c.flip ? stepScan : stepRestore, c}));
    steps[steps.length - 1].end = 'e';
  }
  if ((all || part === 'g') && L.game) steps.push({f: stepGame, end: 'g'});
  if (all || part === 'b') steps.push({f: stepBoss, end: 'b'});
  if (!steps.length) return viewUnit(uid);
  touchStreak(); save();
  app.innerHTML = `<div class="stage" style="--c:${s.color}"><div class="hud"><a href="#/u/${uid}" class="hx">✕</a><b>${esc(u.t)}</b><span class="dots" id="dots"></span></div><div id="sc"></div></div>`;
  const box = $('#sc'); let i = 0;
  $('.hx', app).onclick = e => { if (i > 0 && !window.__fast && !confirm('確定要離開嗎？這一關還沒完成的部分不會保存。')) e.preventDefault(); };
  const run = () => {
    if (i >= steps.length) return finish(x);
    $('#dots').innerHTML = steps.map((_, k) => `<i class="${k < i ? 'd' : k === i ? 'c' : ''}"></i>`).join('');
    box.onclick = box.oninput = null; box.innerHTML = ''; window.scrollTo(0, 0);
    const st = steps[i];
    st.f(box, x, res => {
      if (st.end === 'b' && !(res && res.win)) { x.lost = true; return finish(x); }
      if (st.end && setCore(uid, st.end)) x.got.push(st.end);
      i++; run();
    }, st.c);
  };
  run();
}
function finish(x) {
  const u = x.u, n = stars(u.id), c = P().core[u.id] || {};
  const np = !c.e ? 'e' : !c.g && x.L.game ? 'g' : !c.b ? 'b' : null, nx = nextUnit(u);
  const NAME = {e: '📡 探索', g: '🎮 試煉', b: '👾 Boss 戰'};
  if (!x.lost) { sfx.win(); if (n === 3 && x.got.length) confetti(); }
  app.innerHTML = `<div class="quiz"><div class="panel result" style="--c:${x.s.color}">
    ${planet(u, true)}
    <h1>${x.lost ? '迷霧獸逃走了…' : n === 3 && x.got.length ? '星球完全點亮了！🎉' : x.got.length ? '取得能量核心！' : '任務完成！'}</h1>
    <div class="big">${starRow(n)}</div>
    ${x.got.length ? `<p>新取得：${x.got.map(k => NAME[k] + '核心').join('、')}</p>` : ''}
    <p>本次獲得　經驗 <b>+${x.gain.xp}</b>　星塵 <b>+${x.gain.coins} ✨</b></p>${x.drop ? dropHTML(u.sid, x.drop, x.rage) : ''}
    ${x.lost && x.cons ? `<p class="cons">🎁 安慰獎：這場答對 ${x.cons.n} 題 → 經驗 +${x.cons.xp}、星塵 +${x.cons.coins} ✨</p>` : ''}
    ${x.lost ? say(x.s, `別灰心！輸了不會扣你的星塵，答對的題目還有安慰獎。先用${weak(u.id).wr ? `錯題本裡這一章的 ${weak(u.id).wr} 題` : '這一章的題目'}練一次，把容易搞混的地方弄懂；也可以到機庫升級太空船，再回來復仇，一定打得贏。`) : ''}
    <div class="row c">${x.lost ? `<a class="btn" href="#/train/${u.id}">🎯 用錯題練一次，再挑戰</a><a class="btn ghost" href="#/me/mod">🔧 去機庫升級再復仇</a><a class="btn ghost" href="#/play/${u.id}/b">直接再戰一次 👾</a><a class="btn ghost" href="#/play/${u.id}/e">先去探索 📡</a>`
      : np ? `<a class="btn" href="#/play/${u.id}/${np}">下一關：${NAME[np]}</a>`
      : nx ? `<a class="btn" href="#/u/${nx.id}">前往下一顆星球 →</a>` : ''}
      <a class="btn ghost" href="#/u/${u.id}">回星球</a><a class="btn ghost" href="#/codex/${u.id}">📔 筆記</a></div></div></div>`;
  celebrate();
}

/* --- 步驟：任務對話 --- */
function stepDialog(box, x, done) {
  const parts = (x.L.hook || `歡迎來到「${x.u.t}」！`).match(/[^。！？]+[。！？」』）]*/g).map(t => t.trim()).filter(Boolean);
  let i = 0;
  const draw = () => {
    box.innerHTML = `<div class="dlg"><div class="dmas">${x.s.mascot}</div><div class="dname">${esc(x.s.guide)}</div>
      <div class="dbub">${parts.slice(0, i + 1).map((t, k) => `<p class="${k === i ? 'new' : ''}">${md(t)}</p>`).join('')}</div>
      <div class="row c"><button class="btn" id="dn">${i + 1 < parts.length ? '▶ 繼續' : '出發！🚀'}</button>${i + 1 < parts.length ? '<button class="btn ghost" id="ds">跳過</button>' : ''}</div></div>`;
    $('#dn', box).onclick = () => { sfx.tap(); ++i < parts.length ? draw() : done(); };
    const sk = $('#ds', box); if (sk) sk.onclick = () => done();
  };
  draw();
}

/* --- 步驟：實驗室（動手做 → 按「確定作答」才判定；每個任務 3 次機會，前兩次答錯給漸進提示，第 3 次才公布答案） --- */
function stepLab(box, x, done) {
  const lab = LABS[x.u.id], s = lab.init(), TRIES = 3; let mi = 0, acts = 0, judged = false, missed = 0, tries = 0;
  const cur = () => lab.missions[mi];
  const txt = v => typeof v === 'function' ? v(s) : v;
  const ctrls = () => typeof lab.ctrl === 'function' ? lab.ctrl(s) : (lab.ctrl || []);
  const fv = c => c.fmt ? c.fmt(s[c.k]) : s[c.k];
  const enter = () => { acts = 0; tries = 0; judged = false; s.judged = false; s.right = false; s.mi = mi; if (cur().set) cur().set(s); };
  const ctrlHTML = () => ctrls().map((c, i) => {
    if (c.type === 'btn') return `<button class="lbtn" data-b="${i}">${esc(c.label)}</button>`;
    if (c.type === 'toggle') return `<button class="lbtn tog ${s[c.k] ? 'on' : ''}" data-t="${i}" aria-pressed="${!!s[c.k]}">${s[c.k] ? '✅' : '⬜'} ${esc(c.label)}</button>`;
    if (c.type === 'choice') return `<div class="lch"><span>${esc(c.label)}</span>${c.opts.map((o, j) => `<button class="lbtn ${s[c.k] === o[0] ? 'on' : ''}" data-c="${i}" data-j="${j}">${esc(o[1])}</button>`).join('')}</div>`;
    return `<div class="lsl"><span>${esc(c.label)}：<b data-val="${i}">${fv(c)}</b>${c.unit || ''}</span><div class="slrow"><button class="nud" data-n="${i}" data-d="-1" aria-label="減少">−</button><input type="range" data-s="${i}" min="${c.min}" max="${c.max}" step="${c.step || 1}" value="${s[c.k]}" aria-label="${esc(c.label)}"><button class="nud" data-n="${i}" data-d="1" aria-label="增加">＋</button></div></div>`;
  }).join('');
  const readHTML = () => (lab.read ? lab.read(s) : []).map(r => `<div class="rd"><span>${r[0]}</span><b>${r[1]}</b></div>`).join('');
  const draw = () => {
    box.innerHTML = `<div class="lab"><div class="labtop"><span class="tag">🧪 實驗室</span><b>${esc(lab.name)}</b><span class="mute sm">任務 ${mi + 1} / ${lab.missions.length}</span></div>
      ${mi === 0 ? say(x.s, lab.intro) : ''}
      <div class="mis" id="lm">🎯 ${md(cur().t)}</div>
      <div class="labview" id="lv">${lab.view(s)}</div><div class="reads" id="lr">${readHTML()}</div><div class="ctrls" id="lc">${ctrlHTML()}</div>
      <div id="lh" aria-live="polite"></div><div id="lf" aria-live="polite"></div>
      <div class="row c" id="la"><button class="btn ghost" id="lhint">💡 給我提示</button><button class="btn" id="lok" disabled>先動手做，再按確定</button></div>
      <p class="mute sm c" id="lrule">做好之後按「確定作答」才會判定。每個任務有 ${TRIES} 次機會：答錯會給提示，改一改再試。</p></div>`;
    fit();
  };
  const fit = () => {                              // 刻度數字至少 16px：算出這張圖每 1px 等於幾個 SVG 單位（--u），CSS 用它放大 .tn
    const v = $('#lv', box), g = v && $('svg', v), vb = g && g.viewBox && g.viewBox.baseVal; if (!vb || !vb.width) return;
    const r = g.getBoundingClientRect(), k = Math.min(r.width / vb.width, r.height / vb.height); if (k > 0) v.style.setProperty('--u', (1 / k).toFixed(3));
  };
  const my = RUN, onResize = () => { if (my !== RUN) return removeEventListener('resize', onResize); fit(); };
  addEventListener('resize', onResize);
  const near = e => {                              // 點歪了：找 30px 內最近的可點目標（手機上刻度很密時也點得到）
    const v = $('#lv', box); if (!lab.tap || !v || !v.contains(e.target) || !e.detail) return null;
    let best = null, bd = 30;
    $$('[data-tap]', v).forEach(el => { const r = el.getBoundingClientRect(); if (!r.width && !r.height) return;
      const d = Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom));
      if (d < bd) { bd = d; best = el; } });
    return best;
  };
  const refresh = full => { $('#lv', box).innerHTML = lab.view(s); $('#lr', box).innerHTML = readHTML(); if (full) $('#lc', box).innerHTML = ctrlHTML(); fit(); };
  const acted = () => { acts++; const b = $('#lok', box); if (b && b.disabled) { b.disabled = false; b.textContent = tries ? `再確定一次 ✔（還有 ${TRIES - tries} 次機會）` : '確定作答 ✔'; } };
  const mine = () => {                             // 孩子的答案（答錯時拿來對照）
    const c = ctrls().filter(c => c.type !== 'btn').map(c => c.type === 'toggle' ? (s[c.k] ? '✅' + c.label : '')
      : c.type === 'choice' ? `${c.label}：${(c.opts.find(o => o[0] === s[c.k]) || ['', s[c.k]])[1]}` : `${c.label}：${fv(c)}${c.unit || ''}`).filter(Boolean);
    return c.length ? c.join('　') : (lab.read ? lab.read(s) : []).slice(0, 2).map(r => `${r[0]}：${r[1]}`).join('　');
  };
  const judge = () => {
    if (judged || !acts) return;
    const m = cur(), ok = !!m.ok(s);
    if (!tries) { tally(x.u.id, ok); if (!ok) missed++; }   // 章節作答紀錄只記第一次作答（後來改對的不算，避免灌水精熟判定）
    tries++;
    if (!ok && tries < TRIES) return retry(m);
    let html;
    if (ok) { sfx.ok(); html = `<b class="ok">${tries > 1 ? '✔ 改對了！' : '✔ 答對了！'}</b><br>${md(txt(m.say))}`; }
    else {
      sfx.no();
      const my = mine(), why = m.why ? txt(m.why) : m.hint ? txt(m.hint) : '';
      if (m.set) m.set(s); m.sol(s);              // 公布正確答案：畫面換成正確的樣子
      html = `<b class="no">✘ ${TRIES} 次都還不對，來看正確答案。</b>${my ? `<br>你的答案：${my}` : ''}${why ? `<br>${m.why ? '原因' : '怎麼想'}：${md(why)}` : ''}<br><b>正確答案</b>（畫面已經換成正確的樣子）：${md(txt(m.say))}`;
    }
    judged = true; s.judged = true; s.right = ok;
    refresh(true);
    $('.lab', box).classList.add('judged'); $('#lm', box).classList.add(ok ? 'done' : 'miss');
    $('#lf', box).innerHTML = note(html, ok); $('#lh', box).innerHTML = '';
    $('#la', box).innerHTML = ''; const r = $('#lrule', box); if (r) r.remove();
    nextBtn($('#la', box), mi + 1 < lab.missions.length ? '下一個任務 →' : '完成實驗 🎉', !ok, next);
    const n = $('#nx', box); if (n && n.scrollIntoView && !window.__fast) n.scrollIntoView({behavior: 'smooth', block: 'center'});
  };
  const retry = m => {                             // 答錯、還有機會：畫面不重設，給漸進提示（第 1 次：哪裡不對；第 2 次：往哪裡改），要先改一改才能再按確定
    sfx.no(); acts = 0;
    const my = mine(), h = m.hint ? txt(m.hint) : '';
    let n = ''; try { n = window.LABNUDGE ? window.LABNUDGE(lab, s, tries) : ''; } catch (e) { n = ''; }
    const tip = tries === 1 ? [h ? `💡 提示：${md(h)}` : '', n ? `👀 哪裡不對：${md(n)}` : ''].filter(Boolean)
      : [`🧭 再提示：${md(n || h || '仔細看上面的讀數，想想任務要你做到什麼。')}`];
    if (!tip.length) tip.push('💡 仔細看上面的讀數，想想任務要你做到什麼。');
    $('#lf', box).innerHTML = note(`<b class="no">✘ ${tries === 1 ? '還不對，再試一次！' : '還是不對，再想想！'}</b>（還有 ${TRIES - tries} 次機會${TRIES - tries === 1 ? '，這是最後一次' : ''}）${my ? `<br>你的答案：${my}` : ''}<br>${tip.join('<br>')}`, false);
    $('#lh', box).innerHTML = '';
    const b = $('#lok', box); b.disabled = true; b.textContent = '先改一改，再按確定';
    const f = $('#lf', box); if (f.scrollIntoView && !window.__fast) f.scrollIntoView({behavior: 'smooth', block: 'nearest'});
  };
  const next = () => { if (++mi >= lab.missions.length) { earn(x, 15, missed ? 5 : 10); bump('game'); return done(); } enter(); draw(); window.scrollTo(0, 0); };
  const hint = () => { if (judged) return; const h = cur().hint; $('#lh', box).innerHTML = `<div class="exp pop">💡 ${h ? md(txt(h)) : '仔細看上面的讀數，想想任務要你做到什麼。'}</div>`; };
  const setVal = (c, i, v) => { s[c.k] = v; const el = $(`[data-val="${i}"]`, box); if (el) el.textContent = fv(c); };
  box.oninput = e => { if (judged) return; const i = e.target.dataset.s; if (i === undefined) return; setVal(ctrls()[+i], i, +e.target.value); refresh(false); };
  box.onchange = e => { if (!judged && e.target.dataset.s !== undefined) acted(); };
  box.onclick = e => {
    const t = e.target;
    if (t.closest('#lhint')) return hint();
    if (t.closest('#lok')) return judge();
    if (judged) return;
    const tap = t.closest('[data-tap]') || near(e);
    if (tap && lab.tap) { lab.tap(s, tap.dataset.tap); sfx.tap(); refresh(false); return acted(); }
    const nb = t.closest('.nud');
    if (nb) { const i = +nb.dataset.n, c = ctrls()[i], st = c.step || 1;
      const v = Math.min(c.max, Math.max(c.min, Math.round((s[c.k] + st * nb.dataset.d) / st) * st));
      setVal(c, i, +v.toFixed(4)); const r = $(`[data-s="${i}"]`, box); if (r) r.value = s[c.k]; sfx.tap(); refresh(false); return acted(); }
    const b = t.closest('.lbtn'); if (!b) return;
    const cs = ctrls();
    if (b.dataset.b !== undefined) cs[+b.dataset.b].run(s);
    else if (b.dataset.t !== undefined) { const c = cs[+b.dataset.t]; s[c.k] = !s[c.k]; if (c.run) c.run(s); }
    else if (b.dataset.c !== undefined) { const c = cs[+b.dataset.c]; s[c.k] = c.opts[+b.dataset.j][0]; }
    sfx.tap(); refresh(true); acted();
  };
  if (window.__fast) window.__lab = {s, lab, mi: () => mi, act: acted, judge, judged: () => judged, tries: () => tries};
  enter(); draw();
}

/* ---------- 作答共用：先選、再按「確定作答」，公布後每個選項都寫出對錯原因 ---------- */
const chkQ = c => ({q: c.chk[0], right: c.chk[1], wrongs: c.chk.slice(2, 4), exp: c.chk[4] || '', whys: c.chk.slice(5, 7)});
const LV = ['', '暖身', '進階', '挑戰'];
const setHTML = (q, fold) => { if (!q.set) return ''; const t = q.set;      // 題組的文章／圖表（fig 是題庫裡自己寫的 SVG 或表格）
  const body = `${t.t ? `<b>${esc(t.t)}</b>` : ''}<div class="pst">${esc(t.p)}</div>${t.fig ? `<div class="pfig">${t.fig}</div>` : ''}${t.src ? `<small class="mute">${esc(t.src)}</small>` : ''}`;
  return fold ? `<details class="psg"><summary>📄 題組的文章／圖表</summary>${body}</details>` : `<div class="psg"><div class="pslab">📄 題組：先讀下面的內容再作答</div>${body}</div>`; };
const metaHTML = q => q.lv ? `<div class="qmeta"><span class="lvt lv${q.lv}">${'★'.repeat(q.lv)} ${LV[q.lv]}</span></div>` : '';
const refHTML = q => { const r = (UNITS[q.uid] || {}).ref; if (!r) return '';
  const t = Object.keys(r).filter(k => k !== 'est').map(k => `${esc(k)} ${esc(r[k])}`).join('；');
  return t ? `<div class="ref">📖 課本在哪裡：${t}</div>` : ''; };   // 資料檔的 est: true（出處還是估計值）照樣保留，只是不顯示在玩家畫面上
const whyOf = (q, o) => o === q.right ? q.exp || '' : (q.whys || [])[q.wrongs.indexOf(o)] || '';
const optsHTML = (opts, keys = 'ABCD') => `<div class="opts">${opts.map((o, i) => `<button class="opt" data-i="${i}" aria-pressed="false"><span class="k">${keys[i]}</span><span class="ot">${esc(o)}</span></button>`).join('')}</div>`;
const CONFIRM = '<div class="row c cfrow"><button class="btn" id="cf" disabled>先選一個答案</button></div>';
const note = (html, good) => html ? `<div class="exp ${good ? 'good' : 'err'} pop">${html}</div>` : '';
function pickOpt(root, b) {                     // 第一步：選擇（還可以改選）
  $$('.opt', root).forEach(o => { const on = o === b; o.classList.toggle('sel', on); o.setAttribute('aria-pressed', on); });
  const cf = $('#cf', root); if (cf) { cf.disabled = false; cf.textContent = '確定作答 ✔'; }
  sfx.tap();
}
function revealOpts(root, q, opts, pick) {      // 第二步：公布，每個選項都附上為什麼對／為什麼錯
  $$('.opt', root).forEach(b => {
    const i = +b.dataset.i, o = opts[i], ok = o === q.right, why = whyOf(q, o);
    b.disabled = true; b.classList.remove('sel', 'gone');
    b.classList.add(ok ? 'right' : i === pick ? 'wrong' : 'dim');
    if (i === pick) b.classList.add('mine');
    if (why && !$('.why', b)) b.insertAdjacentHTML('beforeend', `<span class="why">${ok ? '✔ ' : '✘ '}${esc(why)}</span>`);
  });
  const cf = $('.cfrow', root); if (cf) cf.remove();
}
function nextBtn(el, label, wait, fn) {         // 答錯時按鈕先鎖 1.5 秒，讓孩子讀完說明
  el.insertAdjacentHTML('beforeend', `<div class="row c"><button class="btn ${wait ? '' : 'pulse'}" id="nx" ${wait ? 'disabled' : ''}>${wait ? '⏳ 先讀一下說明…' : label}</button></div>`);
  const b = $('#nx', el); b.onclick = () => { if (b.dataset.used) return; b.dataset.used = 1; fn(); };
  if (wait) later(() => { b.disabled = false; b.textContent = label; b.classList.add('pulse'); }, 1500);
}
const gsay = (box, html, good, part) => { const f = $('#gf', box); if (f) f.innerHTML = note(html, good); if (html && box.__tal) box.__tal(!!good, part); };   // 小遊戲每次判定都記分（part：排列題排對幾個 [對, 全部]）

/* --- 步驟：修復知識碎片（關鍵字被迷霧偷走：全部填好再按「確定作答」，只有一次機會） --- */
function stepRestore(box, x, done, c) {
  const segs = c.b.split(/(\*\*.+?\*\*)/).filter(Boolean).map(t => t.startsWith('**') ? {k: t.slice(2, -2)} : {t});
  const uniq = [...new Set(segs.filter(g => g.k && g.k.length <= 14).map(g => g.k))];
  if (uniq.length < 2) return stepQuick(box, x, done, c);
  const pick = shuffle(uniq).slice(0, Math.min(4, uniq.length)), used = new Set(), blanks = [];
  segs.forEach(g => { if (g.k && pick.includes(g.k) && !used.has(g.k)) { used.add(g.k); g.blank = blanks.length; blanks.push(g.k); } });
  const tiles = shuffle([...blanks, ...shuffle(x.terms.filter(t => !pick.includes(t) && t.length <= 14)).slice(0, 2)]).map(t => ({t}));
  const fill = blanks.map(() => -1);              // 每一格放了哪一張字卡
  let cb = 0, judged = false;
  const br = t => esc(t).replace(/\n/g, '<br>');
  const head = `<div class="le">${c.e || '📘'}</div><h2>${esc(c.t)}</h2>`;
  const put = k => (tiles[fill[k]] || {t: '？'}).t;
  const text = fog => segs.map(g => g.t !== undefined ? br(g.t)
    : g.blank === undefined || !fog ? `<b>${esc(g.k)}</b>`
    : judged ? (put(g.blank) === g.k ? `<b class="got">${esc(g.k)}</b>` : `<span class="blank no" data-n="${g.blank + 1}"><s>${esc(put(g.blank))}</s> <b>${esc(g.k)}</b></span>`)
    : `<span class="blank ${g.blank === cb ? 'cur' : ''} ${fill[g.blank] >= 0 ? 'full' : ''}" data-b="${g.blank}" data-n="${g.blank + 1}" data-a="${esc(g.k)}">${fill[g.blank] >= 0 ? esc(put(g.blank)) : '？'}</span>`).join('');
  const learn = () => {
    box.innerHTML = `<div class="lcard"><span class="tag">💎 知識碎片</span>${head}<div class="lb">${text(false)}</div></div>
      <div class="row c"><button class="btn" id="go">記住了！🌫️</button></div><p class="mute sm c">按下後，迷霧怪會偷走幾個關鍵字，看你能不能放回去</p>`;
    $('#go', box).onclick = () => { sfx.tap(); fog(); };
  };
  const fog = () => {
    const full = fill.every(f => f >= 0);
    box.innerHTML = (judged ? `<div class="lcard"><span class="tag">🔍 檢查結果：綠色是填對的，紅色是填錯的</span>` : `<div class="lcard fogged"><span class="tag">🌫️ 迷霧來襲！把關鍵字放回去</span>`) + `${head}<div class="lb">${text(true)}</div></div>` + (judged ? '' :
      `<div class="tiles">${tiles.map((t, k) => `<button class="tile2" data-k="${k}" ${fill.includes(k) ? 'disabled' : ''}>${esc(t.t)}</button>`).join('')}</div>
      <p class="mute sm c">點字卡放進發亮的空格；點已經填好的空格可以把字卡拿回來。全部填好再按「確定作答」，只有一次機會。</p>
      <div class="row c cfrow"><button class="btn" id="cf" ${full ? '' : 'disabled'}>${full ? '確定作答 ✔' : '先把空格填滿'}</button></div>`) + '<div id="rf" aria-live="polite"></div>';
  };
  const whyNot = t => {                          // 這張字卡為什麼不是這一格
    const j = blanks.indexOf(t);
    if (j >= 0) return `「${esc(t)}」是第 ${j + 1} 格的答案。`;
    if (c.b.includes('**' + t + '**')) return `「${esc(t)}」已經出現在這段文字裡了（看看粗體字）。`;
    const home = x.L.cards.find(o => o !== c && o.b.includes('**' + t + '**'));
    return home ? `「${esc(t)}」屬於〈${esc(home.t)}〉那一段，跟這句話無關。` : `「${esc(t)}」不屬於這一段。`;
  };
  const judge = () => {
    judged = true;
    const bad = blanks.map((a, k) => put(k) === a ? '' : `第 ${k + 1} 格你填了「${esc(put(k))}」：${whyNot(put(k))}這一格應該是「<b>${esc(a)}</b>」。`).filter(Boolean);
    bad.length ? sfx.no() : sfx.ok(); tally(x.u.id, !bad.length); fog();
    $('#rf', box).innerHTML = note(bad.length ? `<b class="no">✘ 有 ${bad.length} 格填錯了</b><br>${bad.join('<br>')}` : '<b class="ok">✔ 全部填對了！</b>每個關鍵字都回到正確的位置。', !bad.length);
    earn(x, 8, bad.length ? 3 : 6);
    nextBtn($('#rf', box), '收進圖鑑 →', bad.length > 0, () => done());
  };
  box.onclick = e => {
    if (judged) return;
    if (e.target.closest('#cf')) { if (fill.every(f => f >= 0)) judge(); return; }
    const bl = e.target.closest('.blank[data-b]');
    if (bl) { const k = +bl.dataset.b; fill[k] = -1; cb = k; sfx.tap(); return fog(); }
    const b = e.target.closest('.tile2'); if (!b || b.disabled) return;
    if (cb < 0 || fill[cb] >= 0) cb = fill.indexOf(-1); if (cb < 0) return;
    fill[cb] = +b.dataset.k; sfx.tap();
    const nx = fill.findIndex((f, k) => f < 0 && k > cb); cb = nx >= 0 ? nx : fill.indexOf(-1);
    fog();
  };
  learn();
}
function stepQuick(box, x, done, c) {            // 關鍵字太少的卡片：直接用一題快問（只有一次機會）
  const head = `<div class="lcard"><span class="tag">💎 知識碎片</span><div class="le">${c.e || '📘'}</div><h2>${esc(c.t)}</h2><div class="lb">${md(c.b)}</div></div>`;
  if (!c.chk) { box.innerHTML = head + '<div class="row c"><button class="btn" id="go">收進圖鑑 →</button></div>'; $('#go', box).onclick = () => { earn(x, 8, 6); done(); }; return; }
  const q = chkQ(c), opts = shuffle([q.right, ...q.wrongs]); let pick = -1;
  (x.seen = x.seen || []).push(q);                 // 記下來：Boss 戰會把相同的題目排到最後
  box.innerHTML = head + `<div class="chk"><div class="chkt">⚡ 快速確認：選好後按「確定作答」，只有一次機會</div><div class="qq">${esc(q.q)}</div>${optsHTML(opts, 'ABC')}${CONFIRM}<div id="qf" aria-live="polite"></div></div>`;
  box.onclick = e => {
    const b = e.target.closest('.opt');
    if (b && !b.disabled) { pick = +b.dataset.i; return pickOpt(box, b); }
    if (!e.target.closest('#cf') || pick < 0) return;
    const ok = opts[pick] === q.right, rq = x.u.all.find(o => sameQ(o, q)); revealOpts(box, q, opts, pick); ok ? sfx.ok() : sfx.no();
    if (rq) record(rq, ok, opts[pick]);                        // 答錯也會記進錯題本
    $('#qf', box).innerHTML = note(ok ? '<b class="ok">✔ 答對了！</b>每個選項為什麼對、為什麼錯，都寫在選項下面。'
      : `<b class="no">✘ 這題沒答對，沒關係</b>　正確答案是「<b>${esc(q.right)}</b>」。看看選項下面的說明，弄懂為什麼。`, ok) + refHTML({uid: x.u.id});
    nextBtn($('#qf', box), '收進圖鑑 →', !ok, () => { earn(x, 8, ok ? 6 : 3); done(); });
  };
}

/* --- 步驟：掃描（點光點收集資料 → 辨識測試：選好再按「確定作答」） --- */
function stepScan(box, x, done, c) {
  const items = c.flip, seen = new Set(); let phase = 0, tests = [], ti = 0, miss = 0, lastInfo = '', pick = -1, judged = false;
  const order = shuffle(items.map((_, i) => i));
  const draw = () => {
    const q = phase === 1 ? items[tests[ti]] : null, ans = tests[ti];
    box.innerHTML = `<div class="lcard"><span class="tag">📡 掃描任務</span><div class="le">${c.e || '📡'}</div><h2>${esc(c.t)}</h2><div class="lb">${md(c.b)}</div></div>
      <div class="scan"><div class="scanh">${phase === 0 ? `點擊每個訊號源，收集資料（${seen.size} / ${items.length}）` : `🔎 辨識測試 ${ti + 1} / ${tests.length}：下面這段資料屬於哪一個訊號源？選好再按「確定作答」`}</div>
      ${q ? `<div class="sinfo ask">${md(q[1])}</div>` : ''}
      <div class="orbs">${order.map((i, k) => `<button class="orb2 ${phase === 0 && seen.has(i) ? 'seen' : ''} ${phase === 1 && !judged && i === pick ? 'sel' : ''} ${judged ? (i === ans ? 'right' : i === pick ? 'wrong' : 'dim') : ''}" data-i="${i}" ${judged ? 'disabled' : ''} style="--d:${-k * 0.7}s">${md(items[i][0])}</button>`).join('')}</div>
      ${phase === 0 ? `<div class="sinfo">${lastInfo || '👆 點上面發亮的訊號源'}</div>` : ''}
      ${phase === 0 && seen.size === items.length ? '<div class="row c"><button class="btn pulse" id="go">資料收集完成，開始辨識 🔎</button></div>' : ''}
      ${phase === 1 && !judged ? `<div class="row c cfrow"><button class="btn" id="cf" ${pick < 0 ? 'disabled' : ''}>${pick < 0 ? '先選一個訊號源' : '確定作答 ✔'}</button></div>` : ''}
      <div id="sf" aria-live="polite"></div></div>`;
    const go = $('#go', box); if (go) go.onclick = () => { phase = 1; tests = shuffle(items.map((_, i) => i)).slice(0, Math.min(3, items.length)); ti = 0; pick = -1; sfx.tap(); draw(); };
  };
  box.onclick = e => {
    if (phase === 1 && !judged && e.target.closest('#cf')) {
      if (pick < 0) return;
      judged = true; const ans = tests[ti], ok = pick === ans; if (!ok) miss++; ok ? sfx.ok() : sfx.no(); tally(x.u.id, ok); draw();
      $('#sf', box).innerHTML = note(ok ? `<b class="ok">✔ 答對了！</b>這段資料說的就是「${md(items[ans][0])}」。`
        : `<b class="no">✘ 不是「${md(items[pick][0])}」。</b>它的資料是：${md(items[pick][1])}<br>這段資料說的是「<b>${md(items[ans][0])}</b>」（綠色那個）。`, ok);
      const last = ti + 1 >= tests.length;
      return nextBtn($('#sf', box), last ? '完成辨識 →' : '下一題 →', !ok, () => { if (last) { earn(x, 8, miss ? 3 : 6); return done(); } ti++; pick = -1; judged = false; draw(); });
    }
    const b = e.target.closest('.orb2'); if (!b || b.disabled) return; const i = +b.dataset.i;
    if (phase === 0) { seen.add(i); sfx.tap(); lastInfo = `<b>${md(items[i][0])}</b><br>${md(items[i][1])}`; return draw(); }
    if (judged) return;
    pick = i; sfx.tap(); $$('.orb2', box).forEach(o => o.classList.toggle('sel', o === b));
    const cf = $('#cf', box); if (cf) { cf.disabled = false; cf.textContent = '確定作答 ✔'; }
  };
  draw();
}

/* --- 步驟：試煉（多回合街機關卡） ---
   依遊戲種類和科目排 3 個回合（RH：數學「計算競速」、英語「單字配對」、歷史「時間軸」），失誤的項目再加最多 2 個「再挑戰回合」，共 3～5 回合。
   每次判定都計分：答對連擊 +1，分數 ×倍率（每連續答對 3 次 +0.5，最多 ×3；英語每 2 次），連擊跨回合累積；答錯連擊歸零（排列題照排對的位置給基本分）。
   分數條以「全部答對、不算加分」為滿分：★ 25%、★★ 50%、★★★ 80%。最高分存在 p.best['g' + 單元 id]。
   章節紀錄（tally）只算每個項目第一次出現的回合；重複出現、再挑戰的回合不再記，章節答對率和精熟判定不會被灌水。 */
const RH = {
  math: {name: '⏱ 計算競速', tip: '越快答對分數越高；隕石落得比較快，越早擊碎加分越多！', fall: 5200, speed: 2, race: true},
  english: {name: '🔤 單字配對', tip: '每連續答對 2 次，分數倍率就提高！分類正確時會組成「單字 ⟷ 類別」的配對。', step: 2, pair: true},
  history: {name: '🕰️ 時間軸', tip: '先把每件事放上時間軸，再連成星座，最後快問快答！', time: true},
};
const rhOf = sid => ({name: '🎮 星際試煉', tip: '連續答對，分數倍率會越來越高！', fall: 8000, speed: 1, step: 3, ...(RH[sid] || {})});
const mulOf = (c, step) => Math.min(3, 1 + 0.5 * Math.floor(c / step));      // 連擊倍率
const plain = t => String(t).replace(/\*\*/g, '');
const reflow = (el, cls) => { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
const miss$ = (box, k) => { if (box.__miss) box.__miss(k); };                // 記下失誤的項目（給「再挑戰回合」）
const bonus$ = (box, n, t) => { if (box.__bonus && n > 0) box.__bonus(n, t); };
function trialPlan(u, g, rh) {
  const all = n => shuffle([...Array(n).keys()]), nm = k => GK[k].ic + ' ' + GK[k].name;
  if (g.type === 'sort') { const ix = all(g.items.length), h = Math.ceil(ix.length / 2);
    return [{k: 'meteor', t: '☄️ 第一波隕石', idx: ix.slice(0, h), count: true}, {k: 'meteor', t: '☄️ 第二波隕石', idx: ix.slice(h), count: true}, {k: 'meteor', t: '🌠 隕石雨', idx: all(g.items.length), fast: true}]; }
  const k = gameKind(u, g), quick = {k: 'quick', t: nm('quick'), keys: all((g.pairs || g.items).length).slice(0, 4)};
  if (g.type === 'order') return rh.time ? [{k: 'timeline', t: nm('timeline'), count: true}, {k, t: nm(k)}, quick] : [{k, t: nm(k), count: true}, {k: 'timeline', t: nm('timeline')}, quick];
  const k2 = k === 'link' ? 'bubbles' : 'link';
  return [{k, t: nm(k), count: true}, {k: k2, t: nm(k2)}, quick];
}
const unitsOf = (r, g) => r.k === 'meteor' ? r.idx.map(() => 1) : r.k === 'memory' || r.k === 'bubbles' ? g.pairs.map(() => 1) : r.k === 'link' ? [g.pairs.length]
  : r.k === 'stars' || r.k === 'sentence' ? [g.items.length] : r.k === 'timeline' ? g.items.slice(1).map(() => 1) : r.keys.map(() => 1);   // 每次判定值幾分（排列題一次判定 n 個位置）
function perfectOf(plan, g, step) { let c = 0, s = 0; plan.forEach(r => unitsOf(r, g).forEach(n => { c++; s += 100 * mulOf(c, step) * n; })); return Math.round(s); }
const BRIEF = {meteor: (r, g) => `${r.idx.length} 顆隕石${r.fast ? '，而且落得更快！' : ''}`, memory: (r, g) => `${g.pairs.length} 個目標`, bubbles: (r, g) => `${g.pairs.length} 個目標`, link: (r, g) => `${g.pairs.length} 組配對`,
  stars: (r, g) => `${g.items.length} 顆星星排順序`, sentence: (r, g) => `${g.items.length} 個字詞排成句子`, timeline: (r, g) => `${g.items.length - 1} 張卡片放上時間軸`, quick: r => `${r.keys.length} 題`};
const briefOf = (r, g) => BRIEF[r.k](r, g);
function stepGame(box, x, done) {
  const g = x.L.game, rh = rhOf(x.u.sid), plan = trialPlan(x.u, g, rh), main = plan.length, full = perfectOf(plan, g, rh.step), bk = 'g' + x.u.id, best0 = P().best[bk] || 0;
  const T = {ri: 0, combo: 0, maxCombo: 0, score: 0, miss: 0, right: 0, n: 0, main: new Set(), cur: new Set(), re: 0};
  const STAR = [25, 50, 80];
  if (window.__fast) window.__GK = GK;
  box.innerHTML = `<div class="gm"><div class="gmt">🎮 星際試煉<small>${esc(g.title || '')}${RH[x.u.sid] ? '・' + esc(rh.name) : ''}</small></div>
    <div class="ghud" id="ghud"><span class="grd" id="grd"></span><span class="gcb" id="gcb"></span><span class="gsc"><b id="gsc">0</b> 分</span>
      <div class="gsb" id="gsb" role="progressbar" aria-label="分數條（滿格＝全部答對）" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i>${STAR.map((v, k) => `<em style="left:${v}%">${'★'.repeat(k + 1)}</em>`).join('')}</div></div>
    <div id="gr"></div></div>`;
  const Q = s => $(s, box), pc = () => Math.min(100, Math.round(T.score / full * 100));
  const hud = up => {
    const r = plan[T.ri] || {}, m = mulOf(T.combo, rh.step), c = Q('#gcb'), sb = Q('#gsb'), v = pc();
    Q('#grd').textContent = r.re ? `第 ${T.ri + 1} 回合・🔁 再挑戰` : `第 ${T.ri + 1} / ${main} 回合`;
    c.textContent = `🔥 連擊 ${T.combo}・分數 ×${m}`; c.classList.toggle('hot', m > 1); if (up) reflow(c, 'up');
    Q('#gsc').textContent = T.score; $('i', sb).style.width = v + '%'; sb.setAttribute('aria-valuenow', v);
    $$('em', sb).forEach((e, k) => e.classList.toggle('on', v >= STAR[k]));
  };
  const pop = t => { const d = document.createElement('span'); d.className = 'gpop'; d.textContent = t; Q('#ghud').appendChild(d); setTimeout(() => d.remove(), 1100); };
  const add = (n, t) => { T.score += n; pop(t); };
  const tal = r => (ok, part) => {                 // 每次判定：記分、連擊（第一次出現的回合才記進章節紀錄）
    if (r.count) tally(x.u.id, ok);
    T.n++;
    if (ok) { T.right++; T.combo++; T.maxCombo = Math.max(T.maxCombo, T.combo); const m = mulOf(T.combo, rh.step), pts = Math.round(100 * m * (part ? part[1] : 1));
      add(pts, `+${pts}${m > 1 ? `（×${m}）` : ''}`); hud(m > mulOf(T.combo - 1, rh.step)); }
    else { T.miss++; T.combo = 0; const pts = part ? 100 * part[0] : 0; if (pts) add(pts, `+${pts}（排對 ${part[0]} 個）`); hud(); }
  };
  const intro = () => {                            // 回合開場：回合名稱、這回合有幾題、按「開始」才計時
    const r = plan[T.ri];
    Q('#gr').innerHTML = `<div class="ground pop"><div class="grn">${r.re ? '🔁 再挑戰回合' : `第 ${T.ri + 1} 回合`}</div><h2>${esc(r.t)}</h2>
      <p>${esc(r.re ? `剛才失誤的 ${r.keys.length} 題再挑戰一次，答對可以把分數追回來！` : briefOf(r, g))}</p>
      ${T.ri === 0 ? `<p class="grh">${esc(rh.name)}：${esc(rh.tip)}</p>` : ''}${T.combo > 1 ? `<p class="mute sm">🔥 連擊 ${T.combo} 會接著算！</p>` : ''}
      <div class="row c"><button class="btn pulse" id="rgo">${T.ri === 0 ? '開始試煉 ▶' : '開始 ▶'}</button></div></div>`;
    Q('#rgo').onclick = start; hud();
  };
  const start = () => {
    const r = plan[T.ri]; T.cur = new Set(); sfx.tap();
    Q('#gr').innerHTML = `<p class="mute gask">${esc(GK[r.k].ask(g, r))}</p><div id="gb"></div>`;
    const gb = Q('#gb'); gb.__tal = tal(r); gb.__rh = rh;
    gb.__miss = k => { T.cur.add(k); if (!r.re) T.main.add(k); };
    gb.__bonus = (n, t) => { add(n, `${t} +${n}`); hud(); };
    GK[r.k].run(gb, g, next, r);
  };
  const next = () => {
    const r = plan[T.ri];
    if (T.ri + 1 >= plan.length) {                 // 主要回合結束：失誤的項目做「再挑戰回合」（最多 2 回合，每回合最多 4 題）
      const keys = [...(r.re ? T.cur : T.main)];
      if (!keys.length || T.re >= 2) return result();
      T.re++; plan.push({k: 'quick', t: '🔁 再挑戰回合', keys: shuffle(keys).slice(0, 4), re: true});
    }
    T.ri++; window.scrollTo(0, 0); intro();
  };
  const result = () => {
    const v = T.score / full, stars = v >= STAR[2] / 100 ? 3 : v >= STAR[1] / 100 ? 2 : v >= STAR[0] / 100 ? 1 : 0, perfect = !T.miss, p = P(), rec = T.score > best0;
    if (rec) p.best[bk] = T.score;
    earn(x, 15 + 5 * plan.length, 10 + 5 * stars); bump('game'); sfx.win(); if (perfect) confetti();
    box.innerHTML = `<div class="panel result"><div class="big">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div><h1>${perfect ? '完美過關，零失誤！' : stars === 3 ? '試煉大成功！' : '試煉通過！'}</h1>
      <p class="tsc"><b>${T.score}</b> 分　${rec ? (best0 ? `🏆 新紀錄！（之前 ${best0} 分）` : '🏆 第一次的紀錄！') : `最高紀錄 ${best0} 分`}</p>
      <p>${plan.length} 回合・答對 ${T.right} / ${T.n}・最高連擊 ${T.maxCombo}・失誤 ${T.miss}</p>
      ${g.recap ? `<div class="exp good">🧠 記起來：${md(g.recap)}</div>` : ''}<div class="row c" style="margin-top:14px"><button class="btn pulse" id="go">繼續 →</button></div></div>`;
    $('#go', box).onclick = () => { document.onkeydown = null; done({miss: T.miss, score: T.score, stars}); };
  };
  document.onkeydown = e => {                      // 鍵盤：Enter＝確定／下一步，1～9 選類別或選項；隕石充能後空白鍵擊碎
    if (e.target && e.target.closest && e.target.closest('input,textarea,select')) return;
    const gb = Q('#gb'); if (gb && gb.__key && gb.__key(e)) return;
    if (e.key === 'Enter') { if (e.target && e.target.tagName === 'BUTTON') return;
      const b = [Q('#cf'), Q('#nx'), Q('#rgo'), Q('#go')].find(b => b && !b.disabled && !b.closest('[hidden]')); if (b) { e.preventDefault(); b.click(); } return; }
    const k = '123456789'.indexOf(e.key); if (k < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    const b = $$('#gb .bk:not([disabled]), #gb .opt:not([disabled]), #gb .bb:not([disabled]), #gb .mc:not([disabled])', box)[k]; if (b) b.click();
  };
  intro();
}
function quickQs(g, keys) {                       // 快問快答：用小遊戲的資料出四選一，每個錯誤選項都寫出原因
  const mk = (key, q, right, cands, exp) => { const seen = new Set([right]), w = [];
    shuffle(cands).forEach(c => { if (w.length < 3 && c.t && !seen.has(c.t)) { seen.add(c.t); w.push(c); } });
    return {key, q, right, wrongs: w.map(c => c.t), whys: w.map(c => c.why), exp}; };
  if (g.type === 'match') return keys.map(i => { const P2 = g.pairs.map(p => p.map(plain)), [a, b] = P2[i], rest = P2.filter((_, j) => j !== i);
    return Math.random() < 0.5 ? mk(i, `「${a}」配哪一個？`, b, rest.map(p => ({t: p[1], why: `這是「${p[0]}」的說明。`})), `「${a}」── ${b}`)
      : mk(i, `「${b}」說的是哪一個？`, a, rest.map(p => ({t: p[0], why: `「${p[0]}」說的是：${p[1]}`})), `「${a}」── ${b}`); });
  if (g.type === 'sort') return keys.map(i => { const it = g.items[i], t = plain(it[0]), B = g.buckets.map(plain);
    const ex = k => (g.items.find(o => o[1] === k) || [])[0];
    return mk(i, `「${t}」屬於哪一類？`, B[it[1]], B.map((b, k) => ({t: b, k})).filter(c => c.k !== it[1]).map(c => ({t: c.t, why: ex(c.k) ? `「${c.t}」的例子是「${plain(ex(c.k))}」；「${t}」不屬於這一類。` : `「${t}」不屬於「${c.t}」。`})),
      `「${t}」屬於「${B[it[1]]}」。`); });
  const I = g.items.map(plain), dup = t => I.filter(o => o === t).length > 1;
  return keys.map(j => mk(j, j === 0 ? '排在最前面（第 1 個）的是哪一個？' : dup(I[j - 1]) ? `第 ${j + 1} 個是哪一個？` : `排在「${I[j - 1]}」後面的是哪一個？`, I[j],
    I.map((t, k) => ({t, k})).filter(c => c.k !== j && c.k !== j - 1).map(c => ({t: c.t, why: `「${c.t}」排在第 ${c.k + 1} 個。`})), `第 ${j + 1} 個是「${I[j]}」。正確順序：${I.join(' → ')}`));
}
function gQuick(box, g, fin, r = {}) {
  const qs = quickQs(g, r.keys || []), rh = box.__rh || {}; let i = 0, miss = 0, t0 = 0, cur = null;
  const draw = () => {
    const q = qs[i]; cur = {q, opts: shuffle([q.right, ...q.wrongs]), pick: -1, done: false};
    box.innerHTML = `<div class="gq"><p class="mute sm c">第 ${i + 1} / ${qs.length} 題${rh.race ? '・⏱ 越快答對加分越多' : ''}</p>${g.type === 'order' && g.ask ? `<p class="mute sm c">排序規則：${esc(g.ask)}</p>` : ''}
      <div class="qbox">${esc(q.q)}</div>${optsHTML(cur.opts)}${CONFIRM}<div id="gf" aria-live="polite"></div></div>`;
    $('.gq', box).__right = q.right; t0 = performance.now();      // __right：給自動測試用
  };
  box.onclick = e => {
    if (!cur || cur.done) return;
    if (e.target.closest('#cf')) {
      if (cur.pick < 0) return; cur.done = true;
      const q = cur.q, ok = cur.opts[cur.pick] === q.right; revealOpts(box, q, cur.opts, cur.pick);
      if (!ok) { miss++; miss$(box, q.key); }
      ok ? sfx.ok() : sfx.no();
      gsay(box, ok ? `<b class="ok">✔ 答對了！</b>${md(q.exp)}` : `<b class="no">✘ 答錯了。</b>正確答案是「<b>${esc(q.right)}</b>」：${md(q.exp)}<br><span class="sm">每個選項為什麼錯，都寫在選項下面。</span>`, ok);
      if (ok && rh.race) bonus$(box, Math.max(0, Math.round(50 * (1 - Math.max(0, (performance.now() - t0) / 1000 - 2) / 8))), '⏱ 速度加分');
      return nextBtn($('#gf', box), i + 1 < qs.length ? '下一題 →' : '完成這回合 →', !ok, () => { if (++i >= qs.length) return fin(miss); draw(); });
    }
    const b = e.target.closest('.opt'); if (!b || b.disabled) return; cur.pick = +b.dataset.i; pickOpt(box, b);
  };
  draw();
}
function gTimeline(box, g, fin) {                  // 時間軸：先放好一張當起點，其他卡片一張一張插進正確的位置（每張一次機會）
  const I = g.items, n = I.length, words = isWords(g), order = shuffle([...Array(n).keys()]), placed = [order.shift()];
  let cur = order.shift(), gap = -1, judged = false, miss = 0, fresh = -1;
  const seq = () => placed.slice().sort((a, b) => a - b);
  const txt = arr => arr.map(k => I[k]).join('\u0001');
  const ins = (P2, at, k) => [...P2.slice(0, at), k, ...P2.slice(at)];
  const draw = () => {
    const P2 = seq(), ans = P2.filter(k => k < cur).length, okAt = at => txt(ins(P2, at, cur)) === txt(ins(P2, ans, cur));
    const gapB = at => `<button class="tlg ${judged ? (okAt(at) ? 'ok' : at === gap ? 'no' : '') : at === gap ? 'sel' : ''}" data-g="${at}" ${judged ? 'disabled' : ''} aria-label="放在第 ${at + 1} 個位置">${judged && okAt(at) ? '✔' : judged && at === gap ? '✘' : '＋'}</button>`;
    box.innerHTML = `<div class="tlc">${judged ? '這張卡片' : '把這張卡片放上時間軸'}：<b>${md(I[cur])}</b><small>（第 ${placed.length} / ${n - 1} 張）</small></div>` +
      `<div class="tl ${words ? 'words' : ''}">${gapB(0)}${P2.map((k, j) => `<div class="tli ${k === fresh ? 'new' : ''}">${md(I[k])}</div>${gapB(j + 1)}`).join('')}</div>` +
      (judged ? '' : `<div class="row c cfrow"><button class="btn" id="cf" ${gap < 0 ? 'disabled' : ''}>${gap < 0 ? '先點「＋」選位置' : '放在這裡 ✔'}</button></div>`) + '<div id="gf" aria-live="polite"></div>';
    const tl = $('.tl', box); tl.__ans = ans;      // __ans：正確的空格（給自動測試用）
    return {P2, ans, okAt};
  };
  const where = (P2, k) => { const a = P2.filter(o => o < k).pop(), b = P2.find(o => o > k);
    return a === undefined ? `排在最前面（「${md(I[b])}」之前）` : b === undefined ? `排在最後面（「${md(I[a])}」之後）` : `排在「${md(I[a])}」和「${md(I[b])}」之間`; };
  box.onclick = e => {
    if (judged) return;
    if (e.target.closest('#cf')) {
      if (gap < 0) return; judged = true;
      const {P2, okAt} = draw(), ok = okAt(gap);
      if (!ok) { miss++; miss$(box, cur); }
      ok ? sfx.ok() : sfx.no();
      gsay(box, ok ? `<b class="ok">✔ 放對了！</b>「${md(I[cur])}」${where(P2, cur)}。` : `<b class="no">✘ 放錯位置了。</b>「${md(I[cur])}」應該${where(P2, cur)}（完整順序的第 ${cur + 1} 個），綠色的「✔」才是正確位置。`, ok);
      return nextBtn($('#gf', box), order.length ? '下一張 →' : '完成這回合 →', !ok, () => {
        placed.push(cur); fresh = cur; gap = -1; judged = false;
        if (!order.length) return fin(miss);
        cur = order.shift(); draw();
      });
    }
    const b = e.target.closest('.tlg'); if (!b || b.disabled) return;
    gap = +b.dataset.g; sfx.tap(); draw();
  };
  draw();
}
function gMemory(box, g, fin) {                  // 記憶翻牌：先記住說明牌的位置，蓋牌後依照題目找出對的那一張
  const cards = shuffle(g.pairs.map((p, i) => ({i, t: p[1]}))), order = shuffle(g.pairs.map((_, i) => i)), solved = new Set();
  let phase = 0, qi = 0, pick = -1, judged = false, miss = 0;
  const draw = () => {
    const want = order[qi];
    box.innerHTML = (phase === 0 ? '<p class="mute c">先記住每張說明牌的位置，記好了就按「蓋牌」。</p>' : `<div class="btarget">🎯 找出「<b>${md(g.pairs[want][0])}</b>」的說明牌 <small>（${qi + 1} / ${order.length}）</small></div>`) +
      `<div class="mem">${cards.map((c, k) => { const up = phase === 0 || solved.has(c.i) || (judged && (k === pick || c.i === want));
        const cls = !up ? (k === pick ? 'sel' : '') : 'on' + (solved.has(c.i) || (judged && c.i === want) ? ' ok' : '') + (judged && k === pick && c.i !== want ? ' no' : '');
        return `<button class="mc ${cls}" data-k="${k}" ${up || judged ? 'disabled' : ''}><span class="mf">✦</span><span class="mb">${md(c.t)}</span></button>`; }).join('')}</div>` +
      (phase === 0 ? '<div class="row c"><button class="btn pulse" id="cover">記好了，蓋牌！🃏</button></div>' : judged ? '' : `<div class="row c cfrow"><button class="btn" id="cf" ${pick < 0 ? 'disabled' : ''}>${pick < 0 ? '先選一張牌' : '翻開它 ✔'}</button></div>`) +
      `<div id="gf" aria-live="polite"></div><p class="mute sm" id="gi">失誤 ${miss}</p>`;
  };
  box.onclick = e => {
    if (e.target.closest('#cover')) { phase = 1; sfx.tap(); return draw(); }
    if (phase === 0 || judged) return;
    if (e.target.closest('#cf')) {
      if (pick < 0) return;
      judged = true; const want = order[qi], c = cards[pick], ok = c.i === want; if (!ok) { miss++; miss$(box, want); }
      ok ? sfx.ok() : sfx.no(); draw();
      gsay(box, ok ? `<b class="ok">✔ 找到了！</b>「${md(g.pairs[want][0])}」── ${md(g.pairs[want][1])}`
        : `<b class="no">✘ 翻錯了。</b>這張是「${md(c.t)}」，那是「${md(g.pairs[c.i][0])}」的說明。<br>「${md(g.pairs[want][0])}」的說明是綠色那張：${md(g.pairs[want][1])}`, ok);
      return nextBtn($('#gf', box), qi + 1 < order.length ? '下一張 →' : '完成這回合 →', !ok, () => { solved.add(want); qi++; pick = -1; judged = false; if (qi >= order.length) return fin(miss); draw(); });
    }
    const b = e.target.closest('.mc'); if (!b || b.disabled) return;
    pick = +b.dataset.k; sfx.tap(); $$('.mc', box).forEach(o => o.classList.toggle('sel', o === b));
    const cf = $('#cf', box); if (cf) { cf.disabled = false; cf.textContent = '翻開它 ✔'; }
  };
  draw();
}
function gBubbles(box, g, fin) {
  const order = shuffle(g.pairs.map((_, i) => i)), bubbles = shuffle(g.pairs.map((p, i) => ({i, t: p[1]}))), gone = new Set();
  let qi = 0, miss = 0, pick = -1, judged = false;
  const draw = () => {
    const want = order[qi];
    box.innerHTML = `<div class="btarget">🎯 <b>${md(g.pairs[want][0])}</b> <small>（${qi + 1} / ${order.length}）</small></div><div class="arena">${bubbles.map((b, k) => gone.has(b.i) ? '' :
      `<button class="bb ${!judged && k === pick ? 'sel' : ''} ${judged ? (b.i === want ? 'right' : k === pick ? 'wrong' : '') : ''}" data-k="${k}" ${judged ? 'disabled' : ''} style="--t:${4 + k % 3}s;--d:${-k * 1.1}s">${md(b.t)}</button>`).join('')}</div>` +
      (judged ? '' : `<div class="row c cfrow"><button class="btn" id="cf" ${pick < 0 ? 'disabled' : ''}>${pick < 0 ? '先瞄準一顆泡泡' : '發射 ✔'}</button></div>`) +
      `<div id="gf" aria-live="polite"></div><p class="mute sm" id="gi">失誤 ${miss}</p>`;
  };
  box.onclick = e => {
    if (judged) return;
    if (e.target.closest('#cf')) {
      if (pick < 0) return;
      judged = true; const want = order[qi], p = bubbles[pick].i, ok = p === want; if (!ok) { miss++; miss$(box, want); }
      ok ? sfx.zap() : sfx.no(); draw();
      gsay(box, ok ? `<b class="ok">✔ 命中！</b>「${md(g.pairs[want][0])}」── ${md(g.pairs[want][1])}`
        : `<b class="no">✘ 打錯泡泡了。</b>這顆泡泡說的是「${md(g.pairs[p][0])}」，不是「${md(g.pairs[want][0])}」。<br>「${md(g.pairs[want][0])}」是綠色那顆：${md(g.pairs[want][1])}`, ok);
      return nextBtn($('#gf', box), qi + 1 < order.length ? '下一個目標 →' : '完成這回合 →', !ok, () => { gone.add(want); qi++; pick = -1; judged = false; if (qi >= order.length) return fin(miss); draw(); });
    }
    const b = e.target.closest('.bb'); if (!b || b.disabled) return;
    pick = +b.dataset.k; sfx.tap(); $$('.bb', box).forEach(o => o.classList.toggle('sel', o === b));
    const cf = $('#cf', box); if (cf) { cf.disabled = false; cf.textContent = '發射 ✔'; }
  };
  draw();
}
/* 隕石攔截：選隕石上的東西屬於哪一類，按「確定分類」。分對了就充能，點隕石（或按空白鍵）擊碎它，落地前越早擊碎加分越多（數學加倍）；
   沒點也會在落地時自動擊碎，不扣分。分錯隕石就撞毀，顯示正確的類別。減少動態、自動測試時隕石不落下，分對直接擊碎。 */
function gMeteor(box, g, fin, r = {}) {
  const rh = box.__rh || {}, act = actOK(), idx = r.idx || shuffle(g.items.map((_, k) => k)), B = k => md(g.buckets[k]);
  const fall = Math.round((rh.fall || 8000) * (r.fast ? 0.7 : 1));
  let i = 0, miss = 0, pick = -1, judged = false, armed = false, t0 = 0, tok = 0;
  box.innerHTML = `<div class="sky" id="sky"></div><div class="bks n${g.buckets.length}">${g.buckets.map((b, k) => `<button class="bk" data-k="${k}"><small class="bkn">${k + 1}</small>${md(b)}</button>`).join('')}</div>
    <div class="row c cfrow"><button class="btn" id="cf" disabled>先選一個類別</button></div><div id="gf" aria-live="polite"></div><p class="mute sm" id="gi"></p>`;
  const sky = $('#sky', box), cf = $('#cf', box);
  const info = () => { $('#gi', box).textContent = `第 ${i + 1} / ${idx.length} 顆　失誤 ${miss}`; };
  const prog = () => act ? Math.min(1, (performance.now() - t0) / fall) : 1;     // 隕石落下的進度：0 剛出現、1 落地
  const freeze = m => { m.style.top = getComputedStyle(m).top; m.classList.add('stop'); };
  const after = () => nextBtn($('#gf', box), i + 1 < idx.length ? '下一顆 →' : '完成這回合 →', false, () => { if (++i >= idx.length) return fin(miss); spawn(); });
  const smash = au => {                            // 擊碎：光束＋爆炸；越早擊碎加分越多（落地自動擊碎不加分）
    if (!armed) return; armed = false; tok++;
    const m = $('#met', sky), y = prog(), it = g.items[idx[i]];
    if (m) { if (act) { freeze(m); const lz = document.createElement('i'); lz.className = 'lz'; lz.style.height = Math.max(8, 100 - parseFloat(m.style.top) / sky.clientHeight * 100) + '%'; sky.appendChild(lz); } m.classList.remove('armed'); m.classList.add('boom'); m.disabled = true; }
    if (rh.pair) { const pp = document.createElement('span'); pp.className = 'pp'; pp.innerHTML = `${md(it[0])} ⟷ ${B(it[1])}`; sky.appendChild(pp); }
    sfx.zap();
    if (act && !au) bonus$(box, Math.round(50 * (rh.speed || 1) * (1 - y)), '☄️ 提早擊碎');
    if (au && act) { const f = $('#gf .exp', box); if (f) f.insertAdjacentHTML('beforeend', '<br><span class="sm">⌛ 隕石落地前自動擊碎了（沒有提早擊碎加分）。</span>'); }
    after();
  };
  const spawn = () => {
    pick = -1; judged = false; armed = false; tok++; gsay(box, '');
    $$('.bk', box).forEach(b => { b.classList.remove('sel', 'good', 'no'); b.disabled = false; });
    cf.disabled = true; cf.textContent = '先選一個類別'; cf.parentNode.hidden = false;
    const it = g.items[idx[i]];
    sky.innerHTML = `<button class="met${act ? '' : ' still'}" id="met" style="--fall:${fall}ms" aria-label="隕石：${esc(plain(it[0]))}"><i>☄️</i><span>${md(it[0])}</span></button>`;
    const m = $('#met', sky); t0 = performance.now();
    m.addEventListener('animationend', e => { if (e.target === m && e.animationName === 'fall2' && !judged) m.classList.add('wait'); });   // 落到底就停住等你作答，不會自動跳過
    info();
  };
  box.__key = e => { if (e.key === ' ' && armed) { e.preventDefault(); if (!e.repeat) smash(false); return true; } return false; };
  sky.onpointerdown = e => { if (!e.target.closest('#met')) return; if (armed) { e.preventDefault(); smash(false); } else if (!judged) toast('先選類別、按「確定分類」充能，才能擊碎隕石！'); };
  box.onclick = e => {
    if (e.target.closest('#met')) { if (armed) smash(false); return; }   // 鍵盤 Enter／空白鍵按在隕石上
    if (judged) return;
    const b = e.target.closest('.bk');
    if (b) { pick = +b.dataset.k; sfx.tap(); $$('.bk', box).forEach(o => o.classList.toggle('sel', o === b)); cf.disabled = false; cf.textContent = '確定分類 ✔'; return; }
    if (!e.target.closest('#cf') || pick < 0) return;
    judged = true; const it = g.items[idx[i]], ok = pick === it[1], m = $('#met', sky);
    $$('.bk', box).forEach(o => { o.disabled = true; o.classList.remove('sel'); });
    $(`.bk[data-k="${it[1]}"]`, box).classList.add('good'); cf.parentNode.hidden = true;
    if (!ok) {
      miss++; miss$(box, idx[i]); sfx.no(); $(`.bk[data-k="${pick}"]`, box).classList.add('no');
      if (m) { if (act) freeze(m); m.classList.remove('wait'); m.classList.add('crash'); m.disabled = true; }
      info();
      gsay(box, `<b class="no">✘ 分錯類了，隕石撞上來了！</b>「${md(it[0])}」屬於「${B(it[1])}」（綠色那個），不是「${B(pick)}」。`, false);
      return nextBtn($('#gf', box), i + 1 < idx.length ? '下一顆 →' : '完成這回合 →', true, () => { if (++i >= idx.length) return fin(miss); spawn(); });
    }
    info(); armed = true;
    if (!act) { gsay(box, `<b class="ok">✔ 擊碎！</b>「${md(it[0])}」屬於「${B(it[1])}」。`, true); return smash(true); }
    if (m) { m.classList.remove('wait'); m.classList.add('armed'); m.setAttribute('aria-label', '擊碎隕石'); }
    gsay(box, `<b class="ok">✔ 分類正確！</b>「${md(it[0])}」屬於「${B(it[1])}」。<br>⚡ 充能完成：<b>點隕石（或按空白鍵）擊碎它</b>，越早擊碎加分越多！`, true);
    const my = ++tok; later(() => { if (my === tok) smash(true); }, Math.max(0, fall - (performance.now() - t0)) + 1200);   // 落地還沒擊碎：自動擊碎
  };
  spawn();
}
function gStars(box, g, fin) {
  const want = g.items, n = want.length, cols = n <= 4 ? 2 : 3, rows = Math.ceil(n / cols), slot = shuffle([...Array(n).keys()]);
  let seq = [], judged = false;
  const lines = ord => {                          // 依照順序把星星連起來
    const wrap = $('.cons', box), cl = $('.cl', box); if (!wrap || ord.length < 2) return; const w = wrap.getBoundingClientRect();
    const pt = k => { const r = $(`.st2[data-k="${k}"]`, box).getBoundingClientRect(); return [r.left - w.left + r.width / 2, r.top - w.top + 16]; };
    cl.innerHTML = ord.slice(1).map((k, j) => { const a = pt(ord[j]), b = pt(k); return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`; }).join('');
  };
  const draw = () => {
    box.innerHTML = `<div class="cons" style="height:${rows * 108 + 40}px"><svg class="cl"></svg>${want.map((t, k) => { const r = Math.floor(slot[k] / cols), c = slot[k] % cols, at = seq.indexOf(k);
      const cls = judged ? (seq[k] === k ? 'on' : 'on no') : at >= 0 ? 'on' : '';
      return `<button class="st2 ${cls}" data-k="${k}" ${judged ? 'disabled' : ''} style="left:${(c + 0.5) / cols * 100}%;top:${r * 108 + 8 + (c % 2 ? 24 : 0)}px"><i>${judged ? k + 1 : at >= 0 ? at + 1 : '✦'}</i><span>${md(t)}</span>${judged && seq[k] !== k ? `<em>你排第 ${at + 1}</em>` : ''}</button>`; }).join('')}</div>` +
      (judged ? '' : `<p class="mute sm c">依照順序點星星；點最後一顆可以取消。全部排好再按「確定作答」。</p><div class="row c cfrow"><button class="btn" id="cf" ${seq.length === n ? '' : 'disabled'}>${seq.length === n ? '確定作答 ✔' : `還有 ${n - seq.length} 顆`}</button></div>`) +
      '<div id="gf" aria-live="polite"></div>';
    lines(judged ? want.map((_, k) => k) : seq);
  };
  const judge = () => {
    judged = true; const badJ = want.map((_, j) => j).filter(j => seq[j] !== j), bad = badJ.map(j => `第 ${j + 1} 個應該是「${md(want[j])}」，你放了「${md(want[seq[j]])}」。`);
    badJ.forEach(j => miss$(box, j));
    bad.length ? sfx.no() : sfx.ok(); draw();
    gsay(box, bad.length ? `<b class="no">✘ 有 ${bad.length} 個位置排錯了</b><br>${bad.join('<br>')}<br>星座已經換成正確的順序。` : '<b class="ok">✔ 順序完全正確！</b>星座連起來了。', !bad.length, [n - bad.length, n]);
    nextBtn($('#gf', box), '完成這回合 →', bad.length > 0, () => fin(bad.length));
  };
  box.onclick = e => {
    if (judged) return;
    if (e.target.closest('#cf')) { if (seq.length === n) judge(); return; }
    const b = e.target.closest('.st2'); if (!b) return; const k = +b.dataset.k, at = seq.indexOf(k);
    if (at >= 0) { if (at === seq.length - 1) { seq.pop(); sfx.tap(); draw(); } return; }
    seq.push(k); sfx.tap(); draw();
  };
  draw();
}
function gSentence(box, g, fin) {
  const want = g.items, n = want.length, pool = shuffle(want.map(t => ({t}))); let seq = [], judged = false;
  const draw = () => {
    const allOk = judged && want.every((t, j) => pool[seq[j]].t === t);
    box.innerHTML = `<div class="sent">${want.map((t, j) => j < seq.length ? `<span class="w ${judged ? (pool[seq[j]].t === t ? 'on' : 'no') : 'full'}" ${judged ? '' : `data-j="${j}"`}>${esc(pool[seq[j]].t)}</span>` : '<span class="w">＿</span>').join('')}</div>` +
      (judged ? (allOk ? '' : `<div class="sent ans">${want.map(t => `<span class="w on">${esc(t)}</span>`).join('')}</div>`)
        : `<div class="chips">${pool.map((p, k) => `<button class="chip2" data-k="${k}" ${seq.includes(k) ? 'disabled' : ''}>${esc(p.t)}</button>`).join('')}</div>
        <p class="mute sm c">點字詞依序放進句子；點句子裡的字可以拿回來。排好再按「確定作答」。</p>
        <div class="row c cfrow"><button class="btn" id="cf" ${seq.length === n ? '' : 'disabled'}>${seq.length === n ? '確定作答 ✔' : '先把句子排完'}</button></div>`) +
      '<div id="gf" aria-live="polite"></div>';
  };
  const judge = () => {
    judged = true; const badJ = want.map((_, j) => j).filter(j => pool[seq[j]].t !== want[j]), bad = badJ.map(j => `第 ${j + 1} 個應該是「${esc(want[j])}」，你放了「${esc(pool[seq[j]].t)}」。`);
    badJ.forEach(j => miss$(box, j));
    bad.length ? sfx.no() : sfx.ok(); draw();
    gsay(box, bad.length ? `<b class="no">✘ 有 ${bad.length} 個位置放錯了</b><br>${bad.join('<br>')}<br>正確的句子在第二行。` : '<b class="ok">✔ 句子完全正確！</b>', !bad.length, [n - bad.length, n]);
    nextBtn($('#gf', box), '完成這回合 →', bad.length > 0, () => fin(bad.length));
  };
  box.onclick = e => {
    if (judged) return;
    if (e.target.closest('#cf')) { if (seq.length === n) judge(); return; }
    const w = e.target.closest('.w[data-j]'); if (w) { seq.splice(+w.dataset.j, 1); sfx.tap(); return draw(); }
    const b = e.target.closest('.chip2'); if (!b || b.disabled) return; seq.push(+b.dataset.k); sfx.tap(); draw();
  };
  draw();
}
function gLink(box, g, fin) {
  const n = g.pairs.length, Ls = shuffle(g.pairs.map((p, i) => ({i, t: p[0]}))), Rs = shuffle(g.pairs.map((p, i) => ({i, t: p[1]})));
  const tag = i => 'ABCDEFGH'[Ls.findIndex(p => p.i === i)];
  let sel = -1, pair = {}, judged = false;          // pair[左邊 i] = 右邊 i
  const owner = r => { const k = Object.keys(pair).find(l => pair[l] === r); return k === undefined ? -1 : +k; };
  const draw = () => {
    const cnt = Object.keys(pair).length;
    box.innerHTML = `<div class="mcols"><div class="mcol">${Ls.map(p => `<button class="tile ${sel === p.i ? 'sel' : ''} ${judged ? (pair[p.i] === p.i ? 'okk' : 'no') : ''}" data-s="l" data-i="${p.i}" ${judged ? 'disabled' : ''}><span class="tb">${tag(p.i)}</span>${md(p.t)}</button>`).join('')}</div>
      <div class="mcol">${Rs.map(p => { const o = judged ? p.i : owner(p.i); return `<button class="tile r ${judged ? (owner(p.i) === p.i ? 'okk' : 'no') : ''}" data-s="r" data-i="${p.i}" ${judged ? 'disabled' : ''}>${o >= 0 ? `<span class="tb">${tag(o)}</span>` : ''}${md(p.t)}</button>`; }).join('')}</div></div>` +
      (judged ? '' : `<p class="mute sm c">先點左邊，再點右邊相配的卡片（配錯可以重新配）。全部配好再按「確定作答」。</p><div class="row c cfrow"><button class="btn" id="cf" ${cnt === n ? '' : 'disabled'}>${cnt === n ? '確定作答 ✔' : `已配對 ${cnt} / ${n}`}</button></div>`) +
      '<div id="gf" aria-live="polite"></div>';
  };
  const judge = () => {
    judged = true; const badP = Ls.filter(p => pair[p.i] !== p.i), bad = badP.map(p => `「${md(p.t)}」應該配「${md(g.pairs[p.i][1])}」；你配的「${md(g.pairs[pair[p.i]][1])}」其實是在說「${md(g.pairs[pair[p.i]][0])}」。`);
    badP.forEach(p => miss$(box, p.i));
    bad.length ? sfx.no() : sfx.ok(); draw();
    gsay(box, bad.length ? `<b class="no">✘ 有 ${bad.length} 組配錯了</b><br>${bad.join('<br>')}<br>右邊卡片的代號已經換成正確的配對。` : '<b class="ok">✔ 全部配對正確！</b>', !bad.length, [n - bad.length, n]);
    nextBtn($('#gf', box), '完成這回合 →', bad.length > 0, () => fin(bad.length));
  };
  box.onclick = e => {
    if (judged) return;
    if (e.target.closest('#cf')) { if (Object.keys(pair).length === n) judge(); return; }
    const b = e.target.closest('.tile'); if (!b) return; const i = +b.dataset.i;
    if (b.dataset.s === 'l') { sel = sel === i ? -1 : i; sfx.tap(); return draw(); }
    if (sel < 0) return toast('先點左邊的卡片喔');
    const o = owner(i); if (o >= 0) delete pair[o];
    pair[sel] = i; sel = -1; sfx.tap(); draw();
  };
  draw();
}

/* ---------- 戰鬥引擎（Boss／守護者／突襲／錯題） ---------- */
let timerId = null;
const stopTimer = () => { if (timerId) { clearInterval(timerId); timerId = null; } };
const FOES = ['👾', '🐙', '👹', '🤖', '🦑', '👻', '🦂', '🕷️'];
const calmNow = () => !!DB.settings.calm || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const actOK = () => !window.__fast && !calmNow();   // 動作化（瞄準條、點隕石）：減少動態、系統減少動態、自動測試時改成直接結算
function battle(box, cfg, done) {
  const H0 = cfg.hearts || 3, TR = !!cfg.train, pool = cfg.order ? cfg.qs.slice() : shuffle(cfg.qs);   // TR：弱點特訓（不會輸，題目全部做完）
  const FIGHT = !cfg.timer && !TR, S = FIGHT ? RPG.stats(P().rpg, P().ship) : null, H = H0 + (S ? S.hearts : 0);   // FIGHT：有愛心的戰鬥（Boss、守護者、錯題復仇戰）才套用艦長的 RPG 能力；H 加上太空船與「能量護盾」的愛心
  const ACT = FIGHT && actOK();                    // 答對後出現瞄準條（動作化）；否則照連擊規則直接結算
  const total = FIGHT ? Math.min(pool.length, (cfg.n || 8) + H0 - 1) : pool.length;
  const K = FIGHT ? Math.max(1, total - (H0 - 1)) : Infinity;                // 打倒迷霧獸需要 K 次一般命中（HP ＝ K × 100）；照原本的愛心數算，多出來的愛心不會讓迷霧獸變弱
  let queue = FIGHT ? pool.slice() : pool.slice(0, total), cur = null, locked = true, over = false, paused = false;   // 有愛心的戰鬥把整個題庫排進去：被護盾、被動擋下的答錯，後面還有題目接著問
  let aiming = false, aimFire = null;              // aiming：答對後到說明出現之前（瞄準、發射動畫）；aimFire：瞄準中按下發射
  const redo = new Set();                                                     // 題目都問完了迷霧獸還沒倒下：剛才答錯的題目各再問一次
  const retry = () => [...new Set(st.log.filter(l => !l.ok).map(l => l.q))].filter(q => !redo.has(q));
  const won = () => RPG.beat(st, K);              // 打倒迷霧獸：傷害夠了，而且答對不少於答錯（升級後亂點也不能贏；規則在 js/rpg.js）
  const st = {hp: 100, dealt: 0, hearts: H, max: H, combo: 0, maxCombo: 0, right: 0, total: 0, asked: 0, log: [], scan: 0, shield: 0, shieldOn: false, heal: 0, kills: 0, left: cfg.timer || 0, fin: false, ...(S ? RPG.battleInit(S) : {})};
  const CH = TR ? (cfg.chapters || []).map(uid => ({uid, n: queue.filter(q => q.uid === uid).length, r: 0})).filter(c => c.n) : [];
  const Q = s => box.querySelector(s);
  const top = TR ? `<div class="foe fogs" id="foe">${CH.map(c => `<div class="fogc" data-u="${c.uid}" style="--f:1">${planet(UNITS[c.uid])}<small>${esc(UNITS[c.uid].t)}</small><em>0 / ${c.n}</em></div>`).join('')}</div>`
    : `<div class="foe" id="foe"><div class="fe" id="fe">${cfg.e}</div><div class="finfo"><div class="fname">${esc(cfg.name)}</div>${cfg.timer ? `<div class="timer" id="tm">${st.left}</div>` : '<div class="hpb"><i id="hp"></i></div><b class="hpn" id="hpn"></b>'}</div></div>`;
  box.innerHTML = `<div class="bt${TR ? ' train' : ''}" id="bt">${top}${FIGHT ? '<div class="rbn" id="rbn" role="status" hidden></div>' : ''}
    <div class="beam" id="beam"></div>
    <div class="mebar"><span class="me">${P().ship}</span><span id="hearts"></span><span class="combo" id="combo"></span><span class="skills">${cfg.timer ? '<b id="kills"></b>' : TR ? '' : '<button class="skb" id="sk1"></button><button class="skb" id="sk2"></button>' + (S.heal ? '<button class="skb" id="sk3"></button>' : '') + '<button class="skb ult" id="sk4"></button>'}</span></div>
    <div id="qa"></div></div>`;
  const hud = () => {
    if (cfg.timer) Q('#kills').textContent = '擊退 ' + st.kills + ' 隻';
    else if (TR) {                                 // 每一章答對越多，迷霧散得越開
      Q('#hearts').textContent = `第 ${Math.max(1, st.asked)} / ${total} 題　答對 ${st.right}`;
      CH.forEach(c => { const el = Q(`.fogc[data-u="${c.uid}"]`); el.style.setProperty('--f', (1 - c.r / c.n).toFixed(2)); $('em', el).textContent = c.r + ' / ' + c.n; });
    } else {
      st.hp = Math.max(0, 100 * (1 - st.dealt / K)); Q('#hp').style.width = st.hp + '%'; Q('#hpn').textContent = `HP ${Math.max(0, Math.round((K - st.dealt) * 100))} / ${K * 100}`;
      Q('#hearts').textContent = '❤️'.repeat(Math.max(0, st.hearts)) + '🖤'.repeat(Math.max(0, H - Math.max(0, st.hearts)));
      const sk = Q('#sk1'), no = scanNo();          // 🔍 掃描：是非題、這題已經掃描過、選項已經最少時直接禁用，按鈕上寫出原因（不會「點了沒反應」）
      sk.innerHTML = '🔍 掃描 ×' + st.scan + (no ? `<small class="skn">${no}</small>` : ''); sk.disabled = !st.scan || locked || !!no; sk.classList.toggle('why', !!no);
      sk.title = cur && cur.tf ? '是非題只有「對／不對」兩個選項，不能用掃描刪掉選項（四選一的題目才能用）' : no ? no : '刪掉兩個錯誤選項';
      Q('#sk2').textContent = st.shieldOn ? '🛡️ 護盾啟動中' : '🛡️ 護盾 ×' + st.shield; Q('#sk2').disabled = !st.shield || st.shieldOn || aiming;
      const s3 = Q('#sk3'); if (s3) { s3.textContent = '❤️ 修復 ×' + st.heal; s3.disabled = !st.heal || st.hearts >= H || st.hearts <= 0 || aiming || st.fin; }
      const s4 = Q('#sk4');                        // ⚡ 艦船大招：答對會充能（充能核心模組加成），充滿 100% 才能發動
      if (!S.ult) { s4.textContent = `⚡ 艦船大招（艦長 Lv.${RPG.unlockLv('ult')} 解鎖）`; s4.disabled = true; s4.classList.add('lock'); }
      else {
        const u = RPG.ULTS[S.ultKind], ch = Math.floor(st.charge), wait = S.ultKind === 'overload' && st.armed, full = ch >= 100 && !wait;
        s4.innerHTML = `${u.ic} ${u.name}<i class="ub" aria-hidden="true"><i style="width:${wait ? 100 : ch}%"></i></i><span>${wait ? `下一題 ×${st.armMul}` : full ? '發動！' : ch + '%'}</span>`;
        s4.setAttribute('aria-label', `⚡ 艦船大招：${u.name}，${wait ? '已啟動，下一題答對傷害加倍' : full ? '已經充滿，可以發動' : '充能 ' + ch + '%'}`);
        s4.disabled = !full || aiming || st.fin || st.hearts <= 0; s4.classList.toggle('ready', full && !s4.disabled); s4.classList.toggle('armed', wait);
      }
    }
    Q('#combo').textContent = st.combo > 1 ? '🔥 連擊 ×' + st.combo : '';
  };
  const scanCut = () => cur && !cur.tf && !cur.scanned && cur.opts ? Math.min(2, cur.opts.filter(o => o !== cur.q.right).length - 1) : 0;   // 這題能刪掉幾個錯誤選項（至少留 1 個錯的）
  const scanNo = () => !cur ? '' : cur.tf ? '僅限四選一' : cur.scanned ? '這題已掃描' : scanCut() <= 0 ? '選項已最少' : '';
  const fxe = (el, cls) => { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  const fx = (id, cls) => fxe(Q('#' + id), cls);
  const pop = (t, cls = '') => { const d = document.createElement('span'); d.className = 'dmg ' + cls; d.textContent = t; d.style.setProperty('--dx', Math.round(Math.random() * 70 - 35) + 'px'); Q('#foe').appendChild(d); setTimeout(() => d.remove(), 1200); };
  const rageCheck = () => {                        // 狂暴階段：HP 降到一半以下（畫面變色＋提示橫幅），打倒後多掉 1 顆星核
    if (!FIGHT || st.rage || !RPG.enraged(st, K)) return;
    st.rage = true; Q('#bt').classList.add('rage');
    if (won()) return;
    const bn = Q('#rbn'); bn.hidden = false; sfx.rage();
    bn.innerHTML = `⚠️ <b>狂暴階段！</b>${esc(cfg.name)}發怒了${ACT ? '：瞄準條變快、金色區變窄' : ''}。打倒牠多掉 1 顆星核！`;
  };
  const end = () => {
    if (over) return; over = true; locked = true; aimFire = null; stopTimer(); document.onkeydown = null;
    const win = cfg.timer || TR ? true : won(), boom = win && !cfg.timer && !TR;
    if (boom) { Q('#foe').classList.add('dead'); sfx.boom(); }
    later(() => done({win, hearts: Math.max(0, st.hearts), right: st.right, total: st.total, maxCombo: st.maxCombo, kills: st.kills, log: st.log, rage: !!st.rage}), boom ? 950 : 350);
  };
  const ask = () => {
    if (over) return;
    paused = false;
    if (cfg.timer ? st.left <= 0 : (won() || st.hearts <= 0)) return end();
    if (!queue.length && FIGHT && st.hearts > 0) { const back = retry(); if (back.length) { back.forEach(q => redo.add(q)); queue = shuffle(back); toast('迷霧獸還沒倒下！剛才答錯的題目再挑戰一次 💪'); } }
    if (!queue.length) return end();                // 題目都問過了：不會重複出題（有愛心的戰鬥會先把答錯的題目各再問一次）
    const q = queue.shift(), tf = !cfg.timer && q.wrongs.length >= 2 && Math.random() < 0.3; st.asked++;
    cur = {q, tf, pick: null}; locked = false;
    const u = cfg.tag && q.uid && UNITS[q.uid];
    let h = setHTML(q) + metaHTML(q) + `<div class="qbox">${u ? `<span class="qtag">${esc(subj(q.sid).name)}・${esc(u.t)}</span>\n` : ''}${esc(q.q)}</div>`;
    if (tf) { cur.cand = Math.random() < 0.5 ? q.right : shuffle(q.wrongs)[0];
      h += `<div class="tfc">👉 ${esc(cur.cand)}</div><p class="mute sm c">判斷：這個答案對嗎？</p><div class="tfb"><button class="opt tf" data-tf="1" aria-pressed="false">⭕ 對</button><button class="opt tf" data-tf="0" aria-pressed="false">❌ 不對</button></div>`; }
    else { cur.opts = shuffle([q.right, ...q.wrongs]); h += optsHTML(cur.opts); }
    Q('#qa').innerHTML = h + CONFIRM + '<div id="after" aria-live="polite"></div>'; hud();
  };
  const strike = (q, aim) => {                     // 答對的這一擊：傷害、光束、命中特效、浮動傷害數字
    let crit, mul = 1, eff = [], perfect = false;
    if (FIGHT) { const h = RPG.hit(S, st, q.sid, aim ? aim.roll : Math.random(), aim); mul = h.mul; crit = h.crit; perfect = h.perfect; eff = h.fx; st.dealt += mul; if (crit) bump('crit'); }   // 傷害＝火力 ×（爆擊倍率）×（被動、大招加成），規則在 js/rpg.js
    else { st.combo++; crit = st.combo >= 3; }
    st.maxCombo = Math.max(st.maxCombo, st.combo);
    crit && FIGHT ? sfx.crit() : sfx.zap(); fx('beam', crit && FIGHT ? 'crit' : 'fire');
    if (TR) { fxe(Q(`.fogc[data-u="${q.uid}"]`), 'clr'); pop(st.combo >= 3 ? '🔥 連擊 ×' + st.combo : '✨ 迷霧散開'); }
    else { fx('foe', 'hit'); pop(cfg.timer ? '💥' : (perfect ? '完美爆擊 −' : crit ? '爆擊 −' : '−') + Math.round(mul * 100), perfect ? 'crit perfect' : crit ? 'crit' : ''); if (FIGHT) fx('hpn', 'tick'); }
    if (cfg.timer) Q('#fe').textContent = FOES[st.kills % FOES.length];
    rageCheck();
    return {eff, head: `<b class="ok">✔ 答對了！${TR ? '「' + esc(UNITS[q.uid] ? UNITS[q.uid].t : '') + '」的迷霧散開一些' : cfg.timer ? '擊退一隻迷霧怪' : perfect ? `完美爆擊 −${Math.round(mul * 100)}！` : crit ? `爆擊 −${Math.round(mul * 100)}！` : `命中 −${Math.round(mul * 100)}！`}</b>`};
  };
  const aimAt = (q, cb) => {                       // 答對後的瞄準條：2～3 秒內在指針經過金色區時按下發射（空白鍵、Enter、點一下）
    const A = RPG.AIM, z = RPG.aimZone(S, st, q.sid, st.rage), roll = Math.random(), lucky = RPG.luckPct(S, q.sid) > roll * 100;
    const c = 0.22 + Math.random() * 0.56, ph = Math.random() * 2, t0 = performance.now(), my = RUN, pw = z.w * (1 - A.perfect);
    const el = Q('#after');
    el.innerHTML = `<div class="aim${st.rage ? ' rage' : ''}" id="aim" role="group" aria-label="瞄準條">
      <div class="aimt" id="aimt"><b>✔ 答對了！</b> 在指針經過<span class="gzt">金色區</span>時按下發射${lucky ? `<em>${q.sid === 'earth' && S.pas.earth ? '🌏 流星爆擊' : '🐉 龍之怒'}：這一擊必定爆擊</em>` : ''}<small>空白鍵／Enter／點一下</small></div>
      <svg class="aimb" viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true"><rect class="trk" x="0" y="2" width="100" height="8" rx="4"/>
        <rect class="gz" x="${((c - z.w / 2) * 100).toFixed(2)}" y="1" width="${(z.w * 100).toFixed(2)}" height="10" rx="2"/><rect class="pz" x="${((c - pw / 2) * 100).toFixed(2)}" y="1" width="${(pw * 100).toFixed(2)}" height="10"/>
        <rect class="ndl" id="ndl" x="-0.9" y="0" width="1.8" height="12" rx="0.9"/></svg>
      <button class="btn aimgo" id="aimgo">🎯 發射！</button><p class="sr" aria-live="assertive">瞄準中：在指針經過金色區時按空白鍵或點一下發射。</p></div>`;
    const aimEl = Q('#aim'), ndl = Q('#ndl'), pos = () => RPG.needle(performance.now() - t0, z.T, ph);
    aimEl.__aim = {c, w: z.w, T: z.T, ph, t0};      // 給自動測試算時機用（不會影響遊戲）
    let fired = false;
    const draw = () => { if (fired || my !== RUN) return; ndl.setAttribute('transform', `translate(${(pos() * 100).toFixed(2)} 0)`); requestAnimationFrame(draw); };
    const fire = auto => {
      if (fired || my !== RUN || over) return;
      if (!auto && performance.now() - t0 < A.grace) return;   // 剛出現的 0.25 秒內不算（避免連按兩下）
      fired = true; aimFire = null;
      const x = pos(), r = auto ? {gold: false, prec: 0} : RPG.aimAt(x, c, z.w), pf = r.gold && r.prec >= A.perfect;
      ndl.setAttribute('transform', `translate(${(x * 100).toFixed(2)} 0)`);
      aimEl.classList.add('shot', pf ? 'perfect' : r.gold ? 'gold' : 'miss');
      Q('#aimt').innerHTML = auto ? '⌛ 時間到，自動發射：一般命中' : pf ? '🎯 完美！正中金色區' : r.gold ? '🎯 命中金色區：爆擊！' : lucky ? '沒有瞄準金色區，但幸運爆擊發動了！' : '命中！（沒有瞄準金色區）';
      Q('#aimgo').disabled = true;
      cb({...r, roll});
    };
    aimFire = () => fire(false);
    aimEl.onpointerdown = e => { if (e.button > 0) return; e.preventDefault(); fire(false); };
    Q('#aimgo').onclick = () => fire(false);
    requestAnimationFrame(draw);
    later(() => fire(true), A.win);                 // 2.6 秒內沒有發射：自動發射（一般命中），不會卡住
    if (aimEl.getBoundingClientRect().bottom > innerHeight) aimEl.scrollIntoView({block: 'center', behavior: 'smooth'});
  };
  const answer = () => {                         // 按下「確定作答」後才判定，每題只有一次機會
    const b = cur && cur.pick; if (locked || !b) return;
    locked = true; paused = true; st.total++;
    const q = cur.q; let ok, why;
    if (cur.tf) {
      const truth = cur.cand === q.right; ok = (b.dataset.tf === '1') === truth;
      $$('.opt', Q('#qa')).forEach(o => { o.disabled = true; o.classList.remove('sel'); });
      b.classList.add(ok ? 'right' : 'wrong', 'mine'); if (!ok) Q(`.opt[data-tf="${truth ? 1 : 0}"]`).classList.add('right');
      const cf = Q('.cfrow'); if (cf) cf.remove();
      why = truth ? `<br>「${esc(cur.cand)}」是正確答案：${esc(q.exp)}`
        : `<br>「${esc(cur.cand)}」不對：${esc(whyOf(q, cur.cand))}<br>正確答案是「<b>${esc(q.right)}</b>」：${esc(q.exp)}`;
    } else {
      const i = +b.dataset.i; ok = cur.opts[i] === q.right; revealOpts(Q('#qa'), q, cur.opts, i);
      why = `<br><span class="sm">${ok ? '' : `正確答案是「<b>${esc(q.right)}</b>」。`}每個選項為什麼對、為什麼錯，都寫在選項下面。</span>`;
    }
    why += refHTML(q);
    if (q.id) record(q, ok, cur.tf ? (b.dataset.tf === '1' ? cur.cand : null) : cur.opts[+b.dataset.i]);
    st.log.push({q, ok}); st.cw = ok ? 0 : (st.cw || 0) + 1;       // cw：連續答錯幾題
    const ch = TR && CH.find(c => c.uid === q.uid); if (ch && ok) ch.r++;
    const settle = (head, eff) => {                // 傷害結算之後：存檔、更新畫面，再顯示說明和「下一題」（看完說明才繼續）
      aiming = false;
      const hold = FIGHT && st.dealt >= K - 1e-9 && !won(); if (hold) st.dealt = K - 0.01;   // 傷害夠了但答錯比答對多：迷霧獸撐在 1 HP，還不會倒下
      save(); buzz(ok);
      const fin = cfg.timer ? st.left <= 0 || !queue.length : TR ? !queue.length : won() || st.hearts <= 0 || (!queue.length && !retry().length);
      st.fin = fin; hud();
      const hint = !ok && st.cw >= 2 && st.cw % 2 === 0 && q.uid && UNITS[q.uid]
        ? `<div class="hint"><b>連錯 ${st.cw} 題了，先深呼吸 😊</b> ${st.scan && !cur.tf ? '下一題可以用「🔍 掃描」排除兩個選項，' : ''}也可以花 30 秒看一下這章的重點再繼續。<div class="row"><button class="btn ghost sm" id="h30">📖 看 30 秒重點</button></div></div>` : '';
      const holdTip = hold ? '<div class="hint"><b>迷霧獸只剩 1 HP，還在硬撐！</b> 答對的題數要追上答錯的，才能把它打倒。</div>' : '';
      Q('#after').innerHTML = (eff.length ? `<div class="rfx">${eff.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : '') + note(head + why, ok) + holdTip + trendHTML(q.uid) + hint;
      nextBtn(Q('#after'), fin ? '查看結果 →' : cfg.timer ? '下一隻 →' : TR ? '下一題 →' : '繼續戰鬥 →', !ok, ask);
    };
    if (ok) {
      st.right++; st.kills++; bump('right');
      if (ACT) { aiming = true; hud(); return aimAt(q, aim => { const r = strike(q, aim); later(() => settle(r.head, r.eff), 650); }); }   // 動作化：先瞄準、發射，再看說明
      const r = strike(q); return settle(r.head, r.eff);
    }
    sfx.no(); fx('bt', 'shake'); let hurt = true, eff = [];
    if (FIGHT) { const m = RPG.miss(S, st, q.sid); eff = m.fx; hurt = m.hurt;          // 依序看 🛡️ 護盾、數學驗算護盾、地理地形掩護，都沒有才扣愛心
      if (m.reflect) { st.dealt += m.reflect; fx('foe', 'hit'); pop('🛡️ 反彈 −' + Math.round(m.reflect * 100)); rageCheck(); } }
    else st.combo = 0;
    settle(TR ? '<b class="no">✘ 這題先記進錯題本，沒關係！看完說明，下次就會了。</b>' : hurt ? '<b class="no">✘ 被反擊了！沒關係，看完說明就學到了 💪</b>' : '<b class="no">✘ 答錯了，但這次沒有扣愛心！看完說明就學到了 💪</b>', eff);
  };
  box.onclick = e => {
    const t = e.target.closest('button'); if (!t || over) return;
    if (t.id === 'cf') return answer();
    if (t.id === 'h30') return briefPop(cur.q.uid);
    if (t.id === 'sk1') { if (locked || !st.scan) return; const no = scanNo(); if (no) { toast('🔍 ' + no); return hud(); }
      const n = scanCut(); st.scan--; cur.scanned = true;
      shuffle($$('.opt', Q('#qa')).filter(b => !b.disabled && cur.opts[+b.dataset.i] !== cur.q.right)).slice(0, n).forEach(b => { b.disabled = true; b.classList.add('gone');
        if (cur.pick === b) { cur.pick = null; b.classList.remove('sel'); const cf = Q('#cf'); cf.disabled = true; cf.textContent = '先選一個答案'; } });
      sfx.tap(); return hud(); }
    if (t.id === 'sk2') { if (!st.shield || st.shieldOn || aiming) return; st.shield--; st.shieldOn = true; sfx.tap(); return hud(); }
    if (t.id === 'sk3') { if (aiming || st.fin) return; if (RPG.useHeal(st)) { sfx.ok(); pop('❤️ +1', 'heal'); } return hud(); }
    if (t.id === 'sk4') {                           // ⚡ 艦船大招（規則在 js/rpg.js 的 useUlt）
      if (aiming || st.fin || st.hearts <= 0) return;
      const u = RPG.useUlt(S, st, K); if (!u.ok) { toast(u.why); return hud(); }
      bump('ult');                                  // 每日遊戲目標：發動大招
      if (u.kind === 'laser') { sfx.laser(); fx('beam', 'laser'); fx('foe', 'hit'); fx('hpn', 'tick'); pop('🔆 雷射齊射 −' + Math.round(u.dmg * 100), 'ult'); rageCheck(); }
      else { sfx.ok(); fx('beam', 'over'); if (u.heal) pop('❤️ +1', 'heal'); toast(`🛡️ 護盾過載！${u.heal ? '愛心 +1，' : ''}下一題答對傷害 ×${u.mul}`); }
      save(); return hud();
    }
    if (t.classList.contains('opt') && !locked && !t.disabled) { cur.pick = t; pickOpt(Q('#qa'), t); }
  };
  document.onkeydown = e => {
    if (!cur || over) return;
    if (aimFire && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (!e.repeat) aimFire(); return; }   // 瞄準中：空白鍵或 Enter 發射
    if (aiming) return;
    if (e.key === 'Enter') { const b = locked ? Q('#nx') : Q('#cf'); if (b && !b.disabled) { e.preventDefault(); b.click(); } return; }
    if (locked) return;
    const i = '1234'.indexOf(e.key) >= 0 ? '1234'.indexOf(e.key) : 'abcd'.indexOf(e.key.toLowerCase());
    const b = e.key.length === 1 && i >= 0 && $$('.opt', Q('#qa'))[i]; if (b && !b.disabled) b.click();
  };
  if (cfg.timer) timerId = setInterval(() => { if (paused) return; st.left--; const t = Q('#tm'); if (t) { t.textContent = Math.max(0, st.left); t.classList.toggle('low', st.left <= 10); } if (st.left <= 0 && !locked) end(); }, 1000);
  hud(); ask();
}
function trendHTML(uid) {                       // 「這章你比上週進步 X%」：最近 7 天和前 7 天的答對率比較（只在進步時才這樣說，退步時只報目前的答對率）
  const tr = HABIT.trend((P().hist || {})[uid], today());
  if (tr.delta > 0) return `<div class="trend">📈 這一章你比上週進步 <b>${tr.delta}%</b>，繼續保持！</div>`;
  return tr.now.n >= 3 ? `<div class="trend">📊 這一章最近 7 天答對 <b>${Math.round(tr.now.acc * 100)}%</b>，一題一題弄懂，就會越來越穩。</div>` : '';
}
function briefPop(uid) {                         // 戰鬥中途看 30 秒重點：蓋在上面，看完回到原本的題目
  const u = UNITS[uid]; if (!u) return;
  const ov = document.createElement('div'); ov.className = 'ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="ovbox wide">${briefHTML([u])}<button class="btn wide" id="bclose">回到戰鬥</button></div>`;
  document.body.appendChild(ov); $('#bclose', ov).onclick = () => ov.remove();
}
const nq = t => String(t).replace(/[\s　，。、？！：；「」『』（）()…_—\-]+/g, '');
const bigram = t => { t = nq(t); const b = new Set(); for (let i = 0; i < t.length - 1; i++) b.add(t.slice(i, i + 2)); return b; };
const sameQ = (a, b) => {                        // 兩題是不是在問同一件事（題目很像、答案一樣）
  if (nq(a.q) === nq(b.q)) return true;
  if (nq(a.right) !== nq(b.right)) return false;
  const A = bigram(a.q), B = bigram(b.q); let n = 0; A.forEach(t => { if (B.has(t)) n++; });
  return n / ((A.size + B.size - n) || 1) >= 0.25;
};
function stepBoss(box, x, done) {
  const boss = bossOf(x.u.id), seen = x.seen || [], p = P(), hist = p.bq[x.u.id] || [];
  const age = q => { const i = hist.indexOf(q.id); return i < 0 ? 1e9 : i; };       // 越久沒在 Boss 戰出現越優先：整章題目輪過一遍才會重複
  const rank = shuffle(x.u.all).map(q => ({q, a: age(q), s: seen.some(o => sameQ(o, q)) ? 1 : 0}))   // 題庫＋知識碎片的快問（已去除重複）
    .sort((a, b) => b.a - a.a || a.s - b.s).map(o => o.q);
  const grp = new Map();                                                          // 同一題組的題目排在一起（依最久沒出的那題決定順序）
  rank.forEach(q => { const k = q.set ? q.set.id : q.id; if (!grp.has(k)) grp.set(k, []); grp.get(k).push(q); });
  const lvOf = g => Math.min(...g.map(q => q.lv || 2));
  const gs = [...grp.values()], win = gs.splice(0, 14), first = [];
  const bias = HABIT.biasOf((p.ust[x.u.id] || {}).h), tgt = HABIT.targetLv(bias);     // 自適應難度：近期答對率高多出難度 2、3，低就多出難度 1
  const cand = win.map((g, i) => ({g, i, d: bias ? Math.abs(lvOf(g) - tgt) : 0})).sort((a, b) => a.d - b.d || a.i - b.i).map(o => o.g);   // 只在「最久沒出」的 14 組裡挑，整章還是會輪過一遍
  while (cand.length && first.flat().length < 8) first.push(cand.shift());       // 全對時會問到的 8 題：只在這幾題裡由暖身排到挑戰
  const byLv = (a, b) => (a.lv || 2) - (b.lv || 2);                                 // 題組裡的小題也由淺到深
  const qs = [...first.sort((a, b) => lvOf(a) - lvOf(b)).flatMap(g => g.sort(byLv)), ...cand.flat(), ...gs.flat()];   // 其餘的題目（答錯時才會用到）照「最久沒出」的順序接在後面
  briefGate(box, [x.u], {e: boss.e, t: boss.n + ' 出現了！'}, () => battle(box, {name: boss.n, e: boss.e, qs, order: true, n: 8, hearts: 3}, res => {
    const asked = [...new Set(res.log.map(l => l.q.id).filter(Boolean))];
    p.bq[x.u.id] = [...asked, ...hist.filter(id => !asked.includes(id))].slice(0, 60); save();
    if (res.win) {
      REVENGE = null;
      earn(x, 20 + res.right * 3, 20 + Math.min(res.hearts, 3) * 10); bump('boss');   // 剩下的愛心換星塵：最多算 3 顆（升級多出來的愛心不多給）
      const n = RPG.drop(p.rpg, x.u.sid, RPG.bossDrop(!(p.core[x.u.id] || {}).b, res.total > 0 && res.right === res.total) + (res.rage ? RPG.DROP.rage : 0));   // 星核：第一次打倒 2 顆、全部答對再 +1、打倒狂暴的迷霧獸再 +1
      if (n) { x.drop = (x.drop || 0) + n; x.rage = !!res.rage; save(); }
    } else {                                       // 輸了不歸零：已經答對的題目照樣給安慰獎，並提示「去機庫升級再復仇」
      x.cons = {n: res.right, ...RPG.consolation(res.right)}; if (x.cons.xp) earn(x, x.cons.xp, x.cons.coins);
      REVENGE = {who: DB.cur, href: '#/play/' + x.u.id + '/b', name: boss.n, e: boss.e};
    }
    done(res);
  }));
}
function arena(cfg) {                           // 不屬於單一星球的戰鬥
  if (!cfg.qs.length) { app.innerHTML = `<a class="back" href="${cfg.back}">← 返回</a><p class="mute">目前沒有題目。</p>`; return; }
  touchStreak(); save(); document.body.classList.add('playing');
  app.innerHTML = `<div class="stage"><div class="hud"><a href="${cfg.back}" class="hx">✕</a><b>${esc(cfg.title)}</b><span></span></div><div id="sc"></div></div>`;
  battle($('#sc'), cfg, res => {
    const p = P(), xp = res.right * 5, coins = res.win ? 10 + res.right : RPG.consolation(res.right).coins; let extra = '', drop = '';   // 輸了不歸零：答對的題目照樣有經驗和星塵（安慰獎）
    if (cfg.timer) { const k = 'sprint' + DB.grade; if (res.kills > (p.best[k] || 0)) { p.best[k] = res.kills; extra = '🎉 刷新個人紀錄！'; } else extra = `個人最佳：${p.best[k] || 0} 隻`; }
    else if (res.win) {
      bump('boss'); REVENGE = null;
      let sid = cfg.sid, n = 0;                    // 星核：星系守護者 1 顆（全部答對再 +1）；錯題復仇戰 1 顆（答對最多的那一科）；打倒狂暴的迷霧獸再 +1
      if (sid) n = RPG.DROP.guard + (res.total > 0 && res.right === res.total ? RPG.DROP.perfect : 0);
      else if (cfg.redo) { const c = {}; res.log.forEach(l => { if (l.ok && l.q.sid) c[l.q.sid] = (c[l.q.sid] || 0) + 1; }); sid = Object.keys(c).sort((a, b) => c[b] - c[a])[0]; n = RPG.DROP.redo; }
      if (res.rage) n += RPG.DROP.rage;
      if (sid && RPG.drop(p.rpg, sid, n)) drop = dropHTML(sid, n, res.rage);
    } else if (!cfg.timer) REVENGE = {who: DB.cur, href: cfg.sid ? '#/mix/' + cfg.sid : cfg.back, name: cfg.name, e: cfg.e};
    addXP(xp); p.coins += coins; save();
    if (res.win) { sfx.win(); if (res.total && res.right / res.total >= .9) confetti(); }
    app.innerHTML = `<div class="quiz"><div class="panel result"><div class="big">${cfg.timer ? '⏱' : res.win ? '🏆' : '💫'}</div>
      <h1>${cfg.timer ? `擊退 ${res.kills} 隻迷霧怪！` : res.win ? '勝利！' : '撤退…再接再厲！'}</h1>
      <p>答對 ${res.right} / ${res.total}　最高連擊 ${res.maxCombo}</p><p>經驗 <b>+${xp}</b>　星塵 <b>+${coins} ✨</b>${!cfg.timer && !res.win ? '（安慰獎）' : ''}</p>${drop}<p class="mute">${extra || (!cfg.timer && !res.win ? '輸了不會扣星塵，答對的題目照樣有經驗和星塵。先去錯題本練一練，或到機庫升級，再回來復仇！' : '')}</p>
      <div class="row c"><button class="btn" id="again">再來一次</button>${!cfg.timer && !res.win ? '<a class="btn ghost" href="#/me/mod">🔧 去機庫升級再復仇</a>' : ''}<a class="btn ghost" href="${cfg.back}">返回</a><a class="btn ghost" href="#/wrong">錯題本</a></div></div></div>`;
    $('#again').onclick = () => arena(cfg);
    celebrate();
  });
}
function viewMix(sid) {
  const s = subj(sid); if (!s) return viewHome();
  arena({title: s.name + '・星系守護者', back: '#/s/' + sid, name: '星系守護者', e: '🐉', qs: s.units.filter(inGrade).flatMap(u => u.all), n: 15, hearts: 4, tag: true, sid});
}
/* 迷霧突襲／雙人對戰的出題範圍：選年級 → 選科目 →（可以只出指定章節） */
function pickerHTML() {
  return `<div class="chips" id="sp">${SUBJECTS.filter(s => s.units.some(inGrade)).map(s => `<button class="chip on" data-s="${s.id}">${s.icon} ${esc(s.name)}</button>`).join('')}</div>
    <details class="chf" id="chf"><summary>📑 出題章節：<b id="chn">全部章節</b></summary><p class="mute sm">不選＝上面科目的全部章節。點章節可以選或取消；🔴 待加強、🟡 還不穩是比較弱的章節。</p><div id="chl"></div></details>`;
}
function bindPicker() {
  const sel = new Set(), on = () => $$('#sp .on').map(b => b.dataset.s);
  const draw = () => {
    $('#chl').innerHTML = on().map(sid => { const s = subj(sid);
      return `<div class="chg"><b>${s.icon} ${esc(s.name)}</b><div class="chips">${s.units.filter(inGrade).map(u => { const w = weak(u.id);
        return `<button class="chip ${sel.has(u.id) ? 'on' : ''}" data-u="${u.id}" aria-pressed="${sel.has(u.id)}">${w.lv === 3 ? '🔴 ' : w.lv === 2 ? '🟡 ' : ''}${CN[u.g]}${u.s}・${esc(u.t)}</button>`; }).join('')}</div></div>`; }).join('') || '<p class="mute sm">先在上面選科目。</p>';
    $('#chn').textContent = sel.size ? `只出 ${sel.size} 個章節` : '全部章節';
  };
  $('#sp').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; b.classList.toggle('on'); const o = on(); [...sel].forEach(id => { if (!o.includes(UNITS[id].sid)) sel.delete(id); }); draw(); };
  $('#chl').onclick = e => { const b = e.target.closest('[data-u]'); if (!b) return; const id = b.dataset.u; sel.has(id) ? sel.delete(id) : sel.add(id); sfx.tap(); draw(); };
  draw();
  return () => sel.size ? [...sel].flatMap(id => UNITS[id].all) : SUBJECTS.filter(s => on().includes(s.id)).flatMap(s => s.units.filter(inGrade).flatMap(u => u.all));
}
function viewSprint() {
  const p = P();
  app.innerHTML = heroHTML() + `<h1>⏱ 迷霧突襲</h1><p class="mute">60 秒內，迷霧怪一隻接一隻衝過來！選好答案按「確定」，答對就能擊退一隻。每題只出現一次，都會說明對錯原因，看說明的時候計時會暫停。（個人最佳：${p.best['sprint' + DB.grade] || 0} 隻）</p>` +
    gradeChips() + pickerHTML() + `<button class="btn" id="go">開始突襲 🚀</button>`;
  const pool = bindPicker();
  $('#go').onclick = () => { const qs = pool().filter(q => !q.set); if (!qs.length) return toast('先選至少一個科目');
    arena({title: '迷霧突襲', back: '#/sprint', name: '迷霧怪群', e: '👾', timer: 60, tag: true, n: 999, qs}); };
}
/* 迷思分析：這一題最常選的錯誤選項（p.miss[id] = [錯誤選項 1、2、3 被選的次數]） */
function topMiss(q) {
  const m = P().miss[q.id]; if (!m) return null;
  let i = -1; m.forEach((c, k) => { if (c > 0 && (i < 0 || c > m[i])) i = k; });
  return i >= 0 && q.wrongs[i] ? {i, n: m[i], opt: q.wrongs[i], why: (q.whys || [])[i] || ''} : null;
}
const missHTML = q => { const t = topMiss(q); return t ? `<div class="miss">🤔 你最常選的錯誤想法：「<b>${esc(t.opt)}</b>」${t.n > 1 ? `（${t.n} 次）` : ''}<br><span class="sm">為什麼不對：${esc(t.why)}</span></div>` : ''; };
const md5 = d => d.slice(5).replace('-', '/');
const srsTag = id => { const c = P().srs[id]; if (!c) return '';
  return SRS.isDue(c, today()) ? '<span class="srs due">⏰ 今天該複習</span>' : `<span class="srs">📅 ${md5(c.due)} 再複習・第 ${c.box} 階</span>`; };
const byDueQ = qs => SRS.byDue(qs.map(q => q.id), P().srs, today()).map(id => QS[id]);
function viewWrong() {
  const p = P();
  Object.keys(p.wrong).forEach(id => { if (!QS[id]) delete p.wrong[id]; });
  const list = byDueQ(Object.keys(p.wrong).map(id => QS[id])), by = {};       // 依到期日排序：最該複習的在最前面
  const due = list.filter(q => SRS.isDue(p.srs[q.id], today())).length;
  list.forEach(q => (by[q.sid] = by[q.sid] || []).push(q));
  app.innerHTML = `<h1>📒 錯題本</h1><p class="mute">答錯的題目會變成「迷霧殘黨」躲在這裡。之後再答對 2 次，牠就會消失。題目依「該複習的日期」排序：答錯隔天複習，之後答對一次，間隔就拉長成 3、7、14、30 天。</p>` +
    (list.length ? `<div class="row"><button class="btn" id="redo">👻 錯題復仇戰（${Math.min(10, list.length)} 題・今天到期 ${due} 題）</button></div>` : '<div class="panel">目前沒有錯題，太厲害了！🎉</div>') +
    Object.keys(by).map(sid => { const s = subj(sid);
      return `<h2>${s.icon} ${esc(s.name)}（${by[sid].length}）</h2><div class="panel"><ul class="wl">` + by[sid].map(q =>
        `<li>${srsTag(q.id)}${setHTML(q, true)}<div>${esc(q.q)}</div><div class="a">✔ ${esc(q.right)}</div>${q.exp ? `<div class="mute sm">💡 ${esc(q.exp)}</div>` : ''}${missHTML(q)}${(q.whys || []).some(Boolean) ? `<details class="sm why2"><summary>其他選項為什麼錯？</summary><ul>${q.wrongs.map((w, i) => `<li>✘ <b>${esc(w)}</b>：${esc(q.whys[i] || '')}</li>`).join('')}</ul></details>` : ''}<a class="sm" href="#/u/${q.uid}">🪐 回到「${esc(UNITS[q.uid].t)}」</a></li>`).join('') + '</ul></div>';
    }).join('');
  if (list.length) $('#redo').onclick = () => arena({title: '錯題復仇戰', back: '#/wrong', name: '迷霧殘黨', e: '👻', qs: list, order: true, n: Math.min(10, list.length), hearts: 3, tag: true, redo: true});   // order：照到期日出題
}

/* ---------- 章節複習：選年級 → 選科目 → 選章節，針對比較弱的章節特訓 ---------- */
const keyTerms = L => [...new Set(L.cards.flatMap(c => (c.b.match(/\*\*(.+?)\*\*/g) || []).map(t => t.slice(2, -2))))];
const weakFirst = (a, b) => { const A = weak(a.id), B = weak(b.id); return B.lv - A.lv || A.acc - B.acc || B.wr - A.wr; };
function viewReview(sid, ex) {                   // ex：段考倒數的「選範圍」（共用選章節的畫面）
  const p = P(), rv = p.rv, H = ex ? p.exam : rv, base = ex ? '#/exam/edit/' : '#/review/', subs = SUBJECTS.filter(s => s.units.some(inGrade));
  const s = subs.find(x => x.id === sid) || subs.find(x => x.id === DB.last) || subs[0]; if (!s) return viewHome();
  H.sel = H.sel.filter(id => UNITS[id]);
  const us = s.units.filter(inGrade), groups = {};
  us.forEach(u => (groups[u.g + u.s] = groups[u.g + u.s] || []).push(u));
  app.innerHTML = `${ex ? '<h1>📅 段考倒數：選考試範圍</h1>' : '<h1>🎯 章節複習</h1>'}
    <p class="mute">選年級、選科目，再點選想加強的章節（可以跨科目一起選）。每一章都會顯示最近的答對率和錯題數：<span class="wk w3">🔴 待加強</span> <span class="wk w2">🟡 還不穩</span> <span class="wk w1">🟢 很穩</span></p>
    <div class="rvs"><b class="rvn">① 選年級</b>${gradeChips()}</div>
    <div class="rvs"><b class="rvn">② 選科目</b><div class="chips">${subs.map(x => { const n = x.units.filter(inGrade).filter(u => weak(u.id).lv >= 2).length;
      return `<a class="chip ${x.id === s.id ? 'on' : ''}" href="${base}${x.id}">${x.icon} ${esc(x.name)}${n ? `<i class="wn" title="${n} 個比較弱的章節">${n}</i>` : ''}</a>`; }).join('')}</div></div>
    <div class="rvs"><b class="rvn">③ 選章節 <small class="mute">${esc(s.name)}</small></b>
      <div class="row"><button class="btn ghost sm" id="rauto">🎯 自動選出弱點</button><button class="btn ghost sm" id="rall">這一科全選</button><button class="btn ghost sm" id="rnone">清除這一科</button></div>
      <div id="rlist"></div></div>
    <div class="rvs" id="rgo"></div>`;
  const draw = () => {
    $('#rlist').innerHTML = Object.keys(groups).sort().map(k => `<h3 class="rvh">${CN[groups[k][0].g]}年級${groups[k][0].s}學期</h3>` + groups[k].map(u => { const w = weak(u.id), on = H.sel.includes(u.id);
      return `<button class="chrow ${on ? 'on' : ''}" data-u="${u.id}" aria-pressed="${on}"><span class="ck">${on ? '✔' : ''}</span>${planet(u)}<span class="cht"><b>${esc(u.t)}</b><small>${esc(u.k)}</small>
        <span class="chs"><em class="wk ${w.cls}">${w.label}</em><small>${w.n ? `最近 ${w.n} 次作答答對 ${pct(w)}%` : '還沒有作答紀錄'}${w.wr ? `・錯題 ${w.wr} 題` : ''}</small></span>${w.n ? `<i class="accb ${w.cls}"><i style="width:${pct(w)}%"></i></i>` : ''}</span></button>`; }).join('')).join('')
      || '<p class="mute">這個年級沒有這個科目的章節。</p>';
    if (ex) { const sel = H.sel.map(id => UNITS[id]);
      $('#rgo').innerHTML = `<b class="rvn">④ 考試日期</b>` + (sel.length
        ? `<div class="chips">${sel.map(u => `<button class="chip on sm2" data-x="${u.id}" aria-label="取消 ${esc(u.t)}">${subj(u.sid).icon} ${esc(u.t)} ✕</button>`).join('')}</div>
          <div class="row"><label class="fld">考試日期 <input type="date" id="exd" min="${today()}" value="${esc(p.exam.date >= today() ? p.exam.date : '')}"></label></div>
          <button class="btn wide" id="exgo">📅 建立倒數計畫（${sel.length} 章）</button>
          <p class="mute sm">建立後每天會排好一份 10 分鐘的複習：先輪流複習每一章（章節多就一天複習幾章），考前最後一天做總複習。完成後會顯示整個範圍的掌握度。</p>`
        : '<p class="mute">還沒選章節：在上面點選考試範圍的章節，可以跨科目一起選。</p>');
      return; }
    const sel = H.sel.map(id => UNITS[id]), N = sel.reduce((n, u) => n + u.all.length, 0);
    const opts = [10, 20].filter(k => k < N).concat(0), n = opts.includes(rv.n) ? rv.n : 0, cards = rv.note ? Math.min(4, sel.length) : 0;
    $('#rgo').innerHTML = `<b class="rvn">④ 開始複習</b>` + (sel.length
      ? `<div class="chips">${sel.map(u => `<button class="chip on sm2" data-x="${u.id}" aria-label="取消 ${esc(u.t)}">${subj(u.sid).icon} ${esc(u.t)} ✕</button>`).join('')}</div>
        <div class="row"><span class="mute sm">題數</span>${opts.map(k => `<button class="chip ${k === n ? 'on' : ''}" data-n="${k}">${k ? k + ' 題' : `全部 ${N} 題`}</button>`).join('')}</div>
        <div class="row"><button class="chip ${rv.note ? 'on' : ''}" id="rnote" aria-pressed="${!!rv.note}">${rv.note ? '☑' : '☐'} 先複習重點（每章一張知識碎片）</button></div>
        <button class="btn wide" id="rstart">🚀 開始弱點特訓（${sel.length} 章・${n || N} 題）</button>
        <p class="mute sm">流程：${cards ? `先複習 ${cards} 張重點卡（讀完再把關鍵字填回去）→ ` : ''}${n || N} 題特訓（錯題本裡的題目優先出）→ 看每一章的進步。每題都要按「確定作答」，只有一次機會，對錯都會說明原因。</p>`
      : '<p class="mute">還沒選章節：在上面點章節就能選，也可以按「🎯 自動選出弱點」。</p>');
  };
  const add = list => list.forEach(u => { if (!H.sel.includes(u.id)) H.sel.push(u.id); });
  $('#rlist').onclick = e => { const b = e.target.closest('[data-u]'); if (!b) return; const id = b.dataset.u, i = H.sel.indexOf(id); if (i >= 0) H.sel.splice(i, 1); else H.sel.push(id); sfx.tap(); save(); draw(); };
  $('#rgo').onclick = e => {
    const x = e.target.closest('[data-x]'); if (x) { H.sel = H.sel.filter(id => id !== x.dataset.x); sfx.tap(); save(); return draw(); }
    if (ex) { if (e.target.closest('#exgo')) { const d = $('#exd').value; if (!d || d < today()) return toast('請選擇今天或以後的考試日期');
      Object.assign(p.exam, {date: d, from: today(), done: {}}); save(); location.hash = '#/exam'; } return; }
    const k = e.target.closest('[data-n]'); if (k) { rv.n = +k.dataset.n; sfx.tap(); save(); return draw(); }
    if (e.target.closest('#rnote')) { rv.note = !rv.note; sfx.tap(); save(); return draw(); }
    if (e.target.closest('#rstart') && H.sel.length) location.hash = '#/train/' + H.sel.join(',');
  };
  $('#rauto').onclick = () => { const w = us.filter(u => weak(u.id).lv >= 2).sort(weakFirst);
    if (!w.length) return toast(`${s.name}目前沒有偵測到比較弱的章節 👍 可以自己點選想複習的章節`);
    add(w); sfx.tap(); save(); draw(); toast(`選出 ${w.length} 個比較弱的章節`); };
  $('#rall').onclick = () => { add(us); sfx.tap(); save(); draw(); };
  $('#rnone').onclick = () => { H.sel = H.sel.filter(id => !us.some(u => u.id === id)); sfx.tap(); save(); draw(); };
  draw();
}
function biased(qs) {                            // 打散後，依這章最近的答對率調整難度（答對率高先出難題、低先出簡單題；沒有偏向就維持隨機）。一次處理同一章的題目
  const p = P(), b = {}, bi = u => u in b ? b[u] : (b[u] = HABIT.biasOf((p.ust[u] || {}).h));
  return shuffle(qs).map((q, i) => ({q, i, d: bi(q.uid) ? Math.abs((q.lv || 2) - HABIT.targetLv(bi(q.uid))) : 0})).sort((a, c) => a.d - c.d || a.i - c.i).map(o => o.q);
}
function dueFirst(qs) {                           // 出題順序：已到期的間隔複習題（最早到期的先）→ 還在錯題本的 → 其他（依難度偏向，同難度隨機）
  const p = P(), t = today(), d = qs.filter(q => SRS.isDue(p.srs[q.id], t)), rest = qs.filter(q => !d.includes(q));
  return [...byDueQ(d), ...shuffle(rest.filter(q => p.wrong[q.id])), ...biased(rest.filter(q => !p.wrong[q.id]))];
}
function viewTrain(ids) {
  const p = P(), rv = p.rv, us = [...new Set(ids)].map(id => UNITS[id]).filter(Boolean).sort(weakFirst);
  if (!us.length) { location.hash = '#/review'; return; }
  const before = {}; us.forEach(u => { before[u.id] = weak(u.id); });
  const lists = us.map(u => dueFirst(u.all));          // 到期的複習題（依到期日）→ 錯題本裡的題目 → 其他題目
  const qs = []; for (let k = 0; lists.some(l => l.length); k = (k + 1) % lists.length) if (lists[k].length) qs.push(lists[k].shift());   // 各章輪流出題
  runTrain(us, qs.slice(0, rv.n && rv.n < qs.length ? rv.n : qs.length), rv.note, before);
}
function runTrain(us, qs, notes, before) {
  const back = '#/review/' + us[0].sid, gain = {xp: 0, coins: 0}, steps = [];
  if (notes) us.slice(0, 4).forEach(u => {            // 先複習重點：每章一張知識碎片（讀完再把關鍵字填回去）
    const L = LESSONS[u.id]; if (!L) return;
    const fit = L.cards.filter(c => !c.flip && new Set((c.b.match(/\*\*(.+?)\*\*/g) || []).map(t => t.slice(2, -2)).filter(t => t.length <= 14)).size >= 2);
    const c = shuffle(fit.length ? fit : L.cards.filter(c => c.flip))[0]; if (!c) return;
    steps.push({u, c, f: c.flip ? stepScan : stepRestore, x: {u, s: subj(u.sid), L, terms: keyTerms(L), gain, got: [], lost: false}});
  });
  steps.push({f: null});
  touchStreak(); save(); document.body.classList.add('playing');
  app.innerHTML = `<div class="stage"><div class="hud"><a href="${back}" class="hx">✕</a><b>🎯 弱點特訓</b><span class="dots" id="dots"></span></div><div id="sc"></div></div>`;
  const box = $('#sc'); let i = 0;
  $('.hx', app).onclick = e => { if (!window.__fast && !confirm('確定要離開嗎？這次特訓還沒做完。')) e.preventDefault(); };
  const run = () => {
    $('#dots').innerHTML = steps.map((_, k) => `<i class="${k < i ? 'd' : k === i ? 'c' : ''}"></i>`).join('');
    box.onclick = box.oninput = null; box.innerHTML = ''; window.scrollTo(0, 0);
    const st = steps[i];
    if (st.f) { box.style.setProperty('--c', subj(st.u.sid).color); return st.f(box, st.x, () => { i++; run(); }, st.c); }
    box.style.removeProperty('--c');
    briefGate(box, us, {e: '🎯', t: `弱點特訓（${qs.length} 題）`}, () => battle(box, {train: true, name: '弱點特訓', qs, order: true, tag: true, chapters: us.map(u => u.id)}, res => trainReport(us, res, gain, back, before)));
  };
  run();
}
function trainReport(us, res, gain, back, before) {
  const log = res.log || [], miss = log.filter(l => !l.ok).map(l => l.q), all = res.total && res.right === res.total;
  earn({gain}, 10 + res.right * 5, 10 + res.right * 2);
  sfx.win(); if (all) confetti();
  const rows = us.map(u => { const mine = log.filter(l => l.q.uid === u.id); if (!mine.length) return '';
    const a = before[u.id] || weak(u.id), b = weak(u.id), r = mine.filter(l => l.ok).length;
    return `<div class="rr">${planet(u)}<div class="rrt"><b>${esc(u.t)}</b><small>${esc(subj(u.sid).name)}・這次答對 ${r} / ${mine.length}</small>
      <span class="rrl"><em class="wk ${a.cls}">${a.label}</em> → <em class="wk ${b.cls}">${b.label}</em></span>${b.n ? `<small>最近 ${b.n} 次作答答對 ${pct(b)}%${b.wr ? `・錯題 ${b.wr} 題` : ''}</small>` : ''}</div>
      <a class="btn ghost sm" href="#/codex/${u.id}" title="看這一章的重點筆記">📔<span class="t"> 筆記</span></a></div>`; }).join('');
  app.innerHTML = `<div class="quiz"><div class="panel result rvrep">
    <div class="big">${all ? '🏆' : '🎯'}</div><h1>${all ? '全部答對，太厲害了！' : '特訓完成！'}</h1>
    <p>答對 <b>${res.right} / ${res.total}</b>　最高連擊 ${res.maxCombo}</p><p>本次獲得　經驗 <b>+${gain.xp}</b>　星塵 <b>+${gain.coins} ✨</b></p>
    <h2>各章節的變化</h2><div class="rrs">${rows}</div>
    ${miss.length ? `<h2>這次答錯的 ${miss.length} 題（已經記進錯題本）</h2><div class="panel"><ul class="wl">${miss.map(q => `<li>${setHTML(q, true)}<div>${esc(q.q)}</div><div class="a">✔ ${esc(q.right)}</div>${q.exp ? `<div class="mute sm">💡 ${esc(q.exp)}</div>` : ''}<span class="sm mute">${esc(subj(q.sid).name)}・${esc(UNITS[q.uid].t)}</span></li>`).join('')}</ul></div>` : '<p class="c">這次沒有答錯的題目 🎉</p>'}
    <div class="row c"><button class="btn" id="again">再特訓一次</button>${miss.length ? `<button class="btn ghost" id="redo">👻 只練這次答錯的 ${miss.length} 題</button>` : ''}<a class="btn ghost" href="${back}">回章節複習</a></div></div></div>`;
  $('#again').onclick = () => viewTrain(us.map(u => u.id));
  const rd = $('#redo'); if (rd) rd.onclick = () => { const v = us.filter(u => miss.some(q => q.uid === u.id)), b = {}; v.forEach(u => { b[u.id] = weak(u.id); }); runTrain(v, dueFirst(miss), false, b); };
  celebrate();
}

/* ---------- 30 秒重點：Boss 戰、特訓、今日 10 分鐘、段考複習開始前可以先看（重用知識卡內容） ---------- */
const firstLine = b => { let t = b.split('\n')[0]; const k = t.indexOf('。'); if (k > 0) t = t.slice(0, k + 1);
  if (t.length > 90) t = t.slice(0, 88) + '…'; if ((t.match(/\*\*/g) || []).length % 2) t += '**'; return t; };
function briefHTML(us) {
  return '<div class="brief"><h2>📖 30 秒重點</h2>' + us.slice(0, 4).map(u => { const L = LESSONS[u.id]; if (!L) return '';
    return `<div class="bfu"><h3>${planet(u)}<span>${esc(u.t)}</span></h3><ul>${L.cards.map(c => `<li><span class="bfe">${c.e || '💡'}</span><span><b>${esc(c.t)}</b>　${md(firstLine(c.b))}${c.flip ? `<small class="bff">${c.flip.slice(0, 4).map(f => `${md(f[0])}：${md(f[1])}`).join('；')}</small>` : ''}</span></li>`).join('')}</ul>
      ${L.game && L.game.recap ? `<div class="exp good sm">🧠 ${md(L.game.recap)}</div>` : ''}</div>`; }).join('') + (us.length > 4 ? `<p class="mute sm c">（還有 ${us.length - 4} 章，可以到圖鑑看完整筆記）</p>` : '') + '</div>';
}
function briefGate(box, us, head, go) {
  const start = () => { box.innerHTML = ''; go(); };
  box.innerHTML = `<div class="panel gate c"><div class="big">${head.e}</div><h2>${esc(head.t)}</h2><p class="mute">開始前，要不要先花 30 秒看一下重點？</p>
    <div class="row c"><button class="btn ghost" id="b30">📖 先看 30 秒重點</button><button class="btn" id="bgo">直接開始 →</button></div></div>`;
  $('#b30', box).onclick = () => { sfx.tap(); box.innerHTML = briefHTML(us) + '<div class="row c"><button class="btn" id="bgo">看完了，開始 →</button></div>'; $('#bgo', box).onclick = start; window.scrollTo(0, 0); };
  $('#bgo', box).onclick = start;
}

/* ---------- 今日 10 分鐘、段考倒數：排好題目 → 30 秒重點（可選）→ 特訓式作答 → 固定獎勵 ---------- */
const REWARD = {xp: 40, coins: 30};
function runPlan(cfg) {                          // cfg: {kind: 't10' | 'exam', title, e, qs, back}
  const us = [...new Set(cfg.qs.map(q => q.uid))].map(id => UNITS[id]).filter(Boolean);
  if (!cfg.qs.length) { app.innerHTML = `<a class="back" href="${cfg.back}">← 返回</a><p class="mute">目前沒有可以出的題目。</p>`; return; }
  touchStreak(); save(); document.body.classList.add('playing');
  app.innerHTML = `<div class="stage"><div class="hud"><a href="${cfg.back}" class="hx">✕</a><b>${esc(cfg.title)}</b><span></span></div><div id="sc"></div></div>`;
  const box = $('#sc');
  $('.hx', app).onclick = e => { if (!window.__fast && !confirm('確定要離開嗎？今天的進度還沒做完。')) e.preventDefault(); };
  briefGate(box, us, {e: cfg.e, t: cfg.title + `（${cfg.qs.length} 題）`}, () =>
    battle(box, {train: true, name: cfg.title, qs: cfg.qs, order: true, tag: true, chapters: us.map(u => u.id)}, res => planReport(cfg, us, res)));
}
function planReport(cfg, us, res) {
  const p = P(), t = today(), first = cfg.kind === 't10' ? p.t10.d !== t : !p.exam.done[t];
  if (cfg.kind === 't10') { if (first) p.t10.n++; p.t10.d = t; } else p.exam.done[t] = 1;
  if (first) { addXP(REWARD.xp); p.coins += REWARD.coins; }         // 固定獎勵：每天第一次完成才給
  save(); bump('t10');                                                // 每日任務：完成今日 10 分鐘（段考當天的 10 分鐘也算）
  sfx.win(); if (res.total && res.right === res.total) confetti();
  const miss = (res.log || []).filter(l => !l.ok).map(l => l.q);
  app.innerHTML = `<div class="quiz"><div class="panel result rvrep"><div class="big">${cfg.e}</div><h1>${esc(cfg.title)}完成！</h1>
    <p>答對 <b>${res.right} / ${res.total}</b>　最高連擊 ${res.maxCombo}</p>
    <p>${first ? `今日獎勵　經驗 <b>+${REWARD.xp}</b>　星塵 <b>+${REWARD.coins} ✨</b>` : '今天的獎勵已經領過了，多練一次也很棒！'}</p>
    ${cfg.kind === 't10' ? `<p class="mute">你已經完成 <b>${p.t10.n}</b> 天的「今日 10 分鐘」。答錯的題目明天會再出現。</p>` : masteryHTML(p.exam.sel)}
    ${miss.length ? `<h2>這次答錯的 ${miss.length} 題（明天會再複習）</h2><div class="panel"><ul class="wl">${miss.map(q => `<li>${setHTML(q, true)}<div>${esc(q.q)}</div><div class="a">✔ ${esc(q.right)}</div>${q.exp ? `<div class="mute sm">💡 ${esc(q.exp)}</div>` : ''}${missHTML(q)}<span class="sm mute">${esc(subj(q.sid).name)}・${esc(UNITS[q.uid].t)}</span></li>`).join('')}</ul></div>` : '<p class="c">這次沒有答錯的題目 🎉</p>'}
    <div class="row c"><a class="btn" href="${cfg.back}">完成 ✔</a><a class="btn ghost" href="#/wrong">錯題本</a></div></div></div>`;
  celebrate();
}
function weakestUnit(pool) {                     // 最弱的章節：待加強／還不穩的最先；都很穩就挑答對率最低的；都沒練過就是下一站
  const w = pool.filter(u => weak(u.id).lv >= 2).sort(weakFirst)[0];
  return w || pool.filter(u => weak(u.id).n).sort((a, b) => weak(a.id).acc - weak(b.id).acc)[0] || nextPick() || pool[0] || null;
}
function todayPlan() {                           // 到期複習（最多 6 題）＋最弱章節 3 題＋新題 2 題；複習題不夠時用弱點題補，至少 8 題
  const p = P(), t = today(), pool = SUBJECTS.flatMap(s => s.units.filter(inGrade)), taken = new Set(), qs = [];
  const add = q => { if (q && !taken.has(q.id)) { taken.add(q.id); qs.push(q); return 1; } return 0; };
  const due = SRS.dueIds(p.srs, t).map(id => QS[id]).filter(Boolean).slice(0, 6); due.forEach(add);
  const wu = weakestUnit(pool), wn = 3 + Math.max(0, 3 - due.length);
  let nWeak = 0; if (wu) for (const q of dueFirst(wu.all)) { if (nWeak >= wn) break; nWeak += add(q); }
  const nu = nextPick() || wu, fresh = q => !p.srs[q.id] && !taken.has(q.id);
  const lvSort = l => shuffle(l).sort((a, b) => (a.lv || 2) - (b.lv || 2));
  let nNew = 0; for (const q of lvSort((nu ? nu.all : []).filter(fresh)).concat(lvSort(pool.flatMap(u => u.all).filter(fresh)).slice(0, 20))) { if (nNew >= 2) break; nNew += add(q); }
  return {qs, due: due.length, weak: nWeak, fresh: nNew, wu, nu};
}
function runToday() {
  const pl = todayPlan();
  runPlan({kind: 't10', title: '今日 10 分鐘', e: '⏱', qs: pl.qs, back: '#/'});
}
function t10Card() {
  const p = P(), done = p.t10.d === today(), dn = SRS.dueIds(p.srs, today()).filter(id => QS[id]).length;
  return `<a class="cont t10${done ? ' done' : ''}" href="#/today"><span class="pl t10i"><b>${done ? '✅' : '⏱'}</b></span><span class="ct2"><small>${done ? '今天完成了！想多練可以再來一次' : '先複習、再練弱點、最後學新題'}</small><b>${done ? '今日 10 分鐘 ✔' : '開始今日 10 分鐘'}</b><small>到期複習 ${Math.min(6, dn)} 題・弱點 3 題・新題 2 題${p.t10.n ? `・已完成 ${p.t10.n} 天` : ''}</small></span><span class="go">▶</span></a>`;
}

/* ---------- 段考倒數 ---------- */
function examPlan(ex) {                          // 從建立計畫那天排到考前一天：先每天輪一章（章多就一天數章），考前最後一天總複習
  const range = ex.sel.map(id => UNITS[id]).filter(Boolean), t = today();
  if (!range.length || !ex.date) return null;
  const from = ex.from && ex.from <= t ? ex.from : t, last = SRS.addDays(ex.date, -1) >= from ? SRS.addDays(ex.date, -1) : from;
  const n = SRS.daysBetween(from, last) + 1, m = n > 1 ? n - 1 : 0, days = [], k = m ? Math.ceil(range.length / m) : 0;
  for (let i = 0; i < n; i++) {
    const d = SRS.addDays(from, i), us = i < m ? (m >= range.length ? [range[i % range.length]] : range.slice(i * k, i * k + k)) : [];
    days.push(us.length ? {d, us, all: false} : {d, us: range, all: true});
  }
  return {range, days, left: SRS.daysBetween(t, ex.date)};
}
function examToday(pl) { const t = today(); return pl.days.find(x => x.d === t) || (pl.left >= 0 ? {d: t, us: pl.range, all: true} : null); }
function examQs(pl, day) {                       // 到期的範圍內複習題（最多 4 題）→ 今天的章節輪流出題（到期、錯題優先），共 10 題
  const p = P(), ids = new Set(pl.range.map(u => u.id)), taken = new Set();
  const due = SRS.dueIds(p.srs, today()).map(id => QS[id]).filter(q => q && ids.has(q.uid)).slice(0, 4); due.forEach(q => taken.add(q.id));
  const focus = day.all ? pl.range.slice().sort(weakFirst) : day.us, lists = focus.map(u => dueFirst(u.all).filter(q => !taken.has(q.id))), qs = [...due];
  for (let k = 0; qs.length < 10 && lists.some(l => l.length); k = (k + 1) % lists.length) if (lists[k].length) qs.push(lists[k].shift());
  return qs;
}
function masteryHTML(sel) {                      // 範圍掌握度：每章的掌握度；整體＝各章最近答對率的平均（還沒練的章算 0%）
  const ws = sel.map(id => UNITS[id]).filter(Boolean).map(u => [u, weak(u.id)]); if (!ws.length) return '';
  const avg = Math.round(ws.reduce((a, [, w]) => a + (w.n ? w.acc : 0), 0) / ws.length * 100), ok = ws.filter(([, w]) => w.lv === 1).length, none = ws.filter(([, w]) => !w.n).length;
  return `<h2>📊 範圍掌握度</h2><div class="mastery"><b>${avg}%</b><span>${ok} / ${ws.length} 章很穩${none ? `・${none} 章還沒練習` : ''}</span><i class="accb"><i style="width:${avg}%"></i></i></div><div class="rrs">` +
    ws.map(([u, w]) => `<div class="rr">${planet(u)}<div class="rrt"><b>${esc(u.t)}</b><small>${esc(subj(u.sid).name)}</small><span class="rrl"><em class="wk ${w.cls}">${w.label}</em></span>${w.n ? `<small>最近 ${w.n} 次作答答對 ${pct(w)}%${w.wr ? `・錯題 ${w.wr} 題` : ''}</small>` : ''}</div></div>`).join('') + '</div>';
}
const WD = '日一二三四五六';
const wday = d => { const [y, m, dd] = d.split('-').map(Number); return WD[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()]; };
function viewExam(a, b) {
  const p = P(), ex = p.exam;
  ex.sel = ex.sel.filter(id => UNITS[id]);
  const pl = examPlan(ex);
  if (a === 'edit' || !pl) return viewReview(b, true);
  if (a === 'go') { const day = examToday(pl); if (!day) { location.hash = '#/exam'; return; }
    return runPlan({kind: 'exam', title: day.all ? '段考總複習' : '段考複習', e: '📅', qs: examQs(pl, day), back: '#/exam'}); }
  const t = today(), day = examToday(pl), done = !!ex.done[t];
  app.innerHTML = `<h1>📅 段考倒數</h1>` + (pl.left < 0
    ? `<div class="panel c"><p>考試日期（${esc(ex.date)}）已經過了，辛苦了！</p><div class="row c"><a class="btn" href="#/exam/edit">設定下一次段考</a></div></div>${masteryHTML(ex.sel)}`
    : `<div class="panel examhd"><div class="cdn">${pl.left ? `距離段考還有 <b>${pl.left}</b> 天` : '<b>今天就是考試日，加油！</b>'}</div><small>${esc(ex.date)}（${wday(ex.date)}）・範圍 ${pl.range.length} 章</small></div>
      <div class="panel today2"><h2>今天的 10 分鐘</h2><p>${day.all ? '🔁 總複習：整個範圍，最弱的章節先出' : '📘 ' + day.us.map(u => esc(u.t)).join('、')}</p>
        <a class="btn wide" href="#/exam/go">${done ? '✅ 今天完成了，再練一次' : '🚀 開始今天的 10 分鐘'}</a></div>
      <h2>每天的安排</h2><div class="panel"><ul class="plan">${pl.days.map(x => `<li class="${x.d === t ? 'cur' : x.d < t ? 'past' : ''}"><span class="pd">${md5(x.d)}（${wday(x.d)}）</span><span>${x.all ? '🔁 總複習' : x.us.map(u => esc(u.t)).join('、')}</span><span>${ex.done[x.d] ? '✅' : x.d < t ? '—' : ''}</span></li>`).join('')}<li class="${pl.left === 0 ? 'cur' : ''}"><span class="pd">${md5(ex.date)}（${wday(ex.date)}）</span><span>📝 考試日</span><span></span></li></ul></div>
      ${masteryHTML(ex.sel)}`) +
    `<div class="row c"><a class="btn ghost" href="#/exam/edit">✏️ 修改範圍或日期</a><button class="btn ghost danger" id="exclr">清除段考計畫</button></div>`;
  $('#exclr').onclick = () => { if (window.__fast || confirm('確定要清除段考計畫嗎？（作答紀錄不會刪除）')) { p.exam = {sel: [], date: '', from: '', done: {}}; save(); route(); } };
}

/* ---------- 雙人對戰：能量球推擠 ---------- */
function viewDuel() {
  app.innerHTML = `<h1>⚔️ 雙人對戰</h1><p class="mute">兩個人用同一台裝置，兩邊看到同一題。先點選答案，再按自己那邊的「確定」。<b>先答對的人</b>把能量球推向對手。<b>每題每人只能答一次</b>：答錯就失去這題的作答權，並看到為什麼錯；每題結束後，兩邊都會看到每個選項的說明。把球推到對方底線就贏了！<br>鍵盤：左邊玩家用 1 2 3 4 選、5 確定；右邊玩家用 7 8 9 0 選、－ 確定；Enter 進入下一題。手機請面對面坐。</p>` +
    `<div class="panel dadbox"><h2>👨 和爸爸挑戰</h2><p class="mute sm">題目自動取自${esc(DB.cur)}最弱的章節：<b>${dadUnits().map(u => esc(u.t)).join('、') || '（還沒有練習紀錄，會從下一站出題）'}</b>。${esc(DB.cur)}坐左邊先領先 1 格，答對的人把球往對方推；${esc(DB.cur)}答過的題目會記進錯題本和複習計畫，所以這場也是練習。</p><button class="btn" id="dad">開始和爸爸挑戰 ⚔️</button></div>
    <h2>或是自己選題目</h2>` + gradeChips() + pickerHTML() + `<button class="btn" id="go">開始對戰 ⚔️</button>`;
  const pool = bindPicker();
  $('#go').onclick = () => { const qs = pool().filter(q => !q.set); if (!qs.length) return toast('先選至少一個科目'); duel(qs); };
  $('#dad').onclick = () => { const qs = dadPool(); if (qs.length < 6) return toast('目前沒有足夠的題目'); duel(qs, {dad: true}); };
}
function dadUnits() {                            // 最弱的 3 個章節：待加強／還不穩的最先，不夠就用答對率最低的，再不夠用下一站
  const pool = SUBJECTS.flatMap(s => s.units.filter(inGrade)), us = pool.filter(u => weak(u.id).lv >= 2).sort(weakFirst);
  pool.filter(u => weak(u.id).n && !us.includes(u)).sort((a, b) => weak(a.id).acc - weak(b.id).acc).forEach(u => us.push(u));
  const nx = nextPick(); if (nx && !us.includes(nx)) us.push(nx);
  return us.slice(0, 3);
}
const dadPool = () => dadUnits().flatMap(u => u.all.filter(q => !q.set));
function duel(qs, opt) {
  const dad = !!(opt && opt.dad), GOAL = 5, list = shuffle(qs), KEYS = ['1234', '7890'], OKK = ['5', '-'], NAMES = dad ? ['🧒 ' + DB.cur, '👨 爸爸'] : ['🟥', '🟦'];
  let pos = dad ? 1 : 0, qi = 0, over = false, left = 120, opts = [[], []], out = [false, false], picks = [-1, -1], sel = [-1, -1], solved = false;
  document.body.classList.add('playing');
  app.innerHTML = `<div class="duel"><div class="dbar"><a href="#/duel" class="hx">✕</a><span>${esc(NAMES[0])}</span><div class="track"><i id="orb">⚡</i></div><span>${esc(NAMES[1])}</span><b class="timer" id="dt">${left}</b></div>
    <div class="dsides"><div class="dside a" id="d0"></div><div class="dmid" id="dmid" hidden><button class="btn pulse" id="dnx">下一題 →</button></div><div class="dside b" id="d1"></div></div></div>`;
  const cq = () => list[qi];                       // 每題只出一次；題目出完就比誰的球推得遠
  const side = k => { const q = cq(); opts[k] = shuffle([q.right, ...q.wrongs]);
    $('#d' + k).innerHTML = `<div class="dq">${esc(q.q)}</div>${opts[k].map((o, i) => `<button class="opt" data-k="${k}" data-i="${i}"><span class="k">${KEYS[k][i]}</span><span class="ot">${esc(o)}</span></button>`).join('')}<button class="btn dcf" data-k="${k}" disabled>先選答案</button><div class="dmsg" id="m${k}" aria-live="polite"></div>`; };
  const orb = () => { $('#orb').style.left = (50 + pos * 45 / GOAL) + '%'; };
  const draw = () => { out = [false, false]; picks = [-1, -1]; sel = [-1, -1]; solved = false; side(0); side(1); orb(); $('#dmid').hidden = true; $$('.dside').forEach(d => d.classList.remove('out', 'won')); };
  const end = w => { over = true; stopTimer(); document.onkeydown = null; sfx.win(); confetti();
    const d = daily(), bonus = dad && w === 0 && !d.dadWin; if (bonus) { d.dadWin = 1; P().coins += 20; save(); }      // 贏爸爸：每天第一次 +20 ✨
    app.innerHTML = `<div class="quiz"><div class="panel result"><div class="big">${dad ? (w === 0 ? '🧒' : w === 1 ? '👨' : '🤝') : w === 0 ? '🟥' : w === 1 ? '🟦' : '🤝'}</div><h1>${dad ? (w === 0 ? esc(DB.cur) + ' 打敗爸爸了！' : w === 1 ? '爸爸險勝！' : '平手！') : w === 0 ? '左邊（紅隊）獲勝！' : w === 1 ? '右邊（藍隊）獲勝！' : '平手！'}</h1>
      ${dad ? `<p class="mute">${esc(DB.cur)}答過的題目都已經記進作答紀錄，答錯的會在錯題本和每日複習再出現。${bonus ? '<br>贏爸爸獎勵　星塵 <b>+20 ✨</b>' : ''}</p>` : ''}
      <div class="row c"><button class="btn" id="again">再比一場</button><a class="btn ghost" href="#/duel">重新設定</a><a class="btn ghost" href="#/">回星圖</a></div></div></div>`;
    $('#again').onclick = () => duel(dad ? dadPool() : qs, opt); };
  const solve = w => {                           // 這一題結束：兩邊都公布每個選項的對錯原因
    solved = true;
    [0, 1].forEach(k => {
      const d = $('#d' + k); d.classList.remove('out'); revealOpts(d, cq(), opts[k], picks[k]); const cf = $('.dcf', d); if (cf) cf.remove();
      $('#m' + k).innerHTML = w === k ? '<b class="ok">✔ 答對了！能量球往前推一格。</b>看看其他選項為什麼錯。'
        : w === -1 ? '<b class="no">兩邊都答錯了。</b>看看每個選項的說明。'
        : picks[k] >= 0 ? '<b class="no">✘ 你答錯了，對手答對了。</b>看看每個選項的說明。'
        : '對手先答對了。看看每個選項的說明。';
    });
    $('#dnx').textContent = Math.abs(pos) >= GOAL || qi + 1 >= list.length ? '查看結果 →' : '下一題 →'; $('#dmid').hidden = false;
  };
  const choose = (k, i) => {                     // 第一步：點選答案（還可以改）
    if (over || solved || out[k] || i < 0 || i >= opts[k].length) return;
    sel[k] = i; const d = $('#d' + k); $$('.opt', d).forEach(b => b.classList.toggle('sel', +b.dataset.i === i));
    const cf = $('.dcf', d); cf.disabled = false; cf.textContent = `確定 ✔（${OKK[k] === '-' ? '－' : OKK[k]}）`; sfx.tap();
  };
  const hit = k => {                               // 第二步：按「確定」才判定
    const i = sel[k]; if (over || solved || out[k] || i < 0) return;
    const q = cq(), o = opts[k][i]; picks[k] = i;
    if (dad && k === 0 && q.id) record(q, o === q.right, o);                 // 和爸爸挑戰：孩子的作答也算進紀錄
    if (o === q.right) { pos += k === 0 ? 1 : -1; sfx.zap(); buzz(true); orb(); $('#d' + k).classList.add('won'); return solve(k); }
    out[k] = true; sfx.no(); buzz(false);
    const d = $('#d' + k); d.classList.add('out'); $$('.opt', d).forEach(b => { b.disabled = true; b.classList.remove('sel'); }); $(`.opt[data-i="${i}"]`, d).classList.add('wrong', 'mine'); $('.dcf', d).disabled = true;
    $('#m' + k).innerHTML = `<b class="no">✘ 「${esc(o)}」不對</b>：${esc(whyOf(q, o))}<br><span class="mute">這題你不能再答了，換對手作答。</span>`;
    if (out[0] && out[1]) solve(-1);
  };
  $('#dnx').onclick = () => { if (over || !solved) return; if (Math.abs(pos) >= GOAL) return end(pos > 0 ? 0 : 1); if (++qi >= list.length) return end(pos > 0 ? 0 : pos < 0 ? 1 : 2); draw(); };
  $('.dsides').onclick = e => { const c = e.target.closest('.dcf'); if (c) return hit(+c.dataset.k); const b = e.target.closest('.opt'); if (b) choose(+b.dataset.k, +b.dataset.i); };
  document.onkeydown = e => {
    if (e.key === 'Enter') { if (solved) { e.preventDefault(); $('#dnx').click(); } return; }
    if (e.key.length !== 1) return;
    const k = OKK.indexOf(e.key); if (k >= 0) return hit(k);
    const a = KEYS[0].indexOf(e.key), b = KEYS[1].indexOf(e.key); if (a >= 0) choose(0, a); else if (b >= 0) choose(1, b);
  };
  timerId = setInterval(() => { if (solved || over) return; left--; const t = $('#dt'); if (t) t.textContent = left; if (left <= 0) end(pos > 0 ? 0 : pos < 0 ? 1 : 2); }, 1000);
  draw();
}

/* ---------- 圖鑑 ---------- */
function viewCodex(uid) {
  const u = uid && UNITS[uid];
  if (u) {
    const s = subj(u.sid), L = LESSONS[uid] || {cards: []};
    app.innerHTML = `<a class="back" href="#/codex">← 回圖鑑</a>${isGold(uid) ? cardHTML(uid) : ''}<section class="mission" style="--c:${s.color}"><div class="mhead">${planet(u, true)}<div><div class="mtag">${CN[u.g]}年級${u.s}學期・${esc(s.name)}</div><h1>${esc(u.t)}</h1><div class="mst">${starRow(stars(uid))}</div></div></div>
      ${L.cards.map(c => `<div class="note"><h3>${c.e || ''} ${esc(c.t)}</h3><div class="lb">${md(c.b)}</div>${c.flip ? '<ul>' + c.flip.map(f => `<li><b>${md(f[0])}</b>：${md(f[1])}</li>`).join('') + '</ul>' : ''}</div>`).join('')}
      ${L.game && L.game.recap ? `<div class="exp good">🧠 ${md(L.game.recap)}</div>` : ''}
      <div class="row c" style="margin-top:12px"><a class="btn" href="#/u/${uid}">前往這顆星球 🚀</a></div></section>`;
    return;
  }
  app.innerHTML = `<h1>📔 星球圖鑑</h1><p class="mute sm">探索過的星球會留下重點筆記，考前可以回來翻。</p>` + gradeChips() + SUBJECTS.map(s => {
    const us = s.units.filter(inGrade); if (!us.length) return '';
    return `<h2>${s.icon} ${esc(s.name)}</h2><div class="cdx">` + us.map(v => { const n = stars(v.id);
      return `<a class="cx ${n ? '' : 'lock'}" href="#/${n ? 'codex' : 'u'}/${v.id}">${planet(v)}<b>${esc(v.t)}</b><small>${n ? starRow(n) : '尚未探索'}</small></a>`; }).join('') + '</div>'; }).join('');
}

/* ---------- 我的（進度、機庫、備份） ---------- */
function mineHTML() {                            // 「我的」頁：選錯次數最多的錯誤選項（前 5 個），附上那個選項的錯誤原因
  const p = P(), mis = Object.keys(p.miss).filter(id => QS[id]).map(id => ({q: QS[id], t: topMiss(QS[id])})).filter(x => x.t).sort((a, b) => b.t.n - a.t.n).slice(0, 5);
  return mis.length ? `<div class="panel"><ul class="wl">${mis.map(({q, t}) => `<li><div>${esc(q.q)}</div><div class="miss">🤔 你選了「<b>${esc(t.opt)}</b>」${t.n > 1 ? `（${t.n} 次）` : ''}<br><span class="sm">為什麼不對：${esc(t.why)}</span></div><div class="a">✔ 正確答案：${esc(q.right)}</div><a class="sm" href="#/u/${q.uid}">🪐 ${esc(subj(q.sid).name)}・${esc(UNITS[q.uid].t)}</a></li>`).join('')}</ul></div>`
    : '<div class="panel mute">還沒有紀錄。答錯的時候，這裡會整理出你最常掉進去的陷阱，考前看一遍就知道要注意什麼。</div>';
}
let meTab = 'ship', FLASH = '';                    // FLASH：剛升級的那張卡片（閃一下）
let REVENGE = null;                                // 剛才輸掉的戰鬥 {who, href, name, e}：輸的那位艦長的機庫顯示「回去復仇」（不存檔，打贏任何一場就清掉）

/* 機庫：太空船／護盾／稱號與徽章 */
function badgesOf(p) {
  const lit = Object.keys(p.core).filter(id => UNITS[id] && stars(id) === 3).length, mc = mastCount(), B = [
    ['🔥', '連續 3 天', p.maxStreak >= 3], ['🔥', '連續 7 天', p.maxStreak >= 7], ['🌋', '連續 30 天', p.maxStreak >= 30],
    ['⏱', '今日 10 分鐘 ×5 天', p.t10.n >= 5], ['⏱', '今日 10 分鐘 ×20 天', p.t10.n >= 20],
    ['🌟', '點亮 10 顆星球', lit >= 10], ['🌟', '點亮 30 顆星球', lit >= 30],
    ['🏅', '第一次精熟', mc >= 1], ['📝', '答對 100 題', p.right >= 100], ['📚', '答對 500 題', p.right >= 500]];
  SUBJECTS.forEach(s => B.push([s.icon, s.name + '達人（精熟 3 章）', s.units.filter(u => isGold(u.id)).length >= 3]));
  return B;
}
function hangarHTML(p) {
  const tabs = [['ship', '🚀 太空船'], ['mod', '⚙️ 升級' + (p.rpg.sp ? `<b class="tdot">${p.rpg.sp}</b>` : '')], ['shield', '🛡️ 護盾'], ['title', '🏅 稱號與徽章']];
  const head = `<div class="chips mtabs" role="tablist">${tabs.map(([k, n]) => `<button class="chip ${meTab === k ? 'on' : ''}" role="tab" aria-selected="${meTab === k}" data-tab="${k}">${n}</button>`).join('')}</div>`
    + (REVENGE && REVENGE.who === DB.cur ? `<div class="panel revg"><span>⚔️ 剛才輸給了 ${REVENGE.e} <b>${esc(REVENGE.name)}</b>。升級或換好太空船了嗎？</span><a class="btn sm" href="${REVENGE.href}">回去復仇 ${REVENGE.e}</a></div>` : '');
  if (meTab === 'mod') return head + rpgHTML(p);
  if (meTab === 'shield') {
    const full = p.shields >= HABIT.MAX_SHIELDS;
    return head + `<div class="panel"><div class="shieldrow"><span class="shn">🛡️ × ${p.shields}</span><button class="btn" id="buysh" ${full || p.coins < HABIT.SHIELD_COST ? 'disabled' : ''}>${full ? '護盾已經滿了' : `用 ${HABIT.SHIELD_COST} ✨ 買 1 個`}</button></div>
      <p class="mute sm">連續天數只要漏掉一天，護盾會自動出動：扣掉 1 個，連續天數照樣保住。（一次漏幾天就扣幾個；護盾不夠就從第 1 天重新開始，已有的護盾不會被扣。）最多帶 ${HABIT.MAX_SHIELDS} 個。每天三項每日任務全完成，還會免費送你 1 個。<br>目前連續 <b>${p.streak}</b> 天・歷史最長 <b>${p.maxStreak}</b> 天。</p></div>`;
  }
  if (meTab === 'title') {
    const mc = mastCount(), ti = HABIT.titleOf(mc), got = Object.keys(p.mast).filter(id => UNITS[id]).sort((a, b) => p.mast[b].localeCompare(p.mast[a])), B = badgesOf(p);
    return head + `<div class="panel"><div class="ttlbig">🏅 ${esc(ti.name)}</div><p class="mute sm">精熟 <b>${mc}</b> 個章節。${ti.next ? `再精熟 <b>${ti.next.need}</b> 個章節，就能得到「${esc(ti.next.name)}」。` : '已經是最高稱號了！'}<br>精熟＝這一章最近至少作答 10 次、答對率 80% 以上、而且沒有錯題。精熟過的章節會永遠保留圖鑑卡。</p>
      <div class="ttls">${HABIT.TITLES.map(([n, name]) => `<span class="ttlc ${mc >= n ? 'on' : ''}">${mc >= n ? '🏅' : '🔒'} ${esc(name)}<small>${n ? `精熟 ${n} 章` : '起始'}</small></span>`).join('')}</div></div>
      <div class="panel"><h3>徽章（${B.filter(b => b[2]).length} / ${B.length}）</h3><div class="bdgs">${B.map(([e, n, on]) => `<span class="bdg ${on ? 'on' : ''}" title="${esc(n)}"><i>${on ? e : '🔒'}</i><small>${esc(n)}</small></span>`).join('')}</div></div>
      <div class="panel"><h3>圖鑑卡收藏（${got.length} / ${Object.keys(UNITS).length}）</h3>${got.length ? `<div class="gcards">${got.map(cardHTML).join('')}</div>` : '<p class="mute">還沒有卡片。把一個章節練到「精熟」，就能解鎖那一章的圖鑑卡，上面有一句重點和稀有度。</p>'}</div>`;
  }
  return head + `<div class="panel hangar">${SHIPS.map(([e, cost]) => { const own = p.ships.includes(e), s = RPG.shipOf(e);   // 每艘船的屬性與專屬被動在 js/rpg.js 的 SHIP_STATS
    return `<button class="shipb ${p.ship === e ? 'on' : ''}" data-ship="${e}" data-cost="${cost}"><span>${e}</span><b class="shnm">${esc(s.name)}</b><small class="sst">火力 ${s.atk}・愛心 +${s.hp}・爆擊 ×${s.combo}</small><small class="spas">${esc(s.pdesc)}</small><small class="sult">⚡ 大招：${RPG.ULTS[s.ult].ic} ${RPG.ULTS[s.ult].name}</small><small class="sbuy">${p.ship === e ? '✅ 使用中' : own ? '點擊使用' : cost + ' ✨'}</small></button>`; }).join('')}</div>
    <p class="mute sm">每艘太空船的火力、愛心、爆擊倍率、專屬被動和 ⚡ 大招都不一樣，換船會直接改變 Boss 戰的能力。大招 Lv.${RPG.unlockLv('ult')} 解鎖：🔆 雷射齊射直接打掉迷霧獸 25% 的 HP；🛡️ 護盾過載回 1 顆愛心、下一題答對傷害 ×2。想再變強，到「⚙️ 升級」用技能點強化模組。</p>`;
}
function bindHangar(p) {
  $$('[data-tab]').forEach(b => { b.onclick = () => { meTab = b.dataset.tab; sfx.tap(); history.replaceState(null, '', '#/me/' + meTab); viewMe(); }; });
  $$('[data-up]').forEach(b => { b.onclick = () => {          // 機庫升級：技能點＋星塵＋星核（規則在 js/rpg.js）
    const [kind, key] = b.dataset.up.split(':'), r = RPG.upgrade(p, kind, key); if (!r.ok) return toast(r.why);
    bump('up'); save(); sfx.win(); FLASH = b.dataset.up;          // bump：每日遊戲目標「機庫升級」
    toast(`⬆ ${kind === 'mod' ? RPG.MODS[key].name : subjName(key) + '「' + RPG.PASSIVES[key].name + '」'} 升到 Lv.${kind === 'mod' ? p.rpg.mods[key] : p.rpg.passives[key]}！`);
    viewMe(); FLASH = ''; const el = $('.modc.flash'); if (el && el.scrollIntoView) el.scrollIntoView({block: 'center'}); }; });
  const h = $('.hangar'); if (h) h.onclick = e => { const b = e.target.closest('.shipb'); if (!b) return; const s = b.dataset.ship, cost = +b.dataset.cost;
    if (!p.ships.includes(s)) { if (p.coins < cost) return toast('星塵不夠，再多點亮幾顆星球吧！'); p.coins -= cost; p.ships.push(s); sfx.win(); }
    p.ship = s; save(); viewMe(); };
  const bs = $('#buysh'); if (bs) bs.onclick = () => {
    if (p.shields >= HABIT.MAX_SHIELDS) return toast(`護盾最多帶 ${HABIT.MAX_SHIELDS} 個`);
    if (p.coins < HABIT.SHIELD_COST) return toast('星塵不夠，再多完成幾個每日任務吧！');
    p.coins -= HABIT.SHIELD_COST; p.shields++; sfx.win(); save(); viewMe(); };
}

/* 機庫「⚙️ 升級」：四大模組、各科被動、等級解鎖。每張卡片都寫出「升級前 → 升級後」 */
const BA = (a, b) => `<span class="old">${a}</span> → <b class="new">${b}</b>`;
const pips = (L, max) => `<div class="pips" role="img" aria-label="第 ${L} 級，最高 ${max} 級">${'<i class="on"></i>'.repeat(L)}${'<i></i>'.repeat(Math.max(0, max - L))}</div>`;
function costHTML(p, c, label) {                 // 升級花費；不夠的那一項標紅
  const r = p.rpg, have = c.sid ? r.mats[c.sid] || 0 : RPG.totalMats(r.mats), it = (ok, t) => `<span class="${ok ? '' : 'lack'}">${t}</span>`;
  return `<div class="mcost">需要：${it(r.sp >= c.sp, `技能點 ${c.sp}`)}・${it(p.coins >= c.coins, `星塵 ${c.coins} ✨`)}${c.mats ? '・' + it(have >= c.mats, `${label}星核 ×${c.mats}（有 ${have}）`) : ''}</div>`;
}
function modBA(k, a, b) {                        // 模組升級前 → 升級後（b 省略＝已經最高級，只寫現在的數值）
  const v = (x, y) => b ? BA(x, y) : `<b class="new">${x}</b>`;
  if (k === 'atk') return `火力 ${v(a.atk, b && b.atk)}<small>每次命中 −${a.atk}${b ? ' → −' + b.atk : ''}・打倒一般 Boss（800 HP）最少命中 ${RPG.hitsToWin(a)}${b ? ' → ' + RPG.hitsToWin(b) : ''} 次（不算爆擊）</small>`;
  if (k === 'hp') return `愛心上限 ${v(3 + a.hearts, b && 3 + b.hearts)}<small>一般 Boss 戰（原本 3 顆）；星系守護者是 ${4 + a.hearts}${b ? ' → ' + (4 + b.hearts) : ''} 顆</small>`;
  if (k === 'crit') return `爆擊倍率 ${v('×' + a.combo, b && '×' + b.combo)}<small>瞄準命中金色區就爆擊：一次 −${Math.round(a.atk * a.combo)}${b ? ' → −' + Math.round(b.atk * b.combo) : ''}（正中央「完美」再多 0.5 倍）；減少動態時連續答對 ${a.critAt} 題以上爆擊</small>`;
  return `每答對一題充能 ${v(a.charge + '%', b && b.charge + '%')}<small>答對 ${Math.ceil(100 / a.charge)}${b ? ' → ' + Math.ceil(100 / b.charge) : ''} 題就能發動 ⚡ 艦船大招</small>`;
}
function modCard(p, k) {
  const r = p.rpg, d = RPG.MODS[k], L = r.mods[k] || 0, ck = RPG.check(p, 'mod', k), pv = RPG.preview(r, p.ship, 'mod', k);
  const body = ck.locked ? `<p class="mute sm">🔒 艦長 Lv.${RPG.unlockLv(d.need)} 解鎖大招之後才能升級。</p>`
    : ck.max ? `<div class="mba">${modBA(k, pv.a)}</div><span class="mx">已經升到最高級 ✨</span>` : `<div class="mba">${modBA(k, pv.a, pv.b)}</div>${costHTML(p, ck.cost, '任何一科的')}`;
  return `<div class="modc${FLASH === 'mod:' + k ? ' flash' : ''}" data-card="mod:${k}"><div class="mh"><span class="mic">${d.ic}</span><b>${d.name}</b><small>Lv.${L} / ${d.max}</small></div>${pips(L, d.max)}<p class="mute sm">${d.desc}</p>${body}
    ${ck.locked || ck.max ? '' : `<button class="btn sm" data-up="mod:${k}" ${ck.ok ? '' : 'disabled'}>${ck.ok ? '⬆ 升級' : esc(ck.why)}</button>`}</div>`;
}
function pasCard(p, sid) {
  const r = p.rpg, d = RPG.PASSIVES[sid], L = r.passives[sid] || 0, ck = RPG.check(p, 'pas', sid);
  const line = d.t.replace('{v}', ck.max ? `<b class="new">${d.v(L)}</b>` : BA(d.v(L), d.v(L + 1)));
  return `<div class="modc pasc${L ? ' on' : ''}${FLASH === 'pas:' + sid ? ' flash' : ''}" data-card="pas:${sid}"><div class="mh"><span class="mic">${subjIcon(sid)}</span><b>${esc(subjName(sid))}「${d.name}」</b><small>Lv.${L} / ${RPG.PAS_MAX}</small></div>${pips(L, RPG.PAS_MAX)}
    <div class="mba">${line}</div>${ck.locked ? '' : ck.max ? '<span class="mx">已經升到最高級 ✨</span>' : costHTML(p, ck.cost, subjName(sid))}
    ${ck.locked || ck.max ? '' : `<button class="btn sm" data-up="pas:${sid}" ${ck.ok ? '' : 'disabled'}>${ck.ok ? (L ? '⬆ 升級' : '📚 學習') : esc(ck.why)}</button>`}</div>`;
}
function rpgHTML(p) {
  const r = p.rpg, S = RPG.stats(r, p.ship), pasOn = RPG.has(r.lv, 'pas');
  const mats = RPG.SUBJECTS.filter(s => r.mats[s] > 0).map(s => `<span class="matc">${subjIcon(s)} ${esc(subjName(s))} ×${r.mats[s]}</span>`).join('');
  return `<div class="panel rpgtop"><div class="rpgh"><b>🎖️ 艦長 Lv.${r.lv}</b><span>技能點 <b class="spn">${r.sp}</b></span><span>星塵 <b>${p.coins} ✨</b></span></div>
    <div class="mats">🔮 星核：${mats || '<span class="mute sm">還沒有。精熟一個章節、或打倒星球的 Boss，就會掉落那一科的星核。</span>'}</div>
    <div class="power">目前戰力（${p.ship} ${esc(S.ship.name)}）：火力 <b>${S.atk}</b>・愛心 <b>+${S.hearts}</b>・爆擊 <b>×${S.combo}</b>${S.critPct ? `・幸運爆擊 <b>${S.critPct}%</b>` : ''}${S.ult ? `・⚡ ${RPG.ULTS[S.ultKind].name}（每題充能 <b>${S.charge}%</b>）` : ''}</div>
    <p class="mute sm">每升 1 級得到 1 點技能點。升級要用「技能點＋星塵＋星核」：精熟一個章節得到那一科的星核 3 顆；第一次打倒星球的 Boss 得到 2 顆，之後再打倒時全部答對，還有 1 顆；打倒進入狂暴階段的迷霧獸，再多 1 顆。模組可以用任何一科的星核，各科被動技能要用那一科的。</p></div>
    <h3>⚙️ 四大模組</h3><div class="mods">${RPG.MOD_KEYS.map(k => modCard(p, k)).join('')}</div>
    <h3>📚 各科被動技能${pasOn ? '' : `（艦長 Lv.${RPG.unlockLv('pas')} 解鎖）`}</h3><p class="mute sm">答到那一科的題目時才會發動：哪一科學得多、星核多，那一科的被動就練得強。</p>
    <div class="mods">${RPG.SUBJECTS.filter(s => subj(s)).map(s => pasCard(p, s)).join('')}</div>
    <h3>🔓 等級解鎖</h3><ul class="unl">${RPG.UNLOCKS.map(u => `<li class="${r.lv >= u.lv ? 'on' : ''}"><span>${r.lv >= u.lv ? '✅' : '🔒'} Lv.${u.lv}</span><b>${esc(u.name)}</b><small>${esc(u.desc)}</small></li>`).join('')}</ul>`;
}

/* 獎勵兌換：家長自訂真實獎勵和所需星塵；兌換、新增、刪除都要家長輸入密碼（只是擋住小朋友自己亂按，不是真正的加密） */
function askPin(msg, cb, mode) {                 // mode 'set'：設定（變更）密碼；沒有密碼時一律先設定
  const R = P().rewards, setting = mode === 'set' || !R.pin;
  const ov = document.createElement('div'); ov.className = 'ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="ovbox"><div class="dmas">👪</div><h2>家長確認</h2><p class="mute">${esc(msg)}</p>
    ${setting ? '<p class="mute sm">請家長自訂一組 3～8 位數字當密碼，之後兌換獎勵、新增或刪除獎勵都要輸入。這只是擋住小朋友自己亂按，不是真正的加密，請不要用重要的密碼。</p>' : ''}
    <label class="fld">${setting ? '設定家長密碼（3～8 位數字）' : '家長密碼'}<input type="password" inputmode="numeric" id="pin" maxlength="8" autocomplete="off"></label>
    <div class="row c"><button class="btn" id="pok">確認</button><button class="btn ghost" id="pno">取消</button></div></div>`;
  document.body.appendChild(ov);
  const pin = $('#pin', ov), done = () => ov.remove();
  const ok = () => {
    const v = pin.value.trim();
    if (!/^\d{3,8}$/.test(v)) return toast('請輸入 3～8 位數字');
    if (setting) R.pin = hash('jhq' + v);
    else if (R.pin !== hash('jhq' + v)) { toast('密碼不對'); pin.value = ''; return; }
    save(); done(); cb();
  };
  $('#pok', ov).onclick = ok; $('#pno', ov).onclick = done; pin.onkeydown = e => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') done(); };
  setTimeout(() => pin.focus(), 30);
}
function rewardsHTML(p) {
  const R = p.rewards;
  return `<div class="panel" id="rwd"><p class="mute sm">家長可以自訂真實獎勵（例如週末家庭電影）和所需星塵，小朋友存夠星塵就能兌換。兌換、新增、刪除都要家長輸入密碼。目前有 <b>${p.coins} ✨</b>。</p>
    ${R.list.length ? `<ul class="rwl">${R.list.map(r => `<li><span><b>${esc(r.name)}</b><small>${r.cost} ✨${p.coins < r.cost ? `（還差 ${r.cost - p.coins}）` : ''}</small></span><button class="btn sm" data-rd="${r.id}" ${p.coins < r.cost ? 'disabled' : ''}>兌換</button></li>`).join('')}</ul>` : '<p class="mute">還沒有獎勵。請家長在下面「家長設定」新增。</p>'}
    ${R.log.length ? `<details><summary class="sm">兌換紀錄（${R.log.length}）</summary><ul class="rwl log">${R.log.map(l => `<li><span>${md5(l.d)}　${esc(l.name)}</span><small>−${l.cost} ✨</small></li>`).join('')}</ul></details>` : ''}
    <details class="rpar"><summary>👪 家長設定</summary>
      <div class="row"><label class="fld">獎勵名稱<input type="text" id="rn" maxlength="20" placeholder="例如：週末家庭電影"></label><label class="fld">所需星塵<input type="number" id="rc" min="10" max="9999" step="10" placeholder="300"></label><button class="btn" id="radd">新增獎勵</button></div>
      ${R.list.length ? `<ul class="rwl">${R.list.map(r => `<li><span>${esc(r.name)}　<small>${r.cost} ✨</small></span><button class="btn ghost sm danger" data-rx="${r.id}">刪除</button></li>`).join('')}</ul>` : ''}
      <button class="btn ghost sm" id="rpin">${R.pin ? '變更家長密碼' : '設定家長密碼'}</button></details></div>`;
}
function bindRewards(p) {
  const R = p.rewards, box = $('#rwd'); if (!box) return;
  box.onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.rd) { const r = R.list.find(x => x.id === b.dataset.rd); if (!r) return;
      if (p.coins < r.cost) return toast('星塵還不夠');
      return askPin(`要兌換「${r.name}」嗎？會用掉 ${r.cost} ✨。請家長確認。`, () => {
        if (p.coins < r.cost) return toast('星塵還不夠');
        p.coins -= r.cost; R.log.unshift({d: today(), name: r.name, cost: r.cost}); R.log = R.log.slice(0, 50); save(); sfx.win(); confetti(); toast('🎁 兌換成功！'); viewMe(); }); }
    if (b.dataset.rx) { const r = R.list.find(x => x.id === b.dataset.rx); if (!r) return;
      return askPin(`要刪除獎勵「${r.name}」嗎？`, () => { R.list = R.list.filter(x => x.id !== r.id); save(); viewMe(); }); }
    if (b.id === 'radd') { const name = $('#rn').value.trim(), cost = Math.round(+$('#rc').value);
      if (!name) return toast('請輸入獎勵名稱'); if (!(cost >= 10 && cost <= 9999)) return toast('所需星塵請填 10～9999');
      if (R.list.length >= 12) return toast('最多 12 個獎勵');
      return askPin(`新增獎勵「${name}」（${cost} ✨）。`, () => { R.list.push({id: hash(name + Date.now() + R.list.length), name, cost}); save(); viewMe(); }); }
    if (b.id === 'rpin') return R.pin ? askPin('變更密碼：先輸入目前的密碼。', () => askPin('請輸入新的家長密碼。', () => { toast('密碼已更新'); }, 'set')) : askPin('第一次使用：請設定家長密碼。', () => { viewMe(); }, 'set');
  };
}
const SHIPS = Object.entries(RPG.SHIP_STATS).map(([e, s]) => [e, s.cost]);   // [emoji, 價格]：價格和屬性都在 js/rpg.js 的 SHIP_STATS
const FOLD = {};                                  // 「我的」頁收摺區塊的開關（換文字大小、升級後重畫也保持原樣）
const fold = (k, title, body) => `<details class="fold" data-fold="${k}" ${FOLD[k] ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
function viewMe(tab) {
  if (['ship', 'mod', 'shield', 'title'].includes(tab)) meTab = tab;   // #/me/mod：直接打開機庫的「升級」
  const p = P();
  const rows = SUBJECTS.map(s => {
    const got = s.units.reduce((n, u) => n + stars(u.id), 0), lit = s.units.filter(u => stars(u.id) === 3).length;
    const wr = Object.keys(p.wrong).filter(id => QS[id] && QS[id].sid === s.id).length, wk = s.units.filter(u => weak(u.id).lv === 3).length;
    return `<tr><td>${s.icon} ${esc(s.name)}</td><td>${lit} / ${s.units.length}</td><td>★ ${got} / ${s.units.length * 3}</td><td>${s.units.filter(u => isGold(u.id)).length ? '🏅 ' + s.units.filter(u => isGold(u.id)).length : '—'}</td><td>${wr}</td><td>${wk ? `<a href="#/review/${s.id}">🔴 ${wk} 章</a>` : '—'}</td></tr>`;
  }).join('');
  // 機庫放最上面（玩家最想看的）；詳細數據表格和設定收摺在後面
  app.innerHTML = heroHTML() + `<h1>🛠 機庫與艦船升級</h1>${hangarHTML(p)}
    <h2>🎁 獎勵兌換</h2>${rewardsHTML(p)}
    <h2>🧠 你最常選的錯誤想法</h2>${mineHTML()}
    ${fold('data', `📊 我的進度：各星系詳細數據<span class="mute sm">累計 ${p.done} 題</span>`, `<div class="panel tscroll"><table><tr><th>星系</th><th>點亮星球</th><th>能量核心</th><th>精熟</th><th>錯題</th><th>待加強</th></tr>${rows}</table></div>
    <div class="panel row"><span>累計練習 <b>${p.done}</b> 題・答對 <b>${p.right}</b>（${p.done ? Math.round(p.right / p.done * 100) : 0}%）</span><a class="btn ghost sm" href="#/report">📊 家長週報</a></div>`)}
    ${fold('set', '⚙️ 設定：文字大小、音量、震動、減少動態、教學', settingsHTML())}
    <h2>切換／新增使用者</h2><div class="panel row">
      <select id="who">${Object.keys(DB.profiles).map(n => `<option ${n === DB.cur ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <input type="text" id="nn" placeholder="新名字" maxlength="12"><button class="btn ghost" id="add">新增並切換</button></div>
    <h2>備份與還原</h2><div class="panel"><p class="mute sm">紀錄只存在這台裝置的瀏覽器裡。換裝置或清除瀏覽資料前，請先匯出備份。</p>
      <div class="row"><button class="btn ghost" id="exp">匯出備份檔</button><label class="btn ghost">匯入備份檔<input type="file" id="imp" accept=".json" hidden></label>
      <button class="btn danger" id="clr">清除「${esc(DB.cur)}」的紀錄</button></div></div>
    <p class="mute sm">資料版本：${esc(META.updated || '')}・${Object.keys(UNITS).length} 顆星球・${Object.keys(LABS).length} 個實驗室・${Object.keys(QS).length} 題</p>`;
  bindHangar(p); bindRewards(p); bindSettings();
  $$('details[data-fold]').forEach(d => d.addEventListener('toggle', () => { FOLD[d.dataset.fold] = d.open; }));
  $('#who').onchange = e => { DB.cur = e.target.value; save(); viewMe(); };
  $('#add').onclick = () => { const n = $('#nn').value.trim(); if (!n) return; DB.cur = n; P(); save(); viewMe(); };
  $('#exp').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(DB)], {type: 'application/json'})); a.download = '知識星航備份-' + today() + '.json'; a.click(); DB.bk = today(); save(); };
  $('#imp').onchange = async e => {
    try { const d = JSON.parse(await e.target.files[0].text()); if (!d.profiles) throw 0;
      const names = Object.keys(d.profiles); names.forEach(n => { DB.profiles[n] = SYNC.mergeProfile(DB.profiles[n], d.profiles[n]); });   // 合併而非覆蓋：同名的存檔取較大值、紀錄取聯集
      if (d.cur && DB.profiles[d.cur]) DB.cur = d.cur; DB.bk = today(); save(); alert(`匯入完成，已合併 ${names.length} 位使用者的紀錄（同名的不會覆蓋，會保留兩邊較多的紀錄）。`); viewMe(); }
    catch (err) { alert('這不是有效的備份檔'); }
  };
  $('#clr').onclick = () => { if (confirm('確定清除「' + DB.cur + '」的所有紀錄？此動作無法復原。')) { DB.profiles[DB.cur] = blank(); save(); viewMe(); } };
}

/* ---------- 提示詞 5：家長週報、備份提醒、設定、震動、30 秒教學 ---------- */
function buzz(ok) { if (DB.settings.vib && navigator.vibrate) navigator.vibrate(ok ? 25 : [60, 40, 60]); }
function applySettings() {
  document.documentElement.style.fontSize = DB.settings.font + '%';
  document.body.classList.toggle('calm', !!DB.settings.calm);
}
function backupHTML() {                          // 每 7 天提醒一次匯出備份（按「稍後再說」也會從今天起再等 7 天）
  const d = Math.max(0, SRS.daysBetween(DB.bk, today()));
  if (d < 7) return '';
  return `<div class="panel bkup" role="status"><b>💾 已經 ${d} 天沒有備份了</b><p class="mute sm">存檔只放在這台裝置的瀏覽器裡，換裝置、清除瀏覽資料或換瀏覽器就會消失。到「我的」頁匯出一份備份檔，存到雲端硬碟或傳給自己。</p><div class="row"><a class="btn sm" href="#/me">去匯出備份</a><button class="btn ghost sm" id="bkl">稍後再說</button></div></div>`;
}
app.addEventListener('click', e => { if (e.target.closest('#bkl')) { DB.bk = today(); save(); route(); } });

function settingsHTML() {
  const s = DB.settings, F = [[90, '小'], [100, '中'], [115, '大'], [130, '特大']];
  return `<div class="panel setp">
    <div class="srow"><span class="mute">文字大小</span><div class="chips">${F.map(([v, n]) => `<button class="chip ${s.font === v ? 'on' : ''}" data-font="${v}" aria-pressed="${s.font === v}">${n}</button>`).join('')}</div></div>
    <div class="srow"><span class="mute">音量</span><input type="range" id="vol" min="0" max="100" step="5" value="${Math.round(s.vol * 100)}" aria-label="音量"><b id="volv">${Math.round(s.vol * 100)}%</b></div>
    <div class="srow"><span class="mute">震動回饋</span><button class="chip ${s.vib ? 'on' : ''}" data-tog="vib" aria-pressed="${s.vib}">${s.vib ? '開' : '關'}</button>
      <span class="mute">減少動態效果</span><button class="chip ${s.calm ? 'on' : ''}" data-tog="calm" aria-pressed="${s.calm}">${s.calm ? '開' : '關'}</button></div>
    <p class="mute sm">系統若已開啟「減少動態效果」，這裡不用另外開也會減少動態。開啟後 Boss 戰不出現瞄準條，答對就直接結算（連續答對 3 題爆擊）。</p>
    <div class="row"><button class="btn ghost sm" id="tutb">📖 再看一次 30 秒教學</button></div></div>`;
}
function bindSettings() {
  const s = DB.settings;
  $$('[data-font]').forEach(b => { b.onclick = () => { s.font = +b.dataset.font; save(); applySettings(); sfx.tap(); viewMe(); }; });
  $$('[data-tog]').forEach(b => { b.onclick = () => { const k = b.dataset.tog; s[k] = !s[k]; save(); applySettings(); sfx.tap(); viewMe(); }; });
  const v = $('#vol'); if (v) { v.oninput = () => { s.vol = +v.value / 100; $('#volv').textContent = v.value + '%'; save(); }; v.onchange = () => sfx.tap(); }
  const t = $('#tutb'); if (t) t.onclick = () => tutorial(true);
}

/* 家長週報：數字來自 p.log（每天）與 p.miss／weak()（累計與章節），和「我的」頁用同一份資料 */
function reportData() {
  const p = P(), t = today(), w = SYNC.weekStats(p.log, t), start = SRS.addDays(t, -6);
  const us = SUBJECTS.flatMap(s => s.units.filter(inGrade)).filter(u => weak(u.id).lv >= 2).sort(weakFirst).slice(0, 3);
  const wrong = Object.keys(p.miss).filter(id => QS[id])
    .map(id => ({q: QS[id], n: p.miss[id].reduce((a, b) => a + (b || 0), 0), t: topMiss(QS[id])}))
    .filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3);
  return {p, t, w, start, us, wrong, hasLog: Object.keys(p.log).length > 0};
}
const shortD = d => d.slice(5).replace('-', '/');
function reportText(d) {                         // 純文字，方便貼進 LINE（不用粗體、表格）
  const {p, t, w, start, us, wrong} = d, L = [];
  L.push('📊 知識星航・家長週報', `孩子：${DB.cur}`, `期間：${shortD(start)}～${shortD(t)}（近 7 天）`, '────────');
  L.push(`練習：${w.n} 題（${w.active} / 7 天有練習）`, `答對率：${w.n ? Math.round(w.acc * 100) + '%' : '—'}`, `練習時間：約 ${w.mins} 分鐘`, '────────');
  L.push('最弱 3 章：');
  L.push(...(us.length ? us.map((u, i) => { const x = weak(u.id); return `${i + 1}. ${subj(u.sid).name}・${u.t}：最近答對 ${pct(x)}%（${x.n} 次）`; }) : ['目前沒有明顯比較弱的章節 👍']));
  L.push('────────', '錯最多的題目（累計）：');
  L.push(...(wrong.length ? wrong.map((x, i) => `${i + 1}. ${x.q.q}　錯選「${x.t ? x.t.opt : '—'}」${x.n} 次`) : ['還沒有錯題紀錄']));
  L.push('────────', `累計練習 ${p.done} 題，答對 ${p.right} 題（${p.done ? Math.round(p.right / p.done * 100) : 0}%）`);
  if (!d.hasLog) L.push('（每日紀錄是這次更新後才開始記錄，會慢慢累積）');
  return L.join('\n');
}
function viewReport() {
  const d = reportData(), {p, w, us, wrong} = d, acc = w.n ? Math.round(w.acc * 100) : 0;
  app.innerHTML = `<a class="back" href="#/me">← 回「我的」</a><h1>📊 家長週報</h1>
    <p class="mute sm">近 7 天（${md5(d.start)} ～ ${md5(d.t)}）的練習狀況。數字和「我的」頁用的是同一份紀錄。</p>
    <div class="rpt"><div><b>${w.n}</b><small>練習題數</small></div><div><b>${w.n ? acc + '%' : '—'}</b><small>答對率</small></div><div><b>${w.mins}</b><small>約幾分鐘</small></div><div><b>${w.active}/7</b><small>練習天數</small></div></div>
    ${d.hasLog ? '' : '<p class="mute sm">還沒有每日紀錄。這個功能是這次更新後才開始記錄，之後會慢慢累積。</p>'}
    <h2>最弱 3 章</h2><div class="panel">${us.length ? us.map(u => { const x = weak(u.id); return `<a class="rptrow" href="#/u/${u.id}"><span><b>${esc(u.t)}</b><small>${esc(subj(u.sid).name)}</small></span><em class="wk ${x.cls}">${x.label}</em><small>最近 ${x.n} 次答對 ${pct(x)}%</small></a>`; }).join('') : '<p class="mute">目前沒有明顯比較弱的章節 👍</p>'}</div>
    <h2>錯最多的題目（累計）</h2><div class="panel">${wrong.length ? `<ul class="wl">${wrong.map(x => `<li><div>${esc(x.q.q)}</div><div class="miss">錯選「<b>${esc(x.t ? x.t.opt : '—')}</b>」${x.n} 次${x.t ? `<br><span class="sm">為什麼不對：${esc(x.t.why)}</span>` : ''}</div></li>`).join('')}</ul>` : '<p class="mute">還沒有錯題紀錄。</p>'}</div>
    <h2>可以傳給家人的文字</h2><div class="panel"><pre class="rptx" id="rtx">${esc(reportText(d))}</pre><div class="row c"><button class="btn" id="cpy">📋 複製文字（貼到 LINE）</button></div><p class="mute sm" id="cpm" aria-live="polite"></p></div>
    <p class="mute sm">累計：練習 ${p.done} 題，答對 ${p.right} 題。</p>`;
  $('#cpy').onclick = () => {
    const txt = reportText(d), msg = $('#cpm');
    const fallback = () => {
      const ta = document.createElement('textarea'); ta.value = txt; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.remove();
      msg.textContent = ok ? '✔ 已複製，可以直接貼到 LINE' : '複製失敗，請長按上面的文字手動複製';
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(() => { msg.textContent = '✔ 已複製，可以直接貼到 LINE'; }, fallback);
    else fallback();
  };
}

/* 30 秒教學：用一題示範「選 → 確定作答 → 看說明 → 下一題」。每一步都要自己按，看完就略過或完成，DB.tut 記下來 */
function tutorial(force) {
  if (window.__fast && !force) return;            // 自動試玩時不擋畫面
  const Q = {q: '2 + 3 × 4 = ?', o: [
    {t: '20', ok: 0, why: '先算 2 + 3 得 5，再乘 4，得 20。忘了「先乘除、後加減」，所以錯。'},
    {t: '14', ok: 1, why: '先算 3 × 4 = 12，再加 2，得 14。乘除要先算，這個答案正確。'},
    {t: '24', ok: 0, why: '把加號當成乘號，算成 2 × 3 × 4。加號要最後才算，所以錯。'}]};
  const ov = document.createElement('div'); ov.className = 'ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', '30 秒教學');
  document.body.appendChild(ov);
  let pick = -1, step = 0;                          // step：0 選答案、2 看說明、3 完成
  const finish = () => { DB.tut = 1; save(); ov.remove(); };
  const labels = ['① 選答案', '② 確定作答', '③ 看說明', '④ 下一題'];
  const draw = () => {
    const cur = step === 0 ? 0 : step === 2 ? 2 : 3;
    const head = `<div class="tutst">${labels.map((s, i) => `<span class="${i === cur ? 'on' : i < cur ? 'done' : ''}">${s}</span>`).join('')}</div>`;
    let body;
    if (step < 3) {
      body = `<p class="tutm">${step === 0 ? '先點一個答案，選好會變色，還可以改。' : '每個選項為什麼對、為什麼錯，都寫在選項下面。看完再按「下一題」。'}</p>
        <div class="tutq">${esc(Q.q)}</div>` + Q.o.map((o, i) => {
          const cls = step === 0 ? (pick === i ? 'sel' : '') : (o.ok ? 'right' : pick === i ? 'wrong mine' : '');
          return `<button class="opt ${cls}" data-i="${i}" ${step === 0 ? '' : 'disabled'}><span class="k">${'ABC'[i]}</span><span class="ot">${esc(o.t)}${step === 2 ? `<span class="why"><b>${o.ok ? '✔ 正確' : '✘ 不對'}</b>：${esc(o.why)}</span>` : ''}</span></button>`;
        }).join('') +
        `<div class="row c">${step === 0 ? `<button class="btn" id="tcf" ${pick < 0 ? 'disabled' : ''}>${pick < 0 ? '先選一個答案' : '確定作答 ✔'}</button>` : '<button class="btn" id="tnx">下一題 →</button>'}</div>`;
    } else {
      body = `<div class="big">🎉</div><h2>教學完成！</h2><p class="mute">以後每一題都是這樣：<b>選 → 確定作答 → 看說明 → 下一題</b>。答錯也沒關係，看懂說明，錯題本會幫你複習。</p><div class="row c"><button class="btn" id="tdone">開始冒險 🚀</button></div>`;
    }
    ov.innerHTML = `<div class="ovbox wide tut"><div class="dmas">🧭</div><h2>30 秒教學</h2>${head}${body}<p class="c"><button class="linkish" id="tskip">略過教學</button></p></div>`;
  };
  ov.onclick = e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'tskip' || t.id === 'tdone') return finish();
    if (t.classList.contains('opt') && step === 0) { pick = +t.dataset.i; sfx.tap(); return draw(); }
    if (t.id === 'tcf' && step === 0 && pick >= 0) { step = 2; sfx.ok(); return draw(); }
    if (t.id === 'tnx' && step === 2) { step = 3; return draw(); }
  };
  draw();
}

/* ---------- 艦長升級彈窗：在結算畫面（或離開關卡後）一次顯示升了幾級、得到幾點技能點、解鎖了什麼 ---------- */
function celebrate() {
  if (!LVQ.length) return;
  const q = LVQ, r = P().rpg; LVQ = [];
  if (window.__fast) { (window.__lvlog = window.__lvlog || []).push(...q); return; }       // 自動試玩時只記錄，不擋畫面
  const ups = q.filter(x => !x.intro), intro = q.length > ups.length, gained = ups.reduce((a, x) => a + x.gained, 0);
  const un = intro ? RPG.UNLOCKS.filter(u => u.lv <= r.lv) : ups.flatMap(x => x.unlocks), nx = RPG.UNLOCKS.find(u => u.lv > r.lv), m = RPG.totalMats(r.mats);
  const old = $('.ov.lvup'); if (old) old.remove();
  const ov = document.createElement('div'); ov.className = 'ov lvup'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', intro ? '艦長系統上線' : '艦長升級');
  ov.innerHTML = `<div class="ovbox lvbox"><div class="lvburst" aria-hidden="true"></div><div class="lvic">🎖️</div>
    <h1>${intro ? '艦長系統上線！' : '艦長升級！'}</h1>
    <div class="lvnum">${ups.length ? `Lv.${ups[0].from} <span>→</span> ` : ''}<b>Lv.${r.lv}</b></div>
    <p>${intro ? `依你目前的經驗，你是 Lv.${r.lv} 艦長：可以用的技能點 <b>${r.sp}</b> 點${m ? `、星核 <b>${m}</b> 顆（依你精熟過的章節和打倒過的 Boss 補發）` : ''}。` : `技能點 <b>+${gained}</b>（目前 ${r.sp} 點）`}</p>
    ${un.length ? `<ul class="lvun">${un.map(u => `<li>🔓 <b>${esc(u.name)}</b><small>${esc(u.desc)}</small></li>`).join('')}</ul>` : ''}
    ${nx ? `<p class="mute sm">下一個解鎖：Lv.${nx.lv} ${esc(nx.name)}</p>` : ''}
    <div class="row c"><button class="btn" id="lvgo">🛠 去機庫升級</button><button class="btn ghost" id="lvok">繼續</button></div></div>`;
  document.body.appendChild(ov); sfx.win(); confetti();
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc1); }, esc1 = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc1);
  $('#lvok', ov).onclick = close;
  $('#lvgo', ov).onclick = () => { close(); meTab = 'mod'; if (location.hash === '#/me/mod') route(); else location.hash = '#/me/mod'; };
  setTimeout(() => { const b = $('#lvgo', ov); if (b) b.focus(); }, 50);
}

/* ---------- 路由 ---------- */
function route() {
  RUN++; stopTimer(); document.onkeydown = null;
  const [, r, a, b] = location.hash.split('/');
  const nav = ['s', 'u', 'play', 'mix', 'learn', 'quiz', 'sprint', 'today'].includes(r) ? 'home' : ['train', 'exam'].includes(r) ? 'review' : r === 'report' ? 'me' : (r || 'home');
  $$('[data-nav]').forEach(n => { const on = n.dataset.nav === nav; n.classList.toggle('on', on); if (on) n.setAttribute('aria-current', 'page'); else n.removeAttribute('aria-current'); });
  document.body.classList.toggle('playing', ['play', 'learn', 'quiz', 'mix', 'train', 'today'].includes(r) || (r === 'exam' && a === 'go'));
  window.__repark = null;
  syncMast(); lvCheck();                         // lvCheck：匯入備份等情況，經驗比已經發過技能點的等級多時補發
  const wn = Object.keys(P().wrong).filter(id => QS[id]).length, wb = $('#wbadge'); if (wb) { wb.textContent = wn > 99 ? '99+' : wn; wb.hidden = !wn; }
  if (r === 's') viewSubject(a); else if (r === 'u') viewUnit(a); else if (r === 'play') play(a, b || 'all');
  else if (r === 'learn') play(a, 'all'); else if (r === 'quiz') play(a, 'b');
  else if (r === 'mix') viewMix(a); else if (r === 'sprint') viewSprint(); else if (r === 'duel') viewDuel();
  else if (r === 'review') viewReview(a); else if (r === 'train') viewTrain(decodeURIComponent(a || '').split(','));
  else if (r === 'today') runToday(); else if (r === 'exam') viewExam(a, b);
  else if (r === 'codex') viewCodex(a); else if (r === 'wrong') viewWrong(); else if (r === 'me') viewMe(a); else if (r === 'report') viewReport(); else viewHome();
  window.scrollTo(0, 0);
  if (!document.body.classList.contains('playing')) celebrate();   // 離開關卡、匯入備份之後還沒看到的升級彈窗
}
app.addEventListener('click', e => {
  const g = e.target.closest('[data-grade]');
  if (g) { DB.grade = +g.dataset.grade; save(); return route(); }
  const a = e.target.closest('a[href^="#/"]');                    // 點到「目前這一頁」的連結也要重新開始
  if (a && a.getAttribute('href') === location.hash && !e.defaultPrevented) { e.preventDefault(); route(); }
});
const sndBtn = $('#snd');
const sndSync = () => { sndBtn.textContent = DB.mute ? '🔇' : '🔊'; };
sndBtn.onclick = () => { DB.mute = !DB.mute; save(); sndSync(); if (!DB.mute) sfx.tap(); };
sndSync();
window.addEventListener('hashchange', route);
window.__db = () => DB;                          // 給自動試玩讀寫目前的存檔（同一個物件，改完會被下一次 save() 寫入）
let rz = null, lastW = innerWidth;
window.addEventListener('resize', () => { if (Math.abs(innerWidth - lastW) < 2) return; lastW = innerWidth; clearTimeout(rz); rz = setTimeout(() => { if (window.__repark) window.__repark(); }, 200); });

/* ---------- 第一次登艦：取名字、選年級、看懂玩法 ---------- */
function onboard() {
  const ov = document.createElement('div'); ov.className = 'ov'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', '歡迎登艦');
  ov.innerHTML = `<div class="ovbox"><div class="dmas">🚀</div><h1>歡迎登艦，新任艦長！</h1>
    <p class="mute">知識星系被「遺忘迷霧」籠罩了。駕駛太空船降落每顆星球，完成三個關卡把它點亮：</p>
    <div class="how"><div><b>📡</b>探索<small>動手做實驗<br>收集知識碎片</small></div><div><b>🎮</b>試煉<small>小遊戲<br>加深印象</small></div><div><b>👾</b>Boss<small>用學到的知識<br>打敗迷霧獸</small></div></div>
    <label class="fld">艦長的名字<input type="text" id="obn" maxlength="12" autocomplete="off" value="${esc(DB.cur === '同學' ? '' : DB.cur)}" placeholder="例如：小美"></label>
    <div class="fld">你現在是<div class="chips" id="obg">${GRADES.slice(1).map(([g, n]) => `<button class="chip ${DB.grade === g ? 'on' : ''}" data-g="${g}">${n}</button>`).join('')}<button class="chip ${!DB.grade ? 'on' : ''}" data-g="0">全部都想看</button></div></div>
    <button class="btn wide" id="obgo">出發！🚀</button><p class="mute sm">之後可以在「我的」頁面修改，或新增其他使用者。</p></div>`;
  document.body.appendChild(ov);
  $('#obg', ov).onclick = e => { const b = e.target.closest('[data-g]'); if (!b) return; DB.grade = +b.dataset.g; $$('#obg .chip', ov).forEach(c => c.classList.toggle('on', c === b)); sfx.tap(); };
  $('#obgo', ov).onclick = () => {
    const n = $('#obn', ov).value.trim();
    if (n && n !== DB.cur) {
      if (!DB.profiles[n]) { DB.profiles[n] = DB.profiles[DB.cur] || blank(); const rest = {}; Object.keys(DB.profiles).forEach(k => { if (k !== DB.cur) rest[k] = DB.profiles[k]; }); DB.profiles = rest; }
      DB.cur = n;
    }
    DB.seen = 1; save(); ov.remove(); sfx.win(); route(); if (!DB.tut) tutorial();
  };
  setTimeout(() => { const i = $('#obn', ov); if (i && innerWidth > 640) i.focus(); }, 50);
}
loadBank().then(() => {
  $('#bankInfo').textContent = `${Object.keys(UNITS).length} 顆星球・${Object.keys(LABS).length} 個互動實驗室・${Object.keys(QS).length} 題・最後更新 ${META.updated || ''}`;
  P(); save(); applySettings(); route();
  if (!DB.seen) onboard(); else if (!DB.tut) tutorial();
}).catch(err => { app.innerHTML = '<p class="loading">載入失敗，請重新整理頁面。<br><span class="sm">' + esc(err.message) + '</span></p>'; });
})();
