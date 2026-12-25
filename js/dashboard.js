/**
 * 今日班務與任務時間提醒綜合儀表板模組 (Dashboard Module - v7.0)
 * 整合學期週次時間軸、重大里程碑釘選倒數、今日課堂器材備忘錄、
 * 時段智慧感應、早自習晨光全螢幕看板與午休星空舒眠全螢幕模式。
 */
const DashboardModule = {
  tasks: [],
  selectedSummaryClass: 'CURRENT',
  clockTimerId: null,
  zenTimerId: null,
  zenSecondsRemaining: 0,
  zenNoiseActive: false,

  init() {
    this.loadTasks();
    this.bindEvents();
    this.startClockTimer();
  },

  startClockTimer() {
    if (this.clockTimerId) {
      clearInterval(this.clockTimerId);
    }
    this.tickClock();
    this.clockTimerId = setInterval(() => {
      this.tickClock();
    }, 1000);
  },

  tickClock() {
    const clockEl = document.getElementById('dashboardClockDisplay');
    if (clockEl) {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const min = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      clockEl.textContent = `${hh}:${min}:${ss}`;
    }
  },

  loadTasks() {
    const todayStr = StorageManager.localDateStr();
    this.tasks = StorageManager.get('cozy_teacher_tasks', [
      { id: 't1', title: '📢 16:00 前收齊家長簽章回條', date: todayStr, time: '16:00', done: false, priority: 'high' },
      { id: 't2', title: '📝 檢查生活科技第一章實作草圖', date: todayStr, time: '12:30', done: false, priority: 'normal' }
    ]);
  },

  saveTasks() {
    StorageManager.set('cozy_teacher_tasks', this.tasks);
  },

  bindEvents() {
    // 鍵盤 F11 或 ESC 全螢幕事件監聽
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeFullscreenZenNap();
        this.closeFullscreenMorning();
      }
    });
  },

  // 取得目前時段情境 (晨光 / 課堂 / 午餐 / 午休 / 放學)
  getCurrentTimeSlotInfo() {
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const totalMins = hours * 60 + minutes;

    if (totalMins >= 420 && totalMins < 495) { // 07:00 ~ 08:15
      return {
        slot: 'morning',
        label: '🌅 早自習晨光時段',
        actionText: '開啟早自習全螢幕看板',
        actionFn: () => this.openFullscreenMorningRoutine(),
        bgGradient: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)',
        borderColor: '#f97316'
      };
    } else if (totalMins >= 720 && totalMins < 755) { // 12:00 ~ 12:35
      return {
        slot: 'lunch',
        label: '🍱 午餐與打掃整潔時段',
        actionText: '檢視午餐常規與倒數',
        actionFn: () => this.openFullscreenMorningRoutine('lunch'),
        bgGradient: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
        borderColor: '#22c55e'
      };
    } else if (totalMins >= 755 && totalMins < 785) { // 12:35 ~ 13:05
      return {
        slot: 'nap',
        label: '😴 午休靜謐舒眠時段',
        actionText: '一鍵進入星空舒眠全螢幕模式',
        actionFn: () => this.openFullscreenZenNap(),
        bgGradient: 'linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)',
        textColor: '#e0e7ff',
        borderColor: '#818cf8'
      };
    }

    return {
      slot: 'class',
      label: '📚 課堂教學與專注時段',
      actionText: '開啟午休星空模式',
      actionFn: () => this.openFullscreenZenNap(),
      bgGradient: 'linear-gradient(135deg, var(--bg-secondary) 0%, var(--color-latte) 100%)',
      borderColor: '#2a9d8f'
    };
  },

  render() {
    const container = document.getElementById('dashboard');
    if (!container) return;

    const activeClass = StorageManager.getActiveClassName();
    const allClassesMap = StorageManager.get(StorageManager.KEYS.CLASSES, {});
    const classList = Object.keys(allClassesMap);

    if (this.selectedSummaryClass === 'CURRENT') {
      this.selectedSummaryClass = activeClass;
    }

    const timeInfo = this.getIndependentDateTimeInfo();
    const summaryTarget = this.selectedSummaryClass || activeClass;
    const missingStats = this.calculateMissingStats(summaryTarget);

    const weekInfo = (typeof CalendarModule !== 'undefined') ? CalendarModule.getCurrentWeekInfo() : { weekIndex: 1, startDate: '', endDate: '' };
    const semesterConfig = (typeof CalendarModule !== 'undefined' && CalendarModule.config) ? CalendarModule.config : StorageManager.getDefaultSemesterConfig();

    // 取得釘選的重要里程碑 (靈感 3)
    const pinnedMilestones = (typeof CalendarModule !== 'undefined') ? CalendarModule.getPinnedMilestones() : [];
    const hasSampleDates = typeof CalendarModule !== 'undefined' && CalendarModule.getSampleDateEvents().length > 0;

    // 取得今日課堂備忘錄 (靈感 5)
    const todayNotes = (typeof CalendarModule !== 'undefined') ? CalendarModule.getTodayNotes() : [];

    const slotInfo = this.getCurrentTimeSlotInfo();

    const gettingStarted = typeof Onboarding !== 'undefined' ? Onboarding.checklistHtml() : '';
    container.innerHTML = `
      ${gettingStarted || this.backupReminderHtml()}
      <!-- 🌟 模組 1：【今日課堂與時鐘全覽主看板】 (Today Hero Banner) -->
      <div class="card margin-bottom dashboard-hero-banner">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 14px;">
          <!-- 左側：日期、時間、週次與班級 -->
          <div>
            <div style="display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap;">
              <span style="font-size: 1.55rem; font-weight: bold; color: var(--color-espresso); font-family: var(--font-family-title);">
                ${timeInfo.fullDateStr}
              </span>
              <span id="dashboardClockDisplay" style="font-size: 1.6rem; font-weight: bold; color: var(--indigo); font-family: monospace; letter-spacing: 1px;">
                ${timeInfo.timeStr}
              </span>
              <span class="badge badge-success" style="font-size: 0.88rem; padding: 4px 10px; border-radius: 6px;">
                第 ${weekInfo.weekIndex} 週
              </span>
            </div>
            <div style="font-size: 0.9rem; color: var(--text-muted); margin-top: 4px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
              <span>${escapeHtmlText(semesterConfig.schoolName || '我的學校')} · ${escapeHtmlText(semesterConfig.semesterName || '115學年度第1學期')}</span>
              <span>|</span>
              <span>目前班級：<b style="color: var(--color-espresso);">${escapeHtmlText(activeClass)}</b></span>
            </div>
          </div>

          <!-- 右側：晨光/午休/行事曆 核心快捷鍵 -->
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <button class="btn btn-sm btn-primary" onclick="DashboardModule.openAttendanceModal()" title="標記缺席、遲到、請假，再複製回報文字到 LINE">
              <i class="fa-solid fa-user-check"></i> 點名
            </button>
            <button class="btn btn-sm btn-outline" onclick="DashboardModule.openFullscreenMorningRoutine()" title="全螢幕早自習大時鐘與任務看板">
              <i class="fa-solid fa-sun"></i> 早自習看板
            </button>
            <button class="btn btn-sm btn-accent" onclick="DashboardModule.openFullscreenZenNap()" title="全螢幕午休翻頁鐘、雨聲白噪音與甦醒鬧鐘">
              <i class="fa-solid fa-moon"></i> 午休模式
            </button>
            <button class="btn btn-sm btn-outline" onclick="App.switchTab('calendar')">
              <i class="fa-solid fa-calendar-alt"></i> 行事曆
            </button>
          </div>
        </div>

        <!-- 下半部：課節即時橫條 (當前與下一節) -->
        <div style="margin-top: 14px; padding-top: 12px; border-top: 1px dashed var(--vermilion-soft); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
          <div style="display: flex; align-items: center; gap: 12px; font-size: 1rem; flex-wrap: wrap;">
            <span style="font-weight: bold; color: var(--color-espresso);">
              <i class="fa-solid ${timeInfo.isWeekend ? 'fa-couch' : 'fa-chalkboard-user'}" style="color: var(--color-amber);"></i> 
              ${timeInfo.isWeekend ? '週末' : escapeHtmlText(timeInfo.currentPeriodText || '課堂準備中')}
            </span>
            ${!timeInfo.isWeekend ? `
              <span style="font-size: 0.9rem; color: var(--text-main);">
                下一節：<b style="color: var(--color-espresso);">${escapeHtmlText(timeInfo.nextPeriodText || '無')}</b>
              </span>
            ` : ''}
          </div>
          <div style="font-size: 0.82rem; background: var(--bg-secondary); padding: 3px 10px; border-radius: 20px; color: var(--text-muted);">
            時段：${slotInfo.label}
          </div>
        </div>
      </div>

      <!-- 📝 模組 2：【今日行動清單 (2 欄左右並排)】 -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 14px; margin-bottom: 16px;">
        
        <!-- 左側：今日備忘 -->
        <div class="card private-info" style="padding: 16px; background: var(--bg-card); display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
              <h4 style="margin: 0; font-size: 1rem; color: var(--color-espresso); display: flex; align-items: center; gap: 6px;">
                <i class="fa-solid fa-clipboard-check" style="color: var(--color-leaf-green);"></i> 今日備忘（${todayNotes.length}）
              </h4>
              <button class="btn btn-sm btn-secondary" onclick="CalendarModule.openDayActionModal('${StorageManager.localDateStr()}')">
                <i class="fa-solid fa-plus"></i> 新增
              </button>
            </div>

            <div style="max-height: 180px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px;">
              ${todayNotes.length === 0 ? `
                <div style="text-align: center; color: var(--text-muted); font-size: 0.88rem; padding: 22px 10px; background: var(--bg-secondary); border-radius: 8px;">
                  今天沒有備忘事項。
                </div>
              ` : todayNotes.map(n => `
                <div class="dashboard-note-item ${n.done ? 'is-done' : ''}">
                  <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; flex: 1; margin: 0;">
                    <input type="checkbox" ${n.done ? 'checked' : ''} onchange="CalendarModule.toggleNoteDone('${escapeJsText(n.id)}'); DashboardModule.render();">
                    <span style="font-size: 0.9rem; ${n.done ? 'text-decoration: line-through; color: var(--text-muted);' : 'color: var(--color-espresso); font-weight: bold;'}">
                      ${n.period ? `[${escapeHtmlText(TimetableModule.periodLabel(n.period))}] ` : ''}${escapeHtmlText(n.content || '')}
                    </span>
                  </label>
                  <button class="btn btn-sm btn-outline-danger" style="padding: 1px 6px; font-size: 0.72rem;" onclick="CalendarModule.deleteNote('${escapeJsText(n.id)}'); DashboardModule.render();">
                    <i class="fa-solid fa-trash"></i>
                  </button>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- 右側：缺交概況 -->
        <div class="card private-info" style="padding: 16px; background: var(--bg-card); display: flex; flex-direction: column; justify-content: space-between;">
          <div>
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
              <h4 style="margin: 0; font-size: 1rem; color: var(--color-espresso); display: flex; align-items: center; gap: 6px;">
                <i class="fa-solid fa-users" style="color: var(--color-terracotta);"></i> 缺交概況
              </h4>
              <select id="dashboardClassSummarySelect" class="form-select inline-select" style="font-size: 0.82rem; padding: 2px 8px;" onchange="DashboardModule.changeSummaryClass(this.value)">
                <option value="ALL" ${summaryTarget === 'ALL' ? 'selected' : ''}>所有班級</option>
                ${classList.map(c => `<option value="${escapeHtmlText(c)}" ${c === summaryTarget ? 'selected' : ''}>${escapeHtmlText(c)}</option>`).join('')}
              </select>
            </div>

            <div style="background: var(--bg-secondary); padding: 12px 16px; border-radius: 8px; border: 1px solid var(--border-color); margin-bottom: 12px;">
              <div style="font-size: 1.05rem; font-weight: bold; color: var(--color-espresso);">
                尚未繳交：<span style="color: var(--color-danger); font-size: 1.25rem;">${missingStats.totalMissingCount}</span> 人次
              </div>
              <div style="font-size: 0.85rem; color: var(--text-muted); margin-top: 4px;">
                缺交 3 件以上：<b style="color: var(--color-danger);">${missingStats.warningStudentCount}</b> 人
              </div>
              <div style="font-size: 0.85rem; color: var(--text-muted); margin-top: 4px;">
                含待訂正 ${missingStats.correctingCount} 人次，補繳不算缺交。
              </div>
              ${missingStats.notStartedCount > 0 ? `
                <div style="font-size: 0.85rem; color: var(--text-muted); margin-top: 4px;">
                  另有 ${missingStats.notStartedCount} 項作業還沒開始登記，先不計算。
                </div>
              ` : ''}
            </div>
          </div>

          <div style="display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap;">
            <button class="btn btn-sm btn-outline-accent" onclick="DashboardModule.showMissingSummaryModal('${escapeJsText(summaryTarget)}')">
              <i class="fa-solid fa-magnifying-glass"></i> 查看名單
            </button>
          </div>
        </div>

      </div>

      <!-- 📌 模組 3：【重大日程倒數 (精選前 3 名)】 -->
      ${pinnedMilestones.length > 0 ? `
        <div class="card margin-bottom" style="padding: 14px 18px; background: var(--bg-card); border-radius: 12px; border: 1px solid var(--border-color);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <h4 style="margin: 0; font-size: 0.98rem; color: var(--color-espresso); font-weight: bold; display: flex; align-items: center; gap: 6px;">
              <i class="fa-solid fa-thumbtack" style="color: var(--color-amber);"></i> 近期重要日程
            </h4>
            <button class="btn btn-sm btn-link" style="padding: 0; font-size: 0.8rem;" onclick="App.switchTab('calendar')">全部日程</button>
          </div>
          
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px;">
            ${pinnedMilestones.slice(0, 3).map(m => `
              <div style="padding: 10px 14px; border-radius: 8px; background: ${m.daysLeft <= 7 ? 'var(--vermilion-soft)' : 'var(--indigo-soft)'}; border-left: 4px solid ${m.daysLeft <= 7 ? 'var(--vermilion)' : 'var(--indigo)'}; display: flex; justify-content: space-between; align-items: center;">
                <div>
                  <div style="font-weight: bold; font-size: 0.92rem; color: var(--color-espresso);">${escapeHtmlText(m.title)}</div>
                  <div style="font-size: 0.78rem; color: var(--text-muted); margin-top: 2px;">
                    ${m.startDate} ${m.classesLeft !== undefined ? `| ${escapeHtmlText(activeClass)} 考前剩 <b>${m.classesLeft}</b> 堂` : ''}
                  </div>
                </div>
                <div style="text-align: right; flex-shrink: 0; margin-left: 8px;">
                  <div style="font-size: 1.25rem; font-weight: bold; white-space: nowrap; color: ${m.daysLeft <= 7 ? 'var(--vermilion)' : 'var(--indigo)'};">
                    ${m.daysLeft === 0 ? '今天' : (m.daysLeft < 0 ? '已結束' : `${m.daysLeft}天`)}
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
          ${hasSampleDates ? `<div id="sampleDatesNote" style="margin-top: 8px; font-size: 0.82rem; color: var(--text-muted);">段考、校慶這類日期還是範例，請到<button type="button" class="btn btn-sm btn-link" style="padding: 0 4px; font-size: inherit;" onclick="App.switchTab('calendar')">行事曆</button>改成您學校的。</div>` : ''}
        </div>
      ` : ''}

      <!-- 常用工具 -->
      <div class="card margin-bottom" style="padding: 14px 18px; background: var(--bg-card);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
          <h4 style="margin: 0; font-size: 0.95rem; color: var(--color-espresso); font-weight: bold;">
            <i class="fa-solid fa-bolt" style="color: var(--color-sun-yellow);"></i> 常用工具
          </h4>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 8px;">
          <button class="btn btn-sm btn-outline" onclick="App.switchTab('games');">
            <i class="fa-solid fa-gamepad" style="color: var(--vermilion);"></i> 小遊戲
          </button>
          <button class="btn btn-sm btn-outline" onclick="App.switchTab('progress'); setTimeout(() => ProgressModule.showPacingRadarModal(), 100);">
            <i class="fa-solid fa-scale-balanced" style="color: var(--indigo);"></i> 各班進度比較
          </button>
          <button class="btn btn-sm btn-outline" onclick="App.switchTab('points'); setTimeout(() => PointsModule.showPeriodicArchivingModal(), 100);">
            <i class="fa-solid fa-trophy" style="color: var(--color-sun-yellow);"></i> 加分結算存檔
          </button>
          <button class="btn btn-sm btn-outline" onclick="App.switchTab('timetable');">
            <i class="fa-solid fa-calendar-days" style="color: var(--color-terracotta);"></i> 課表
          </button>
          <button class="btn btn-sm btn-outline" onclick="App.switchTab('wheel');">
            <i class="fa-solid fa-dharmachakra" style="color: var(--color-leaf-green);"></i> 輪盤抽籤
          </button>
          <button class="btn btn-sm btn-outline" onclick="MiniTimer.toggle()">
            <i class="fa-solid fa-up-right-from-square" style="color: var(--color-amber);"></i> 計時小視窗
          </button>
        </div>
      </div>

      <!-- 待辦事項（有建立才顯示） -->
      ${this.tasks.length > 0 ? `
        <div class="card margin-bottom private-info" style="padding: 14px 18px; background: var(--bg-card);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <h4 style="margin: 0; font-size: 0.95rem; color: var(--color-espresso); font-weight: bold;">
              <i class="fa-solid fa-bell" style="color: var(--color-terracotta);"></i> 待辦事項（${this.tasks.length}）
            </h4>
            <button class="btn btn-sm btn-accent" onclick="DashboardModule.showAddTaskModal()">
              <i class="fa-solid fa-plus"></i> 新增待辦
            </button>
          </div>
          <div id="dashboardTaskList" style="display: flex; flex-direction: column; gap: 8px;">
            ${this.tasks.map(task => {
              const isOverdue = this.checkIsOverdue(task);
              return `
                <div style="display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; background: var(--bg-secondary); border-radius: 8px; border: 1px solid ${isOverdue && !task.done ? 'var(--color-danger)' : 'var(--border-color)'};">
                  <label style="display: flex; align-items: center; gap: 10px; cursor: pointer; text-decoration: ${task.done ? 'line-through' : 'none'}; opacity: ${task.done ? 0.6 : 1}; margin: 0; flex: 1;">
                    <input type="checkbox" ${task.done ? 'checked' : ''} onchange="DashboardModule.toggleTaskDone('${escapeJsText(task.id)}')">
                    <div>
                      <div style="font-weight: bold; font-size: 0.9rem; color: var(--text-main);">${escapeHtmlText(task.title)}</div>
                      <div style="font-size: 0.78rem; color: var(--text-muted);">
                        期限：${escapeHtmlText(task.date || '')} ${escapeHtmlText(task.time || '')} ${isOverdue && !task.done ? '<b style="color: var(--color-danger);">(已逾期)</b>' : ''}
                      </div>
                    </div>
                  </label>
                  <button class="btn btn-sm btn-outline-danger" style="padding: 1px 6px; font-size: 0.72rem;" onclick="DashboardModule.deleteTask('${escapeJsText(task.id)}')">
                    <i class="fa-solid fa-trash"></i>
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
    `;
  },

  // -------------------------------------------------------------
  // 全螢幕 1：早自習晨光看板 (Morning Routine Fullscreen)
  // -------------------------------------------------------------

  openFullscreenMorningRoutine(mode = 'morning') {
    let overlay = document.getElementById('morningRoutineOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'morningRoutineOverlay';
      overlay.className = 'fullscreen-zen-overlay';
      document.body.appendChild(overlay);
    }

    const activeClass = StorageManager.getActiveClassName();
    const weekInfo = (typeof CalendarModule !== 'undefined') ? CalendarModule.getCurrentWeekInfo() : { weekIndex: 1 };
    const todayStr = new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long' });

    overlay.innerHTML = `
      <div style="position: fixed; inset: 0; background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%); color: var(--paper); z-index: 99999; padding: 30px; display: flex; flex-direction: column; justify-content: space-between; overflow-y: auto;">
        
        <!-- 頂部標題與時間 -->
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(255,255,255,0.15); padding-bottom: 18px;">
          <div>
            <h1 style="font-size: 2.2rem; margin: 0; color: var(--ochre); display: flex; align-items: center; gap: 12px;">
              <i class="fa-solid fa-sun"></i> <span>${escapeHtmlText(activeClass)} 晨光早自習導師看板</span>
            </h1>
            <div style="font-size: 1.1rem; color: var(--line-strong); margin-top: 6px;">
              ${todayStr} ｜ 第 ${weekInfo.weekIndex} 週 ｜ 請安靜晨讀與自習
            </div>
          </div>
          <div style="display: flex; align-items: center; gap: 14px;">
            <div id="morningClockDisplay" style="font-size: 2.4rem; font-weight: bold; font-family: monospace; color: var(--indigo);">
              ${new Date().toTimeString().slice(0, 8)}
            </div>
            <button class="btn btn-outline" style="color: #fff; border-color: #fff; padding: 8px 16px; font-size: 1rem;" onclick="DashboardModule.closeFullscreenMorning()">
              <i class="fa-solid fa-compress"></i> 退出全螢幕 (ESC)
            </button>
          </div>
        </div>

        <!-- 中央三欄內容：1. 交代事項 2. 倒數計時 3. 缺席快記 -->
        <div style="display: grid; grid-template-columns: 1.2fr 1fr 1fr; gap: 24px; margin: 24px 0; flex: 1;">
          
          <!-- 欄位 1: 晨光交代事項 -->
          <div style="background: rgba(255,255,255,0.06); border-radius: 14px; padding: 20px; border: 1px solid rgba(255,255,255,0.12);">
            <h3 style="margin-top: 0; font-size: 1.3rem; color: var(--ochre); display: flex; align-items: center; gap: 8px;">
              <i class="fa-solid fa-list-check"></i> 今日早自習任務清單
            </h3>
            <div style="display: flex; flex-direction: column; gap: 12px; font-size: 1.15rem; margin-top: 14px;">
              <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
                <input type="checkbox" style="transform: scale(1.4);">
                <span>1. 繳交生活科技作業與學習單</span>
              </label>
              <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
                <input type="checkbox" style="transform: scale(1.4);">
                <span>2. 抄寫家庭聯絡簿</span>
              </label>
              <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
                <input type="checkbox" style="transform: scale(1.4);">
                <span>3. 07:50 英語晨讀隨堂小測驗</span>
              </label>
              <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
                <input type="checkbox" style="transform: scale(1.4);">
                <span>4. 值日生完成黑板清潔與開窗通風</span>
              </label>
            </div>
          </div>

          <!-- 欄位 2: 晨讀倒數大時鐘 -->
          <div style="background: rgba(255,255,255,0.06); border-radius: 14px; padding: 20px; border: 1px solid rgba(255,255,255,0.12); display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center;">
            <div style="font-size: 1.2rem; color: var(--ink-3);">距離第一節正式上課 (08:10)</div>
            <div id="morningCountDownBig" style="font-size: 4rem; font-weight: bold; font-family: monospace; color: var(--moss); margin: 12px 0;">
              --:--
            </div>
            <div style="font-size: 1rem; color: var(--line-strong);">請把握時間溫書與訂正作業</div>
          </div>

          <!-- 欄位 3: 快速缺席點名產生器 -->
          <div style="background: rgba(255,255,255,0.06); border-radius: 14px; padding: 20px; border: 1px solid rgba(255,255,255,0.12);">
            <h3 style="margin-top: 0; font-size: 1.3rem; color: var(--indigo); display: flex; align-items: center; gap: 8px;">
              <i class="fa-solid fa-user-check"></i> 出缺席晨會速記
            </h3>
            <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 10px;">
              <input type="text" id="morningAbsenceInput" class="form-control" placeholder="輸入請假/缺席座號姓名，如：3號病假、12號公差..." style="background: rgba(0,0,0,0.3); color: #fff; border-color: var(--ink-2);">
              <button class="btn btn-accent" style="margin-top: 6px;" onclick="DashboardModule.copyMorningRollCall()">
                複製晨會回報文字至 LINE
              </button>
            </div>
          </div>

        </div>

        <!-- 底部溫馨小語 -->
        <div style="text-align: center; font-size: 1.05rem; color: var(--ink-3); border-top: 1px solid rgba(255,255,255,0.15); padding-top: 14px;">
          呢喃咖啡館 教師智慧助手 ｜ 保持專注，靜心開啟美好的一天 ✨
        </div>

      </div>
    `;

    overlay.style.display = 'block';

    const updateTimer = () => {
      const clock = document.getElementById('morningClockDisplay');
      if (clock) clock.textContent = new Date().toTimeString().slice(0, 8);

      const countEl = document.getElementById('morningCountDownBig');
      if (countEl) {
        const now = new Date();
        const target = new Date();
        target.setHours(8, 10, 0, 0);
        const diff = Math.floor((target - now) / 1000);
        if (diff <= 0) {
          countEl.textContent = '00:00 (上課中)';
          countEl.style.color = 'var(--vermilion)';
        } else {
          const m = String(Math.floor(diff / 60)).padStart(2, '0');
          const s = String(diff % 60).padStart(2, '0');
          countEl.textContent = `${m}:${s}`;
        }
      }
    };
    updateTimer();
    this.morningTimerId = setInterval(updateTimer, 1000);
  },

  closeFullscreenMorning() {
    const overlay = document.getElementById('morningRoutineOverlay');
    if (overlay) overlay.style.display = 'none';
    if (this.morningTimerId) clearInterval(this.morningTimerId);
  },

  copyMorningRollCall() {
    const activeClass = StorageManager.getActiveClassName();
    const input = document.getElementById('morningAbsenceInput')?.value.trim() || '全班全員到齊';
    const text = `【${activeClass} 晨會出缺席回報】\n📅 日期：${new Date().toLocaleDateString('zh-TW')}\n📢 狀況：${input}`;
    navigator.clipboard.writeText(text).then(() => {
      App.toast('已複製出缺席回報文字！可直接貼至導師 LINE 群組。');
    });
  },

  // -------------------------------------------------------------
  // 全螢幕 2：午休星空舒眠全螢幕模式 (Zen Nap Fullscreen)
  // -------------------------------------------------------------

  openFullscreenZenNap() {
    let overlay = document.getElementById('zenNapOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'zenNapOverlay';
      overlay.className = 'fullscreen-zen-overlay';
      document.body.appendChild(overlay);
    }

    const activeClass = StorageManager.getActiveClassName();

    overlay.innerHTML = `
      <div style="position: fixed; inset: 0; background: radial-gradient(ellipse at bottom, #1B2735 0%, #090A0F 100%); color: var(--line); z-index: 99999; display: flex; flex-direction: column; justify-content: space-between; padding: 30px; overflow: hidden;">
        
        <!-- 背景柔和閃爍星空 (CSS Starfield) -->
        <div class="zen-starfield" style="position: absolute; inset: 0; pointer-events: none; opacity: 0.6;"></div>

        <!-- 頂部極簡列 -->
        <div style="display: flex; justify-content: space-between; align-items: center; z-index: 10;">
          <div style="font-size: 1.2rem; color: var(--ink-3); display: flex; align-items: center; gap: 8px;">
            <i class="fa-solid fa-moon" style="color: var(--ochre);"></i>
            <span>${escapeHtmlText(activeClass)} 午休靜謐舒眠模式 (Zen Nap)</span>
          </div>
          <div style="display: flex; gap: 10px;">
            <button id="zenWhiteNoiseBtn" class="btn btn-outline" style="color: var(--line-strong); border-color: rgba(255,255,255,0.2); font-size: 0.9rem;" onclick="DashboardModule.toggleZenWhiteNoise()">
              <i class="fa-solid fa-water"></i> <span>播放專注白噪音 (雨聲)</span>
            </button>
            <button class="btn btn-outline" style="color: var(--line-strong); border-color: rgba(255,255,255,0.2); font-size: 0.9rem;" onclick="DashboardModule.closeFullscreenZenNap()">
              <i class="fa-solid fa-compress"></i> 退出 (ESC)
            </button>
          </div>
        </div>

        <!-- 中央大翻頁時鐘與倒數 -->
        <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; z-index: 10;">
          <div id="zenClockBig" style="font-size: 7.5rem; font-weight: bold; font-family: monospace; letter-spacing: 4px; color: var(--paper); text-shadow: 0 0 30px var(--indigo-soft);">
            ${new Date().toTimeString().slice(0, 5)}
          </div>
          <div style="font-size: 1.8rem; color: var(--indigo); margin-top: 10px; font-weight: 500;">
            距離午休結束 (13:00) 剩餘：<span id="zenCountdownTime" style="font-weight: bold; font-family: monospace;">--:--</span>
          </div>
          <div style="margin-top: 20px; font-size: 1.1rem; color: var(--ink-3); display: flex; align-items: center; gap: 8px;">
            <i class="fa-solid fa-bell"></i> 13:00 系統將自動播放溫柔鳥鳴甦醒鬧鐘 🕊️
          </div>
        </div>

        <!-- 底部微型秩序提示 -->
        <div style="text-align: center; color: var(--ink-2); font-size: 0.95rem; z-index: 10;">
          呢喃咖啡館 · 請保持安靜，讓身心充分休息 😴
        </div>

      </div>
    `;

    overlay.style.display = 'block';

    let alarmTriggered = false;

    const updateZen = () => {
      const now = new Date();
      const clockEl = document.getElementById('zenClockBig');
      if (clockEl) clockEl.textContent = now.toTimeString().slice(0, 5);

      const target = new Date();
      target.setHours(13, 0, 0, 0);

      const diffSecs = Math.floor((target - now) / 1000);
      const countEl = document.getElementById('zenCountdownTime');

      if (countEl) {
        if (diffSecs <= 0) {
          countEl.textContent = '00:00 (午休結束)';
          countEl.style.color = 'var(--moss)';

          if (!alarmTriggered) {
            alarmTriggered = true;
            AudioEngine.playGentleWakeup();
          }
        } else {
          const m = String(Math.floor(diffSecs / 60)).padStart(2, '0');
          const s = String(diffSecs % 60).padStart(2, '0');
          countEl.textContent = `${m}:${s}`;
        }
      }
    };

    updateZen();
    this.zenTimerId = setInterval(updateZen, 1000);
  },

  closeFullscreenZenNap() {
    const overlay = document.getElementById('zenNapOverlay');
    if (overlay) overlay.style.display = 'none';
    if (this.zenTimerId) clearInterval(this.zenTimerId);
    AudioEngine.stopWhiteNoise();
    this.zenNoiseActive = false;
  },

  toggleZenWhiteNoise() {
    this.zenNoiseActive = !this.zenNoiseActive;
    const btn = document.getElementById('zenWhiteNoiseBtn');
    if (this.zenNoiseActive) {
      AudioEngine.startWhiteNoise(0.04);
      if (btn) btn.innerHTML = '<i class="fa-solid fa-pause"></i> <span>暫停白噪音</span>';
    } else {
      AudioEngine.stopWhiteNoise();
      if (btn) btn.innerHTML = '<i class="fa-solid fa-water"></i> <span>播放專注白噪音 (雨聲)</span>';
    }
  },

  // -------------------------------------------------------------
  // 任務清單與逾期檢核
  // -------------------------------------------------------------

  checkIsOverdue(task) {
    if (!task || task.done) return false;
    if (!task.date) return false;
    const now = new Date();
    const taskDate = new Date(`${task.date}T${task.time || '23:59'}:00`);
    return now > taskDate;
  },

  toggleTaskDone(taskId) {
    const t = this.tasks.find(x => x.id === taskId);
    if (t) {
      t.done = !t.done;
      this.saveTasks();
      this.render();
    }
  },

  deleteTask(taskId) {
    this.tasks = this.tasks.filter(x => x.id !== taskId);
    this.saveTasks();
    this.render();
  },

  showAddTaskModal() {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `新增班務與提醒任務`;

    const todayStr = StorageManager.localDateStr();

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 12px; font-size: 0.95rem;">
        <div>
          <label style="font-weight: bold; display: block; margin-bottom: 4px;">任務說明：</label>
          <input type="text" id="taskTitleInput" class="form-control" placeholder="例如：16:00 前收齊家長同意書回條...">
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
          <div>
            <label style="font-weight: bold; display: block; margin-bottom: 4px;">截止日期：</label>
            <input type="date" id="taskDateInput" class="form-control" value="${todayStr}">
          </div>
          <div>
            <label style="font-weight: bold; display: block; margin-bottom: 4px;">截止時間：</label>
            <input type="time" id="taskTimeInput" class="form-control" value="16:00">
          </div>
        </div>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '確認新增';
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => { backdrop.classList.add('hidden'); };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;

    confirmBtn.onclick = () => {
      const title = document.getElementById('taskTitleInput').value.trim();
      const date = document.getElementById('taskDateInput').value;
      const time = document.getElementById('taskTimeInput').value;

      if (!title) return alert('請填寫任務說明！');

      this.tasks.push({
        id: 'task_' + Date.now(),
        title: title,
        date: date,
        time: time,
        done: false,
        priority: 'normal'
      });

      this.saveTasks();
      closeModal();
      this.render();
    };
  },

  // 獨立時間與課節資訊計算
  getIndependentDateTimeInfo() {
    const now = new Date();
    const day = now.getDay();
    const isWeekend = (day === 0 || day === 6);

    const rocYear = now.getFullYear() - 1911;
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const dayNames = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

    const rocDateStr = `民國 ${rocYear} 年 ${mm} 月 ${dd} 日`;
    const fullDateStr = `${mm}/${dd} (${dayNames[day]})`;
    const timeStr = now.toTimeString().slice(0, 8);

    const timetable = StorageManager.get(StorageManager.KEYS.TIMETABLE, StorageManager.getDefaultTimetable());
    const periods = timetable.periods || [];

    let currentPeriodText = '目前為非上課時段';
    let nextPeriodText = '今日無後續課程';
    let careMessage = '';

    const describe = (p) => {
      const lesson = TimetableModule.getLessonOn(StorageManager.localDateStr(now), p.period);
      const cls = lesson ? (`${lesson.className} ${lesson.subject}`.trim() || lesson.tag) : '空堂';
      return { cls, isFree: cls === '空堂' };
    };

    if (isWeekend) {
      careMessage = '週末好好休息充電，下週教學活力滿滿！✨';
    } else if (periods.length) {
      const curTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const currentIdx = periods.findIndex(p => curTime >= p.startTime && curTime < p.endTime);
      if (currentIdx >= 0) {
        const p = periods[currentIdx];
        currentPeriodText = `上課中：${p.name}（${p.startTime}–${p.endTime}）· ${describe(p).cls}`;
      } else if (curTime < periods[0].startTime) {
        currentPeriodText = '還沒開始上課';
      } else if (curTime >= periods[periods.length - 1].endTime) {
        currentPeriodText = '今天的課都上完了';
      } else {
        currentPeriodText = '下課時間';
      }
      // 下一節：時間在現在之後、第一個有排課的節次（中間的空堂一起帶出來）
      const upcoming = periods.filter(p => p.startTime > curTime);
      const nextLesson = upcoming.find(p => !describe(p).isFree);
      if (nextLesson) {
        const freeBefore = upcoming.indexOf(nextLesson);
        nextPeriodText = `${nextLesson.name}（${nextLesson.startTime}）· ${describe(nextLesson).cls}` +
          (freeBefore > 0 ? `（之前有 ${freeBefore} 節空堂）` : '');
      } else if (upcoming.length) {
        nextPeriodText = '今天後面都是空堂';
      }
      const hasAnyLesson = Object.values(timetable.grid || {}).some(c => c && c.className && c.className !== '空堂' && c.className !== '無課');
      if (!hasAnyLesson) nextPeriodText = '尚未填寫課表（到「課表與行事曆」填寫）';
    }

    return {
      rocDateStr,
      fullDateStr,
      timeStr,
      isWeekend,
      currentPeriodText,
      nextPeriodText,
      careMessage
    };
  },

  // 欠繳作業統計
  calculateMissingStats(targetClass) {
    // 和催繳單、缺交排行共用 ProgressModule.getMissingSummary()，數字才會一致
    const classNames = targetClass === 'ALL'
      ? Object.keys(StorageManager.get(StorageManager.KEYS.CLASSES, {}) || {})
      : [targetClass];
    const stats = { totalMissingCount: 0, correctingCount: 0, notStartedCount: 0, warningStudentCount: 0 };

    classNames.forEach(cls => {
      const summary = ProgressModule.getMissingSummary(cls);
      stats.totalMissingCount += summary.total;
      stats.correctingCount += summary.correctingCount;
      stats.notStartedCount += summary.notStartedCount;
      stats.warningStudentCount += Object.values(summary.missingMap).filter(items => items.length >= 3).length;
    });
    return stats;
  },

  changeSummaryClass(className) {
    this.selectedSummaryClass = className;
    this.render();
  },

  showMissingSummaryModal(targetClass) {
    if (typeof ProgressModule !== 'undefined' && typeof ProgressModule.showDashboardModal === 'function') {
      App.switchTab('progress');
      setTimeout(() => ProgressModule.showDashboardModal(targetClass), 150);
    }
  },

  // ---------------- 早自習點名 ----------------
  ATTENDANCE_STATUSES: [
    { key: 'present', label: '出席' },
    { key: 'absent', label: '缺席' },
    { key: 'late', label: '遲到' },
    { key: 'leave', label: '請假' },
    { key: 'official', label: '公假' }
  ],

  getAttendanceRecord(className) {
    const today = StorageManager.localDateStr();
    const all = StorageManager.get(StorageManager.KEYS.ATTENDANCE, {}) || {};
    const rec = all[className];
    if (rec && rec.date === today) return { date: today, marks: rec.marks || {}, note: rec.note || '' };
    return { date: today, marks: {}, note: '' };
  },

  saveAttendanceRecord(className, record) {
    const all = StorageManager.get(StorageManager.KEYS.ATTENDANCE, {}) || {};
    all[className] = record;
    StorageManager.set(StorageManager.KEYS.ATTENDANCE, all);
  },

  // 依點名結果產生回報文字
  buildAttendanceText(className, students, record) {
    const weekInfo = (typeof CalendarModule !== 'undefined') ? CalendarModule.getCurrentWeekInfo() : { weekIndex: 1 };
    const todayStr = new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' });
    const groups = { absent: [], late: [], leave: [], official: [] };
    students.forEach(st => {
      const status = record.marks[st.id];
      if (groups[status]) groups[status].push(`${st.number}號 ${st.name}`);
    });
    const notHere = groups.absent.length + groups.leave.length + groups.official.length;
    const lines = [
      `【${className} 早自習出缺席】`,
      `日期：${todayStr}（第 ${weekInfo.weekIndex} 週）`,
      `應到 ${students.length} 人，實到 ${students.length - notHere} 人`
    ];
    const labels = { absent: '缺席', late: '遲到', leave: '請假', official: '公假' };
    let anything = false;
    Object.keys(groups).forEach(k => {
      if (groups[k].length) { anything = true; lines.push(`${labels[k]}：${groups[k].join('、')}`); }
    });
    if (!anything) lines.push('全班到齊');
    if (record.note.trim()) lines.push(`備註：${record.note.trim()}`);
    return lines.join('\n');
  },

  // 「點名」：先在名單上標記，再複製回報文字（舊名稱保留，避免其他地方呼叫失敗）
  copyMorningAttendanceText(targetClass) {
    this.openAttendanceModal(targetClass);
  },

  openAttendanceModal(targetClass) {
    const className = targetClass && targetClass !== 'ALL' ? targetClass : StorageManager.getActiveClassName();
    const classes = StorageManager.get(StorageManager.KEYS.CLASSES, {});
    const students = [...(classes[className] || [])].sort((a, b) => (a.number || 0) - (b.number || 0));
    if (!className || students.length === 0) {
      App.toast('這個班級還沒有學生名單，請先到「班級管理」匯入名冊。');
      return;
    }

    const record = this.getAttendanceRecord(className);
    const statuses = this.ATTENDANCE_STATUSES;
    const backdrop = document.getElementById('modalBackdrop');
    const title = document.getElementById('modalTitle');
    const body = document.getElementById('modalBody');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const modalCard = document.getElementById('modalCard');
    if (!backdrop || !body) return;

    const classOptions = Object.keys(classes);
    title.textContent = '早自習點名';
    modalCard?.classList.add('modal-lg');
    body.innerHTML = `
      <div class="attendance-head">
        <select class="form-select inline-select" id="attendanceClassSelect">
          ${classOptions.map(c => `<option value="${escapeHtmlText(c)}" ${c === className ? 'selected' : ''}>${escapeHtmlText(c)}</option>`).join('')}
        </select>
        <span class="attendance-summary" id="attendanceSummary"></span>
      </div>
      <p class="attendance-hint">沒來的同學點一下名字切換：出席 → 缺席 → 遲到 → 請假 → 公假。每次點選都會自動存檔，今天之內再打開還在。</p>
      <div class="attendance-grid" id="attendanceGrid">
        ${students.map(st => `
          <button type="button" class="attendance-chip" data-id="${escapeHtmlText(st.id)}">
            <span class="attendance-no">${escapeHtmlText(st.number)}</span>
            <span class="attendance-name">${escapeHtmlText(st.name)}</span>
            <span class="attendance-status"></span>
          </button>`).join('')}
      </div>
      <div class="attendance-foot">
        <input type="text" class="form-control" id="attendanceNote" placeholder="備註（選填），例如：秩序良好、3 號 8:30 到校" value="${escapeHtmlText(record.note || '')}">
        <button type="button" class="btn btn-sm btn-outline" id="attendanceResetBtn">全部改回出席</button>
      </div>
      <pre class="attendance-preview" id="attendancePreview"></pre>
    `;

    const refresh = () => {
      body.querySelectorAll('.attendance-chip').forEach(chip => {
        const status = record.marks[chip.dataset.id] || 'present';
        chip.dataset.status = status;
        chip.querySelector('.attendance-status').textContent = status === 'present' ? '' : statuses.find(x => x.key === status).label;
      });
      const counts = {};
      // 只算現在名冊裡的人；移出名冊的學生紀錄還留著，匯回來時才接得上
      students.forEach(st => { const v = record.marks[st.id]; if (v) counts[v] = (counts[v] || 0) + 1; });
      const notHere = (counts.absent || 0) + (counts.leave || 0) + (counts.official || 0);
      body.querySelector('#attendanceSummary').textContent =
        `應到 ${students.length}・實到 ${students.length - notHere}` +
        statuses.slice(1).filter(x => counts[x.key]).map(x => `・${x.label} ${counts[x.key]}`).join('');
      body.querySelector('#attendancePreview').textContent = this.buildAttendanceText(className, students, record);
    };
    const save = () => this.saveAttendanceRecord(className, record);

    body.querySelector('#attendanceGrid').addEventListener('click', (e) => {
      const chip = e.target.closest('.attendance-chip');
      if (!chip) return;
      const id = chip.dataset.id;
      const idx = statuses.findIndex(x => x.key === (record.marks[id] || 'present'));
      const next = statuses[(idx + 1) % statuses.length].key;
      if (next === 'present') delete record.marks[id]; else record.marks[id] = next;
      save(); refresh();
    });
    body.querySelector('#attendanceNote').addEventListener('input', (e) => {
      record.note = e.target.value; save(); refresh();
    });
    body.querySelector('#attendanceResetBtn').addEventListener('click', () => {
      record.marks = {}; save(); refresh();
    });
    body.querySelector('#attendanceClassSelect').addEventListener('change', (e) => {
      this.openAttendanceModal(e.target.value);
    });

    confirmBtn.textContent = '複製回報文字';
    confirmBtn.onclick = () => {
      const text = this.buildAttendanceText(className, students, record);
      const done = () => App.toast(`已複製【${className}】出缺席回報，可以貼到 LINE 群組了。`);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => window.prompt('請手動複製以下文字：', text));
      } else {
        window.prompt('請手動複製以下文字：', text);
      }
    };
    cancelBtn.textContent = '關閉';
    cancelBtn.onclick = () => {
      backdrop.classList.add('hidden');
      modalCard?.classList.remove('modal-lg');
    };

    refresh();
    backdrop.classList.remove('hidden');
  },

  // ---------------- 備份提醒 ----------------
  backupReminderHtml() {
    const classes = StorageManager.get(StorageManager.KEYS.CLASSES, {}) || {};
    const ownClasses = Object.keys(classes).filter(c => c !== '501班');
    if (ownClasses.length === 0) return ''; // 只有示範資料時不提醒
    if (typeof CloudSync !== 'undefined' && CloudSync.isConfigured() && CloudSync.getState().email) return ''; // 已經用雲端同步
    const snoozeUntil = parseInt(localStorage.getItem('cozy_teacher_backup_snooze') || '0', 10) || 0;
    if (Date.now() < snoozeUntil) return '';
    const last = parseInt(localStorage.getItem('cozy_teacher_last_backup') || '0', 10) || 0;
    const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
    if (days !== null && days < 14) return '';
    const msg = days === null
      ? '這台電腦上的資料還沒有備份過。'
      : `上次備份是 ${days} 天前。`;
    return `
      <div class="backup-reminder">
        <i class="fa-solid fa-floppy-disk"></i>
        <span>${msg}資料只存在這台電腦的瀏覽器裡，換電腦或清除瀏覽紀錄就會看不到，建議下載一份備份檔存到雲端硬碟或隨身碟。</span>
        <div class="backup-reminder-actions">
          <button class="btn btn-sm btn-primary" onclick="App.backupAllData()">下載備份</button>
          <button class="btn btn-sm btn-outline" onclick="DashboardModule.snoozeBackupReminder()">一週後再提醒</button>
        </div>
      </div>`;
  },

  snoozeBackupReminder() {
    localStorage.setItem('cozy_teacher_backup_snooze', String(Date.now() + 7 * 86400000));
    this.render();
  }
};
