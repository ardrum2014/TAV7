# ☕ 呢喃咖啡館 (Cozy Teacher Hub) - 核心架構指引 (v7.3 旗艦版)

> **最新版本**：v7.9.2 (2026-12-25：網站改名、範例行事曆提醒、補上國定假日)
> **設計系統**：芫荽字體 (Iansui) ＋ 咖啡館暖木色調 ＋ 深夜黑曜暖石 (Obsidian & Warm Stone) 護眼暗色模式
> **架構特色**：單一「⚙️ 系統設定中心」彈窗、頂部即時狀態列、右下角動態計時膠囊、3D 擬物按壓 Logo、純功能導向網站說明。
> **本文件專為 AI Assistant (如 Antigravity / Gemini / ChatGPT / Claude) 讀取使用**  
> 若您在新的電腦環境開啟此專案，請先閱讀本文件以快速掌握本系統的核心需求、技術架構與關鍵開發歷史演進。

---

## 📌 專案基本資訊 (Project Metadata)
- **專案名稱**：呢喃咖啡館 - 教師智慧小手帳 & 課堂助手網站 (v7.3 旗艦版)
- **線上發布網址 (GitHub Pages)**：`https://ardrum2014.github.io/TAV7/`
- **設計與需求提供**：呢喃中
- **開發者**：Antigravity (Google DeepMind AI Coding Assistant)；v7.4 起由 Claude 接手修正與改版

---

## 🛠️ 模組架構與檔案說明 (Architecture & Files)

```
網站資料夾/
├── index.html               # 主介面 HTML (☕ Logo 首頁、7大核心專區、懸浮計時膠囊、頂格排版)
├── css/                     # 樣式模組 (main.css 含懸浮計時膠囊、Logo 琥珀微光與無白條頂格排版)
├── js/                      # JavaScript 主控邏輯模組
│   ├── storage.js           # LocalStorage 本機持久化、預設學期設定
│   ├── audio.js             # Web Audio API 合成音效引擎 (含白噪音、彈珠台碰撞、破紙與甦醒鬧鐘)
│   ├── calendar.js          # 學期週次引擎、Google Calendar 月曆、重大日程釘選、課堂備忘錄
│   ├── timetable.js         # 週次導航、日期感知課表、國定停課橫幅、特定日期調代課覆蓋、A4 單頁列印
│   ├── games.js             # 課程小遊戲館（🏮盲盒戳戳樂、🕹️木質彈珠台[物理防越界引擎]、✨幸運刮刮樂）
│   ├── dashboard.js         # 【v7.1重構】首頁指揮中心黃金 3 大模組：今日課堂主看板、今日行動清單(2欄並排)、重大日程焦點倒數
│   ├── progress.js          # 課程進度、作業繳交中央彈窗檢核、各班進度平衡雷達 (1050px 超寬排版)
│   ├── points.js            # 個人與小組加分、段考週期安全結算存檔精靈、歷史快照庫回溯
│   ├── roster.js            # 【v7.1升級】班級與名條管理（去巨型橫幅、學校名冊雲端彈窗說明精靈）
│   ├── schedule.js          # 【v7.1升級】課堂提醒計時器（動態控制右上角懸浮計時膠囊浮現與隱藏）
│   ├── wheel.js             # 幸運輪盤抽籤與隨機挑選學生/小組
│   ├── seating.js           # 班級座位表動態拖曳排座位與 PNG 匯出
│   ├── groups.js            # 隨機分組工具與 A4 高清海報列印
│   ├── homework.js          # 作業項目管理
│   └── app.js               # 全站啟動器、Tab 切換匯流排 (Logo 首頁連動)、全域彈窗安全防護
└── AI_CONTEXT_GUIDE.md      # 本 AI 開發接軌指南

---

## 📜 關鍵核心模組職責與運作機制 (Key Modules & Logic)

### 1. ☕ 品牌 Logo 首頁回航 ＆ 7 大核心功能專區
- **Logo 首頁按鈕**：點擊左上角「呢喃咖啡館」Logo 隨時一秒回航今日指揮中心，滑鼠懸停浮現琥珀微光。
- **純粹側邊欄**：側邊欄移除重複項目，純粹收斂為 7 大教學專區 + 網站說明。

### 2. 🚀 頂格純淨視野 ＆ 懸浮動態計時膠囊 (Floating Pill)
- 消除常駐大白條，畫面頂格對齊，視野向上提昇 60px。
- 計時進行中才於右上角以半透明玻璃擬態膠囊滑入浮現，點擊一秒直達計時器全螢幕。

### 3. ☕ 今日首頁 (DashboardModule - `js/dashboard.js`)
- **模組 1：今日課堂主看板**：學期週次 + 即時時鐘 + 當前與下一節課 + 晨光/午休按鈕一體化。
- **模組 2：今日行動清單 (2 欄並排)**：左側今日器材備忘 Checklist + 右側班級欠交與一鍵複製出缺席至 LINE。
- **模組 3：重大日程焦點倒數**：精選最接近的 3 個重大事件。
- **模組 4：極速快捷教學工具**：5 顆實用膠囊按鈕。

### 4. 👥 班級管理 (RosterModule - `js/roster.js`)
- 移除佔位巨型橫幅，點擊頂部「🏫 學校名冊雲端」彈出完整 Google 帳號登入與操作指引彈窗。

## 🧭 v7.4 開發規範（2026-12-08 修正後新增，請務必遵守）

1. **取得目前班級一律用 `StorageManager.getActiveClassName()`**，不要再寫 `StorageManager.get(KEYS.ACTIVE_CLASS, '401班')` 之類帶預設值的寫法。舊版各處預設值不一致（401班／501班），造成選單空白、座位表存錯班。
2. **新增任何 localStorage 資料時，同時加進 `StorageManager.BACKUP_FIELDS`**，全站備份與還原才會包含它。舊版漏掉座位表、待辦事項、任務卡、主題。
3. **「今天」的日期用 `StorageManager.localDateStr()`**，不要用 `toISOString().slice(0,10)`（那是 UTC，台灣早上 8 點前會變前一天）。
4. **共用彈窗 `#modalBackdrop` 的按鈕列不可用 innerHTML 整個換掉**，`#modalConfirmBtn`／`#modalCancelBtn` 是全站共用的。顯示彈窗請用 `classList.remove('hidden')`，不要設 `style.display`。彈窗關閉時，`resetSharedModalChrome()` 會自動把按鈕恢復成預設狀態。
5. **呼叫其他模組的函式前，確認名稱真的存在**（舊版曾呼叫不存在的 `render()`、`pauseTimer()`、`openSemesterConfigModal()`、`toggleMute()`）。
6. **改版時更新 index.html 裡 css/js 的 `?v=` 版本號**，避免老師的瀏覽器繼續用快取的舊檔。

7. **成功訊息用 `App.toast('…')`**（右下角小提示，可帶「復原」按鈕），不要再用 `alert()` 擋住老師；只有需要老師確認或閱讀重要內容時才用對話框。
8. **工具列只放 2～3 個主要按鈕**，其他放進 `<details class="more-menu">` 的「更多」選單（按鈕加 `class="more-menu-item"`，原本的 id 與 onclick 不變）。
9. **介面文字不加表情符號、不用行銷用語**（如「旗艦」「極速」「指揮中心」）；遊戲獎項、任務卡等給學生看的內容可以保留表情符號。
10. **含學生個資的區塊加上 `private-info` class**，投影模式時會自動隱藏。

## 🆕 v7.4 新增功能

| 功能 | 檔案 | 說明 |
|---|---|---|
| Google 帳號登入與雲端同步 | `js/cloud-config.js`、`js/cloud-sync.js` | OAuth（Google Identity Services）＋ 雲端硬碟 appDataFolder；填入用戶端 ID 才啟用，設定方式見「雲端同步設定說明.md」 |
| 計時器小視窗 | `js/mini-timer.js` | Document Picture-in-Picture，浮在 PowerPoint 上方；不支援的瀏覽器改開一般小視窗 |
| 上課自動切換班級 | `js/app.js`（AutoClassSwitch） | 每節課開始前 10 分鐘依課表切班，每節只切一次，可在設定中關閉 |
| 投影模式 | `js/app.js`（ProjectionMode） | 隱藏 `.private-info` 區塊與名冊、進度頁 |
| 第一次使用引導、清除示範資料 | `js/onboarding.js` | |
| 彈珠台重製 | `js/games.js`、`css/games.css` | 高解析畫布、獎項格物理、結果卡片；獎項統一由 `GamesModule.PINBALL_PRIZES` 設定 |

11. **顏色一律用主題變數**（`--ink`、`--ink-2`、`--paper`、`--paper-2`、`--line`、`--vermilion`、`--indigo`、`--moss`、`--ochre` 及對應的 `-soft`），不要在樣板裡寫死色碼；深色模式會自動套用。例外：canvas 繪圖、另開視窗的列印內容（新視窗沒有主題變數）。
12. **名冊有變動（匯入、新增班級、增刪學生）請呼叫 `RosterModule.notifyRosterChanged()`**，座位表、加分、分組、輪盤、首頁才會同步更新。
13. **自動觸發的流程不要跳 `alert()`**（例如切換班級時重新帶入名單），改用 `App.toast()` 或安靜略過。

## 🎨 v7.6 視覺與體驗更新

| 項目 | 檔案 | 說明 |
|---|---|---|
| 紙本手帳風主題 | `css/theme-paper.css`（最後載入） | 紙張底＋淡方格、墨色文字、朱紅與靛藍強調色；內文思源黑體、標題芫荽；含深色模式。拿掉這一行 `<link>` 即回到舊外觀 |
| 彈珠台加密 | `js/games.js` | 10 排 95 根釘子；最外側釘子貼牆避免卡珠；物理每格分兩步計算；靜止過久自動輕推 |
| 戳戳樂戳破特效 | `js/games.js`、`css/games.css`、`js/audio.js` | 裂痕、紙片碎裂飛散、紙屑、撕紙聲；已戳開格子保留鋸齒破洞 |
| 多分頁同步 | `js/app.js`（CrossTabSync） | 另一分頁改了資料，閒置分頁自動重新整理；忙碌中只提醒，避免互相覆蓋 |
| 重新整理停在原頁 | `js/app.js` | 以 sessionStorage 記住目前頁面 |
| 座位表自動入座 | `js/seating.js` | 匯入名冊後自動依座號入座，人數超過座位時自動加排 |

---
*© 2026 呢喃咖啡館 - 教師智慧小手帳 (v7.1) | Antigravity AI Coding Assistant*


## 🧑‍🏫 v7.7 新進教師試用回饋修正（2026-12-09）

| 項目 | 位置 | 說明 |
|---|---|---|
| 早自習點名 | `DashboardModule.openAttendanceModal()`、`buildAttendanceText()` | 首頁「點名」按鈕。點學生切換 出席→缺席→遲到→請假→公假，自動存在 `cozy_teacher_attendance`（每班只留當天，已加入 BACKUP_FIELDS）。舊的 `copyMorningAttendanceText()` 改為開啟點名視窗，不再輸出寫死的「全班到齊」。 |
| 換電腦提示 | `js/onboarding.js` | 歡迎畫面上方加「在別台電腦用過了嗎？」與「匯入備份檔」（雲端已設定時多一個 Google 登入取回）。還原備份後會設定 onboarded，不再跳歡迎畫面。 |
| 備份提醒 | `DashboardModule.backupReminderHtml()` | 沒用雲端同步、有自己的班級（非 501 示範班）、超過 14 天沒下載備份時，首頁上方顯示提醒；可「一週後再提醒」。時間記在 `cozy_teacher_last_backup`、`cozy_teacher_backup_snooze`（本機專用，不進備份）。 |
| 首頁節次 | `DashboardModule.getIndependentDateTimeInfo()` | 下課、早上尚未上課時也會算出下一堂有排課的節次；空課表時提示去填。 |
| 上方課表提醒 | `TimetableModule.calculateNextClassInfo()` | 課表一格都沒填時顯示「尚未填寫課表，點這裡開始」。 |
| 今日總覽 | `index.html` 側邊選單第一項 `data-tab="dashboard"` | `App.switchTab` 改用 toggle 同步選單與 Logo 的 active 狀態。 |
| 填課表 | `TimetableModule.openScheduleEditModal()` | 班級快速選擇（來自名冊）＋空堂；點班級自動帶入同班的科目與教室；輸入「105」自動補成「105班」；不在名冊的班名顯示提醒；「也套用到其他節」可一次勾選多格；新科目／教室自動加入常用清單。 |
| 站內輸入視窗 | `App.askForm({title, fields, confirmText})`、`App.askText(title, label, value, placeholder)` | 回傳 Promise（取消為 null），取代 `prompt()`。已用於：課程進度的科目／章節／作業新增與改名、分組改名與加人、手動新增學生（五個欄位一次填）、舊作業模組。若共用彈窗已開著，會退回瀏覽器 prompt 以免蓋掉現有視窗。呼叫端函式需改為 async。 |
| 提示訊息位置 | `css/main.css` 最後 | 有彈窗開著時 toast 移到畫面上方中央，避免蓋住視窗按鈕。 |

**測試注意**：Playwright 的 `page.evaluate("ProgressModule.addChapter(...)")` 會等待 async 函式回傳而卡住，請包成 `() => { ProgressModule.addChapter(...); }`。

### v7.7.1 新手引導（2026-12-09）

| 項目 | 位置 | 說明 |
|---|---|---|
| 新手上路清單 | `Onboarding.getSteps()`、`checklistHtml()`、`checkProgress()` | 首頁上方 4 步：匯入名冊（非 501 示範班）、填課表（有格子的班級在名冊內）、排座位（按「儲存座位表」時設 `cozy_teacher_seating_saved_by_user`）、保存資料（雲端已設定＝Google 登入；否則＝下載過備份）。全部完成或按「不用再顯示」設 `cozy_teacher_getting_started_hidden`。清單顯示時不顯示備份提醒。 |
| 下一步提示 | `StorageManager.set()` 發出 `cozyDataChanged` 事件 → `Onboarding.checkProgress()` | 剛完成一步時跳出 toast「○○完成了。下一步：…」，按鈕直接前往。備份與雲端登入另外主動呼叫 `checkProgress()`。 |
| 舊使用者 | `Onboarding.init()` | 第一次載入此版時（`cozy_teacher_gs_seen` 不存在）若名冊與課表都已完成，自動隱藏清單。從備份檔或雲端還原後也會隱藏。 |
| Google 登入引導 | `CloudSync.connectWithGuide()` | 這台電腦第一次登入時先顯示說明（選學校帳號、按允許、只能存取專屬資料夾、之後每次要按連線），按「開始登入」才開 Google 視窗。側邊欄按鈕、設定視窗、歡迎畫面、新手清單都走這裡。 |
| 每次開網站的連線提示 | `CloudSync.init()` | 之前登入過但尚未連線時，2.5 秒後跳出 12 秒的提示「雲端同步尚未連線［連線］」，按下即連線（使用者點擊，彈出視窗不會被擋）。 |
| 手機／平板選單 | `css/theme-paper.css` 最後的 `@media (max-width: 992px)` | v7.6 的 `.sidebar { position: relative }` 讓選單在 ≤992px 佔住第一屏（畫面一片空白），改為 `position: fixed` 收在上方，按 ☰ 才滑下來。 |

## v7.9.2 網站改名、範例行事曆（2026-12-25）

| 項目 | 位置 | 說明 |
|---|---|---|
| 預設校名 | `StorageManager.getDefaultSemesterConfig()` | 預設是「我的學校」。套用學期範本，或匯入校名空白、還是預設值的分享包時，保留老師自己填的校名。 |
| 範例日期 | `StorageManager.getDefaultCalendarEvents()`、`StorageManager.SAMPLE_MARK` | 段考、校慶、補假、講座是虛構的日期，名稱後面要有「（範例日期）」，不要填回某一所學校的真實日期。改日期時，`progress.js` 的備用日期、`downloadSampleExcel()`（含備註）和活動說明裡的週次要一起改。 |
| 國定假日 | `StorageManager.getDefaultCalendarEvents()` | 補上 9/28 教師節、10/26 光復節補假、12/25 行憲紀念日。換學期時要重新核對當年的放假日。 |
| 範例日期提醒 | `CalendarModule.isSample()`、`getSampleDateEvents()`、`samplesReplacedBy()` | 這學期還有「（範例日期）」的活動時，行事曆頁、首頁、各班進度比較、匯出 Google 行事曆都會提醒。改過日期或按「日期沒問題，不再提醒」就拿掉這幾個字。匯入 Excel 或合併分享包時，裡面有真的段考（或校慶、講座），同一類的範例會自動拿掉，按復原會放回來。反過來，老師已經有自己的段考時，合併範本不會放進範例，所以可以安全地用「套用學期範本」補上缺的國定假日。 |
| 匯出行事曆的識別碼 | `js/gcal-export.js` | UID 結尾是 `@cozy-teacher`，之後不要再改，否則重新匯入會變成兩份。 |
| 戳戳樂預設獎項 | `GamesModule.refreshDefaultPrizes()` | 清單沒改過才會換成新的預設文字，老師改過的不動。 |

## v7.9.1 更新名冊匯入範例檔（2026-12-25）

更新「下載多班級/公假系統 Excel 範例」的示範內容（`js/roster.js`），欄位和格式不變。範例、示範資料、截圖一律用王小明、陳小華這類虛構姓名，學號用 999 開頭。

## v7.9.0 第一批修正（2026-12-24）

### 行為改變

| 項目 | 位置 | 說明 |
|---|---|---|
| 重新匯入名冊會認人 | `StorageManager.matchStudents()`、`studentCode()`、`RosterModule.planImport()` | 依序用學號、座號加姓名、姓名找出同一個人，沿用原本的學生編號，分數、作業、點名才接得上。整格像學號才算學號；備註、手機、日期、生日（20100512、990512、0990512）、三碼以下的數字都不算。沒寫區碼的市話、4 碼房號單看一格分不出來，所以座號和姓名都相同時還要比格式（`sameCodeFormat()`）：位數不同就當成同一人，格式相同而號碼不同才是不同人。舊名冊寫在學號欄的備註，換成真正的學號時會移到「備註」。 |
| 號碼換人用 | `StorageManager.findSharedCodes()` | 學號欄填「班級座號」（40103）或兩人學號填反時，同一個號碼會換到別人身上。這種號碼姓名不同就不配對，改看姓名；兩個姓名都沒有出現在別的位置，才當成改名。 |
| 匯入前的確認 | `planImport()` 的 `moved`、`lookAlike` | 只靠姓名認出來的人會列出「3號 改為 13號」。八成以上的人座號和姓名都相同、只有號碼不同時，先問老師是不是同一班。同一人有兩列、其中一列沒有學號時，留有學號的那列。 |
| 移出名冊的學生 | `cozy_teacher_roster_removed`（備份欄位 `rosterRemoved`） | 匯入後不在名單上的人放在這裡，分數等紀錄留著，之後匯回來就接得上。刪除班級、清除示範資料時一起清掉。 |
| 編輯名冊 | `RosterModule.leaveEditing()` | 存檔一律存回開始編輯的那一班；座號不會自動重編；按「儲存修改」才真的刪學生和分數。 |
| 編輯中不自動換班 | `isModuleEditing(module)`（`js/app.js`） | 名冊、座位、分組的 `isEditing()` 改成**函式**；`TimetableModule.isEditing` 仍是 true／false。要判斷時用 `isModuleEditing()`，兩種都看得懂。 |
| 分組資料 | `GroupsModule.newGroupId()`、`isManualMember()` | 每一組有固定的 `id`，復原和加分用它認組別，不要用組名或順序。手動加入、不在名冊上的人有 `manual: true`，名冊同步時不會被拿掉。 |
| 復原：座位、分組、加分、名冊 | `SeatingModule.undo()`、`GroupsModule.undo()`、各模組的 `undoSteps` | 每班分開記，只在記憶體裡，重新整理就沒有。之後才加的分數會留著。分組復原後會消失的組，如果又加過分，先列出來問。 |
| 復原匯入名冊 | `applyImport()`、`describeRecords()`、`SeatingModule.settingEdits` | 這次新增的學生已經有加分、作業、點名時先問，復原後放進移出名單，再匯入接得回來。匯入後只改過排座條件或講台位置時，座位還原、這兩樣保留老師後來改的。 |
| 復原：課表、行事曆 | `App.undoToast(owner, …)`、`TimetableModule.toastWithUndo()`、`CalendarModule.confirmUndo()` | 同一個模組一次只留一則「復原」。套用後老師又改過資料，按復原會先列出會不見的東西，取消就不動，提示會再出現一次（`onAction` 回傳 `false` 或得到 `false` 的 Promise）；自動整理、重新讀取不算改過。還有視窗開著時，會請老師先關掉。 |
| 改節次 | `TimetableModule.replacePeriods(kept)` | 節次增減或移動時，課表、調代課、備忘的節次編號一起改；`kept` 每一節的 `from` 是原本的編號。**不要直接改 `data.periods`**。原本的節次有移動才會回傳復原用的函式，沒有就是 null。 |
| 節次名稱與時間 | `TimetableModule.periodLabel(num)`、`normalizeTime(value)` | 顯示節次一律用 `periodLabel()`（加了早自習之後，第一節是第 2 列）。時間一律存成 `09:10`；`normalizeTime()` 看不懂時回傳空字串。 |
| 舊課表節次本來就重疊 | `TimetableModule.periodProblem()`、`periodsUntouched()` | 這次沒改節次就可以存，只在設定視窗提醒；有改節次就要先改好。 |
| 活動日期 | `CalendarModule.normalizeDate()`、`badEvents` | 斜線、只寫月日、民國年都會轉成 `2026-12-22`。看不懂的放在 `badEvents`，不顯示在月曆，但會留著讓老師改；存檔時要和 `events` 一起存（用 `saveEvents()`）。 |
| 缺交人次 | `ProgressModule.getMissingSummary(className)` | 首頁、催繳文字、儀表板、戰報都用這一個，不要自己另外算。還沒開始登記的作業不算；補繳不算缺交。 |

### 開發規範

1. **確認視窗用 `App.askConfirm({ title, html, confirmText, cancelText, altText })`**，回傳 Promise（`'confirm'`、`'alt'`，取消是 null）。需要換掉已開著的視窗內容時，用 `CalendarModule.openAskModal({ title, html, onConfirm, onCancel })`。不要再用瀏覽器的 `confirm()`。
2. **姓名、組名、班級、備註等老師打的或匯入的文字，放進 `innerHTML` 或列印頁前一律用 `escapeHtmlText()`**，屬性裡也要。放在 `onclick="函式('…')"` 引號裡的用 `escapeJsText()`。兩個都在 `js/cloud-sync.js`。用 `textContent`、`App.toast()`、`alert()` 顯示的不用跳脫，存檔的內容也不要跳脫。
3. **課表、行事曆、名冊匯入新增「復原」提示時用 `App.undoToast(this, 訊息, { onAction })`**，不要直接用 `App.toast()`。
4. **會輸出成圖片的區塊（課表、座位表）不要用 `color-mix()`**，html2canvas 看不懂，圖片會做不出來。
5. **改完要跑兩份測試，都要全過**：在 `cafe-review` 資料夾執行 `node 測試/test.mjs 修正中` 和 `node 測試/test_第一批.mjs 修正中`。

## v7.8.1 對調與清除資料（2026-12-24）

| 項目 | 位置 | 說明 |
|---|---|---|
| 學期課表和單日異動分開 | `TimetableModule.data.grid`、`overrides` | `grid` 是整學期的固定課表，只有「編輯學期課表」和匯入可以改。代課、請假、調課、對調都只寫進 `overrides['日期_節次']`，**不要再寫進 `grid`**（舊版會，所以每週都受影響）。 |
| 查某天某節上什麼課 | `TimetableModule.getLessonOn(dateStr, period)` | 固定課表加上當天異動；不用上課時回傳 null。首頁、側邊欄、自動切換班級、匯出都用這個，不要直接讀 `grid`。只要固定課表用 `getBaseLesson(day, period)`。 |
| 對調 | `swapLessons()`、`undoSwap()` | 兩節各寫一筆 `overrides`，用 `swapWith` 互相指向對方。放假或已有異動的節次不能對調。取消時兩節一起還原，之後另外登記的請假、代課會留著。 |
| 清除所有資料 | `StorageManager.clearOwnData()` | 只刪 `cozy_` 開頭的 key。同網域還有其他工具，**不能用 `localStorage.clear()`**；新的 key 一律用 `cozy_` 開頭。 |

## 🗓️ v7.8.0 定期活動與匯出 Google 行事曆（2026-12-23）

| 項目 | 位置 | 說明 |
|---|---|---|
| 重複活動 | `CalendarModule.REPEAT_TYPES`、`getOccurrenceStarts()` | 事件多兩個選填欄位：`repeat: { freq, until, skipHoliday }`（freq：weekly、biweekly、monthly、monthlyWeekday、yearly；until 空字串＝一直重複）與 `skipDates`（「刪這次」的日期）。沒有 `repeat` 的舊資料行為不變。 |
| 查詢事件 | `getEventsForDate()`、`getEventsForDateRange()` | 重複活動會展開成每一次，`startDate`／`endDate` 是那一次的日期，`id` 是原活動的，`seriesStartDate` 是第一次。**要找「某天有什麼活動」請用這兩個函式，不要直接篩 `CalendarModule.events`**。 |
| 每月第幾個星期幾 | `getMonthlyWeekday()` | 開始日是第 5 個時當成「最後一個」。每月 31 日、2 月 29 日遇到沒有那天的月份就跳過。 |
| 只要週次 | `getWeekList(false)` | 不查事件，比較快。 |
| 匯出 | `js/gcal-export.js` | 產生 .ics 檔，單向、手動，不連線到 Google。課表以畫面為準：放假日沒有課、請人代課的不匯出、代課與調課另成一筆，到學期結束日為止。識別碼（UID）固定，不要改格式（v7.9.2 改過一次結尾，之後不要再改）。取代 `timetable.js` 舊的 `exportToICS()`。 |
| 自動測試 | `測試/test.mjs` | 用法寫在檔案開頭；改行事曆或課表後請跑一次。 |
