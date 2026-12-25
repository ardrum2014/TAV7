/**
 * 茶憩課堂 (Cozy Teacher Hub) - 主程式進入點 (v7.0)
 * 整合學期行事曆、夜市小遊戲、課堂進度平衡雷達、安全快照加分榜與全螢幕舒眠模式
 */
document.addEventListener('DOMContentLoaded', () => {
  // 0. 修正舊版預設資料（學期名稱誤植等）
  StorageManager.migrateLegacyData();

  // 1. 初始化頁籤切換
  initTabs();

  // 2. 初始化主題切換 (暗色/亮色)
  initTheme();

  // 3. 初始化全站雲端備份
  initCloudBackup();

  // 4. 初始化側邊欄時鐘
  initSidebarClock();

  // 5. 全域班級選單事件連動
  initGlobalClassSelector();

  // 6. 全域彈窗安全防護 (點擊背景或 ESC 鍵快速關閉，防止卡死)
  initGlobalModalGuard();

  // 7. 雲端同步（設定了 Google 用戶端 ID 才會出現）
  if (typeof CloudSync !== 'undefined') CloudSync.init();

  // 8. 初始化各大功能模組
  if (typeof CalendarModule !== 'undefined') CalendarModule.init();
  if (typeof DashboardModule !== 'undefined') {
    DashboardModule.init();
    DashboardModule.render();
  }
  if (typeof RosterModule !== 'undefined') RosterModule.init();
  if (typeof ScheduleModule !== 'undefined') ScheduleModule.init();
  if (typeof WheelModule !== 'undefined') WheelModule.init();
  if (typeof SeatingModule !== 'undefined') SeatingModule.init();
  if (typeof GroupsModule !== 'undefined') GroupsModule.init();
  if (typeof PointsModule !== 'undefined') PointsModule.init();
  if (typeof HomeworkModule !== 'undefined') HomeworkModule.init();
  if (typeof ProgressModule !== 'undefined') ProgressModule.init();
  if (typeof TimetableModule !== 'undefined') TimetableModule.init();
  if (typeof GamesModule !== 'undefined') GamesModule.init();
});

// 全域 App 輔助全域發射器
const App = {
  switchTab(targetTab) {
    try { sessionStorage.setItem('cozy_last_tab', targetTab); } catch (e) {}
    let mainTab = targetTab;
    let subAction = null;

    if (targetTab === 'calendar') {
      mainTab = 'timetable';
      subAction = () => TimetableModule.switchSubView('calendar');
    } else if (targetTab === 'games') {
      mainTab = 'wheel';
      subAction = () => WheelModule.switchSubView('poke');
    } else if (targetTab === 'groups') {
      mainTab = 'seating';
      subAction = () => SeatingModule.switchSubView('groups');
    }

    const navItems = document.querySelectorAll('.nav-item');
    const panels = document.querySelectorAll('.tab-panel');
    const homeLogo = document.getElementById('homeLogoBtn');

    homeLogo?.classList.toggle('active', mainTab === 'dashboard');
    navItems.forEach(i => i.classList.toggle('active', i.dataset.tab === mainTab));
    panels.forEach(p => p.classList.remove('active'));

    const panel = document.getElementById(mainTab);
    if (panel) panel.classList.add('active');

    if (mainTab === 'dashboard' && typeof DashboardModule !== 'undefined') {
      DashboardModule.render();
    } else if (mainTab === 'timetable' && typeof TimetableModule !== 'undefined') {
      if (subAction) {
        subAction();
      } else {
        TimetableModule.switchSubView(TimetableModule.activeSubTab || 'timetable');
      }
    } else if (mainTab === 'wheel' && typeof WheelModule !== 'undefined') {
      if (subAction) {
        subAction();
      } else {
        WheelModule.switchSubView(WheelModule.activeSubTab || 'wheel');
      }
    } else if (mainTab === 'seating' && typeof SeatingModule !== 'undefined') {
      if (subAction) {
        subAction();
      } else {
        SeatingModule.switchSubView(SeatingModule.activeSubTab || 'seating');
      }
    } else if (mainTab === 'progress' && typeof ProgressModule !== 'undefined') {
      if (typeof ProgressModule.collapseAll === 'function') {
        ProgressModule.collapseAll();
      }
      ProgressModule.render();
    } else if (mainTab === 'points' && typeof PointsModule !== 'undefined') {
      PointsModule.render();
    } else if (mainTab === 'roster' && typeof RosterModule !== 'undefined') {
      RosterModule.renderRosterTable();
    }

    document.getElementById('sidebar')?.classList.remove('show');
  },

  clearAllDataWithTripleGuard() {
    const confirm1 = confirm(
      "⚠️【第 1/3 關確認 - 刪除全站本機資料警告】\n\n" +
      "您確定要「一鍵抹除全站所有本機資料」嗎？\n\n" +
      "此動作將會清空：\n" +
      " 1. 所有班級名冊與學生資料\n" +
      " 2. 班級座位表與排座限制設定\n" +
      " 3. 隨機分組名冊與組長指派\n" +
      " 4. 個人加分與小組競賽排行榜\n" +
      " 5. 課程進度、章節與作業繳交紀錄\n" +
      " 6. 教師個人週課表與代課調課備註\n" +
      " 7. 學期行事曆、重大日程與課堂備忘錄\n" +
      " 8. 歷次段考加分快照存檔與遊戲卡池\n\n" +
      "只會清除呢喃咖啡館的資料，其他網站和工具的資料不受影響。\n\n" +
      "點擊「確定」將進入第 2 關驗證，點擊「取消」終止操作。"
    );
    if (!confirm1) return;

    const confirm2 = confirm(
      "🚨【第 2/3 關確認 - 資料無法復原警告】\n\n" +
      "請特別注意：一旦清空，所有本機儲存資料將【永久無法復原】！\n\n" +
      "建議您：如果尚未備份，請先點選側邊欄的「備份全站」下載 .json 檔案備份。\n\n" +
      "若您已經備份或確定不需要這些資料，請點擊「確定」進入最終確認關卡。"
    );
    if (!confirm2) return;

    const finalInput = prompt(
      "🛑【第 3/3 關最終確認 - 輸入防護驗證】\n\n" +
      "為防止誤觸，請在下方輸入框中填入：『清除所有資料』\n" +
      "（請精準輸入這 6 個字，系統才會正式執行全站重置清空）"
    );

    if (finalInput !== '清除所有資料') {
      alert('輸入不符，操作已取消。您的全站資料安全保留，未做任何修改。');
      return;
    }

    StorageManager.clearOwnData();
    alert('呢喃咖啡館的資料已經全部清除，接著會重新載入，回到剛開始的樣子。');
    location.reload();
  },

  // 全站資料完整備份（座位表、待辦事項、任務卡、主題等全部包含）
  backupAllData() {
    const backupData = StorageManager.buildBackup();
    const timestamp = StorageManager.getFormattedTimestamp();
    StorageManager.downloadTextFile(
      JSON.stringify(backupData, null, 2),
      `${timestamp}_呢喃咖啡館_全站資料完整備份.json`
    );
    localStorage.setItem('cozy_teacher_last_backup', String(Date.now()));
    if (typeof Onboarding !== 'undefined') Onboarding.checkProgress();
    if (typeof DashboardModule !== 'undefined' && document.getElementById('dashboard')?.classList.contains('active')) DashboardModule.render();

    setTimeout(() => {
      if (confirm('已成功下載全站備份檔！\n\n是否立即開啟 Google 雲端硬碟進行存檔備份？')) {
        window.open('https://drive.google.com/drive/my-drive', '_blank');
      }
    }, 300);
  },

  triggerRestore() {
    document.getElementById('cloudRestoreInput')?.click();
  },

  // 開啟系統設定與備份中心彈窗
  showSystemSettingsModal() {
    const semConfig = StorageManager.get(StorageManager.KEYS.SEMESTER_CONFIG, {
      schoolName: '我的學校',
      semesterName: '115學年度第1學期',
      startDate: '2026-08-31',
      endDate: '2027-01-20',
      totalWeeks: 21
    });

    const isDark = document.body.classList.contains('theme-cozy-dark');

    const modalTitle = document.getElementById('modalTitle');
    const modalBody = document.getElementById('modalBody');
    const modalFooter = document.getElementById('modalFooter');
    const modalBackdrop = document.getElementById('modalBackdrop');

    if (!modalTitle || !modalBody || !modalFooter || !modalBackdrop) return;

    const autoSwitchOn = App.getPref('autoClassSwitch', true);

    modalTitle.innerHTML = '<i class="fa-solid fa-gear"></i> 設定與備份';
    modalBody.innerHTML = `
      <div class="settings-modal-content">
        ${typeof CloudSync !== 'undefined' ? CloudSync.settingsCardHtml() : ''}

        <div class="card settings-card">
          <div class="settings-card-title"><span><i class="fa-solid fa-box-archive"></i> 備份檔</span></div>
          <p class="settings-card-note">把名冊、座位表、課表、加分、行事曆等全部資料存成一個檔案，或從檔案還原。</p>
          <div class="settings-card-actions">
            <button class="btn btn-secondary btn-sm" onclick="App.backupAllData()"><i class="fa-solid fa-download"></i> 下載備份檔</button>
            <button class="btn btn-outline btn-sm" onclick="App.triggerRestore()"><i class="fa-solid fa-upload"></i> 從備份檔還原</button>
          </div>
        </div>

        <div class="card settings-card">
          <div class="settings-card-title">
            <span><i class="fa-solid fa-school"></i> 學期</span>
            <button class="btn btn-sm btn-outline" onclick="App.hideModal(); App.switchTab('calendar'); setTimeout(() => CalendarModule.openSemesterSetupModal(), 200);">修改</button>
          </div>
          <p class="settings-card-note">
            ${escapeHtmlText(semConfig.schoolName || '我的學校')}・${escapeHtmlText(semConfig.semesterName || '115學年度第1學期')}<br>
            ${semConfig.startDate || '2026-08-31'} ～ ${semConfig.endDate || '2027-01-20'}（共 ${semConfig.totalWeeks || 21} 週）<br>
            校名、學期名稱和日期都可以按「修改」換成自己的。
          </p>
        </div>

        <div class="card settings-card">
          <div class="settings-card-title"><span><i class="fa-solid fa-sliders"></i> 使用偏好</span></div>
          <label class="settings-toggle">
            <input type="checkbox" ${autoSwitchOn ? 'checked' : ''} onchange="App.setPref('autoClassSwitch', this.checked)">
            <span>上課時依課表自動切換到該節的班級</span>
          </label>
          <label class="settings-toggle">
            <input type="checkbox" ${isDark ? 'checked' : ''} onchange="App.toggleTheme()">
            <span>深色模式</span>
          </label>
        </div>

        <div class="card settings-card settings-card-danger">
          <div class="settings-card-title"><span><i class="fa-solid fa-triangle-exclamation"></i> 清除資料</span></div>
          <div class="settings-card-actions">
            <button class="btn btn-outline btn-sm" onclick="App.hideModal(); Onboarding.clearDemoData();">只清除示範資料</button>
            <button class="btn btn-outline-danger btn-sm" onclick="App.clearAllDataWithTripleGuard()"><i class="fa-solid fa-trash-can"></i> 清空全部資料</button>
          </div>
        </div>
      </div>
    `;

    // 共用彈窗的「確定／取消」按鈕要保留給其他功能使用，這裡只改文字與動作，不可整個換掉
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    if (confirmBtn) {
      confirmBtn.textContent = '關閉';
      confirmBtn.onclick = () => App.hideModal();
    }
    if (cancelBtn) cancelBtn.classList.add('hidden');

    modalBackdrop.classList.remove('hidden');
  },

  // 個人偏好（只存在這台電腦，不進備份）
  getPref(name, fallback) {
    const prefs = StorageManager.get('cozy_teacher_prefs', {}) || {};
    return name in prefs ? prefs[name] : fallback;
  },

  setPref(name, value) {
    const prefs = StorageManager.get('cozy_teacher_prefs', {}) || {};
    prefs[name] = value;
    StorageManager.set('cozy_teacher_prefs', prefs);
  },

  // 右下角小提示（取代「已成功…」這類需要按確定的對話框）
  // options: { type: 'ok' | 'warn', duration: 毫秒, actionLabel: '復原', onAction: function }
  toast(message, options = {}) {
    let stack = document.getElementById('toastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'toastStack';
      stack.className = 'toast-stack';
      stack.setAttribute('role', 'status');
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    const item = document.createElement('div');
    item.className = `toast-item ${options.type === 'warn' ? 'toast-warn' : ''}`;
    const text = document.createElement('span');
    text.textContent = message;
    item.appendChild(text);
    let timer = null;
    const close = () => {
      clearTimeout(timer);
      item.classList.add('toast-leave');
      setTimeout(() => item.remove(), 250);
    };
    if (options.actionLabel && typeof options.onAction === 'function') {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'toast-action';
      action.textContent = options.actionLabel;
      action.addEventListener('click', () => {
        if (action.disabled || options.onAction() === false) return; // 回傳 false：還不能做，提示先留著
        action.disabled = true;
        close();
      });
      item.appendChild(action);
    }
    stack.appendChild(item);
    timer = setTimeout(close, options.duration || (options.actionLabel ? 6000 : 3200));
    return close;
  },

  // onAction 可以回傳 Promise；得到 false 表示老師先不復原，提示會再出現一次，等一下還按得到
  // 附「復原」的提示。同一個模組（owner）一次只留一則：新的出現時上一則先收起來，免得分不清、互相蓋掉
  undoToast(owner, message, options) {
    owner.closeUndoToast?.();
    owner.closeUndoToast = App.toast(message, {
      actionLabel: '復原',
      ...options,
      onAction: () => {
        // 視窗裡可能有填到一半的東西，先不要換掉底下的資料
        if (!document.getElementById('modalBackdrop')?.classList.contains('hidden')) {
          App.toast('請先關閉目前的視窗，再按「復原」。', { type: 'warn' });
          return false;
        }
        Promise.resolve(options.onAction()).then(result => {
          if (result === false) App.undoToast(owner, message, { ...options, duration: 30000 });
        });
      }
    });
  },

  hideModal() {
    document.getElementById('modalBackdrop')?.classList.add('hidden');
    resetSharedModalChrome();
  },

  // 用網站自己的視窗取代瀏覽器的 prompt()。回傳 Promise：按確定得到 { 欄位名: 值 }，取消得到 null。
  // fields: [{ name, label, value, placeholder, type, required }]
  askForm({ title, fields, confirmText = '確定', hint = '' }) {
    const backdrop = document.getElementById('modalBackdrop');
    const body = document.getElementById('modalBody');
    const titleEl = document.getElementById('modalTitle');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const escapeAttr = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

    // 已經有視窗開著（或頁面缺元件）時，退回瀏覽器內建輸入框，避免蓋掉正在用的視窗
    if (!backdrop || !body || !backdrop.classList.contains('hidden')) {
      const result = {};
      for (const f of fields) {
        const v = window.prompt(f.label, f.value ?? '');
        if (v === null && f.required !== false) return Promise.resolve(null);
        result[f.name] = (v ?? '').trim();
      }
      return Promise.resolve(result);
    }

    return new Promise(resolve => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        resolve(value);
      };
      const observer = new MutationObserver(() => {
        if (backdrop.classList.contains('hidden')) finish(null);
      });

      titleEl.textContent = title;
      body.innerHTML = `
        <form class="ask-form" novalidate>
          ${hint ? `<p class="ask-form-hint">${hint}</p>` : ''}
          ${fields.map((f, i) => `
            <label class="ask-form-field">
              <span>${f.label}</span>
              <input class="form-control" name="${f.name}" type="${f.type || 'text'}" value="${escapeAttr(f.value)}" placeholder="${escapeAttr(f.placeholder)}" autocomplete="off" ${i === 0 ? 'data-first' : ''}>
            </label>`).join('')}
          <div class="ask-form-error" aria-live="polite"></div>
          <button type="submit" hidden></button>
        </form>`;
      const form = body.querySelector('form');
      const submit = () => {
        const values = {};
        fields.forEach(f => { values[f.name] = (form.elements[f.name].value || '').trim(); });
        const missing = fields.find(f => f.required !== false && !values[f.name]);
        if (missing) {
          form.querySelector('.ask-form-error').textContent = `請填寫「${missing.label.replace(/[：:]$/, '')}」。`;
          form.elements[missing.name].focus();
          return;
        }
        finish(values);
        App.hideModal();
      };
      form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
      confirmBtn.textContent = confirmText;
      confirmBtn.onclick = submit;
      cancelBtn.textContent = '取消';
      cancelBtn.onclick = () => App.hideModal();

      backdrop.classList.remove('hidden');
      observer.observe(backdrop, { attributes: true, attributeFilter: ['class'] });
      setTimeout(() => { const first = form.querySelector('[data-first]'); first?.focus(); first?.select?.(); }, 30);
    });
  },

  // 用網站自己的視窗取代瀏覽器的 confirm()。回傳 Promise：'confirm'、'alt'（有給 altText 才有）或 null（取消）。
  // html 裡若有學生姓名、檔名等內容，呼叫端要先用 escapeHtmlText() 處理
  askConfirm({ title, html, confirmText = '確定', cancelText = '取消', altText = '' }) {
    const backdrop = document.getElementById('modalBackdrop');
    const body = document.getElementById('modalBody');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');

    // 已經有視窗開著時，退回瀏覽器內建的確認框，避免蓋掉正在用的視窗
    if (!backdrop || !body || !backdrop.classList.contains('hidden')) {
      const plain = document.createElement('div');
      plain.innerHTML = html.replace(/<\/(p|li|b)>/g, '\n');
      const text = plain.textContent.replace(/[ \t]*\n\s*/g, '\n').trim();
      return Promise.resolve(window.confirm(`${title}\n\n${text}\n\n「確定」＝${confirmText}`) ? 'confirm' : null);
    }

    return new Promise(resolve => {
      let altBtn = null;
      const finish = (value) => {
        observer.disconnect();
        altBtn?.remove();
        App.hideModal();
        resolve(value);
      };
      const observer = new MutationObserver(() => {
        if (backdrop.classList.contains('hidden')) finish(null);
      });

      document.getElementById('modalTitle').textContent = title;
      body.innerHTML = html;
      confirmBtn.textContent = confirmText;
      confirmBtn.onclick = () => finish('confirm');
      cancelBtn.textContent = cancelText;
      cancelBtn.onclick = () => finish(null);
      if (altText) {
        altBtn = document.createElement('button');
        altBtn.type = 'button';
        altBtn.className = 'btn btn-outline';
        altBtn.textContent = altText;
        altBtn.onclick = () => finish('alt');
        confirmBtn.before(altBtn);
      }

      backdrop.classList.remove('hidden');
      observer.observe(backdrop, { attributes: true, attributeFilter: ['class'] });
      setTimeout(() => confirmBtn.focus(), 30);
    });
  },

  async askText(title, label, value = '', placeholder = '') {
    const res = await App.askForm({ title, fields: [{ name: 'v', label, value, placeholder }] });
    return res ? res.v : null;
  },

  // 護眼暖暗模式切換
  toggleTheme() {
    const isDark = document.body.classList.toggle('theme-cozy-dark');
    StorageManager.set(StorageManager.KEYS.THEME, isDark ? 'dark' : 'light');

    const updateBtn = (btn) => {
      if (!btn) return;
      const span = btn.querySelector('span');
      const icon = btn.querySelector('i');
      if (span) span.textContent = isDark ? '暖亮模式' : '暖暗模式';
      if (icon) icon.className = isDark ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    };

    updateBtn(document.getElementById('topThemeToggleBtn'));
  }
};

// 頁籤導覽
function initTabs() {
  const navItems = document.querySelectorAll('.nav-item');
  navItems.forEach(btn => {
    btn.addEventListener('click', () => {
      App.switchTab(btn.dataset.tab);
    });
  });

  // 手機版側邊欄切換
  document.getElementById('sidebarToggle')?.addEventListener('click', () => {
    document.getElementById('sidebar')?.classList.toggle('show');
  });

  // 全域音效開關：由按鈕上的 onclick="AudioEngine.toggleMute()" 處理（上方工具列與計時膠囊共用）
}

// 全站資料一鍵備份與匯入還原
function initCloudBackup() {
  // 備份全站至 JSON 檔（與設定中心的「備份全站資料」相同）
  document.getElementById('cloudBackupAllBtn')?.addEventListener('click', () => App.backupAllData());

  // 匯入還原全站 JSON 備份檔
  document.getElementById('cloudRestoreInput')?.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const backupData = JSON.parse(event.target.result);
        if (!backupData || typeof backupData !== 'object') {
          return alert('備份檔案格式不正確！');
        }

        const exportInfo = backupData.exportDate ? `\n備份時間：${new Date(backupData.exportDate).toLocaleString('zh-TW')}` : '';
        if (confirm(`確定要將【${file.name}】全站備份檔還原至本機嗎？${exportInfo}\n\n⚠️ 這台電腦上目前的名冊、座位表、加分、課表等資料，會被備份檔的內容覆蓋。`)) {
          const restored = StorageManager.restoreBackup(backupData);
          if (restored === 0) {
            return alert('這個檔案裡沒有可還原的資料，請確認選擇的是本網站下載的全站備份檔 (.json)。');
          }

          localStorage.setItem('cozy_teacher_last_backup', String(Date.now()));
          localStorage.setItem('cozy_teacher_onboarded', '1');
          localStorage.setItem('cozy_teacher_getting_started_hidden', '1');
          alert('全站資料已成功完整還原！網頁將自動重新載入。');
          window.location.reload();
        }
      } catch (err) {
        alert(err && err.name === 'QuotaExceededError'
          ? '還原失敗：瀏覽器儲存空間不足。'
          : '還原失敗：無法解析該 JSON 備份檔案。');
        console.error(err);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });
}

// 主題切換 (Cozy Light <-> Cozy Dark)
function initTheme() {
  const btn = document.getElementById('themeToggleBtn');
  const topBtn = document.getElementById('topThemeToggleBtn');
  const savedTheme = StorageManager.get(StorageManager.KEYS.THEME, 'light');

  const updateUI = (isDark) => {
    [btn, topBtn].forEach(b => {
      if (!b) return;
      const span = b.querySelector('span');
      const icon = b.querySelector('i');
      if (span) span.textContent = isDark ? '暖亮模式' : '暖暗模式';
      if (icon) icon.className = isDark ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    });
  };

  if (savedTheme === 'dark') {
    document.body.classList.add('theme-cozy-dark');
    updateUI(true);
  }
}

// 側邊欄即時時鐘
function initSidebarClock() {
  const clockEl = document.getElementById('sidebarClock');
  const dateEl = document.getElementById('sidebarDate');

  const update = () => {
    const now = new Date();
    const dateStr = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
    const timeStr = now.toTimeString().split(' ')[0];

    if (dateEl) dateEl.textContent = dateStr;
    if (clockEl) clockEl.textContent = timeStr;
  };
  update();
  setInterval(update, 1000);
}

// 全域班級選單變更
function initGlobalClassSelector() {
  const select = document.getElementById('globalClassSelect');
  select?.addEventListener('change', (e) => {
    changeActiveClassWithGuard(e.target.value, select);
  });
}

// 切換班級全域防護機制 (若有進行中活動跳出確認提醒)
function changeActiveClassWithGuard(newClass, selectElementToRevert = null) {
  const currentClass = StorageManager.getActiveClassName();
  if (newClass === currentClass) return;

  const allClasses = StorageManager.get(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses()) || {};
  if (!allClasses[newClass]) {
    alert(`名冊中還沒有「${newClass}」。\n\n請先到「班級管理」新增這個班級或匯入名冊，再切換過去。`);
    if (selectElementToRevert) selectElementToRevert.value = currentClass;
    return;
  }

  // 名冊編輯到一半：先問要不要儲存，再換班
  if (RosterModule.isEditing()) {
    RosterModule.leaveEditing().then(ok => {
      if (ok) changeActiveClassWithGuard(newClass, selectElementToRevert);
      else if (selectElementToRevert) selectElementToRevert.value = currentClass;
    });
    return;
  }

  let isRunning = false;
  let runningFeatureName = '';

  if (typeof WheelModule !== 'undefined' && WheelModule.isSpinning) {
    isRunning = true;
    runningFeatureName = '幸運輪盤抽籤';
  } else if (typeof ScheduleModule !== 'undefined' && ScheduleModule.isRunning) {
    isRunning = true;
    runningFeatureName = '課堂提醒與計時器';
  }

  if (isRunning) {
    const confirmSwitch = confirm(`【${runningFeatureName}】目前正在進行中！\n\n切換班級會先中斷（計時器會暫停），確定要將班級切換至「${newClass}」嗎？`);
    if (!confirmSwitch) {
      if (selectElementToRevert) {
        selectElementToRevert.value = currentClass;
      }
      return;
    }

    if (typeof WheelModule !== 'undefined' && WheelModule.isSpinning) {
      WheelModule.isSpinning = false;
      WheelModule.hideWinnerOverlay();
    }
    if (typeof ScheduleModule !== 'undefined' && ScheduleModule.isRunning) {
      ScheduleModule.toggleTimer(); // 計時中呼叫一次即為「暫停」，保留剩餘時間
    }
  }

  StorageManager.set(StorageManager.KEYS.ACTIVE_CLASS, newClass);

  const globalSelect = document.getElementById('globalClassSelect');
  const rosterSelect = document.getElementById('rosterClassSelect');
  if (globalSelect) globalSelect.value = newClass;
  if (rosterSelect) rosterSelect.value = newClass;

  window.dispatchEvent(new CustomEvent('rosterUpdated', { detail: { className: newClass } }));
}

// 共用彈窗關閉後，把「確定／取消／關閉」按鈕恢復成預設狀態
// （有些功能會暫時隱藏按鈕或改寫樣式，若不恢復，下一個打開的彈窗會少了按鈕而無法儲存）
function resetSharedModalChrome() {
  const backdrop = document.getElementById('modalBackdrop');
  if (!backdrop || !backdrop.classList.contains('hidden')) return; // 已經有新的彈窗打開了，不要動它
  backdrop.style.display = '';
  const confirmBtn = document.getElementById('modalConfirmBtn');
  const cancelBtn = document.getElementById('modalCancelBtn');
  const closeBtn = document.getElementById('modalCloseBtn');
  if (confirmBtn) {
    confirmBtn.style.display = '';
    confirmBtn.classList.remove('hidden');
    confirmBtn.className = 'btn btn-primary';
    confirmBtn.textContent = '確定';
    confirmBtn.disabled = false;
  }
  if (cancelBtn) {
    cancelBtn.style.display = '';
    cancelBtn.classList.remove('hidden');
    cancelBtn.textContent = '取消';
  }
  if (closeBtn) closeBtn.style.display = '';
}

// 全域彈窗安全守護 (點擊背景空白處或按 ESC 鍵立即關閉，永不卡死)
function initGlobalModalGuard() {
  const backdrop = document.getElementById('modalBackdrop');
  const modalCard = document.getElementById('modalCard');
  const cancelBtn = document.getElementById('modalCancelBtn');

  if (backdrop) {
    backdrop.addEventListener('click', (e) => {
      // 只有點擊背景深色遮罩本身時才觸發關閉（點擊卡片內部不關閉）
      if (e.target === backdrop) {
        backdrop.classList.add('hidden');
        if (modalCard) modalCard.classList.remove('modal-xl', 'modal-lg');
        if (cancelBtn) cancelBtn.classList.remove('hidden');
      }
    });
  }

  // 右上角 × 一律可以關閉彈窗（個別功能若另有 onclick 也會一併執行）
  document.getElementById('modalCloseBtn')?.addEventListener('click', () => {
    if (backdrop) backdrop.classList.add('hidden');
    if (modalCard) modalCard.classList.remove('modal-xl', 'modal-lg');
  });

  // 不論彈窗是由哪個功能關閉的，關閉後都恢復共用按鈕
  if (backdrop && typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => resetSharedModalChrome())
      .observe(backdrop, { attributes: true, attributeFilter: ['class'] });
  }

  // 全域 ESC 快捷鍵防護
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Esc') {
      if (backdrop && !backdrop.classList.contains('hidden')) {
        backdrop.classList.add('hidden');
        if (modalCard) modalCard.classList.remove('modal-xl', 'modal-lg');
        if (cancelBtn) cancelBtn.classList.remove('hidden');
      }
    }
  });
}


// 模組是否正在編輯（有的模組用函式回報，有的用 true／false）
function isModuleEditing(module) {
  return typeof module.isEditing === 'function' ? !!module.isEditing() : !!module.isEditing;
}

// =====================================================================
// 上課自動切換班級：每節課開始前 10 分鐘起，依課表切到該節的班級
// - 每一節只自動切一次；老師之後手動切換，不會被切回來
// - 有代課、調課設定時以當天的異動為準；別人幫我代課的節次不切換
// - 計時器或輪盤進行中、或有視窗開著時，不打斷老師
// - 名冊編輯到一半，或正停在座位、分組頁編輯時先不換，編輯結束後再檢查
// =====================================================================
const AutoClassSwitch = {
  EARLY_MINUTES: 10,
  STATE_KEY: 'cozy_teacher_auto_switch_last',

  init() {
    setTimeout(() => this.check(), 1500);
    setInterval(() => this.check(), 20000);
  },

  toMinutes(hhmm) {
    const [h, m] = String(hhmm || '').split(':').map(n => parseInt(n, 10));
    return (h || 0) * 60 + (m || 0);
  },

  findRosterClassName(name) {
    const classes = StorageManager.get(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses()) || {};
    if (!name) return null;
    if (classes[name]) return name;
    const withSuffix = name.endsWith('班') ? name.slice(0, -1) : name + '班';
    return classes[withSuffix] ? withSuffix : null;
  },

  // 回傳 { period, className, dateStr } 或 null
  currentLesson(now = new Date()) {
    const day = now.getDay();
    if (day === 0 || day === 6) return null;
    const timetable = StorageManager.get(StorageManager.KEYS.TIMETABLE, StorageManager.getDefaultTimetable()) || {};
    const periods = timetable.periods || [];
    const minutes = now.getHours() * 60 + now.getMinutes();
    const period = periods.find(p =>
      minutes >= this.toMinutes(p.startTime) - this.EARLY_MINUTES && minutes <= this.toMinutes(p.endTime)
    );
    if (!period) return null;

    const dateStr = StorageManager.localDateStr(now);
    if (typeof CalendarModule !== 'undefined' && typeof CalendarModule.getEventsForDate === 'function') {
      const events = CalendarModule.getEventsForDate(dateStr) || [];
      if (events.some(e => e.type === 'holiday')) return null;
    }

    const lesson = TimetableModule.getLessonOn(dateStr, period.period);
    if (!lesson || !lesson.className) return null;
    return { period, className: lesson.className, dateStr };
  },

  // 座位和分組每一步都已存檔，老師離開那一頁就不用再等
  isEditing() {
    const onSeatingPage = document.getElementById('seating')?.classList.contains('active');
    const seatingModule = SeatingModule.activeSubTab === 'groups' ? GroupsModule : SeatingModule;
    return RosterModule.isEditing() || (!!onSeatingPage && seatingModule.isEditing());
  },

  // 課表的節次編號變了，「這一節已經換過班」的紀錄跟著改；newNumber(舊編號) 沒有值就清掉
  renumber(newNumber) {
    this.waitingKey = null;
    const [dateStr, period] = (localStorage.getItem(this.STATE_KEY) || '').split('_');
    if (!period) return;
    const next = newNumber(Number(period));
    if (next) localStorage.setItem(this.STATE_KEY, `${dateStr}_${next}`);
    else localStorage.removeItem(this.STATE_KEY);
  },

  check() {
    if (!App.getPref('autoClassSwitch', true)) return;
    const lesson = this.currentLesson();
    if (!lesson) return;

    const key = `${lesson.dateStr}_${lesson.period.period}`;
    if (localStorage.getItem(this.STATE_KEY) === key) return;

    // 老師正在操作時先不切，稍後再檢查
    const modalOpen = !document.getElementById('modalBackdrop')?.classList.contains('hidden');
    const busy = (typeof ScheduleModule !== 'undefined' && ScheduleModule.isRunning) ||
                 (typeof WheelModule !== 'undefined' && WheelModule.isSpinning);
    if (modalOpen || busy) return;

    const target = this.findRosterClassName(lesson.className);
    const previous = StorageManager.getActiveClassName();
    if (target && target !== previous && this.isEditing()) {
      if (this.waitingKey !== key) {
        this.waitingKey = key; // 每一節只提醒一次
        App.toast(`${TimetableModule.periodLabel(lesson.period.period)}上 ${target}。您還在編輯 ${previous}，編輯結束後會自動切換班級。`, { duration: 6000 });
      }
      return;
    }

    localStorage.setItem(this.STATE_KEY, key);
    if (!target) return; // 名冊裡沒有這個班（例如社團、代理課），不切換
    if (previous === target) return;

    changeActiveClassWithGuard(target);
    App.toast(`${TimetableModule.periodLabel(lesson.period.period)}上 ${target}，已自動切換班級。`, {
      actionLabel: '復原',
      onAction: () => changeActiveClassWithGuard(previous)
    });
  }
};

// =====================================================================
// 投影模式：投影給學生看時，隱藏缺交、備忘、待辦、名冊等個資
// =====================================================================
const ProjectionMode = {
  init() {
    this.apply(App.getPref('projectionMode', false));
  },

  toggle() {
    const next = !document.body.classList.contains('projection-mode');
    App.setPref('projectionMode', next);
    this.apply(next);
    App.toast(next ? '已開啟投影模式：學生個資相關內容已隱藏。' : '已關閉投影模式。');
  },

  apply(on) {
    document.body.classList.toggle('projection-mode', !!on);
    const btn = document.getElementById('projectionModeBtn');
    if (btn) {
      btn.classList.toggle('active', !!on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      const label = btn.querySelector('.btn-label');
      if (label) label.textContent = on ? '投影中' : '投影模式';
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  ProjectionMode.init();
  AutoClassSwitch.init();
});

// 「更多」選單：點了裡面的項目或點選單外面就自動收起
document.addEventListener('click', (e) => {
  document.querySelectorAll('details.more-menu[open]').forEach(menu => {
    const clickedItem = e.target.closest('.more-menu-item');
    if (!menu.contains(e.target) || (clickedItem && menu.contains(clickedItem))) {
      menu.removeAttribute('open');
    }
  });
});


// =====================================================================
// 多個分頁同時開啟時的資料同步
// 另一個分頁改了資料：這個分頁若閒置就自動重新整理（停留在原本的頁面）；
// 若正在計時、抽籤、編輯或有視窗開著，就只提醒，不打斷上課。
// 避免舊分頁拿著過期資料存檔，把另一個分頁的修改蓋掉。
// =====================================================================
const CrossTabSync = {
  timer: null,
  warned: false,

  isBusy() {
    const modalOpen = !document.getElementById('modalBackdrop')?.classList.contains('hidden');
    return modalOpen ||
      (typeof ScheduleModule !== 'undefined' && ScheduleModule.isRunning) ||
      (typeof WheelModule !== 'undefined' && WheelModule.isSpinning) ||
      [RosterModule, SeatingModule, GroupsModule, TimetableModule].some(isModuleEditing) ||
      (typeof MiniTimer !== 'undefined' && MiniTimer.isOpen());
  },

  handle(e) {
    if (!e.key || !Object.values(StorageManager.BACKUP_FIELDS).includes(e.key)) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (!this.isBusy()) {
        location.reload();
      } else if (!this.warned) {
        this.warned = true;
        App.toast('另一個分頁修改了資料。為避免互相覆蓋，請在目前的操作結束後重新整理這一頁。', {
          type: 'warn', duration: 20000, actionLabel: '重新整理', onAction: () => location.reload()
        });
      }
    }, 400);
  }
};
window.addEventListener('storage', (e) => CrossTabSync.handle(e));

// 重新整理後回到原本所在的頁面
document.addEventListener('DOMContentLoaded', () => {
  let lastTab = null;
  try { lastTab = sessionStorage.getItem('cozy_last_tab'); } catch (e) {}
  if (lastTab && lastTab !== 'dashboard') {
    setTimeout(() => { try { App.switchTab(lastTab); } catch (e) {} }, 50);
  }
});
