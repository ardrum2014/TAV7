/**
 * 📅 學期行事曆與重大日程核心引擎模組 (CalendarModule - v7.0)
 * 支援學期起訖週次自動換算、Google Calendar式月曆與週清單、重大日程釘選倒數、
 * 課堂器材備忘錄、行事曆分享包、Excel 匯入/匯出與跨週課表/進度深度聯動。
 */
const CalendarModule = {
  config: null,
  events: [],
  badEvents: [], // 日期看不懂的活動：不顯示、不計算，但會留著讓老師修正或刪除
  notes: [],
  currentView: 'month', // 'month' | 'list'
  currentMonthYear: new Date().getFullYear(),
  currentMonthIndex: new Date().getMonth(), // 0-11
  selectedDate: null,

  EVENT_TYPES: {
    holiday: { label: '🌴 放假停課', color: '#e76f51', bg: 'rgba(231, 111, 81, 0.15)', isHoliday: true },
    exam: { label: '📝 段考/模擬考', color: '#2a9d8f', bg: 'rgba(42, 157, 143, 0.15)', isHoliday: false },
    school_event: { label: '🏃 全校重大活動', color: '#e9c46a', bg: 'rgba(233, 196, 106, 0.2)', isHoliday: false },
    special_activity: { label: '🎤 年級/特殊作息', color: '#457b9d', bg: 'rgba(69, 123, 157, 0.15)', isHoliday: false },
    makeup_day: { label: '💼 補班補課日', color: '#6d597a', bg: 'rgba(109, 89, 122, 0.15)', isHoliday: false }
  },

  init() {
    this.loadData();
    this.bindEvents();
    // 首頁比課表先顯示，先把舊課表的時間補正好
    if (typeof TimetableModule !== 'undefined') TimetableModule.load();
  },

  loadData() {
    this.config = StorageManager.get(StorageManager.KEYS.SEMESTER_CONFIG, StorageManager.getDefaultSemesterConfig());
    this.repairConfig();
    this.loadEvents();
    this.notes = StorageManager.get(StorageManager.KEYS.CALENDAR_NOTES, [
      {
        id: 'note_demo_1',
        date: StorageManager.localDateStr(),
        period: 1,
        className: '501班',
        content: '📦 提醒帶生科 3D 列印材料包 & 收齊回條',
        isImportant: true,
        done: false
      }
    ]);
  },

  // 學期起訖寫成 2026/8/31 的，補成標準日期
  repairConfig() {
    const [startDate, endDate] = ['startDate', 'endDate'].map(k => this.normalizeDate(this.config?.[k]));
    if (!startDate || !endDate || (startDate === this.config.startDate && endDate === this.config.endDate)) return;
    this.config = { ...this.config, startDate, endDate };
    StorageManager.set(StorageManager.KEYS.SEMESTER_CONFIG, this.config);
  },

  // 讀取活動；以前匯入時存進去的「2026/12/22」這類日期會自動補正，看不懂的另外放
  loadEvents() {
    const stored = StorageManager.get(StorageManager.KEYS.CALENDAR_EVENTS, null);
    const list = Array.isArray(stored) ? stored.filter(Boolean) : StorageManager.getDefaultCalendarEvents();
    this.events = [];
    this.badEvents = [];
    let changed = false;
    list.forEach(e => {
      const fixed = this.repairEvent(e, true);
      if (fixed && fixed !== e) changed = true;
      if (fixed) this.events.push(fixed);
      else this.badEvents.push(e);
    });
    if (changed) StorageManager.set(StorageManager.KEYS.CALENDAR_EVENTS, [...this.events, ...this.badEvents]);
  },

  // 回傳日期正確的活動（原本就正確時回傳原物件）；日期看不懂或前後顛倒時回傳 null
  // stored：舊版存檔時只留前 10 個字，最後一碼可能被切掉
  repairEvent(e, stored = false) {
    const cutOff = (raw) => stored && String(raw).trim().length >= 10 && /[^\d]\d$/.test(String(raw).trim());
    const fix = (raw, notBefore) => cutOff(raw) ? '' : this.normalizeDate(raw, notBefore);
    const startDate = fix(e.startDate);
    const endDate = e.endDate ? fix(e.endDate, startDate) : e.endDate;
    const until = e.repeat && e.repeat.until ? fix(e.repeat.until, startDate) : '';
    if (!startDate || (e.endDate && !endDate) || (endDate && endDate < startDate) || (e.repeat && e.repeat.until && !until)) return null;
    if (startDate === e.startDate && endDate === e.endDate && (!until || until === e.repeat.until)) return e;
    return { ...e, startDate, endDate, ...(until ? { repeat: { ...e.repeat, until } } : {}) };
  },

  saveConfig() {
    StorageManager.set(StorageManager.KEYS.SEMESTER_CONFIG, this.config);
    window.dispatchEvent(new Event('calendarUpdated'));
  },

  saveEvents() {
    StorageManager.set(StorageManager.KEYS.CALENDAR_EVENTS, [...this.events, ...this.badEvents]);
    window.dispatchEvent(new Event('calendarUpdated'));
  },

  saveNotes() {
    StorageManager.set(StorageManager.KEYS.CALENDAR_NOTES, this.notes);
    window.dispatchEvent(new Event('calendarUpdated'));
  },

  bindEvents() {
    // 監聽全站全域自訂廣播事件
    window.addEventListener('calendarUpdated', () => {
      this.loadData();
      if (document.getElementById('calendar')?.classList.contains('active')) {
        this.render();
      }
      if (typeof TimetableModule !== 'undefined') {
        TimetableModule.renderGrid();
        TimetableModule.updateSidebarWidget();
      }
      if (typeof DashboardModule !== 'undefined') {
        DashboardModule.render();
      }
    });
  },

  // -------------------------------------------------------------
  // 1. 學期週次與日期時間運算引擎 (Semester Engine)
  // -------------------------------------------------------------

  padZero(num) {
    return String(num).padStart(2, '0');
  },

  formatDateStr(dateObj) {
    const y = dateObj.getFullYear();
    const m = this.padZero(dateObj.getMonth() + 1);
    const d = this.padZero(dateObj.getDate());
    return `${y}-${m}-${d}`;
  },

  parseDate(str) {
    if (!str) return new Date();
    const parts = str.split('-');
    return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
  },

  // 各種寫法的日期轉成 YYYY-MM-DD，看不懂就回傳空字串
  // 2026/12/22、2026-1-5、2026年1月5日、115/12/20（民國）、12/21（依學期推算年份）、20261222、Excel 的日期
  // notBefore：只寫月日的結束日期，要落在開始日期之後
  normalizeDate(value, notBefore = '') {
    if (value instanceof Date) return isNaN(value) ? '' : this.formatDateStr(value);
    const text = String(value ?? '').normalize('NFKC').trim().replace(/\s*([-/.年月])\s*/g, '$1');
    const toDate = (y, m, d) => {
      const n = Date.UTC(y, m - 1, d) / 86400000;
      const str = `${y}-${this.padZero(m)}-${this.padZero(d)}`;
      return y >= 1990 && y <= 2100 && this.dayNumberToStr(n) === str ? str : '';
    };
    if (/^\d{5}$/.test(text)) return text >= '36526' && text <= '73050' ? this.dayNumberToStr(Number(text) - 25569) : '';

    // 日期後面可以跟著星期或時間
    const tail = '\\s*日?(?:\\s*\\(?(?:星期|週|周)?[一二三四五六日]\\)?)?(?:[T\\s]\\d{1,2}:\\d{2}\\S*)?$';
    const full = text.match(new RegExp(`^(?:民國|西元)?\\s*(\\d{3,4})[-/.年](\\d{1,2})[-/.月](\\d{1,2})${tail}`)) || text.match(/^(\d{3,4})(\d{2})(\d{2})$/);
    if (full) {
      const y = Number(full[1]);
      return toDate(y < 1000 ? y + 1911 : y, Number(full[2]), Number(full[3]));
    }

    const short = text.match(new RegExp(`^(\\d{1,2})[-/.月](\\d{1,2})${tail}`));
    if (!short) return '';
    const { startDate, endDate } = this.config || {};
    const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
    const semester = isDate(startDate) && isDate(endDate) ? { startDate, endDate } : StorageManager.getDefaultSemesterConfig();
    const middle = (this.dayNumber(semester.startDate) + this.dayNumber(semester.endDate)) / 2;
    const y0 = Number(semester.startDate.slice(0, 4));
    // 挑離這個學期最近的那一年
    return [y0 - 1, y0, y0 + 1, y0 + 2]
      .map(y => toDate(y, Number(short[1]), Number(short[2])))
      .filter(d => d && d >= notBefore)
      .sort((a, b) => Math.abs(this.dayNumber(a) - middle) - Math.abs(this.dayNumber(b) - middle))[0] || '';
  },

  // 計算全學期 1 ~ N 週清單（withEvents = false 時不查事件，只要週次日期時比較快）
  getWeekList(withEvents = true) {
    const config = this.config || StorageManager.getDefaultSemesterConfig();
    const start = this.parseDate(config.startDate);
    const end = this.parseDate(config.endDate);

    // 找到開學日所在週的星期一
    const startDay = start.getDay();
    const diffToMon = startDay === 0 ? -6 : 1 - startDay;
    const firstMonday = new Date(start);
    firstMonday.setDate(start.getDate() + diffToMon);

    const weeks = [];
    let currentMonday = new Date(firstMonday);
    let weekIdx = 1;
    const todayStr = this.formatDateStr(new Date());

    while (currentMonday <= end || weekIdx <= (config.totalWeeks || 21)) {
      const sunday = new Date(currentMonday);
      sunday.setDate(currentMonday.getDate() + 6);

      const friday = new Date(currentMonday);
      friday.setDate(currentMonday.getDate() + 4);

      const startStr = this.formatDateStr(currentMonday);
      const endStr = this.formatDateStr(sunday);
      const friStr = this.formatDateStr(friday);

      const isCurrent = todayStr >= startStr && todayStr <= endStr;

      // 取得該週包含的重大行事曆事件
      const weekEvents = withEvents ? this.getEventsForDateRange(startStr, endStr) : [];

      weeks.push({
        weekIndex: weekIdx,
        startDate: startStr,
        endDate: endStr,
        fridayDate: friStr,
        startDateObj: new Date(currentMonday),
        isCurrent: isCurrent,
        events: weekEvents
      });

      currentMonday.setDate(currentMonday.getDate() + 7);
      weekIdx++;
      if (weekIdx > 26) break; // 防呆安全上限
    }

    return weeks;
  },

  // 取得目前今天是第幾週
  getCurrentWeekInfo() {
    const weeks = this.getWeekList();
    const todayStr = this.formatDateStr(new Date());
    const currentWeek = weeks.find(w => w.isCurrent);
    if (currentWeek) return currentWeek;

    // 若尚未開學或已放寒暑假，回傳最近的一週
    if (weeks.length > 0) {
      if (todayStr < weeks[0].startDate) return { ...weeks[0], isBeforeSemester: true };
      return { ...weeks[weeks.length - 1], isAfterSemester: true };
    }
    return { weekIndex: 1, startDate: todayStr, endDate: todayStr, isCurrent: true, events: [] };
  },

  // 取得特定日期屬於第幾週
  getWeekByDate(dateStr) {
    const weeks = this.getWeekList(false);
    const found = weeks.find(w => dateStr >= w.startDate && dateStr <= w.endDate);
    return found || null;
  },

  // 取得某週一至週五的五天日期陣列
  getWeekDaysDates(weekIndex) {
    const weeks = this.getWeekList(false);
    const targetWeek = weeks.find(w => w.weekIndex === weekIndex) || weeks[0];
    if (!targetWeek) return [];

    const days = [];
    const mon = this.parseDate(targetWeek.startDate);
    for (let i = 0; i < 5; i++) {
      const d = new Date(mon);
      d.setDate(mon.getDate() + i);
      days.push({
        dayOfWeek: i + 1, // 1~5
        dateStr: this.formatDateStr(d),
        monthDayStr: `${d.getMonth() + 1}/${d.getDate()}`,
        isToday: this.formatDateStr(d) === this.formatDateStr(new Date()),
        events: this.getEventsForDate(this.formatDateStr(d)),
        notes: this.getNotesForDate(this.formatDateStr(d))
      });
    }
    return days;
  },

  // -------------------------------------------------------------
  // 2. 行事曆事件查詢與管理
  // -------------------------------------------------------------

  getEventsForDate(dateStr) {
    return this.getEventsForDateRange(dateStr, dateStr);
  },

  // 重複活動會展開：每一次都是一筆，startDate / endDate 換成那一次的日期，id 仍是原本活動的 id
  getEventsForDateRange(startStr, endStr) {
    const found = [];
    this.events.forEach(e => {
      if (this.isRepeating(e)) {
        this.getOccurrenceStarts(e, startStr, endStr).forEach(s => found.push(this.toOccurrence(e, s)));
      } else {
        const eEnd = e.endDate || e.startDate;
        if (!(eEnd < startStr || e.startDate > endStr)) found.push(e);
      }
    });
    return found;
  },

  // -------------------------------------------------------------
  // 2-1. 重複活動（每週、每兩週、每月、每年）
  // 存在事件的 repeat 欄位：{ freq, until, skipHoliday }；skipDates 是「只刪這一次」的日期
  // -------------------------------------------------------------

  REPEAT_TYPES: {
    weekly: { label: '每週', maxDays: 7 },
    biweekly: { label: '每兩週', maxDays: 14 },
    monthly: { label: '每月同一天', maxDays: 28 },
    monthlyWeekday: { label: '每月第幾個星期幾', maxDays: 28 },
    yearly: { label: '每年', maxDays: 365 }
  },

  isRepeating(e) {
    return !!(e && e.repeat && this.REPEAT_TYPES[e.repeat.freq]);
  },

  // 日期字串 <-> 天數（用 UTC 計算，不受時區影響）
  dayNumber(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return Date.UTC(y, m - 1, d) / 86400000;
  },

  dayNumberToStr(n) {
    return new Date(n * 86400000).toISOString().slice(0, 10);
  },

  addDaysStr(dateStr, days) {
    return this.dayNumberToStr(this.dayNumber(dateStr) + days);
  },

  // 這個日期是該月第幾個星期幾；第 5 個一律當成「最後一個」，才不會有些月份沒有
  getMonthlyWeekday(dateStr) {
    const nth = Math.ceil(Number(dateStr.slice(8, 10)) / 7);
    return { nth: nth === 5 ? -1 : nth, weekday: new Date(this.dayNumber(dateStr) * 86400000).getUTCDay() };
  },

  // 重複規則的白話說明，例如「每週三，到 2027-01-20」
  describeRepeat(e) {
    if (!this.isRepeating(e)) return '';
    const names = ['日', '一', '二', '三', '四', '五', '六'];
    const { nth, weekday } = this.getMonthlyWeekday(e.startDate);
    const [, month, day] = e.startDate.split('-').map(Number);
    const rule = {
      weekly: `每週${names[weekday]}`,
      biweekly: `每兩週的週${names[weekday]}`,
      monthly: `每月 ${day} 日`,
      monthlyWeekday: `每月${nth === -1 ? '最後一個' : `第 ${nth} 個`}週${names[weekday]}`,
      yearly: `每年 ${month} 月 ${day} 日`
    }[e.repeat.freq];
    return `${rule}${e.repeat.until ? `，到 ${e.repeat.until}` : ''}`;
  },

  toOccurrence(e, startStr) {
    const span = this.dayNumber(e.endDate || e.startDate) - this.dayNumber(e.startDate);
    return { ...e, startDate: startStr, endDate: this.addDaysStr(startStr, span), isOccurrence: true, seriesStartDate: e.startDate };
  },

  // 這天是不是放假停課（判斷「遇到放假日跳過」用；放假事件自己的跳過設定不列入，避免互相牽連）
  isHolidayDate(dateStr, exceptId = null) {
    return this.events.some(h => {
      if (h.type !== 'holiday' || h.id === exceptId) return false;
      if (this.isRepeating(h)) return this.getOccurrenceStarts(h, dateStr, dateStr, { ignoreHoliday: true }).length > 0;
      return dateStr >= h.startDate && dateStr <= (h.endDate || h.startDate);
    });
  },

  // 列出重複活動在 fromStr ~ toStr 之間（含跨進來的）每一次的開始日期
  // includeSkipped：連「只刪這一次」與放假跳過的日期也列出（匯出行事曆檔時要知道跳過哪幾天）
  getOccurrenceStarts(e, fromStr, toStr, { limit = Infinity, ignoreHoliday = false, includeSkipped = false } = {}) {
    if (!e.startDate) return [];
    const first = this.dayNumber(e.startDate);
    const span = Math.max(0, this.dayNumber(e.endDate || e.startDate) - first);
    const from = Math.max(first, this.dayNumber(fromStr) - span);
    const to = Math.min(this.dayNumber(toStr), e.repeat.until ? this.dayNumber(e.repeat.until) : Infinity);
    const skipDates = Array.isArray(e.skipDates) ? e.skipDates : [];
    const starts = [];

    // 回傳 false 表示已經夠了，不必再往後找
    const take = (n) => {
      if (n < from || n > to) return true;
      const s = this.dayNumberToStr(n);
      const skipped = skipDates.includes(s) || (!ignoreHoliday && e.repeat.skipHoliday && this.isHolidayDate(s, e.id));
      if (!skipped || includeSkipped) starts.push(s);
      return starts.length < limit;
    };

    const { freq } = e.repeat;
    if (freq === 'weekly' || freq === 'biweekly') {
      const step = freq === 'weekly' ? 7 : 14;
      for (let n = first + Math.ceil((from - first) / step) * step; n <= to; n += step) {
        if (!take(n)) break;
      }
      return starts;
    }

    // 每月、每年：逐月（年）推算；沒有那一天的月份（例如 31 日、2 月 29 日）就跳過
    const [y0, m0, d0] = e.startDate.split('-').map(Number);
    const { nth, weekday } = this.getMonthlyWeekday(e.startDate);
    const stepMonths = freq === 'yearly' ? 12 : 1;
    const [fy, fm] = this.dayNumberToStr(from).split('-').map(Number);
    let i = Math.max(0, Math.floor(((fy - y0) * 12 + (fm - m0)) / stepMonths));
    for (; ; i++) {
      const monthIndex = (m0 - 1) + i * stepMonths;
      const y = y0 + Math.floor(monthIndex / 12);
      const m = monthIndex % 12;
      if (Date.UTC(y, m, 1) / 86400000 > to) break;
      const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      let day = d0;
      if (freq === 'monthlyWeekday') {
        const firstWeekday = new Date(Date.UTC(y, m, 1)).getUTCDay();
        day = 1 + (weekday - firstWeekday + 7) % 7;
        if (nth === -1) { while (day + 7 <= daysInMonth) day += 7; } else { day += (nth - 1) * 7; }
      }
      if (day <= daysInMonth && !take(Date.UTC(y, m, day) / 86400000)) break;
    }
    return starts;
  },

  // 從某天起的下一次（含正在進行的），沒有則回傳 null
  getNextOccurrence(e, fromStr) {
    const starts = this.getOccurrenceStarts(e, fromStr, this.addDaysStr(fromStr, 366 * 8), { limit: 1 });
    return starts.length ? this.toOccurrence(e, starts[0]) : null;
  },

  // 只刪重複活動的某一次
  deleteOccurrence(eventId, dateStr) {
    const evt = this.events.find(e => e.id === eventId);
    if (!evt || !this.isRepeating(evt)) return;
    evt.skipDates = [...new Set([...(evt.skipDates || []), dateStr])].sort();
    this.saveEvents();
    this.render();
    document.getElementById('modalBackdrop')?.classList.add('hidden');
    App.undoToast(this, `已刪除 ${dateStr} 這一次【${evt.title}】，其他次不變。`, {
      onAction: () => {
        const target = this.events.find(e => e.id === eventId);
        if (!target) return;
        target.skipDates = (target.skipDates || []).filter(d => d !== dateStr);
        this.saveEvents();
        this.render();
      }
    });
  },

  // 取得老師釘選在首頁倒數的重要日程 (靈感 3)
  getPinnedMilestones() {
    const todayStr = this.formatDateStr(new Date());
    const futureEvents = this.events
      .map(e => this.isRepeating(e) ? this.getNextOccurrence(e, todayStr) : e)
      .filter(e => e && (e.endDate || e.startDate) >= todayStr && (e.pinned || e.type === 'exam'));

    futureEvents.sort((a, b) => a.startDate.localeCompare(b.startDate));

    const activeClass = StorageManager.getActiveClassName();
    const timetable = StorageManager.get(StorageManager.KEYS.TIMETABLE, StorageManager.getDefaultTimetable());

    return futureEvents.map(evt => {
      const evtDate = this.parseDate(evt.startDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      evtDate.setHours(0, 0, 0, 0);

      const diffTime = evtDate.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      // 計算在該事件來臨前，當前選取班級還剩下幾節課
      const classesLeft = this.calculateRemainingClassesBeforeDate(evt.startDate, activeClass, timetable);

      return {
        ...evt,
        daysLeft: diffDays,
        classesLeft: classesLeft,
        isToday: diffDays === 0
      };
    });
  },

  // 精算某日期前，特定班級剩餘上課節數
  calculateRemainingClassesBeforeDate(targetDateStr, className, timetable) {
    if (!timetable || !timetable.grid || !timetable.periods) return 0;
    const today = new Date();
    const target = this.parseDate(targetDateStr);
    if (target <= today) return 0;

    let count = 0;
    const cur = new Date(today);
    cur.setDate(cur.getDate() + 1); // 從明天開始算

    while (cur < target) {
      const dayOfWeek = cur.getDay();
      if (dayOfWeek >= 1 && dayOfWeek <= 5) {
        const curDateStr = this.formatDateStr(cur);
        const dayEvents = this.getEventsForDate(curDateStr);
        const isHoliday = dayEvents.some(e => e.type === 'holiday' || (e.affectsClass && e.type !== 'exam'));

        if (!isHoliday) {
          timetable.periods.forEach(p => {
            const cellKey = `${dayOfWeek}_${p.period}`;
            const cell = timetable.grid[cellKey];
            if (cell && cell.className === className) {
              count++;
            }
          });
        }
      }
      cur.setDate(cur.getDate() + 1);
    }
    return count;
  },

  // -------------------------------------------------------------
  // 3. 課堂器材備忘錄管理 (靈感 5)
  // -------------------------------------------------------------

  getNotesForDate(dateStr) {
    return this.notes.filter(n => n.date === dateStr);
  },

  getTodayNotes() {
    const todayStr = this.formatDateStr(new Date());
    return this.notes.filter(n => n.date === todayStr);
  },

  toggleNoteDone(noteId) {
    const note = this.notes.find(n => n.id === noteId);
    if (note) {
      note.done = !note.done;
      this.saveNotes();
    }
  },

  deleteNote(noteId) {
    this.notes = this.notes.filter(n => n.id !== noteId);
    this.saveNotes();
  },

  addNote(noteObj) {
    const newNote = {
      id: 'note_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      date: noteObj.date || this.formatDateStr(new Date()),
      period: noteObj.period || null,
      className: noteObj.className || '',
      content: noteObj.content || '',
      isImportant: !!noteObj.isImportant,
      done: false
    };
    this.notes.push(newNote);
    this.saveNotes();
    return newNote;
  },

  // -------------------------------------------------------------
  // 4. 畫面渲染與視圖切換 (Month View & Week List View)
  // -------------------------------------------------------------

  render() {
    const container = document.getElementById('calendar');
    if (!container) return;

    const currentWeek = this.getCurrentWeekInfo();
    const config = this.config || StorageManager.getDefaultSemesterConfig();

    let html = `
      <div class="panel-header" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 16px;">
        <div>
          <h2><i class="fa-solid fa-calendar-alt"></i> 學期行事曆與重大日程</h2>
          <div style="font-size: 0.88rem; color: var(--text-muted); margin-top: 4px;">
            <b>${escapeHtmlText(config.schoolName)}</b> · <b>${escapeHtmlText(config.semesterName)}</b>（${config.startDate} 開學 ～ ${config.endDate} 休業式 · 全學期共 ${config.totalWeeks} 週）
            <span class="badge badge-success" style="margin-left: 8px;">本週為第 ${currentWeek.weekIndex} 週</span>
          </div>
        </div>
        <div class="panel-actions" style="display: flex; gap: 8px; flex-wrap: wrap;">
          <div class="btn-group">
            <button class="btn btn-sm ${this.currentView === 'month' ? 'btn-primary' : 'btn-outline'}" onclick="CalendarModule.switchView('month')">
              <i class="fa-solid fa-calendar-days"></i> 月曆檢視
            </button>
            <button class="btn btn-sm ${this.currentView === 'list' ? 'btn-primary' : 'btn-outline'}" onclick="CalendarModule.switchView('list')">
              <i class="fa-solid fa-list-ol"></i> 1~${config.totalWeeks}週一覽
            </button>
          </div>
          <button class="btn btn-sm btn-primary" onclick="CalendarModule.openEventModal()"><i class="fa-solid fa-plus"></i> 新增行事事件</button>
          <button class="btn btn-sm btn-secondary" onclick="CalendarModule.openSemesterSetupModal()"><i class="fa-solid fa-gear"></i> 設定學期起訖</button>
          <button class="btn btn-sm btn-outline" onclick="GoogleCalendarExport.openModal()"><i class="fa-solid fa-calendar-plus"></i> 匯出到 Google 行事曆</button>
          <button class="btn btn-sm btn-outline" onclick="CalendarModule.openSharePackageModal()"><i class="fa-solid fa-share-nodes"></i> 行事曆分享包</button>
          <button class="btn btn-sm btn-outline" onclick="CalendarModule.downloadSampleExcel()"><i class="fa-solid fa-download"></i> 下載 Excel 範本</button>
          <label for="calendarExcelInput" class="btn btn-sm btn-secondary" style="margin: 0; cursor: pointer;">
            <i class="fa-solid fa-file-import"></i> 匯入行事曆 Excel
          </label>
          <input type="file" id="calendarExcelInput" accept=".xlsx, .xls, .csv, .json" onchange="CalendarModule.handleFileInput(this)" hidden>
        </div>
      </div>
    `;

    html += this.renderSampleDatesHtml() + this.renderBadEventsHtml();

    if (this.currentView === 'month') {
      html += this.renderMonthViewHtml();
    } else {
      html += this.renderListViewHtml();
    }

    container.innerHTML = html;
  },

  // 日期還是範例的活動：內建的段考、校慶等日期是虛構的，名稱後面有「（範例日期）」
  isSample(event) {
    return String(event?.title || '').includes(StorageManager.SAMPLE_MARK);
  },

  withoutSampleMark(title) {
    return String(title || '').replaceAll(StorageManager.SAMPLE_MARK, '').trim();
  },

  // 這學期還沒改過的範例活動
  getSampleDateEvents() {
    const { startDate, endDate } = this.config || StorageManager.getDefaultSemesterConfig();
    return this.events.filter(e => this.isSample(e) && (e.endDate || e.startDate) >= startDate && e.startDate <= endDate);
  },

  EXAM_NAME: /段考|期中考|期末考|模擬考|評量/,

  sampleKind(event) {
    if (event.type === 'exam' || this.EXAM_NAME.test(event.title)) return '段考';
    return ['校慶', '講座'].find(k => String(event.title).replace('運動會', '校慶').includes(k)) || '';
  },

  // 匯入的活動裡已經有真的段考（或校慶、講座）時，同一類的範例就不用了
  samplesReplacedBy(incoming) {
    const kinds = this.realKinds(incoming);
    return this.events.filter(e => this.isSample(e) && kinds.has(this.sampleKind(e)));
  },

  realKinds(events) {
    return new Set(events.filter(e => !this.isSample(e)).map(e => this.sampleKind(e)).filter(Boolean));
  },

  renderSampleDatesHtml() {
    const list = this.getSampleDateEvents();
    if (!list.length) return '';
    return `
      <div class="bad-events" id="sampleDatesHint">
        <div class="bad-events-row">
          <span><b>${[...new Set(list.map(e => this.sampleKind(e)))].filter(Boolean).join('、') || '有活動'}的日期還是範例，不是您學校的。</b>請點月曆上的活動改日期，或匯入學校的行事曆分享包、Excel。</span>
          <button type="button" class="btn btn-sm btn-outline" onclick="CalendarModule.confirmSampleDates()">日期沒問題，不再提醒</button>
        </div>
      </div>
    `;
  },

  // 老師確認過日期：拿掉「（範例日期）」並存起來，以後換內建日期也不會動到
  confirmSampleDates() {
    this.events = this.events.map(e => this.isSample(e) ? { ...e, title: this.withoutSampleMark(e.title) } : e);
    this.saveEvents();
    this.render();
  },

  // 日期看不懂的活動：列出來讓老師改日期或刪除
  renderBadEventsHtml() {
    if (!this.badEvents.length) return '';
    return `
      <div class="bad-events">
        <b>有 ${this.badEvents.length} 個活動的日期看不懂，所以沒有放進月曆：</b>
        ${this.badEvents.map((e, i) => `
          <div class="bad-events-row">
            <span>${escapeHtmlText(e.title || '（沒有名稱）')}（${escapeHtmlText([e.startDate || '沒有日期', e.endDate !== e.startDate && e.endDate].filter(Boolean).join(' ～ '))}）</span>
            <button type="button" class="btn btn-sm btn-outline" onclick="CalendarModule.fixBadEvent(${i})">改日期</button>
            <button type="button" class="btn btn-sm btn-outline-danger" onclick="CalendarModule.deleteBadEvent(${i})">刪除</button>
          </div>
        `).join('')}
      </div>
    `;
  },

  async fixBadEvent(index) {
    const evt = this.badEvents[index];
    if (!evt) return;
    const res = await App.askForm({
      title: '修改活動日期',
      confirmText: '儲存日期',
      hint: escapeHtmlText(`${evt.title || '（沒有名稱）'}：原本寫的是「${evt.startDate || '沒有日期'}」`),
      fields: [
        { name: 'start', label: '開始日期：', type: 'date', value: this.normalizeDate(evt.startDate) },
        { name: 'end', label: '結束日期（只有一天可以不填）：', type: 'date', required: false }
      ]
    });
    if (!res) return;
    const { repeat, ...rest } = evt;
    const until = repeat ? this.normalizeDate(repeat.until) : '';
    const endDate = res.end || res.start;
    if (endDate < res.start) return App.toast('結束日期不能早於開始日期，日期沒有更改。', { type: 'warn' });
    this.badEvents = this.badEvents.filter(e => e !== evt);
    this.events.push({ ...rest, startDate: res.start, endDate, ...(repeat ? { repeat: { ...repeat, until } } : {}) });
    this.saveEvents();
    this.render();
    App.toast(`【${evt.title || '活動'}】已放進 ${res.start}。`);
  },

  deleteBadEvent(index) {
    const evt = this.badEvents[index];
    if (!evt) return;
    this.badEvents = this.badEvents.filter(e => e !== evt);
    this.saveEvents();
    this.render();
    App.undoToast(this, `已刪除【${evt.title || '活動'}】。`, {
      onAction: () => {
        this.badEvents.push(evt);
        this.saveEvents();
        this.render();
      }
    });
  },

  switchView(view) {
    this.currentView = view;
    this.render();
  },

  prevMonth() {
    this.currentMonthIndex--;
    if (this.currentMonthIndex < 0) {
      this.currentMonthIndex = 11;
      this.currentMonthYear--;
    }
    this.render();
  },

  nextMonth() {
    this.currentMonthIndex++;
    if (this.currentMonthIndex > 11) {
      this.currentMonthIndex = 0;
      this.currentMonthYear++;
    }
    this.render();
  },

  goToCurrentMonth() {
    const now = new Date();
    this.currentMonthYear = now.getFullYear();
    this.currentMonthIndex = now.getMonth();
    this.render();
  },

  // 渲染 Google Calendar 風格月曆網格
  renderMonthViewHtml() {
    const year = this.currentMonthYear;
    const month = this.currentMonthIndex; // 0~11
    const monthNames = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];

    // 取得該月第一天是星期幾，以及該月總天數
    const firstDayObj = new Date(year, month, 1);
    const lastDayObj = new Date(year, month + 1, 0);
    const totalDays = lastDayObj.getDate();
    const startDayOfWeek = firstDayObj.getDay(); // 0(日)~6(六)

    // 計算前一個月需補足的格子
    const prevMonthLastDayObj = new Date(year, month, 0);
    const prevMonthTotalDays = prevMonthLastDayObj.getDate();

    const todayStr = this.formatDateStr(new Date());

    let html = `
      <div class="card" style="padding: 16px; background: var(--bg-card); border-radius: 12px; border: 1px solid var(--border-color); box-shadow: var(--shadow-sm);">
        <!-- 月曆頂部導航列 -->
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 12px;">
            <h3 style="margin: 0; font-size: 1.35rem; color: var(--color-espresso); font-weight: bold;">
              ${year} 年 ${monthNames[month]} (${month + 1}月)
            </h3>
            <span style="font-size: 0.85rem; color: var(--text-muted);">民國 ${year - 1911} 年</span>
          </div>
          <div style="display: flex; gap: 6px;">
            <button class="btn btn-sm btn-outline" onclick="CalendarModule.prevMonth()"><i class="fa-solid fa-chevron-left"></i> 上個月</button>
            <button class="btn btn-sm btn-secondary" onclick="CalendarModule.goToCurrentMonth()">今天本月</button>
            <button class="btn btn-sm btn-outline" onclick="CalendarModule.nextMonth()">下個月 <i class="fa-solid fa-chevron-right"></i></button>
          </div>
        </div>

        <!-- 月曆網格 (Sun ~ Sat) -->
        <div class="calendar-grid-container" style="border: 1px solid var(--border-color); border-radius: 8px; overflow: hidden;">
          <div class="calendar-header-row" style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); background: var(--bg-secondary); border-bottom: 1.5px solid var(--border-color); text-align: center; font-weight: bold; font-size: 0.92rem; color: var(--text-main);">
            <div style="padding: 10px 4px; color: var(--vermilion);">週日</div>
            <div style="padding: 10px 4px;">週一</div>
            <div style="padding: 10px 4px;">週二</div>
            <div style="padding: 10px 4px;">週三</div>
            <div style="padding: 10px 4px;">週四</div>
            <div style="padding: 10px 4px;">週五</div>
            <div style="padding: 10px 4px; color: var(--vermilion);">週六</div>
          </div>

          <div class="calendar-days-grid" style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); background: var(--border-color); gap: 1px;">
    `;

    // 1. 填補上個月末尾幾天
    for (let i = 0; i < startDayOfWeek; i++) {
      const prevD = prevMonthTotalDays - startDayOfWeek + i + 1;
      const prevDate = new Date(year, month - 1, prevD);
      const prevDateStr = this.formatDateStr(prevDate);
      html += this.renderCalendarDayCell(prevD, prevDateStr, true);
    }

    // 2. 填入本月每一天
    for (let d = 1; d <= totalDays; d++) {
      const curDate = new Date(year, month, d);
      const curDateStr = this.formatDateStr(curDate);
      html += this.renderCalendarDayCell(d, curDateStr, false);
    }

    // 3. 填補下個月開頭幾天
    const endDayOfWeek = lastDayObj.getDay();
    const nextDaysNeeded = (6 - endDayOfWeek);
    for (let i = 1; i <= nextDaysNeeded; i++) {
      const nextDate = new Date(year, month + 1, i);
      const nextDateStr = this.formatDateStr(nextDate);
      html += this.renderCalendarDayCell(i, nextDateStr, true);
    }

    html += `
          </div>
        </div>

        <!-- 底部圖例說明 -->
        <div style="display: flex; gap: 16px; margin-top: 14px; flex-wrap: wrap; font-size: 0.85rem; color: var(--text-muted);">
          <span><span style="display: inline-block; width: 12px; height: 12px; border-radius: 3px; background: var(--vermilion); margin-right: 4px;"></span> 放假停課</span>
          <span><span style="display: inline-block; width: 12px; height: 12px; border-radius: 3px; background: var(--indigo); margin-right: 4px;"></span> 段考評量</span>
          <span><span style="display: inline-block; width: 12px; height: 12px; border-radius: 3px; background: var(--ochre); margin-right: 4px;"></span> 全校重大活動</span>
          <span><span style="display: inline-block; width: 12px; height: 12px; border-radius: 3px; background: var(--indigo); margin-right: 4px;"></span> 特殊作息/講座</span>
          <span style="margin-left: auto;">點擊任何日期方格可「快速新增事件」或「查看當日課表與備忘」</span>
        </div>
      </div>
    `;

    return html;
  },

  // 單一日曆格子渲染
  renderCalendarDayCell(dayNumber, dateStr, isOtherMonth) {
    const todayStr = this.formatDateStr(new Date());
    const isToday = dateStr === todayStr;
    const events = this.getEventsForDate(dateStr);
    const notes = this.getNotesForDate(dateStr);
    const weekInfo = this.getWeekByDate(dateStr);

    const hasHoliday = events.some(e => e.type === 'holiday');

    return `
      <div class="calendar-day-cell ${isToday ? 'today-cell' : ''} ${isOtherMonth ? 'other-month' : ''}" 
           style="min-height: 105px; padding: 6px 8px; background: ${isToday ? 'var(--indigo-soft)' : (isOtherMonth ? 'var(--bg-secondary)' : 'var(--bg-card)')}; opacity: ${isOtherMonth ? '0.55' : '1'}; cursor: pointer; display: flex; flex-direction: column; justify-content: space-between; transition: all 0.15s;"
           onclick="CalendarModule.openDayActionModal('${dateStr}')">
        
        <div>
          <!-- 頂部日期數字與週次/釘選徽章 -->
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
            <span style="font-size: 0.95rem; font-weight: bold; color: ${isToday ? 'var(--indigo)' : (hasHoliday ? 'var(--vermilion)' : 'var(--color-espresso)')};">
              ${dayNumber}
              ${isToday ? '<span class="badge badge-success" style="font-size: 0.65rem; padding: 1px 4px; margin-left: 2px;">今天</span>' : ''}
            </span>
            ${weekInfo ? `<span class="calendar-week-badge" style="font-size: 0.7rem; color: var(--text-muted); background: var(--bg-secondary); padding: 1px 4px; border-radius: 4px;">W${weekInfo.weekIndex}</span>` : ''}
          </div>

          <!-- 事件標籤列表 -->
          <div style="display: flex; flex-direction: column; gap: 3px; max-height: 65px; overflow-y: hidden;">
            ${events.map(e => {
              const meta = this.EVENT_TYPES[e.type] || this.EVENT_TYPES.school_event;
              return `
                <div class="calendar-event-pill" 
                     style="font-size: 0.75rem; padding: 2px 5px; border-radius: 4px; background: ${meta.bg}; color: ${meta.color}; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-left: 3px solid ${meta.color};"
                     title="${e.title} (${meta.label})${this.isRepeating(e) ? ' ' + this.describeRepeat({ ...e, startDate: e.seriesStartDate || e.startDate }) : ''}">
                  ${e.pinned ? '' : ''}${e.title}
                </div>
              `;
            }).join('')}

            <!-- 課堂備忘貼條 -->
            ${notes.map(n => `
              <div class="note-chip" style="font-size: 0.72rem; padding: 1px 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; gap: 3px;">
                <span>${n.done ? '✅' : '📝'}</span> <span>${n.content}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <div style="font-size: 0.68rem; color: var(--text-muted); text-align: right;">
          ${notes.length > 0 ? `<span>${notes.length}條備忘</span>` : ''}
        </div>
      </div>
    `;
  },

  // 渲染學期 1~21 週清單視圖 (List View)
  renderListViewHtml() {
    const weeks = this.getWeekList();
    const config = this.config || StorageManager.getDefaultSemesterConfig();

    let html = `
      <div class="card" style="padding: 18px; background: var(--bg-card); border-radius: 12px; border: 1px solid var(--border-color); box-shadow: var(--shadow-sm);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; flex-wrap: wrap; gap: 10px;">
          <h3 style="margin: 0; font-size: 1.25rem; color: var(--color-espresso);">
            ${config.semesterName} 全學期週次與重要行事一覽表
          </h3>
          <span style="font-size: 0.85rem; color: var(--text-muted);">共 ${weeks.length} 週</span>
        </div>

        <div style="display: flex; flex-direction: column; gap: 10px;">
    `;

    weeks.forEach(w => {
      const isCur = w.isCurrent;
      const events = w.events || [];
      const hasHoliday = events.some(e => e.type === 'holiday');
      const hasExam = events.some(e => e.type === 'exam');

      html += `
        <div class="card" style="padding: 14px 18px; border-left: 6px solid ${isCur ? 'var(--indigo)' : (hasExam ? 'var(--ochre)' : (hasHoliday ? 'var(--vermilion)' : 'var(--border-color)'))}; background: ${isCur ? 'var(--indigo-soft)' : 'var(--bg-card)'}; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;">
          <div style="flex: 1; min-width: 250px;">
            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 6px;">
              <span style="font-size: 1.15rem; font-weight: bold; color: var(--color-espresso);">
                第 ${w.weekIndex} 週
              </span>
              <span style="font-size: 0.85rem; color: var(--text-muted); background: var(--bg-secondary); padding: 2px 8px; border-radius: 12px;">
                ${w.startDate} (週一) ～ ${w.endDate} (週日)
              </span>
              ${isCur ? '<span class="badge badge-success">本週進行中</span>' : ''}
            </div>

            <!-- 當週事件清單 -->
            <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px;">
              ${events.length === 0 ? `
                <span style="font-size: 0.85rem; color: var(--text-muted);">正常教學週，無特殊放假或考試</span>
              ` : events.map(e => {
                const meta = this.EVENT_TYPES[e.type] || this.EVENT_TYPES.school_event;
                return `
                  <span class="btn-chip" style="background: ${meta.bg}; color: ${meta.color}; font-size: 0.82rem; font-weight: bold; border: 1px solid ${meta.color}; padding: 3px 10px;">
                    ${e.pinned ? '' : ''}${e.title} (${e.startDate === e.endDate ? e.startDate.slice(5) : `${e.startDate.slice(5)}~${e.endDate.slice(5)}`})
                  </span>
                `;
              }).join('')}
            </div>
          </div>

          <div style="display: flex; gap: 8px;">
            <button class="btn btn-sm btn-primary" onclick="CalendarModule.jumpToTimetableWeek(${w.weekIndex})" title="前往個人課表檢視並設定第 ${w.weekIndex} 週調代課">
              檢視此週課表
            </button>
            <button class="btn btn-sm btn-outline" onclick="CalendarModule.openEventModal(null, '${w.startDate}')" title="在第 ${w.weekIndex} 週新增行事曆事件">
              加事件
            </button>
          </div>
        </div>
      `;
    });

    html += `
        </div>
      </div>
    `;

    return html;
  },

  // 跳轉至個人課表的指定週次
  jumpToTimetableWeek(weekIndex) {
    if (typeof TimetableModule !== 'undefined') {
      TimetableModule.currentViewingWeek = weekIndex;
      App.switchTab('timetable');
      TimetableModule.renderGrid();
    }
  },

  // -------------------------------------------------------------
  // 5. 各項彈窗互動 (Event CRUD, Notes, Semester Setup, Sharing)
  // -------------------------------------------------------------

  // 點擊日期格子跳出的快捷動作選單
  openDayActionModal(dateStr) {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    const events = this.getEventsForDate(dateStr);
    const notes = this.getNotesForDate(dateStr);
    const weekInfo = this.getWeekByDate(dateStr);
    const dayOfWeek = new Date(dateStr).getDay();
    const dayNames = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

    modalTitle.innerHTML = `日程管理：${dateStr} (${dayNames[dayOfWeek]}) ${weekInfo ? `· 第 ${weekInfo.weekIndex} 週` : ''}`;

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 16px; font-size: 0.95rem; color: var(--text-main);">
        
        <!-- 當日重要行事曆事件 -->
        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <h4 style="margin: 0; color: var(--color-espresso); font-weight: bold;">當日重大日程事件 (${events.length})</h4>
            <button class="btn btn-sm btn-primary" onclick="CalendarModule.openEventModal(null, '${dateStr}')">新增事件</button>
          </div>
          ${events.length === 0 ? `
            <div style="padding: 10px; background: var(--bg-secondary); border-radius: 6px; color: var(--text-muted); font-size: 0.88rem;">今日尚無特殊重大事件</div>
          ` : `
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${events.map(e => {
                const meta = this.EVENT_TYPES[e.type] || this.EVENT_TYPES.school_event;
                return `
                  <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border-radius: 6px; background: ${meta.bg}; border-left: 4px solid ${meta.color};">
                    <div>
                      <div style="font-weight: bold; color: ${meta.color};">${e.pinned ? '' : ''}${escapeHtmlText(e.title)}</div>
                      <div style="font-size: 0.8rem; color: var(--text-muted); margin-top: 2px;">
                        類別：${meta.label} | 期間：${e.startDate} ~ ${e.endDate || e.startDate} ${e.note ? `| 備註：${escapeHtmlText(e.note)}` : ''}
                      </div>
                      ${this.isRepeating(e) ? `<div style="font-size: 0.8rem; color: var(--ink-2); margin-top: 2px;"><i class="fa-solid fa-repeat"></i> ${this.describeRepeat({ ...e, startDate: e.seriesStartDate || e.startDate })}</div>` : ''}
                    </div>
                    <div style="display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end;">
                      <button class="btn btn-sm btn-outline" onclick="CalendarModule.openEventModal('${e.id}')">編輯</button>
                      ${this.isRepeating(e) ? `<button class="btn btn-sm btn-outline-danger" onclick="CalendarModule.deleteOccurrence('${e.id}', '${e.startDate}')">刪這次</button>` : ''}
                      <button class="btn btn-sm btn-outline-danger" onclick="CalendarModule.deleteEvent('${e.id}')">${this.isRepeating(e) ? '刪全部' : '刪除'}</button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>

        <!-- 當日課堂器材與交代備忘錄 -->
        <div style="border-top: 1px solid var(--border-color); padding-top: 12px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <h4 style="margin: 0; color: var(--color-espresso); font-weight: bold;">課堂交代與器材備忘錄 (${notes.length})</h4>
          </div>
          
          <div style="display: flex; gap: 8px; margin-bottom: 10px;">
            <input type="text" id="quickNoteContentInput" class="form-control flex-1" placeholder="輸入備忘（例如：帶雷雕材料包、收回條）...">
            <select id="quickNotePeriodSelect" class="form-select" style="width: 100px;">
              <option value="">(全天)</option>
              ${TimetableModule.data.periods.map(p => `<option value="${p.period}">${escapeHtmlText(TimetableModule.periodLabel(p.period))}</option>`).join('')}
            </select>
            <button class="btn btn-secondary" onclick="CalendarModule.addQuickNoteFromModal('${dateStr}')">新增備忘</button>
          </div>

          ${notes.length === 0 ? `
            <div style="padding: 10px; background: var(--bg-secondary); border-radius: 6px; color: var(--text-muted); font-size: 0.88rem;">今日尚無備忘事項</div>
          ` : `
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${notes.map(n => `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 10px; border-radius: 6px; background: ${n.done ? 'var(--bg-secondary)' : 'var(--paper)'}; border: 1px solid var(--border-color);">
                  <div style="display: flex; align-items: center; gap: 8px; flex: 1;">
                    <input type="checkbox" ${n.done ? 'checked' : ''} onchange="CalendarModule.toggleNoteDone('${n.id}'); CalendarModule.openDayActionModal('${dateStr}');">
                    <span style="font-size: 0.92rem; ${n.done ? 'text-decoration: line-through; color: var(--text-muted);' : 'color: var(--color-espresso); font-weight: 600;'}">
                      ${n.period ? `[${escapeHtmlText(TimetableModule.periodLabel(n.period))}] ` : ''}${escapeHtmlText(n.content)}
                    </span>
                  </div>
                  <button class="btn btn-sm btn-outline-danger" style="padding: 2px 6px; font-size: 0.75rem;" onclick="CalendarModule.deleteNote('${n.id}'); CalendarModule.openDayActionModal('${dateStr}');">
                    <i class="fa-solid fa-trash"></i>
                  </button>
                </div>
              `).join('')}
            </div>
          `}
        </div>

        ${weekInfo && dayOfWeek >= 1 && dayOfWeek <= 5 ? `
          <!-- 快捷跳轉當日課表 -->
          <div style="border-top: 1px solid var(--border-color); padding-top: 12px; text-align: center;">
            <button class="btn btn-accent btn-block" onclick="CalendarModule.jumpToTimetableWeek(${weekInfo.weekIndex}); document.getElementById('modalBackdrop').classList.add('hidden');">
              前往【個人課表】檢視 第 ${weekInfo.weekIndex} 週課表安排
            </button>
          </div>
        ` : ''}

      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '關閉視窗';
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => { backdrop.classList.add('hidden'); };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;
    confirmBtn.onclick = closeModal;
  },

  addQuickNoteFromModal(dateStr) {
    const input = document.getElementById('quickNoteContentInput');
    const periodSelect = document.getElementById('quickNotePeriodSelect');
    if (!input || !input.value.trim()) return alert('請輸入備忘內容！');

    const period = periodSelect.value ? parseInt(periodSelect.value, 10) : null;
    const activeClass = StorageManager.getActiveClassName();

    this.addNote({
      date: dateStr,
      period: period,
      className: activeClass,
      content: input.value.trim(),
      isImportant: true
    });

    this.openDayActionModal(dateStr);
  },

  // 開啟 新增 / 編輯 行事曆事件彈窗
  openEventModal(eventId = null, defaultDate = null) {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    let targetEvent = this.events.find(e => e.id === eventId);
    const isEdit = !!targetEvent;

    const initialStartDate = targetEvent ? targetEvent.startDate : (defaultDate || this.formatDateStr(new Date()));
    const initialEndDate = targetEvent ? (targetEvent.endDate || targetEvent.startDate) : initialStartDate;
    const initialType = targetEvent ? targetEvent.type : 'school_event';
    const initialTitle = targetEvent ? targetEvent.title : '';
    const initialNote = targetEvent ? (targetEvent.note || '') : '';
    const initialPinned = targetEvent ? !!targetEvent.pinned : true;
    const initialAffectsClass = targetEvent ? !!targetEvent.affectsClass : false;
    const initialRepeat = this.isRepeating(targetEvent) ? targetEvent.repeat : { freq: '', until: '', skipHoliday: true };
    const skippedCount = this.isRepeating(targetEvent) ? (targetEvent.skipDates || []).length : 0;

    modalTitle.textContent = isEdit ? `編輯行事曆事件` : `新增行事曆事件`;

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 14px; font-size: 0.95rem;">
        <div>
          <label style="font-weight: bold; display: block; margin-bottom: 4px;">事件名稱：</label>
          <input type="text" id="eventTitleInput" class="form-control" value="${escapeHtmlText(initialTitle)}" placeholder="例如：第一次段考、中秋節放假、校慶運動會" style="width: 100%;">
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px;">
          <div>
            <label style="font-weight: bold; display: block; margin-bottom: 4px;">開始日期：</label>
            <input type="date" id="eventStartDateInput" class="form-control" value="${initialStartDate}">
          </div>
          <div>
            <label style="font-weight: bold; display: block; margin-bottom: 4px;">結束日期 (連續多天填最後一天)：</label>
            <input type="date" id="eventEndDateInput" class="form-control" value="${initialEndDate}">
          </div>
        </div>

        <div>
          <label for="eventRepeatSelect" style="font-weight: bold; display: block; margin-bottom: 4px;">重複：</label>
          <select id="eventRepeatSelect" class="form-select" style="width: 100%;">
            <option value="">不重複</option>
            ${Object.entries(this.REPEAT_TYPES).map(([k, t]) => `<option value="${k}" ${initialRepeat.freq === k ? 'selected' : ''}>${t.label}</option>`).join('')}
          </select>
          <div id="eventRepeatOptions" class="hidden" style="background: var(--bg-secondary); padding: 10px 14px; border-radius: 8px; margin-top: 8px; display: flex; flex-direction: column; gap: 8px;">
            <div>
              <label for="eventRepeatUntilInput" style="display: block; margin-bottom: 4px;">重複到哪一天（留空＝一直重複）：</label>
              <input type="date" id="eventRepeatUntilInput" class="form-control" value="${initialRepeat.until || ''}">
            </div>
            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
              <input type="checkbox" id="eventSkipHolidayInput" ${initialRepeat.skipHoliday ? 'checked' : ''}>
              <span>遇到放假停課日就跳過那一次</span>
            </label>
            ${skippedCount ? `
              <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                <input type="checkbox" id="eventRestoreSkippedInput">
                <span>恢復之前單獨刪掉的 ${skippedCount} 次（${targetEvent.skipDates.join('、')}）</span>
              </label>
            ` : ''}
            <div id="eventRepeatSummary" style="font-size: 0.85rem; color: var(--ink-2);" aria-live="polite"></div>
          </div>
        </div>

        <div>
          <label style="font-weight: bold; display: block; margin-bottom: 4px;">事件類別：</label>
          <select id="eventTypeSelect" class="form-select" style="width: 100%;">
            <option value="holiday" ${initialType === 'holiday' ? 'selected' : ''}>放假停課 (課表當日標註停課，進度不計堂數)</option>
            <option value="exam" ${initialType === 'exam' ? 'selected' : ''}>段考/模擬考週 (各科課程進度里程碑分水嶺)</option>
            <option value="school_event" ${initialType === 'school_event' ? 'selected' : ''}>全校重大活動 (校慶、運動會、休業式)</option>
            <option value="special_activity" ${initialType === 'special_activity' ? 'selected' : ''}>年級/特殊作息 (生涯講座、週會、公假演習)</option>
            <option value="makeup_day" ${initialType === 'makeup_day' ? 'selected' : ''}>補班補課日 (可指定比照星期幾之課表上課)</option>
          </select>
        </div>

        <div style="background: var(--bg-secondary); padding: 10px 14px; border-radius: 8px; display: flex; flex-direction: column; gap: 8px;">
          <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
            <input type="checkbox" id="eventPinnedInput" ${initialPinned ? 'checked' : ''}>
            <span style="font-weight: bold; color: var(--color-espresso);">釘選至今日儀表板（倒數天數與考前剩餘堂數）</span>
          </label>
          <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
            <input type="checkbox" id="eventAffectsClassInput" ${initialAffectsClass ? 'checked' : ''}>
            <span>影響正常課堂（課表當日標示特殊作息通知）</span>
          </label>
          <div id="eventAffectsClassHint" class="hidden" style="font-size: 0.82rem; color: var(--ink-2);">
            勾選後，每一次活動當天的課都不算進「剩餘堂數」。只佔一兩節的定期活動請不要勾。
          </div>
        </div>

        <div>
          <label style="font-weight: bold; display: block; margin-bottom: 4px;">備忘與說明 (選填)：</label>
          <textarea id="eventNoteInput" class="form-control" rows="2" placeholder="備註細節，如：第3~4節全體集合至活動中心...">${escapeHtmlText(initialNote)}</textarea>
        </div>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = isEdit ? '儲存修改' : '確認新增';
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => { backdrop.classList.add('hidden'); };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;

    const byId = (id) => document.getElementById(id);
    const readRepeat = () => {
      const freq = byId('eventRepeatSelect').value;
      return freq ? { freq, until: byId('eventRepeatUntilInput').value, skipHoliday: byId('eventSkipHolidayInput').checked } : null;
    };

    // 重複設定的顯示與白話摘要
    const refreshRepeat = () => {
      const repeat = readRepeat();
      byId('eventRepeatOptions').classList.toggle('hidden', !repeat);
      byId('eventRepeatOptions').style.display = repeat ? 'flex' : 'none';
      byId('eventAffectsClassHint').classList.toggle('hidden', !repeat);
      const startDate = byId('eventStartDateInput').value;
      if (!repeat || !startDate) { byId('eventRepeatSummary').textContent = ''; return; }
      const draft = {
        id: eventId, startDate, endDate: byId('eventEndDateInput').value || startDate, repeat,
        skipDates: isEdit && !byId('eventRestoreSkippedInput')?.checked ? (targetEvent.skipDates || []) : []
      };
      const count = repeat.until && repeat.until >= startDate
        ? this.getOccurrenceStarts(draft, startDate, repeat.until).length : null;
      byId('eventRepeatSummary').textContent = `${this.describeRepeat(draft)}${count !== null ? `，共 ${count} 次` : ''}${isEdit ? '。儲存後會改到每一次。' : ''}`;
    };

    let pinnedTouched = isEdit;
    byId('eventPinnedInput').addEventListener('change', () => { pinnedTouched = true; });
    byId('eventRepeatSelect').addEventListener('change', () => {
      const freq = byId('eventRepeatSelect').value;
      const untilInput = byId('eventRepeatUntilInput');
      // 每週、每月的活動預設到學期結束；每年的預設一直重複
      const semesterEnd = (this.config || StorageManager.getDefaultSemesterConfig()).endDate;
      if (freq === 'yearly') {
        if (untilInput.value === semesterEnd) untilInput.value = '';
      } else if (freq && !untilInput.value && semesterEnd > byId('eventStartDateInput').value) {
        untilInput.value = semesterEnd;
      }
      // 每週、每月都有的活動預設不釘選，免得把段考擠出首頁
      if (!pinnedTouched) byId('eventPinnedInput').checked = !freq || freq === 'yearly';
      refreshRepeat();
    });
    ['eventStartDateInput', 'eventEndDateInput', 'eventRepeatUntilInput', 'eventSkipHolidayInput', 'eventRestoreSkippedInput'].forEach(id => {
      byId(id)?.addEventListener('change', refreshRepeat);
    });
    refreshRepeat();

    confirmBtn.onclick = () => {
      const title = document.getElementById('eventTitleInput').value.trim();
      const startDate = document.getElementById('eventStartDateInput').value;
      const endDate = document.getElementById('eventEndDateInput').value || startDate;
      const type = document.getElementById('eventTypeSelect').value;
      const pinned = document.getElementById('eventPinnedInput').checked;
      const affectsClass = document.getElementById('eventAffectsClassInput').checked || (type === 'holiday');
      const note = document.getElementById('eventNoteInput').value.trim();

      if (!title) return alert('請填寫事件名稱！');
      if (!startDate) return alert('請選擇開始日期！');
      if (endDate < startDate) return alert('結束日期不能早於開始日期！');

      const repeat = readRepeat();
      if (repeat) {
        const days = this.dayNumber(endDate) - this.dayNumber(startDate) + 1;
        const rule = this.REPEAT_TYPES[repeat.freq];
        if (repeat.until && repeat.until < startDate) return alert('「重複到哪一天」不能早於開始日期！');
        if (days > rule.maxDays) return alert(`這個活動一次就有 ${days} 天，比「${rule.label}」的間隔還長，會自己疊在一起。\n\n請檢查結束日期：這裡要填「一次活動」的最後一天，整個系列的最後一天請填在「重複到哪一天」。`);
      }
      const skipDates = repeat && isEdit && !byId('eventRestoreSkippedInput')?.checked ? (targetEvent.skipDates || []) : [];

      if (isEdit) {
        // 範例活動改過日期，就不再是範例
        const moved = startDate !== targetEvent.startDate || endDate !== (targetEvent.endDate || targetEvent.startDate);
        targetEvent.title = (moved && this.withoutSampleMark(title)) || title;
        targetEvent.startDate = startDate;
        targetEvent.endDate = endDate;
        targetEvent.type = type;
        targetEvent.pinned = pinned;
        targetEvent.affectsClass = affectsClass;
        targetEvent.note = note;
        delete targetEvent.repeat;
        delete targetEvent.skipDates;
        if (repeat) targetEvent.repeat = repeat;
        if (skipDates.length) targetEvent.skipDates = skipDates;
      } else {
        this.events.push({
          id: 'evt_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          title: title,
          startDate: startDate,
          endDate: endDate,
          type: type,
          pinned: pinned,
          affectsClass: affectsClass,
          note: note,
          ...(repeat ? { repeat } : {})
        });
      }

      this.saveEvents();
      closeModal();
      this.render();
      App.toast(`已${isEdit ? '更新' : '新增'}行事曆事件【${isEdit ? targetEvent.title : title}】。`);
    };
  },

  deleteEvent(eventId) {
    const evt = this.events.find(e => e.id === eventId);
    if (!evt) return;
    const question = this.isRepeating(evt)
      ? `【${evt.title}】是重複活動（${this.describeRepeat(evt)}）。\n\n確定要把每一次都刪掉嗎？\n（只想刪其中一次，請按「取消」，再按那一天的「刪這次」。）`
      : `確定要刪除行事曆事件【${evt.title}】嗎？`;
    if (confirm(question)) {
      this.events = this.events.filter(e => e.id !== eventId);
      this.saveEvents();
      this.render();
      const backdrop = document.getElementById('modalBackdrop');
      if (backdrop) backdrop.classList.add('hidden');
    }
  },

  // 開啟 學期起訖與週次設定彈窗
  openSemesterSetupModal() {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    const config = this.config || StorageManager.getDefaultSemesterConfig();

    modalTitle.textContent = `設定學期時間軸與起訖日`;

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 14px; font-size: 0.95rem;">
        <div style="padding: 10px 14px; border-radius: 8px; background: var(--indigo-soft); color: var(--indigo); font-size: 0.88rem;">
          系統將依據開學日與休業式，自動計算出「第 1 週 至 第 21 週」每週一至週五的精準日期區間，並與課表及課程進度完全串接！
        </div>

        <div>
          <label for="setupSchoolNameInput" style="font-weight: bold; display: block; margin-bottom: 4px;">學校名稱（可以改成您的校名）：</label>
          <input type="text" id="setupSchoolNameInput" class="form-control" value="${escapeHtmlText(config.schoolName || '我的學校')}" placeholder="請填您的校名">
        </div>

        <div>
          <label style="font-weight: bold; display: block; margin-bottom: 4px;">學期名稱：</label>
          <input type="text" id="setupSemesterNameInput" class="form-control" value="${escapeHtmlText(config.semesterName || '115學年度第1學期')}">
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div>
            <label style="font-weight: bold; display: block; margin-bottom: 4px;">開學第一天 (Start Date)：</label>
            <input type="date" id="setupStartDateInput" class="form-control" value="${config.startDate || '2026-08-31'}">
          </div>
          <div>
            <label style="font-weight: bold; display: block; margin-bottom: 4px;">休業式/結束日 (End Date)：</label>
            <input type="date" id="setupEndDateInput" class="form-control" value="${config.endDate || '2027-01-20'}">
          </div>
        </div>

        <div>
          <label style="font-weight: bold; display: block; margin-bottom: 4px;">預計總週數 (預設 21 週)：</label>
          <input type="number" id="setupTotalWeeksInput" class="form-control" min="15" max="25" value="${config.totalWeeks || 21}">
        </div>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '儲存學期時間軸';
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => { backdrop.classList.add('hidden'); };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;

    confirmBtn.onclick = () => {
      const schoolName = document.getElementById('setupSchoolNameInput').value.trim();
      const semesterName = document.getElementById('setupSemesterNameInput').value.trim();
      const startDate = document.getElementById('setupStartDateInput').value;
      const endDate = document.getElementById('setupEndDateInput').value;
      const totalWeeks = parseInt(document.getElementById('setupTotalWeeksInput').value, 10) || 21;

      if (!startDate || !endDate) return alert('請完整選擇開學日與休業式日期！');
      if (endDate <= startDate) return alert('休業式日期必須晚於開學日！');

      this.config = {
        schoolName: schoolName,
        semesterName: semesterName,
        startDate: startDate,
        endDate: endDate,
        totalWeeks: totalWeeks
      };

      this.saveConfig();
      closeModal();
      this.render();
      App.toast(`已更新【${semesterName}】時間軸設定。`);
    };
  },

  // 開啟 行事曆範本套用與分享包匯出彈窗 (靈感 7)
  openSharePackageModal() {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `行事曆範本與分享包`;

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 16px; font-size: 0.95rem; line-height: 1.6;">
        <div style="padding: 12px 16px; border-radius: 8px; background: linear-gradient(135deg, var(--paper) 0%, var(--paper-2) 100%); border: 2px solid var(--color-amber);">
          <h4 style="margin: 0 0 6px 0; color: var(--color-espresso); font-weight: bold;"><i class="fa-solid fa-cloud-arrow-down"></i> 套用 115-1 學期行事曆範本</h4>
          <p style="margin: 0; font-size: 0.88rem; color: var(--text-main);">
            包含開學、中秋連假、教師節、國慶連假、光復節、行憲紀念日、3次段考評量週、校慶運動會、生涯講座、元旦連假與休業式。段考、校慶等日期是範例，套用後請照您學校的行事曆修改。
          </p>
          <button class="btn btn-accent" style="margin-top: 10px;" onclick="CalendarModule.applyCalendarTemplate()">
            立即載入 115-1 學期行事曆範本
          </button>
        </div>

        <div style="border-top: 1px solid var(--border-color); padding-top: 12px;">
          <h4 style="margin: 0 0 6px 0; color: var(--color-espresso); font-weight: bold;"><i class="fa-solid fa-share-from-square"></i> 給行政老師：匯出行事曆分享包給全校同仁</h4>
          <p style="margin: 0; font-size: 0.85rem; color: var(--text-muted);">
            將目前您編修完成的學期設定與所有行事曆事件打包成 <code>.json</code> 分享檔，其他老師一鍵匯入即可全校作息進度完全同步！
          </p>
          <button class="btn btn-secondary" style="margin-top: 10px;" onclick="CalendarModule.exportSharePackage()">
            匯出學期行事曆分享包 (.json)
          </button>
        </div>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '關閉視窗';
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => { backdrop.classList.add('hidden'); };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;
    confirmBtn.onclick = closeModal;
  },

  // 用站內視窗問老師。按確定執行 onConfirm，按取消執行 onCancel（沒給就只關閉）；onConfirm 為 null 時只是說明
  // 視窗已經開著時會換掉裡面的內容
  openAskModal({ title, html, confirmText = '確定', cancelText = '取消', onConfirm = null, onCancel = null }) {
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const close = () => backdrop.classList.add('hidden');

    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = `<div class="ask-modal">${html}</div>`;
    confirmBtn.className = 'btn btn-primary';
    confirmBtn.disabled = false;
    confirmBtn.textContent = onConfirm ? confirmText : '知道了';
    confirmBtn.onclick = () => { if (!onConfirm || onConfirm() !== false) close(); };
    cancelBtn.classList.toggle('hidden', !onConfirm);
    cancelBtn.textContent = cancelText;
    cancelBtn.onclick = () => (onCancel || close)();
    document.getElementById('modalCloseBtn').onclick = close;
    backdrop.classList.remove('hidden');
  },

  // 按「復原」時：lines 是套用之後又改的東西，復原會讓它們不見，先問；沒有就直接復原
  async confirmUndo(lines, undo) {
    if (lines.length) {
      const answer = await App.askConfirm({
        title: '復原後，這些會不見',
        confirmText: '還是要復原',
        cancelText: '先不要復原',
        html: `<div class="ask-modal"><p>套用之後您又改了資料。復原會回到套用前的樣子，下面這 ${lines.length} 項會不見：</p>${this.askListHtml(lines, 12)}</div>`
      });
      if (answer !== 'confirm') return false; // 復原的提示會再出現一次
    }
    undo();
  },

  // 內容是不是一樣：不管欄位順序，沒填的欄位和空白、false 當成相同（重新讀取、自動整理不會被當成老師改過）
  sameContent(a, b) {
    const plain = (v) => {
      if (Array.isArray(v)) return v.length ? v.map(x => plain(x) ?? null) : undefined;
      if (v && typeof v === 'object') {
        const entries = Object.keys(v).sort().map(k => [k, plain(v[k])]).filter(([, x]) => x !== undefined);
        return entries.length ? Object.fromEntries(entries) : undefined;
      }
      return v === null || v === '' || v === false ? undefined : v;
    };
    return JSON.stringify(plain(a)) === JSON.stringify(plain(b));
  },

  // 依編號比對兩份清單（備忘、活動），回傳不同的 [{ before, after }]；新增的沒有 before，刪掉的沒有 after
  diffById(oldList, newList) {
    const index = (list) => {
      const map = new Map();
      list.forEach(x => {
        const base = x.id ? `id:${x.id}` : `${x.date || x.startDate}|${x.period || ''}|${x.title || x.content}`;
        let key = base;
        for (let n = 2; map.has(key); n++) key = `${base}#${n}`;
        map.set(key, x);
      });
      return map;
    };
    const [before, after] = [index(oldList), index(newList)];
    return [...new Set([...before.keys(), ...after.keys()])]
      .map(key => ({ before: before.get(key), after: after.get(key) }))
      .filter(d => !this.sameContent(d.before, d.after));
  },

  describeEventChanges(oldList, newList) {
    return this.diffById(oldList, newList).map(({ before, after }) => {
      const e = after || before;
      return `${!after ? '刪掉了活動' : before ? '改過的活動' : '新增的活動'}：${e.startDate || '沒有日期'} ${e.title || '（沒有名稱）'}`;
    });
  },

  // 清單太長時只列前幾筆
  askListHtml(items, max = 8) {
    const more = items.length - max;
    return `<ul>${items.slice(0, max).map(t => `<li>${escapeHtmlText(t)}</li>`).join('')}${more > 0 ? `<li>還有 ${more} 筆</li>` : ''}</ul>`;
  },

  // 學期設定和活動一起存好，最後才通知其他頁面更新一次
  // （分開存的話，存第一項時會重新讀到另一項的舊資料）
  saveCalendar(config, events) {
    this.config = config;
    this.events = events;
    StorageManager.set(StorageManager.KEYS.SEMESTER_CONFIG, this.config);
    this.saveEvents();
    this.render();
  },

  // 套用別人給的整份行事曆（分享包、學期範本）：先問要合併還是取代，套用後可以復原
  askApplyCalendar({ name, config, events, problems = [] }) {
    const same = (a, b) => (a.id && a.id === b.id) || (a.title === b.title && a.startDate === b.startDate);
    const text = (e) => [e.title, e.startDate, e.endDate || e.startDate, e.type, e.note || '', JSON.stringify(e.repeat || ''), JSON.stringify(e.skipDates || '')].join('|');
    const label = (e) => `${e.startDate} ${e.title}`;
    // 合併時，老師已經有自己的段考（或校慶、講座），就不放進同一類的範例；同一天已經有放假活動，也不再放一個
    const kinds = this.realKinds(this.events);
    const incoming = events.filter(p => this.isSample(p)
      ? !kinds.has(this.sampleKind(p))
      : !(p.type === 'holiday' && !this.events.some(e => same(p, e)) && this.events.some(e => e.type === 'holiday' && e.startDate === p.startDate)));
    const skipped = events.length - incoming.length;
    const samples = this.samplesReplacedBy(incoming).filter(e => !incoming.some(p => same(p, e)));
    const own = this.events.filter(e => !samples.includes(e) && !incoming.some(p => same(p, e)));
    const given = incoming.filter(e => this.isSample(e)).length;
    const changed = this.events.filter(e => incoming.some(p => same(p, e) && text(p) !== text(e)));
    const cur = this.config || {};
    const newConfig = ['semesterName', 'startDate', 'endDate', 'totalWeeks'].some(k => config[k] !== cur[k]);

    this.openAskModal({
      title: '套用行事曆',
      confirmText: '套用',
      html: `
        <p>「${escapeHtmlText(name)}」裡有 ${events.length} 個活動。</p>
        ${newConfig ? `<p>學期設定會改成：${escapeHtmlText(config.semesterName || '')}（${config.startDate} 到 ${config.endDate}，共 ${config.totalWeeks} 週）。</p>` : ''}
        ${changed.length ? `<p>您的這 ${changed.length} 個活動內容和它不同，會改成它的版本：</p>${this.askListHtml(changed.map(label), 5)}` : ''}
        ${own.length ? `
          <p>您另外有 ${own.length} 個它沒有的活動：</p>
          ${this.askListHtml(own.map(label), 5)}
          <label><input type="radio" name="applyCalendarMode" id="applyCalendarMerge" checked> 合併：這 ${own.length} 個留著</label>
          <label><input type="radio" name="applyCalendarMode" id="applyCalendarReplace"> 取代：這 ${own.length} 個會刪掉</label>` : ''}
        ${samples.length ? `<p>原本 ${samples.length} 個範例日期的活動會拿掉。</p>` : ''}
        ${skipped ? `<p>合併時，有 ${skipped} 個不會放進來，因為您已經有自己的段考、校慶或放假日。</p>` : ''}
        ${given ? `<p><b>其中 ${given} 個是範例日期</b>（名稱後面有寫），套用後請改成您學校的。</p>` : ''}
        ${problems.length ? `<p>下面 ${problems.length} 個活動的日期看不懂，不會放進來：</p>${this.askListHtml(problems)}` : ''}
      `,
      onConfirm: () => {
        const copy = () => JSON.parse(JSON.stringify({ config: this.config, events: this.events, badEvents: this.badEvents }));
        const before = copy();
        const replace = document.getElementById('applyCalendarReplace')?.checked;
        this.saveCalendar(config, replace ? events : [...incoming, ...own]);
        const applied = copy();
        App.undoToast(this, `已套用行事曆，現在共有 ${this.events.length} 個活動。`, {
          duration: 12000,
          onAction: () => this.confirmUndo([
            ...this.describeEventChanges([...applied.events, ...applied.badEvents], [...this.events, ...this.badEvents]),
            ...(this.sameContent(applied.config, this.config) ? [] : ['學期設定的修改'])
          ], () => {
            this.badEvents = before.badEvents;
            this.saveCalendar(before.config, before.events);
          })
        });
      }
    });
  },

  // 一鍵套用學期行事曆範本。範本沒有校名，老師原本填的校名要留著
  applyCalendarTemplate() {
    const config = StorageManager.getDefaultSemesterConfig();
    this.askApplyCalendar({
      name: '115-1 學期行事曆範本',
      config: { ...config, schoolName: this.config?.schoolName || config.schoolName },
      events: StorageManager.getDefaultCalendarEvents()
    });
  },

  // 讀取分享包的內容；不是分享包時回傳 null
  parseSharePackage(pkg) {
    if (!pkg || typeof pkg !== 'object' || !Array.isArray(pkg.events)) return null;
    const cur = this.config || StorageManager.getDefaultSemesterConfig();
    const given = pkg.config && typeof pkg.config === 'object' ? pkg.config : {};
    const startDate = this.normalizeDate(given.startDate);
    const endDate = this.normalizeDate(given.endDate);
    const usable = startDate && endDate > startDate;
    // 對方沒填校名、或還是預設的「我的學校」時，留著老師自己的校名
    const givenName = String(given.schoolName || '').trim();
    const schoolName = givenName && givenName !== StorageManager.getDefaultSemesterConfig().schoolName ? given.schoolName : cur.schoolName;
    const config = usable ? { ...cur, ...given, schoolName, startDate, endDate, totalWeeks: parseInt(given.totalWeeks, 10) || cur.totalWeeks || 21 } : cur;

    const events = [];
    const problems = [];
    pkg.events.forEach((e, i) => {
      const fixed = e && e.title && this.repairEvent(e, true);
      if (fixed) events.push({ ...fixed, id: fixed.id || `evt_${Date.now()}_p${i}` });
      else problems.push(`第 ${i + 1} 個「${(e && e.title) || '沒有名稱'}」：${(e && e.startDate) || '沒有日期'}`);
    });
    return { config, events, problems };
  },

  // 匯出分享包
  exportSharePackage() {
    const pkg = {
      version: '2.0',
      type: 'ACADEMIC_CALENDAR',
      exportDate: new Date().toISOString(),
      config: this.config,
      events: this.events
    };

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(pkg, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute("href", dataStr);
    const timestamp = StorageManager.getFormattedTimestamp();
    dlAnchor.setAttribute("download", `${timestamp}_學期行事曆分享包.json`);
    dlAnchor.click();
  },

  // 下載 Excel 匯入範本
  downloadSampleExcel() {
    const sampleRows = [
      {
        '事件名稱': '第一次段考' + StorageManager.SAMPLE_MARK,
        '開始日期 (YYYY-MM-DD)': '2026-10-20',
        '結束日期 (YYYY-MM-DD)': '2026-10-21',
        '事件類別 (放假/段考/活動/講座/補課)': '段考',
        '是否釘選首頁 (是/否)': '是',
        '備註': '全校段考'
      },
      {
        '事件名稱': '中秋節連假 (放假停課)',
        '開始日期 (YYYY-MM-DD)': '2026-09-25',
        '結束日期 (YYYY-MM-DD)': '2026-09-27',
        '事件類別 (放假/段考/活動/講座/補課)': '放假',
        '是否釘選首頁 (是/否)': '是',
        '備註': '連同週一教師節共放假 4 天'
      },
      {
        '事件名稱': '校慶運動會' + StorageManager.SAMPLE_MARK,
        '開始日期 (YYYY-MM-DD)': '2026-11-20',
        '結束日期 (YYYY-MM-DD)': '2026-11-21',
        '事件類別 (放假/段考/活動/講座/補課)': '活動',
        '是否釘選首頁 (是/否)': '是',
        '備註': '全校運動會'
      },
      {
        '事件名稱': '導師會報（定期活動範例）',
        '開始日期 (YYYY-MM-DD)': '2026-09-02',
        '結束日期 (YYYY-MM-DD)': '2026-09-02',
        '事件類別 (放假/段考/活動/講座/補課)': '活動',
        '是否釘選首頁 (是/否)': '否',
        '重複 (每週/每兩週/每月/每年，不重複留空)': '每兩週',
        '重複到 (YYYY-MM-DD，留空為一直重複)': '2027-01-20',
        '備註': '遇到放假停課日會自動跳過'
      }
    ];

    StorageManager.exportExcel(sampleRows, `行事曆匯入範本.xlsx`);
  },

  // 處理匯入檔案 (支援 .json 分享包 與 .xlsx / .csv)
  handleFileInput(inputEl) {
    const file = inputEl.files[0];
    if (!file) return;

    const fileName = file.name.toLowerCase();

    if (fileName.endsWith('.json')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        let pkg = null;
        try { pkg = JSON.parse(e.target.result); } catch (err) { console.error(err); }
        const parsed = this.parseSharePackage(pkg);
        if (!parsed || !parsed.events.length) {
          return this.openAskModal({
            title: '這個檔案不能匯入',
            html: `<p>「${escapeHtmlText(file.name)}」不是行事曆分享包，行事曆沒有更動。</p>${pkg && pkg.calendarEvents ? '<p>這看起來是全站備份檔，請到「系統設定與備份」還原。</p>' : ''}`
          });
        }
        this.askApplyCalendar({ name: file.name, ...parsed });
      };
      reader.readAsText(file);
    } else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls') || fileName.endsWith('.csv')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const arr = new Uint8Array(e.target.result);
          // raw：CSV 裡的 12/21 照原字讀，不要讓套件自己猜年份
          const workbook = XLSX.read(arr, { type: 'array', cellDates: true, raw: true });
          const sheet = workbook.Sheets[workbook.SheetNames[0]];
          this.importEventRows(file.name, XLSX.utils.sheet_to_json(sheet));
        } catch (err) {
          console.error(err);
          this.openAskModal({ title: '這個檔案不能匯入', html: `<p>「${escapeHtmlText(file.name)}」讀不出來，行事曆沒有更動。請確認是 Excel 檔，或用「下載 Excel 範本」重填一份。</p>` });
        }
      };
      reader.readAsArrayBuffer(file);
    }

    inputEl.value = '';
  },

  // 檢查 Excel 每一列，回傳 { events, problems }；problems 是看不懂的列（給老師看的說明）
  parseEventRows(rows) {
    const events = [];
    const problems = [];
    let skipped = 0; // 範本裡沒改過的示範列
    const sampleDates = StorageManager.getDefaultCalendarEvents().filter(e => this.isSample(e)).map(e => e.startDate);
    rows.forEach((r, i) => {
      let title = (r['事件名稱'] || r['名稱'] || r['title'] || r['事件'] || '').toString().trim();
      const start = r['開始日期 (YYYY-MM-DD)'] || r['開始日期'] || r['日期'] || r['startDate'] || '';
      const end = r['結束日期 (YYYY-MM-DD)'] || r['結束日期'] || r['endDate'] || '';
      const rawType = (r['事件類別 (放假/段考/活動/講座/補課)'] || r['事件類別'] || r['類別'] || r['type'] || '活動').toString();
      const pinned = (r['是否釘選首頁 (是/否)'] || r['釘選'] || '是').toString().includes('是');
      const note = r['備註'] || r['說明'] || r['note'] || '';
      const rawRepeat = (r['重複 (每週/每兩週/每月/每年，不重複留空)'] || r['重複'] || '').toString();
      const until = r['重複到 (YYYY-MM-DD，留空為一直重複)'] || r['重複到'] || '';
      if (!title && !start) return;

      const freq = /兩週|雙週|隔週/.test(rawRepeat) ? 'biweekly'
        : rawRepeat.includes('不') ? ''
        : /週|星期/.test(rawRepeat) ? 'weekly'
        : rawRepeat.includes('月') ? 'monthly'
        : rawRepeat.includes('年') ? 'yearly' : '';

      const startDate = this.normalizeDate(start);
      const endDate = end ? this.normalizeDate(end, startDate) : startDate;
      const untilDate = freq && until ? this.normalizeDate(until, startDate) : '';
      const show = (v) => v instanceof Date ? this.formatDateStr(v) : v;
      const problem = !title ? '沒有事件名稱'
        : !start ? '沒有開始日期'
        : !startDate ? `開始日期「${start}」看不懂`
        : !endDate ? `結束日期「${end}」看不懂`
        : endDate < startDate ? `結束日期「${show(end)}」比開始日期早`
        : freq && until && !untilDate ? `重複到「${until}」看不懂`
        : untilDate && untilDate < startDate ? `重複到「${show(until)}」比開始日期早` : '';
      if (problem) {
        // __rowNum__ 從 0 算起，加 1 就是 Excel 左邊的列號
        problems.push(`第 ${(r.__rowNum__ ?? i + 1) + 1} 列${title ? `「${title}」` : ''}：${problem}`);
        return;
      }

      if (this.isSample({ title })) {
        if (sampleDates.includes(startDate)) { skipped++; return; }
        title = this.withoutSampleMark(title); // 日期改過，只是名稱忘了改
      }

      let type = !(r['事件類別 (放假/段考/活動/講座/補課)'] || r['事件類別'] || r['類別'] || r['type']) && this.EXAM_NAME.test(title) ? 'exam' : 'school_event';
      if (rawType.includes('假') || rawType.includes('停課')) type = 'holiday';
      else if (rawType.includes('考') || rawType.includes('評量')) type = 'exam';
      else if (rawType.includes('講座') || rawType.includes('演練') || rawType.includes('作息')) type = 'special_activity';
      else if (rawType.includes('補')) type = 'makeup_day';

      events.push({
        id: `evt_${Date.now()}_${i}_${Math.floor(Math.random() * 10000)}`,
        title,
        startDate,
        endDate,
        type,
        pinned,
        affectsClass: type === 'holiday',
        note: note.toString().trim(),
        ...(freq ? { repeat: { freq, until: untilDate, skipHoliday: type !== 'holiday' } } : {})
      });
    });
    return { events, problems, skipped };
  },

  // 全部檢查完才加進行事曆；有看不懂的列就先列出來問
  importEventRows(name, rows) {
    const { events, problems, skipped } = this.parseEventRows(rows);
    const skipText = skipped ? `範本裡的 ${skipped} 列示範（範例日期）已略過。` : '';
    const add = () => {
      const samples = this.samplesReplacedBy(events);
      this.events = [...this.events.filter(e => !samples.includes(e)), ...events];
      this.saveEvents();
      this.render();
      const ids = events.map(e => e.id);
      const imported = () => JSON.parse(JSON.stringify(this.events.filter(e => ids.includes(e.id))));
      const applied = imported();
      App.undoToast(this, `已從【${name}】匯入 ${events.length} 個行事曆活動${samples.length ? `，並拿掉 ${samples.length} 個範例日期的活動` : ''}。${skipText}`, {
        duration: 12000,
        // 只拿掉這次匯入的活動，其他的不受影響；匯入的活動被改過才問（被刪掉的本來就要拿掉）
        onAction: () => {
          const now = imported();
          const changed = this.describeEventChanges(applied.filter(e => now.some(x => x.id === e.id)), now);
          return this.confirmUndo(changed, () => {
            this.events = [...this.events.filter(e => !ids.includes(e.id)), ...samples];
            this.saveEvents();
            this.render();
          });
        }
      });
    };
    if (events.length && !problems.length) return add();

    const hint = '<p>日期可以寫成 2026-12-22、2026/12/22、115/12/22 或 12/22。</p>';
    if (!events.length) {
      return this.openAskModal({
        title: '沒有匯入任何活動',
        html: problems.length
          ? `<p>下面這些列有問題，行事曆沒有更動：</p>${this.askListHtml(problems, 12)}${hint}`
          : skipText ? `<p>${skipText}檔案裡沒有您自己的活動，行事曆沒有更動。</p>`
          : '<p>檔案裡找不到「事件名稱」和「開始日期」的資料，行事曆沒有更動。可以用「下載 Excel 範本」照著填。</p>'
      });
    }
    this.openAskModal({
      title: '有幾列看不懂',
      confirmText: `只匯入其他 ${events.length} 個`,
      cancelText: '先不匯入',
      html: `<p>下面 ${problems.length} 列有問題，不會放進行事曆：</p>${this.askListHtml(problems, 12)}${hint}`,
      onConfirm: add
    });
  }
};
