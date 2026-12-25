/**
 * Google 帳號登入與雲端自動同步
 *
 * 做法：Google Identity Services（OAuth 2.0）取得授權 → 把全站資料存到老師自己 Google 雲端硬碟的
 * 「應用程式專用資料夾」(appDataFolder)。這個資料夾老師在雲端硬碟裡看不到、別的網站也讀不到，
 * 網站只拿得到這個資料夾的權限（drive.appdata），碰不到老師其他的檔案。
 * 網站不經手密碼，資料也不經過任何第三方伺服器。
 *
 * 同步規則：
 * - 這台電腦有修改 → 幾秒後自動上傳
 * - 在另一台電腦登入 → 自動下載雲端資料
 * - 兩邊都改過 → 詢問老師要用哪一份
 */
const CloudSync = {
  FILE_NAME: 'cozy-teacher-data.json',
  DRIVE_SCOPE: 'https://www.googleapis.com/auth/drive.appdata',
  STATE_KEY: 'cozy_teacher_cloud_state',      // { email, fileId, lastSyncedAt, lastRemoteModified }
  LOCAL_MODIFIED_KEY: 'cozy_teacher_local_modified',
  UPLOAD_DELAY_MS: 4000,

  accessToken: null,
  tokenExpiresAt: 0,
  tokenClient: null,
  uploadTimer: null,
  busy: false,
  status: 'off', // off | idle | connecting | syncing | synced | error | offline-session

  // ---------- 基本狀態 ----------
  isConfigured() {
    return typeof CLOUD_CONFIG !== 'undefined' &&
      typeof CLOUD_CONFIG.googleClientId === 'string' &&
      /\.apps\.googleusercontent\.com$/.test(CLOUD_CONFIG.googleClientId.trim());
  },

  getState() {
    try {
      return JSON.parse(localStorage.getItem(this.STATE_KEY)) || {};
    } catch (e) {
      return {};
    }
  },

  setState(patch) {
    const next = { ...this.getState(), ...patch };
    localStorage.setItem(this.STATE_KEY, JSON.stringify(next));
    if ('email' in patch && typeof Onboarding !== 'undefined') Onboarding.checkProgress();
    return next;
  },

  getLocalModified() {
    return parseInt(localStorage.getItem(this.LOCAL_MODIFIED_KEY) || '0', 10) || 0;
  },

  hasValidToken() {
    return !!this.accessToken && Date.now() < this.tokenExpiresAt - 60 * 1000;
  },

  isDirty() {
    const state = this.getState();
    return this.getLocalModified() > (state.lastSyncedAt || 0);
  },

  // ---------- 初始化 ----------
  init() {
    if (!this.isConfigured()) {
      this.status = 'off';
      this.renderStatus();
      return;
    }
    const state = this.getState();
    this.status = state.email ? 'offline-session' : 'idle';
    this.renderStatus();
    if (state.email) {
      setTimeout(() => {
        if (this.status !== 'offline-session') return;
        App.toast(this.isDirty() ? '這台電腦有修改還沒上傳到雲端。' : '雲端同步尚未連線。', {
          actionLabel: '連線',
          onAction: () => this.connect(),
          duration: 12000
        });
      }, 2500);
    }
    this.loadGoogleLibrary().catch(() => {
      this.status = 'error';
      this.lastError = '無法載入 Google 登入元件，請確認網路連線。';
      this.renderStatus();
    });

    // 離開頁面前若還有未上傳的修改，提醒一下
    window.addEventListener('beforeunload', (e) => {
      if (this.hasValidToken() && this.isDirty()) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  },

  loadGoogleLibrary() {
    if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
    if (this._libPromise) return this._libPromise;
    this._libPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        this._libPromise = null;
        reject(new Error('gsi load failed'));
      };
      document.head.appendChild(script);
    });
    return this._libPromise;
  },

  // StorageManager.set 寫入資料後會呼叫這裡
  noteLocalChange(key) {
    if (!this.isConfigured()) return;
    const tracked = Object.values(StorageManager.BACKUP_FIELDS);
    if (!tracked.includes(key)) return;
    localStorage.setItem(this.LOCAL_MODIFIED_KEY, String(Date.now()));
    if (this.hasValidToken()) {
      this.scheduleUpload();
    } else if (this.getState().email) {
      this.renderStatus();
    }
  },

  scheduleUpload() {
    clearTimeout(this.uploadTimer);
    this.status = 'syncing';
    this.renderStatus();
    this.uploadTimer = setTimeout(() => this.upload().catch(err => this.handleError(err)), this.UPLOAD_DELAY_MS);
  },

  // ---------- 登入 / 授權 ----------
  // 第一次在這台電腦登入時，先說明接下來 Google 視窗會出現什麼，再開始登入
  connectWithGuide() {
    if (!this.isConfigured()) return;
    if (this.getState().email) { this.connect(); return; }

    const backdrop = document.getElementById('modalBackdrop');
    const body = document.getElementById('modalBody');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    if (!backdrop || !body || !backdrop.classList.contains('hidden')) { this.connect(); return; }

    const domain = (CLOUD_CONFIG.allowedDomain || '').trim();
    document.getElementById('modalTitle').textContent = '用 Google 帳號同步';
    body.innerHTML = `
      <div class="cloud-guide">
        <p>按下「開始登入」後會跳出 Google 的小視窗，請照著做：</p>
        <ol>
          <li><b>選擇帳號</b>：${domain ? `請選學校帳號（@${domain}），其他帳號無法使用。` : '選擇您要用來存資料的 Google 帳號。'}</li>
          <li><b>同意權限</b>：Google 會列出網站要求的權限，按「允許」或「繼續」。網站只能存取它自己的隱藏資料夾，<u>看不到您雲端硬碟裡的其他檔案</u>。</li>
          <li><b>回到網頁</b>：左下角按鈕變成「已同步 時:分」就完成了。如果雲端已經有您在別台電腦的資料，系統會先問您要用哪一份。</li>
        </ol>
        <div class="cloud-guide-note">
          <b>之後每次打開網站</b>：按左下角的「點此連線雲端」（或畫面上方提示的「連線」），資料就會繼續自動同步。沒連線時改的內容會先存在這台電腦，連線後自動補上傳。
        </div>
        <p class="cloud-guide-small">沒有跳出視窗？瀏覽器可能擋住了彈出式視窗，請在網址列右側允許這個網站的彈出式視窗，再按一次。</p>
      </div>`;
    confirmBtn.textContent = '開始登入';
    confirmBtn.onclick = () => { App.hideModal(); this.connect(); };
    cancelBtn.textContent = '先不要';
    cancelBtn.onclick = () => App.hideModal();
    backdrop.classList.remove('hidden');
  },

  // 必須由老師點按鈕觸發（瀏覽器只允許使用者操作時開啟 Google 授權視窗）
  async connect() {
    if (!this.isConfigured()) return;
    try {
      this.status = 'connecting';
      this.renderStatus();
      await this.loadGoogleLibrary();
      await this.requestToken();
      const email = await this.fetchUserEmail();

      const domain = (CLOUD_CONFIG.allowedDomain || '').trim().toLowerCase();
      if (domain && !email.toLowerCase().endsWith('@' + domain)) {
        this.revokeToken();
        this.status = this.getState().email ? 'offline-session' : 'idle';
        this.renderStatus();
        App.toast(`請改用學校帳號（@${domain}）登入。`, { type: 'warn' });
        return;
      }

      const state = this.getState();
      if (state.email && state.email !== email) {
        // 換了帳號：重新判斷要用哪一份資料
        this.setState({ email, fileId: null, lastSyncedAt: 0, lastRemoteModified: null });
      } else {
        this.setState({ email });
      }
      await this.syncNow({ firstConnect: true });
    } catch (err) {
      this.handleError(err);
    }
  },

  requestToken() {
    return new Promise((resolve, reject) => {
      const state = this.getState();
      const domain = (CLOUD_CONFIG.allowedDomain || '').trim();
      this.tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: CLOUD_CONFIG.googleClientId.trim(),
        scope: `${this.DRIVE_SCOPE} openid email`,
        hint: state.email || undefined,
        hd: domain || undefined,
        callback: (resp) => {
          if (!resp || resp.error) {
            return reject(new Error(resp && resp.error ? resp.error : 'no_token'));
          }
          if (!google.accounts.oauth2.hasGrantedAllScopes(resp, this.DRIVE_SCOPE)) {
            return reject(new Error('scope_denied'));
          }
          this.accessToken = resp.access_token;
          this.tokenExpiresAt = Date.now() + (parseInt(resp.expires_in, 10) || 3600) * 1000;
          resolve();
        },
        error_callback: (err) => reject(new Error((err && err.type) || 'popup_failed'))
      });
      this.tokenClient.requestAccessToken({ prompt: state.email ? '' : 'consent' });
    });
  },

  revokeToken() {
    if (this.accessToken && window.google && google.accounts && google.accounts.oauth2) {
      try { google.accounts.oauth2.revoke(this.accessToken, () => {}); } catch (e) {}
    }
    this.accessToken = null;
    this.tokenExpiresAt = 0;
  },

  async signOut() {
    const state = this.getState();
    if (this.hasValidToken() && this.isDirty()) {
      try { await this.upload(); } catch (e) {}
    }
    const wipe = confirm(
      `已登出 ${state.email || 'Google 帳號'}。\n\n` +
      '這台是共用電腦（例如教室電腦）嗎？\n' +
      '按「確定」會一併清除這台電腦上的名冊與教學資料（雲端那份不受影響，下次登入會再下載回來）。\n' +
      '按「取消」則保留這台電腦上的資料。'
    );
    this.revokeToken();
    localStorage.removeItem(this.STATE_KEY);
    localStorage.removeItem(this.LOCAL_MODIFIED_KEY);
    if (wipe) {
      Object.values(StorageManager.BACKUP_FIELDS).forEach(key => localStorage.removeItem(key));
      location.reload();
      return;
    }
    this.status = 'idle';
    this.renderStatus();
    App.toast('已登出 Google 帳號。');
  },

  // ---------- Google API 呼叫 ----------
  async api(url, options = {}) {
    if (!this.hasValidToken()) {
      throw new Error('token_expired');
    }
    const res = await fetch(url, {
      ...options,
      headers: { ...(options.headers || {}), Authorization: `Bearer ${this.accessToken}` }
    });
    if (res.status === 401) {
      this.accessToken = null;
      throw new Error('token_expired');
    }
    if (!res.ok) {
      throw new Error(`http_${res.status}`);
    }
    return res;
  },

  async fetchUserEmail() {
    const res = await this.api('https://www.googleapis.com/oauth2/v3/userinfo');
    const info = await res.json();
    if (!info.email) throw new Error('no_email');
    return info.email;
  },

  async findRemoteFile() {
    const q = encodeURIComponent(`name='${this.FILE_NAME}'`);
    const res = await this.api(
      `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&pageSize=10`
    );
    const data = await res.json();
    const files = (data.files || []).sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''));
    return files[0] || null;
  },

  async downloadRemote(fileId) {
    const res = await this.api(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
    return res.json();
  },

  async uploadContent(fileId, contentObj) {
    const boundary = 'cozyteacher' + Math.random().toString(36).slice(2);
    const metadata = fileId ? {} : { name: this.FILE_NAME, parents: ['appDataFolder'] };
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(contentObj)}\r\n` +
      `--${boundary}--`;
    const url = fileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart&fields=id,modifiedTime`
      : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime`;
    const res = await this.api(url, {
      method: fileId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body
    });
    const saved = await res.json();
    if (!saved || !saved.id) throw new Error('upload_failed');
    return saved;
  },

  // ---------- 同步 ----------
  async upload() {
    if (this.busy) {
      this.scheduleUpload();
      return;
    }
    this.busy = true;
    try {
      this.status = 'syncing';
      this.renderStatus();
      const state = this.getState();
      const startedAt = Date.now();
      const payload = { ...StorageManager.buildBackup(), syncedFrom: navigator.userAgent.slice(0, 80) };
      let fileId = state.fileId;
      if (!fileId) {
        const remote = await this.findRemoteFile();
        fileId = remote ? remote.id : null;
      }
      const saved = await this.uploadContent(fileId, payload);
      this.setState({ fileId: saved.id, lastSyncedAt: startedAt, lastRemoteModified: saved.modifiedTime || null });
      this.status = 'synced';
      this.renderStatus();
    } finally {
      this.busy = false;
    }
  },

  applyRemote(remoteData, remoteFile) {
    StorageManager.restoreBackup(remoteData);
    localStorage.setItem('cozy_teacher_onboarded', '1');
    localStorage.setItem('cozy_teacher_getting_started_hidden', '1'); // 從雲端取回資料＝不是新手
    const now = Date.now();
    localStorage.setItem(this.LOCAL_MODIFIED_KEY, String(now));
    this.setState({ fileId: remoteFile.id, lastSyncedAt: now, lastRemoteModified: remoteFile.modifiedTime || null });
    App.toast('已從雲端載入最新資料，頁面即將重新整理…');
    setTimeout(() => location.reload(), 900);
  },

  // 判斷這台電腦是否只有示範資料（沒有老師自己輸入的東西）
  localLooksEmpty() {
    const classesRaw = localStorage.getItem(StorageManager.KEYS.CLASSES);
    if (!classesRaw) return true;
    try {
      const classes = JSON.parse(classesRaw);
      const demo = StorageManager.getDefaultClasses();
      return JSON.stringify(classes) === JSON.stringify(demo) || Object.keys(classes).length === 0;
    } catch (e) {
      return true;
    }
  },

  async syncNow({ firstConnect = false } = {}) {
    if (!this.hasValidToken()) {
      return this.connect();
    }
    this.status = 'syncing';
    this.renderStatus();

    const state = this.getState();
    const remote = await this.findRemoteFile();

    if (!remote) {
      await this.upload();
      if (firstConnect) App.toast('已開啟雲端同步，之後的修改會自動備份到您的 Google 雲端硬碟。');
      return;
    }

    const neverSynced = !state.lastSyncedAt;
    const remoteChanged = remote.modifiedTime !== state.lastRemoteModified;
    const localChanged = this.isDirty();

    if (neverSynced) {
      const remoteData = await this.downloadRemote(remote.id);
      if (this.localLooksEmpty()) {
        return this.applyRemote(remoteData, remote);
      }
      const remoteTime = remoteData.exportDate ? new Date(remoteData.exportDate).toLocaleString('zh-TW') : '（時間不明）';
      const useRemote = confirm(
        `您的 Google 雲端已經有一份資料（${remoteTime}），這台電腦上也有資料。\n\n` +
        '按「確定」：使用雲端的資料（這台電腦上的資料會被取代）\n' +
        '按「取消」：保留這台電腦的資料，並上傳取代雲端那份'
      );
      if (useRemote) return this.applyRemote(remoteData, remote);
      this.setState({ fileId: remote.id });
      await this.upload();
      return;
    }

    if (remoteChanged && localChanged) {
      const remoteData = await this.downloadRemote(remote.id);
      const remoteTime = remoteData.exportDate ? new Date(remoteData.exportDate).toLocaleString('zh-TW') : '';
      const useRemote = confirm(
        `雲端資料在另一台裝置上被修改過（${remoteTime}），這台電腦也有尚未上傳的修改。\n\n` +
        '按「確定」：改用雲端的版本（這台電腦尚未上傳的修改會遺失）\n' +
        '按「取消」：用這台電腦的版本覆蓋雲端'
      );
      if (useRemote) return this.applyRemote(remoteData, remote);
      this.setState({ fileId: remote.id });
      await this.upload();
      return;
    }

    if (remoteChanged) {
      const remoteData = await this.downloadRemote(remote.id);
      return this.applyRemote(remoteData, remote);
    }

    if (localChanged) {
      await this.upload();
      return;
    }

    this.setState({ fileId: remote.id });
    this.status = 'synced';
    this.renderStatus();
  },

  handleError(err) {
    const code = err && err.message ? err.message : String(err);
    console.warn('CloudSync:', code);
    const messages = {
      token_expired: '雲端連線已逾時，請點一下重新連線。',
      popup_closed: '已取消 Google 登入。',
      popup_failed_to_open: '瀏覽器擋住了 Google 登入視窗，請允許此網站開啟彈出式視窗。',
      access_denied: '您沒有同意授權，雲端同步未開啟。',
      scope_denied: '需要勾選「雲端硬碟中的應用程式資料」權限，才能同步資料。'
    };
    this.lastError = messages[code] || '雲端同步發生問題，請稍後再試。';
    this.accessToken = code === 'token_expired' ? null : this.accessToken;
    this.status = this.getState().email ? 'error' : 'idle';
    this.renderStatus();
    if (code !== 'token_expired') App.toast(this.lastError, { type: 'warn' });
  },

  // ---------- 畫面 ----------
  statusText() {
    const state = this.getState();
    const time = state.lastSyncedAt
      ? new Date(state.lastSyncedAt).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })
      : '';
    switch (this.status) {
      case 'idle': return { label: '用 Google 帳號同步', icon: 'fa-brands fa-google', tone: '' };
      case 'connecting': return { label: '連線中…', icon: 'fa-solid fa-spinner fa-spin', tone: '' };
      case 'syncing': return { label: '同步中…', icon: 'fa-solid fa-rotate fa-spin', tone: '' };
      case 'synced': return { label: time ? `已同步 ${time}` : '已同步', icon: 'fa-solid fa-cloud', tone: 'ok' };
      case 'offline-session':
        return { label: this.isDirty() ? '有修改未上傳・點此連線' : '點此連線雲端', icon: 'fa-solid fa-cloud-arrow-up', tone: 'warn' };
      case 'error': return { label: '同步中斷・點此重試', icon: 'fa-solid fa-triangle-exclamation', tone: 'warn' };
      default: return null;
    }
  },

  renderStatus() {
    const footer = document.querySelector('.sidebar-footer');
    let btn = document.getElementById('cloudSyncBtn');
    const info = this.isConfigured() ? this.statusText() : null;
    if (!info) {
      btn?.remove();
      return;
    }
    if (!btn && footer) {
      btn = document.createElement('button');
      btn.id = 'cloudSyncBtn';
      btn.type = 'button';
      btn.className = 'btn btn-outline btn-block cloud-sync-btn';
      btn.addEventListener('click', () => this.handleButtonClick());
      footer.insertBefore(btn, footer.firstChild);
    }
    if (!btn) return;
    const state = this.getState();
    btn.dataset.tone = info.tone;
    btn.title = state.email ? `雲端同步帳號：${state.email}` : '用 Google 帳號登入，資料自動備份到您的雲端硬碟，換電腦登入即可取回';
    btn.innerHTML = `<i class="${info.icon}"></i> <span>${info.label}</span>`;
  },

  handleButtonClick() {
    if (this.status === 'connecting' || this.status === 'syncing') return;
    if (!this.hasValidToken()) {
      this.connectWithGuide();
      return;
    }
    App.showSystemSettingsModal();
  },

  // 系統設定彈窗中的雲端同步區塊
  settingsCardHtml() {
    if (!this.isConfigured()) {
      return `
        <div class="card settings-card">
          <div class="settings-card-title"><span><i class="fa-solid fa-cloud"></i> 雲端同步</span><span class="badge">未啟用</span></div>
          <p class="settings-card-note">尚未設定 Google 用戶端 ID。請依照網站資料夾中的「雲端同步設定說明.md」完成設定後，即可用 Google 帳號自動同步資料。</p>
        </div>`;
    }
    const state = this.getState();
    const connected = this.hasValidToken();
    const lastTime = state.lastSyncedAt ? new Date(state.lastSyncedAt).toLocaleString('zh-TW') : '尚未同步';
    return `
      <div class="card settings-card">
        <div class="settings-card-title">
          <span><i class="fa-solid fa-cloud"></i> 雲端同步</span>
          <span class="badge ${connected ? 'badge-success' : ''}">${connected ? '已連線' : (state.email ? '未連線' : '未登入')}</span>
        </div>
        ${state.email ? `
          <p class="settings-card-note">帳號：${escapeHtmlText(state.email)}<br>最後同步：${lastTime}</p>
          <div class="settings-card-actions">
            <button class="btn btn-secondary btn-sm" onclick="CloudSync.syncNow().catch(e => CloudSync.handleError(e)); App.hideModal();"><i class="fa-solid fa-rotate"></i> 立即同步</button>
            <button class="btn btn-outline btn-sm" onclick="App.hideModal(); CloudSync.signOut();"><i class="fa-solid fa-right-from-bracket"></i> 登出</button>
          </div>` : `
          <p class="settings-card-note">用學校 Google 帳號登入後，資料會自動存到您自己的雲端硬碟（網站只能存取它自己的專屬資料夾，碰不到您的其他檔案）。換電腦時登入同一個帳號，資料就會回來。</p>
          <div class="settings-card-actions">
            <button class="btn btn-secondary btn-sm" onclick="App.hideModal(); setTimeout(() => CloudSync.connectWithGuide(), 50);"><i class="fa-brands fa-google"></i> 用 Google 帳號登入</button>
          </div>`}
      </div>`;
  }
};

// 顯示文字用的 HTML 跳脫（避免帳號名稱中的特殊字元破壞版面）
function escapeHtmlText(text) {
  return String(text).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// 放進 onclick="函式('…')" 引號裡的文字（編號等）：先照 JS 字串跳脫，再照 HTML 跳脫，函式收到的值和原本相同
function escapeJsText(text) {
  return escapeHtmlText(JSON.stringify(String(text)).slice(1, -1).replace(/'/g, "\\'"));
}
