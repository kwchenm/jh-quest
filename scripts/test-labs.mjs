// 實驗室自動測試：每個任務「進入時尚未達成」、「套用解法後達成」，答錯原因（why）與判定後的畫面、控制項都不會出錯；
// 各種答錯的樣子都要給得出具體的漸進提示（LABNUDGE，第 1、2 次答錯時顯示）
import '../js/labs.js';
import '../js/labs2.js';
import '../js/labs3.js';
import { readJSON } from './validate.mjs';
const L = globalThis.LABS, errs = [];
const man = readJSON('manifest.json');
const units = new Set(man.subjects.flatMap(s => readJSON(s.file).units.map(u => u.id)));
const bad = v => /NaN|undefined|\[object/.test(String(v));
const ctrls = (lab, s) => typeof lab.ctrl === 'function' ? lab.ctrl(s) : (lab.ctrl || []);
let nm = 0;
for (const id of Object.keys(L)) {
  if (!units.has(id)) errs.push(`${id}: 找不到對應單元`);
  const lab = L[id];
  try {
    if (!lab.name || !lab.intro || !lab.missions.length) errs.push(`${id}: 缺少 name / intro / missions`);
    const s = lab.init();
    lab.missions.forEach((m, i) => {
      nm++; s.mi = i; if (m.set) m.set(s);
      const tag = `${id} 任務${i + 1}`;
      if (bad(lab.view(s))) errs.push(`${tag}: view 有 NaN/undefined`);
      (lab.read ? lab.read(s) : []).forEach(r => { if (bad(r[0]) || bad(r[1])) errs.push(`${tag}: read 有問題 → ${r}`); });
      ctrls(lab, s).forEach(c => {
        if (!c.type && (c.min === undefined || c.max === undefined || s[c.k] === undefined)) errs.push(`${tag}: 滑桿 ${c.k} 設定不完整`);
        if (!c.type && c.fmt && bad(c.fmt(s[c.k]))) errs.push(`${tag}: 滑桿 ${c.k} 的 fmt 有問題`);
        if (c.type === 'choice' && s[c.k] !== '' && !c.opts.some(o => o[0] === s[c.k])) errs.push(`${tag}: 選項 ${c.k} 目前的值 ${s[c.k]} 不在選項中`);
      });
      if (m.ok(s)) errs.push(`${tag}: 一進入就已經達成`);
      if (!m.sol) { errs.push(`${tag}: 沒有 sol`); return; }
      if (m.why !== undefined) { const w = typeof m.why === 'function' ? m.why(s) : m.why; if (!w || bad(w)) errs.push(`${tag}: why 有問題`); }
      m.sol(s);
      if (!m.ok(s)) errs.push(`${tag}: 套用解法後仍未達成`);
      const say = typeof m.say === 'function' ? m.say(s) : m.say; if (!say || bad(say)) errs.push(`${tag}: say 有問題`);
      if (typeof m.hint === 'function') m.hint(s);
      if (bad(lab.view(s))) errs.push(`${tag}: 完成後 view 有問題`);
      if (lab.read) lab.read(s);
      s.judged = true; s.right = true;                     // 按下「確定作答」後的畫面
      if (bad(lab.view(s))) errs.push(`${tag}: 判定後 view 有問題`);
      (lab.read ? lab.read(s) : []).forEach(r => { if (bad(r[0]) || bad(r[1])) errs.push(`${tag}: 判定後 read 有問題 → ${r}`); });
      s.judged = false; s.right = false;
    });
    // 按鈕、開關不會丟出例外
    const t = lab.init(); t.mi = 0; if (lab.missions[0].set) lab.missions[0].set(t);
    ctrls(lab, t).forEach(c => { if (c.type === 'btn') c.run(t); if (c.type === 'toggle') { t[c.k] = !t[c.k]; if (c.run) c.run(t); } });
    lab.view(t);
  } catch (e) { errs.push(`${id}: 例外 ${e.message}`); }
}
// 漸進提示：剛進入、每個滑桿推到兩端、每個選項、每個開關、每個按鈕、點每個目標，只要還不對，兩個層級的提示都要具體（不能空白或只說「有一個地方」）
const N = globalThis.LABNUDGE, cp = o => JSON.parse(JSON.stringify(o));
let nw = 0;
for (const id of Object.keys(L)) {
  const lab = L[id];
  lab.missions.forEach((m, i) => {
    const tag = `${id} 任務${i + 1}`;
    try {
      const s0 = lab.init(); s0.mi = i; if (m.set) m.set(s0);
      const st = [['剛進入', cp(s0)]];
      ctrls(lab, s0).forEach(c => {
        if (c.type === 'btn') { const u = cp(s0); c.run(u); st.push([`按「${c.label}」`, u]); }
        else if (c.type === 'toggle') { const u = cp(s0); u[c.k] = !u[c.k]; if (c.run) c.run(u); st.push([`切換「${c.label}」`, u]); }
        else if (c.type === 'choice') c.opts.forEach(o => { const u = cp(s0); u[c.k] = o[0]; st.push([`${c.label}選${o[1]}`, u]); });
        else [c.min, c.max].forEach(v => { const u = cp(s0); u[c.k] = v; st.push([`${c.label}＝${v}`, u]); });
      });
      if (lab.tap) [...new Set([...lab.view(s0).matchAll(/data-tap="([^"]+)"/g)].map(x => x[1]))].forEach(t => { const u = cp(s0); lab.tap(u, t); st.push([`點 ${t}`, u]); });
      st.forEach(([how, u]) => {
        u.mi = i; if (m.ok(u)) return; nw++;
        [1, 2].forEach(lv => { const r = N(lab, u, lv);
          if (!r || bad(r) || /null|有一個數字|有一個地方/.test(r)) errs.push(`${tag}（${how}）: 第 ${lv} 次答錯的提示不夠具體 → ${r || '（空白）'}`); });
      });
      const ok = cp(s0); m.sol(ok); if (N(lab, ok, 2)) errs.push(`${tag}: 已經答對卻還給提示`);
    } catch (e) { errs.push(`${tag}: 提示出現例外 ${e.message}`); }
  });
}
for (const u of units) if (!L[u]) errs.push(`${u}: 這個單元還沒有實驗室`);
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log(`OK：${Object.keys(L).length} 個實驗室、${nm} 個任務全部可完成；${nw} 種答錯的樣子都有漸進提示。`);
