/**
 * 分組工具模組 (支援 🔒 唯讀預覽模式、✏️ 編輯模式/💾 儲存變更、同組拉動排序、跨組拖放對換、單一組長維護、手動調整名單)
 */
const GroupsModule = {
  groupsMap: {}, // className -> list of { name, score, members }
  unassignedMap: {}, // className -> list of unassigned students
  groups: [],
  unassigned: [],
  selectedMember: null, // { groupIdx, memberIdx, isUnassigned }
  draggedMemberInfo: null, // { groupIdx, memberIdx, isUnassigned }
  editing: false, // 預設為 🔒 唯讀預覽模式 (防止誤觸移動組員)

  undoSteps: {}, // 班級 -> 之前的分組（只留在記憶體，重新整理就沒有）

  // 是否正在編輯（自動換班會先看這個）
  isEditing() {
    return this.editing;
  },

  init() {
    this.groupsMap = StorageManager.get(StorageManager.KEYS.GROUPS, {});
    if (Array.isArray(this.groupsMap) || typeof this.groupsMap !== 'object' || this.groupsMap === null) {
      this.groupsMap = {};
    }
    this.unassignedMap = StorageManager.get('cozy_teacher_unassigned_groups', {});
    if (Array.isArray(this.unassignedMap) || typeof this.unassignedMap !== 'object' || this.unassignedMap === null) {
      this.unassignedMap = {};
    }
    this.bindEvents();
    this.loadActiveGroups();

    window.addEventListener('rosterUpdated', (e) => {
      // 只有在真正「切換班級」時才強制重置編輯狀態為唯讀
      const classSwitched = e.detail && e.detail.className;
      this.loadActiveGroups(classSwitched);
    });
  },

  loadActiveGroups(resetEdit = false) {
    const activeClass = StorageManager.getActiveClassName();
    if (this.loadedClass !== activeClass) this.closeUndoToast?.(); // 提示上的「復原」是上一班的
    this.loadedClass = activeClass;
    this.groupsMap = StorageManager.get(StorageManager.KEYS.GROUPS, {});
    if (Array.isArray(this.groupsMap) || typeof this.groupsMap !== 'object' || this.groupsMap === null) {
      this.groupsMap = {};
    }
    this.unassignedMap = StorageManager.get('cozy_teacher_unassigned_groups', {});
    if (Array.isArray(this.unassignedMap) || typeof this.unassignedMap !== 'object' || this.unassignedMap === null) {
      this.unassignedMap = {};
    }
    
    this.groups = this.groupsMap[activeClass] || [];
    this.unassigned = this.unassignedMap[activeClass] || [];
    
    if (resetEdit) {
      // 只有在切換班級時才重置編輯狀態為鎖定唯讀，防止跨班誤觸或狀態錯亂
      this.editing = false;
      const toggleBtn = document.getElementById('toggleGroupEditBtn');
      const saveBtn = document.getElementById('saveGroupEditBtn');
      const bannerText = document.getElementById('groupModeText');
      const bannerIcon = document.getElementById('groupModeIcon');

      if (toggleBtn) toggleBtn.innerHTML = '<i class="fa-solid fa-pen"></i> 編輯模式';
      if (saveBtn) saveBtn.classList.add('hidden');
      if (bannerText) bannerText.textContent = '已鎖定，避免誤觸。要調整分組請按「編輯模式」。';
      if (bannerIcon) bannerIcon.className = 'fa-solid fa-lock';
      this.selectedMember = null;
    }

    // 每一組都要有固定編號，改組名、換順序後分數才認得是哪一組（舊資料在這裡補上）
    Object.values(this.groupsMap).forEach(list => {
      if (Array.isArray(list)) list.forEach(g => { if (g && !g.id) g.id = this.newGroupId(); });
    });
    this.syncWithRoster();
    this.sanitizeGroupLeaders();
    if (this.groupsMap[activeClass]) this.groupsMap[activeClass] = this.groups;
    if (this.unassigned.length > 0 || this.unassignedMap[activeClass]) this.unassignedMap[activeClass] = this.unassigned;
    SeatingModule.writeQuietly(StorageManager.KEYS.GROUPS, this.groupsMap);
    SeatingModule.writeQuietly('cozy_teacher_unassigned_groups', this.unassignedMap);
    this.renderGroups();
  },

  newGroupId() {
    return 'grp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  },

  newMember(student, isLeader) {
    return { ...student, note: student.note || '', isLeader };
  },

  // 老師直接打名字加入、不在名冊上的人（舊版沒有 manual 記號，但也沒有學號欄位）
  isManualMember(m) {
    return !!m.manual || !('note' in m || 'cadre' in m || 'remarks' in m);
  },

  // 分組跟著名冊更新：姓名座號換成最新的、移除已不在名冊的人、新學生放到「待分配學生區」
  // 手動加入、本來就不在名冊上的人會留著
  syncWithRoster() {
    if (this.groups.length === 0 && this.unassigned.length === 0) return;
    const before = [...this.groups.flatMap(g => g.members || []), ...this.unassigned];
    const { found, left } = SeatingModule.matchRoster(before, StorageManager.getActiveClassStudents());
    let removed = 0;
    const update = list => (list || []).map(m => {
      if (found.has(m)) return this.newMember(found.get(m), !!m.isLeader);
      if (this.isManualMember(m)) return { ...m, manual: true };
      removed++;
      return null;
    }).filter(Boolean);
    this.groups.forEach(g => { g.members = update(g.members); });
    this.unassigned = update(this.unassigned).concat(left.map(st => this.newMember(st, false)));

    if (removed || left.length) {
      this.selectedMember = null;
      this.draggedMemberInfo = null;
      if (before.length) SeatingModule.noteRosterSync('分組', { added: left.length, removed });
    }
  },

  // 小組分數以加分榜剛存的為準（分組頁手上的可能是舊的），用組別編號對，不用組名
  pullLatestScores() {
    const latest = (StorageManager.get(StorageManager.KEYS.GROUPS, {}) || {})[StorageManager.getActiveClassName()] || [];
    this.groups.forEach(g => {
      const saved = latest.find(x => x.id === g.id);
      if (saved && 'score' in saved) g.score = saved.score;
    });
  },

  // 復原上一步（分組名單；加分榜之後才加的分數會留著）
  // 復原後會消失的組別，如果在那一步之後加過分，先問老師
  async undo() {
    const activeClass = StorageManager.getActiveClassName();
    const steps = this.undoSteps[activeClass] || [];
    const step = steps.at(-1);
    if (!step) return;
    this.pullLatestScores();
    const lost = this.groups.filter(g => g.score && g.score !== (step.scoresAfter[g.id] || 0) && !step.groups.some(x => x.id === g.id));
    if (lost.length) {
      const answer = await App.askConfirm({
        title: '復原後，這些分數會不見',
        confirmText: '還是要復原', cancelText: '先不要復原',
        html: `<div class="ask-modal"><p>這幾組是上一步才有的，之後又加過分。復原後組別和分數都會不見：</p>${CalendarModule.askListHtml(lost.map(g => `${g.name} ${g.score} 分`), 12)}</div>`
      });
      if (answer !== 'confirm' || StorageManager.getActiveClassName() !== activeClass || steps.at(-1) !== step) return;
    }
    steps.pop();
    this.closeUndoToast?.();
    this.groups = step.groups;
    this.unassigned = step.unassigned;
    this.selectedMember = null;
    this.saveActiveGroups({ keepStep: false });
    App.toast('已復原上一步。');
  },

  toastWithUndo(message) {
    const className = this.loadedClass;
    this.closeUndoToast?.();
    this.closeUndoToast = App.toast(message, {
      duration: 8000,
      actionLabel: '復原',
      onAction: () => { if (this.loadedClass === className) this.undo(); }
    });
  },

  saveActiveGroups({ keepStep = true } = {}) {
    const activeClass = StorageManager.getActiveClassName();
    this.pullLatestScores();
    this.sanitizeGroupLeaders();
    this.groupsMap = StorageManager.get(StorageManager.KEYS.GROUPS, {});
    if (Array.isArray(this.groupsMap) || typeof this.groupsMap !== 'object' || this.groupsMap === null) {
      this.groupsMap = {};
    }
    const before = { groups: this.groupsMap[activeClass] || [] };
    this.groupsMap[activeClass] = this.groups;
    
    this.unassignedMap = StorageManager.get('cozy_teacher_unassigned_groups', {});
    if (Array.isArray(this.unassignedMap) || typeof this.unassignedMap !== 'object' || this.unassignedMap === null) {
      this.unassignedMap = {};
    }
    before.unassigned = this.unassignedMap[activeClass] || [];
    this.unassignedMap[activeClass] = this.unassigned;

    // 分組真的有變才記一步，讓老師可以復原
    if (keepStep && JSON.stringify(before) !== JSON.stringify({ groups: this.groups, unassigned: this.unassigned })) {
      const steps = this.undoSteps[activeClass] = this.undoSteps[activeClass] || [];
      steps.push({ ...before, scoresAfter: Object.fromEntries(this.groups.map(g => [g.id, g.score || 0])) });
      if (steps.length > 20) steps.shift();
      this.closeUndoToast?.(); // 提示上的「復原」只對應最近一步
    }
    
    StorageManager.set(StorageManager.KEYS.GROUPS, this.groupsMap);
    StorageManager.set('cozy_teacher_unassigned_groups', this.unassignedMap);
    
    // 廣播給加分榜、輪盤等模組即時刷新小組數據！
    window.dispatchEvent(new Event('rosterUpdated'));
    this.renderGroups();
  },

  // 整理與淨化小組組長邏輯 (確保每組最多只有一位組長；若有組員但無組長則預設第一位為組長)
  sanitizeGroupLeaders() {
    this.groups.forEach(group => {
      if (!group.members || group.members.length === 0) return;

      const leaders = group.members.filter(m => m.isLeader);

      if (leaders.length > 1) {
        // 多位組長（如拖放混入）：保留第一位組長，其餘自動歸為成員
        let foundLeader = false;
        group.members.forEach(m => {
          if (m.isLeader) {
            if (!foundLeader) {
              foundLeader = true;
            } else {
              m.isLeader = false;
            }
          }
        });
      } else if (leaders.length === 0) {
        // 無組長：自動設第一位 (index 0) 為預設組長
        group.members[0].isLeader = true;
      }
    });

    // 清理未分配區學生的 isLeader 標籤
    this.unassigned.forEach(m => {
      m.isLeader = false;
    });
  },

  bindEvents() {
    // ✏️ 切換編輯模式 / 🔒 鎖定唯讀模式
    document.getElementById('toggleGroupEditBtn')?.addEventListener('click', () => {
      this.toggleEditMode();
    });

    // 💾 儲存分組設定
    document.getElementById('saveGroupEditBtn')?.addEventListener('click', () => {
      this.saveEditMode();
    });

    document.getElementById('undoGroupBtn')?.addEventListener('click', () => this.undo());

    document.getElementById('groupModeSelect')?.addEventListener('change', (e) => {
      const label = document.getElementById('groupCountLabel');
      if (label) {
        label.textContent = (e.target.value === 'numGroups') ? '目標總組數：' : '每組人數：';
      }
    });

    // 自動生成隨機分組
    document.getElementById('generateGroupsBtn')?.addEventListener('click', () => {
      this.generateGroups();
    });

    // 一鍵預設各組第一位為組長
    document.getElementById('resetLeadersBtn')?.addEventListener('click', () => {
      if (!this.editing) {
        this.toggleEditMode();
      }
      this.groups.forEach(g => {
        g.members.forEach((m, idx) => {
          m.isLeader = (idx === 0);
        });
      });
      this.saveActiveGroups();
      App.toast('已將各組排在第 1 位的學生確認為該組組長。');
    });

    // 手動新增小組
    document.getElementById('addGroupManualBtn')?.addEventListener('click', () => {
      if (!this.editing) {
        this.toggleEditMode();
      }
      this.addNewGroup();
    });

    // 匯出分組與課堂評分 Excel 表單
    document.getElementById('exportGroupsExcelBtn')?.addEventListener('click', () => {
      this.exportExcel();
    });

    // 同步至加分榜
    document.getElementById('groupsSyncToPointsBtn')?.addEventListener('click', () => {
      if (this.groups.length === 0) return alert('請先建立或生成分組！');
      this.saveActiveGroups(); // 分數以加分榜為準，這裡不會動到
      App.toast('分組已更新到「分組競賽榜」，原有分數不變。');
      document.querySelector('.nav-item[data-tab="points"]')?.click();
      document.getElementById('viewTeamPointsBtn')?.click();
    });
  },

  toggleEditMode() {
    this.editing = !this.editing;
    const toggleBtn = document.getElementById('toggleGroupEditBtn');
    const saveBtn = document.getElementById('saveGroupEditBtn');
    const bannerText = document.getElementById('groupModeText');
    const bannerIcon = document.getElementById('groupModeIcon');

    if (this.editing) {
      if (toggleBtn) toggleBtn.innerHTML = '<i class="fa-solid fa-lock"></i> 鎖定唯讀';
      if (saveBtn) saveBtn.classList.remove('hidden');
      if (bannerText) bannerText.textContent = '編輯中：拖曳成員可換組，點「成員」可設為組長。每一步都會自動存檔，排錯了按「復原上一步」。';
      if (bannerIcon) bannerIcon.className = 'fa-solid fa-pen';
    } else {
      if (toggleBtn) toggleBtn.innerHTML = '<i class="fa-solid fa-pen"></i> 編輯模式';
      if (saveBtn) saveBtn.classList.add('hidden');
      if (bannerText) bannerText.textContent = '已鎖定，避免誤觸。要調整分組請按「編輯模式」。';
      if (bannerIcon) bannerIcon.className = 'fa-solid fa-lock';
      this.selectedMember = null;
    }
    this.renderGroups();
  },

  saveEditMode() {
    this.saveActiveGroups();
    this.editing = false;
    this.selectedMember = null;

    const toggleBtn = document.getElementById('toggleGroupEditBtn');
    const saveBtn = document.getElementById('saveGroupEditBtn');
    const bannerText = document.getElementById('groupModeText');
    const bannerIcon = document.getElementById('groupModeIcon');

    if (toggleBtn) toggleBtn.innerHTML = '<i class="fa-solid fa-pen"></i> 編輯模式';
    if (saveBtn) saveBtn.classList.add('hidden');
    if (bannerText) bannerText.textContent = '已鎖定，避免誤觸。要調整分組請按「編輯模式」。';
    if (bannerIcon) bannerIcon.className = 'fa-solid fa-lock';

    if (typeof confetti === 'function') {
      confetti({ particleCount: 40, spread: 60, origin: { y: 0.6 } });
    }
    App.toast('分組已儲存。');
    this.renderGroups();
  },

  // 匯出分組與課堂評分 Excel 表單
  exportExcel() {
    const activeClass = StorageManager.getActiveClassName();
    if (!this.groups || this.groups.length === 0) {
      return App.toast('目前還沒有分組，請先按「開始自動分組」。');
    }

    const exportRows = [];

    this.groups.forEach((grp, grpIdx) => {
      const groupName = grp.name || `第 ${grpIdx + 1} 組`;
      if (grp.members && grp.members.length > 0) {
        grp.members.forEach((st, memIdx) => {
          const isLeader = st.isLeader || (grp.leaderId && grp.leaderId === st.id) || memIdx === 0;
          exportRows.push({
            '班級': activeClass,
            '組別': groupName,
            '座號': st.number || (memIdx + 1),
            '姓名': st.name || '',
            '組內身份': isLeader ? '⭐ 組長' : '組員',
            '性別/備註': st.note || '',
            '課堂評分/成績': ''
          });
        });
      }
    });

    if (this.unassigned && this.unassigned.length > 0) {
      this.unassigned.forEach((st, memIdx) => {
        exportRows.push({
          '班級': activeClass,
          '組別': '（未分組）',
          '座號': st.number || (memIdx + 1),
          '姓名': st.name || '',
          '組內身份': '',
          '性別/備註': st.note || '',
          '課堂評分/成績': ''
        });
      });
    }

    if (exportRows.length === 0) {
      return alert('分組名單中尚無任何學生資料！');
    }

    const timestamp = StorageManager.getFormattedTimestamp();
    StorageManager.exportExcel(exportRows, `${timestamp}_${activeClass}_學生分組評分表.xlsx`);
  },

  // 重新分組前，會弄丟分數、組名或手動加入的人時先問；剛分好還沒用過就不問
  // 回傳 'reset'（全部重來）、'keep'（保留組名和分數）、null（取消）
  async askBeforeRegroup(numGroups) {
    const scored = this.groups.filter(g => g.score);
    const renamed = this.groups.filter(g => !/^第 \d+ 組$/.test(g.name));
    const manual = [...this.groups.flatMap(g => g.members), ...this.unassigned].filter(m => m.manual);
    if (scored.length === 0 && renamed.length === 0 && manual.length === 0) return 'reset';
    if (!document.getElementById('modalBackdrop')?.classList.contains('hidden')) return null;

    const lines = ['全班會重新隨機分組，現在的組員名單會換掉。'];
    if (scored.length) lines.push(`目前分數：${scored.map(g => `${escapeHtmlText(g.name)} ${g.score} 分`).join('、')}。`);
    if (manual.length) lines.push(`手動加入、不在名冊上的 ${manual.length} 人（${manual.map(m => escapeHtmlText(m.name)).join('、')}）不會留下。`);
    let choices = '';
    if (scored.length || renamed.length) {
      const lost = this.groups.slice(numGroups).filter(g => g.score);
      choices = `
        <label class="regroup-choice"><input type="radio" name="regroupMode" value="keep" checked>
          <span><b>保留組名和分數</b>：新的第 1 組沿用原本第 1 組的組名和分數，依此類推。${lost.length ? `組數變少，${lost.map(g => `${escapeHtmlText(g.name)}的 ${g.score} 分`).join('、')}會不見。` : ''}</span></label>
        <label class="regroup-choice"><input type="radio" name="regroupMode" value="reset">
          <span><b>全部重來</b>：組名改回第 1 組、第 2 組，分數歸零。</span></label>`;
    }
    const ok = await App.askForm({
      title: '要重新分組嗎？',
      hint: `${lines.join('<br>')}${choices}<br>分完後還可以按「復原」。`,
      fields: [],
      confirmText: '重新分組'
    });
    if (!ok) return null;
    return document.querySelector('input[name="regroupMode"]:checked')?.value || 'reset';
  },

  // 自動隨機分組
  async generateGroups() {
    const students = StorageManager.getActiveClassStudents();
    if (students.length === 0) return alert('請先在名條管理中建立學生名錄！');

    const shuffled = [...students].sort(() => Math.random() - 0.5);
    const mode = document.getElementById('groupModeSelect').value;
    const targetVal = parseInt(document.getElementById('groupTargetNum').value, 10) || 4;

    let numGroups = targetVal;
    if (mode === 'perGroup') {
      numGroups = Math.ceil(students.length / targetVal);
    }

    this.pullLatestScores();
    const hadGroups = this.groups.length > 0;
    const choice = await this.askBeforeRegroup(numGroups);
    if (!choice) return;
    if (!this.editing) this.toggleEditMode();

    const old = choice === 'keep' ? this.groups : [];
    this.groups = Array.from({ length: numGroups }, (_, i) => ({
      id: old[i]?.id || this.newGroupId(), // 沿用編號，復原時才認得之後加的分數
      name: old[i]?.name || `第 ${i + 1} 組`,
      score: old[i]?.score || 0,
      members: []
    }));
    this.unassigned = [];

    shuffled.forEach((st, idx) => {
      const gIdx = idx % numGroups;
      this.groups[gIdx].members.push(this.newMember(st, this.groups[gIdx].members.length === 0));
    });

    this.selectedMember = null;
    this.saveActiveGroups();
    if (hadGroups) this.toastWithUndo(choice === 'keep' ? '已重新分組並存檔，組名和分數保留。' : '已重新分組並存檔。');
  },

  // 手動新增一組
  addNewGroup() {
    const nextNum = this.groups.length + 1;
    this.groups.push({
      id: this.newGroupId(),
      name: `第 ${nextNum} 組`,
      score: 0,
      members: []
    });
    this.saveActiveGroups();
  },

  // 重新命名小組
  async renameGroup(gIdx) {
    if (!this.editing) return;
    const group = this.groups[gIdx];
    if (!group) return;
    const newName = await App.askText('修改組別名稱', '組別名稱：', group.name);
    const target = this.groups.find(g => g.id === group.id); // 視窗開著時分組可能重新讀過
    if (target && newName && newName.trim()) {
      target.name = newName.trim();
      this.saveActiveGroups();
    }
  },

  // 刪除小組
  deleteGroup(gIdx) {
    if (!this.editing) return alert('目前為 🔒 唯讀模式！請先點擊右上角「編輯模式」解鎖。');
    const group = this.groups[gIdx];
    if (!group) return;
    this.pullLatestScores();
    const scoreNote = group.score ? `這一組的 ${group.score} 分會一起刪除，` : '';
    if (confirm(`確定要刪除「${group.name}」嗎？${scoreNote}組內學生會移到「待分配學生區」。`)) {
      this.unassigned.push(...group.members);
      this.groups.splice(gIdx, 1);
      this.selectedMember = null;
      this.saveActiveGroups();
      this.toastWithUndo(`已刪除「${group.name}」。`);
    }
  },

  // 切換/指定組長 (單一組長原則：點擊該生即切換為本組唯一組長)
  toggleLeader(gIdx, mIdx) {
    if (!this.editing) return alert('目前為 🔒 唯讀模式！請先點擊右上角「編輯模式」解鎖。');
    const group = this.groups[gIdx];
    if (!group || !group.members[mIdx]) return;

    const targetMember = group.members[mIdx];
    const isCurrentlyLeader = targetMember.isLeader;

    // 先將同組所有成員皆重置為非組長
    group.members.forEach(m => {
      m.isLeader = false;
    });

    // 若原本不是組長 -> 指定該生為本組唯一組長；若原本是組長 -> 取消其組長身份
    if (!isCurrentlyLeader) {
      targetMember.isLeader = true;
    }

    this.saveActiveGroups();
  },

  // 手動加入學生至指定組別
  async addMemberToGroup(gIdx) {
    if (!this.editing) return alert('目前為 🔒 唯讀模式！請先點擊右上角「編輯模式」解鎖。');
    const groupId = this.groups[gIdx]?.id;
    const name = await App.askText('加入學生到本組', '學生姓名：');
    const group = this.groups.find(g => g.id === groupId);
    if (!name || !name.trim() || !group) return;

    // 名字就在「待分配學生區」時，直接把那個人移過來，不要多出一個同名的人
    const waitingIdx = this.unassigned.findIndex(m => m.name === name.trim());
    if (waitingIdx >= 0) {
      group.members.push(this.unassigned.splice(waitingIdx, 1)[0]);
    } else {
      group.members.push({
        id: Date.now().toString(),
        number: group.members.length + 1,
        name: name.trim(),
        manual: true,
        isLeader: group.members.length === 0
      });
    }

    this.saveActiveGroups();
  },

  // 從組別中移除學生
  removeMember(gIdx, mIdx) {
    if (!this.editing) return alert('目前為 🔒 唯讀模式！請先點擊右上角「編輯模式」解鎖。');
    const st = this.groups[gIdx].members.splice(mIdx, 1)[0];
    if (st) {
      st.isLeader = false;
      this.unassigned.push(st);
    }
    this.saveActiveGroups();
  },

  // 點擊學生卡片 (選擇或移動/對換)
  handleMemberClick(gIdx, mIdx, isUnassigned = false) {
    if (!this.editing) return;

    if (!this.selectedMember) {
      this.selectedMember = { gIdx, mIdx, isUnassigned };
      this.renderGroups();
      return;
    }

    if (
      this.selectedMember.gIdx === gIdx &&
      this.selectedMember.mIdx === mIdx &&
      this.selectedMember.isUnassigned === isUnassigned
    ) {
      this.selectedMember = null;
      this.renderGroups();
      return;
    }

    this.moveOrSwapMembers(this.selectedMember, { gIdx, mIdx, isUnassigned });
    this.selectedMember = null;
    this.saveActiveGroups();
  },

  // 點擊組別空白處或標頭 (將選取的學生直接移入此組)
  handleGroupClick(targetGIdx) {
    if (!this.editing || !this.selectedMember) return;

    const source = this.selectedMember;
    if (source.gIdx === targetGIdx && !source.isUnassigned) {
      this.selectedMember = null;
      this.renderGroups();
      return;
    }

    let st;
    if (source.isUnassigned) {
      st = this.unassigned.splice(source.mIdx, 1)[0];
    } else {
      st = this.groups[source.gIdx].members.splice(source.mIdx, 1)[0];
    }

    if (st) {
      this.groups[targetGIdx].members.push(st);
    }

    this.selectedMember = null;
    this.saveActiveGroups();
  },

  // 移動或對換學生
  moveOrSwapMembers(src, dest) {
    let srcSt, destSt;

    if (src.isUnassigned) {
      srcSt = this.unassigned[src.mIdx];
    } else {
      srcSt = this.groups[src.gIdx].members[src.mIdx];
    }

    if (dest.isUnassigned) {
      destSt = this.unassigned[dest.mIdx];
    } else {
      destSt = this.groups[dest.gIdx].members[dest.mIdx];
    }

    if (src.isUnassigned) {
      this.unassigned[src.mIdx] = destSt;
    } else {
      this.groups[src.gIdx].members[src.mIdx] = destSt;
    }

    if (dest.isUnassigned) {
      this.unassigned[dest.mIdx] = srcSt;
    } else {
      this.groups[dest.gIdx].members[dest.mIdx] = srcSt;
    }
  },

  // 拖動處理 (Drag & Drop)
  handleDragStart(e, gIdx, mIdx, isUnassigned = false) {
    if (!this.editing) return;
    this.draggedMemberInfo = { gIdx, mIdx, isUnassigned };
    e.dataTransfer.effectAllowed = 'move';
  },

  handleDragOver(e, gIdx) {
    if (!this.editing) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const card = document.getElementById(`groupCard_${gIdx}`);
    if (card) card.classList.add('drag-over');
  },

  handleDragLeave(gIdx) {
    const card = document.getElementById(`groupCard_${gIdx}`);
    if (card) card.classList.remove('drag-over');
  },

  // 拖曳至具體學生卡片上 (支援同組內自由拉動排序與跨組插入)
  handleMemberDragOver(e, gIdx, mIdx) {
    if (!this.editing) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    const el = document.getElementById(`memberItem_${gIdx}_${mIdx}`);
    if (el) el.classList.add('drag-over');
  },

  handleMemberDragLeave(gIdx, mIdx) {
    const el = document.getElementById(`memberItem_${gIdx}_${mIdx}`);
    if (el) el.classList.remove('drag-over');
  },

  handleMemberDrop(e, targetGIdx, targetMIdx) {
    if (!this.editing) return;
    e.preventDefault();
    e.stopPropagation();
    this.handleMemberDragLeave(targetGIdx, targetMIdx);

    if (!this.draggedMemberInfo) return;
    const src = this.draggedMemberInfo;

    // 同一組內拉動排序
    if (src.gIdx === targetGIdx && !src.isUnassigned) {
      if (src.mIdx === targetMIdx) return;

      const members = this.groups[targetGIdx].members;
      const [movedSt] = members.splice(src.mIdx, 1);
      members.splice(targetMIdx, 0, movedSt);

      this.draggedMemberInfo = null;
      this.saveActiveGroups();
      return;
    }

    // 跨組移入特定位置
    let st;
    if (src.isUnassigned) {
      st = this.unassigned.splice(src.mIdx, 1)[0];
    } else {
      st = this.groups[src.gIdx].members.splice(src.mIdx, 1)[0];
    }

    if (st) {
      this.groups[targetGIdx].members.splice(targetMIdx, 0, st);
    }

    this.draggedMemberInfo = null;
    this.saveActiveGroups();
  },

  handleDrop(e, targetGIdx) {
    if (!this.editing) return;
    e.preventDefault();
    this.handleDragLeave(targetGIdx);

    if (!this.draggedMemberInfo) return;
    const src = this.draggedMemberInfo;

    if (src.gIdx === targetGIdx && !src.isUnassigned) return;

    let st;
    if (src.isUnassigned) {
      st = this.unassigned.splice(src.mIdx, 1)[0];
    } else {
      st = this.groups[src.gIdx].members.splice(src.mIdx, 1)[0];
    }

    if (st) {
      this.groups[targetGIdx].members.push(st);
    }

    this.draggedMemberInfo = null;
    this.selectedMember = null;
    this.saveActiveGroups();
  },

  // 渲染所有小組卡片與未分配區域
  renderGroups() {
    const container = document.getElementById('groupsDisplayArea');
    if (!container) return;

    const activeClass = StorageManager.getActiveClassName();
    document.getElementById('undoGroupBtn')?.classList.toggle('hidden', !(this.undoSteps[activeClass] || []).length);

    if (this.groups.length === 0 && this.unassigned.length === 0) {
      container.innerHTML = `
        <div class="text-center text-muted padding-20" style="grid-column: 1 / -1;">
          【${escapeHtmlText(activeClass)}】還沒有分組。選好分組方式與組數，按「開始自動分組」就完成了。
        </div>
      `;
      return;
    }

    let html = '';

    // 若有未分配學生的暫存區
    if (this.unassigned.length > 0) {
      html += `
        <div class="unassigned-container col-span-full">
          <div class="unassigned-title">
            <i class="fa-solid fa-user-clock"></i> 待分配學生區 (${this.unassigned.length}人)：
          </div>
          <div class="groups-container">
            ${this.unassigned.map((st, mIdx) => {
              const isSelected = this.selectedMember &&
                this.selectedMember.isUnassigned &&
                this.selectedMember.mIdx === mIdx;
              return `
                <div class="group-member-item ${isSelected ? 'selected-member' : ''} ${!this.editing ? 'locked' : ''}"
                     id="memberItem_-1_${mIdx}"
                     draggable="${this.editing}"
                     ${this.editing ? `
                       ondragstart="GroupsModule.handleDragStart(event, -1, ${mIdx}, true)"
                       onclick="GroupsModule.handleMemberClick(-1, ${mIdx}, true)"
                     ` : 'title="目前為 🔒 唯讀模式（點擊右上角「編輯模式」進行調整）"'} >
                  <div class="member-info">
                    <span>#${escapeHtmlText(st.number || '?')} <strong>${escapeHtmlText(st.name)}</strong></span>
                  </div>
                  ${this.editing ? '<span class="text-muted" style="font-size:0.8rem;">點擊移入組別</span>' : ''}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    // 各小組卡片
    html += this.groups.map((group, gIdx) => {
      return `
        <div class="group-card" id="groupCard_${gIdx}"
             ${this.editing ? `
               ondragover="GroupsModule.handleDragOver(event, ${gIdx})"
               ondragleave="GroupsModule.handleDragLeave(${gIdx})"
               ondrop="GroupsModule.handleDrop(event, ${gIdx})"
             ` : ''} >
          
          <div class="group-card-header">
            <div class="group-title-box">
              <span class="group-title" ${this.editing ? `title="點擊可修改組名" onclick="GroupsModule.renameGroup(${gIdx})"` : ''}>
                ${escapeHtmlText(group.name)} (${group.members.length}人) ${this.editing ? '<i class="fa-solid fa-pen-to-square" style="font-size:0.8rem; opacity:0.6;"></i>' : ''}
              </span>
            </div>
            ${this.editing ? `
              <div class="group-actions">
                <button class="btn btn-sm btn-outline" title="新增成員至本組" onclick="GroupsModule.addMemberToGroup(${gIdx})">
                  <i class="fa-solid fa-user-plus"></i>
                </button>
                <button class="btn btn-sm btn-outline-danger" title="刪除此組" onclick="GroupsModule.deleteGroup(${gIdx})">
                  <i class="fa-solid fa-trash"></i>
                </button>
              </div>
            ` : ''}
          </div>

          <div class="group-member-list" ${this.editing ? `onclick="GroupsModule.handleGroupClick(${gIdx})"` : ''}>
            ${group.members.length === 0 ? `
              <div class="text-center text-muted" style="padding:20px; font-size:0.9rem;">
                （空組別）${this.editing ? '<br>可將學生拖放至此處或點擊移入' : ''}
              </div>
            ` : group.members.map((st, mIdx) => {
              const isSelected = this.selectedMember &&
                !this.selectedMember.isUnassigned &&
                this.selectedMember.gIdx === gIdx &&
                this.selectedMember.mIdx === mIdx;

              return `
                <div class="group-member-item ${isSelected ? 'selected-member' : ''} ${!this.editing ? 'locked' : ''}"
                     id="memberItem_${gIdx}_${mIdx}"
                     draggable="${this.editing}"
                     ${this.editing ? `
                       ondragstart="GroupsModule.handleDragStart(event, ${gIdx}, ${mIdx}, false)"
                       ondragover="GroupsModule.handleMemberDragOver(event, ${gIdx}, ${mIdx})"
                       ondragleave="GroupsModule.handleMemberDragLeave(${gIdx}, ${mIdx})"
                       ondrop="GroupsModule.handleMemberDrop(event, ${gIdx}, ${mIdx})"
                       onclick="event.stopPropagation(); GroupsModule.handleMemberClick(${gIdx}, ${mIdx}, false)"
                     ` : 'title="已鎖定，按「編輯模式」才能調整"'}>
                  
                  <div class="member-info">
                    <span>#${escapeHtmlText(st.number || '')} <strong>${escapeHtmlText(st.name)}</strong></span>
                  </div>

                  <div class="member-controls">
                    <span class="status-tag ${st.isLeader ? 'active' : 'pending'}"
                          style="${this.editing ? 'cursor:pointer;' : ''}"
                          ${this.editing ? `title="點擊設定為本組唯一組長 (或點擊取消)" onclick="event.stopPropagation(); GroupsModule.toggleLeader(${gIdx}, ${mIdx})"` : ''}>
                      ${st.isLeader ? '組長 👑' : '成員'}
                    </span>
                    ${this.editing ? `
                      <button class="btn btn-sm btn-outline-danger" style="padding:2px 6px;"
                              title="從本組移出"
                              onclick="event.stopPropagation(); GroupsModule.removeMember(${gIdx}, ${mIdx})">
                        &times;
                      </button>
                    ` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = html;
  },

  printA4Poster() {
    const activeClass = StorageManager.getActiveClassName();
    if (!this.groups || this.groups.length === 0) return alert('目前班級尚未建立任何小組！');

    const printWin = window.open('', '_blank', 'width=1000,height=800');
    if (!printWin) return alert('請允許開啟彈出視窗以進行 A4 列印！');

    let groupsHtml = '';
    this.groups.forEach((g, idx) => {
      const memberNames = (g.members || []).map(m => `#${escapeHtmlText(m.number || '')} ${escapeHtmlText(m.name)} ${m.id === g.leaderId ? '(組長)' : ''}`).join('<br>');

      groupsHtml += `
        <div style="border: 2px solid #333; padding: 14px; border-radius: 8px; background: #fff;">
          <h3 style="margin: 0 0 10px 0; font-size: 16pt; border-bottom: 2px dashed #666; padding-bottom: 6px; color: #000;">
            ${escapeHtmlText(g.name || `第 ${idx + 1} 組`)}
          </h3>
          <div style="font-size: 12pt; line-height: 1.8; color: #222;">
            ${memberNames || '（暫無組員）'}
          </div>
        </div>
      `;
    });

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>${escapeHtmlText(activeClass)} 班級小組分組表 (A4張貼版)</title>
        <style>
          @page { size: A4 landscape; margin: 15mm; }
          body { font-family: 'Iansui', 'Microsoft JhengHei', sans-serif; margin: 0; padding: 0; background: #fff; color: #000; }
          .header { text-align: center; margin-bottom: 20px; }
          .header h1 { margin: 0; font-size: 24pt; letter-spacing: 2px; }
          .header p { margin: 4px 0 0 0; font-size: 11pt; color: #555; }
          .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>【${escapeHtmlText(activeClass)}】班級小組名冊與組長表</h1>
          <p>列印日期：${new Date().toLocaleDateString('zh-TW')} | 呢喃咖啡館教師智慧小手帳</p>
        </div>
        <div class="grid">${groupsHtml}</div>
        <script>
          window.onload = () => { window.print(); };
        </script>
      </body>
      </html>
    `);
    printWin.document.close();
  }
};
