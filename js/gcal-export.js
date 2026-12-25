/**
 * 匯出到 Google 行事曆（.ics 檔，Apple 行事曆與 Outlook 也能匯入）
 *
 * 單向、手動：下載檔案後由老師自己匯入，網站不會連線到 Google。
 * 課表以畫面上看到的為準：
 * - 放假停課日沒有課；請人代課的那一節不匯出；去代課、調課的那一節另外成一筆
 * - 每週固定的課是一筆「每週重複」，到學期結束為止
 */
const GoogleCalendarExport = {
  TZID: 'Asia/Taipei',
  WEEKDAY_CODES: ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'],
  IMPORT_URL: 'https://calendar.google.com/calendar/r/settings/export',
  CREATE_URL: 'https://calendar.google.com/calendar/r/settings/createcalendar',

  // ---------- 收集資料 ----------

  // 學期中從 fromStr 起，課表實際會出現的每一堂課；回傳 { regular, special, holidays, removed, badTimes }
  // badTimes：有課、但上下課時間看不懂而不能匯出的節次名稱
  collectLessons(fromStr) {
    const config = CalendarModule.config || StorageManager.getDefaultSemesterConfig();
    const data = TimetableModule.data || StorageManager.getDefaultTimetable();
    const overrides = TimetableModule.overrides || {};
    const regular = new Map(); // 「星期_節次」 -> { cell, period, dates, skipped }
    const special = [];        // 代課、調課、對調（只發生一次）
    const holidays = new Set();
    let removed = 0;

    const badTimes = new Set();
    const periods = (data.periods || []).map(p => ({ ...p, startTime: TimetableModule.normalizeTime(p.startTime), endTime: TimetableModule.normalizeTime(p.endTime) }));
    const first = CalendarModule.dayNumber(fromStr > config.startDate ? fromStr : config.startDate);
    const last = CalendarModule.dayNumber(config.endDate);

    for (let n = first; n <= last; n++) {
      const date = CalendarModule.dayNumberToStr(n);
      const day = new Date(n * 86400000).getUTCDay();
      if (day === 0 || day === 6) continue;
      const isHoliday = CalendarModule.isHolidayDate(date);

      periods.forEach(p => {
        const key = `${day}_${p.period}`;
        const base = TimetableModule.getBaseLesson(day, p.period);
        const override = overrides[`${date}_${p.period}`];
        const hasBase = !!base.className;
        if (!hasBase && !override) return;
        if (!p.startTime || !(p.endTime > p.startTime)) {
          badTimes.add(p.name);
          return;
        }

        if (hasBase && !regular.has(key)) regular.set(key, { key, cell: base, period: p, dates: [], skipped: [] });
        const skipBase = () => { if (hasBase) regular.get(key).skipped.push(date); };

        if (isHoliday) {
          if (hasBase) holidays.add(date);
          skipBase();
        } else if (override && override.adjustmentType) {
          skipBase();
          const lesson = TimetableModule.getLessonOn(date, p.period);
          if (lesson) special.push({ date, period: p, lesson });
          else if (override.adjustmentType === 'sub_other') removed++;
        } else if (hasBase) {
          regular.get(key).dates.push(date);
        }
      });
    }

    return { regular: [...regular.values()].filter(r => r.dates.length), special, holidays: [...holidays], removed, badTimes: [...badTimes] };
  },

  // 學期行事曆的活動；重複活動仍是一筆。from 為 null 表示全部
  collectEvents(fromStr) {
    return CalendarModule.events.map(e => {
      if (!e.startDate) return null;
      if (!CalendarModule.isRepeating(e)) {
        return !fromStr || (e.endDate || e.startDate) >= fromStr ? { event: e, start: e.startDate, skipped: [] } : null;
      }
      const from = fromStr || e.startDate;
      const horizon = e.repeat.until || CalendarModule.addDaysStr(from > e.startDate ? from : e.startDate, 366 * 3);
      const kept = CalendarModule.getOccurrenceStarts(e, from, horizon);
      if (!kept.length) return null;
      const all = CalendarModule.getOccurrenceStarts(e, from, horizon, { includeSkipped: true });
      return { event: e, start: kept[0], once: kept.length === 1 && !!e.repeat.until, skipped: all.filter(d => d > kept[0] && !kept.includes(d)) };
    }).filter(Boolean);
  },

  // ---------- 產生 .ics 內容 ----------

  escapeText(text) {
    return String(text ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
  },

  // 規格規定一行最多 75 個位元組，中文一個字 3 個位元組，要照位元組折行
  foldLine(line) {
    const encoder = new TextEncoder();
    const parts = [];
    let current = '';
    let size = 0;
    for (const ch of line) {
      const bytes = encoder.encode(ch).length;
      if (size + bytes > 73) {
        parts.push(current);
        current = '';
        size = 0;
      }
      current += ch;
      size += bytes;
    }
    parts.push(current);
    return parts.join('\r\n ');
  },

  compactDate(dateStr) {
    return dateStr.replace(/-/g, '');
  },

  localTime(dateStr, time) {
    const [h, m] = time.split(':');
    return `${this.compactDate(dateStr)}T${h.padStart(2, '0')}${m}00`;
  },

  buildLesson({ uid, date, period, summary, location, description, rule = [] }) {
    return [
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${this.stamp}`,
      `DTSTART;TZID=${this.TZID}:${this.localTime(date, period.startTime)}`,
      `DTEND;TZID=${this.TZID}:${this.localTime(date, period.endTime)}`,
      ...rule,
      `SUMMARY:${this.escapeText(summary)}`,
      ...(location ? [`LOCATION:${this.escapeText(location)}`] : []),
      ...(description ? [`DESCRIPTION:${this.escapeText(description)}`] : []),
      'END:VEVENT'
    ];
  },

  buildRegularLesson({ key, cell, period, dates, skipped }) {
    const day = Number(key.split('_')[0]);
    const lastDate = dates[dates.length - 1];
    const gaps = skipped.filter(d => d > dates[0] && d < lastDate);
    const rule = dates.length === 1 ? [] : [
      // UNTIL 要用 UTC：台灣時間當天 23:59:59 就是 UTC 的 15:59:59
      `RRULE:FREQ=WEEKLY;BYDAY=${this.WEEKDAY_CODES[day]};UNTIL=${this.compactDate(lastDate)}T155959Z`,
      ...gaps.map(d => `EXDATE;TZID=${this.TZID}:${this.localTime(d, period.startTime)}`)
    ];
    return this.buildLesson({
      uid: `lesson-${this.semesterId}-${key}@cozy-teacher`,
      date: dates[0], period, rule,
      summary: `${cell.className} ${cell.subject || ''}`.trim(),
      location: cell.location,
      description: period.name
    });
  },

  buildSpecialLesson({ date, period, lesson }) {
    const details = [
      period.name,
      lesson.type === 'sub_me' && lesson.substitute ? `幫 ${lesson.substitute} 代課` : '',
      lesson.note
    ].filter(Boolean);
    return this.buildLesson({
      uid: `lesson-${date}-${period.period}@cozy-teacher`,
      date, period,
      summary: `【${lesson.tag}】${lesson.className} ${lesson.subject}`.trim(),
      location: lesson.location,
      description: details.join('\n')
    });
  },

  buildCalendarEvent({ event, start, once, skipped }) {
    const span = CalendarModule.dayNumber(event.endDate || event.startDate) - CalendarModule.dayNumber(event.startDate);
    const meta = CalendarModule.EVENT_TYPES[event.type] || CalendarModule.EVENT_TYPES.school_event;
    const rule = [];
    if (CalendarModule.isRepeating(event) && !once) {
      const [, month, day] = event.startDate.split('-').map(Number);
      const { nth, weekday } = CalendarModule.getMonthlyWeekday(event.startDate);
      const code = this.WEEKDAY_CODES[weekday];
      const freq = {
        weekly: `FREQ=WEEKLY;BYDAY=${code}`,
        biweekly: `FREQ=WEEKLY;INTERVAL=2;BYDAY=${code}`,
        monthly: `FREQ=MONTHLY;BYMONTHDAY=${day}`,
        monthlyWeekday: `FREQ=MONTHLY;BYDAY=${nth}${code}`,
        yearly: `FREQ=YEARLY;BYMONTH=${month};BYMONTHDAY=${day}`
      }[event.repeat.freq];
      rule.push(`RRULE:${freq}${event.repeat.until ? `;UNTIL=${this.compactDate(event.repeat.until)}` : ''}`);
      skipped.forEach(d => rule.push(`EXDATE;VALUE=DATE:${this.compactDate(d)}`));
    }
    return [
      'BEGIN:VEVENT',
      `UID:${event.id}@cozy-teacher`,
      `DTSTAMP:${this.stamp}`,
      `DTSTART;VALUE=DATE:${this.compactDate(start)}`,
      // 整天活動的 DTEND 是「結束的隔天」
      `DTEND;VALUE=DATE:${this.compactDate(CalendarModule.addDaysStr(start, span + 1))}`,
      ...rule,
      `SUMMARY:${this.escapeText(event.title)}`,
      `DESCRIPTION:${this.escapeText([meta.label.replace(/^[^\u4e00-\u9fff]+/, ''), event.note].filter(Boolean).join('\n'))}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT'
    ];
  },

  buildIcs({ lessons, events }) {
    const config = CalendarModule.config || StorageManager.getDefaultSemesterConfig();
    this.stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    this.semesterId = this.compactDate(config.startDate);
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Cozy Teacher Hub//Teacher Calendar//ZH-TW',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:我的課表',
      `X-WR-TIMEZONE:${this.TZID}`,
      'BEGIN:VTIMEZONE',
      `TZID:${this.TZID}`,
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:+0800',
      'TZOFFSETTO:+0800',
      'TZNAME:CST',
      'END:STANDARD',
      'END:VTIMEZONE'
    ];
    if (lessons) {
      lessons.regular.forEach(l => lines.push(...this.buildRegularLesson(l)));
      lessons.special.forEach(l => lines.push(...this.buildSpecialLesson(l)));
    }
    (events || []).forEach(e => lines.push(...this.buildCalendarEvent(e)));
    lines.push('END:VCALENDAR');
    return lines.map(l => this.foldLine(l)).join('\r\n') + '\r\n';
  },

  // ---------- 視窗 ----------

  readChoice() {
    const all = document.getElementById('gcalRangeAll').checked;
    const today = StorageManager.localDateStr();
    const config = CalendarModule.config || StorageManager.getDefaultSemesterConfig();
    return {
      lessons: document.getElementById('gcalLessons').checked ? this.collectLessons(all ? config.startDate : today) : null,
      events: document.getElementById('gcalEvents').checked ? this.collectEvents(all ? null : today) : null
    };
  },

  isDemoTimetable() {
    const simplify = (grid) => JSON.stringify(Object.keys(grid || {}).sort().map(k => [k, grid[k].className || '', grid[k].subject || '']));
    return simplify(TimetableModule.data?.grid) === simplify(StorageManager.getDefaultTimetable().grid);
  },

  openModal() {
    const backdrop = document.getElementById('modalBackdrop');
    const body = document.getElementById('modalBody');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    if (!backdrop || !body) return;

    const config = CalendarModule.config || StorageManager.getDefaultSemesterConfig();
    document.getElementById('modalTitle').textContent = '匯出到 Google 行事曆';
    body.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 14px; font-size: 0.95rem; line-height: 1.6;">
        <p style="margin: 0;">先下載一個行事曆檔，再匯入 Google 行事曆，手機上就看得到。之後在這裡改課表，Google 那邊不會自動跟著變，要重新匯出一次。</p>
        <fieldset style="border: 1px solid var(--line); border-radius: 8px; padding: 10px 14px; margin: 0;">
          <legend style="font-weight: bold; padding: 0 6px;">要匯出什麼</legend>
          <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;"><input type="checkbox" id="gcalLessons" checked> 我的課表</label>
          <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;"><input type="checkbox" id="gcalEvents" checked> 學期行事曆（段考、放假、活動）</label>
        </fieldset>
        <fieldset style="border: 1px solid var(--line); border-radius: 8px; padding: 10px 14px; margin: 0;">
          <legend style="font-weight: bold; padding: 0 6px;">從什麼時候開始</legend>
          <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;"><input type="radio" name="gcalRange" id="gcalRangeToday" checked> 從今天起</label>
          <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;"><input type="radio" name="gcalRange" id="gcalRangeAll"> 整個學期（含已經過去的）</label>
        </fieldset>
        <div id="gcalSummary" style="background: var(--paper-2); border-radius: 8px; padding: 10px 14px;" aria-live="polite"></div>
      </div>
    `;

    const refresh = () => {
      const { lessons, events } = this.readChoice();
      const lines = [];
      if (lessons) {
        const total = lessons.regular.reduce((n, l) => n + l.dates.length, 0);
        if (total + lessons.special.length === 0) {
          lines.push(`課表：沒有課可以匯出。學期是 ${config.startDate} 到 ${config.endDate}，請檢查學期起訖日期和課表。`);
        } else {
          const extra = [
            lessons.special.length ? `代課、調課 ${lessons.special.length} 堂` : '',
            lessons.holidays.length ? `已跳過 ${lessons.holidays.length} 天放假日` : '',
            lessons.removed ? `已扣掉請人代課的 ${lessons.removed} 堂` : ''
          ].filter(Boolean);
          lines.push(`課表：每週 ${lessons.regular.length} 節，到 ${config.endDate} 為止共 ${total + lessons.special.length} 堂${extra.length ? `（${extra.join('，')}）` : ''}`);
          if (this.isDemoTimetable()) lines.push('提醒：目前的課表還是示範資料，不是您自己的課表。');
        }
      }
      if (lessons && lessons.badTimes.length) lines.push(`「${lessons.badTimes.join('、')}」的上課時間不完整，這${lessons.badTimes.length > 1 ? '幾' : '一'}節不會匯出。請先到課表的「更多」→「課表與常用設定」改好時間。`);
      if (events) {
        const repeating = events.filter(e => CalendarModule.isRepeating(e.event)).length;
        lines.push(`行事曆：${events.length} 個活動${repeating ? `，其中 ${repeating} 個會重複` : ''}`);
        const samples = events.filter(e => CalendarModule.isSample(e.event)).length;
        if (samples) lines.push(`提醒：有 ${samples} 個活動還是範例日期，不是您學校的，請先到行事曆改好再匯出。`);
        if (lessons && events.some(e => e.event.type === 'makeup_day')) lines.push('補課日只會匯出日期，不含當天要上的課。');
      }
      if (!lines.length) lines.push('請至少勾選一項。');
      document.getElementById('gcalSummary').innerHTML = lines.map(l => `<div>${escapeHtmlText(l)}</div>`).join('');
      confirmBtn.disabled = !((lessons && lessons.regular.length + lessons.special.length) || (events && events.length));
    };
    body.querySelectorAll('input').forEach(i => i.addEventListener('change', refresh));

    const close = () => backdrop.classList.add('hidden');
    document.getElementById('modalCloseBtn').onclick = close;
    cancelBtn.onclick = close;
    cancelBtn.textContent = '取消';
    confirmBtn.classList.remove('hidden');
    confirmBtn.className = 'btn btn-primary';
    confirmBtn.textContent = '下載行事曆檔';
    confirmBtn.onclick = () => {
      const fileName = `${StorageManager.getFormattedTimestamp()}_呢喃咖啡館_Google行事曆.ics`;
      try {
        StorageManager.downloadTextFile(this.buildIcs(this.readChoice()), fileName, 'text/calendar');
      } catch (err) {
        console.error(err);
        App.toast('行事曆檔沒有做成功，請重新整理網頁再試一次。', { type: 'warn', duration: 8000 });
        return;
      }
      this.showImportSteps(fileName);
    };
    refresh();
    backdrop.classList.remove('hidden');
  },

  showImportSteps(fileName) {
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    document.getElementById('modalTitle').textContent = '檔案已下載，接著匯入 Google 行事曆';
    document.getElementById('modalBody').innerHTML = `
      <div style="font-size: 0.95rem; line-height: 1.7;">
        <p style="margin: 0 0 8px;">檔案在「下載」資料夾：<b>${escapeHtmlText(fileName)}</b></p>
        <p style="margin: 0 0 8px;">請用<b>電腦</b>操作（手機 App 不能匯入）：</p>
        <ol style="margin: 0 0 12px 22px; padding: 0;">
          <li><a href="${this.CREATE_URL}" target="_blank" rel="noopener" style="color: var(--indigo);">建立一個新日曆</a>，名稱可以填「我的課表」。</li>
          <li>打開<a href="${this.IMPORT_URL}" target="_blank" rel="noopener" style="color: var(--indigo);">匯入頁面</a>，按「選取電腦中的檔案」，選剛下載的檔案。</li>
          <li>「新增至日曆」選剛才建立的「我的課表」，按「匯入」。</li>
        </ol>
        <p style="margin: 0 0 12px;">以前匯入過的話，請先刪掉當時為課表另外建立的日曆，再匯入這一份，不然會出現兩份。</p>
        <div style="background: var(--paper-2); border-radius: 8px; padding: 10px 14px;">
          <b>為什麼要另外建一個日曆？</b><br>
          以後課表有改，把「我的課表」整個刪掉再匯入新的就好，不會留下舊的課，也不會動到您原本的行程。
        </div>
      </div>
    `;
    cancelBtn.textContent = '關閉';
    confirmBtn.textContent = '開啟匯入頁面';
    confirmBtn.onclick = () => window.open(this.IMPORT_URL, '_blank', 'noopener');
  }
};
