const RosterModule = {
  editing: false,
  editingClass: null,    // 正在編輯哪一班：存檔一律存回這一班
  originalStudents: [],  // 開始編輯時的名單，用來判斷有沒有改過
  orderChanged: false,   // 編輯時調過順序
  tempStudents: null,

  // 名冊是否正在編輯（自動換班、多分頁同步會查）
  isEditing() {
    return this.editing;
  },

  // 編輯中，而且真的有改到東西
  hasUnsavedChanges() {
    return this.editing && JSON.stringify(this.tempStudents) !== JSON.stringify(this.originalStudents);
  },

  init() {
    this.renderClassSelect();
    this.renderRosterTable();
    this.bindEvents();

    window.addEventListener('rosterUpdated', () => {
      this.refreshAll();
    });
  },

  bindEvents() {
    // 編輯中每打一個字就記下來，切到別頁再回來也不會不見
    document.getElementById('rosterTableBody')?.addEventListener('input', () => {
      if (this.editing) this.syncInputsToData();
    });

    // 班級管理頁面下拉選單切換
    document.getElementById('rosterClassSelect')?.addEventListener('change', (e) => {
      const selectedClass = e.target.value;
      if (typeof changeActiveClassWithGuard === 'function') {
        changeActiveClassWithGuard(selectedClass, e.target);
      } else {
        StorageManager.set(StorageManager.KEYS.ACTIVE_CLASS, selectedClass);
        this.notifyRosterChanged();
      }
    });

    // 新增班級
    document.getElementById('createNewClassBtn')?.addEventListener('click', async () => {
      const input = document.getElementById('rosterClassNameInput');
      const className = input.value.trim();
      if (!className) return alert('請輸入班級名稱！');
      if (!await this.leaveEditing()) return;
      
      const classes = StorageManager.get(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses());
      if (!classes[className]) {
        classes[className] = [];
        StorageManager.set(StorageManager.KEYS.CLASSES, classes);
      }
      StorageManager.set(StorageManager.KEYS.ACTIVE_CLASS, className);
      input.value = '';
      this.notifyRosterChanged();
    });

    // 刪除當前班級
    document.getElementById('deleteCurrentClassBtn')?.addEventListener('click', () => {
      const activeClass = StorageManager.getActiveClassName();
      if (confirm(`確定要刪除「${activeClass}」班級及其所有學生名單、成績紀錄、作業與分組嗎？`)) {
        const students = StorageManager.getActiveClassStudents();
        const studentIds = new Set(students.map(s => s.id));

        let classes = StorageManager.get(StorageManager.KEYS.CLASSES, {});
        if (Array.isArray(classes) || typeof classes !== 'object' || classes === null) {
          classes = {};
        }
        delete classes[activeClass];
        StorageManager.set(StorageManager.KEYS.CLASSES, classes);

        const points = StorageManager.get(StorageManager.KEYS.POINTS, {});
        // 之前重新匯入時移出名冊的學生，保留的紀錄也一起刪
        const removedMap = StorageManager.get(StorageManager.KEYS.ROSTER_REMOVED, {}) || {};
        (removedMap[activeClass] || []).forEach(s => studentIds.add(s.id));
        delete removedMap[activeClass];
        StorageManager.set(StorageManager.KEYS.ROSTER_REMOVED, removedMap);

        studentIds.forEach(id => delete points[id]);
        StorageManager.set(StorageManager.KEYS.POINTS, points);

        // 刪除該班級的分組
        const groupsMap = StorageManager.get(StorageManager.KEYS.GROUPS, {});
        delete groupsMap[activeClass];
        StorageManager.set(StorageManager.KEYS.GROUPS, groupsMap);

        // 刪除該班級的待分配小組暫存區
        const unassignedMap = StorageManager.get('cozy_teacher_unassigned_groups', {});
        delete unassignedMap[activeClass];
        StorageManager.set('cozy_teacher_unassigned_groups', unassignedMap);

        const homeworkData = StorageManager.get(StorageManager.KEYS.HOMEWORK, {});
        if (Array.isArray(homeworkData)) {
          // 舊版格式：作業陣列，逐筆移除該班學生紀錄
          homeworkData.forEach(hw => {
            if (hw && hw.records) {
              studentIds.forEach(id => delete hw.records[id]);
            }
          });
          StorageManager.set(StorageManager.KEYS.HOMEWORK, homeworkData);
        } else if (homeworkData && typeof homeworkData === 'object') {
          delete homeworkData[activeClass];
          StorageManager.set(StorageManager.KEYS.HOMEWORK, homeworkData);
        }

        const progressMap = StorageManager.get(StorageManager.KEYS.PROGRESS, {});
        if (progressMap && typeof progressMap === 'object') {
          delete progressMap[activeClass];
          StorageManager.set(StorageManager.KEYS.PROGRESS, progressMap);
        }

        // 刪除該班級的座位表
        const seatingMap = StorageManager.get(StorageManager.KEYS.SEATING, {});
        delete seatingMap[activeClass];
        StorageManager.set(StorageManager.KEYS.SEATING, seatingMap);

        const remainingKeys = Object.keys(classes);
        if (remainingKeys.length > 0) {
          StorageManager.set(StorageManager.KEYS.ACTIVE_CLASS, remainingKeys[0]);
        } else {
          StorageManager.set(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses());
          StorageManager.set(StorageManager.KEYS.ACTIVE_CLASS, '501班');
        }

        alert(`已成功刪除「${activeClass}」及其所有成績、作業與連動資料！`);
        window.location.reload();
      }
    });

    // 手動新增學生
    document.getElementById('addStudentManualBtn')?.addEventListener('click', async () => {
      const peek = this.editing ? (this.tempStudents || []) : StorageManager.getActiveClassStudents();
      const suggested = peek.length > 0 ? Math.max(...peek.map(s => s.number || 0)) + 1 : 1;
      const form = await App.askForm({
        title: `新增學生（${this.editingClass || StorageManager.getActiveClassName()}）`,
        confirmText: '新增',
        fields: [
          { name: 'name', label: '姓名：' },
          { name: 'number', label: '座號：', value: String(suggested), type: 'number' },
          { name: 'note', label: '學號（選填）：', required: false },
          { name: 'cadre', label: '幹部（選填）：', placeholder: '例如：班長', required: false },
          { name: 'remarks', label: '備註（選填）：', required: false }
        ]
      });
      if (!form || !form.name) return;
      const name = form.name;

      let students;
      if (this.editing) {
        students = this.tempStudents || [];
      } else {
        students = StorageManager.getActiveClassStudents();
      }

      const nextNumber = students.length > 0 ? Math.max(...students.map(s => s.number || 0)) + 1 : 1;
      const number = form.number || nextNumber;
      const note = form.note || '';
      const cadre = form.cadre || '';
      const remarks = form.remarks || '';

      students.push({
        id: Date.now().toString(),
        number: parseInt(number, 10) || nextNumber,
        name: name.trim(),
        note: note.trim(),
        cadre: cadre.trim(),
        remarks: remarks.trim()
      });

      if (this.editing) {
        this.tempStudents = students;
        this.renderRosterTable();
      } else {
        this.saveActiveStudents(students);
      }
    });

    // Excel 匯入 (同時支援公假系統多班級、多頁籤 Sheet 與單班名條)
    document.getElementById('rosterExcelInput')?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = ''; // 先清空，取消後才能再選同一個檔案
      if (!file || !await this.leaveEditing()) return;

      try {
        const parseFn = StorageManager.parseMultiClassExcelFile || StorageManager.parseExcelFile;
        if (typeof parseFn !== 'function') {
          return alert('解析組件未更新，請按 Ctrl+F5 強制重新整理網頁！');
        }

        const classResultMap = await parseFn.call(StorageManager, file);
        const classNames = Object.keys(classResultMap);

        if (classNames.length === 0) {
          return alert('匯入失敗：未在 Excel 檔案中解析出有效的學生名冊！');
        }

        let plan = this.planImport(classResultMap);
        const lookAlike = plan.filter(p => p.lookAlike);
        if (lookAlike.length > 0) {
          const answer = await App.askConfirm({
            title: '是同一班學生嗎？',
            html: this.sameClassHtml(lookAlike),
            confirmText: '是同一班', altText: '不是同一班', cancelText: '取消匯入'
          });
          if (!answer) return;
          if (answer === 'confirm') plan = this.planImport(classResultMap, lookAlike.map(p => p.className));
        }
        const updates = plan.filter(p => !p.isNew);
        if (updates.length > 0) {
          const ok = await App.askConfirm({
            title: `匯入「${file.name}」`,
            html: this.importPlanHtml(plan),
            confirmText: '確定匯入'
          });
          if (!ok) return;
        }
        this.applyImport(plan);
      } catch (err) {
        alert(`匯入 Excel 失敗：${err.message || err}`);
        console.error(err);
      }
    });

    // 下載多班級 / 公假系統 Excel 範例檔 (完全對齊公假系統格式)
    document.getElementById('downloadMultiRosterSampleBtn')?.addEventListener('click', () => {
      const sampleData = [
        { '學號': '999001', '班級': '401', '座號': '01', '姓名': '王小明' },
        { '學號': '999002', '班級': '401', '座號': '02', '姓名': '陳小華' },
        { '學號': '999003', '班級': '401', '座號': '03', '姓名': '林小美' },
        { '學號': '999004', '班級': '401', '座號': '04', '姓名': '張小強' },
        { '學號': '999005', '班級': '401', '座號': '05', '姓名': '李小玉' },
        { '學號': '999006', '班級': '401', '座號': '06', '姓名': '黃小德' },
        { '學號': '999007', '班級': '401', '座號': '07', '姓名': '吳小凱' },
        { '學號': '999008', '班級': '401', '座號': '08', '姓名': '劉小安' },
        { '學號': '999009', '班級': '402', '座號': '01', '姓名': '蔡小明' },
        { '學號': '999010', '班級': '402', '座號': '02', '姓名': '楊小美' }
      ];
      const timestamp = StorageManager.getFormattedTimestamp();
      StorageManager.exportExcel(sampleData, `${timestamp}_公假系統名冊格式範例.xlsx`);
    });

    // 下載單班名條範例檔
    document.getElementById('downloadRosterSampleBtn')?.addEventListener('click', () => {
      const sampleData = [
        { '座號': 1, '姓名': '張小明', '學號': '114001', '幹部': '班長', '備註': '午餐抬箱手' },
        { '座號': 2, '姓名': '李小華', '學號': '114002', '幹部': '副班長', '備註': '收各科作業' },
        { '座號': 3, '姓名': '王大同', '學號': '114003', '幹部': '風紀股長', '備註': '登記秩序' }
      ];
      const timestamp = StorageManager.getFormattedTimestamp();
      StorageManager.exportExcel(sampleData, `${timestamp}_單班學生名條範例檔.xlsx`);
    });
  },

  // 比對匯入的名單和現有名冊：同一個人沿用原本的編號，分數、作業、點名才接得上
  // 回傳每班一筆 { className, students, kept, added, returned, missing, renamed, moved, lookAlike, isNew }
  // lookAlike：座號和姓名幾乎都相同、只有學號不同的人數（要問老師是不是同一班）；sameClasses：老師回答過「是同一班」的班級
  planImport(classResultMap, sameClasses = []) {
    const classes = StorageManager.get(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses()) || {};
    const removedMap = StorageManager.get(StorageManager.KEYS.ROSTER_REMOVED, {}) || {};
    const demo = StorageManager.getDefaultClasses();

    // 「401」和「401班」是同一班
    const bare = name => name.replace(/\s+/g, '').replace(/班$/, '');
    const parsed = {};
    Object.keys(classResultMap).forEach(name => {
      const target = classes[name] ? name : (Object.keys(classes).find(c => bare(c) === bare(name)) || name);
      parsed[target] = (parsed[target] || []).concat(classResultMap[name]);
    });

    return Object.keys(parsed).map(className => {
      // 同一位學生在檔案裡出現兩次（例如兩個工作表）只留一筆
      const seen = new Set();
      const rows = parsed[className].filter(st => {
        const key = JSON.stringify([st.name, st.note, st.noteIsId && st.note ? '' : st.number]);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      // 座號和姓名相同、其中一列沒有學號的，也是同一位，留有學號的那一列
      const hasId = st => st.noteIsId !== false && !!String(st.note ?? '').trim();
      const seatName = st => `${st.number}_${String(st.name).replace(/\s+/g, '')}`;
      const withId = new Set(rows.filter(hasId).map(seatName));
      const incoming = rows.filter((st, i) => hasId(st) ||
        (!withId.has(seatName(st)) && rows.findIndex(x => seatName(x) === seatName(st)) === i));

      // 沒改過的示範班級不算老師的資料
      const isDemo = demo[className] && JSON.stringify(classes[className]) === JSON.stringify(demo[className]);
      const current = isDemo ? [] : (classes[className] || []);
      const currentIds = new Set(current.map(s => s.id));
      const removed = (removedMap[className] || []).filter(s => !currentIds.has(s.id));
      const sameClass = sameClasses.includes(className);
      const sharedCodes = StorageManager.findSharedCodes([...current, ...removed], incoming);
      const currentPairs = StorageManager.matchStudents(current, incoming, { sharedCodes, sameClass });
      const removedPairs = StorageManager.matchStudents(removed, incoming, { sharedCodes, sameNameOnly: true });

      const plan = { className, students: [], kept: 0, added: [], returned: [], missing: [], renamed: [], moved: [], isNew: current.length === 0 };
      incoming.forEach(st => {
        const { noteIsId, ...fresh } = st;
        const old = currentPairs.get(st) || removedPairs.get(st);
        if (!old) {
          plan.added.push(fresh);
          plan.students.push(fresh);
          return;
        }
        // 姓名、座號用新的；檔案沒有真正的學號時留著原本的；幹部、備註照舊
        const { removedOn, ...rest } = old;
        const merged = { ...rest, number: fresh.number, name: fresh.name, note: (noteIsId && fresh.note) || old.note || fresh.note };
        // 舊名冊把備註存在學號欄；換成真正的學號時，原本的字移到備註，不要弄丟
        const oldText = String(old.note ?? '').trim();
        const [oldCode, newCode] = [StorageManager.studentCode(old), StorageManager.studentCode(st)];
        const sameCode = !!newCode.code && oldCode.code === newCode.code;
        const wasNote = !oldCode.isId || (!sameCode && (sameClass || !StorageManager.sameCodeFormat(oldCode, newCode)));
        if (oldText && merged.note !== old.note && wasNote && !String(old.remarks || '').includes(oldText)) {
          merged.remarks = [old.remarks, oldText].filter(Boolean).join('；');
        }
        // 只靠姓名認出來的人，列給老師確認
        if (!sameCode && parseInt(old.number, 10) !== parseInt(fresh.number, 10)) {
          plan.moved.push(`${fresh.name} ${old.number}號 改為 ${fresh.number}號`);
        }
        if (currentPairs.has(st)) {
          plan.kept++;
          if (old.name.replace(/\s+/g, '') !== fresh.name.replace(/\s+/g, '')) plan.renamed.push(`${old.name} 改為 ${fresh.name}`);
        } else {
          plan.returned.push(merged);
        }
        plan.students.push(merged);
      });
      const keptOlds = new Set(currentPairs.values());
      plan.missing = current.filter(s => !keptOlds.has(s));
      const addedSeats = new Set(plan.added.map(seatName));
      const alike = plan.missing.filter(s => addedSeats.has(seatName(s))).length;
      plan.lookAlike = alike >= 2 && alike >= Math.min(current.length, incoming.length) * 0.8 ? alike : 0;
      return plan;
    });
  },

  sameClassHtml(list) {
    return `
      <div class="roster-import">
        ${list.map(p => `<p><b>${escapeHtmlText(p.className)}</b>：有 ${p.lookAlike} 人的座號和姓名都和現在的名冊相同，只有學號不同。</p>`).join('')}
        <p>如果是同一班學生，請按「是同一班」，分數、作業和點名都會留著，學號換成檔案裡的，原本那一欄的內容移到備註。</p>
        <p>按「不是同一班」會當成不同的學生，分數從 0 開始。</p>
      </div>`;
  },

  importPlanHtml(plan) {
    const names = list => list.map(s => escapeHtmlText(`${s.number}號 ${s.name}`)).join('、');
    const row = (label, list) => list.length ? `<li>${label} ${list.length} 人：${names(list)}</li>` : '';
    const updates = plan.filter(p => !p.isNew);
    const sameSeat = updates.some(p => p.missing.some(m => p.added.some(a =>
      String(a.number) === String(m.number) || a.name === m.name)));

    return `
      <div class="roster-import">
        <p>這些班級已經有名冊了，匯入後會變成：</p>
        ${updates.map(p => `
          <section>
            <b>${escapeHtmlText(p.className)}（共 ${p.students.length} 人）</b>
            <ul>
              <li>沿用 ${p.kept} 人${p.kept ? '，分數、作業和點名都留著' : ''}</li>
              ${p.renamed.length ? `<li>學號相同、姓名不同，當成同一人：${escapeHtmlText(p.renamed.join('、'))}</li>` : ''}
              ${p.moved.length ? `<li>姓名相同、座號不同，當成同一人：${escapeHtmlText(p.moved.join('、'))}</li>` : ''}
              ${row('新增', p.added)}
              ${row('以前移出、這次回來', p.returned)}
              ${row('少了', p.missing)}
            </ul>
            ${p.returned.length ? '<p>回來的人，座位和分組要重新排。</p>' : ''}
            ${p.kept + p.returned.length === 0 ? '<p class="roster-import-warn">和原本的名冊沒有一個人相同，請確認沒有選錯檔案或班級。</p>' : ''}
          </section>`).join('')}
        ${plan.length > updates.length ? `<p>新班級：${plan.filter(p => p.isNew).map(p => `${escapeHtmlText(p.className)}（${p.students.length} 人）`).join('、')}</p>` : ''}
        ${updates.some(p => p.missing.length) ? '<p>「少了」的學生會移出名冊、座位表和分組。他們的個人加分、作業和點名紀錄先留著，之後再匯入有他們的名單就會接回來。</p>' : ''}
        ${updates.some(p => p.renamed.length || p.moved.length) ? '<p>「當成同一人」的學生會沿用原本的分數、作業和點名。如果其實是不同人，請先按「取消」，把原本那位從名冊刪除再匯入。</p>' : ''}
        ${sameSeat ? '<p>如果有人只是改了姓名、座號或學號，請先按「取消」，用「編輯學生資料與排序」改好再匯入，紀錄才接得上。</p>' : ''}
      </div>`;
  },

  applyImport(plan) {
    const K = StorageManager.KEYS;
    // 記下匯入前的樣子，給「復原」用（座位和分組會跟著名冊變動）
    const keys = [K.CLASSES, K.ROSTER_REMOVED, K.SEATING, K.GROUPS, K.UNASSIGNED_GROUPS];
    const before = Object.fromEntries(keys.map(key => [key, StorageManager.get(key, {}) || {}]));
    const hadClasses = localStorage.getItem(K.CLASSES) !== null;
    const activeBefore = StorageManager.getActiveClassName();

    const classes = StorageManager.get(K.CLASSES, StorageManager.getDefaultClasses()) || {};
    const removedMap = StorageManager.get(K.ROSTER_REMOVED, {}) || {};
    plan.forEach(p => {
      classes[p.className] = p.students;
      const ids = new Set(p.students.map(s => s.id));
      const missingIds = new Set(p.missing.map(s => s.id));
      const removed = (removedMap[p.className] || []).filter(s => !ids.has(s.id) && !missingIds.has(s.id))
        .concat(p.missing.map(s => ({ ...s, removedOn: StorageManager.localDateStr() })));
      if (removed.length) removedMap[p.className] = removed;
      else delete removedMap[p.className];
    });
    StorageManager.set(K.CLASSES, classes);
    StorageManager.set(K.ROSTER_REMOVED, removedMap);
    StorageManager.set(K.ACTIVE_CLASS, plan[0].className);
    this.notifyRosterChanged();

    const total = plan.reduce((sum, p) => sum + p.students.length, 0);
    const message = `已匯入 ${plan.length} 個班級（共 ${total} 位學生）。`;
    if (plan.every(p => p.isNew)) return App.toast(message);

    const importedClasses = localStorage.getItem(K.CLASSES);
    // 老師動過座位或分組，都會多記一步「復原上一步」；換班時的自動整理和加分不會
    const lastSteps = () => plan.map(p => [SeatingModule, GroupsModule].map(m => (m.undoSteps[p.className] || []).at(-1)));
    const stepsBefore = lastSteps();
    const settingsBefore = plan.map(p => SeatingModule.settingEdits[p.className] || 0);
    App.undoToast(this, message, {
      duration: 12000,
      onAction: async () => {
        if (!await this.leaveEditing()) return false;
        if (localStorage.getItem(K.CLASSES) !== importedClasses) {
          return App.toast('匯入後名冊又改過了，不能再復原。', { type: 'warn', duration: 5000 });
        }
        // 這次新增的學生如果已經有紀錄，先問；復原後把他們放進移出名單，之後匯回來還接得上
        const withRecords = plan.map(p => p.added.map(s => ({ student: s, records: this.describeRecords(p.className, s.id) })).filter(x => x.records));
        const lines = plan.flatMap((p, i) => withRecords[i].map(x => `${p.className} ${x.student.number}號 ${x.student.name}（${x.records}）`));
        const newClassWork = plan.filter((p, i) => !before[K.CLASSES][p.className] &&
          (lastSteps()[i].some((step, k) => step !== stepsBefore[i][k]) || (SeatingModule.settingEdits[p.className] || 0) !== settingsBefore[i] ||
            ((StorageManager.get(K.GROUPS, {}) || {})[p.className] || []).length)).map(p => p.className);
        if (lines.length || newClassWork.length) {
          const answer = await App.askConfirm({
            title: '確定要復原嗎？',
            confirmText: '還是要復原', cancelText: '先不要復原',
            html: `<div class="roster-import">
              ${lines.length ? `<p>這些學生是這次匯入才加的，已經有紀錄了，復原後會移出名冊：</p>${CalendarModule.askListHtml(lines, 12)}<p>他們的紀錄先留著，之後再匯入有他們的名單就會接回來。</p>` : ''}
              ${newClassWork.length ? `<p>${escapeHtmlText(newClassWork.join('、'))} 是這次匯入才有的班級，匯入後排的座位和分組（含小組分數）會不見。</p>` : ''}
            </div>`
          });
          if (answer !== 'confirm') return false;
        }
        if (hadClasses) StorageManager.set(K.CLASSES, before[K.CLASSES]);
        else localStorage.removeItem(K.CLASSES);
        const removedNow = { ...before[K.ROSTER_REMOVED] };
        plan.forEach((p, i) => {
          if (!withRecords[i].length) return;
          removedNow[p.className] = [...(removedNow[p.className] || []),
            ...withRecords[i].map(x => ({ ...x.student, removedOn: StorageManager.localDateStr() }))];
        });
        StorageManager.set(K.ROSTER_REMOVED, removedNow);

        // 座位和分組一班一班還原；匯入後老師自己又排過的不蓋掉，改用提示說明
        const now = Object.fromEntries(keys.map(key => [key, StorageManager.get(key, {}) || {}]));
        const restore = (key, className, value) => {
          if (value) now[key][className] = value;
          else delete now[key][className];
        };
        const skipped = [];
        const keptSettings = [];
        lastSteps().forEach(([seatStep, groupStep], i) => {
          const className = plan[i].className;
          const isNew = !before[K.CLASSES][className];
          if (isNew || seatStep === stepsBefore[i][0]) {
            const old = before[K.SEATING][className];
            const latest = now[K.SEATING][className];
            if (!isNew && latest && (SeatingModule.settingEdits[className] || 0) !== settingsBefore[i]) {
              // 只改過排座條件或講台位置：座位還原，這兩樣用老師後來改的；匯入時因為少了人而拿掉的條件補回來
              const missingIds = new Set(plan[i].missing.map(s => String(s.id)));
              const dropped = (old?.rules || []).filter(r => [r.s1Id, r.s2Id].some(id => missingIds.has(String(id))));
              restore(K.SEATING, className, { ...(old || latest), rules: [...dropped, ...(latest.rules || [])], podiumPosition: latest.podiumPosition });
              keptSettings.push(className);
            } else restore(K.SEATING, className, old);
          }
          else skipped.push(`${className}的座位表`);
          if (isNew || groupStep === stepsBefore[i][1]) {
            // 匯入後加的小組分數留著
            const latest = now[K.GROUPS][className] || [];
            restore(K.GROUPS, className, before[K.GROUPS][className]?.map(g => {
              const same = latest.find(x => x.id === g.id);
              return same && 'score' in same ? { ...g, score: same.score } : g;
            }));
            restore(K.UNASSIGNED_GROUPS, className, before[K.UNASSIGNED_GROUPS][className]);
          } else skipped.push(`${className}的分組`);
        });
        [K.SEATING, K.GROUPS, K.UNASSIGNED_GROUPS].forEach(key => StorageManager.set(key, now[key]));

        // 老師已經換到別班就留在那一班
        const active = StorageManager.getActiveClassName();
        if (active === plan[0].className || !before[K.CLASSES][active]) StorageManager.set(K.ACTIVE_CLASS, activeBefore);
        this.notifyRosterChanged();
        const settingsNote = keptSettings.length ? `${keptSettings.join('、')}的排座條件和講台位置保留您後來改的。` : '';
        if (skipped.length) {
          App.toast(`名冊已復原。${skipped.join('、')}在匯入後調整過，沒有還原，請再檢查。${settingsNote}`, { type: 'warn', duration: 10000 });
        } else {
          App.toast(`已復原成匯入前的名冊。${settingsNote}`, settingsNote ? { duration: 7000 } : {});
        }
      }
    });
  },

  // 這位學生有哪些紀錄（給老師看的說明），都沒有就是空字串
  describeRecords(className, id) {
    const K = StorageManager.KEYS;
    const read = key => StorageManager.get(key, {}) || {};
    const score = read(K.POINTS)[id];
    const homeworks = [...(read(K.PROGRESS)[className] || []).flatMap(s => (s.chapters || []).flatMap(c => c.homeworks || [])), ...(read(K.HOMEWORK)[className] || [])];
    return [
      score && `個人加分 ${score} 分`,
      homeworks.some(hw => hw.records?.[id]) && '作業紀錄',
      read(K.ATTENDANCE)[className]?.marks?.[id] && '點名紀錄'
    ].filter(Boolean).join('、');
  },

  saveActiveStudents(students, className = StorageManager.getActiveClassName()) {
    let classes = StorageManager.get(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses());
    if (Array.isArray(classes) || typeof classes !== 'object' || classes === null) {
      classes = {};
    }
    classes[className] = students;
    StorageManager.set(StorageManager.KEYS.CLASSES, classes);
    this.notifyRosterChanged();
  },

  refreshAll() {
    this.renderClassSelect();
    this.renderRosterTable();
  },

  // 名冊有變動（匯入、新增班級、增刪學生）時呼叫：更新本頁並通知座位表、加分、分組、首頁等功能
  notifyRosterChanged() {
    this.refreshAll();
    window.dispatchEvent(new Event('rosterUpdated'));
  },

  renderClassSelect() {
    let classes = StorageManager.get(StorageManager.KEYS.CLASSES, StorageManager.getDefaultClasses());
    if (Array.isArray(classes) || typeof classes !== 'object' || classes === null) {
      classes = {};
    }
    const activeClass = StorageManager.getActiveClassName();
    
    // 依班級名稱與數字自然排序 (例如: 401班, 402班, 410班, 501班)
    const sortedClassNames = Object.keys(classes).sort((a, b) => 
      a.localeCompare(b, 'zh-TW', { numeric: true, sensitivity: 'base' })
    );

    // 1. 全域側邊欄班級選單
    const globalSelect = document.getElementById('globalClassSelect');
    if (globalSelect) {
      globalSelect.innerHTML = '';
      sortedClassNames.forEach(clsName => {
        const option = document.createElement('option');
        option.value = clsName;
        option.textContent = clsName;
        if (clsName === activeClass) option.selected = true;
        globalSelect.appendChild(option);
      });
      globalSelect.value = activeClass;
    }

    // 2. 班級管理頁面內的班級下拉選單
    const rosterSelect = document.getElementById('rosterClassSelect');
    if (rosterSelect) {
      rosterSelect.innerHTML = '';
      sortedClassNames.forEach(clsName => {
        const option = document.createElement('option');
        option.value = clsName;
        option.textContent = clsName;
        if (clsName === activeClass) option.selected = true;
        rosterSelect.appendChild(option);
      });
      rosterSelect.value = activeClass;
    }
  },

  async toggleEdit() {
    if (this.editing) {
      await this.saveCurrentEdits();
      return;
    }
    this.editing = true;
    this.editingClass = StorageManager.getActiveClassName();
    this.orderChanged = false;
    const students = StorageManager.getActiveClassStudents();
    this.tempStudents = students.map(st => this.toEditRow(st));
    this.originalStudents = students.map(st => this.toEditRow(st));
    this.updateEditButtons();
    this.renderRosterTable();
  },

  // 編輯用的副本：欄位補齊，才能和畫面上的內容比對
  toEditRow(st) {
    return { ...st, number: parseInt(st.number, 10) || st.number, name: st.name || '', note: st.note || '', cadre: st.cadre || '', remarks: st.remarks || '' };
  },

  stopEditing() {
    this.editing = false;
    this.editingClass = null;
    this.tempStudents = null;
    this.originalStudents = [];
    this.updateEditButtons();
    this.renderRosterTable();
  },

  updateEditButtons() {
    const btn = document.getElementById('toggleRosterEditBtn');
    if (btn) {
      btn.innerHTML = this.editing
        ? '<i class="fa-solid fa-check"></i> 儲存修改'
        : '<i class="fa-solid fa-pen-to-square"></i> 編輯學生資料與排序';
      btn.className = `btn btn-sm ${this.editing ? 'btn-success' : 'btn-secondary'}`;
    }
    document.getElementById('cancelRosterEditBtn')?.classList.toggle('hidden', !this.editing);
    document.getElementById('renumberRosterBtn')?.classList.toggle('hidden', !this.editing);
  },

  async cancelEdit() {
    if (this.hasUnsavedChanges() && !await App.askConfirm({
      title: '取消編輯',
      html: `<p>${escapeHtmlText(this.editingClass)} 名冊這次的修改都會放棄，回到編輯前的樣子。</p>`,
      confirmText: '放棄修改', cancelText: '繼續編輯'
    })) return;
    this.stopEditing();
  },

  // 換班、匯入前呼叫：有沒儲存的修改就先問。回傳 true 表示可以繼續
  async leaveEditing() {
    if (!this.editing) return true;
    if (this.hasUnsavedChanges()) {
      const answer = await App.askConfirm({
        title: '名冊還沒儲存',
        html: `<p>${escapeHtmlText(this.editingClass)} 的名冊有還沒儲存的修改，要先儲存嗎？</p>`,
        confirmText: '儲存修改', altText: '不儲存'
      });
      if (!answer) return false;
      if (answer === 'confirm') return this.saveCurrentEdits();
    }
    this.stopEditing();
    return true;
  },

  // 依目前的上下順序，把座號改成 1、2、3…
  async renumber() {
    const changed = this.tempStudents.filter((st, idx) => st.number !== idx + 1).length;
    if (changed === 0) return App.toast('座號已經是照順序排好的。');
    if (!await App.askConfirm({
      title: '依目前順序重編座號',
      html: `<p>座號會照現在的上下順序改成 1 到 ${this.tempStudents.length}，有 ${changed} 位學生的座號會變。按「儲存修改」後才生效。</p>`,
      confirmText: '重編座號'
    })) return;
    this.tempStudents.forEach((st, idx) => { st.number = idx + 1; });
    this.renderRosterTable();
  },

  // 儲存編輯；回傳 false 表示還沒存（座號要修正，或老師按了取消）
  async saveCurrentEdits() {
    const className = this.editingClass;
    let students = this.tempStudents.map(st => ({ ...st, name: st.name || '學生' }));
    const originals = new Map(this.originalStudents.map(st => [st.id, st]));

    // 1. 座號不能空白；重複時先問
    const blank = students.find(st => !(st.number > 0) && originals.get(st.id)?.number > 0);
    if (blank) {
      App.toast(`「${blank.name}」的座號沒有填好，請填 1 以上的數字。`, { type: 'warn', duration: 5000 });
      document.querySelector(`#rosterTableBody tr[data-student-id="${CSS.escape(blank.id)}"] .edit-student-number`)?.focus();
      return false;
    }
    const duplicates = list => [...new Set(list.map(st => st.number).filter((n, i, all) => n && all.indexOf(n) !== i))];
    const newDuplicates = duplicates(students).filter(n => !duplicates(this.originalStudents).includes(n));
    if (newDuplicates.length && !await App.askConfirm({
      title: '座號重複',
      html: `<p>${escapeHtmlText(newDuplicates.join('、'))} 號有兩位以上的學生，還是要儲存嗎？</p>`,
      confirmText: '照樣儲存', cancelText: '回去修改'
    })) return false;

    // 2. 編輯中刪除的學生，到這裡才真的刪除
    const remainingIds = new Set(students.map(st => st.id));
    const deleted = this.originalStudents.filter(st => !remainingIds.has(st.id));
    if (deleted.length && !await App.askConfirm({
      title: `儲存後會刪除 ${deleted.length} 位學生`,
      html: this.deleteWarningHtml(deleted),
      confirmText: '儲存並刪除'
    })) return false;

    // 3. 只改座號、沒有調順序時，照座號排好
    const inOrder = list => list.every((st, i) => i === 0 || list[i - 1].number <= st.number);
    if (!this.orderChanged && inOrder(this.originalStudents)) {
      students = [...students].sort((a, b) => a.number - b.number);
    }

    this.removePoints(deleted);
    this.stopEditing();
    this.saveActiveStudents(students, className);
    App.toast(`${className} 的名冊已儲存。`);
    return true;
  },

  removePoints(students) {
    if (students.length === 0) return;
    const points = StorageManager.get(StorageManager.KEYS.POINTS, {}) || {};
    students.forEach(st => delete points[st.id]);
    StorageManager.set(StorageManager.KEYS.POINTS, points);
  },

  deleteWarningHtml(students) {
    const points = StorageManager.get(StorageManager.KEYS.POINTS, {}) || {};
    const list = students.map(st =>
      escapeHtmlText(`${st.number}號 ${st.name}`) + (points[st.id] ? `（個人加分 ${points[st.id]} 分）` : '')).join('、');
    return `<p>${list}</p><p>會從名冊移除，個人加分也會刪掉，作業和點名紀錄會對不回來，不能復原。</p>`;
  },

  exportExcel() {
    const activeClass = StorageManager.getActiveClassName();
    const students = StorageManager.getActiveClassStudents();
    if (students.length === 0) {
      alert('目前該班級尚無學生資料，無法匯出！');
      return;
    }

    const includePoints = confirm('是否需要在匯出的學生名條中，【同時整合匯出個人加分與小組競賽成績】？');

    let exportData;
    if (includePoints) {
      // 讀取分數與分組資料
      const individualScores = StorageManager.get(StorageManager.KEYS.POINTS, {});
      const teamGroups = StorageManager.get(StorageManager.KEYS.GROUPS, []);

      // 建立學生與所屬小組對照表
      const studentTeamMap = {};
      if (teamGroups && teamGroups.length > 0) {
        teamGroups.forEach(grp => {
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

      exportData = students.map(st => {
        const personalScore = individualScores[st.id] || 0;
        const teamInfo = studentTeamMap[st.id] || { teamName: '（未分組）', teamScore: 0, isLeader: false };
        const teamScore = teamInfo.teamScore;
        const totalScore = personalScore + teamScore;

        return {
          '座號': st.number,
          '姓名': st.name,
          '學號': st.note || '',
          '幹部': st.cadre || '',
          '個人得分': personalScore,
          '所屬組別': teamInfo.teamName,
          '小組得分': teamScore,
          '總累計得分': totalScore,
          '備註': (teamInfo.isLeader ? '⭐組長 ' : '') + (st.remarks || '')
        };
      });
    } else {
      exportData = students.map(st => ({
        '座號': st.number,
        '姓名': st.name,
        '學號': st.note || '',
        '幹部': st.cadre || '',
        '備註': st.remarks || ''
      }));
    }

    const timestamp = StorageManager.getFormattedTimestamp();
    const fileName = `${timestamp}_${activeClass}_學生名條${includePoints ? '_含成績整合表' : ''}.xlsx`;

    try {
      StorageManager.exportExcel(exportData, fileName);
    } catch (err) {
      alert('匯出 Excel 失敗：' + (err.message || err));
      console.error(err);
    }
  },

  // 把畫面上打的字和順序記到 tempStudents
  syncInputsToData() {
    const rows = document.querySelectorAll('#rosterTableBody tr[data-student-id]');
    const current = new Map((this.tempStudents || []).map(st => [st.id, st]));
    this.tempStudents = Array.from(rows).map(row => {
      const st = current.get(row.getAttribute('data-student-id'));
      const value = cls => row.querySelector(cls).value.trim();
      const number = parseInt(value('.edit-student-number'), 10);
      return {
        ...st,
        number: isNaN(number) ? (st.number > 0 ? null : st.number) : number,
        name: value('.edit-student-name'),
        note: value('.edit-student-note'),
        cadre: value('.edit-student-cadre'),
        remarks: value('.edit-student-remarks')
      };
    });
  },

  // 上下移動只換順序，座號跟著學生走
  moveStudent(index, offset) {
    const list = this.tempStudents;
    if (!list[index + offset]) return;
    [list[index], list[index + offset]] = [list[index + offset], list[index]];
    this.orderChanged = true;
    this.renderRosterTable();
  },

  moveUp(index) {
    this.moveStudent(index, -1);
  },

  moveDown(index) {
    this.moveStudent(index, 1);
  },

  bindDragEvents(tbody) {
    let draggedRow = null;

    tbody.querySelectorAll('tr').forEach(tr => {
      tr.addEventListener('dragstart', (e) => {
        draggedRow = tr;
        e.dataTransfer.effectAllowed = 'move';
        tr.style.opacity = '0.5';
        e.dataTransfer.setData('text/plain', tr.getAttribute('data-student-id') || '');
      });

      tr.addEventListener('dragend', () => {
        tr.style.opacity = '1';
        draggedRow = null;
        if (!this.editing) return;
        this.syncInputsToData();
        this.orderChanged = true;
        this.renderRosterTable();
      });

      tr.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const target = e.target.closest('tr');
        if (target && target !== draggedRow && target.parentNode === tbody) {
          const rect = target.getBoundingClientRect();
          const next = (e.clientY - rect.top) / (rect.bottom - rect.top) > 0.5;
          tbody.insertBefore(draggedRow, next ? target.nextSibling : target);
        }
      });
    });
  },

  renderRosterTable() {
    const tbody = document.getElementById('rosterTableBody');
    if (!tbody) return;

    const activeClass = StorageManager.getActiveClassName();
    
    // 如果在編輯模式下且有暫存資料，就使用暫存資料；否則讀取最即時的本機資料
    const students = this.editing ? this.tempStudents : StorageManager.getActiveClassStudents();

    if (students.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted">${activeClass
        ? `【${escapeHtmlText(activeClass)}】還沒有學生，請按右上角「匯入名冊 Excel/CSV」或「手動新增學生」。`
        : '還沒有任何班級，請在上方輸入班級名稱按「新增」，或直接匯入名冊 Excel（可一次匯入多班）。'}</td></tr>`;
      return;
    }

    if (this.editing) {
      tbody.innerHTML = students.map((st, idx) => `
        <tr data-student-id="${escapeHtmlText(st.id)}" draggable="true" style="cursor: move;">
          <td style="vertical-align: middle;">
            <i class="fa-solid fa-grip-vertical" style="color: var(--text-muted); margin-right: 8px; cursor: grab;" title="拖曳以排序"></i>
            <input type="number" class="edit-student-number form-control" value="${escapeHtmlText(st.number ?? '')}" min="1" aria-label="座號" style="width: 55px; display: inline-block; padding: 4px; font-weight: bold; text-align: center;">
          </td>
          <td style="vertical-align: middle;">
            <input type="text" class="edit-student-name form-control" value="${escapeHtmlText(st.name)}" style="width: 110px; font-weight: bold; padding: 4px;">
          </td>
          <td style="vertical-align: middle;">
            <input type="text" class="edit-student-note form-control" value="${escapeHtmlText(st.note || '')}" style="width: 100px; padding: 4px;" placeholder="學號">
          </td>
          <td style="vertical-align: middle;">
            <input type="text" class="edit-student-cadre form-control" value="${escapeHtmlText(st.cadre || '')}" style="width: 100px; padding: 4px;" placeholder="幹部">
          </td>
          <td style="vertical-align: middle;">
            <input type="text" class="edit-student-remarks form-control" value="${escapeHtmlText(st.remarks || '')}" style="width: 130px; padding: 4px;" placeholder="備註">
          </td>
          <td style="vertical-align: middle;">
            <div style="display: inline-flex; gap: 4px;">
              <button class="btn btn-sm btn-outline-secondary" onclick="RosterModule.moveUp(${idx})" title="向上移動" type="button">
                <i class="fa-solid fa-arrow-up"></i>
              </button>
              <button class="btn btn-sm btn-outline-secondary" onclick="RosterModule.moveDown(${idx})" title="向下移動" type="button">
                <i class="fa-solid fa-arrow-down"></i>
              </button>
              <button class="btn btn-sm btn-outline-danger" onclick="RosterModule.deleteStudent('${escapeJsText(st.id)}')" type="button">
                <i class="fa-solid fa-trash"></i> 刪除
              </button>
            </div>
          </td>
        </tr>
      `).join('');

      this.bindDragEvents(tbody);
    } else {
      tbody.innerHTML = students.map(st => `
        <tr data-student-id="${escapeHtmlText(st.id)}">
          <td>${escapeHtmlText(st.number)}</td>
          <td><strong>${escapeHtmlText(st.name)}</strong></td>
          <td><span class="student-tag">${escapeHtmlText(st.note || '-')}</span></td>
          <td><span class="student-tag" style="background-color: var(--moss-soft); color: var(--color-leaf-green); font-weight: 500;">${escapeHtmlText(st.cadre || '-')}</span></td>
          <td><span class="student-tag" style="background-color: var(--ochre-soft);">${escapeHtmlText(st.remarks || '-')}</span></td>
          <td>
            <button class="btn btn-sm btn-outline" style="padding: 2px 6px; font-size: 0.8rem; margin-right: 4px;" title="檢視個人綜合戰報" onclick="RosterModule.showStudentProfileModal('${escapeJsText(st.id)}')">
              戰報
            </button>
            <button class="btn btn-sm btn-outline-danger" onclick="RosterModule.deleteStudent('${escapeJsText(st.id)}')">
              <i class="fa-solid fa-trash"></i> 刪除
            </button>
          </td>
        </tr>
      `).join('');
    }
  },

  async deleteStudent(id) {
    // 編輯中：先從畫面移除，按「儲存修改」才真的刪
    if (this.editing) {
      const index = this.tempStudents.findIndex(s => s.id === id);
      if (index < 0) return;
      const [student] = this.tempStudents.splice(index, 1);
      const className = this.editingClass;
      this.renderRosterTable();
      App.toast(`已移除 ${student.name}，按「儲存修改」後才會生效。`, {
        actionLabel: '復原',
        onAction: () => {
          if (this.editingClass !== className || this.tempStudents.some(s => s.id === id)) return;
          this.tempStudents.splice(index, 0, student);
          this.renderRosterTable();
        }
      });
      return;
    }

    const className = StorageManager.getActiveClassName();
    const student = StorageManager.getActiveClassStudents().find(s => s.id === id);
    if (!student || !await App.askConfirm({
      title: '刪除學生',
      html: this.deleteWarningHtml([student]),
      confirmText: '刪除'
    })) return;
    this.removePoints([student]);
    this.saveActiveStudents(StorageManager.getActiveClassStudents().filter(s => s.id !== id), className);
  },

  showStudentProfileModal(studentId) {
    const activeClass = StorageManager.getActiveClassName();
    const students = StorageManager.getActiveClassStudents();
    const st = students.find(s => s.id === studentId);
    if (!st) return;

    // 1. 撈取個人點數（以學生編號存放）
    const pointsData = StorageManager.get(StorageManager.KEYS.POINTS, {}) || {};
    const personalPoints = pointsData[st.id] || 0;

    // 2. 撈取座位：seats 由左到右、由上到下排成一列；第一排是最靠近講台的那排
    let seatPosStr = '未安排座位';
    const seatingData = StorageManager.get(StorageManager.KEYS.SEATING, {}) || {};
    const classSeating = seatingData[activeClass];
    const seatIndex = ((classSeating && classSeating.seats) || []).findIndex(s => s && s.id === st.id);
    if (seatIndex >= 0) {
      const rows = classSeating.rows || 5;
      const cols = classSeating.cols || 6;
      const row = Math.floor(seatIndex / cols);
      const rowNo = classSeating.podiumPosition === 'bottom' ? rows - row : row + 1;
      seatPosStr = `從講台算起第 ${rowNo} 排，座位表左邊數來第 ${seatIndex % cols + 1} 個`;
    }

    // 3. 撈取小組資訊（舊資料沒有標組長時，第一位就是組長）
    let groupStr = '未分組';
    const groupsData = StorageManager.get(StorageManager.KEYS.GROUPS, {}) || {};
    const classGroups = groupsData[activeClass] || [];
    classGroups.forEach(grp => {
      const members = grp.members || [];
      const member = members.find(m => m.id === st.id);
      if (member) {
        const leader = members.find(m => m.isLeader) || members.find(m => m.id === grp.leaderId) || members[0];
        groupStr = `${grp.name}${leader === member ? '（組長）' : ''}`;
      }
    });

    // 4. 欠繳／待訂正作業：和首頁、催繳單用同一個算法，還沒開始登記的作業不算
    const { missingMap, notStartedCount } = ProgressModule.getMissingSummary(activeClass);
    const missingItems = missingMap[st.id] || [];
    const allDoneText = notStartedCount ? '已登記的作業都交齊了。' : '所有作業都交齊了。';
    const notStartedText = notStartedCount ? `另有 ${notStartedCount} 項作業還沒開始登記，沒有算進來。` : '';

    // 5. 渲染彈窗
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `【${activeClass}】#${st.number} ${st.name} 學生綜合戰報`;

    const reportText = `【${activeClass}】座號 #${st.number} ${st.name} 個人學習戰報：\n` +
      `----------------------------------\n` +
      `・學號：${st.學號 || st.note || '-'}\n` +
      `・幹部/職務：${st.幹部 || st.cadre || '無'}\n` +
      `・座位位置：${seatPosStr}\n` +
      `・所屬小組：${groupStr}\n` +
      `・累計獲獎點數：${personalPoints} 分\n` +
      `----------------------------------\n` +
      `欠繳/待訂正作業明細 (${missingItems.length} 件)：\n` +
      (missingItems.length === 0 ? `  ${allDoneText}` : missingItems.map(m => `  👉 ${m.subjectTitle}：${m.chapterName} - ${m.hwTitle} (${m.status})`).join('\n')) +
      `\n----------------------------------\n` +
      `發送時間：${StorageManager.getFormattedTimestamp()}`;

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; padding: 12px; background: var(--bg-secondary); border-radius: 8px; border: 1px solid var(--border-color);">
          <div><b>座號：</b> #${escapeHtmlText(st.number)}</div>
          <div><b>姓名：</b> ${escapeHtmlText(st.name)}</div>
          <div><b>學號：</b> ${escapeHtmlText(st.學號 || st.note || '-')}</div>
          <div><b>幹部：</b> ${escapeHtmlText(st.幹部 || st.cadre || '無')}</div>
          <div><b>座位：</b> ${seatPosStr}</div>
          <div><b>小組：</b> ${escapeHtmlText(groupStr)}</div>
          <div><b>累計點數：</b> <b style="color:var(--color-terracotta);">${personalPoints} 分</b></div>
        </div>

        <div style="font-weight: bold; color: var(--color-espresso);">
          欠繳與待訂正作業紀錄 (${missingItems.length} 件)：
        </div>
        <div style="max-height: 160px; overflow-y: auto; padding: 10px; background: var(--bg-primary); border: 1px solid var(--border-color); border-radius: 6px; font-size: 0.88rem;">
          ${missingItems.length === 0 ? `
            <div style="color: var(--color-leaf-green); font-weight: bold;">${allDoneText}</div>
          ` : missingItems.map(m => `
            <div style="margin-bottom: 4px; color: var(--text-main);">
              <b>${escapeHtmlText(m.subjectTitle)}</b>：${escapeHtmlText(m.chapterName)} - ${escapeHtmlText(m.hwTitle)} <span style="color: var(--color-danger); font-weight: bold;">(${m.status})</span>
            </div>
          `).join('')}
          ${notStartedText ? `<div style="color: var(--text-muted); margin-top: 6px;">${notStartedText}</div>` : ''}
        </div>

        <div style="text-align: right; margin-top: 6px;">
          <button class="btn btn-accent" id="copyStudentProfileReportBtn"><i class="fa-solid fa-copy"></i> 複製學生綜合學習報告</button>
        </div>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.style.display = 'none';
    cancelBtn.style.display = 'none';
    if (closeBtn) closeBtn.style.display = 'inline-block';

    const copyBtn = document.getElementById('copyStudentProfileReportBtn');
    if (copyBtn) {
      copyBtn.onclick = () => {
        navigator.clipboard.writeText(reportText).then(() => {
          App.toast(`已複製【${st.name}】的綜合學習報告至剪貼簿。`);
        }).catch(() => {
          alert(reportText);
        });
      };
    }
  },

  // 🏫 學校雲端名冊說明彈窗精靈
  showCloudRosterModal() {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `學校名冊雲端資料夾`;

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 16px; padding: 6px 4px; font-size: 0.95rem; line-height: 1.6; color: var(--text-main);">
        <div style="display: flex; align-items: center; gap: 14px; padding: 14px; background: var(--vermilion-soft); border-radius: 10px; border: 1.5px solid var(--color-amber);">
          <div style="font-size: 2.2rem; color: var(--color-amber);"><i class="fa-solid fa-graduation-cap"></i></div>
          <div>
            <div style="font-weight: bold; color: var(--color-espresso); font-size: 1.05rem;">學校的 Google 雲端名冊</div>
            <div style="font-size: 0.85rem; color: var(--text-muted); margin-top: 2px;">請先用學校的 Google 帳號登入瀏覽器</div>
          </div>
        </div>

        <div style="background: var(--bg-secondary); padding: 14px 18px; border-radius: 8px; border: 1px solid var(--border-color);">
          <h4 style="margin: 0 0 8px 0; color: var(--color-espresso); font-size: 0.95rem; font-weight: bold;">
            <i class="fa-solid fa-circle-info" style="color: var(--color-leaf-green);"></i> 快速匯入名冊 3 步驟：
          </h4>
          <ol style="margin: 0; padding-left: 20px; font-size: 0.9rem; display: flex; flex-direction: column; gap: 6px;">
            <li>點擊下方按鈕，開啟放學校名冊的 Google 雲端資料夾。</li>
            <li>找到您任教的班級檔案（支援公假系統匯出檔、各年級名條 CSV / Excel）。</li>
            <li>下載後回到本系統，點擊 <b>「匯入名條 Excel/CSV」</b> 即可 1 秒建立全班名冊！</li>
          </ol>
        </div>

        <div style="text-align: center; margin-top: 6px;">
          <a href="https://drive.google.com/drive/folders/1ccBmvWKUXzxWu4cxIqy8X1RsS2TPQeyi" target="_blank" rel="noopener noreferrer" class="btn btn-accent btn-block" style="font-size: 1rem; padding: 12px; font-weight: bold; border-radius: 8px; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 8px;">
            <i class="fa-solid fa-folder-open"></i> 開啟雲端資料夾 (新分頁)
          </a>
        </div>
      </div>
    `;

    if (cancelBtn) cancelBtn.classList.add('hidden');
    confirmBtn.textContent = '關閉視窗';
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => {
      backdrop.classList.add('hidden');
      if (cancelBtn) cancelBtn.classList.remove('hidden');
    };

    closeBtn.onclick = closeModal;
    if (cancelBtn) cancelBtn.onclick = closeModal;
    confirmBtn.onclick = closeModal;

    backdrop.classList.remove('hidden');
  }
};

window.showStudentProfileModal = (stId) => RosterModule.showStudentProfileModal(stId);
