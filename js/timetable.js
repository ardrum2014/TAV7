/**
 * 教師個人週課表與下一節課即時提醒模組 (支援代課/調課/節次時間自訂/一鍵切換當前班級)
 */
const TimetableModule = {
  data: null,
  overrides: {}, // date_period -> override object
  isEditing: false,
  copiedCell: null, // 暫存已複製的課堂資訊
  currentViewingWeek: 1, // 目前檢視的週次 (1 ~ N)

  activeSubTab: 'timetable', // 'timetable' | 'calendar'
  DAY_NAMES: ['', '週一', '週二', '週三', '週四', '週五'],

  load() {
    this.data = StorageManager.get(StorageManager.KEYS.TIMETABLE, StorageManager.getDefaultTimetable());
    if (!this.data || !this.data.periods || !Array.isArray(this.data.periods) || this.data.periods.length === 0) {
      this.data = StorageManager.getDefaultTimetable();
      StorageManager.set(StorageManager.KEYS.TIMETABLE, this.data);
    }
    // 以前匯入時存進去的「9:10」、數字節次名稱，自動補成標準寫法；看不懂的保留原字
    if (this.repairPeriods(this.data.periods)) StorageManager.set(StorageManager.KEYS.TIMETABLE, this.data);

    this.overrides = StorageManager.get(StorageManager.KEYS.TIMETABLE_OVERRIDES, {});
    if (typeof this.overrides !== 'object' || this.overrides === null) {
      this.overrides = {};
    }
  },

  // 時間轉成 09:10 這種寫法，看不懂就回傳空字串（接受 9:10、9：10、09:10:00、0910、9點10分、下午1:10）
  normalizeTime(value) {
    const text = String(value ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
    const m = text.match(/^(上午|早上|中午|下午|am|pm)?(\d{1,2})[:點時](\d{1,2})分?(?::\d{2})?(am|pm)?$/) || text.match(/^(上午|早上|中午|下午|am|pm)?(\d{1,2})(\d{2})(am|pm)?$/);
    if (!m) return '';
    const half = m[1] || m[4] || '';
    let hour = Number(m[2]);
    if (/下午|pm/.test(half) && hour < 12) hour += 12;
    if (half === '中午' && hour < 11) hour += 12;
    if (/上午|早上|am/.test(half) && hour === 12) hour = 0;
    if (hour > 23 || Number(m[3]) > 59) return '';
    return `${String(hour).padStart(2, '0')}:${m[3].padStart(2, '0')}`;
  },

  // 節次只寫數字時顯示成「第 1 節」
  normalizePeriodName(value) {
    const name = String(value ?? '').trim();
    return /^\d+$/.test(name.normalize('NFKC')) ? `第 ${Number(name.normalize('NFKC'))} 節` : name;
  },

  // 「第一節」「第 1 節」「1」都是 1；早自習、午休這類回傳 0
  periodNumber(name) {
    const m = String(name ?? '').normalize('NFKC').replace(/\s+/g, '').match(/^第?(\d+|[一二三四五六七八九]?十?[一二三四五六七八九]?)節?$/);
    if (!m || !m[1]) return 0;
    if (/\d/.test(m[1])) return Number(m[1]);
    const digit = (ch) => '零一二三四五六七八九'.indexOf(ch || '零');
    const [tens, ones] = m[1].includes('十') ? m[1].split('十') : ['零', m[1]];
    return (tens === '' ? 1 : digit(tens)) * 10 + digit(ones);
  },

  // 給老師看的節次名稱。加了早自習之後，第一節在課表上是第 2 列，不能直接寫「第 2 節」
  periodLabel(num) {
    if (!this.data) this.load();
    const p = this.data.periods.find(x => x.period === Number(num));
    return !p || this.periodNumber(p.name) === p.period ? `第 ${num} 節` : p.name;
  },

  // 直接改傳進來的 periods，有改到就回傳 true
  repairPeriods(periods) {
    let changed = false;
    periods.forEach(p => {
      const fixed = {
        name: this.normalizePeriodName(p.name),
        startTime: this.normalizeTime(p.startTime) || p.startTime,
        endTime: this.normalizeTime(p.endTime) || p.endTime
      };
      Object.keys(fixed).forEach(k => {
        if (fixed[k] === p[k]) return;
        p[k] = fixed[k];
        changed = true;
      });
    });
    return changed;
  },

  init() {
    this.load();

    if (!this.data.commonSubjects) {
      this.data.commonSubjects = ['生活科技', '資訊科技', '生物科技', '專題研究', '彈性學習', '班會與導師時間', '社團活動'];
    }
    if (!this.data.commonLocations) {
      this.data.commonLocations = ['生科教室', '電腦教室', '理化實驗室', '圖書館', '501教室', '生科準備室', '會議室'];
    }

    // 初始化當前週次為今天所在週
    if (typeof CalendarModule !== 'undefined') {
      const curWeek = CalendarModule.getCurrentWeekInfo();
      this.currentViewingWeek = curWeek.weekIndex || 1;
    } else {
      this.currentViewingWeek = 1;
    }

    this.bindEvents();
    this.renderGrid();
    this.updateSidebarWidget();

    // 每一分鐘自動更新提醒 Widget
    setInterval(() => {
      this.updateSidebarWidget();
    }, 30000);

    window.addEventListener('rosterUpdated', () => {
      this.data = StorageManager.get(StorageManager.KEYS.TIMETABLE, StorageManager.getDefaultTimetable());
      this.renderGrid();
      this.updateSidebarWidget();
    });

    window.addEventListener('calendarUpdated', () => {
      this.renderGrid();
      this.updateSidebarWidget();
    });
  },

  switchSubView(view) {
    this.activeSubTab = view;
    const ttBtn = document.getElementById('subTabTimetableBtn');
    const calBtn = document.getElementById('subTabCalendarBtn');
    const ttContainer = document.getElementById('timetableSubGridContainer');
    const calContainer = document.getElementById('timetableSubCalendarContainer');

    if (view === 'timetable') {
      ttBtn?.classList.add('active');
      calBtn?.classList.remove('active');
      ttContainer?.classList.remove('hidden');
      calContainer?.classList.add('hidden');
      this.renderGrid();
      this.updateSidebarWidget();
    } else {
      calBtn?.classList.add('active');
      ttBtn?.classList.remove('active');
      calContainer?.classList.remove('hidden');
      ttContainer?.classList.add('hidden');
      if (typeof CalendarModule !== 'undefined') {
        CalendarModule.render();
      }
    }
  },

  saveOverrides() {
    StorageManager.set(StorageManager.KEYS.TIMETABLE_OVERRIDES, this.overrides);
  },

  // 單日異動改完後：存檔並更新畫面
  applyOverrides() {
    this.saveOverrides();
    this.renderGrid();
    this.updateSidebarWidget();
  },

  // 學期固定課表的一格，只取班級、科目、地點
  // （v7.8.0 以前會把單日異動也寫進固定課表，那些欄位不採用）
  getBaseLesson(day, period) {
    const { className, subject, location } = ((this.data && this.data.grid) || {})[`${day}_${period}`] || {};
    if (!className || className === '空堂' || className === '無課') return { className: '', subject: '', location: '' };
    return { className, subject: subject || '', location: location || '' };
  },

  // 某一天某一節實際要上的課：固定課表加上當天的代課、請假、調課、對調。不用上課時回傳 null
  // 首頁、側邊欄、自動切換班級、匯出行事曆都用這個，才會和課表畫面一致
  getLessonOn(dateStr, period) {
    if (!this.data) this.load();
    const base = this.getBaseLesson(CalendarModule.parseDate(dateStr).getDay(), period);
    const override = this.overrides[`${dateStr}_${period}`];
    const type = (override && override.adjustmentType) || '';
    if (!type) return base.className ? { ...base, type } : null;
    if (type === 'sub_other') return null; // 這節由別人代課

    const lesson = { ...base, ...override };
    const className = override.substituteClassName || lesson.className;
    if (!className && override.swapWith && type === 'reschedule') return null; // 對調後變空堂
    return {
      className,
      subject: override.substituteSubject || lesson.subject,
      location: override.substituteLocation || lesson.location,
      type,
      tag: type === 'sub_me' ? '代課' : (override.rescheduleTag || '調課'),
      substitute: override.substitute || '',
      note: override.substituteNote || (override.swapWith ? `與${this.describeSlot(override.swapWith)}對調` : '')
    };
  },

  // 「2026-12-24_3」 -> 「12/24（週四）第 3 節」
  describeSlot(slotKey) {
    const [dateStr, period] = slotKey.split('_');
    const [, month, date] = dateStr.split('-').map(Number);
    const periodObj = ((this.data && this.data.periods) || []).find(p => p.period === Number(period));
    return `${month}/${date}（${this.DAY_NAMES[CalendarModule.parseDate(dateStr).getDay()]}）${periodObj ? periodObj.name : `第 ${period} 節`}`;
  },

  // 取得西元 ISO 週數 ID (例如: 2026-W30)
  getWeekId(d = new Date()) {
    const target = new Date(d.valueOf());
    const dayNr = (d.getDay() + 6) % 7;
    target.setDate(target.getDate() - dayNr + 3);
    const firstThursday = target.valueOf();
    target.setMonth(0, 1);
    if (target.getDay() !== 4) {
      target.setMonth(0, 1 + ((4 - target.getDay() + 7) % 7));
    }
    const weekNum = 1 + Math.round((firstThursday - target.valueOf()) / 604800000);
    return `${target.getFullYear()}-W${weekNum}`;
  },

  // 週次導航方法
  goToPrevWeek() {
    if (this.currentViewingWeek > 1) {
      this.currentViewingWeek--;
      this.renderGrid();
    }
  },

  goToNextWeek() {
    const total = (typeof CalendarModule !== 'undefined' && CalendarModule.config) ? CalendarModule.config.totalWeeks : 21;
    if (this.currentViewingWeek < total) {
      this.currentViewingWeek++;
      this.renderGrid();
    }
  },

  goToThisWeek() {
    if (typeof CalendarModule !== 'undefined') {
      const cur = CalendarModule.getCurrentWeekInfo();
      this.currentViewingWeek = cur.weekIndex || 1;
    } else {
      this.currentViewingWeek = 1;
    }
    this.renderGrid();
  },

  setViewingWeek(weekIdx) {
    this.currentViewingWeek = parseInt(weekIdx, 10) || 1;
    this.renderGrid();
  },

  // 設定視窗：所有修改先放在 settingsDraft，按「儲存所有設定」才套用，按取消就丟掉
  // 每一節的 from 是原本的節次編號（新增的沒有），deleted 表示儲存後要刪除
  openSettingsModal(draft = null) {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    this.settingsDraft = draft || {
      periods: this.data.periods.map(p => ({ ...p, from: p.period })),
      subjects: (this.data.commonSubjects || []).join(','),
      locations: (this.data.commonLocations || []).join(',')
    };

    modalTitle.textContent = `週課表與常用偏好設定`;
    this.updateSettingsModalBody();

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '儲存所有設定';
    confirmBtn.className = 'btn btn-primary';
    cancelBtn.textContent = '取消';

    const closeModal = () => { backdrop.classList.add('hidden'); };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;
    confirmBtn.onclick = () => this.submitSettings();
  },

  // 按「儲存所有設定」：檢查時間；刪掉的節次上有資料時，先列出來問
  submitSettings() {
    this.readSettingsInputs();
    const draft = this.settingsDraft;
    // 節次這次沒有改過：以前就重疊或看不懂的時間不擋，節次照原樣留著（視窗裡有提醒）
    if (this.periodsUntouched(draft) && this.periodProblem(this.data.periods)) {
      draft.periods = this.data.periods.map(p => ({ ...p, from: p.period }));
      return this.applySettings({ keepPeriods: true });
    }
    const kept = this.keptPeriods(draft);
    const invalid = kept.find(p => !p.startTime || !p.endTime || p.endTime <= p.startTime);
    const overlap = invalid ? -1 : kept.findIndex((p, i) => i > 0 && p.startTime < kept[i - 1].endTime);
    const bad = invalid || kept[overlap];
    if (!kept.length || bad) {
      const idx = draft.periods.indexOf(bad);
      document.getElementById('periodSettingsError').textContent = !bad ? '至少要留一節。'
        : !bad.startTime || !bad.endTime ? `「${bad.name || `第 ${idx + 1} 節`}」的時間還沒填完整。`
        : overlap > 0 ? `「${kept[overlap - 1].name || '前一節'}」還沒下課，「${bad.name || `第 ${idx + 1} 節`}」就開始了，請改好時間。`
        : `「${bad.name || `第 ${idx + 1} 節`}」的下課時間要比上課時間晚。`;
      if (bad) document.querySelector(`.period-${!bad.startTime ? 'start' : 'end'}-input[data-idx="${idx}"]`)?.focus();
      return;
    }

    const deleted = draft.periods.filter(p => p.deleted);
    const lost = this.describePeriodData(deleted.map(p => p.from));
    if (!lost.length) return this.applySettings();

    CalendarModule.openAskModal({
      title: '刪除節次',
      confirmText: '刪除並儲存',
      cancelText: '回去修改',
      html: `<p>刪除「${escapeHtmlText(deleted.map(p => p.name).join('、'))}」，下面這些資料會一起刪掉：</p>${CalendarModule.askListHtml(lost, 12)}<p>後面的節次會往前移，它們的課、調代課和備忘會跟著移。</p>`,
      onConfirm: () => this.applySettings(),
      onCancel: () => this.openSettingsModal(draft)
    });
  },

  // 設定視窗裡的節次和目前存的完全一樣（時間欄顯示不出來的舊寫法，沒重填也算沒改）
  periodsUntouched(draft) {
    const sameTime = (shown, saved) => shown === saved || (!shown && !this.normalizeTime(saved));
    return draft.periods.length === this.data.periods.length && draft.periods.every((p, i) => {
      const old = this.data.periods[i];
      return !p.deleted && p.from === old.period && p.name === String(old.name ?? '').trim()
        && sameTime(p.startTime, old.startTime) && sameTime(p.endTime, old.endTime);
    });
  },

  // 目前存的節次時間有沒有問題（看不懂、下課比上課早、前後重疊）；沒問題回傳空字串
  periodProblem(periods) {
    const label = (p) => `「${p.name || `第 ${p.period} 節`}」`;
    const bad = periods.find(p => !this.normalizeTime(p.startTime) || !this.normalizeTime(p.endTime) || p.endTime <= p.startTime);
    if (bad) return `${label(bad)}的時間有問題`;
    const sorted = [...periods].sort((a, b) => (a.startTime < b.startTime ? -1 : a.startTime > b.startTime ? 1 : 0));
    const i = sorted.findIndex((p, n) => n > 0 && p.startTime < sorted[n - 1].endTime);
    return i > 0 ? `${label(sorted[i - 1])}和${label(sorted[i])}的時間重疊` : '';
  },

  // 設定視窗裡要留下的節次，依上課時間排好
  keptPeriods(draft) {
    return draft.periods.filter(p => !p.deleted).sort((a, b) => (a.startTime < b.startTime ? -1 : a.startTime > b.startTime ? 1 : 0));
  },

  // 這幾節上面有哪些資料（刪除節次前列給老師看）；匯入時每週課表本來就會換掉，不用列
  describePeriodData(periodNums, { grid = true } = {}) {
    const lines = [];
    periodNums.forEach(num => {
      if (!grid) return;
      const name = this.data.periods.find(p => p.period === num)?.name || `第 ${num} 節`;
      for (let day = 1; day <= 5; day++) {
        const { className, subject } = this.getBaseLesson(day, num);
        if (className) lines.push(`每週課表 ${this.DAY_NAMES[day]}${name}：${className} ${subject}`.trim());
      }
    });
    Object.keys(this.overrides).sort().forEach(key => {
      if (!periodNums.includes(Number(key.split('_')[1]))) return;
      const o = this.overrides[key];
      const type = { sub_me: '代課', sub_other: '請假', reschedule: '調課' }[o.adjustmentType] || '異動';
      lines.push(`${this.describeSlot(key)}：${o.swapWith ? `和${this.describeSlot(o.swapWith)}的對調（另一節會換回原本的課）` : `登記的${type}`}`);
    });
    CalendarModule.notes.forEach(n => {
      if (periodNums.includes(n.period)) lines.push(`${this.describeSlot(`${n.date}_${n.period}`)}：備忘「${n.content}」`);
    });
    return lines;
  },

  // 套用設定視窗的內容。節次有增減時，課表、調代課（含對調雙方）、備忘的節次編號一起改
  // keepPeriods：節次沒有改，順序也不要動
  applySettings({ keepPeriods = false } = {}) {
    const draft = this.settingsDraft;
    const kept = keepPeriods ? draft.periods : this.keptPeriods(draft);
    const split = (text) => text.split(/[,，、]/).map(t => t.trim()).filter(Boolean);
    const removed = draft.periods.some(p => p.deleted);

    const undo = this.replacePeriods(kept);
    this.data.commonSubjects = split(draft.subjects);
    this.data.commonLocations = split(draft.locations);
    this.settingsDraft = null;
    this.saveAll();
    document.getElementById('modalBackdrop').classList.add('hidden');

    if (!undo) App.toast('課表時間與常用項目設定已儲存。');
    else this.toastWithUndo(removed ? '課表時間與常用項目設定已儲存。' : '設定已儲存，節次照上課時間排好了，原本的課、調代課和備忘都跟著移。', undo);
  },

  // 套用設定或匯入課表並存檔後，顯示附「復原」的提示。按下時如果資料和剛套用完不同，先列出會不見的是什麼
  // inRange(節次)：復原會動到哪些節次的調代課和備忘，沒給就是全部
  toastWithUndo(message, undo, inRange = () => true) {
    const applied = this.undoSnapshot();
    App.undoToast(this, message, {
      duration: 12000,
      onAction: () => CalendarModule.confirmUndo(this.describeChangesSince(applied, inRange), undo)
    });
  },

  undoSnapshot() {
    return JSON.parse(JSON.stringify({ data: this.data, overrides: this.overrides, notes: CalendarModule.notes }));
  },

  // 和 snapshot 比，之後改了哪些東西（給老師看的說明）；只有寫法不同、內容一樣的不算
  describeChangesSince(snapshot, inRange) {
    const old = snapshot.data;
    const now = this.data;
    const same = (a, b) => CalendarModule.sameContent(a, b);
    const nameOf = (num) => now.periods.find(p => p.period === num)?.name || `第 ${num} 節`;
    const lines = [];

    const lesson = (grid, key) => {
      const { className, subject, location } = (grid || {})[key] || {};
      return !className || className === '空堂' || className === '無課' ? '' : [className, subject, location].filter(Boolean).join(' ');
    };
    [...new Set([...Object.keys(old.grid || {}), ...Object.keys(now.grid || {})])].sort().forEach(key => {
      if (lesson(old.grid, key) === lesson(now.grid, key)) return;
      const [day, num] = key.split('_').map(Number);
      lines.push(`每週課表 ${this.DAY_NAMES[day]}${nameOf(num)}：改成${lesson(now.grid, key) || '空堂'}`);
    });

    const typeOf = (o) => o.swapWith ? '對調' : { sub_me: '代課', sub_other: '請假', reschedule: '調課' }[o.adjustmentType] || '異動';
    [...new Set([...Object.keys(snapshot.overrides), ...Object.keys(this.overrides)])].sort().forEach(key => {
      const [before, after] = [snapshot.overrides[key], this.overrides[key]];
      if (!inRange(Number(key.split('_')[1])) || same(before, after)) return;
      lines.push(`${this.describeSlot(key)}：${!after ? `取消了${typeOf(before)}` : before ? `改過的${typeOf(after)}` : `登記的${typeOf(after)}`}`);
    });

    CalendarModule.diffById(snapshot.notes, CalendarModule.notes).forEach(({ before, after }) => {
      const n = after || before;
      if (n.period && !inRange(Number(n.period))) return;
      const what = !after ? '刪掉了備忘' : !before ? '新增的備忘'
        : same({ ...before, done: '' }, { ...after, done: '' }) ? (after.done ? '勾選完成的備忘' : '取消勾選的備忘') : '改過的備忘';
      lines.push(`${n.period ? this.describeSlot(`${n.date}_${n.period}`) : n.date}：${what}「${n.content}」`);
    });

    if (!same(old.periods, now.periods)) lines.push('節次名稱或時間的修改');
    if (!same(old.commonSubjects, now.commonSubjects)) lines.push('常用科目的修改');
    if (!same(old.commonLocations, now.commonLocations)) lines.push('常用教室／地點的修改');
    return lines;
  },

  // 換成新的節次。kept 每一節的 from 是原本的編號（新增的沒有）；調代課、備忘、課表會跟著移
  // 原本的節次有移動或刪除時，回傳復原用的函式；都沒動就回傳 null
  replacePeriods(kept) {
    const before = JSON.stringify({ data: this.data, overrides: this.overrides, notes: CalendarModule.notes });
    const moved = this.data.periods.some(p => kept[p.period - 1]?.from !== p.period);
    if (moved || kept.length !== this.data.periods.length) this.movePeriods(kept);
    if (moved) AutoClassSwitch.renumber(num => kept.findIndex(p => p.from === num) + 1);
    this.data.periods = kept.map(({ from, deleted, ...p }, i) => ({ ...p, period: i + 1, name: p.name || `第 ${i + 1} 節` }));
    if (!moved) return null;
    return () => {
      const old = JSON.parse(before);
      this.data = old.data;
      this.overrides = old.overrides;
      CalendarModule.notes = old.notes;
      AutoClassSwitch.renumber(num => kept[num - 1]?.from);
      this.saveAll();
    };
  },

  // 把課表、調代課、備忘搬到新的節次編號；被刪掉的節次，資料一起移除
  movePeriods(kept) {
    const oldNums = this.data.periods.map(p => p.period);
    const newNums = new Map(kept.map((p, i) => [p.from, i + 1]).filter(([from]) => from));
    // 編號不在節次表裡的舊資料（畫面上本來就看不到）保持在最後面，不要混進新的節次
    const move = (num) => oldNums.includes(num) ? newNums.get(num) : num + kept.length - oldNums.length;

    const grid = {};
    Object.entries(this.data.grid).forEach(([key, cell]) => {
      const [day, num] = key.split('_').map(Number);
      if (move(num)) grid[`${day}_${move(num)}`] = cell;
    });

    const moveKey = (key) => {
      const [date, num] = key.split('_');
      return move(Number(num)) ? `${date}_${move(Number(num))}` : '';
    };
    // 對調的其中一節被刪掉：另一節換回原本的課
    Object.keys(this.overrides).forEach(key => {
      const partner = this.overrides[key] && this.overrides[key].swapWith;
      if (partner && !moveKey(key)) this.unlinkSwap(partner, key);
    });
    const overrides = {};
    Object.entries(this.overrides).forEach(([key, o]) => {
      const newKey = moveKey(key);
      if (!newKey) return;
      overrides[newKey] = {
        ...o,
        ...(o.period ? { period: move(Number(o.period)) } : {}),
        ...(o.swapWith ? { swapWith: moveKey(o.swapWith) } : {})
      };
    });

    this.data.grid = grid;
    this.overrides = overrides;
    CalendarModule.notes = CalendarModule.notes
      .map(n => n.period ? { ...n, period: move(n.period) } : n)
      .filter((n, i) => n.period || !CalendarModule.notes[i].period);
  },

  // 課表、調代課、備忘一起存好，再通知各頁更新一次
  saveAll() {
    StorageManager.set(StorageManager.KEYS.TIMETABLE, this.data);
    StorageManager.set(StorageManager.KEYS.TIMETABLE_OVERRIDES, this.overrides);
    CalendarModule.saveNotes();
  },

  // 動態更新/渲染偏好設定彈窗內容
  updateSettingsModalBody() {
    const modalBody = document.getElementById('modalBody');
    if (!modalBody) return;

    const { periods, subjects, locations } = this.settingsDraft;
    const oldProblem = this.periodProblem(this.data.periods);

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 18px; font-size: 0.95rem; color: var(--text-main);">
        
        <!-- Part 1: 上課節次與時間 -->
        <div>
          <h4 style="margin: 0 0 8px 0; color: var(--color-espresso); font-weight: bold; border-bottom: 2px solid var(--border-color); padding-bottom: 4px; display: flex; align-items: center; gap: 6px;">
            <i class="fa-solid fa-clock" style="color: var(--color-leaf-green);"></i> 1. 設定各節次上課時間
          </h4>
          <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 8px;">
            您可以任意編輯節次名稱（如：早自習、第一節、午休、夜校一）、時間，或新增/刪除節次欄位：
          </div>
          <div style="display: flex; flex-direction: column; gap: 6px; max-height: 180px; overflow-y: auto; padding-right: 4px; border: 1px solid var(--border-color); padding: 8px; border-radius: 8px; background: var(--bg-secondary); margin-bottom: 8px;">
            ${periods.map((p, idx) => p.deleted ? `
              <div class="period-row-deleted">
                <span><s>${escapeHtmlText(p.name)} ${p.startTime}-${p.endTime}</s>　儲存後刪除</span>
                <button type="button" class="btn btn-sm btn-outline" onclick="TimetableModule.deletePeriod(${idx})">復原</button>
              </div>
            ` : `
              <div style="display: flex; align-items: center; gap: 8px;">
                <input type="text" class="form-control period-name-input" data-idx="${idx}" value="${escapeHtmlText(p.name)}" style="width: 90px; padding: 4px 8px;" placeholder="節次名稱">
                <input type="time" class="form-control period-start-input" data-idx="${idx}" value="${escapeHtmlText(p.startTime)}" style="padding: 4px 8px;">
                <span>至</span>
                <input type="time" class="form-control period-end-input" data-idx="${idx}" value="${escapeHtmlText(p.endTime)}" style="padding: 4px 8px;">
                <button type="button" class="btn btn-sm btn-outline-danger" onclick="TimetableModule.deletePeriod(${idx})" style="padding: 4px 8px; font-size: 0.75rem;" title="刪除此節次">
                  <i class="fa-solid fa-trash"></i>
                </button>
              </div>
              ${[p.startTime, p.endTime].some(t => t && !this.normalizeTime(t)) ? `<div class="period-time-hint">原本寫「${escapeHtmlText(p.startTime)}-${escapeHtmlText(p.endTime)}」看不懂，請重填時間</div>` : ''}
            `).join('')}
          </div>
          ${oldProblem ? `<div class="period-time-hint" id="periodOldProblem">原本的${escapeHtmlText(oldProblem)}，有空請改好。這次不改節次的話，其他設定仍然可以儲存。</div>` : ''}
          <div id="periodSettingsError" class="ask-form-error" aria-live="polite"></div>
          <button type="button" class="btn btn-sm btn-secondary" onclick="TimetableModule.addNewPeriod()">
            <i class="fa-solid fa-plus"></i> 新增節次欄位
          </button>
        </div>

        <!-- Part 2: 常用科目與教室 -->
        <div>
          <h4 style="margin: 0 0 8px 0; color: var(--color-espresso); font-weight: bold; border-bottom: 2px solid var(--border-color); padding-bottom: 4px; display: flex; align-items: center; gap: 6px;">
            <i class="fa-solid fa-sliders" style="color: var(--color-amber);"></i> 2. 編輯常用科目與教室清單
          </h4>
          <p style="margin: 0 0 8px 0; color: var(--text-muted); font-size: 0.8rem;">
            項目間用逗號分隔：
          </p>
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div>
              <label style="font-weight: bold; margin-bottom: 4px; display: block; font-size: 0.88rem;">常用科目：</label>
              <input type="text" id="commonSubjectsInput" class="form-control" value="${escapeHtmlText(subjects)}" placeholder="生活科技,資訊科技,生物科技..." style="width: 100%;">
            </div>
            <div>
              <label style="font-weight: bold; margin-bottom: 4px; display: block; font-size: 0.88rem;">常用教室 / 地點：</label>
              <input type="text" id="commonLocationsInput" class="form-control" value="${escapeHtmlText(locations)}" placeholder="生科教室,電腦教室,理化實驗室..." style="width: 100%;">
            </div>
          </div>
        </div>

      </div>
    `;
  },

  // 把設定視窗目前填的內容收進暫存
  readSettingsInputs() {
    const draft = this.settingsDraft;
    document.querySelectorAll('#modalBody .period-name-input').forEach(input => {
      const p = draft.periods[input.dataset.idx];
      p.name = input.value.trim();
      p.startTime = document.querySelector(`.period-start-input[data-idx="${input.dataset.idx}"]`).value;
      p.endTime = document.querySelector(`.period-end-input[data-idx="${input.dataset.idx}"]`).value;
    });
    draft.subjects = document.getElementById('commonSubjectsInput').value;
    draft.locations = document.getElementById('commonLocationsInput').value;
  },

  // 新節次的預設時間：接在最後一節後面，隔 10 分鐘、上 50 分鐘
  nextPeriodTime(periods) {
    const toMins = (t) => { const [h, m] = (this.normalizeTime(t) || '08:00').split(':').map(Number); return h * 60 + m; };
    const toTime = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
    const last = periods[periods.length - 1];
    const start = last ? toMins(last.endTime) + 10 : 480;
    return start + 50 < 1440 ? { startTime: toTime(start), endTime: toTime(start + 50) } : { startTime: '08:00', endTime: '08:50' };
  },

  // 新增節次欄位
  addNewPeriod() {
    this.readSettingsInputs();
    const kept = this.settingsDraft.periods.filter(p => !p.deleted);
    this.settingsDraft.periods.push({ name: `第 ${kept.length + 1} 節`, ...this.nextPeriodTime(kept) });
    this.updateSettingsModalBody();
  },

  // 刪除節次欄位：先標記，按「儲存所有設定」才真的刪；再按一次可以復原
  deletePeriod(idx) {
    this.readSettingsInputs();
    const { periods } = this.settingsDraft;
    if (periods[idx].from) periods[idx].deleted = !periods[idx].deleted;
    else periods.splice(idx, 1);
    this.updateSettingsModalBody();
  },

  saveData() {
    StorageManager.set(StorageManager.KEYS.TIMETABLE, this.data);
    this.renderGrid();
    this.updateSidebarWidget();
  },

  toggleEdit() {
    this.isEditing = !this.isEditing;
    const btn = document.getElementById('toggleTimetableEditBtn');
    if (btn) {
      if (this.isEditing) {
        btn.innerHTML = '<i class="fa-solid fa-check"></i> 完成編輯';
        btn.className = 'btn btn-success';
        App.toast('編輯學期課表中：點任一格填入班級、科目與教室，完成後按「完成編輯」。', { duration: 5000 });
      } else {
        btn.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> 編輯學期課表';
        btn.className = 'btn btn-primary';
        App.toast('學期課表已儲存。平常點格子可登記本週調代課與備忘。', { duration: 4500 });
      }
    }
    this.renderGrid();
  },

  // 把目前這一週的課表畫成圖片（匯出和列印共用）。不論成功或失敗，畫面都會恢復原狀
  async renderTimetableCanvas() {
    const card = document.getElementById('timetableGridContainer');
    const actionBtns = [...card.querySelectorAll('.btn-chip, .btn-outline, .btn-sm, .empty-cell-text, .edit-icon-hint')];
    const tempHeader = document.createElement('div');
    tempHeader.className = 'export-temp-header';
    tempHeader.style.cssText = 'text-align: center; margin-bottom: 12px; padding-bottom: 8px; border-bottom: 2px solid var(--ochre);';
    const now = new Date();
    const dateStr = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;
    tempHeader.innerHTML = `
      <h2 style="margin: 0; color: var(--ochre); font-family: var(--font-family-title), sans-serif; font-size: 1.4rem;">教師個人週課表</h2>
      <div style="font-size: 0.85rem; color: var(--ochre); margin-top: 4px;">產出日期：${dateStr} | 課表版本：${(StorageManager.get(StorageManager.KEYS.SEMESTER_CONFIG, StorageManager.getDefaultSemesterConfig()) || {}).semesterName || ''}</div>
    `;

    try {
      card.insertBefore(tempHeader, card.firstChild);
      actionBtns.forEach(btn => { btn.style.visibility = 'hidden'; });
      return await html2canvas(card, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        // 圖片是白底，深色模式也要用淺色主題畫，字才看得清楚
        onclone: (doc) => {
          doc.body.classList.remove('theme-cozy-dark');
          const style = doc.createElement('style');
          style.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
          doc.head.appendChild(style);
          // 圖示的顏色是套件先抄好的深色主題顏色，改成跟著文字
          doc.querySelectorAll('html2canvaspseudoelement').forEach(el => { el.style.color = 'inherit'; });
        }
      });
    } finally {
      actionBtns.forEach(btn => { btn.style.visibility = ''; });
      tempHeader.remove();
    }
  },

  // 📸 一鍵將教師週課表匯出為高畫質 PNG 圖片
  async exportPNG() {
    try {
      const canvas = await this.renderTimetableCanvas();
      const timestamp = StorageManager.getFormattedTimestamp();
      const link = document.createElement('a');
      link.download = `${timestamp}_教師個人週課表.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (err) {
      console.error(err);
      App.toast('圖片沒有做成功，課表資料沒有受影響。請重新整理網頁再試一次。', { type: 'warn', duration: 8000 });
    }
  },

  // 🖨️ 一鍵將教師週課表渲染為滿版圖檔列印 (100% 保證單頁 A4 不跨頁)
  async printTimetable() {
    try {
      const canvas = await this.renderTimetableCanvas();
      const imgData = canvas.toDataURL('image/png');
      const printWindow = window.open('', '_blank');

      if (!printWindow) {
        alert('請允許開啟彈出視窗以進行列印！');
        return;
      }

      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>教師個人週課表 列印</title>
          <style>
            @page { size: A4 landscape; margin: 0; }
            html, body { margin: 0; padding: 0; width: 100vw; height: 100vh; display: flex; justify-content: center; align-items: center; background: #ffffff; overflow: hidden; }
            img { max-width: 96vw; max-height: 94vh; object-fit: contain; display: block; }
          </style>
        </head>
        <body>
          <img src="${imgData}" onload="setTimeout(function(){ window.print(); window.close(); }, 300);" />
        </body>
        </html>
      `);
      printWindow.document.close();
    } catch (err) {
      console.error(err);
      App.toast('列印沒有成功，課表資料沒有受影響。請重新整理網頁再試一次。', { type: 'warn', duration: 8000 });
    }
  },

  bindEvents() {
    document.getElementById('timetableExcelInput')?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        this.importExcel(file);
      }
      e.target.value = '';
    });
  },

  // 開啟 📥 讀取/訂閱 Google 日曆網址彈窗
  openGoogleImportModal() {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `讀取並訂閱線上 Google 日曆 (反向自動同步)`;

    const currentUrl = this.data.googleCalendarUrl || '';

    modalBody.innerHTML = `
      <div style="font-size: 0.95rem; line-height: 1.6; color: var(--text-main);">
        <p style="color: var(--color-leaf-green); font-weight: bold; font-size: 1.05rem; margin-bottom: 8px;">
          方式一：貼入 Google 日曆網址或非公開 .ics 網址
        </p>
        
        <div style="margin: 10px 0;">
          <input type="url" id="googleIcalUrlInput" class="form-control" value="${escapeHtmlText(currentUrl)}" placeholder="貼入 非公開網址 (iCal 格式) 或 日曆 ID (如 abc123@group.calendar.google.com)">
        </div>

        <div style="margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border-color);">
          <p style="color: var(--color-terracotta); font-weight: bold; font-size: 1.05rem; margin-bottom: 6px;">
            方式二：直接上傳 Google 行事曆匯出的 .ics 檔案 (100% 免連線成功)
          </p>
          <input type="file" id="localIcsFileInput" accept=".ics" class="form-control">
        </div>

        <div style="padding: 12px; border-radius: 8px; background: var(--bg-secondary); border: 1px dashed var(--border-color); font-size: 0.85rem; margin-top: 14px;">
          <b>如何使用「方式一」非公開網址？</b>
          <ol style="margin-left: 20px; margin-top: 6px; margin-bottom: 4px;">
            <li>開啟 <a href="https://calendar.google.com" target="_blank" style="color: var(--color-terracotta); text-decoration: underline;">Google 日曆網頁版</a>，點擊左側日曆旁的 <b>「⋮」->「設定與共用」</b>。</li>
            <li>捲動至最下方找到 <b>「整合日曆」</b>。</li>
            <li>在 <b>「非公開網址 (iCal 格式)」</b> 處按右側 <b>複製圖示</b>，貼至上面方式一即可！</li>
          </ol>
        </div>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '讀取網址並同步';
    confirmBtn.className = 'btn btn-accent';

    const closeModal = () => {
      backdrop.classList.add('hidden');
      confirmBtn.textContent = '確定';
    };

    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;

    // 監聽方式二：本機檔案上傳
    document.getElementById('localIcsFileInput')?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        closeModal();
        this.loadIcsFile(file);
      }
    });

    confirmBtn.onclick = () => {
      const url = document.getElementById('googleIcalUrlInput').value.trim();
      if (!url) {
        alert('請輸入 Google 日曆網址或選取 .ics 檔案！');
        return;
      }
      closeModal();
      this.syncFromGoogleCalendarUrl(url);
    };
  },

  // 本機直接讀取解析 .ics 檔案 (離線 100% 成功)
  loadIcsFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const icsText = e.target.result;
        const events = this.parseICS(icsText);
        if (events.length === 0) {
          return alert('未在該 .ics 檔案中找到任何有效的行程活動！');
        }
        this.data.remoteEvents = events;
        this.saveData();
        App.toast(`已從行事曆檔案【${file.name}】讀取並匯入了 ${events.length} 個行程活動。`);
      } catch (err) {
        alert(`解析 .ics 檔案失敗：${err.message || err}`);
      }
    };
    reader.readAsText(file);
  },

  // 從 Google 日曆 iCal / ICS 網址抓取與解析行程 (帶有 4 秒超時防護與代理切換)
  async syncFromGoogleCalendarUrl(url) {
    if (!url) return;

    try {
      let fetchUrl = url.trim();

      // 1. 若使用者填入 日曆 ID (例如: test@gmail.com)
      if (!fetchUrl.startsWith('http') && fetchUrl.includes('@')) {
        fetchUrl = `https://calendar.google.com/calendar/ical/${encodeURIComponent(fetchUrl)}/public/basic.ics`;
      }

      // 2. 若使用者貼入網頁內嵌網址 (embed)
      if (fetchUrl.includes('calendar.google.com/calendar/embed')) {
        const match = fetchUrl.match(/src=([^&]+)/);
        if (match && match[1]) {
          fetchUrl = `https://calendar.google.com/calendar/ical/${match[1]}/public/basic.ics`;
        }
      }

      let icsText = null;

      const fetchWithTimeout = async (srcUrl, timeoutMs = 4000) => {
        const controller = new AbortController();
        const id = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const res = await fetch(srcUrl, { signal: controller.signal });
          clearTimeout(id);
          if (res.ok) {
            const txt = await res.text();
            if (txt && txt.includes('BEGIN:VCALENDAR')) return txt;
          }
        } catch (e) {
          clearTimeout(id);
        }
        return null;
      };

      // 先嘗試直接連線；失敗時，經老師同意才改走第三方代理網站
      icsText = await fetchWithTimeout(fetchUrl);
      if (!icsText) {
        const useProxy = confirm(
          '瀏覽器無法直接讀取這個日曆網址。\n\n' +
          '要改透過第三方代理網站（allorigins.win、corsproxy.io）讀取嗎？\n\n' +
          '注意：日曆網址會被傳給這些第三方網站。\n' +
          '如果您貼的是 Google 日曆的「私人網址（密用網址）」，建議按「取消」，改用「上傳 .ics 檔案」匯入，比較安全。'
        );
        if (useProxy) {
          icsText = await fetchWithTimeout(`https://api.allorigins.win/raw?url=${encodeURIComponent(fetchUrl)}`);
          if (!icsText) {
            icsText = await fetchWithTimeout(`https://corsproxy.io/?${encodeURIComponent(fetchUrl)}`);
          }
        }
      }

      if (!icsText) {
        return alert(`網路連線提醒：\n受限於瀏覽器跨網域安全保護 (CORS) 限制，網頁無法直接聯網讀取此 Google 日曆密用網址。\n\n請改用「方式二：上傳 .ics 檔案」：\n點擊視窗中的「方式二：選擇檔案」，選取您從 Google 日曆「匯出」下載的 .ics 檔，即可匯入。`);
      }

      const events = this.parseICS(icsText);

      if (events.length === 0) {
        return alert('未能從該日曆讀取到任何行程，請確認日曆中是否有建立行程活動！');
      }

      this.data.googleCalendarUrl = fetchUrl;
      this.data.remoteEvents = events;
      this.saveData();

      App.toast(`已從您的 Google 日曆自動讀取並同步了 ${events.length} 個行程活動。`);
    } catch (err) {
      alert(`建議解法：\n請使用「方式二：上傳 .ics 檔案」，選取您從 Google 日曆下載的 .ics 檔案即可 100% 秒速匯入！`);
      console.error(err);
    }
  },

  // 簡易通用 iCalendar (ICS) 格式解析器
  parseICS(icsText) {
    const events = [];
    const lines = icsText.split(/\r?\n/);
    let inEvent = false;
    let currentEvent = {};

    for (let line of lines) {
      if (line.startsWith('BEGIN:VEVENT')) {
        inEvent = true;
        currentEvent = {};
      } else if (line.startsWith('END:VEVENT')) {
        inEvent = false;
        if (currentEvent.summary) {
          events.push(currentEvent);
        }
      } else if (inEvent) {
        if (line.startsWith('SUMMARY:')) currentEvent.summary = line.replace('SUMMARY:', '').trim();
        else if (line.startsWith('LOCATION:')) currentEvent.location = line.replace('LOCATION:', '').trim();
        else if (line.startsWith('DESCRIPTION:')) currentEvent.description = line.replace('DESCRIPTION:', '').trim();
        else if (line.startsWith('DTSTART')) currentEvent.dtstart = line.split(':')[1] || '';
        else if (line.startsWith('DTEND')) currentEvent.dtend = line.split(':')[1] || '';
      }
    }
    return events;
  },

  // 計算並更新側邊欄時間下方的「下一節課提醒」Widget
  updateSidebarWidget() {
    const textEl = document.getElementById('nextClassText');
    if (!textEl) return;

    const info = this.calculateNextClassInfo();
    textEl.innerHTML = info.html;
  },

  // 計算下一節課與目前課程邏輯
  calculateNextClassInfo() {
    if (!this.data || !this.data.periods) {
      return { html: '<span style="color:var(--text-muted);">課表載入中...</span>' };
    }

    const now = new Date();
    let day = now.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
    const currentMins = now.getHours() * 60 + now.getMinutes();

    // 課表還沒填任何一格：提示去填，而不是說「今天沒課」
    const hasAnyLesson = Object.values(this.data.grid || {}).some(c => c && c.className && c.className !== '空堂' && c.className !== '無課');
    if (!hasAnyLesson) {
      return { html: '<span style="color:var(--color-terracotta); font-weight:bold;">尚未填寫課表</span>，點這裡開始' };
    }

    const timeToMins = (timeStr) => {
      if (!timeStr) return 0;
      const [h, m] = timeStr.split(':').map(Number);
      return h * 60 + m;
    };

    // 假日 (週六、週日)：提醒週一第一節
    if (day === 0 || day === 6) {
      const monday = CalendarModule.addDaysStr(StorageManager.localDateStr(now), day === 6 ? 2 : 1);
      const first = this.data.periods.find(p => this.getLessonOn(monday, p.period)?.className);
      if (first) {
        const monFirst = this.getLessonOn(monday, first.period);
        return {
          html: `週一${escapeHtmlText(this.periodLabel(first.period))}：<b style="color:var(--color-terracotta);">${monFirst.className}</b> ${monFirst.subject}`
        };
      }
      return { html: '週末假期，祝您休息愉快！' };
    }

    const periods = this.data.periods;
    let currentCourse = null;
    let nextCourse = null;

    for (let p of periods) {
      const start = timeToMins(p.startTime);
      const end = timeToMins(p.endTime);
      const cell = this.getLessonOn(StorageManager.localDateStr(now), p.period);

      if (cell && cell.className) {
        // 目前正在上課中
        if (currentMins >= start && currentMins < end) {
          currentCourse = { period: p, cell };
        }
        // 即將到來的下一節課
        else if (currentMins < start && !nextCourse) {
          nextCourse = { period: p, cell };
        }
      }
    }

    // 1. 若目前正在上課中
    if (currentCourse) {
      const subBadge = currentCourse.cell.substitute ? 
        `<span style="color:var(--color-amber); font-weight:bold;"> [代課: ${currentCourse.cell.substitute}]</span>` : '';
      return {
        html: `上課中 (${currentCourse.period.name})：<b style="color:var(--color-leaf-green);">${currentCourse.cell.className}</b> ${currentCourse.cell.subject}${subBadge}`
      };
    }

    // 2. 若今天接下來還有課
    if (nextCourse) {
      const subBadge = nextCourse.cell.substitute ? 
        `<span style="color:var(--color-amber); font-weight:bold;"> [代課: ${nextCourse.cell.substitute}]</span>` : '';
      return {
        html: `下一節 (${nextCourse.period.startTime})：<b style="color:var(--color-terracotta);">${nextCourse.cell.className}</b> ${nextCourse.cell.subject}${subBadge}`
      };
    }

    // 3. 今天課程已結束，尋找明天或週一的第一節課
    let nextDay = day + 1;
    if (nextDay > 5) nextDay = 1;
    const nextDayName = this.DAY_NAMES[nextDay] || '明天';

    const nextDateStr = CalendarModule.addDaysStr(StorageManager.localDateStr(now), day === 5 ? 3 : 1);

    for (let p of periods) {
      const cell = this.getLessonOn(nextDateStr, p.period);
      if (cell && cell.className) {
        const subBadge = cell.substitute ? ` [代: ${cell.substitute}]` : '';
        return {
          html: `${nextDayName}${escapeHtmlText(this.periodLabel(p.period))} (${p.startTime})：<b>${cell.className}</b> ${cell.subject}${subBadge}`
        };
      }
    }

    return { html: '今日與明日無課，享受充實時光！' };
  },

  // 渲染 5 天 x 8 節 主課表表格 (結合學期行事曆週次、真實日期、放假停課與跨週調代課)
  renderGrid() {
    const container = document.getElementById('timetableGridContainer');
    if (!container) return;

    if (!this.data || !this.data.periods || !Array.isArray(this.data.periods) || this.data.periods.length === 0 || !this.data.grid) {
      this.data = StorageManager.getDefaultTimetable();
      StorageManager.set(StorageManager.KEYS.TIMETABLE, this.data);
    }

    const periods = this.data.periods || [];
    const grid = this.data.grid || {};

    const viewingWeek = this.currentViewingWeek || 1;
    const weekDays = (typeof CalendarModule !== 'undefined') ? CalendarModule.getWeekDaysDates(viewingWeek) : [];
    const weekInfo = (typeof CalendarModule !== 'undefined') ? (CalendarModule.getWeekList().find(w => w.weekIndex === viewingWeek) || {}) : {};
    const curActualWeek = (typeof CalendarModule !== 'undefined') ? CalendarModule.getCurrentWeekInfo().weekIndex : 1;
    const totalWeeks = (typeof CalendarModule !== 'undefined' && CalendarModule.config) ? (CalendarModule.config.totalWeeks || 21) : 21;
    const weekEvents = weekInfo.events || [];

    const now = new Date();
    const dateStr = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;

    let html = `
      <!-- 頂部週次導覽與模式狀態列 (週課表 + 行事曆雙核心) -->
      <div class="timetable-nav-banner" style="background: var(--bg-secondary); border-radius: 10px; padding: 12px 16px; margin-bottom: 14px; border: 1.5px solid var(--border-color);">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          
          <!-- 週次切換按鈕群 -->
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <div class="btn-group">
              <button type="button" class="btn btn-sm btn-outline" onclick="TimetableModule.goToPrevWeek()" ${viewingWeek <= 1 ? 'disabled' : ''} title="上一週">
                <i class="fa-solid fa-chevron-left"></i> 上一週
              </button>
              <button type="button" class="btn btn-sm ${viewingWeek === curActualWeek ? 'btn-primary' : 'btn-outline'}" onclick="TimetableModule.goToThisWeek()" title="回到本週">
                本週 (第 ${curActualWeek} 週)
              </button>
              <button type="button" class="btn btn-sm btn-outline" onclick="TimetableModule.goToNextWeek()" ${viewingWeek >= totalWeeks ? 'disabled' : ''} title="下一週">
                下一週 <i class="fa-solid fa-chevron-right"></i>
              </button>
            </div>

            <select class="form-select inline-select" style="font-weight: bold; font-size: 0.88rem; min-width: 140px; padding: 4px 8px;" onchange="TimetableModule.setViewingWeek(this.value)">
              ${Array.from({ length: totalWeeks }, (_, i) => i + 1).map(w => `
                <option value="${w}" ${w === viewingWeek ? 'selected' : ''}>第 ${w} 週 ${w === curActualWeek ? '(本週)' : ''}</option>
              `).join('')}
            </select>

            <span style="font-size: 0.88rem; color: var(--text-muted); font-weight: bold;">
              ${weekInfo.startDate ? `${weekInfo.startDate} ~ ${weekInfo.fridayDate}` : ''}
            </span>
          </div>

          <!-- 右側快捷按鈕 -->
          <div style="display: flex; gap: 8px;">
            <button type="button" class="btn btn-sm btn-secondary" onclick="App.switchTab('calendar')" title="開啟 Google Calendar 風格學期行事曆與重大日程">
              <i class="fa-solid fa-calendar-alt"></i> 前往學期行事曆
            </button>
          </div>
        </div>

        <!-- 模式指引提示條 -->
        <div style="margin-top: 10px; font-size: 0.86rem; line-height: 1.5; padding: 6px 12px; border-radius: 6px; background: ${this.isEditing ? 'var(--vermilion-soft)' : 'var(--indigo-soft)'}; color: ${this.isEditing ? 'var(--color-danger)' : 'var(--indigo)'}; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px;">
          <div>
            ${this.isEditing ? `
              <b>目前為：【學期固定課表編輯模式】</b> — 在此修改科目、班級或複製貼上，將套用至全學期所有週次的基礎課堂。
            ` : `
              ${Object.keys((this.data && this.data.grid) || {}).length === 0
                ? `<b>課表還是空的。</b> 點任一格就能開始填入班級與科目，或從右上角「更多」匯入 Excel 課表。`
                : `<b>第 ${viewingWeek} 週課表</b> — 點格子可登記本週調代課或課堂備忘；國定假日會自動標示停課。`}
            `}
          </div>
          ${weekEvents.length > 0 ? `
            <div style="display: flex; gap: 6px; flex-wrap: wrap; align-items: center;">
              <b>本週行事：</b>
              ${weekEvents.map(e => `
                <span class="badge" style="background: var(--color-amber); color: #fff; font-size: 0.75rem;">${e.pinned ? '' : ''}${e.title}</span>
              `).join('')}
            </div>
          ` : ''}
        </div>
      </div>

      <div class="print-only-header" style="display: none; text-align: center; margin-bottom: 8px;">
        <h2 style="margin: 0; font-size: 1.35rem; font-weight: bold; color: #000; font-family: var(--font-family-title), sans-serif;">教師個人週課表 (第 ${viewingWeek} 週)</h2>
        <div style="font-size: 0.8rem; color: #333; margin-top: 2px;">印製日期：${dateStr} | ${weekInfo.startDate || ''} ~ ${weekInfo.fridayDate || ''}</div>
      </div>

      <div class="table-responsive">
        <table class="table table-bordered timetable-table" style="width:100%; border-collapse:collapse; text-align:center; border: 2px solid var(--border-color);">
          <thead>
            <tr style="background: linear-gradient(135deg, var(--bg-secondary) 0%, var(--color-latte) 100%); color: var(--text-main);">
              <th style="width: 12%; padding: 10px 6px; border: 1.5px solid var(--border-color); font-family: var(--font-family-title); font-size: 0.98rem;"><i class="fa-solid fa-clock"></i> 節次 / 時間</th>
              ${[1, 2, 3, 4, 5].map(d => {
                const dayMeta = weekDays[d - 1] || {};
                const dDateStr = dayMeta.dateStr || '';
                const mDayStr = dayMeta.monthDayStr || '';
                const dayEvents = dayMeta.events || [];
                const holidayEvt = dayEvents.find(e => e.type === 'holiday');
                const examEvt = dayEvents.find(e => e.type === 'exam');

                return `
                  <th style="width: 17.6%; padding: 10px 4px; border: 1.5px solid var(--border-color); font-family: var(--font-family-title); font-size: 0.98rem; background: ${holidayEvt ? 'var(--vermilion-soft)' : (dayMeta.isToday ? 'var(--indigo-soft)' : 'inherit')};">
                    <div>星期${['一', '二', '三', '四', '五'][d - 1]} ${mDayStr ? `<span style="font-size: 0.82rem; color: var(--text-muted); font-weight: normal;">(${mDayStr})</span>` : ''}</div>
                    ${holidayEvt ? `<div style="font-size: 0.72rem; color: var(--vermilion); font-weight: bold; margin-top: 2px;">${holidayEvt.title.replace(' (放假停課)', '')}</div>` : ''}
                    ${examEvt ? `<div style="font-size: 0.72rem; color: var(--indigo); font-weight: bold; margin-top: 2px;">${examEvt.title}</div>` : ''}
                  </th>
                `;
              }).join('')}
            </tr>
          </thead>
          <tbody>
    `;

    const rescheduleBadge = (tag, title = '') => `
      <div title="${title}" style="margin-top: 4px; padding: 1px 6px; border-radius: 10px; background: rgba(107, 139, 164, 0.18); color: var(--indigo); font-size: 0.72rem; font-weight: bold; display: inline-flex; align-items: center; gap: 3px;">
        <i class="fa-solid fa-arrows-rotate"></i> ${tag}
      </div>
    `;

    periods.forEach(p => {
      html += `
        <tr>
          <td style="background: var(--bg-secondary); vertical-align: middle; padding: 10px 6px; border: 1.5px solid var(--border-color);">
            <div style="font-weight: 700; font-size: 0.95rem; color: var(--color-leaf-green); font-family: var(--font-family-title);">${p.name}</div>
            <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 2px;">${p.startTime} - ${p.endTime}</div>
          </td>
      `;

      for (let day = 1; day <= 5; day++) {
        const cellKey = `${day}_${p.period}`;
        const dayMeta = weekDays[day - 1] || {};
        const curDateStr = dayMeta.dateStr || '';
        const dayEvents = dayMeta.events || [];
        const isHoliday = dayEvents.some(e => e.type === 'holiday');

        // 讀取特定日期覆蓋 或 基礎課表（編輯學期課表時只看固定課表，才不會把單日異動存成整學期）
        const overrideKey = `${curDateStr}_${p.period}`;
        const dateOverride = this.isEditing ? null : this.overrides[overrideKey];

        const baseCell = grid[cellKey] || { className: '', subject: '', location: '', substitute: '', substituteNote: '', substituteWeekId: '' };
        
        // 判斷是否為代課/請假/調課
        let isTempActive = false;
        let adjType = '';
        let cell = { ...baseCell };

        if (dateOverride) {
          isTempActive = true;
          adjType = dateOverride.adjustmentType || '';
          cell = { ...this.getBaseLesson(day, p.period), ...dateOverride };
        } else if (!this.isEditing) {
          // 相容舊版單週 substituteWeekId
          const currentWeekId = this.getWeekId(new Date());
          if (cell.substituteWeekId === currentWeekId && viewingWeek === curActualWeek) {
            isTempActive = true;
            adjType = cell.adjustmentType || (cell.substitute ? 'sub_me' : '');
          }
        }

        // 決定顯示的班級、科目、地點
        let dispClassName = cell.className;
        let dispSubject = cell.subject;
        let dispLocation = cell.location;

        if (isTempActive) {
          if (adjType === 'sub_me' || adjType === 'reschedule') {
            if (cell.substituteClassName) dispClassName = cell.substituteClassName;
            if (cell.substituteSubject) dispSubject = cell.substituteSubject;
            if (cell.substituteLocation) dispLocation = cell.substituteLocation;
          }
        }

        const swapWith = (dateOverride && dateOverride.swapWith) || '';
        const isSwappedFree = !!swapWith && adjType === 'reschedule' && !dispClassName; // 對調後這節變空堂
        const swapTitle = swapWith ? `與${this.describeSlot(swapWith)}對調` : '';
        const hasClass = !isSwappedFree && ((dispClassName && dispClassName !== '空堂' && dispClassName !== '無課') || (isTempActive && adjType));

        // 查詢該堂課是否有課堂備忘錄 (靈感 5)
        const cellNotes = (typeof CalendarModule !== 'undefined') ? CalendarModule.getNotesForDate(curDateStr).filter(n => n.period === p.period || !n.period) : [];

        // 決定單元格的 class
        let cellClass = hasClass ? 'has-class' : 'empty-cell';
        if (isHoliday && !this.isEditing) {
          cellClass += ' holiday-cell';
        } else if (isTempActive && !this.isEditing) {
          if (adjType === 'sub_me') {
            cellClass += ' sub-me-cell';
          } else if (adjType === 'sub_other') {
            cellClass += ' sub-other-cell';
          } else if (adjType === 'reschedule') {
            cellClass += ' reschedule-cell';
          }
        }

        html += `
          <td class="timetable-cell ${cellClass}" 
              style="position: relative; vertical-align: middle; padding: 8px 6px; cursor: pointer; border: 1.5px solid var(--border-color); background: ${isHoliday && !this.isEditing ? 'var(--vermilion-soft)' : (hasClass ? 'var(--bg-card)' : 'transparent')}; transition: background var(--transition-fast);"
              onclick="TimetableModule.handleCellClick(${day}, ${p.period}, '${curDateStr}')">
        `;

        if (isHoliday && !this.isEditing) {
          html += `
            <div style="font-size: 0.88rem; color: var(--vermilion); font-weight: bold; padding: 4px;">
              <i class="fa-solid fa-umbrella-beach"></i> 停課放假
            </div>
          `;
        } else if (hasClass) {
          html += `
            <div class="cell-main-content">
              <div style="font-size: 1.05rem; font-weight: 700; color: var(--color-terracotta);">${dispClassName || '代課/無班級'}</div>
              <div style="font-size: 0.9rem; font-weight: 600; color: var(--text-main); margin-top: 2px;">${dispSubject || '-'}</div>
              ${dispLocation ? `<div style="font-size: 0.78rem; color: var(--text-muted); margin-top: 2px;"><i class="fa-solid fa-location-dot" style="color: var(--color-amber);"></i> ${dispLocation}</div>` : ''}
            </div>
          `;

          // 臨時異動標籤
          if (isTempActive && !this.isEditing) {
            if (adjType === 'sub_me') {
              const who = cell.substitute ? `幫 ${cell.substitute} 代課` : '主動代課';
              html += `
                <div style="margin-top: 4px; padding: 1px 6px; border-radius: 10px; background: var(--ochre-soft); color: var(--ochre); font-size: 0.72rem; font-weight: bold; display: inline-flex; align-items: center; gap: 3px;">
                  <i class="fa-solid fa-user-group"></i> ${who}
                </div>
              `;
            } else if (adjType === 'sub_other') {
              const who = cell.substitute ? `由 ${cell.substitute} 代課` : '請假派代';
              html += `
                <div style="margin-top: 4px; padding: 1px 6px; border-radius: 10px; background: rgba(100, 116, 139, 0.15); color: var(--ink-2); font-size: 0.72rem; font-weight: bold; display: inline-flex; align-items: center; gap: 3px;">
                  <i class="fa-solid fa-user-xmark"></i> ${who}
                </div>
              `;
            } else if (adjType === 'reschedule') {
              html += rescheduleBadge(cell.rescheduleTag || '調課', swapTitle);
            }
          }

          // 備忘錄標籤
          if (cellNotes.length > 0 && !this.isEditing) {
            html += `
              <div class="note-chip" title="${cellNotes.map(n => n.content).join('；')}">
                備忘(${cellNotes.length})
              </div>
            `;
          }

          // 快捷切換班級按鈕
          if (!this.isEditing && dispClassName && dispClassName !== '空堂' && adjType !== 'sub_other') {
            html += `
              <div style="margin-top: 4px; display: flex; gap: 4px; justify-content: center; flex-wrap: wrap;">
                <button type="button" class="btn btn-sm btn-chip" style="font-size: 0.72rem; padding: 1px 6px;" title="點擊切換為當前班級" onclick="event.stopPropagation(); TimetableModule.switchToClass('${dispClassName}')">
                  切換此班
                </button>
              </div>
            `;
          }
        } else {
          html += `<div class="empty-cell-text" style="color: var(--text-muted); font-size: 0.85rem; opacity: 0.5;">${isSwappedFree ? '空堂' : '—'}</div>`;
          if (isSwappedFree) html += rescheduleBadge(cell.rescheduleTag || '調課', swapTitle);
          if (cellNotes.length > 0 && !this.isEditing) {
            html += `
              <div class="note-chip">
                備忘(${cellNotes.length})
              </div>
            `;
          }
        }

        if (this.isEditing) {
          html += `
            <div class="edit-icon-hint" style="position: absolute; top: 4px; right: 4px; color: var(--color-leaf-green); font-size: 0.75rem;">
              <i class="fa-solid fa-pen"></i>
            </div>
          `;
        }

        html += `</td>`;
      }

      html += `</tr>`;
    });

    html += `
          </tbody>
        </table>
      </div>
    `;

    container.innerHTML = html;
  },

  // 快捷切換當前班級
  switchToClass(className) {
    if (!className) return;
    if (typeof changeActiveClassWithGuard === 'function') {
      changeActiveClassWithGuard(className);
    } else {
      StorageManager.set(StorageManager.KEYS.ACTIVE_CLASS, className);
      window.dispatchEvent(new Event('rosterUpdated'));
    }
  },

  // 點擊格子開啟對應彈窗 (傳入星期幾、節次、與該格所屬實際日期)
  handleCellClick(day, period, dateStr = null) {
    // 課表還是空的時候，老師要做的是「填課表」，直接進入編輯學期課表
    if (!this.isEditing && Object.keys((this.data && this.data.grid) || {}).length === 0) {
      this.toggleEdit();
    }
    const cellKey = `${day}_${period}`;
    const periodObj = (this.data.periods || []).find(p => p.period === period) || { name: `第 ${period} 節` };
    const dayName = this.DAY_NAMES[day] || `週${day}`;

    // 若未傳入 dateStr，依據 currentViewingWeek 計算該天日期
    if (!dateStr && typeof CalendarModule !== 'undefined') {
      const weekDays = CalendarModule.getWeekDaysDates(this.currentViewingWeek || 1);
      if (weekDays[day - 1]) dateStr = weekDays[day - 1].dateStr;
    }

    const overrideKey = dateStr ? `${dateStr}_${period}` : '';
    const dateOverride = overrideKey && !this.isEditing ? this.overrides[overrideKey] : null;

    let cell = this.data.grid[cellKey] || { className: '', subject: '', location: '', substitute: '', substituteNote: '', substituteWeekId: '' };
    if (dateOverride) {
      cell = { ...this.getBaseLesson(day, period), ...dateOverride };
    } else if (!this.isEditing && !(cell.substituteWeekId === this.getWeekId(new Date()) && this.currentViewingWeek === CalendarModule.getCurrentWeekInfo().weekIndex)) {
      // 沒有登記異動的日子只看固定課表；別週登記過的代課、請假不要帶進來（舊版當週的異動除外）
      cell = this.getBaseLesson(day, period);
    }

    // 若在編輯模式且已有複製的課堂，跳出貼上或編輯選項
    if (this.isEditing && this.copiedCell) {
      this.openPasteOrEditChoiceModal(day, period, cell, periodObj, dayName);
      return;
    }

    // 若開啟了編輯模式，一律點擊直接開啟【編輯學期固定課表】彈窗
    if (this.isEditing) {
      this.openScheduleEditModal(day, period, cell, periodObj, dayName);
    } else {
      // 否則在一般狀態下，開啟【登錄課堂異動與備忘】彈窗
      this.openSubstituteModal(day, period, cell, periodObj, dayName, dateStr);
    }
  },

  // A. 平常模式彈窗：登錄 / 編輯 / 清除 本週代課、請假、調課與課堂備忘錄 (綁定特定日期持久化)
  openSubstituteModal(day, period, cell, periodObj, dayName, dateStr = null) {
    const cellKey = `${day}_${period}`;
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `課堂異動與備忘登錄（第 ${this.currentViewingWeek} 週 · ${dayName} ${periodObj.name} ${dateStr ? `· ${dateStr}` : ''}）`;

    const baseLesson = this.getBaseLesson(day, period);
    const hasBaseClass = !!baseLesson.className;
    const overrideKey = dateStr ? `${dateStr}_${period}` : '';
    const isOverrideActive = !!(overrideKey && this.overrides[overrideKey]);
    const swapWith = (isOverrideActive && this.overrides[overrideKey].swapWith) || '';
    const swapBlocked = dateStr ? this.swapBlockedReason(overrideKey) : '';
    
    // 已登記過異動才帶出原本的選項；沒登記過就不預選，老師只想記備忘時才不會變成請假
    let currentMode = cell.adjustmentType || (cell.substitute ? 'sub_me' : '');
    // 空堂直接顯示代課欄位，有填才算登記代課
    const formMode = () => currentMode || (hasBaseClass ? '' : 'sub_me');

    const classesMap = StorageManager.get(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses());
    const classOptions = Object.keys(classesMap).sort((a, b) => a.localeCompare(b, 'zh-TW', { numeric: true }));

    // 取得該節課堂現有的備忘錄 (靈感 5)
    const getNotes = () => (dateStr && typeof CalendarModule !== 'undefined') ? CalendarModule.getNotesForDate(dateStr).filter(n => n.period === period || !n.period) : [];

    // 同一週的其他節次 (供對調使用)；放假、已經登記異動的不能選
    const swapOptions = [];
    for (let d = 1; d <= 5 && dateStr; d++) {
      (this.data.periods || []).forEach(p => {
        const key = `${CalendarModule.addDaysStr(dateStr, d - day)}_${p.period}`;
        if (key === overrideKey) return;
        const blocked = this.swapBlockedReason(key);
        swapOptions.push({ key, blocked, label: `${this.describeSlot(key)}：${blocked || this.getBaseLesson(d, p.period).className || '空堂'}` });
      });
    }

    const getModeFormHtml = (mode) => {
      if (!mode) {
        return `<div style="font-size: 0.88rem; color: var(--text-muted);">只想記備忘，直接在下面輸入就好。要登記代課、請假或調課，請先點上面其中一種。</div>`;
      }
      if (mode === 'sub_me') {
        return `
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div style="font-size: 0.85rem; font-weight: bold; color: var(--ochre); display: flex; align-items: center; gap: 6px;">
              <i class="fa-solid fa-circle-info"></i> ${currentMode ? '填寫您本節要前往代課的班級資訊：' : '這節是空堂。要去代課才填這裡，只記備忘不用填：'}
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
              <div>
                <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 2px;">代課班級：</label>
                <input type="text" id="cellSubClassNameInput" list="subClassOptionsList" class="form-control" value="${escapeHtmlText(cell.substituteClassName || '')}" placeholder="例如：501班">
                <datalist id="subClassOptionsList">
                  ${classOptions.map(cls => `<option value="${escapeHtmlText(cls)}">`).join('')}
                </datalist>
              </div>
              <div>
                <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 2px;">代課科目：</label>
                <input type="text" id="cellSubSubjectInput" list="subCommonSubjectsList" class="form-control" value="${escapeHtmlText(cell.substituteSubject || '')}" placeholder="例如：生活科技">
                <datalist id="subCommonSubjectsList">
                  ${(this.data.commonSubjects || []).map(sub => `<option value="${escapeHtmlText(sub)}">`).join('')}
                </datalist>
              </div>
            </div>
            <div>
              <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 2px;">代課教室 / 地點：</label>
              <input type="text" id="cellSubLocationInput" list="subCommonLocationsList" class="form-control" value="${escapeHtmlText(cell.substituteLocation || '')}" placeholder="例如：生科教室">
              <datalist id="subCommonLocationsList">
                ${(this.data.commonLocations || []).map(loc => `<option value="${escapeHtmlText(loc)}">`).join('')}
              </datalist>
            </div>
            <div>
              <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 2px; color: var(--color-espresso);">
                原任課教師（您幫誰代課？）：
              </label>
              <input type="text" id="cellSubstituteInput" class="form-control" value="${escapeHtmlText(cell.substitute || '')}" placeholder="例如：王大明老師">
            </div>
            <div>
              <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 2px;">代課事由 / 備註 (選填)：</label>
              <input type="text" id="cellSubstituteNoteInput" class="form-control" value="${escapeHtmlText(cell.substituteNote || '')}" placeholder="例如：教務處公假派代">
            </div>
            <div style="padding: 8px 12px; border-radius: 6px; background: var(--indigo-soft); color: var(--color-leaf-green); font-size: 0.84rem; font-weight: bold; display: flex; align-items: center; gap: 6px;">
              <i class="fa-solid fa-circle-check"></i> 出勤責任：本節您需要前往上課（課表將顯示代課黃色票券框）
            </div>
          </div>
        `;
      } else if (mode === 'sub_other') {
        return `
          <div style="display: flex; flex-direction: column; gap: 10px;">
            <div style="font-size: 0.85rem; font-weight: bold; color: var(--ink-2); display: flex; align-items: center; gap: 6px;">
              <i class="fa-solid fa-circle-info"></i> 設定前來幫您代課的老師姓名：
            </div>
            <div>
              <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 2px; color: var(--color-espresso);">
                代課教師姓名（誰來幫您上課？）：
              </label>
              <input type="text" id="cellSubstituteInput" class="form-control" value="${escapeHtmlText(cell.substitute || '')}" placeholder="例如：張小美老師">
            </div>
            <div>
              <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 2px;">請假事由 / 備註 (選填)：</label>
              <input type="text" id="cellSubstituteNoteInput" class="form-control" value="${escapeHtmlText(cell.substituteNote || '')}" placeholder="例如：公假研習 / 事假 / 病假">
            </div>
            <div style="padding: 8px 12px; border-radius: 6px; background: rgba(100, 116, 139, 0.12); color: var(--ink-2); font-size: 0.84rem; font-weight: bold; display: flex; align-items: center; gap: 6px;">
              <i class="fa-solid fa-mug-hot"></i> 出勤責任：您已請假，本節免出勤（課表文字將淡化呈現）
            </div>
          </div>
        `;
      } else {
        // mode === 'reschedule'
        const currentTag = cell.rescheduleTag || '公假研習';
        return `
          <div style="display: flex; flex-direction: column; gap: 12px;">
            <div>
              <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 4px;">
                快捷調課事由標籤：
              </label>
              <div style="display: flex; gap: 6px; flex-wrap: wrap;">
                ${['公假研習', '學校活動', '段考調課', '校外教學', '電腦教室調動'].map(tag => `
                  <button type="button" class="quick-tag-chip ${currentTag === tag ? 'active' : ''}" onclick="TimetableModule.setRescheduleTag('${tag}')">
                    ${tag}
                  </button>
                `).join('')}
              </div>
              <input type="hidden" id="rescheduleTagInput" value="${escapeHtmlText(currentTag)}">
            </div>

            <div>
              <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 2px;">
                調課說明 / 補課時段 (選填)：
              </label>
              <input type="text" id="cellSubstituteNoteInput" class="form-control" value="${escapeHtmlText(cell.substituteNote || '')}" placeholder="例如：改至週四第5節補課 / 改至大禮堂">
            </div>

            <!-- 兩節一鍵對調進階工具 -->
            <div style="border-top: 1px dashed var(--border-color); padding-top: 10px; margin-top: 4px;">
              <label for="swapTargetSelect" style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 4px; color: var(--color-info);">
                <i class="fa-solid fa-shuffle"></i> 和同一週的另一節對調（只換這兩節，學期課表不變）
              </label>
              ${swapWith ? `
                <div style="display: flex; gap: 8px; align-items: center; justify-content: space-between; flex-wrap: wrap; font-size: 0.85rem;">
                  <span>已和 ${escapeHtmlText(this.describeSlot(swapWith))} 對調</span>
                  <button type="button" class="btn btn-sm btn-outline-primary" onclick="TimetableModule.cancelSwap()">換回來</button>
                </div>
              ` : swapBlocked ? `
                <div style="font-size: 0.85rem; color: var(--text-muted);">${swapBlocked === '放假' ? '這一天放假，不能對調。' : '這一節已經登記異動，要先按下面的「清除此節異動」才能對調。'}</div>
              ` : `
                <div style="display: flex; gap: 8px; align-items: center;">
                  <select id="swapTargetSelect" class="form-select flex-1" style="font-size: 0.85rem; padding: 6px 10px; min-width: 0;">
                    <option value="">-- 請選擇要對調的節次 --</option>
                    ${swapOptions.map(opt => `<option value="${opt.key}" ${opt.blocked ? 'disabled' : ''}>${escapeHtmlText(opt.label)}</option>`).join('')}
                  </select>
                  <button type="button" class="btn btn-sm btn-outline-primary" style="white-space: nowrap;" onclick="TimetableModule.executeSwap()">
                    立即對調
                  </button>
                </div>
              `}
            </div>

            <div style="padding: 8px 12px; border-radius: 6px; background: rgba(107, 139, 164, 0.12); color: var(--indigo); font-size: 0.84rem; font-weight: bold; display: flex; align-items: center; gap: 6px;">
              <i class="fa-solid fa-arrows-rotate"></i> 出勤責任：本節為調課異動狀態（課表將顯示晴空藍標記）
            </div>
          </div>
        `;
      }
    };

    // keepInputs：加、刪備忘後重畫時，已經填的調代課欄位要留著
    const renderModalContent = (keepInputs = false) => {
      const existingNotes = getNotes();
      const typed = [...modalBody.querySelectorAll('input[id], select[id]')]
        .filter(i => keepInputs || i.id === 'cellModalNoteInput').map(i => [i.id, i.value]);
      modalBody.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 14px; font-size: 0.95rem; color: var(--text-main);">
          
          <!-- 固定課表資訊列 -->
          <div style="padding: 10px 14px; background: var(--bg-secondary); border-radius: var(--radius-sm); border: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div style="font-weight: bold; color: var(--color-espresso); font-size: 0.95rem;">
                固定學期課表：<span style="color: var(--color-terracotta);">${escapeHtmlText(baseLesson.className || '空堂（無課）')}</span> ${baseLesson.subject ? `— ${escapeHtmlText(baseLesson.subject)}` : ''}
              </div>
              <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 2px;">
                地點：${escapeHtmlText(baseLesson.location || '無')} ｜ 時間：${periodObj.startTime || ''} - ${periodObj.endTime || ''}
              </div>
              ${swapWith ? `
                <div id="swapInfo" style="font-size: 0.85rem; color: var(--indigo); font-weight: bold; margin-top: 4px;">
                  這一天和 ${escapeHtmlText(this.describeSlot(swapWith))} 對調，改成：${cell.className ? escapeHtmlText(`${cell.className} ${cell.subject || ''}`) : '空堂'}
                </div>
              ` : ''}
            </div>
            <span style="font-size: 0.75rem; background: var(--bg-card); padding: 3px 8px; border-radius: var(--radius-full); color: var(--text-muted); border: 1px solid var(--border-color);">
              ${hasBaseClass ? '已有課' : '原為空堂'}
            </span>
          </div>

          <!-- 三大情境切換卡片 -->
          <div>
            <div style="font-size: 0.88rem; font-weight: bold; margin-bottom: 6px; color: var(--color-espresso);">
              請選擇本節課當前狀況：
            </div>
            <div class="adj-mode-grid">
              <!-- Card 1: 我要去代課 -->
              <div class="adj-mode-card card-sub-me ${currentMode === 'sub_me' ? 'active' : ''}" onclick="TimetableModule.switchAdjustmentMode('sub_me')">
                <div class="adj-mode-card-title" style="color: var(--ochre);">
                  <i class="fa-solid fa-person-running"></i> 我要去代課
                </div>
                <div class="adj-mode-card-desc">幫其他老師代課（需出勤）</div>
              </div>

              <!-- Card 2: 我請假找人代 -->
              <div class="adj-mode-card card-sub-other ${currentMode === 'sub_other' ? 'active' : ''}" onclick="TimetableModule.switchAdjustmentMode('sub_other')">
                <div class="adj-mode-card-title" style="color: var(--ink-2);">
                  <i class="fa-solid fa-mug-hot"></i> 我請假派代
                </div>
                <div class="adj-mode-card-desc">請同事幫忙上課（免出勤）</div>
              </div>

              <!-- Card 3: 課堂時間調動 -->
              <div class="adj-mode-card card-reschedule ${currentMode === 'reschedule' ? 'active' : ''}" onclick="TimetableModule.switchAdjustmentMode('reschedule')">
                <div class="adj-mode-card-title" style="color: var(--color-info);">
                  <i class="fa-solid fa-arrows-rotate"></i> 課堂時間調動
                </div>
                <div class="adj-mode-card-desc">研習/公假/活動/互調</div>
              </div>
            </div>
          </div>

          <!-- 情境表單內容 -->
          <div id="adjFormContainer" style="background: var(--bg-card); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 14px;">
            ${getModeFormHtml(formMode())}
          </div>

          <!-- 課堂器材與交代備忘錄 (靈感 5) -->
          <div style="border-top: 1px solid var(--border-color); padding-top: 12px; margin-top: 4px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
              <span style="font-size: 0.88rem; font-weight: bold; color: var(--color-espresso);">
                本節課堂器材與交代備忘錄 (${existingNotes.length})
              </span>
            </div>
            <div style="display: flex; gap: 6px; margin-bottom: 8px;">
              <input type="text" id="cellModalNoteInput" class="form-control flex-1" placeholder="例如：帶雷雕材料包、收回條...">
              <button type="button" class="btn btn-sm btn-secondary" onclick="TimetableModule.addNoteFromCellModal('${dateStr}', ${period})">
                加備忘
              </button>
            </div>
            ${existingNotes.length > 0 ? `
              <div style="display: flex; flex-direction: column; gap: 6px;">
                ${existingNotes.map(n => `
                  <div class="dashboard-note-item ${n.done ? 'is-done' : ''}" style="padding: 6px 10px; font-size: 0.85rem;">
                    <span>${n.done ? '✅' : '📌'} ${escapeHtmlText(n.content)}</span>
                    <button type="button" class="btn btn-sm btn-outline-danger" style="padding: 1px 5px; font-size: 0.72rem;" onclick="TimetableModule.deleteNoteFromCellModal('${n.id}')">
                      <i class="fa-solid fa-trash"></i>
                    </button>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>

          <!-- 提示說明與清除按鈕 -->
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 4px;">
            <div style="font-size: 0.8rem; color: var(--text-muted);">
              <b>跨週永久預約</b>：此異動將精確綁定於 ${dateStr || `第 ${this.currentViewingWeek} 週`}，翻閱其他週次不會互相干擾！
            </div>
            ${(isOverrideActive || (cell.substitute || cell.substituteClassName || cell.adjustmentType)) ? `
              <button type="button" class="btn btn-sm btn-outline-danger" id="clearSubBtn">
                <i class="fa-solid fa-trash"></i> ${swapWith ? '清除此節異動（對調的兩節都換回來）' : '清除此節異動'}
              </button>
            ` : ''}
          </div>

        </div>
      `;

      typed.forEach(([id, value]) => { const input = document.getElementById(id); if (input) input.value = value; });
      const tag = document.getElementById('rescheduleTagInput');
      if (keepInputs && tag) this.setRescheduleTag(tag.value); // 亮起來的標籤要和保留下來的一致
      confirmBtn.textContent = formMode() ? '儲存課堂異動' : '儲存備忘';

      // 綁定清除按鈕事件
      document.getElementById('clearSubBtn')?.addEventListener('click', () => {
        if (overrideKey && this.overrides[overrideKey]) {
          this.undoSwap(overrideKey);
          delete this.overrides[overrideKey];
          this.applyOverrides();
        }
        if (this.data.grid[cellKey]) {
          this.data.grid[cellKey].substitute = '';
          this.data.grid[cellKey].substituteNote = '';
          delete this.data.grid[cellKey].adjustmentType;
          delete this.data.grid[cellKey].substituteClassName;
          delete this.data.grid[cellKey].substituteSubject;
          delete this.data.grid[cellKey].substituteLocation;
          delete this.data.grid[cellKey].rescheduleTag;
          delete this.data.grid[cellKey].rescheduleAction;
          delete this.data.grid[cellKey].substituteWeekId;
          this.saveData();
        }
        closeModal();
        this.renderGrid();
      });
    };

    // 暫存全域切換方法供 DOM 呼叫
    this.switchAdjustmentMode = (newMode) => {
      // 還沒登記過的，再點一次可以取消選擇
      const before = formMode();
      currentMode = newMode === currentMode && !cell.adjustmentType ? '' : newMode;
      renderModalContent(formMode() === before);
    };

    this.setRescheduleTag = (tag) => {
      const input = document.getElementById('rescheduleTagInput');
      if (input) input.value = tag;
      document.querySelectorAll('.quick-tag-chip').forEach(btn => {
        if (btn.textContent.trim() === tag) btn.classList.add('active');
        else btn.classList.remove('active');
      });
    };

    this.executeSwap = () => {
      const targetKey = document.getElementById('swapTargetSelect')?.value;
      if (!targetKey) {
        alert('請先選擇要和哪一節對調。');
        return;
      }
      if (this.swapLessons(overrideKey, targetKey)) closeModal();
    };

    this.cancelSwap = () => {
      this.undoSwap(overrideKey);
      closeModal();
      App.toast('已取消對調，兩節都換回來了。');
    };

    // 把備忘欄裡的字存起來；沒有字時回傳 false
    const saveTypedNote = () => {
      const input = document.getElementById('cellModalNoteInput');
      if (!input || !input.value.trim()) return false;
      CalendarModule.addNote({
        date: dateStr,
        period,
        className: cell.className || '',
        content: input.value.trim(),
        isImportant: true
      });
      input.value = '';
      return true;
    };

    this.addNoteFromCellModal = () => {
      if (!saveTypedNote()) return alert('請輸入備忘內容！');
      renderModalContent(true);
    };

    this.deleteNoteFromCellModal = (noteId) => {
      CalendarModule.deleteNote(noteId);
      renderModalContent(true);
    };

    modalBody.innerHTML = ''; // 不要帶到上一個視窗輸入的字
    renderModalContent();

    backdrop.classList.remove('hidden');
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => {
      backdrop.classList.add('hidden');
      confirmBtn.textContent = '確定';
      confirmBtn.className = 'btn btn-primary';
    };

    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;

    confirmBtn.onclick = () => {
      const noteSaved = saveTypedNote();
      const subFields = ['cellSubClassNameInput', 'cellSubSubjectInput', 'cellSubLocationInput', 'cellSubstituteInput', 'cellSubstituteNoteInput'];
      if (!currentMode && !hasBaseClass && subFields.some(id => document.getElementById(id)?.value.trim())) currentMode = 'sub_me';
      if (!currentMode) {
        closeModal();
        App.toast(noteSaved ? '備忘已儲存，這節課沒有異動。' : '這節課沒有異動。');
        return;
      }

      const overrideObj = {
        adjustmentType: currentMode,
        date: dateStr,
        period: period,
        weekIndex: this.currentViewingWeek
      };

      if (currentMode === 'sub_me') {
        const subClassName = document.getElementById('cellSubClassNameInput')?.value.trim() || '';
        const subSubject = document.getElementById('cellSubSubjectInput')?.value.trim() || '';
        const subLocation = document.getElementById('cellSubLocationInput')?.value.trim() || '';
        const substitute = document.getElementById('cellSubstituteInput')?.value.trim() || '';
        const substituteNote = document.getElementById('cellSubstituteNoteInput')?.value.trim() || '';

        overrideObj.substituteClassName = subClassName;
        overrideObj.substituteSubject = subSubject;
        overrideObj.substituteLocation = subLocation;
        overrideObj.substitute = substitute;
        overrideObj.substituteNote = substituteNote;
      } else if (currentMode === 'sub_other') {
        const substitute = document.getElementById('cellSubstituteInput')?.value.trim() || '';
        const substituteNote = document.getElementById('cellSubstituteNoteInput')?.value.trim() || '';

        overrideObj.substitute = substitute;
        overrideObj.substituteNote = substituteNote;
      } else if (currentMode === 'reschedule') {
        const rescheduleTag = document.getElementById('rescheduleTagInput')?.value.trim() || '調課';
        const substituteNote = document.getElementById('cellSubstituteNoteInput')?.value.trim() || '';

        overrideObj.rescheduleTag = rescheduleTag;
        overrideObj.substituteNote = substituteNote;
      }

      if (overrideKey) {
        // 對調過的節次再登記請假或代課時，對調的內容要留著
        const { swapWith: partner, className, subject, location } = this.overrides[overrideKey] || {};
        this.overrides[overrideKey] = partner ? { swapWith: partner, className, subject, location, ...overrideObj } : overrideObj;
        this.applyOverrides();
      }

      closeModal();
      App.toast(`已登錄【第 ${this.currentViewingWeek} 週 ${dayName} ${periodObj.name}】課堂異動。`);
    };
  },

  // 某一節不能對調的原因；可以對調時回傳空字串。slotKey 是「日期_節次」
  swapBlockedReason(slotKey) {
    if (CalendarModule.isHolidayDate(slotKey.split('_')[0])) return '放假';
    return this.overrides[slotKey] ? '已有異動' : '';
  },

  // 兩節課對調：只記在這兩天的單日異動，學期固定課表（grid）不能動。成功時回傳 true
  swapLessons(keyA, keyB) {
    const [a, b] = [keyA, keyB].map(key => {
      const [date, period] = key.split('_');
      return { key, date, period: Number(period), lesson: this.getBaseLesson(CalendarModule.parseDate(date).getDay(), period) };
    });
    const blocked = [a, b].find(slot => this.swapBlockedReason(slot.key));
    if (blocked) {
      alert(`${this.describeSlot(blocked.key)}：${this.swapBlockedReason(blocked.key)}，不能對調。`);
      return false;
    }
    if (!a.lesson.className && !b.lesson.className) {
      alert('這兩節都是空堂，不用對調。');
      return false;
    }
    [[a, b], [b, a]].forEach(([slot, other]) => {
      this.overrides[slot.key] = {
        adjustmentType: 'reschedule',
        rescheduleTag: '課程互調',
        swapWith: other.key,
        ...other.lesson,
        date: slot.date,
        period: slot.period,
        weekIndex: this.currentViewingWeek
      };
    });
    this.applyOverrides();
    App.undoToast(this, `已對調 ${this.describeSlot(a.key)} 和 ${this.describeSlot(b.key)}，其他週不變。`, {
      onAction: () => this.undoSwap(a.key)
    });
    return true;
  },

  // 拿掉 key 這一節「和 other 對調」的紀錄；對調後另外登記的請假、代課留著
  unlinkSwap(key, other) {
    const override = this.overrides[key];
    if (!override || override.swapWith !== other) return;
    const { swapWith, className, subject, location, ...rest } = override;
    if (rest.adjustmentType === 'reschedule' && rest.rescheduleTag === '課程互調') delete this.overrides[key];
    else this.overrides[key] = rest;
  },

  // 取消對調，兩節都換回來；對調後另外登記的請假、代課留著
  undoSwap(slotKey) {
    const partnerKey = this.overrides[slotKey] && this.overrides[slotKey].swapWith;
    if (!partnerKey) return;
    this.unlinkSwap(slotKey, partnerKey);
    this.unlinkSwap(partnerKey, slotKey);
    this.applyOverrides();
  },

  // B. 編輯學期課表模式彈窗 (點擊右上角「編輯學期課表」時才可以修改班級、科目、地點)
  openScheduleEditModal(day, period, cell, periodObj, dayName) {
    const cellKey = `${day}_${period}`;
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `編輯學期固定課表（${dayName} ${periodObj.name}）`;

    const classesMap = StorageManager.get(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses());
    const classOptions = Object.keys(classesMap).sort((a, b) => a.localeCompare(b, 'zh-TW', { numeric: true }));

    modalBody.innerHTML = `
      <form id="cellEditForm" style="display: flex; flex-direction: column; gap: 12px;">
        ${this.copiedCell ? `
          <div style="background: var(--moss-soft); border: 1px dashed var(--color-leaf-green); padding: 8px 12px; border-radius: 6px; display: flex; align-items: center; justify-content: space-between;">
            <span style="font-size: 0.85rem; color: var(--text-main); font-weight: 500;">
              已複製：<b>${escapeHtmlText(this.copiedCell.className || '')}</b> ${escapeHtmlText(this.copiedCell.subject || '')} ${this.copiedCell.location ? `(${escapeHtmlText(this.copiedCell.location)})` : ''}
            </span>
            <button type="button" class="btn btn-sm btn-chip" style="font-size: 0.75rem; padding: 2px 8px; background: var(--color-leaf-green); color: white;" onclick="TimetableModule.pasteCopiedCell()">
              一鍵貼上
            </button>
          </div>
        ` : ''}

        <div>
          <label style="font-weight: bold; margin-bottom: 4px; display: block;">固定上課班級：</label>
          ${classOptions.length ? `
            <div class="cell-quick-picks" id="cellClassPicks">
              ${classOptions.map(cls => `<button type="button" class="cell-pick${cls === cell.className ? ' is-on' : ''}" data-class="${escapeHtmlText(cls)}">${escapeHtmlText(cls)}</button>`).join('')}
              <button type="button" class="cell-pick cell-pick-free${!cell.className ? ' is-on' : ''}" data-class="">空堂</button>
            </div>` : ''}
          <input type="text" id="cellClassName" list="classOptionsList" class="form-control" value="${escapeHtmlText(cell.className || '')}" placeholder="${classOptions.length ? '點上面的班級，或自行輸入（例如：班會、社團）' : '例如：101班（留空代表空堂）'}">
          <datalist id="classOptionsList">
            ${classOptions.map(cls => `<option value="${escapeHtmlText(cls)}">`).join('')}
          </datalist>
          <div class="cell-class-warning" id="cellClassWarning"></div>
        </div>

        <div>
          <label style="font-weight: bold; margin-bottom: 4px; display: block;">固定科目 / 活動名稱：</label>
          <input type="text" id="cellSubject" list="commonSubjectsList" class="form-control" value="${escapeHtmlText(cell.subject || '')}" placeholder="例如：生活科技、資訊科技、班會">
          <datalist id="commonSubjectsList">
            ${(this.data.commonSubjects || []).map(sub => `<option value="${escapeHtmlText(sub)}">`).join('')}
          </datalist>
        </div>

        <div>
          <label style="font-weight: bold; margin-bottom: 4px; display: block;">固定教室 / 上課地點：</label>
          <input type="text" id="cellLocation" list="commonLocationsList" class="form-control" value="${escapeHtmlText(cell.location || '')}" placeholder="例如：生科教室、電腦教室">
          <datalist id="commonLocationsList">
            ${(this.data.commonLocations || []).map(loc => `<option value="${escapeHtmlText(loc)}">`).join('')}
          </datalist>
        </div>

        <details class="cell-multi-apply" id="cellMultiApply">
          <summary>也套用到其他節（連堂、每週固定同一節）</summary>
          <p>勾選的格子會填入同樣的班級、科目與教室；已經有課的格子會被換掉。</p>
          <table>
            <thead><tr><th></th>${[1, 2, 3, 4, 5].map(d => `<th>${this.DAY_NAMES[d]}</th>`).join('')}</tr></thead>
            <tbody>
              ${(this.data.periods || []).map(p => `
                <tr>
                  <th>${escapeHtmlText(this.periodLabel(p.period).replace(/\s+/g, ''))}</th>
                  ${[1, 2, 3, 4, 5].map(d => {
                    const key = `${d}_${p.period}`;
                    const existing = this.data.grid[key];
                    const isSelf = key === cellKey;
                    const label = existing && existing.className ? existing.className : '';
                    return `<td><label title="${escapeHtmlText(`${this.DAY_NAMES[d]} ${p.name}${label ? '：' + label : ''}`)}" class="${label ? 'has-lesson' : ''}">
                      <input type="checkbox" data-key="${key}" ${isSelf ? 'checked disabled' : ''}>
                      <span>${escapeHtmlText(label.replace('班', ''))}</span></label></td>`;
                  }).join('')}
                </tr>`).join('')}
            </tbody>
          </table>
        </details>

        <!-- 常用項目與複製按鈕區域 -->
        <div style="display: flex; justify-content: space-between; align-items: center; border-top: 1px dashed var(--border-color); padding-top: 12px; margin-top: 4px;">
          <button type="button" class="btn btn-sm btn-outline" onclick="TimetableModule.copyCurrentCell()">
            <i class="fa-solid fa-copy"></i> 複製此堂課設定
          </button>
          <details style="flex: 1; margin-left: 12px; text-align: right;">
            <summary style="font-size: 0.85rem; color: var(--color-espresso); cursor: pointer; font-weight: bold; user-select: none;">
              管理常用清單
            </summary>
            <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 10px; padding: 10px; background: var(--bg-secondary); border-radius: 6px; text-align: left;">
              <div>
                <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 4px;">常用科目 (半形逗號分隔)：</label>
                <input type="text" id="manageCommonSubjects" class="form-control" value="${escapeHtmlText((this.data.commonSubjects || []).join(','))}" placeholder="項目間請用半形逗號 , 分隔">
              </div>
              <div>
                <label style="font-size: 0.82rem; font-weight: bold; display: block; margin-bottom: 4px;">常用教室 (半形逗號分隔)：</label>
                <input type="text" id="manageCommonLocations" class="form-control" value="${escapeHtmlText((this.data.commonLocations || []).join(','))}" placeholder="項目間請用半形逗號 , 分隔">
              </div>
              <div style="font-size: 0.78rem; color: var(--text-muted);">
                修改後點擊下方的「儲存學期課表」，清單即會同步更新。
              </div>
            </div>
          </details>
        </div>
      </form>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '儲存學期課表';
    confirmBtn.className = 'btn btn-primary';

    // 班級快速選擇：點一下就填入，科目與教室沿用這個班在其他格的設定
    const nameInput = document.getElementById('cellClassName');
    const subjectInput = document.getElementById('cellSubject');
    const locationInput = document.getElementById('cellLocation');
    const warningEl = document.getElementById('cellClassWarning');
    const normalizeClass = (name) => {
      if (!name || classesMap[name]) return name;
      if (classesMap[`${name}班`]) return `${name}班`;
      return name;
    };
    const updateWarning = () => {
      const name = normalizeClass(nameInput.value.trim());
      const unknown = name && classOptions.length && !classesMap[name] && name !== '空堂';
      warningEl.textContent = unknown ? `名冊裡沒有「${name}」，上課時不會自動切換到這個班。班會、社團等可以忽略這個提醒。` : '';
      document.querySelectorAll('#cellClassPicks .cell-pick').forEach(b => b.classList.toggle('is-on', b.dataset.class === name));
    };
    document.getElementById('cellClassPicks')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.cell-pick');
      if (!btn) return;
      const name = btn.dataset.class;
      nameInput.value = name;
      if (name) {
        const sample = Object.values(this.data.grid).find(c => c && c.className === name && (c.subject || c.location));
        if (sample) {
          if (!subjectInput.value.trim()) subjectInput.value = sample.subject || '';
          if (!locationInput.value.trim()) locationInput.value = sample.location || '';
        }
      } else {
        subjectInput.value = '';
        locationInput.value = '';
      }
      updateWarning();
    });
    nameInput.addEventListener('input', updateWarning);
    updateWarning();

    const closeModal = () => {
      backdrop.classList.add('hidden');
    };

    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;

    confirmBtn.onclick = () => {
      const rawName = document.getElementById('cellClassName').value.trim();
      const className = rawName === '空堂' ? '' : normalizeClass(rawName);
      const subject = document.getElementById('cellSubject').value.trim();
      const location = document.getElementById('cellLocation').value.trim();
      const extraKeys = [...document.querySelectorAll('#cellMultiApply input[type=checkbox]:checked:not(:disabled)')].map(i => i.dataset.key);

      // 讀取更新的常用清單
      const subInput = document.getElementById('manageCommonSubjects')?.value.trim();
      const locInput = document.getElementById('manageCommonLocations')?.value.trim();

      if (subInput !== undefined) {
        this.data.commonSubjects = subInput.split(',').map(s => s.trim()).filter(s => s !== '');
      }
      if (locInput !== undefined) {
        this.data.commonLocations = locInput.split(',').map(s => s.trim()).filter(s => s !== '');
      }

      if (!className) {
        delete this.data.grid[cellKey];
      } else {
        this.data.grid[cellKey] = {
          className,
          subject,
          location,
          substitute: cell.substitute || '',
          substituteNote: cell.substituteNote || '',
          substituteWeekId: cell.substituteWeekId || ''
        };
      }

      extraKeys.forEach(key => {
        if (!className) delete this.data.grid[key];
        else this.data.grid[key] = { className, subject, location, substitute: '', substituteNote: '', substituteWeekId: '' };
      });

      // 新的科目、教室自動加進常用清單，下次可以直接選
      if (subject && !(this.data.commonSubjects || []).includes(subject)) this.data.commonSubjects = [...(this.data.commonSubjects || []), subject];
      if (location && !(this.data.commonLocations || []).includes(location)) this.data.commonLocations = [...(this.data.commonLocations || []), location];

      this.saveData();
      closeModal();
      if (extraKeys.length) App.toast(`已同時填入 ${extraKeys.length + 1} 格。`);
    };
  },

  // 開啟節次時間調整彈窗
  openPrintExportModal() {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `匯出與列印教師個人週課表`;

    modalBody.innerHTML = `
      <div style="font-size: 0.95rem; color: var(--text-muted); margin-bottom: 16px; text-align: center;">
        請選擇要下載成圖片、列印成 A4 橫向單頁，或匯出到 Google 行事曆：
      </div>
      <div style="display: flex; gap: 20px; justify-content: center; flex-wrap: wrap; padding: 10px 0;">
        <button class="btn btn-secondary" style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 18px; width: 160px; font-weight: bold; cursor: pointer; border-radius: 12px; border: 1.5px solid var(--border-color); background: var(--bg-card); transition: all 0.2s;" onclick="TimetableModule.exportPNG(); document.getElementById('modalBackdrop').classList.add('hidden');">
          <i class="fa-solid fa-camera" style="font-size: 2.2rem; color: var(--color-amber); margin-bottom: 4px;"></i>
          <span style="font-size: 0.95rem; color: var(--text-main);">匯出圖片 (PNG)</span>
        </button>
        <button class="btn btn-primary" style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 18px; width: 160px; font-weight: bold; cursor: pointer; border-radius: 12px; transition: all 0.2s;" onclick="TimetableModule.printTimetable(); document.getElementById('modalBackdrop').classList.add('hidden');">
          <i class="fa-solid fa-print" style="font-size: 2.2rem; color: white; margin-bottom: 4px;"></i>
          <span style="font-size: 0.95rem; color: white;">列印 A4 週課表</span>
        </button>
        <button class="btn btn-secondary" style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 18px; width: 160px; font-weight: bold; cursor: pointer; border-radius: 12px; border: 1.5px solid var(--border-color); background: var(--bg-card); transition: all 0.2s;" onclick="GoogleCalendarExport.openModal()">
          <i class="fa-solid fa-calendar-plus" style="font-size: 2.2rem; color: var(--indigo); margin-bottom: 4px;"></i>
          <span style="font-size: 0.95rem; color: var(--text-main);">Google 行事曆</span>
        </button>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.className = 'hidden'; // 隱藏底部確定按鈕，因為有大按鈕了
    
    const closeModal = () => { 
      backdrop.classList.add('hidden'); 
      confirmBtn.classList.remove('hidden'); // 還原
    };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;
  },

  // 複製當前課堂設定
  copyCurrentCell() {
    const className = document.getElementById('cellClassName').value.trim();
    const subject = document.getElementById('cellSubject').value.trim();
    const location = document.getElementById('cellLocation').value.trim();
    
    if (!className) {
      alert('請先輸入或選擇班級名稱再進行複製！');
      return;
    }
    
    this.copiedCell = { className, subject, location };
    App.toast(`已複製課程設定：${className} ${subject} (${location || '無教室'})`);
  },
  
  // 貼上已複製課堂設定
  pasteCopiedCell() {
    if (!this.copiedCell) return;
    const nameEl = document.getElementById('cellClassName');
    const subEl = document.getElementById('cellSubject');
    const locEl = document.getElementById('cellLocation');
    
    if (nameEl) nameEl.value = this.copiedCell.className || '';
    if (subEl) subEl.value = this.copiedCell.subject || '';
    if (locEl) locEl.value = this.copiedCell.location || '';
  },

  // 下載教師個人課表 Excel 範本檔
  downloadSample() {
    const sampleData = [
      {
        '節次': '第一節',
        '時間': '08:10-09:00',
        '星期一': '501班/生活科技/生科教室',
        '星期二': '501班/生活科技/生科教室',
        '星期三': '401班/資訊科技/電腦教室',
        '星期四': '空堂',
        '星期五': '106班/生物科技/理化實驗室'
      },
      {
        '節次': '第二節',
        '時間': '09:10-10:00',
        '星期一': '402班/生活科技/生科教室',
        '星期二': '402班/生活科技/生科教室',
        '星期三': '501班/彈性學習/501教室',
        '星期四': '空堂',
        '星期五': '106班/生物科技/理化實驗室'
      },
      {
        '節次': '第三節',
        '時間': '10:10-11:00',
        '星期一': '401班/生活科技/生科教室',
        '星期二': '401班/生活科技/生科教室',
        '星期三': '空堂',
        '星期四': '空堂',
        '星期五': '501班/導師時間/501教室'
      },
      {
        '節次': '第四節',
        '時間': '11:10-12:00',
        '星期一': '402班/資訊科技/電腦教室',
        '星期二': '402班/資訊科技/電腦教室',
        '星期三': '401班/生活科技/生科教室',
        '星期四': '空堂',
        '星期五': '106班/專題研究/圖書館'
      },
      {
        '節次': '第五節',
        '時間': '13:10-14:00',
        '星期一': '501班/生活科技/生科教室',
        '星期二': '501班/生活科技/生科教室',
        '星期三': '空堂',
        '星期四': '空堂',
        '星期五': '全校社團/創客社團/創客中心'
      },
      {
        '節次': '第六節',
        '時間': '14:10-15:00',
        '星期一': '空堂',
        '星期二': '空堂',
        '星期三': '空堂',
        '星期四': '空堂',
        '星期五': '空堂'
      },
      {
        '節次': '第七節',
        '時間': '15:10-16:00',
        '星期一': '空堂',
        '星期二': '空堂',
        '星期三': '空堂',
        '星期四': '空堂',
        '星期五': '空堂'
      },
      {
        '節次': '第八節',
        '時間': '16:10-17:00',
        '星期一': '空堂',
        '星期二': '空堂',
        '星期三': '空堂',
        '星期四': '空堂',
        '星期五': '空堂'
      }
    ];
    const timestamp = StorageManager.getFormattedTimestamp();
    StorageManager.exportExcel(sampleData, `${timestamp}_教師週課表匯入範本檔.xlsx`);
  },

  // 匯入課表 Excel 檔案：全部讀完、檢查沒問題，問過老師才換掉
  async importExcel(file) {
    if (!file) return;
    const stop = (html) => CalendarModule.openAskModal({ title: '課表沒有匯入', html: `${html}<p>原本的課表沒有更動。</p>` });
    try {
      const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', raw: true });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = ws && ws['!ref'] ? XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: true }) : [];
      const firstRow = rows.length ? XLSX.utils.decode_range(ws['!ref']).s.r + 1 : 1;
      const result = this.parseTimetableRows(rows, firstRow);

      if (!result) {
        return stop(`<p>「${escapeHtmlText(file.name)}」裡找不到「星期一」到「星期五」的欄位，請確認選的是課表。</p><p>可以用「更多」裡的範本檔照著填。</p>`);
      }
      if (result.problems.length) {
        return stop(`<p>下面這些列要先改好：</p>${CalendarModule.askListHtml(result.problems, 12)}<p>時間請寫成 09:10-10:00，下午用 13:10。</p>`);
      }
      if (!Object.keys(result.grid).length) {
        return stop(`<p>「${escapeHtmlText(file.name)}」裡沒有讀到任何一節課。</p>`);
      }
      this.askApplyImport(file.name, result);
    } catch (err) {
      console.error(err);
      stop(`<p>「${escapeHtmlText(file.name)}」讀不出來，請確認是 Excel 檔。</p>`);
    }
  },

  // 把 Excel 的每一列整理成節次和課表，不會動到目前的課表。找不到星期欄位時回傳 null
  // firstRow 是第一列在 Excel 裡的列號，用來告訴老師哪一列有問題
  parseTimetableRows(rows, firstRow = 1) {
    const clean = (v) => String(v ?? '').normalize('NFKC').replace(/\s+/g, '');
    const dayOf = (v) => { const m = clean(v).match(/^(?:星期|禮拜|週|周)([一二三四五])/); return m ? '一二三四五'.indexOf(m[1]) + 1 : 0; };
    // 前 10 列裡星期欄最多的那一列才是欄位名稱；上面的標題（例如「週一到週五課表」）不算
    const isName = (v) => ['節次', '節'].includes(clean(v));
    const isTime = (v) => ['時間', '上課時間'].includes(clean(v));
    const dayCount = (row) => new Set(row.map(dayOf).filter(Boolean)).size;
    const candidates = rows.slice(0, 10).map(dayCount);
    const headerIdx = candidates.indexOf(Math.max(...candidates));
    if (headerIdx < 0 || !candidates[headerIdx]) return null;
    if (candidates[headerIdx] === 1 && !rows[headerIdx].some(v => isName(v) || isTime(v))) return null;

    const header = rows[headerIdx];
    const nameCol = header.findIndex(isName);
    const timeCol = header.findIndex(isTime);
    const dayCols = header.map((v, col) => ({ day: dayOf(v), col })).filter(c => c.day);

    const lessons = []; // 檔案裡的每一節：{ name, startTime, endTime, cells: { 星期: 課 } }
    const problems = [];
    let lastStart = '';

    rows.slice(headerIdx + 1).forEach((row, i) => {
      const nameVal = nameCol < 0 ? '' : String(row[nameCol]).trim();
      const timeVal = timeCol < 0 ? '' : String(row[timeCol]).trim();
      const cells = dayCols.map(({ day, col }) => ({ day, value: String(row[col] ?? '').trim() }));
      if (!nameVal && !timeVal && !cells.some(c => c.value)) return; // 空白列

      const lesson = { name: nameVal && this.normalizePeriodName(nameVal), startTime: '', endTime: '', cells: {} };
      lessons.push(lesson);

      // 剖析時間區段 (如 "08:10-09:00")；上下兩行、直線、空一格也看得懂
      if (timeVal) {
        const split = (sep) => timeVal.normalize('NFKC').split(sep).map(t => t.trim()).filter(Boolean);
        let parts = split(/[-~–—−〜至到|\n\r]/);
        if (parts.length === 1) parts = split(/\s+/);
        parts = parts.map(t => this.normalizeTime(t));
        const where = `第 ${firstRow + headerIdx + 1 + i} 列「${lesson.name || `第 ${lessons.length} 節`}」：時間「${timeVal.replace(/\s*[\r\n]+\s*/g, ' ')}」`;
        if (parts.length !== 2 || !parts[0] || !parts[1]) problems.push(`${where}看不懂`);
        else if (parts[1] <= parts[0]) problems.push(`${where}的下課比上課早`);
        else if (parts[0] < lastStart) problems.push(`${where}比上一節還早`);
        else {
          [lesson.startTime, lesson.endTime] = parts;
          lastStart = parts[0];
        }
      }

      // 讀取星期一到五的資料
      cells.forEach(({ day, value }) => {
        if (['', '空堂', '無課', '—', '-'].includes(value)) return;
        // 智慧切分：支援換行、/、-、空白
        const separator = ['\n', '/', '-'].find(ch => value.includes(ch)) || /\s+/;
        const [className = '', subject = '', location = ''] = value.split(separator).map(p => p.trim());
        if (className) {
          lesson.cells[day] = { className, subject, location, substitute: '', substituteNote: '', substituteWeekId: '' };
        }
      });
    });

    const missingDays = [1, 2, 3, 4, 5].filter(d => !dayCols.some(c => c.day === d));
    return { ...this.mergeImportedPeriods(lessons), problems, missingDays };
  },

  // 檔案裡的每一節對回目前的節次，請假、代課和備忘才能跟著移：先看名稱，再看上課時間，都對不到才看第幾列
  // 回傳的 periods 每一節有 from（目前的節次編號，新增的沒有）；guessed 是檔案沒寫時間、先估一個的節次名稱
  mergeImportedPeriods(lessons) {
    const left = [...this.data.periods];
    const key = (name) => this.periodNumber(name) || String(name ?? '').normalize('NFKC').replace(/\s+/g, '');
    const match = (lesson, test) => {
      if (lesson.old) return;
      const i = left.findIndex(test);
      if (i >= 0) [lesson.old] = left.splice(i, 1);
    };
    lessons.forEach(l => { if (l.name) match(l, p => key(p.name) === key(l.name)); });
    lessons.forEach(l => { if (l.startTime) match(l, p => p.startTime === l.startTime); });
    const anyMatch = lessons.some(l => l.old);
    lessons.forEach((l, i) => { if (!l.name || !anyMatch) match(l, p => p === this.data.periods[i]); });

    const guessed = [];
    const list = lessons.map((l, i) => ({
      ...l.old,
      from: l.old?.period,
      name: l.name || l.old?.name || `第 ${i + 1} 節`,
      startTime: l.startTime || l.old?.startTime || '',
      endTime: l.endTime || l.old?.endTime || '',
      cells: l.cells
    }));
    list.forEach((p, i) => {
      if (p.startTime) return;
      guessed.push(p.name);
      const prev = list[i - 1];
      const next = list.slice(i + 1).find(x => x.startTime);
      if (next && (!prev || prev.endTime < next.startTime)) {
        const [h, m] = next.startTime.split(':').map(Number);
        const mins = Math.max(0, h * 60 + m - 40);
        p.startTime = prev ? prev.endTime : `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
        p.endTime = next.startTime;
      } else {
        Object.assign(p, this.nextPeriodTime(list.slice(0, i)));
      }
    });

    // 檔案裡沒有的節次留著當空堂；時間和檔案裡的重疊時才拿掉
    const dropped = [];
    left.forEach(p => {
      if (list.some(x => !x.leftover && p.startTime < x.endTime && x.startTime < p.endTime)) dropped.push(p.period);
      else list.push({ ...p, from: p.period, cells: {}, leftover: true });
    });
    if (list.every(p => this.normalizeTime(p.startTime))) list.sort((a, b) => (a.startTime < b.startTime ? -1 : a.startTime > b.startTime ? 1 : 0));

    const grid = {};
    list.forEach((p, i) => Object.entries(p.cells).forEach(([day, cell]) => { grid[`${day}_${i + 1}`] = cell; }));
    return { periods: list.map(({ cells, leftover, ...p }) => p), grid, dropped, guessed };
  },

  // 換掉課表前先問；目前課表是空的就直接換。兩種都可以復原（連節次名稱和時間）
  askApplyImport(name, { periods, grid, missingDays, dropped, guessed }) {
    const count = Object.keys(grid).length;
    const apply = () => {
      const before = JSON.stringify(this.data);
      const oldPeriods = this.data.periods.map(p => ({ ...p, from: p.period }));
      const undo = this.replacePeriods(periods);
      this.data.grid = grid;
      this.saveAll();
      const message = `已匯入課表，共 ${count} 節課。`;
      if (undo) return void this.toastWithUndo(message, undo);
      // 原本的節次都沒移動：匯入後登記的調代課和備忘可以留著，只有登記在新增節次上的會跟著節次一起拿掉
      this.toastWithUndo(message, () => {
        this.replacePeriods(oldPeriods);
        this.data = JSON.parse(before);
        this.saveAll();
      }, num => num > oldPeriods.length);
    };

    const current = Object.values(this.data.grid).filter(c => c && c.className && c.className !== '空堂' && c.className !== '無課').length;
    const lost = this.describePeriodData(dropped, { grid: false });
    if (!current && !missingDays.length && !lost.length && !guessed.length) return apply();
    const hasOthers = Object.keys(this.overrides).length > 0 || CalendarModule.notes.some(n => n.period);
    CalendarModule.openAskModal({
      title: '匯入課表',
      confirmText: '換成這份課表',
      html: `
        <p>「${escapeHtmlText(name)}」裡有 ${count} 節課。</p>
        ${current ? `<p>匯入後，目前課表的 ${current} 節課會全部換掉，節次名稱和時間也會照檔案改。${hasOthers ? '已登記的調代課和備忘會留在同一節。' : ''}</p>` : ''}
        ${lost.length ? `<p>下面這些登記，檔案裡找不到對應的節次，會一起刪掉：</p>${CalendarModule.askListHtml(lost, 12)}` : ''}
        ${guessed.length ? `<p>「${escapeHtmlText(guessed.join('、'))}」沒有寫時間，會先估一個，匯入後請到「課表與常用設定」確認。</p>` : ''}
        ${missingDays.length ? `<p>檔案裡沒有${missingDays.map(d => this.DAY_NAMES[d]).join('、')}的欄位，那幾天會是空堂。</p>` : ''}
      `,
      onConfirm: apply
    });
  },

  // 開啟選擇貼上或編輯彈窗
  openPasteOrEditChoiceModal(day, period, cell, periodObj, dayName) {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `選擇課堂操作 (${dayName} ${periodObj.name})`;

    modalBody.innerHTML = `
      <div style="font-size: 0.95rem; text-align: center; margin-bottom: 16px; color: var(--text-main);">
        您已複製課堂：<strong style="color: var(--color-leaf-green); font-size: 1.05rem;">${escapeHtmlText(`${this.copiedCell.className} ${this.copiedCell.subject || ''} ${this.copiedCell.location ? `(${this.copiedCell.location})` : ''}`)}</strong><br>
        請選擇對此節課進行何種操作？
      </div>
      <div style="display: flex; gap: 16px; justify-content: center; padding: 10px 0;">
        <button class="btn btn-primary" style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 16px; width: 160px; font-weight: bold; cursor: pointer; border-radius: 10px;" onclick="TimetableModule.pasteDirectly(${day}, ${period})">
          <i class="fa-solid fa-paste" style="font-size: 2.2rem; color: white;"></i>
          <span>貼上已複製課堂</span>
        </button>
        <button class="btn btn-outline" style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 16px; width: 160px; font-weight: bold; cursor: pointer; border-radius: 10px; border-color: var(--color-terracotta);" onclick="TimetableModule.editAndCancelCopy(${day}, ${period})">
          <i class="fa-solid fa-pen-to-square" style="font-size: 2.2rem; color: var(--color-terracotta);"></i>
          <span style="color: var(--color-terracotta);">編輯並取消複製</span>
        </button>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.className = 'hidden'; // 隱藏底部預設確定按鈕

    const closeModal = () => {
      backdrop.classList.add('hidden');
      confirmBtn.className = 'btn btn-primary'; // 還原按鈕類名
    };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;
  },

  pasteDirectly(day, period) {
    if (!this.copiedCell) return;
    const cellKey = `${day}_${period}`;
    this.data.grid[cellKey] = {
      className: this.copiedCell.className,
      subject: this.copiedCell.subject || '',
      location: this.copiedCell.location || '',
      substitute: '',
      substituteNote: '',
      substituteWeekId: ''
    };
    this.saveData();
    
    // 關閉 Modal 並還原確定按鈕
    document.getElementById('modalBackdrop').classList.add('hidden');
    document.getElementById('modalConfirmBtn').className = 'btn btn-primary';
    
    App.toast(`已直接貼上課堂：${this.copiedCell.className}。`);
  },

  editAndCancelCopy(day, period) {
    this.copiedCell = null; // 取消複製
    
    // 關閉 Modal 並還原確定按鈕
    document.getElementById('modalBackdrop').classList.add('hidden');
    document.getElementById('modalConfirmBtn').className = 'btn btn-primary';
    
    // 延遲一下以開啟正常的編輯彈窗
    setTimeout(() => {
      const cellKey = `${day}_${period}`;
      const cell = this.data.grid[cellKey] || { className: '', subject: '', location: '', substitute: '', substituteNote: '', substituteWeekId: '' };
      const periodObj = (this.data.periods || []).find(p => p.period === period) || { name: `第 ${period} 節` };
      const dayName = this.DAY_NAMES[day] || `週${day}`;
      this.openScheduleEditModal(day, period, cell, periodObj, dayName);
    }, 150);
  },

  // 一鍵清空週課表 (雙重確認防呆機制，限制必須先啟動編輯模式)
  clearAllTimetable() {
    if (!this.isEditing) {
      alert('請先點擊左上角的「編輯學期課表」啟動編輯模式後，才能進行清空操作！');
      return;
    }
    if (confirm('警告：您確定要清空整週的課表資料嗎？\n此操作將會清除所有已設定的班級、科目與教室資訊，且無法還原！')) {
      if (confirm('安全確認：請再次確認是否真的要清空所有課表資料？')) {
        this.data.grid = {};
        this.saveData();
        App.toast('已清空課表資料。');
      }
    }
  }
};
