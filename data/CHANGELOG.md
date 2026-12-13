# 改題紀錄

每次修改題目、選項、說明或課程內容都記在這裡：日期、題目 ID（或位置）、改了什麼、為什麼改。
題目 ID 的格式見 README「題目 ID 與第 10 欄」。只改選項或說明不會改變 ID；改題目文字要先把舊文字的 hash 填進第 10 欄。

## 2026-12-13

### 已驗證的內容修正

| 位置／題目 ID | 修改 | 原因 |
|---|---|---|
| `data/lessons/history.json` hi7a2 `game.items[0]` | 「施琅攻臺，納入版圖（1684）」→「清廷設臺灣府，納入版圖（1684）」 | 施琅攻下臺灣是 1683 年，1684 年是設臺灣府，和同單元知識卡一致 |
| `ge8a1:5nj1zp`（地理 ge8a1 第 2 題）正解說明 | 「年雨量 750 毫米等雨量線」→「年雨量約 800 毫米等雨量線」 | 和臺灣課本常見寫法一致。**待核對**：請對照課本確認 |
| `ge8a1#5nj1zp`（ge8a1 知識卡第 2 張的快問）正解說明 | 同上，750 → 約 800 毫米 | 和上一題是同一個問題，要一致。**待核對** |
| `ch9a2:10fxg6o`（國文 ch9a2 第 4 題）正解說明 | 「此句為互文修辭」→「兩句並舉，意思互相補足：不因外在環境的好壞而高興，也不因個人的得失而悲傷」 | 各版本課本對這句是不是「互文」說法不同，改成不會衝突的說明 |

### 降低「正確答案是最長選項」的比例（40.3% → 25.4%）

把錯誤選項寫得更完整（或換成更像樣的誘答選項），讓學生不能靠「挑最長的」猜答案；有改內容的錯誤選項，也一併更新它的錯誤原因。題目文字都沒改，ID 不變。共 74 題：

- `ge7a2:d86017`：錯1
- `ge7a2:1f4serv`：錯1、錯1原因
- `ge7b1:fdkpqn`：錯1
- `ge7b2:e85z45`：錯1
- `ge8a1:1lcj1g0`：錯2、錯2原因
- `ge8a1:1rj0yjv`：錯1、錯1原因
- `ge8a2:1a3n8r4`：錯1、錯1原因
- `ge8a2:1f3hj2a`：錯1
- `ge8b1:wi6uha`：錯1、錯1原因
- `ge8b1:sbo7wi`：錯2、錯2原因
- `ge8b2:983g1g`：錯2
- `ge9a1:6qkb43`：錯3、錯3原因
- `ge9a1:1am5okc`：錯1、錯1原因
- `ge9a2:4zzfbm`：錯1
- `ge9a2:155c67g`：錯3、錯3原因
- `ge9a2:8tufkv`：錯1
- `ge9b1:14bc3zn`：錯2
- `ge9b1:4p9a1m`：錯2、錯2原因
- `ge9b1:1slh8pt`：錯3
- `ge9b2:1vfjse4`：錯1、錯1原因
- `ge9b2:1i8adj`：錯1
- `ge9b2:lxlqpc`：錯1
- `ge8a2:1qjb7qc`：錯2
- `es9a1:sjpe0q`：錯1、錯1原因
- `es9a1:ktkguy`：錯2
- `es9a1:ex3j0j`：錯1
- `es9a1:vf9l8l`：錯3
- `es9a2:skbwux`：錯3
- `es9b1:10bxpud`：錯1
- `es9b2:wqylk9`：錯3、錯3原因
- `es9b2:jqrx9c`：錯2
- `bi7a1:7ipl2h`：錯1
- `bi7a2:1tmgt46`：錯3
- `bi7a2:1wa8pb0`：錯3
- `bi7b1:cpps5h`：錯1
- `bi7b2:poqz1w`：錯3
- `ch7a1:lzldkk`：錯2
- `ch7a2:11gsqll`：錯2
- `ch7b1:15riwvf`：錯3
- `ch7b1:1laiu9f`：錯1
- `ch7b1:14fdgeh`：錯3
- `ch7b2:1vhbup5`：錯1
- `ch8a1:15i7i6o`：錯1
- `ch9a2:1u8o89s`：錯1、錯1原因
- `ch9a2:10fxg6o`：錯1
- `ch9a2:v484ia`：錯1
- `ch9b1:u5y8e2`：錯3、錯3原因
- `en7a2:mjpxg3`：錯2、錯2原因
- `en7a2:155r094`：錯3、錯3原因
- `en7a2:1g1ejyx`：錯1、錯1原因
- `en7b1:13qfxm5`：錯2、錯2原因
- `en8a1:1eoq7m4`：錯2、錯2原因
- `en8b1:913c`：錯2、錯2原因
- `en8b1:1y88qnl`：錯2、錯2原因
- `en8b2:qiyefd`：錯2、錯2原因
- `en9a1:jxnptp`：錯2、錯2原因
- `en9a2:1w3sg0d`：錯2、錯2原因
- `en9a2:1wsubf6`：錯3、錯3原因
- `en9b1:1qqpe0n`：錯3、錯3原因
- `en9b2:1bt93nx`：錯1、錯1原因
- `ci7a1:2xw3dn`：錯1、錯1原因
- `ci7a2:1vkmd1d`：錯1、錯1原因
- `ci7b1:1v2ypnr`：錯1
- `ci7b2:mml7i9`：錯3
- `ci7b2:wam672`：錯1
- `ci8b1:1e827s4`：錯2
- `ci8b1:7fm5gi`：錯1
- `ci9b1:1y344su`：錯3
- `ci9b2:14olwj5`：錯2
- `ci9b1:15f9ok3`：錯2
- `hi7a1:1ytx2jj`：錯1、錯1原因
- `hi7a2:15ne0ky`：錯2
- `hi8b2:d0q77g`：錯1
- `hi7b1:6u2d4s`：錯1、錯1原因

### 改寫太短的正解說明（71 題）

原本少於 15 字、只陳述事實的正解說明，改寫成「為什麼這個答案對」（數學、理化附上算式與代回檢查）。只改說明欄，ID 不變：

- `ch7b1:15riwvf`
- `ch7b1:6qq7g8`
- `ch7b2:1b0hgob`
- `ch8a1:naud1w`
- `ch8b1:1cdce9h`
- `ch8b1:lm3g3g`
- `ch8b2:arogx5`
- `ch9a2:6j6mnk`
- `ch9b1:12pkgzj`
- `ch9b1:1p5qmhv`
- `en7b1:rfcic8`
- `en7b2:1awnlwx`
- `en8a2:6bb0rv`
- `en8a2:2c1zcc`
- `ma7a1:17ofdyc`
- `ma7a2:ilm581`
- `ma7a2:15of1u7`
- `ma7b1:teuowx`
- `ma8a1:1xclygy`
- `ma8a2:qr059n`
- `ma8a2:cug4ec`
- `ma8b1:lq1ssi`
- `ma8b1:1fbzj4d`
- `ma8b1:1jd3jsk`
- `ma9a2:1wdxq41`
- `ma9b1:1xv317e`
- `ma9b2:1d8lx5h`
- `ma9b2:12oomw`
- `bi7a1:7ipl2h`
- `bi7a2:1tmgt46`
- `bi7b1:1yroqc9`
- `bi7b2:rew5q2`
- `pc8a1:1oapfm3`
- `pc8a2:1e9utsx`
- `pc8a2:wq2h7q`
- `pc8b1:bek8tx`
- `pc8b1:11egifa`
- `pc8b2:1mhmof8`
- `pc8b2:fennn1`
- `pc9a1:27l2a6`
- `pc9a1:qp0zug`
- `pc9a2:3oor3q`
- `pc9a2:92j8fn`
- `pc9b1:mc0nn2`
- `es9a1:1q52z4f`
- `es9b1:arf7dp`
- `es9b1:10bxpud`
- `hi7b1:6u2d4s`
- `hi8a1:16sr3zk`
- `hi9a2:dc7eqh`
- `hi9b1:17147co`
- `hi9b2:kmp7ja`
- `ge7b1:qbsc8t`
- `ge7b2:1ou7ep6`
- `ge8a2:1qjb7qc`
- `ge8b1:sbo7wi`
- `ge8b1:13vpo8u`
- `ge8b2:1xz7shu`
- `ge8b2:7dprlc`
- `ge8b2:xugbsb`
- `ge9a1:nazzl0`
- `ge9a1:l42cj4`
- `ge9b1:14bc3zn`
- `ge9b2:gm9gzh`
- `ci7a2:uw2yva`
- `ci7b2:u4n4ld`
- `ci8a1:8ailt9`
- `ci8a2:9zhwfg`
- `ci8b2:1uig2gq`
- `ci9a1:ck9klc`
- `ci9a2:1f27zjh`
