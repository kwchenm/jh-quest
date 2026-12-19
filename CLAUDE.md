# 維護鐵則（國中知識星航 jh-quest）

給國中七～九年級學生用的純靜態學習遊戲，推送到 `main` 會自動部署到 GitHub Pages（https://kwchenm.github.io/jh-quest/ ）。修改任何東西之前先讀完這份規則；這些規則優先於「順手改一下」。

## 1. 不可破壞既有存檔

- localStorage 鍵是 `'jhq-v1'`（`js/app.js` 的 `KEY`），**不可更改**。
- 另外有一個獨立的鍵 `'jhq-vc'`（`js/counter.js`，點閱計數用：最後一次算進去的日期，或 `'off'` 代表這台裝置不計）。它**不在** `jhq-v1` 的存檔裡，也不會進備份、匯出或合併；不要把它併進存檔。
- 結構：`DB = {cur, grade, profiles: {名字: 個人存檔}, last, mute, seen, settings, bk, tut}`。
  - `last`：上次進入的科目。`mute`：音效開關。`seen`：看過登艦引導。
  - `settings`：{font（文字大小 %）, vol（音量 0～1）, vib（震動回饋）, calm（減少動態）}，在「我的」頁設定，預設值在 `app.js` 初始化時補上。`calm`（或系統的減少動態）也會關掉 Boss 戰的瞄準條和試煉裡落下的隕石，改成直接結算（`actOK()`）。
  - `bk`：上次匯出備份（或按了「稍後再說」）的日期，每 7 天在首頁提醒一次。舊存檔第一次載入時設為當天。
  - `tut`：已看過或略過 30 秒教學（`tutorial()`）。
- 個人存檔欄位：`xp, coins, streak, lastDay, core, wrong, best, at, done, right, ship, ships, daily, ust, rv, bq, srs, miss, t10, exam, shields, maxStreak, rewards, mast, hist, log, rpg`。
  - `core`：{單元 id: {e, g, b}}，三個能量核心。
  - `wrong`：{題目 id: 剩幾次答對才消失}，就是錯題本。
  - `best`：{'sprint' + 年級: 迷霧突襲最佳紀錄, 'g' + 單元 id: 試煉最高分}。備份合併時每個鍵取較大值。
  - `at`：{科目 id: 單元 id}，太空船停在哪顆星球。
  - `daily`：{d, t10, rev, lit, got, goal, dadWin…}，每日任務（每天重設）。`got` 記哪些任務領過（`got.all`＝三項學習任務全完成、護盾已送；`got.goal`＝今天的遊戲目標完成了）。任務清單在 `app.js` 的 `QUESTS`。
    - `goal`：今天的遊戲目標的鍵（`js/habit.js` 的 `GOALS`、`goalOf()`），第一次用到時才抽（`goalNow()`），當天不再改變；沒有這個欄位時自動補抽。
    - 計數 `boss / game / right / ult / up / crit`：打倒迷霧獸、完成實驗室或試煉、戰鬥答對、發動大招、機庫升級、Boss 戰爆擊（`bump(鍵)`），只有遊戲目標用到其中一個時才發獎。備份合併同一天時逐欄取大。
  - `ust`：{單元 id: {n, r, h}}，章節作答紀錄：`n` 是總作答次數，`r` 是總答對次數，`h` 是最近 20 次對錯（`'1'` 代表對、`'0'` 代表錯的字串）。
  - `rv`：{sel, n, note}，章節複習的選擇、題數、要不要先複習重點。
  - `bq`：{單元 id: [題目 id, …]}，最近 Boss 戰出過的題目（最新的在前，最多 60 個），用來輪換題目。
  - `srs`：{題目 id: {box: 1～5, due: 'YYYY-MM-DD'}}，間隔複習卡片（邏輯在 `js/srs.js`）。沒有 `srs` 的舊存檔，第一次載入時把 `wrong` 裡的題目轉成 `{box: 1, due: 今天}`；`wrong` 本身不動、意思不變。
  - `miss`：{題目 id: [選錯誤選項 1、2、3 的次數]}，迷思分析用。索引對應題目的錯誤選項欄位，所以**調換錯誤選項的順序會讓統計對不上**。
  - `t10`：{d, n}，今日 10 分鐘最後完成的日期、總共完成幾天。
  - `exam`：{sel, date, from, done}，段考倒數的章節範圍、考試日期、計畫開始日、{日期: 1} 哪幾天做完。
  - `shields`：連續天數護盾數量（0～3）。`maxStreak`：歷史最長連續天數（徽章用，由 `streak` 推算）。
  - `rewards`：{list: [{id, name, cost}], log: [{d, name, cost}], pin}，家長自訂的真實獎勵、兌換紀錄、家長密碼（`hash('jhq' + 數字)`，只是擋小朋友亂按，**不是加密，也不要當成安全機制**）。
  - `mast`：{單元 id: 精熟日期}，精熟過的章節（圖鑑卡、稱號、金色光環）；只增不減。精熟條件在 `mastered()`（`weak(uid).lv === 1` 且最近 ≥ 10 次作答）。舊存檔第一次載入時，已經很穩的章節會靜靜地補記，不跳通知。
  - `hist`：{單元 id: {日期: [作答數, 答對數]}}，最近 21 天，算「這章比上週進步 X%」。
  - `log`：{日期: {n, right, mins}}，每天練習題數、答對數、約幾分鐘（最近 120 天），家長週報用；`record()` 內累計。`mins` 是兩題間隔 3 分鐘內的時間，每題最多算 1 分鐘。
  - `rpg`：{lv, sp, mats, mods, passives}，艦長等級與太空船養成（邏輯在 `js/rpg.js`）。
    - `lv`：已經發過技能點的艦長等級（`level(xp)`：經驗 50、200、450、800… 各升一級）。`sp`：還沒用的技能點，永遠等於「`lv − 1` − 已經花掉的點數」。
    - `mats`：{科目 id: 星核數量}。精熟一章 +3；第一次打倒星球 Boss +2，之後打倒時全部答對 +1；星系守護者 +1（全對再 +1）；錯題復仇戰 +1（答對最多的那一科）；打倒進入狂暴階段的迷霧獸再 +1（打倒時一定會經過狂暴階段）。
    - `mods`：{atk, hp, crit, charge} 四大模組的等級（0～5，`hp` 最高 3）。`passives`：{科目 id: 1～3} 各科被動技能的等級。
    - 沒有 `rpg` 的舊存檔第一次載入時：`lv = level(xp)`、`sp = lv − 1`，星核依 `mast`（每章 3 顆）和 `core.b`（每個 2 顆）補發，並跳一次「艦長系統上線！」。
    - 備份合併：`lv`、`mods`、`passives` 取較高，`mats` 每科取較大值，`sp` 用「等級給的點數 − 已經花掉的」重算，所以匯入舊備份不會讓技能點變多。
  - 備份合併的星塵（`coins`）**不是取較大值**：每一份「賺過的星塵」＝ `coins` ＋ 已經花掉的（`rewards.log` 的花費、模組與被動升級、擁有的太空船），取較大的那份，再減掉合併後已經花掉的（`js/sync.js`）。所以先兌換、升級或買太空船，再匯入舊備份，星塵不會變回來。買護盾沒有紀錄，不算在內。
  - `ship`／`ships`：使用中的太空船、已經擁有的太空船（emoji 字串）。太空船的價格、屬性和專屬被動都在 `js/rpg.js` 的 `SHIP_STATS`（用 emoji 對應），`app.js` 的 `SHIPS` 由它產生；改價格會影響備份合併時的星塵計算。
  - 更舊的存檔還有 `stars`、`learned`，`P()` 會把它們轉成 `core`，但不刪除。
- **新欄位只能新增**，並在 `P()` 裡補預設值或做遷移；不可更改或刪除舊欄位，也不可改變舊欄位的意思。
- 存檔裡會存「單元 id」（例如 `ma7a1`，在 `core`、`ust`、`rv.sel`、`at`、`exam.sel`）和「題目 id」（在 `wrong`、`srs`、`miss`、`bq`），兩者都不能任意改名。

## 2. 不可破壞部署

- `.github/workflows/pages.yml` 只把 `index.html css js data icons sw.js manifest.webmanifest` 複製到 `_site`（`cp -r index.html css js data icons sw.js manifest.webmanifest _site/`）。
- 網站執行時需要的新頂層檔案或資料夾，必須同步加進那行 `cp`。
- 不屬於網站的檔案不要加進去，例如 `README.md`、`CLAUDE.md`、`package.json`、`scripts/`、`.github/`。
- `index.html` 裡的 `?v=` 版本號：**部署時**由 pages.yml 換成 commit 短碼（只改 `_site` 裡的副本），所以本機改 CSS／JS 不用再手動加一。同一個步驟也會把 `sw.js` 的快取名稱換成同一個短碼，離線快取因此每次部署都會換新。
- `js/*.js` 一律用 `<script defer>`，順序就是依賴順序（srs、habit、rpg、sync 要在 app.js 之前；sync 會用到 srs 和 rpg）。新增 js 檔要照這個順序加進 index.html。`counter.js` 不依賴其他檔，放在最後。
- `sw.js` 是網路優先：連得上就用網路、失敗才用快取。`sw.js` 裡的 `__BUILD__` 本機保留原樣即可，不要手動改成數字。

## 3. 每次修改都要通過檢查

```bash
node scripts/validate.mjs
node scripts/test-labs.mjs
node scripts/test-srs.mjs
node scripts/test-habit.mjs
node scripts/test-sync.mjs
node scripts/test-rpg.mjs
node scripts/test-counter.mjs
```

- 部署流程也會先跑這七支，失敗就不會上線。
- 新增資料欄位（`data/` 裡的 JSON）時，要同步更新 `scripts/validate.mjs` 與 `README.md`。
- 改到遊戲流程時，建議再跑自動試玩。先用 `python -m http.server 5173` 開本機伺服器，然後在瀏覽器主控台執行：
  ```js
  await import('/scripts/autoplay.js')
  await __autoAll(() => true, {wrong: true})   // 91 顆星球全部玩一遍；每種題目先故意答錯一次，檢查錯誤說明
                                               // 回傳結果的 bad 是空陣列才算通過
  await __trainOne(['ma7a1', 'ch7a2'], {answer: 'mix'})   // 弱點特訓，答對、答錯混著來
  await __todayOne({answer: 'mix'})                       // 今日 10 分鐘（含 30 秒重點）
  await __examOne(['ma7a1', 'ma7a2', 'bi7a3'], 5, {answer: 'mix'})   // 段考倒數：選範圍、填日期、做今天的份量
  await __newOne()                                        // 家長週報（數字對得上「我的」頁）、30 秒教學、文字大小、備份提醒、離線快取
  await __rpgOne()                                        // 艦長等級：舊存檔遷移、升級彈窗、機庫升級（升級前 → 升級後）、Boss 戰套用能力、星核掉落
  await __actionOne()                                     // 動作化（關掉快速模式）：瞄準條、⚡ 大招、狂暴階段、輸了的安慰獎、減少動態直接結算、
                                                          // 多回合試煉與節奏隕石（數字鍵、Enter、空白鍵、點一下、落地自動擊碎）；約 40 秒，跑的時候不要切換分頁
  await __counterOne()                                    // 點閱量：標籤、7 天面板、一天只算一次、失敗不顯示、上方一列不被擠壞、分頁不被推動（用假的計數服務，不會動到真的計數器）；
                                                          // 視窗寬度 320、375、768、1024、1920 各跑一次，回傳的 errs 是空陣列才算通過
  ```

## 4. 保持純靜態

不加相依套件、不加後端、不上傳任何個資（包括學習紀錄）。也不加需要付費 API 金鑰的自動化。

唯一的例外是**每天的點閱量**（`js/counter.js`，畫面上方站名旁邊的「👀 今天 N」）：

- 只送「某一天的計數器 +1」給免費的計數服務 Abacus（`abacus.jasoncameron.dev`），不用帳號或金鑰。計數器名稱是亂數字串加日期，不含專案名或人名。
- 不送名字、學習紀錄、存檔或備份，不帶 cookie、不帶來源網址。服務只看得到任何網路請求本來就會帶的東西（例如 IP）。
- 只在正式網站（`kwchenm.github.io`）計數；同一台裝置一天只算 1 次，記號放在 `localStorage['jhq-vc']`（不在存檔裡，也不進備份）。
- 失敗只是不顯示標籤，不可以影響遊戲。
- 不可以再加其他統計或追蹤工具（Google Analytics、追蹤像素、裝置指紋…），也不可以在這個請求裡多送任何欄位。`scripts/test-counter.mjs` 會檢查網址和請求內容。

## 5. 題目 ID

- 目前題目 ID 由題目文字算出（都在 `js/app.js` 的 `loadBank()`）：
  - 題庫題目：`u.id + ':' + hash(題目文字)`。
  - 知識碎片的快問（和題庫不重複的那些）：`u.id + '#' + hash(chk 題目文字)`。
- 所以**改動題目文字會讓錯題本裡的那一題失效**。而且打開「錯題」頁時，`viewWrong()` 會把題庫裡找不到的題目 id 從 `wrong` 刪掉，那筆紀錄就永久消失。
- **穩定 key（已完成）**：題庫題可以有選填的第 10 欄 `raw[9]`，ID 改成 `u.id + ':' + (raw[9] || hash(raw[0]))`。
  - 要改既有題目的文字時，先把「舊題目文字的 hash」填進 `raw[9]`，ID 就不變。hash 用 `scripts/quality.mjs` 的 `hash()` 算。
  - `validate.mjs` 會檢查全部題目 ID（含快問）不重複。
- 快問（`#` 格式）還沒有穩定 key：要改快問的題目文字，得先替 chk 加上同樣的選填欄位。
- 只改選項、說明、錯誤原因不會改變 ID。

## 6. 內容品質

- 每個錯誤選項都要寫出原因：題庫是 9 個欄位，快問是 7 個，`validate.mjs` 會檢查不可空白。
- 不確定的史實或數字**不要編造**，要標記待核對。
- 「待核對」用選填的 `"todo-verify": true` 標在單元或題組上，並在 PR 列出；課本出處 `ref` 還是估計值時加 `"est": true`。格式見 README。
- 七年級每個單元至少 12 題、每題標難度（第 11 欄 1／2／3）、三種難度都要有，`validate.mjs` 會檢查。

## 6.5 實驗室作答

- 每個任務 3 次機會（`stepLab()` 的 `TRIES`）：前兩次答錯畫面不重設，給漸進提示（`LABNUDGE`：第 1 次說哪裡不對、第 2 次說往哪裡改），要先改一改才能再按確定；第 3 次答錯才公布答案。
- 章節作答紀錄（`tally`）只記第一次作答；第一次就答錯的任務才算「失誤」（實驗室結束時少拿 5 ✨）。
- 新增實驗室時：沒有控制項的狀態要用 `names` 取名字，`test-labs.mjs` 會檢查各種答錯樣子的提示都夠具體。

## 7. 小步提交

每個 commit 只做一件事，訊息要寫清楚改了什麼、跑了哪些檢查。例如：

```
修正 ma7a1 第 3 題的錯誤原因

- 錯 2 的原因原本寫成…，改成…

檢查：validate.mjs ✔、test-labs.mjs ✔
```

## 8. RPG 成長系統的平衡

- 艦長能力（太空船屬性、模組、各科被動、修復、大招）**只套用在有愛心的戰鬥**：星球 Boss、星系守護者、錯題復仇戰。弱點特訓、今日 10 分鐘、段考複習、迷霧突襲完全不變，變強不會讓練習量變少。
- 迷霧獸的 HP ＝ K × 100，K 照**原本的愛心數**算（`battle()` 的 `H0`），升級多出來的愛心不會讓 Boss 變弱；剩下的愛心換星塵最多算 3 顆。
- 直接結算（減少動態、系統減少動態、`window.__fast`）、等級 1、沒有升級時，戰鬥結果和改版前完全一樣（`test-rpg.mjs` 有檢查）。被動或愛心讓答錯不扣血時，題目會接著出題庫裡其他的題；全部問完、迷霧獸還沒倒下，才把剛才答錯的題目各再問一次。
- 改 `js/rpg.js` 的數值（花費、倍率、解鎖等級）時，要同步改 `scripts/test-rpg.mjs` 和 README 的說明。
- 動作化（提示詞 B）也只在有愛心的戰鬥：答對後才出現瞄準條（`RPG.AIM`、`aimZone`、`hit(…, aim)`），瞄準只影響這一擊有沒有爆擊，不改變對錯；每個選項的原因在瞄準時就顯示，說明和「繼續戰鬥」在發射後才出現。瞄準條 2.6 秒沒按就自動發射一般命中，任何情況都不能卡住。
- ⚡ 艦船大招（`useUlt`）：雷射齊射最多打到剩 1 HP，最後一擊一定要靠答對；護盾過載不超過愛心上限。狂暴階段（`RAGE`）只改變瞄準難度和掉落，不改變 HP；輸了的安慰獎（`consolation`）每答對 1 題經驗 3、星塵 2。
- 試煉是 3～5 回合（`trialPlan()`、`stepGame()`），章節作答紀錄（`tally`）只記 `count: true` 的回合（每個項目第一次出現），重複的回合和再挑戰回合不記，避免灌水精熟判定。快問快答從小遊戲資料自動出題，每個錯誤選項都有原因（`quickQs()`）。
