/**
 * LocalStorage 本機資料持久化與資料庫管理員
 */
const StorageManager = {
  KEYS: {
    CLASSES: 'cozy_teacher_classes',
    ACTIVE_CLASS: 'cozy_teacher_active_class',
    SCHEDULE: 'cozy_teacher_schedule',
    GROUPS: 'cozy_teacher_groups',
    POINTS: 'cozy_teacher_points',
    HOMEWORK: 'cozy_teacher_homework',
    PROGRESS: 'cozy_teacher_progress',
    SEATING: 'cozy_teacher_seating',
    THEME: 'cozy_teacher_theme',
    TIMETABLE: 'cozy_teacher_timetable',
    SEMESTER_CONFIG: 'cozy_teacher_semester_config',
    CALENDAR_EVENTS: 'cozy_teacher_calendar_events',
    CALENDAR_NOTES: 'cozy_teacher_calendar_notes',
    POINTS_HISTORY: 'cozy_teacher_points_history',
    TIMETABLE_OVERRIDES: 'cozy_teacher_timetable_overrides',
    MINI_GAMES: 'cozy_teacher_mini_games',
    TASKS: 'cozy_teacher_tasks',                         // 首頁班務待辦事項
    UNASSIGNED_GROUPS: 'cozy_teacher_unassigned_groups', // 分組「未分配」暫存區
    TASK_CARDS: 'cozy_teacher_task_cards',               // 輪盤任務卡
    ATTENDANCE: 'cozy_teacher_attendance',               // 早自習點名（每班只留當天）
    ROSTER_REMOVED: 'cozy_teacher_roster_removed'        // 重新匯入後不在名單裡的學生（之後匯回來要沿用原編號）
  },

  // 全站備份要涵蓋的資料：備份檔欄位名稱 -> localStorage key
  // 新增功能若有新的儲存 key，請一併加在這裡，備份與還原就會自動包含
  BACKUP_FIELDS: {
    classes: 'cozy_teacher_classes',
    activeClass: 'cozy_teacher_active_class',
    schedule: 'cozy_teacher_schedule',
    groups: 'cozy_teacher_groups',
    unassignedGroups: 'cozy_teacher_unassigned_groups',
    points: 'cozy_teacher_points',
    pointsHistory: 'cozy_teacher_points_history',
    homework: 'cozy_teacher_homework',
    progress: 'cozy_teacher_progress',
    seating: 'cozy_teacher_seating',
    timetable: 'cozy_teacher_timetable',
    timetableOverrides: 'cozy_teacher_timetable_overrides',
    semesterConfig: 'cozy_teacher_semester_config',
    calendarEvents: 'cozy_teacher_calendar_events',
    calendarNotes: 'cozy_teacher_calendar_notes',
    miniGames: 'cozy_teacher_mini_games',
    tasks: 'cozy_teacher_tasks',
    taskCards: 'cozy_teacher_task_cards',
    attendance: 'cozy_teacher_attendance',
    rosterRemoved: 'cozy_teacher_roster_removed',
    theme: 'cozy_teacher_theme'
  },

  // 清除咖啡館自己的資料。同一個網址下還有其他工具，共用同一個 localStorage，
  // 所以不能用 localStorage.clear()；新增儲存 key 一律用 cozy_ 開頭
  clearOwnData() {
    Object.keys(localStorage).filter(key => key.startsWith('cozy_')).forEach(key => localStorage.removeItem(key));
  },

  // 預設學期時間軸設定 (115學年度第1學期：2026-08-31 ~ 2027-01-20)
  getDefaultSemesterConfig() {
    return {
      semesterName: '115學年度第1學期',
      schoolName: '我的學校', // 老師可在「設定學期起訖」改成自己的校名
      startDate: '2026-08-31', // 開學日 (週一)
      endDate: '2027-01-20',   // 休業式 (週三)
      totalWeeks: 21
    };
  },

  // 名稱後面有這幾個字的活動，日期是虛構的範例。老師改過日期、或按「日期沒問題」就會拿掉
  SAMPLE_MARK: '（範例日期）',

  // 預設 115-1 學期行事曆範本。國定假日、開學和休業式是真的；段考、校慶、補假、講座是虛構的日期，名稱要加上 SAMPLE_MARK
  getDefaultCalendarEvents() {
    return [
      {
        id: 'evt_open_term',
        title: '🏫 全校開學典禮 & 正式上課',
        startDate: '2026-08-31',
        endDate: '2026-08-31',
        type: 'school_event',
        pinned: true,
        affectsClass: false,
        note: '第一節開學典禮，第二節起依課表正式上課'
      },
      {
        id: 'evt_earthquake',
        title: '🚨 國家防災日 全校防震疏散演練',
        startDate: '2026-09-21',
        endDate: '2026-09-21',
        type: 'special_activity',
        pinned: false,
        affectsClass: false,
        note: '09:21 全校配合強震演練就地掩蔽並疏散至操場'
      },
      {
        id: 'evt_mid_autumn',
        title: '🌴 中秋節連假 (放假停課)',
        startDate: '2026-09-25',
        endDate: '2026-09-27',
        type: 'holiday',
        pinned: true,
        affectsClass: true,
        note: '國定假日，週五課堂停課；連同週一教師節共放假 4 天'
      },
      {
        id: 'evt_teachers_day',
        title: '🌴 教師節 (放假停課)',
        startDate: '2026-09-28',
        endDate: '2026-09-28',
        type: 'holiday',
        pinned: true,
        affectsClass: true,
        note: '國定假日，週一課堂停課'
      },
      {
        id: 'evt_national_day',
        title: '🌴 國慶日連假 (放假停課)',
        startDate: '2026-10-09',
        endDate: '2026-10-11',
        type: 'holiday',
        pinned: true,
        affectsClass: true,
        note: '國定假日放假3天，週五課堂停課'
      },
      {
        id: 'evt_exam_1',
        title: '📝 第一次段考（範例日期）',
        startDate: '2026-10-20',
        endDate: '2026-10-21',
        type: 'exam',
        pinned: true,
        affectsClass: true,
        note: '全校段考評量'
      },
      {
        id: 'evt_retrocession_day',
        title: '🌴 光復節補假 (放假停課)',
        startDate: '2026-10-25',
        endDate: '2026-10-26',
        type: 'holiday',
        pinned: true,
        affectsClass: true,
        note: '10/25 遇到週日，週一補假停課'
      },
      {
        id: 'evt_career_lecture',
        title: '🎤 生涯探索講座（範例日期）',
        startDate: '2026-11-05',
        endDate: '2026-11-05',
        type: 'special_activity',
        pinned: false,
        affectsClass: false,
        note: '第3~4節活動中心舉行，參加的班級公假出席'
      },
      {
        id: 'evt_sports_day',
        title: '🏃 校慶運動會（範例日期）',
        startDate: '2026-11-20',
        endDate: '2026-11-21',
        type: 'school_event',
        pinned: true,
        affectsClass: true,
        note: '全校運動會，兩天都是全天'
      },
      {
        id: 'evt_sports_makeup',
        title: '🌴 校慶補假 (停課)（範例日期）',
        startDate: '2026-11-23',
        endDate: '2026-11-23',
        type: 'holiday',
        pinned: true,
        affectsClass: true,
        note: '運動會補假一日'
      },
      {
        id: 'evt_exam_2',
        title: '📝 第二次段考（範例日期）',
        startDate: '2026-12-09',
        endDate: '2026-12-10',
        type: 'exam',
        pinned: true,
        affectsClass: true,
        note: '全校第二次段考'
      },
      {
        id: 'evt_constitution_day',
        title: '🌴 行憲紀念日 (放假停課)',
        startDate: '2026-12-25',
        endDate: '2026-12-25',
        type: 'holiday',
        pinned: true,
        affectsClass: true,
        note: '國定假日，週五課堂停課'
      },
      {
        id: 'evt_new_year',
        title: '🌴 元旦開國紀念日連假 (放假停課)',
        startDate: '2027-01-01',
        endDate: '2027-01-03',
        type: 'holiday',
        pinned: true,
        affectsClass: true,
        note: '元旦連假3天，週五課堂停課'
      },
      {
        id: 'evt_exam_3',
        title: '📝 期末考（範例日期）',
        startDate: '2027-01-11',
        endDate: '2027-01-12',
        type: 'exam',
        pinned: true,
        affectsClass: true,
        note: '全校期末考'
      },
      {
        id: 'evt_closing_term',
        title: '🏖️ 115-1 休業式 & 寒假開始',
        startDate: '2027-01-20',
        endDate: '2027-01-20',
        type: 'school_event',
        pinned: true,
        affectsClass: false,
        note: '第21週週三上午舉行休業式，下午寒假開始'
      }
    ];
  },

  // 預設夜市小遊戲卡池資料 (戳戳樂與彈珠台自訂獎懲)
  getDefaultMiniGames() {
    return {
      pokeCards: [
        { id: 'c1', title: '⭐ 小組直接加 2 分', type: 'bonus', icon: 'fa-star' },
        { id: 'c2', title: '🛡️ 免死金牌 (免扣分保險卡)', type: 'shield', icon: 'fa-shield-halved' },
        { id: 'c3', title: '🤝 指定一位好朋友共同作答', type: 'friend', icon: 'fa-user-group' },
        { id: 'c4', title: '🎤 上台挑戰回答加分題', type: 'challenge', icon: 'fa-microphone' },
        { id: 'c5', title: '🍬 獲得老師的榮譽小貼紙', type: 'candy', icon: 'fa-candy-cane' },
        { id: 'c6', title: '✌️ 與老師猜拳 (贏了全組分數翻倍)', type: 'game', icon: 'fa-hand-back-fist' },
        { id: 'c7', title: '🌟 獲得今日「實作之星」徽章', type: 'badge', icon: 'fa-medal' },
        { id: 'c8', title: '🎵 獲得下課點歌播放權一次', type: 'music', icon: 'fa-music' }
      ]
    };
  },

  // 預設教師個人課表 (標準中學8節課次與預設課表結構)
  // 預設教師個人課表 (標準中學8節課次與預設課表結構)
  getDefaultTimetable() {
    return {
      commonSubjects: ['生活科技', '資訊科技', '生物科技', '專題研究', '彈性學習', '班會與導師時間', '社團活動'],
      commonLocations: ['生科教室', '電腦教室', '理化實驗室', '圖書館', '501教室', '生科準備室', '會議室'],
      periods: [
        { period: 1, name: '第一節', startTime: '08:10', endTime: '09:00' },
        { period: 2, name: '第二節', startTime: '09:10', endTime: '10:00' },
        { period: 3, name: '第三節', startTime: '10:10', endTime: '11:00' },
        { period: 4, name: '第四節', startTime: '11:10', endTime: '12:00' },
        { period: 5, name: '第五節', startTime: '13:10', endTime: '14:00' },
        { period: 6, name: '第六節', startTime: '14:10', endTime: '15:00' },
        { period: 7, name: '第七節', startTime: '15:10', endTime: '16:00' },
        { period: 8, name: '第八節', startTime: '16:10', endTime: '17:00' }
      ],
      grid: {
        "1_1": { className: "501班", subject: "生活科技", location: "生科教室", substitute: "", substituteNote: "" },
        "1_2": { className: "501班", subject: "生活科技", location: "生科教室", substitute: "", substituteNote: "" },
        "1_3": { className: "401班", subject: "資訊科技", location: "電腦教室", substitute: "", substituteNote: "" },
        "1_5": { className: "106班", subject: "生物科技", location: "理化實驗室", substitute: "", substituteNote: "" },
        "1_6": { className: "106班", subject: "生物科技", location: "理化實驗室", substitute: "", substituteNote: "" },
        "2_1": { className: "402班", subject: "生活科技", location: "生科教室", substitute: "", substituteNote: "" },
        "2_2": { className: "402班", subject: "生活科技", location: "生科教室", substitute: "", substituteNote: "" },
        "2_3": { className: "501班", subject: "彈性學習", location: "501教室", substitute: "", substituteNote: "" },
        "2_5": { className: "105班", subject: "生活科技", location: "生科教室", substitute: "", substituteNote: "" },
        "2_6": { className: "105班", subject: "生活科技", location: "生科教室", substitute: "", substituteNote: "" },
        "3_1": { className: "401班", subject: "生活科技", location: "生科教室", substitute: "", substituteNote: "" },
        "3_2": { className: "401班", subject: "生活科技", location: "生科教室", substitute: "", substituteNote: "" },
        "3_5": { className: "501班", subject: "班會與導師時間", location: "501教室", substitute: "", substituteNote: "" },
        "3_6": { className: "教師研習", subject: "備課研究", location: "生科準備室", substitute: "", substituteNote: "" },
        "4_1": { className: "402班", subject: "資訊科技", location: "電腦教室", substitute: "", substituteNote: "" },
        "4_2": { className: "402班", subject: "資訊科技", location: "電腦教室", substitute: "", substituteNote: "" },
        "4_3": { className: "401班", subject: "生活科技", location: "生科教室", substitute: "由張老師代課", substituteNote: "教務處公假代課" },
        "4_5": { className: "106班", subject: "專題研究", location: "圖書館", substitute: "", substituteNote: "" },
        "5_1": { className: "501班", subject: "生活科技", location: "生科教室", substitute: "", substituteNote: "" },
        "5_2": { className: "501班", subject: "生活科技", location: "生科教室", substitute: "", substituteNote: "" },
        "5_5": { className: "全校社團", subject: "創客社團", location: "創客中心", substitute: "", substituteNote: "" }
      }
    };
  },

  // 取得民國紀年格式檔名時間戳 (格式如: 115.07.21.1110)
  getFormattedTimestamp() {
    const now = new Date();
    const rocYear = now.getFullYear() - 1911;
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    return `${rocYear}.${mm}.${dd}.${hh}${min}`;
  },

  // 取得儲存資料
  get(key, defaultValue = null) {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : defaultValue;
    } catch (e) {
      console.error(`StorageManager Error reading ${key}:`, e);
      return defaultValue;
    }
  },

  // 寫入儲存資料
  set(key, value) {
    try {
      const raw = JSON.stringify(value);
      const previous = localStorage.getItem(key);
      localStorage.setItem(key, raw);
      // 內容真的有變才算修改（頁面載入時常會重寫相同內容，不應觸發雲端上傳）
      if (previous !== raw && typeof CloudSync !== 'undefined') CloudSync.noteLocalChange(key);
      if (previous !== raw) window.dispatchEvent(new CustomEvent('cozyDataChanged', { detail: { key } }));
      return true;
    } catch (e) {
      console.error(`StorageManager Error writing ${key}:`, e);
      if (!this._quotaWarned) {
        this._quotaWarned = true;
        alert('⚠️ 資料沒有存檔成功！\n\n瀏覽器的儲存空間可能已滿。請先到「系統設定與備份」下載全站備份，再刪除不需要的舊班級或歷史快照。');
      }
      return false;
    }
  },

  // 取得「本機日期」字串 YYYY-MM-DD（不可用 toISOString，那是 UTC，台灣早上 8 點前會變成前一天）
  localDateStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  },

  // 取得目前班級名稱（全站唯一入口）
  // 若尚未設定、或設定的班級已不存在，自動改用名冊中排序第一的班級並存回，確保各功能看的是同一班
  getActiveClassName() {
    let classes = this.get(this.KEYS.CLASSES, this.getDefaultClasses());
    if (Array.isArray(classes) || typeof classes !== 'object' || classes === null) {
      classes = {};
    }
    const names = Object.keys(classes).sort((a, b) =>
      a.localeCompare(b, 'zh-TW', { numeric: true, sensitivity: 'base' })
    );
    const saved = this.get(this.KEYS.ACTIVE_CLASS, '');
    if (saved && classes[saved]) return saved;
    if (names.length === 0) return saved || '';
    try {
      localStorage.setItem(this.KEYS.ACTIVE_CLASS, JSON.stringify(names[0]));
    } catch (e) {}
    return names[0];
  },

  // 舊版預設資料修正：學期名稱誤植為 114 學年度（日期其實是 115 學年度）
  migrateLegacyData() {
    const config = this.get(this.KEYS.SEMESTER_CONFIG, null);
    if (config && config.semesterName === '114學年度第1學期' && config.startDate === '2026-08-31') {
      config.semesterName = '115學年度第1學期';
      this.set(this.KEYS.SEMESTER_CONFIG, config);
    }
    const events = this.get(this.KEYS.CALENDAR_EVENTS, null);
    if (Array.isArray(events)) {
      const closing = events.find(e => e && e.id === 'evt_closing_term' && e.title === '🏖️ 114-1 休業式 & 寒假開始' && e.startDate === '2027-01-20');
      if (closing) {
        closing.title = '🏖️ 115-1 休業式 & 寒假開始';
        this.set(this.KEYS.CALENDAR_EVENTS, events);
      }
    }
  },

  // 產生全站備份資料（涵蓋 BACKUP_FIELDS 所列的所有資料）
  buildBackup() {
    const backup = { version: '7.4', exportDate: new Date().toISOString() };
    Object.entries(this.BACKUP_FIELDS).forEach(([field, key]) => {
      const raw = localStorage.getItem(key);
      if (raw === null) return;
      try {
        backup[field] = JSON.parse(raw);
      } catch (e) {
        backup[field] = raw;
      }
    });
    return backup;
  },

  // 從備份資料還原（只覆蓋備份檔裡有的項目）；回傳還原了幾項
  restoreBackup(backup) {
    let count = 0;
    Object.entries(this.BACKUP_FIELDS).forEach(([field, key]) => {
      if (backup[field] === undefined || backup[field] === null) return;
      localStorage.setItem(key, JSON.stringify(backup[field]));
      count++;
    });
    return count;
  },

  // 下載文字檔（用 Blob，避免資料量大時 data: 網址超過瀏覽器長度上限而下載失敗）
  downloadTextFile(text, fileName, mimeType = 'application/json') {
    const blob = new Blob([text], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  // 預設示範班級與學生資料
  getDefaultClasses() {
    return {
      '501班': [
        { id: '1', number: 1, name: '張小明', note: '115001' },
        { id: '2', number: 2, name: '李小華', note: '115002' },
        { id: '3', number: 3, name: '王大同', note: '115003' },
        { id: '4', number: 4, name: '陳雅婷', note: '115004' },
        { id: '5', number: 5, name: '林志豪', note: '115005' },
        { id: '6', number: 6, name: '黃美玲', note: '115006' },
        { id: '7', number: 7, name: '吳家豪', note: '115007' },
        { id: '8', number: 8, name: '蔡欣怡', note: '115008' },
        { id: '9', number: 9, name: '許建宏', note: '115009' },
        { id: '10', number: 10, name: '鄭淑芬', note: '115010' }
      ]
    };
  },

  getActiveClassStudents() {
    let classes = this.get(this.KEYS.CLASSES, this.getDefaultClasses());
    if (Array.isArray(classes) || typeof classes !== 'object' || classes === null) {
      classes = {};
    }
    return classes[this.getActiveClassName()] || [];
  },

  // Excel / CSV / HTML 名冊解析（相容公假系統匯出檔、.xlsx、.xls、.csv 與多班級）
  parseMultiClassExcelFile(file) {
    return new Promise((resolve, reject) => {
      if (typeof XLSX === 'undefined') {
        return reject(new Error('XLSX 解析庫未載入，請重新整理網頁！'));
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = e.target.result;
          let workbook = null;
          const classResultMap = {}; // className -> Array of { id, number, name, note }
          const activeClassFallback = this.getActiveClassName() || '401班';

          // 1. 嘗試 ArrayBuffer, BinaryString, Text 多重格式相容性讀取
          try {
            const arr = new Uint8Array(data);
            workbook = XLSX.read(arr, { type: 'array', cellDates: true, raw: false });
          } catch (e1) {
            try {
              workbook = XLSX.read(data, { type: 'binary', cellDates: true });
            } catch (e2) {
              try {
                const str = new TextDecoder('utf-8').decode(data);
                workbook = XLSX.read(str, { type: 'string' });
              } catch (e3) {
                console.warn('XLSX.read failed, trying plain text fallback...');
              }
            }
          }

          if (workbook && workbook.SheetNames && workbook.SheetNames.length > 0) {
            workbook.SheetNames.forEach(sheetName => {
              const worksheet = workbook.Sheets[sheetName];
              if (!worksheet) return;

              // 使用 2D Matrix (header: 1) 直接讀取，能避開任何標頭欄位比對失效
              const matrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '', raw: false });
              if (!matrix || matrix.length === 0) return;

              let nameIdx = -1, classIdx = -1, numberIdx = -1, noteIdx = -1, idIdx = -1;
              let startRow = 0;

              // 搜尋表頭列
              for (let r = 0; r < Math.min(10, matrix.length); r++) {
                const row = matrix[r];
                if (!Array.isArray(row)) continue;

                row.forEach((cell, c) => {
                  const cellStr = cell !== undefined && cell !== null ? cell.toString().trim().replace(/[\s\uFEFF\xA0]+/g, '').toLowerCase() : '';
                  if (['姓名', '學生姓名', 'name', '學生'].includes(cellStr)) nameIdx = c;
                  if (['班級', '班別', '年班', '年級', 'class'].includes(cellStr)) classIdx = c;
                  if (['座號', '號碼', '號', 'no', 'no.'].includes(cellStr)) numberIdx = c;
                  if (cellStr === '學號') idIdx = c;
                  else if (['性別', '備註', '性別/備註'].includes(cellStr) && noteIdx === -1) noteIdx = c;
                });

                if (nameIdx !== -1) {
                  startRow = r + 1;
                  break;
                }
              }

              // note 放的是真的學號，還是拿性別、備註欄頂替（頂替的不能用來認人）；沒有標題列時第一欄就是學號
              const noteIsId = idIdx !== -1 || nameIdx === -1;

              // 若未找到標題列，依據公假系統對齊：Col 0(學號), Col 1(班級), Col 2(座號), Col 3(姓名)
              if (nameIdx === -1) {
                noteIdx = 0; classIdx = 1; numberIdx = 2; nameIdx = 3;
                const firstRowStr = matrix[0] ? JSON.stringify(matrix[0]) : '';
                startRow = (firstRowStr.includes('學號') || firstRowStr.includes('姓名')) ? 1 : 0;
              }

              for (let r = startRow; r < matrix.length; r++) {
                const row = matrix[r];
                if (!Array.isArray(row)) continue;

                const name = row[nameIdx] !== undefined && row[nameIdx] !== null ? row[nameIdx].toString().trim() : '';
                if (!name || name === '姓名' || name === '學生姓名') continue;

                let rawClass = row[classIdx] !== undefined && row[classIdx] !== null ? row[classIdx].toString().trim() : '';
                let rawNumber = row[numberIdx] !== undefined && row[numberIdx] !== null ? row[numberIdx].toString().trim() : '';
                // 「學號」欄優先；沒有學號欄時才用性別或備註欄
                const pickIdx = idIdx !== -1 ? idIdx : noteIdx;
                let note = pickIdx !== -1 && row[pickIdx] !== undefined && row[pickIdx] !== null ? row[pickIdx].toString().trim() : '';

                let className = rawClass || (sheetName && !['Sheet1', '工作表1', 'Table1'].includes(sheetName) ? sheetName : activeClassFallback);
                if (!className.endsWith('班') && !isNaN(parseInt(className, 10))) {
                  className = className + '班';
                }

                let number = parseInt(rawNumber, 10);
                if (isNaN(number)) number = r;

                if (!classResultMap[className]) classResultMap[className] = [];

                classResultMap[className].push({
                  id: (Date.now() + Math.random() * 1000000).toString(),
                  number: number,
                  name: name,
                  note: note,
                  noteIsId: noteIsId
                });
              }
            });
          }

          // 2. 如果方法 1 無結果，執行 HTML/CSV 文字剖析備援 (防公假系統導出 HTML 檔名改成 xlsx)
          if (Object.keys(classResultMap).length === 0) {
            let text = '';
            try { text = new TextDecoder('utf-8').decode(data); } catch(err) { text = ''; }

            if (text && (text.includes('<tr') || text.includes(',') || text.includes('\t'))) {
              if (text.includes('<tr')) {
                const doc = new DOMParser().parseFromString(text, 'text/html');
                const rows = doc.querySelectorAll('tr');

                rows.forEach((tr, r) => {
                  const tds = Array.from(tr.querySelectorAll('td, th')).map(td => td.textContent.trim());
                  if (tds.length >= 3) {
                    if (tds.includes('姓名') || tds.includes('學號')) return;
                    const name = tds[3] || tds[2] || '';
                    if (!name) return;
                    const rawClass = tds[1] || '401';
                    const rawNum = tds[2] || '1';
                    const note = tds[0] || '';

                    let className = rawClass.endsWith('班') ? rawClass : rawClass + '班';
                    if (!classResultMap[className]) classResultMap[className] = [];
                    classResultMap[className].push({
                      id: (Date.now() + Math.random() * 1000000).toString(),
                      number: parseInt(rawNum, 10) || (r + 1),
                      name: name,
                      note: note
                    });
                  }
                });
              }
            }
          }

          if (Object.keys(classResultMap).length === 0) {
            return reject(new Error('未能從檔案中成功找到學生姓名資料，請確認檔案是否有內容。'));
          }

          resolve(classResultMap);
        } catch (err) {
          console.error('parseMultiClassExcelFile error:', err);
          reject(err);
        }
      };
      reader.onerror = (err) => reject(err);
      reader.readAsArrayBuffer(file);
    });
  },

  // 把學號欄的內容拆成比對用的代碼；舊名冊會把「備註」存在這一欄，所以不一定是學號。回傳 { code, isId, isOther }
  // code：整格是英數字（可以有連字號、空格，前面少了 0 也算相同）才有。isId：看起來真的是學號。isOther：看起來是電話、日期或身分證字號
  // 電話、日期、生日、身分證字號、三碼以下（可能是座號、房號）都不算學號。沒寫區碼的市話、4 碼房號和學號分不出來，會當成學號，
  // 所以座號和姓名都相同時，還要看兩邊的號碼格式一不一樣（sameCodeFormat）
  studentCode(st) {
    const text = st.noteIsId === false ? '' : String(st.note ?? '').normalize('NFKC').trim().toUpperCase();
    const plain = text.replace(/[\s\-‐-―−]/g, '');
    if (!/^[A-Z0-9]{1,12}$/.test(plain) || !/\d/.test(plain) || /[A-Z].*[A-Z].*[A-Z].*[A-Z]/.test(plain)) return { code: '', plain: '', isId: false, isOther: false };
    const isPhone = /^(0\d{8,9}|9\d{8}|8869\d{8})$/.test(plain); // 9 開頭的 9 碼：手機號碼在 Excel 裡少了前面的 0
    const isDate = /^\d{2,4}\D\d{1,2}\D\d{1,2}$/.test(text);
    // 連著寫的生日：西元 8 碼、民國 6 或 7 碼。只認學生可能的出生年，免得把 411001、1130101 這種學號當成生日
    const isBirthday = /^(199\d|20[01]\d|0?[89]\d|10[0-5])(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(plain);
    const isOther = (isPhone && st.noteIsId !== true) || isDate || isBirthday || /^[A-Z][1289]\d{8}$/.test(plain);
    return { code: plain.replace(/^0+(?=.)/, ''), plain, isOther, isId: !isOther && plain.length >= 4 && (plain.match(/\d/g) || []).length >= 3 };
  },

  // 兩個號碼的格式是不是一樣（位數相同，英文字母也在同樣位置）。同一所學校的學號格式會一樣
  sameCodeFormat(a, b) {
    const shape = text => text.replace(/\d/g, '9').replace(/[A-Z]/g, 'A');
    return shape(a.plain) === shape(b.plain) || shape(a.code) === shape(b.code); // code 去掉了前面的 0
  },

  // 找出不跟著人走的號碼（例如 40103 這種班級加座號，或兩個人的學號填反了）：
  // 同一個號碼有兩個姓名用過，而且其中一人在別的位置還用另一個號碼。回傳這些號碼的 Set
  findSharedCodes(oldList, newList) {
    const read = list => list.map(st => ({ name: String(st.name || '').replace(/\s+/g, ''), code: this.studentCode(st).code }));
    const [olds, news] = [read(oldList), read(newList)];
    const keyOf = e => `${e.code}_${e.name}`;
    const [oldKeys, newKeys] = [new Set(olds.map(keyOf)), new Set(news.map(keyOf))];
    const names = new Map(); // 號碼 -> 用過的姓名
    const moved = new Map(); // 姓名 -> 用過的號碼（新舊都一樣的人不算，可能只是同名同姓）
    const add = (map, key, value) => map.set(key, (map.get(key) || new Set()).add(value));
    [...olds, ...news].forEach(e => {
      if (e.code) add(names, e.code, e.name);
      if (!(oldKeys.has(keyOf(e)) && newKeys.has(keyOf(e)))) add(moved, e.name, e.code);
    });
    return new Set([...names].filter(([code, who]) => who.size > 1 &&
      [...who].some(name => [...(moved.get(name) || [])].some(c => c !== code))).map(([code]) => code));
  },

  // 比對新舊名單，找出同一個人；回傳 Map（新名單的學生 -> 舊名單的學生）
  // 依序看：學號、座號加姓名、姓名。同一份名單裡有重複、或兩邊學號不同時不配對，免得把紀錄接到別人身上
  // 座號和姓名都相同時，只有兩邊都是真正的學號（或同樣長度的三碼短學號）、格式也一樣卻不同，才當成不同人
  // sharedCodes：不跟著人走的號碼，姓名不同就不配對，改看姓名
  // sameClass：老師說過是同一班，座號和姓名相同就是同一人。sameNameOnly：姓名不同一律不配對（比對移出名單用）
  matchStudents(oldList, newList, { sharedCodes = this.findSharedCodes(oldList, newList), sameClass = false, sameNameOnly = false } = {}) {
    const codes = new Map([...oldList, ...newList].map(st => [st, this.studentCode(st)]));
    const idOf = st => codes.get(st).code.length >= 3 ? codes.get(st).code : '';
    const canPair = (st, old, keyOf) => {
      const [a, b] = [codes.get(st), codes.get(old)];
      const sameSeat = parseInt(st.number, 10) === parseInt(old.number, 10);
      // 代碼相同但不像學號（電話、房號）：還要姓名或座號也相同
      if (keyOf === idOf) {
        if (nameOf(st) === nameOf(old)) return true;
        return !sameNameOnly && !sharedCodes.has(a.code) && ((a.isId && b.isId) || sameSeat);
      }
      if (!a.code || !b.code || a.code === b.code) return true;
      if (a.isOther || b.isOther) return true; // 有一邊是電話這類，等於沒有學號可以比
      if (sharedCodes.has(a.code) || sharedCodes.has(b.code)) return true; // 號碼會換人用，不能拿來分辨
      if (sameSeat && (sameClass || !this.sameCodeFormat(a, b))) return true; // 格式不同，表示有一邊不是學號
      if (keyOf === nameOf && !sameSeat) return false; // 只有姓名相同，兩邊代碼又不同：可能是同名同姓
      const bothShort = a.code.length === 3 && b.code.length === 3;
      return !(a.isId && b.isId) && !bothShort;
    };
    const nameOf = st => String(st.name || '').replace(/\s+/g, '');
    const seatNameOf = st => nameOf(st) && `${parseInt(st.number, 10)}_${nameOf(st)}`;
    const groupBy = (list, keyOf) => {
      const map = new Map();
      list.forEach(st => {
        const key = keyOf(st);
        if (key) map.set(key, [...(map.get(key) || []), st]);
      });
      return map;
    };

    const pairs = new Map();
    const used = new Set();
    [idOf, seatNameOf, nameOf].forEach(keyOf => {
      const oldMap = groupBy(oldList, keyOf);
      groupBy(newList, keyOf).forEach((news, key) => {
        const olds = oldMap.get(key) || [];
        if (news.length !== 1 || olds.length !== 1) return;
        const [st, old] = [news[0], olds[0]];
        if (pairs.has(st) || used.has(old)) return;
        if (!canPair(st, old, keyOf)) return;
        pairs.set(st, old);
        used.add(old);
      });
    });
    return pairs;
  },

  // 舊相容函式
  parseExcelFile(file) {
    return this.parseMultiClassExcelFile(file);
  },

  // 產生並下載 Excel 檔
  exportExcel(data, fileName = 'download.xlsx') {
    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Sheet1');
    XLSX.writeFile(workbook, fileName);
  }
};
