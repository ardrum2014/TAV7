/**
 * 抹茶幸運輪盤抽籤模組 (Canvas 繪製與動畫)
 */
const WheelModule = {
  canvas: null,
  ctx: null,
  candidates: [],
  colors: ['#768A73', '#E8DCCF', '#D99B68', '#C87D75', '#6B8BA4', '#4A3E3D', '#8CA089', '#E2A676'],
  startAngle: 0,
  isSpinning: false,
  history: [],

  mode: 'student', // 'student' | 'group'
  activeSubTab: 'wheel', // 'wheel' | 'poke' | 'pinball' | 'scratch'

  init() {
    this.canvas = document.getElementById('wheelCanvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');

    this.loadCandidatesFromInput();
    // 名單是空的、而目前班級有學生：直接帶入班級名冊，老師不用再找按鈕
    if (this.candidates.length === 0 && StorageManager.getActiveClassStudents().length > 0) {
      this.syncFromRoster({ silent: true });
    }
    this.bindEvents();
    this.drawWheel();

    // 點擊輪盤畫布或中間按鈕直接開始抽籤
    this.canvas.addEventListener('click', () => {
      this.spin();
    });

    // 點擊畫面任意處關閉中獎彈窗
    document.getElementById('winnerOverlay')?.addEventListener('click', () => {
      this.hideWinnerOverlay();
    });

    // 監聽班級變更連動 (自動重置中獎彈窗、歷史紀錄與名條)
    window.addEventListener('rosterUpdated', () => {
      this.resetOnClassSwitch();
    });
  },

  switchSubView(view) {
    this.activeSubTab = view;
    const wheelBtn = document.getElementById('subTabWheelBtn');
    const pokeBtn = document.getElementById('subTabPokeBtn');
    const pinballBtn = document.getElementById('subTabPinballBtn');
    const scratchBtn = document.getElementById('subTabScratchBtn');

    [wheelBtn, pokeBtn, pinballBtn, scratchBtn].forEach(b => b?.classList.remove('active'));

    const wheelContainer = document.getElementById('wheelSubWheelContainer');
    const gamesContainer = document.getElementById('wheelSubGamesContainer');

    if (view === 'wheel') {
      wheelBtn?.classList.add('active');
      wheelContainer?.classList.remove('hidden');
      gamesContainer?.classList.add('hidden');
      this.drawWheel();
    } else {
      if (view === 'poke') pokeBtn?.classList.add('active');
      else if (view === 'pinball') pinballBtn?.classList.add('active');
      else if (view === 'scratch') scratchBtn?.classList.add('active');

      wheelContainer?.classList.add('hidden');
      gamesContainer?.classList.remove('hidden');

      if (typeof GamesModule !== 'undefined') {
        GamesModule.switchSubGame(view);
      }
    }
  },

  resetOnClassSwitch() {
    this.isSpinning = false;
    this.history = [];
    this.hideWinnerOverlay();

    const historyList = document.getElementById('winnerHistoryList');
    if (historyList) {
      historyList.innerHTML = '<div class="text-center text-muted" style="padding:10px; font-size:0.85rem;">尚無抽中紀錄</div>';
    }

    if (this.mode === 'student') {
      this.syncFromRoster({ silent: true });
    } else {
      this.syncGroups();
    }
  },

  bindEvents() {
    document.getElementById('wheelModeStudentBtn')?.addEventListener('click', () => {
      this.switchWheelMode('student');
    });

    document.getElementById('wheelModeGroupBtn')?.addEventListener('click', () => {
      this.switchWheelMode('group');
    });

    document.getElementById('spinBtn')?.addEventListener('click', () => {
      this.spin();
    });

    document.getElementById('wheelFullscreenBtn')?.addEventListener('click', () => {
      const card = document.querySelector('.wheel-canvas-card');
      if (!card) return;
      if (!document.fullscreenElement) {
        if (card.requestFullscreen) card.requestFullscreen();
        else card.classList.add('is-fullscreen');
      } else {
        if (document.exitFullscreen) document.exitFullscreen();
        else card.classList.remove('is-fullscreen');
      }
    });

    document.getElementById('wheelCandidatesText')?.addEventListener('input', () => {
      this.loadCandidatesFromInput();
      this.drawWheel();
    });

    document.getElementById('wheelImportRosterBtn')?.addEventListener('click', () => {
      this.syncFromRoster();
    });

    document.getElementById('resetWheelHistoryBtn')?.addEventListener('click', () => {
      this.resetHistory();
    });
  },

  resetHistory() {
    if (this.history.length === 0 && this.candidates.length > 0) {
      alert('目前無抽中歷史紀錄！');
      return;
    }

    if (confirm('確定要清空抽中紀錄，並將所有已移除的名字全部恢復回輪盤中重新抽籤嗎？')) {
      // 1. 將被剔除的名字加回候選清單
      this.history.forEach(name => {
        if (!this.candidates.includes(name)) {
          this.candidates.push(name);
        }
      });

      // 2. 若為空，從班級名冊重新載入
      if (this.candidates.length === 0) {
        const students = StorageManager.getActiveClassStudents();
        this.candidates = students.map(s => s.name);
      }

      // 3. 清空歷史並更新 UI
      this.history = [];
      const textarea = document.getElementById('wheelCandidatesText');
      if (textarea) textarea.value = this.candidates.join('\n');

      this.renderHistory();
      this.drawWheel();
    }
  },

  switchWheelMode(newMode) {
    this.mode = newMode;
    document.getElementById('wheelModeStudentBtn')?.classList.toggle('active', newMode === 'student');
    document.getElementById('wheelModeGroupBtn')?.classList.toggle('active', newMode === 'group');

    this.history = [];
    this.renderHistory();

    if (newMode === 'student') {
      this.syncFromRoster();
    } else {
      this.syncGroups();
    }
  },

  // 目前班級的分組（各班分開存放）；這一班沒有分組時回傳空的
  getActiveGroups() {
    const groupsMap = StorageManager.get(StorageManager.KEYS.GROUPS, {}) || {};
    const groups = groupsMap[StorageManager.getActiveClassName()];
    return Array.isArray(groups) ? groups : [];
  },

  syncGroups() {
    const groups = this.getActiveGroups();
    let groupNames = [];

    if (groups && groups.length > 0) {
      groupNames = groups.map(g => g.name);
    } else {
      groupNames = ['第 1 組', '第 2 組', '第 3 組', '第 4 組', '第 5 組', '第 6 組'];
    }

    const textarea = document.getElementById('wheelCandidatesText');
    if (textarea) textarea.value = groupNames.join('\n');

    this.candidates = groupNames;
    this.drawWheel();
  },

  syncFromRoster({ silent = false } = {}) {
    const students = StorageManager.getActiveClassStudents();
    if (students.length === 0) {
      if (!silent) App.toast('目前班級還沒有學生，請先到「班級管理」匯入名冊。', { type: 'warn' });
      return;
    }

    const names = students.map(s => s.name);
    const textarea = document.getElementById('wheelCandidatesText');
    if (textarea) textarea.value = names.join('\n');

    this.candidates = names;
    this.drawWheel();
  },

  loadCandidatesFromInput() {
    const text = document.getElementById('wheelCandidatesText')?.value || '';
    this.candidates = text.split('\n').map(s => s.trim()).filter(s => s.length > 0);
  },

  drawWheel() {
    if (!this.ctx) return;
    const num = this.candidates.length;
    const width = this.canvas.width;
    const height = this.canvas.height;
    const cx = width / 2;
    const cy = height / 2;
    const radius = width / 2 - 10;

    this.ctx.clearRect(0, 0, width, height);

    if (num === 0) {
      this.ctx.save();
      this.ctx.fillStyle = '#E8DCCF';
      this.ctx.beginPath();
      this.ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.fillStyle = '#4A3E3D';
      this.ctx.font = "24px 'Iansui', sans-serif";
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.ctx.fillText('請輸入抽籤名單', cx, cy);
      this.ctx.restore();
      return;
    }

    const arcSize = (Math.PI * 2) / num;

    for (let i = 0; i < num; i++) {
      const angle = this.startAngle + i * arcSize;
      this.ctx.save();
      this.ctx.beginPath();
      this.ctx.fillStyle = this.colors[i % this.colors.length];
      this.ctx.moveTo(cx, cy);
      this.ctx.arc(cx, cy, radius, angle, angle + arcSize);
      this.ctx.lineTo(cx, cy);
      this.ctx.fill();
      this.ctx.strokeStyle = '#FAF6F0';
      this.ctx.lineWidth = 3;
      this.ctx.stroke();

      // 繪製文字
      this.ctx.translate(cx, cy);
      this.ctx.rotate(angle + arcSize / 2);
      this.ctx.textAlign = 'right';
      this.ctx.fillStyle = (i % 2 === 0) ? '#FFF' : '#3D3231';
      this.ctx.font = "bold 20px 'Iansui', sans-serif";
      this.ctx.fillText(this.candidates[i], radius - 25, 6);
      this.ctx.restore();
    }

    // 繪製中心鈕與「抽籤」標籤
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.arc(cx, cy, 32, 0, Math.PI * 2);
    this.ctx.fillStyle = '#4A3E3D';
    this.ctx.fill();
    this.ctx.strokeStyle = '#FAF6F0';
    this.ctx.lineWidth = 4;
    this.ctx.stroke();

    this.ctx.fillStyle = '#FAF6F0';
    this.ctx.font = "bold 15px 'Iansui', sans-serif";
    this.ctx.textAlign = 'center';
    this.ctx.textBaseline = 'middle';
    this.ctx.fillText('抽籤', cx, cy);
    this.ctx.restore();
  },

  spin() {
    if (this.isSpinning) return;
    this.loadCandidatesFromInput();
    if (this.candidates.length === 0) return alert('請先輸入抽籤名單！');

    this.isSpinning = true;
    const spinAngleStart = Math.random() * 10 + 15;
    let spinTime = 0;
    const spinTimeTotal = Math.random() * 3000 + 4000;

    const rotateWheel = () => {
      spinTime += 30;
      if (spinTime >= spinTimeTotal) {
        this.stopRotate();
        return;
      }
      const spinAngle = spinAngleStart - this.easeOut(spinTime, 0, spinAngleStart, spinTimeTotal);
      this.startAngle += (spinAngle * Math.PI) / 180;
      this.drawWheel();
      AudioEngine.playTick();
      requestAnimationFrame(rotateWheel);
    };

    rotateWheel();
  },

  easeOut(t, b, c, d) {
    const ts = (t /= d) * t;
    const tc = ts * t;
    return b + c * (tc + -3 * ts + 3 * t);
  },

  stopRotate() {
    this.isSpinning = false;
    const num = this.candidates.length;
    const degrees = (this.startAngle * 180) / Math.PI + 90;
    const arcd = 360 / num;
    const index = Math.floor((360 - (degrees % 360)) / arcd) % num;

    const winner = this.candidates[index];
    
    AudioEngine.playFanfare();
    confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });

    // 顯示客製化畫面中彈窗
    this.showWinnerOverlay(winner, index);
  },

  getTaskCards() {
    const saved = StorageManager.get('cozy_teacher_task_cards');
    if (Array.isArray(saved) && saved.length > 0) return saved;
    return [
      '📖 朗讀課文第一段或重點內容',
      '❓ 解答黑板上的練習題或回答老師提問',
      '⭐ 幫所屬小組全體加 2 分！',
      '🤝 邀請一位同學共同完成任務 (Pass卡)',
      '🎤 發表 30 秒的單元觀念心得'
    ];
  },

  saveTaskCards(tasksArr) {
    StorageManager.set('cozy_teacher_task_cards', tasksArr);
  },

  showEditTaskCardsModal() {
    const tasks = this.getTaskCards();

    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `🃏 編輯輪盤隨機任務/問答卡內容`;
    modalBody.innerHTML = `
      <div style="font-size: 0.95rem; color: var(--text-main); margin-bottom: 8px;">
        請輸入隨機任務卡題目（一列一項）：
      </div>
      <textarea id="taskCardsTextarea" style="width: 100%; height: 200px; font-size: 0.95rem; padding: 10px; border-radius: 6px; border: 1px solid var(--border-color); background: var(--bg-primary); color: var(--text-main); resize: vertical; box-sizing: border-box;">${escapeHtmlText(tasks.join('\n'))}</textarea>
      <div style="font-size: 0.82rem; color: var(--text-muted); margin-top: 6px;">
        提示：抽中學生或小組時，系統將從上方列表中隨機翻出一張任務卡。
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '儲存任務卡';
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => { backdrop.classList.add('hidden'); };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;

    confirmBtn.onclick = () => {
      const text = document.getElementById('taskCardsTextarea').value;
      const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      if (lines.length === 0) return alert('任務卡內容不能完全空白！');

      this.saveTaskCards(lines);
      closeModal();
      App.toast('已儲存客製化隨機任務卡清單。');
    };
  },

  showWinnerOverlay(winner, index) {
    const nameEl = document.getElementById('winnerOverlayName');
    const subEl = document.getElementById('winnerOverlaySub');
    const detailsEl = document.getElementById('winnerOverlayDetails');
    const overlay = document.getElementById('winnerOverlay');

    if (nameEl) nameEl.textContent = winner;

    const enableTaskCard = document.getElementById('enableTaskCardCheck')?.checked;
    const defaultTasks = this.getTaskCards();

    if (this.mode === 'group') {
      if (subEl) subEl.textContent = '恭 喜 小 組 抽 中';
      // 名單框的組名會去掉前後空白，比對時也要去掉
      const g = this.getActiveGroups().find(item => (item.name || '').trim() === winner);
      const memberNames = (g?.members || []).map(m => m.name).join('、');
      if (memberNames || enableTaskCard) {
        if (detailsEl) {
          detailsEl.innerHTML = (memberNames ? `成員：${escapeHtmlText(memberNames)}` : '') + (enableTaskCard ? `<div style="margin-top:8px; padding:6px 10px; background:var(--bg-secondary); border-radius:6px; border:1px solid var(--border-color); color:var(--color-terracotta); font-weight:bold; font-size:0.95rem;">🃏 隨機任務：${escapeHtmlText(defaultTasks[Math.floor(Math.random() * defaultTasks.length)])}</div>` : '');
          detailsEl.classList.remove('hidden');
        }
      } else {
        if (detailsEl) detailsEl.classList.add('hidden');
      }
    } else {
      if (subEl) subEl.textContent = '恭 喜 抽 中';
      if (enableTaskCard && detailsEl) {
        const randomTask = defaultTasks[Math.floor(Math.random() * defaultTasks.length)];
        detailsEl.innerHTML = `<div style="margin-top:8px; padding:6px 10px; background:var(--bg-secondary); border-radius:6px; border:1px solid var(--border-color); color:var(--color-terracotta); font-weight:bold; font-size:0.95rem;">🃏 隨機任務：${escapeHtmlText(randomTask)}</div>`;
        detailsEl.classList.remove('hidden');
      } else if (detailsEl) {
        detailsEl.classList.add('hidden');
      }
    }

    if (overlay) overlay.classList.remove('hidden');

    this.history.push(winner);
    this.renderHistory();

    // 紀錄是否需要於關閉時自動剔除
    const removeCheck = document.getElementById('removeAfterWinCheck');
    if (removeCheck && removeCheck.checked) {
      this.pendingRemoveIndex = index;
    } else {
      this.pendingRemoveIndex = null;
    }
  },

  hideWinnerOverlay() {
    const overlay = document.getElementById('winnerOverlay');
    if (overlay) overlay.classList.add('hidden');

    if (this.pendingRemoveIndex !== null && this.pendingRemoveIndex !== undefined) {
      this.candidates.splice(this.pendingRemoveIndex, 1);
      this.pendingRemoveIndex = null;
      document.getElementById('wheelCandidatesText').value = this.candidates.join('\n');
      this.drawWheel();
    }
  },

  renderHistory() {
    const ol = document.getElementById('wheelWinnerHistory');
    if (!ol) return;
    ol.innerHTML = this.history.map(w => `<li>${escapeHtmlText(w)}</li>`).join('');
  }
};
