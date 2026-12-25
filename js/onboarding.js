/**
 * 第一次使用的引導，以及「清除示範資料」
 */
const Onboarding = {
  DONE_KEY: 'cozy_teacher_onboarded',

  // 在其他功能初始化（可能寫入預設資料）之前就先判斷是不是第一次打開
  firstVisit: !localStorage.getItem('cozy_teacher_onboarded') && !localStorage.getItem('cozy_teacher_classes'),

  init() {
    if (this.firstVisit) setTimeout(() => this.show(), 600);
    this._lastDone = this.getSteps().filter(s => s.done).map(s => s.id);
    // 第一次載入這個版本時，名冊和課表都已經設定好（舊使用者升級、或在新電腦還原備份）→ 不顯示新手清單
    if (!localStorage.getItem('cozy_teacher_gs_seen')) {
      localStorage.setItem('cozy_teacher_gs_seen', '1');
      if (this._lastDone.includes('roster') && this._lastDone.includes('timetable')) localStorage.setItem(this.HIDE_KEY, '1');
    }
    window.addEventListener('cozyDataChanged', () => this.checkProgress());
  },

  markDone() {
    localStorage.setItem(this.DONE_KEY, '1');
  },

  // ---------------- 新手上路清單（首頁卡片） ----------------
  HIDE_KEY: 'cozy_teacher_getting_started_hidden',
  SEATING_FLAG: 'cozy_teacher_seating_saved_by_user',
  _lastDone: null,
  _checkTimer: null,

  ownClasses() {
    const classes = StorageManager.get(StorageManager.KEYS.CLASSES, {}) || {};
    return Object.keys(classes).filter(c => c !== '501班' && (classes[c] || []).length > 0);
  },

  getSteps() {
    const own = this.ownClasses();
    const timetable = StorageManager.get(StorageManager.KEYS.TIMETABLE, null) || {};
    const hasLesson = Object.values(timetable.grid || {}).some(c => c && own.includes(c.className));
    const cloudReady = typeof CloudSync !== 'undefined' && CloudSync.isConfigured();
    const cloudOn = cloudReady && !!CloudSync.getState().email;
    const backedUp = !!localStorage.getItem('cozy_teacher_last_backup');
    return [
      {
        id: 'roster', title: '匯入班級名冊', done: own.length > 0,
        desc: '在「班級管理」按「匯入名冊」，選學校匯出的 Excel，一次可以匯入好幾個班。',
        btn: '前往班級管理', go: () => App.switchTab('roster')
      },
      {
        id: 'timetable', title: '填寫課表', done: hasLesson,
        desc: '點格子，上方直接選班級；連堂或每週固定的節次可以一次勾選。填好後，每節課開始時會自動切換到該班。',
        btn: '開始填課表',
        go: () => {
          App.switchTab('timetable');
          if (typeof TimetableModule !== 'undefined' && !TimetableModule.isEditing) TimetableModule.toggleEdit();
        }
      },
      {
        id: 'seating', title: '排座位', done: !!localStorage.getItem(this.SEATING_FLAG),
        desc: '按「隨機編排座位」或拖曳學生調整位置，最後按「儲存座位表」。抽籤、分組都會用到座位表。',
        btn: '前往座位表', go: () => { App.switchTab('seating'); SeatingModule.switchSubView?.('seating'); }
      },
      cloudReady ? {
        id: 'data', title: '用 Google 帳號同步', done: cloudOn,
        desc: '登入學校帳號後，資料會自動存到您的雲端硬碟，換電腦登入同一個帳號就會回來。',
        btn: '登入 Google', go: () => CloudSync.connectWithGuide()
      } : {
        id: 'data', title: '下載第一份備份', done: backedUp,
        desc: '資料只存在這台電腦的瀏覽器裡。下載備份檔存到雲端硬碟或隨身碟，換電腦時在歡迎畫面按「匯入備份檔」就能取回。',
        btn: '下載備份', go: () => App.backupAllData()
      }
    ];
  },

  isChecklistVisible() {
    if (!localStorage.getItem(this.DONE_KEY)) return false;      // 歡迎畫面還沒看過
    if (localStorage.getItem(this.HIDE_KEY)) return false;       // 老師自己關掉，或已全部完成
    return true;
  },

  checklistHtml() {
    if (!this.isChecklistVisible()) return '';
    const steps = this.getSteps();
    const doneCount = steps.filter(s => s.done).length;
    if (doneCount === steps.length) return '';
    const nextIdx = steps.findIndex(s => !s.done);
    return `
      <section class="getting-started" aria-label="新手上路">
        <div class="getting-started-head">
          <b>新手上路</b>
          <span class="getting-started-count">${doneCount} / ${steps.length} 完成</span>
          <button type="button" class="getting-started-hide" onclick="Onboarding.hideChecklist()">不用再顯示</button>
        </div>
        <ol class="getting-started-steps">
          ${steps.map((st, i) => `
            <li class="${st.done ? 'is-done' : ''} ${i === nextIdx ? 'is-next' : ''}">
              <span class="getting-started-mark">${st.done ? '<i class="fa-solid fa-check"></i>' : i + 1}</span>
              <div class="getting-started-text">
                <b>${st.title}</b>
                ${st.done ? '' : `<span>${st.desc}</span>`}
              </div>
              ${st.done ? '' : `<button type="button" class="btn btn-sm ${i === nextIdx ? 'btn-primary' : 'btn-outline'}" onclick="Onboarding.goStep('${st.id}')">${st.btn}</button>`}
            </li>`).join('')}
        </ol>
      </section>`;
  },

  goStep(id) {
    const step = this.getSteps().find(s => s.id === id);
    if (step) step.go();
  },

  hideChecklist() {
    localStorage.setItem(this.HIDE_KEY, '1');
    App.toast('已隱藏新手上路。之後可以在「網站說明」查看各功能的用法。');
    if (typeof DashboardModule !== 'undefined') DashboardModule.render();
  },

  // 資料有變動時檢查：剛完成一個步驟就提示下一步
  checkProgress() {
    clearTimeout(this._checkTimer);
    this._checkTimer = setTimeout(() => {
      const steps = this.getSteps();
      const doneIds = steps.filter(s => s.done).map(s => s.id);
      const before = this._lastDone;
      this._lastDone = doneIds;
      if (!before || !this.isChecklistVisible()) return;
      const newly = steps.find(s => s.done && !before.includes(s.id));
      if (!newly) return;
      const next = steps.find(s => !s.done);
      if (!next) {
        localStorage.setItem(this.HIDE_KEY, '1');
        App.toast('新手上路全部完成！之後打開網站，首頁就是今天的課表與班級狀況。', { duration: 6000 });
      } else {
        App.toast(`「${newly.title}」完成了。下一步：${next.title}`, {
          actionLabel: next.btn,
          onAction: () => this.goStep(next.id),
          duration: 8000
        });
      }
      if (typeof DashboardModule !== 'undefined' && document.getElementById('dashboard')?.classList.contains('active')) {
        DashboardModule.render();
      }
    }, 400);
  },

  show() {
    const backdrop = document.getElementById('modalBackdrop');
    const title = document.getElementById('modalTitle');
    const body = document.getElementById('modalBody');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    if (!backdrop || !body || !confirmBtn || !cancelBtn) return;

    const cloudReady = typeof CloudSync !== 'undefined' && CloudSync.isConfigured();
    title.textContent = '歡迎使用呢喃咖啡館';
    body.innerHTML = `
      <div class="onboarding">
        <div class="onboarding-returning">
          <div>
            <b>在別台電腦用過了嗎？</b>
            <span>資料只存在當初那台電腦的瀏覽器裡，換電腦不會自動出現。${cloudReady
              ? '如果之前有用 Google 帳號同步，登入就能取回；或是匯入之前下載的備份檔。'
              : '請匯入之前在那台電腦下載的備份檔（.json），資料就會回來。'}</span>
          </div>
          <div class="onboarding-returning-actions">
            ${cloudReady ? '<button type="button" class="btn btn-sm btn-primary" data-go="cloud">Google 登入取回</button>' : ''}
            <button type="button" class="btn btn-sm ${cloudReady ? 'btn-outline' : 'btn-primary'}" data-go="restore">匯入備份檔</button>
          </div>
        </div>
        <p class="onboarding-lead">第一次使用的話，目前畫面上是示範資料（501 班與一份範例課表），讓您先看看每個功能長什麼樣子。準備好之後，三個步驟就能換成自己的資料：</p>
        <ol class="onboarding-steps">
          <li>
            <div><b>匯入班級名冊</b><span>Excel 或學校公假系統匯出的名冊都可以，一次匯入多個班級。</span></div>
            <button type="button" class="btn btn-sm btn-outline" data-go="roster">前往班級管理</button>
          </li>
          <li>
            <div><b>設定自己的課表</b><span>填好課表後，每節課開始時會自動切換到該班。</span></div>
            <button type="button" class="btn btn-sm btn-outline" data-go="timetable">前往課表</button>
          </li>
          <li>
            <div><b>${cloudReady ? '用 Google 帳號同步' : '記得備份'}</b><span>${cloudReady
              ? '登入學校帳號後資料會自動存到您的雲端硬碟，換電腦也能取回。'
              : '資料只存在這台電腦的這個瀏覽器裡。換電腦、換瀏覽器或清除瀏覽紀錄都會看不到，請定期到「系統設定與備份」下載備份檔。'}</span></div>
            ${cloudReady ? '<button type="button" class="btn btn-sm btn-outline" data-go="cloud">登入</button>' : ''}
          </li>
        </ol>
      </div>
    `;

    body.querySelectorAll('[data-go]').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.go;
        this.markDone();
        App.hideModal();
        if (target === 'cloud') CloudSync.connectWithGuide();
        else if (target === 'restore') App.triggerRestore();
        else App.switchTab(target);
      });
    });

    confirmBtn.textContent = '清除示範資料，從頭開始';
    confirmBtn.onclick = () => {
      this.markDone();
      App.hideModal();
      this.clearDemoData({ skipConfirm: true });
    };
    cancelBtn.textContent = '先看看示範資料';
    cancelBtn.onclick = () => {
      this.markDone();
      App.hideModal();
    };
    backdrop.classList.remove('hidden');
  },

  // 清除示範用的班級、學生、課表內容、備忘與待辦；保留學期設定、行事曆與個人偏好
  clearDemoData({ skipConfirm = false } = {}) {
    if (!skipConfirm && !confirm(
      '要清除示範資料嗎？\n\n' +
      '會清除：示範班級與學生、課表內容、座位表、分組、加分、課程進度、備忘與待辦。\n' +
      '會保留：學期設定、學校行事曆、課節時間與個人偏好。\n\n' +
      '如果您已經輸入了自己的資料，這些資料也會一起被清除。'
    )) return;

    const K = StorageManager.KEYS;
    const timetable = StorageManager.get(K.TIMETABLE, StorageManager.getDefaultTimetable()) || {};
    StorageManager.set(K.TIMETABLE, { ...timetable, grid: {} });
    StorageManager.set(K.CLASSES, {});
    StorageManager.set(K.ROSTER_REMOVED, {}); // 重新匯入時移出名冊的學生
    StorageManager.set(K.SEATING, {});
    StorageManager.set(K.GROUPS, {});
    StorageManager.set(K.UNASSIGNED_GROUPS, {});
    StorageManager.set(K.POINTS, {});
    StorageManager.set(K.PROGRESS, {});
    StorageManager.set(K.HOMEWORK, {});
    StorageManager.set(K.TIMETABLE_OVERRIDES, {});
    StorageManager.set(K.CALENDAR_NOTES, []);
    StorageManager.set(K.TASKS, []);
    localStorage.removeItem(K.ACTIVE_CLASS);
    this.markDone();
    App.toast('已清除示範資料。首頁的「新手上路」會一步一步帶您設定。');
    setTimeout(() => location.reload(), 900);
  }
};

document.addEventListener('DOMContentLoaded', () => Onboarding.init());
