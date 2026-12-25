/**
 * 計時器小視窗（子母畫面）
 *
 * Chrome / Edge：使用 Document Picture-in-Picture，小視窗會「永遠浮在最上層」，
 *               老師切到 PowerPoint 簡報時，倒數仍然看得到。
 * 其他瀏覽器：改開一般的小視窗（可能被其他視窗蓋住）。
 *
 * 小視窗只是「鏡像」：畫面內容直接跟著主計時器（#scheduleTimerDisplay）變化，
 * 按鈕則呼叫主計時器原本的功能，所以兩邊永遠一致。
 */
const MiniTimer = {
  win: null,
  observers: [],

  supportsAlwaysOnTop() {
    return 'documentPictureInPicture' in window;
  },

  isOpen() {
    return !!this.win && !this.win.closed;
  },

  async toggle() {
    if (this.isOpen()) {
      this.win.close();
      return;
    }
    await this.open();
  },

  async open() {
    let win = null;
    try {
      if (this.supportsAlwaysOnTop()) {
        win = await documentPictureInPicture.requestWindow({ width: 320, height: 190 });
      } else {
        win = window.open('', 'cozyMiniTimer', 'width=340,height=220,menubar=no,toolbar=no,location=no,status=no');
        if (!win) {
          App.toast('瀏覽器擋住了小視窗，請允許此網站開啟彈出式視窗。', { type: 'warn' });
          return;
        }
        App.toast('這個瀏覽器的小視窗可能會被其他視窗蓋住；用 Chrome 或 Edge 可以讓它永遠浮在最上層。', { type: 'warn', duration: 6000 });
      }
    } catch (err) {
      console.warn('MiniTimer:', err);
      App.toast('無法開啟小視窗，請再按一次。', { type: 'warn' });
      return;
    }

    this.win = win;
    this.build(win.document);
    this.watch();
    this.update();
    win.addEventListener('pagehide', () => this.handleClosed());
    this.updateLauncherButtons();
  },

  handleClosed() {
    this.observers.forEach(o => o.disconnect());
    this.observers = [];
    this.win = null;
    this.updateLauncherButtons();
  },

  build(doc) {
    doc.title = '課堂計時';
    doc.documentElement.lang = 'zh-Hant';
    const style = doc.createElement('style');
    style.textContent = `
      * { box-sizing: border-box; }
      html, body { margin: 0; height: 100%; }
      body {
        display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 6px;
        background: #2f2520; color: #fff8ef;
        font-family: "Iansui", "Noto Sans TC", "Microsoft JhengHei", sans-serif;
        user-select: none; overflow: hidden;
        transition: background 0.3s ease;
      }
      body.is-ending { background: #8a4a1d; }
      body.is-done { animation: flash 0.9s ease-in-out infinite alternate; }
      @keyframes flash { from { background: #9a2f1f; } to { background: #5a1f15; } }
      .topic { font-size: 14px; opacity: 0.85; max-width: 92%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .time { font-size: min(26vw, 52vh); font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; letter-spacing: 1px; }
      .controls { display: flex; gap: 8px; }
      button {
        font: inherit; font-size: 14px; color: #2f2520; background: #f3dcc0; border: none; border-radius: 999px;
        padding: 6px 14px; cursor: pointer;
      }
      button:hover { background: #fff0dc; }
      button.primary { background: #e9a15a; color: #2a1608; font-weight: 700; }
      button[hidden] { display: none; }
    `;
    doc.head.appendChild(style);

    doc.body.innerHTML = `
      <div class="topic" id="miniTopic"></div>
      <div class="time" id="miniTime">00:00</div>
      <div class="controls">
        <button type="button" class="primary" id="miniToggle">開始</button>
        <button type="button" id="miniPlus">+1 分</button>
      </div>
    `;

    doc.getElementById('miniToggle').addEventListener('click', () => {
      document.getElementById('scheduleStartPauseBtn')?.click();
    });
    doc.getElementById('miniPlus').addEventListener('click', () => {
      ScheduleModule.addTime(60);
    });
    doc.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        document.getElementById('scheduleStartPauseBtn')?.click();
      }
    });
  },

  // 主計時器的數字、標題、按鈕一變動，小視窗就跟著更新
  watch() {
    const targets = ['scheduleTimerDisplay', 'currentScheduleTopic', 'scheduleStartPauseBtn']
      .map(id => document.getElementById(id))
      .filter(Boolean);
    targets.forEach(el => {
      const ob = new MutationObserver(() => this.update());
      ob.observe(el, { childList: true, characterData: true, subtree: true });
      this.observers.push(ob);
    });
  },

  update() {
    if (!this.isOpen()) return;
    const doc = this.win.document;
    const timeEl = doc.getElementById('miniTime');
    const topicEl = doc.getElementById('miniTopic');
    const toggleEl = doc.getElementById('miniToggle');
    const plusEl = doc.getElementById('miniPlus');
    if (!timeEl) return;

    const timeText = document.getElementById('scheduleTimerDisplay')?.textContent || '00:00';
    const topicText = (document.getElementById('currentScheduleTopic')?.textContent || '').trim();
    timeEl.textContent = timeText;
    topicEl.textContent = topicText;

    const S = ScheduleModule;
    const isCountdown = S.mode === 'flow' || S.mode === 'freeCountdown';
    toggleEl.textContent = S.getRunLabel();
    toggleEl.hidden = S.mode === 'clock';
    plusEl.hidden = !isCountdown;

    const ending = isCountdown && S.isRunning && S.remainingSeconds > 0 && S.remainingSeconds <= 30;
    const done = isCountdown && !S.isRunning && S.remainingSeconds === 0 && topicText.includes('時間到');
    doc.body.classList.toggle('is-ending', ending);
    doc.body.classList.toggle('is-done', done);
  },

  updateLauncherButtons() {
    const open = this.isOpen();
    document.querySelectorAll('[data-mini-timer-btn]').forEach(btn => {
      btn.classList.toggle('active', open);
      const label = btn.querySelector('.btn-label');
      if (label) label.textContent = open ? '關閉小視窗' : '小視窗';
    });
  }
};
