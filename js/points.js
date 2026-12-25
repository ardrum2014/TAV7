/**
 * 個人與分組競賽加分榜模組 (支援班級切換、分組競賽與個人加分同步連動)
 */
const PointsModule = {
  individualScores: {}, // studentId -> score
  groupsMap: {}, // className -> list of groups
  teamGroups: [], // list of groups for the active class

  init() {
    this.loadActiveGroupsAndScores();
    this.bindEvents();
    this.render();

    window.addEventListener('rosterUpdated', () => {
      this.loadActiveGroupsAndScores();
      this.render();
    });
  },

  loadActiveGroupsAndScores() {
    this.individualScores = StorageManager.get(StorageManager.KEYS.POINTS, {});
    if (Array.isArray(this.individualScores) || typeof this.individualScores !== 'object' || this.individualScores === null) {
      this.individualScores = {};
    }
    this.groupsMap = StorageManager.get(StorageManager.KEYS.GROUPS, {});
    if (Array.isArray(this.groupsMap) || typeof this.groupsMap !== 'object' || this.groupsMap === null) {
      this.groupsMap = {};
    }
    
    const activeClass = StorageManager.getActiveClassName();
    this.teamGroups = this.groupsMap[activeClass] || [];
  },

  saveTeamScores() {
    const activeClass = StorageManager.getActiveClassName();
    this.groupsMap = StorageManager.get(StorageManager.KEYS.GROUPS, {});
    if (Array.isArray(this.groupsMap) || typeof this.groupsMap !== 'object' || this.groupsMap === null) {
      this.groupsMap = {};
    }
    this.groupsMap[activeClass] = this.teamGroups;
    StorageManager.set(StorageManager.KEYS.GROUPS, this.groupsMap);
  },

  bindEvents() {
    document.getElementById('viewIndividualPointsBtn')?.addEventListener('click', (e) => {
      e.target.classList.add('active');
      document.getElementById('viewTeamPointsBtn').classList.remove('active');
      document.getElementById('individualPointsPanel').classList.remove('hidden');
      document.getElementById('teamPointsPanel').classList.add('hidden');
    });

    document.getElementById('viewTeamPointsBtn')?.addEventListener('click', (e) => {
      e.target.classList.add('active');
      document.getElementById('viewIndividualPointsBtn').classList.remove('active');
      document.getElementById('teamPointsPanel').classList.remove('hidden');
      document.getElementById('individualPointsPanel').classList.add('hidden');
    });

    // 匯出加分 Excel 檔
    document.getElementById('exportPointsExcelBtn')?.addEventListener('click', () => {
      this.exportExcel();
    });

    // ☁️ 傳送至 Google 雲端硬碟
    document.getElementById('saveToCloudBtn')?.addEventListener('click', () => {
      this.saveToCloudDrive();
    });

    // 複製加分結果文字
    document.getElementById('copyPointsTextBtn')?.addEventListener('click', () => {
      this.copyPointsText();
    });

    document.getElementById('resetPointsBtn')?.addEventListener('click', () => this.resetClassPoints());
    document.getElementById('resetAllPointsBtn')?.addEventListener('click', () => this.resetAllPoints());
  },

  // 這班點數歸零（按取消就什麼都不做）
  async resetClassPoints() {
    const activeClass = StorageManager.getActiveClassName();
    this.loadActiveGroupsAndScores();
    const ok = await this.askReset('這班點數歸零', `「${escapeHtmlText(activeClass)}」全班的個人分數和小組分數都會變成 0，名單和分組不變。其他班級不受影響。`);
    if (!ok) return;
    this.toastReset(`「${activeClass}」`, this.zeroScores([activeClass]));
  },

  // 所有班級點數歸零：另外一顆按鈕，清除前先存一份到歷史評量庫
  async resetAllPoints() {
    this.loadActiveGroupsAndScores();
    const classes = StorageManager.get(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses()) || {};
    const scored = Object.keys(classes).filter(cls =>
      classes[cls].some(st => this.individualScores[st.id]) || (this.groupsMap[cls] || []).some(g => g.score));
    if (scored.length === 0) return App.toast('目前每一班都沒有分數，不用歸零。');

    const ok = await this.askReset('所有班級點數歸零', `這 ${scored.length} 班的個人分數和小組分數都會變成 0：<b>${scored.map(escapeHtmlText).join('、')}</b>。<br>名單和分組不變。歸零前會先存一份到「歷史評量庫」。`);
    if (!ok) return;

    const history = StorageManager.get(StorageManager.KEYS.POINTS_HISTORY, []);
    scored.forEach((cls, i) => {
      const studentScores = {};
      classes[cls].forEach(st => { if (this.individualScores[st.id]) studentScores[st.id] = this.individualScores[st.id]; });
      history.push({
        id: `hist_${Date.now()}_${i}`,
        periodName: `所有班級歸零前自動存檔（${StorageManager.localDateStr()}）`,
        className: cls,
        archiveDate: new Date().toISOString(),
        formattedDate: StorageManager.getFormattedTimestamp(),
        studentScores,
        teamGroups: this.groupsMap[cls] || []
      });
    });
    // 存檔沒成功（例如空間滿了）就不要清
    if (!StorageManager.set(StorageManager.KEYS.POINTS_HISTORY, history)) return;
    this.toastReset('所有班級', this.zeroScores(Object.keys({ ...classes, ...this.groupsMap })));
  },

  askReset(title, hint) {
    if (!document.getElementById('modalBackdrop')?.classList.contains('hidden')) return Promise.resolve(null);
    return App.askForm({ title, hint, fields: [], confirmText: '歸零' });
  },

  // 回傳歸零前的分數，給這一次的「復原」用
  zeroScores(classNames) {
    const classes = StorageManager.get(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses()) || {};
    const before = { scores: {}, groups: {} };
    classNames.forEach(cls => {
      (classes[cls] || []).forEach(st => {
        if (st.id in this.individualScores) before.scores[st.id] = this.individualScores[st.id];
        delete this.individualScores[st.id];
      });
      (this.groupsMap[cls] || []).forEach(g => {
        before.groups[g.id] = g.score || 0;
        g.score = 0;
      });
    });
    this.saveAllScores();
    return before;
  },

  toastReset(who, before) {
    App.toast(`${who}的個人和小組分數已歸零。`, {
      duration: 10000,
      actionLabel: '復原',
      onAction: () => {
        this.loadActiveGroupsAndScores();
        // 把歸零前的分數加回去，歸零後才加的分數也留著
        Object.entries(before.scores).forEach(([id, score]) => { this.individualScores[id] = (this.individualScores[id] || 0) + score; });
        Object.values(this.groupsMap).flat().forEach(g => {
          if (g.id in before.groups) g.score = (g.score || 0) + before.groups[g.id];
        });
        this.saveAllScores();
        App.toast(`${who}的分數已復原。`);
      }
    });
  },

  saveAllScores() {
    StorageManager.set(StorageManager.KEYS.POINTS, this.individualScores);
    StorageManager.set(StorageManager.KEYS.GROUPS, this.groupsMap);
    this.loadActiveGroupsAndScores();
    this.render();
  },

  // 匯出單頁整合 Excel (合併個人得分、小組得分與總得分)
  exportExcel() {
    const students = StorageManager.getActiveClassStudents();
    const activeClass = StorageManager.getActiveClassName();

    // 建立學生與所屬小組對照表
    const studentTeamMap = {};
    if (this.teamGroups && this.teamGroups.length > 0) {
      this.teamGroups.forEach(grp => {
        const teamName = grp.name || '未命名小組';
        const teamScore = grp.score || 0;
        if (grp.members && Array.isArray(grp.members)) {
          grp.members.forEach((m, idx) => {
            studentTeamMap[m.id] = {
              teamName: teamName,
              teamScore: teamScore,
              isLeader: m.isLeader || (grp.leaderId && grp.leaderId === m.id) || idx === 0
            };
          });
        }
      });
    }

    const mergedData = students.map(st => {
      const personalScore = this.individualScores[st.id] || 0;
      const teamInfo = studentTeamMap[st.id] || { teamName: '（未分組）', teamScore: 0, isLeader: false };
      const teamScore = teamInfo.teamScore;

      return {
        '班級': activeClass,
        '座號': st.number,
        '姓名': st.name,
        '所屬組別': teamInfo.teamName,
        '個人得分': personalScore,
        '小組得分': teamScore,
        '總累計得分': personalScore + teamScore,
        '身份/備註': (teamInfo.isLeader ? '⭐組長 ' : '') + (st.remarks || st.note || '')
      };
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(mergedData);
    XLSX.utils.book_append_sheet(wb, ws, '課堂加分榜總表');

    const timestamp = StorageManager.getFormattedTimestamp();
    XLSX.writeFile(wb, `${timestamp}_${activeClass}_課堂加分榜總表.xlsx`);
  },

  // 傳送至 Google 雲端硬碟
  saveToCloudDrive() {
    const activeClass = StorageManager.getActiveClassName();
    this.exportExcel();
    setTimeout(() => {
      if (confirm(`已為您下載【${activeClass}_課堂加分榜總表.xlsx】！\n\n是否立即為您開啟 Google 雲端硬碟進行一鍵上傳/拖放？`)) {
        window.open('https://drive.google.com/drive/my-drive', '_blank');
      }
    }, 400);
  },

  // 複製排行榜文字
  copyPointsText() {
    const students = StorageManager.getActiveClassStudents();
    const activeClass = StorageManager.getActiveClassName();

    const studentTeamMap = {};
    if (this.teamGroups && this.teamGroups.length > 0) {
      this.teamGroups.forEach(grp => {
        const teamName = grp.name || '未命名小組';
        const teamScore = grp.score || 0;
        if (grp.members && Array.isArray(grp.members)) {
          grp.members.forEach(m => {
            studentTeamMap[m.id] = { teamName, teamScore };
          });
        }
      });
    }

    let text = `🏆【${activeClass} 課堂加分榜總表】\n\n`;
    text += `座號\t姓名\t組別\t個人得分\t小組得分\t總得分\n`;
    students.forEach(st => {
      const pScore = this.individualScores[st.id] || 0;
      const tInfo = studentTeamMap[st.id] || { teamName: '-', teamScore: 0 };
      const tScore = tInfo.teamScore;
      text += `${st.number}\t${st.name}\t${tInfo.teamName}\t${pScore}分\t${tScore}分\t${pScore + tScore}分\n`;
    });

    navigator.clipboard.writeText(text).then(() => {
      App.toast(`已將【${activeClass}】加分榜總表文字複製至剪貼簿。`);
    }).catch(() => {
      alert(`加分榜總表文字如下：\n\n${text}`);
    });
  },

  changeStudentPoint(stId, delta) {
    this.loadActiveGroupsAndScores(); // 先讀最新的再改，不要拿舊資料存回去
    this.individualScores[stId] = (this.individualScores[stId] || 0) + delta;
    StorageManager.set(StorageManager.KEYS.POINTS, this.individualScores);
    AudioEngine.playPointSound();
    this.render();
  },

  changeTeamPoint(idx, delta) {
    this.loadActiveGroupsAndScores();
    if (this.teamGroups[idx]) {
      this.teamGroups[idx].score = (this.teamGroups[idx].score || 0) + delta;
      this.saveTeamScores();
      AudioEngine.playPointSound();
      this.render();
    }
  },

  sortMode: 'default', // 'default' | 'rank'

  toggleSortMode(mode) {
    this.sortMode = mode;
    this.render();
  },

  render() {
    this.renderIndividual();
    this.renderTeam();
  },

  renderIndividual() {
    const container = document.getElementById('studentPointsGrid');
    if (!container) return;

    let students = StorageManager.getActiveClassStudents().map(st => ({
      ...st,
      score: this.individualScores[st.id] || 0
    }));

    if (students.length === 0) {
      container.innerHTML = `<div class="text-center text-muted" style="grid-column: 1 / -1; padding: 20px;">請先在名條管理中建立學生名冊。</div>`;
      return;
    }

    // 計算名次資訊 (最高分起算)
    const rankedStudents = [...students].sort((a, b) => b.score - a.score || a.number - b.number);
    const rankMap = {};
    let currentRank = 1;
    rankedStudents.forEach((st, idx) => {
      if (idx > 0 && st.score < rankedStudents[idx - 1].score) {
        currentRank = idx + 1;
      }
      rankMap[st.id] = currentRank;
    });

    if (this.sortMode === 'rank') {
      students = rankedStudents;
    }

    const getRankBadge = (rank, score) => {
      if (score === 0) return `<span class="badge badge-secondary" style="font-size:0.75rem;">無加分</span>`;
      if (rank === 1) return `<span class="badge" style="background:#ffd700; color:var(--ink); font-weight:bold; font-size:0.8rem;"><i class="fa-solid fa-crown"></i> 第 1 名</span>`;
      if (rank === 2) return `<span class="badge" style="background:#c0c0c0; color:#222; font-weight:bold; font-size:0.8rem;">第 2 名</span>`;
      if (rank === 3) return `<span class="badge" style="background:#cd7f32; color:#fff; font-weight:bold; font-size:0.8rem;">第 3 名</span>`;
      return `<span class="badge badge-outline" style="font-size:0.78rem;">第 ${rank} 名</span>`;
    };

    let html = `
      <div style="grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; background: var(--bg-secondary); padding: 8px 14px; border-radius: 8px;">
        <span style="font-size: 0.9rem; font-weight: bold; color: var(--color-espresso);">
          <i class="fa-solid fa-ranking-star"></i> 個人分數排序模式：
        </span>
        <div style="display: flex; gap: 6px;">
          <button class="btn btn-sm ${this.sortMode === 'default' ? 'btn-primary' : 'btn-outline'}" onclick="PointsModule.toggleSortMode('default')">依座號順序</button>
          <button class="btn btn-sm ${this.sortMode === 'rank' ? 'btn-primary' : 'btn-outline'}" onclick="PointsModule.toggleSortMode('rank')">依得分名次排行榜</button>
        </div>
      </div>
    `;

    html += students.map(st => {
      const score = st.score;
      const rank = rankMap[st.id];
      const isTop3 = score > 0 && rank <= 3;

      return `
        <div class="student-point-card" style="${isTop3 ? 'border: 2px solid var(--color-amber); background: var(--bg-card);' : ''}">
          <div style="display:flex; justify-content:space-between; align-items:center; width:100%; margin-bottom:4px;">
            <div class="student-point-name">#${escapeHtmlText(st.number)} ${escapeHtmlText(st.name)}</div>
            ${getRankBadge(rank, score)}
          </div>
          <div class="student-point-score">${score > 0 ? '+' + score : score}</div>
          <div class="point-btn-group">
            <button class="btn btn-sm btn-outline-danger" onclick="PointsModule.changeStudentPoint('${escapeJsText(st.id)}', -1)">-1</button>
            <button class="btn btn-sm btn-accent" onclick="PointsModule.changeStudentPoint('${escapeJsText(st.id)}', 1)">+1</button>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = html;
  },

  renderTeam() {
    const container = document.getElementById('teamPointsGrid');
    if (!container) return;

    if (this.teamGroups.length === 0) {
      container.innerHTML = `<div class="text-center text-muted" style="grid-column: 1 / -1; padding: 20px;">尚未建立分組，請至「隨機分組」點擊「同步至分組加分榜」。</div>`;
      return;
    }

    let groups = this.teamGroups.map((g, idx) => ({ ...g, originalIdx: idx }));

    // 計算組別名次
    const rankedGroups = [...groups].sort((a, b) => (b.score || 0) - (a.score || 0));
    const rankMap = {};
    let currentRank = 1;
    rankedGroups.forEach((g, idx) => {
      if (idx > 0 && (g.score || 0) < (rankedGroups[idx - 1].score || 0)) {
        currentRank = idx + 1;
      }
      rankMap[g.originalIdx] = currentRank;
    });

    if (this.sortMode === 'rank') {
      groups = rankedGroups;
    }

    const getTeamRankBadge = (rank, score) => {
      if (!score || score === 0) return `<span class="badge badge-secondary" style="font-size:0.75rem;">無加分</span>`;
      if (rank === 1) return `<span class="badge" style="background:#ffd700; color:var(--ink); font-weight:bold; font-size:0.8rem;"><i class="fa-solid fa-crown"></i> 第 1 名</span>`;
      if (rank === 2) return `<span class="badge" style="background:#c0c0c0; color:#222; font-weight:bold; font-size:0.8rem;">第 2 名</span>`;
      if (rank === 3) return `<span class="badge" style="background:#cd7f32; color:#fff; font-weight:bold; font-size:0.8rem;">第 3 名</span>`;
      return `<span class="badge badge-outline" style="font-size:0.78rem;">第 ${rank} 名</span>`;
    };

    let html = `
      <div style="grid-column: 1 / -1; display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; background: var(--bg-secondary); padding: 8px 14px; border-radius: 8px;">
        <span style="font-size: 0.9rem; font-weight: bold; color: var(--color-espresso);">
          <i class="fa-solid fa-ranking-star"></i> 小組得分排序模式：
        </span>
        <div style="display: flex; gap: 6px;">
          <button class="btn btn-sm ${this.sortMode === 'default' ? 'btn-primary' : 'btn-outline'}" onclick="PointsModule.toggleSortMode('default')">依預設組別順序</button>
          <button class="btn btn-sm ${this.sortMode === 'rank' ? 'btn-primary' : 'btn-outline'}" onclick="PointsModule.toggleSortMode('rank')">依得分名次排行榜</button>
        </div>
      </div>
    `;

    html += groups.map(g => {
      const rank = rankMap[g.originalIdx];
      const isTop3 = g.score > 0 && rank <= 3;
      return `
        <div class="team-point-card" style="${isTop3 ? 'border: 2px solid var(--color-amber); background: var(--bg-card);' : ''}">
          <div style="display:flex; justify-content:space-between; align-items:center; width:100%; margin-bottom:4px;">
            <h3 style="margin:0;">${escapeHtmlText(g.name)}</h3>
            ${getTeamRankBadge(rank, g.score)}
          </div>
          <div class="team-point-score">${g.score || 0}</div>
          <div class="point-btn-group">
            <button class="btn btn-lg btn-outline-danger" onclick="PointsModule.changeTeamPoint(${g.originalIdx}, -1)">-1</button>
            <button class="btn btn-lg btn-accent" onclick="PointsModule.changeTeamPoint(${g.originalIdx}, 1)">+1分</button>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = html;
  },

  // -------------------------------------------------------------
  // 靈感 4：段考週期安全結算與存檔 (Periodic Archiving & Snapshot Protection)
  // -------------------------------------------------------------
  showPeriodicArchivingModal() {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    const activeClass = StorageManager.getActiveClassName();
    const students = StorageManager.getActiveClassStudents();
    const todayStr = new Date().toLocaleDateString('zh-TW');
    const semesterName = (StorageManager.get(StorageManager.KEYS.SEMESTER_CONFIG, StorageManager.getDefaultSemesterConfig()) || {}).semesterName || '';
    const defaultPeriodName = `${semesterName ? semesterName + ' ' : ''}段考評量加分總結 (${todayStr})`;

    modalTitle.textContent = `加分榜段考週期安全結算與歷史歸檔`;

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 14px; font-size: 0.95rem; line-height: 1.6; color: var(--text-main);">
        <div style="padding: 12px 16px; border-radius: 8px; background: var(--indigo-soft); border-left: 4px solid var(--indigo); font-size: 0.88rem;">
          <b style="color: var(--indigo);">成績安全防護機制</b>：在重置加分榜前，系統會<b>強制自動建立全班歷史成績快照庫</b>，並同時產出 Excel 評量總表，100% 確保學生平時成績不遺失！
        </div>

        <div>
          <label style="font-weight: bold; display: block; margin-bottom: 4px;">本階段結算名稱：</label>
          <input type="text" id="archivePeriodNameInput" class="form-control" value="${escapeHtmlText(defaultPeriodName)}" style="width: 100%;">
        </div>

        <div style="background: var(--bg-secondary); padding: 12px 16px; border-radius: 8px;">
          <h4 style="margin: 0 0 6px 0; color: var(--color-espresso); font-size: 0.95rem; font-weight: bold;">結算對象與數據快照預覽：</h4>
          <div style="font-size: 0.88rem; color: var(--text-muted);">
            結算班級：<b>${escapeHtmlText(activeClass)}</b> ｜ 學生人數：<b>${students.length}</b> 人 ｜ 小組數量：<b>${this.teamGroups.length}</b> 組
          </div>
        </div>

        <div>
          <label style="font-weight: bold; display: block; margin-bottom: 6px;">結算後的重置方式：</label>
          <div style="display: flex; flex-direction: column; gap: 8px;">
            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
              <input type="radio" name="resetModeRadio" value="zero" checked>
              <span><b>全部歸零重新開始</b>（各組與個人歸 0 分，展開全新競賽）</span>
            </label>
            <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
              <input type="radio" name="resetModeRadio" value="keep_half">
              <span><b>保留 50% 基礎分</b>（給予領先同學部分鼓勵優勢）</span>
            </label>
          </div>
        </div>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '建立快照存檔並重置';
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => { backdrop.classList.add('hidden'); };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;

    confirmBtn.onclick = () => {
      const periodName = document.getElementById('archivePeriodNameInput')?.value.trim() || defaultPeriodName;
      const resetMode = document.querySelector('input[name="resetModeRadio"]:checked')?.value || 'zero';

      // 1. 建立快照物件
      const historyList = StorageManager.get(StorageManager.KEYS.POINTS_HISTORY, []);
      const snapshot = {
        id: 'hist_' + Date.now(),
        periodName: periodName,
        className: activeClass,
        archiveDate: new Date().toISOString(),
        formattedDate: StorageManager.getFormattedTimestamp(),
        studentScores: { ...this.individualScores },
        teamGroups: JSON.parse(JSON.stringify(this.teamGroups))
      };
      historyList.push(snapshot);
      StorageManager.set(StorageManager.KEYS.POINTS_HISTORY, historyList);

      // 2. 自動匯出 Excel 備份
      this.exportExcel();

      // 3. 執行重置
      if (resetMode === 'zero') {
        students.forEach(st => { delete this.individualScores[st.id]; });
        this.teamGroups.forEach(g => { g.score = 0; });
      } else {
        students.forEach(st => {
          if (this.individualScores[st.id]) {
            this.individualScores[st.id] = Math.floor(this.individualScores[st.id] / 2);
          }
        });
        this.teamGroups.forEach(g => {
          g.score = Math.floor((g.score || 0) / 2);
        });
      }

      StorageManager.set(StorageManager.KEYS.POINTS, this.individualScores);
      this.saveTeamScores();
      this.render();
      closeModal();

      alert(`✅【成績已安全儲存！】\n\n已成功建立「${periodName}」歷史成績快照庫（共 ${students.length} 位學生），並已自動下載 Excel 備份表。\n\n加分榜已為您重置就緒，隨時可在「歷史評量庫」回溯查閱！`);
    };
  },

  // 開啟 歷史階段評量紀錄庫 (查看與重匯歷次段考成績)
  showHistoryArchivesModal() {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    const historyList = StorageManager.get(StorageManager.KEYS.POINTS_HISTORY, []);

    modalTitle.textContent = `歷次段考加分評量快照紀錄庫 (${historyList.length})`;

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 12px; font-size: 0.95rem; max-height: 400px; overflow-y: auto;">
        ${historyList.length === 0 ? `
          <div style="text-align: center; color: var(--text-muted); padding: 30px; background: var(--bg-secondary); border-radius: 8px;">
            尚無任何歷史快照存檔。點擊「階段結算與存檔」即可於每次段考後封存成績！
          </div>
        ` : historyList.map(h => `
          <div style="padding: 12px 16px; border-radius: 8px; background: var(--bg-secondary); border: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
            <div>
              <div style="font-weight: bold; color: var(--color-espresso); font-size: 1.05rem;">
                ${escapeHtmlText(h.periodName)}
              </div>
              <div style="font-size: 0.82rem; color: var(--text-muted); margin-top: 2px;">
                班級：<b>${escapeHtmlText(h.className)}</b> ｜ 存檔時間：${new Date(h.archiveDate).toLocaleString('zh-TW')}
              </div>
            </div>
            <div style="display: flex; gap: 6px;">
              <button class="btn btn-sm btn-outline-danger" onclick="PointsModule.deleteHistoryArchive('${escapeJsText(h.id)}')">
                <i class="fa-solid fa-trash"></i>
              </button>
            </div>
          </div>
        `).join('')}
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

  deleteHistoryArchive(id) {
    if (confirm('確定要刪除這筆歷史快照紀錄嗎？')) {
      let historyList = StorageManager.get(StorageManager.KEYS.POINTS_HISTORY, []);
      historyList = historyList.filter(h => h.id !== id);
      StorageManager.set(StorageManager.KEYS.POINTS_HISTORY, historyList);
      this.showHistoryArchivesModal();
    }
  }
};
