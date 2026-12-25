/**
 * 課堂夜市小遊戲與抽籤互動館 (Games Module - v7.0)
 * 包含：
 * 1. 🏮 經典古早味牛皮紙盲盒戳戳樂 (Poke-a-Prize: 24/36格、破紙特效、簡報筆/空白鍵/數字鍵相容)
 * 2. 🕹️ 復古古早味檜木紋彈珠台 (Retro Wooden Pinball: 檜木紋底板、實體金屬彈簧拉桿蓄力彈射、黃銅釘高光、物理碰撞、滑鼠拖拉/空白鍵蓄力)
 * 3. ✨ 幸運刮刮樂 (Lucky Scratch: 手動塗抹刮除、一鍵揭曉)
 */
const GamesModule = {
  currentGame: 'poke', // 'poke' | 'pinball' | 'scratch'
  pokeGridSize: 24, // 24 or 36
  pokeCells: [], // array of { index, prize, opened, openedBy }
  prizesPool: [
    '🌟 免寫作業一次卷',
    '👑 任選座位特權一天',
    '🥤 獲得老師特調飲料一杯',
    '⭐ 個人加分 +3 分',
    '⭐ 個人加分 +5 分',
    '🎯 上課自主放空 5 分鐘',
    '🎉 免當值日生一天',
    '🤝 指定一位好友共同加 2 分',
    '🍬 獲得神秘零食包',
    '🎤 上台說一個冷笑話',
    '💪 伏地挺身或開合跳 5 下',
    '🎁 獲得自選扭蛋機會一次'
  ],

  // 彈珠台狀態
  pinballCharging: false,
  pinballPower: 0,
  pinballChargeInterval: null,
  pinballBall: null,
  pinballPegs: [],
  pinballSlots: [],
  pinballAnimId: null,

  // 刮刮樂狀態
  scratchState: {
    prize: '',
    scratchedPercent: 0,
    isRevealed: false
  },

  init() {
    this.loadState();
    this.bindGlobalKeys();
  },

  loadState() {
    const saved = StorageManager.get(StorageManager.KEYS.MINI_GAMES, null);
    if (saved) {
      if (saved.pokeGridSize) this.pokeGridSize = saved.pokeGridSize;
      this.refreshDefaultPrizes(saved);
      if (saved.prizesPool && saved.prizesPool.length > 0) this.prizesPool = saved.prizesPool;
      if (saved.pokeCells && saved.pokeCells.length === this.pokeGridSize) {
        this.pokeCells = saved.pokeCells;
      } else {
        this.generatePokeGrid();
      }
    } else {
      this.generatePokeGrid();
    }
  },

  // 第一次打開網站時，預設獎項就會自動存檔。清單從沒改過的話，零食包那一項換成現在的文字；老師改過的清單不動
  refreshDefaultPrizes(saved) {
    const now = this.prizesPool, pool = saved.prizesPool;
    if (!Array.isArray(pool) || pool.length !== now.length) return;
    const i = pool.findIndex((prize, n) => prize !== now[n]);
    if (i < 0 || !/^🍬 獲得.{2}神秘零食包$/u.test(pool[i]) || pool.some((prize, n) => n !== i && prize !== now[n])) return;
    const old = pool[i];
    saved.prizesPool = [...now];
    if (Array.isArray(saved.pokeCells)) saved.pokeCells = saved.pokeCells.map(c => c && c.prize === old ? { ...c, prize: now[i] } : c);
  },

  saveState() {
    StorageManager.set(StorageManager.KEYS.MINI_GAMES, {
      pokeGridSize: this.pokeGridSize,
      prizesPool: this.prizesPool,
      pokeCells: this.pokeCells
    });
  },

  generatePokeGrid() {
    this.pokeCells = [];
    for (let i = 1; i <= this.pokeGridSize; i++) {
      const randomPrize = this.prizesPool[Math.floor(Math.random() * this.prizesPool.length)];
      this.pokeCells.push({
        index: i,
        prize: randomPrize,
        opened: false,
        openedBy: ''
      });
    }
    this.saveState();
  },

  bindGlobalKeys() {
    // 監聽簡報筆 / 空白鍵
    document.addEventListener('keydown', (e) => {
      const wheelPanel = document.getElementById('wheel');
      if (!wheelPanel || !wheelPanel.classList.contains('active')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      const subGameEl = document.getElementById('wheelSubGamesContainer');
      if (!subGameEl || subGameEl.classList.contains('hidden')) return;

      if (this.currentGame === 'poke') {
        if (e.code === 'Space' || e.key === ' ') {
          e.preventDefault();
          this.pokeRandomUnopenedCell();
        }
      } else if (this.currentGame === 'pinball') {
        if (e.code === 'Space' || e.key === ' ') {
          if (!this.pinballCharging && (!this.pinballBall || !this.pinballBall.active)) {
            e.preventDefault();
            this.startPinballCharge();
          }
        }
      } else if (this.currentGame === 'scratch') {
        if (e.code === 'Space' || e.key === 'Enter') {
          e.preventDefault();
          this.revealScratchCard();
        }
      }
    });

    document.addEventListener('keyup', (e) => {
      if (this.currentGame === 'pinball' && (e.code === 'Space' || e.key === ' ')) {
        if (this.pinballCharging) {
          e.preventDefault();
          this.releasePinballCharge();
        }
      }
    });
  },

  switchSubGame(gameId) {
    this.currentGame = gameId;
    this.render();
  },

  render() {
    const container = document.getElementById('wheelSubGamesContainer') || document.getElementById('games');
    if (!container) return;

    container.innerHTML = `
      <div style="margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
        <div class="points-mode-switch" style="display: inline-flex; gap: 6px;">
          <button class="btn btn-chip ${this.currentGame === 'poke' ? 'active' : ''}" onclick="GamesModule.switchSubGame('poke')">
            經典盲盒戳戳樂
          </button>
          <button class="btn btn-chip ${this.currentGame === 'pinball' ? 'active' : ''}" onclick="GamesModule.switchSubGame('pinball')">
            復古木質彈珠台
          </button>
          <button class="btn btn-chip ${this.currentGame === 'scratch' ? 'active' : ''}" onclick="GamesModule.switchSubGame('scratch')">
            幸運刮刮樂
          </button>
        </div>

        <div style="display: flex; gap: 8px;">
          <button class="btn btn-sm btn-accent" onclick="GamesModule.showEditPrizesModal()">
            <i class="fa-solid fa-pen-to-square"></i> 自訂獎懲卡池
          </button>
        </div>
      </div>

      <div id="gamesActiveCanvasArea">
        ${this.renderCurrentGame()}
      </div>
    `;

    if (this.currentGame === 'pinball') {
      setTimeout(() => this.initPinballCanvas(), 60);
    } else if (this.currentGame === 'scratch') {
      setTimeout(() => this.initScratchCanvas(), 60);
    }
  },

  renderCurrentGame() {
    if (this.currentGame === 'poke') return this.renderPokeGame();
    if (this.currentGame === 'pinball') return this.renderPinballGame();
    if (this.currentGame === 'scratch') return this.renderScratchGame();
    return '';
  },

  // -------------------------------------------------------------
  // 1. 🏮 經典古早味盲盒戳戳樂 (Poke-a-Prize)
  // -------------------------------------------------------------

  renderPokeGame() {
    const unopenedCount = this.pokeCells.filter(c => !c.opened).length;

    return `
      <div class="card" style="padding: 18px; background: var(--bg-card); border-radius: 12px; border: 1px solid var(--border-color);">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 16px; border-bottom: 1px dashed var(--border-color); padding-bottom: 12px;">
          <div>
            <span style="font-size: 1.1rem; font-weight: bold; color: var(--color-espresso);">
              古早味牛皮紙戳戳樂 (${this.pokeGridSize} 格)
            </span>
            <span style="font-size: 0.85rem; color: var(--text-muted); margin-left: 8px;">
              剩餘未戳：<b style="color: var(--color-terracotta);">${unopenedCount}</b> / ${this.pokeGridSize}
            </span>
          </div>

          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
            <span class="note-chip" style="font-size: 0.82rem; padding: 4px 10px; border-radius: 6px;">
              支援滑鼠點擊、螢幕觸控、或按「空白鍵」遠端隨機開獎！
            </span>
            <button class="btn btn-sm btn-outline" onclick="GamesModule.setPokeGridSize(${this.pokeGridSize === 24 ? 36 : 24})">
              切換為 ${this.pokeGridSize === 24 ? '36 格' : '24 格'}
            </button>
            <button class="btn btn-sm btn-outline-danger" onclick="GamesModule.resetPokeGrid()">
              一鍵重新補紙重置
            </button>
          </div>
        </div>

        <!-- 戳戳樂木盒外框 -->
        <div class="poke-box-frame" style="background: #4a2810; padding: 16px; border-radius: 14px; box-shadow: inset 0 0 20px rgba(0,0,0,0.6), 0 8px 24px rgba(0,0,0,0.2); border: 4px solid #6b3e14;">
          <div class="poke-grid" style="display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px;">
            ${this.pokeCells.map(c => `
              <div class="poke-cell ${c.opened ? 'opened' : 'unopened'}" data-index="${c.index}"
                   onclick="GamesModule.pokeCell(${c.index}, event)"
                   style="
                     aspect-ratio: 1;
                     background: ${c.opened ? '#fdf8f0' : 'radial-gradient(circle, #ecd0a6 0%, #c49a62 100%)'};
                     border: 2px solid ${c.opened ? '#d1bda0' : '#8c5828'};
                     border-radius: 10px;
                     box-shadow: ${c.opened ? 'inset 0 2px 6px rgba(0,0,0,0.2)' : '0 4px 8px rgba(0,0,0,0.25), inset 0 0 4px rgba(255,255,255,0.4)'};
                     display: flex;
                     flex-direction: column;
                     align-items: center;
                     justify-content: center;
                     cursor: ${c.opened ? 'default' : 'pointer'};
                     position: relative;
                     overflow: hidden;
                     transition: transform 0.15s ease;
                     user-select: none;
                   ">
                ${c.opened ? `
                  <div class="poke-torn-edge" style="clip-path: ${this.pokeTornClipPath(c.index)};"></div>
                  <div style="font-size: 0.72rem; color: #8a6a48; position: absolute; top: 4px; left: 6px; font-weight: bold; z-index: 1;">#${c.index}</div>
                  <div style="position: relative; z-index: 1; padding: 6px; text-align: center; font-size: 0.88rem; font-weight: bold; color: var(--color-espresso); line-height: 1.3; animation: pokePrizePop 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);">
                    ${c.prize}
                  </div>
                ` : `
                  <div style="font-size: 1.4rem; font-weight: bold; color: #6b3e14; text-shadow: 0 1px 1px rgba(255,255,255,0.6); font-family: 'Courier New', monospace;">
                    ${c.index}
                  </div>
                  <div style="font-size: 0.68rem; color: #8a5725; font-weight: bold; margin-top: 2px;">
                    戳我開獎
                  </div>
                `}
              </div>
            `).join('')}
          </div>
        </div>

        <div style="margin-top: 16px; display: flex; justify-content: center; gap: 12px;">
          <button class="btn btn-lg btn-primary" style="padding: 12px 32px; font-size: 1.15rem; font-weight: bold; border-radius: 30px; box-shadow: 0 4px 14px rgba(42, 157, 143, 0.4);" onclick="GamesModule.pokeRandomUnopenedCell()">
            空白鍵 / 簡報筆：隨機戳一格！
          </button>
        </div>
      </div>
    `;
  },

  pokeCell(index, evt) {
    const cell = this.pokeCells.find(c => c.index === index);
    if (!cell || cell.opened || this.pokeAnimating) return;
    this.pokeAnimating = true;

    const el = document.querySelector(`.poke-cell[data-index="${index}"]`);
    AudioEngine.playPaperTear();

    const finish = () => {
      cell.opened = true;
      this.saveState();
      this.pokeAnimating = false;
      AudioEngine.playPokeSound();
      this.render();
      this.showPokeWonModal(cell);
    };

    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!el || reduceMotion || typeof el.animate !== 'function') {
      finish();
      return;
    }
    this.playPokeBurst(el, evt);
    setTimeout(finish, 680);
  },

  // 戳破動畫：按壓 → 裂痕 → 紙片碎開飛散 → 紙屑噴出
  playPokeBurst(el, evt) {
    const rect = el.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    // 戳下去的位置（用鍵盤或隨機戳時用格子中心）
    let ox = w / 2;
    let oy = h / 2;
    if (evt && typeof evt.clientX === 'number' && evt.clientX) {
      ox = Math.min(w - 6, Math.max(6, evt.clientX - rect.left));
      oy = Math.min(h - 6, Math.max(6, evt.clientY - rect.top));
    }

    // 1. 格子先被壓下去
    el.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(0.9)' }, { transform: 'scale(1.03)' }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'ease-out' }
    );

    // 特效層放在格子正上方（格子本身會裁切內容，碎片要能飛出去）
    const layer = document.createElement('div');
    layer.className = 'poke-burst';
    layer.style.left = `${rect.left}px`;
    layer.style.top = `${rect.top}px`;
    layer.style.width = `${w}px`;
    layer.style.height = `${h}px`;
    document.body.appendChild(layer);

    // 2. 裂痕：從戳點向外的幾條細線
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'poke-burst-cracks');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const crackCount = 7;
    for (let i = 0; i < crackCount; i++) {
      const angle = (i / crackCount) * Math.PI * 2 + Math.random() * 0.6;
      const len = Math.max(w, h) * (0.35 + Math.random() * 0.35);
      let x = ox;
      let y = oy;
      let d = `M ${x.toFixed(1)} ${y.toFixed(1)}`;
      const segs = 3;
      for (let k = 1; k <= segs; k++) {
        const a = angle + (Math.random() - 0.5) * 0.7;
        x += Math.cos(a) * (len / segs);
        y += Math.sin(a) * (len / segs);
        d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('pathLength', '1');
      svg.appendChild(path);
    }
    layer.appendChild(svg);

    // 3. 紙片：以戳點為中心，把紙面切成扇形碎片後往外飛
    const perimeter = [];
    const n = 10;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      // 沿著格子外框取點（順時針）
      const p = t * 4;
      const side = Math.floor(p);
      const f = p - side;
      const jitter = (Math.random() - 0.5) * 0.12;
      const ff = Math.min(1, Math.max(0, f + jitter));
      if (side === 0) perimeter.push([ff * w, 0]);
      else if (side === 1) perimeter.push([w, ff * h]);
      else if (side === 2) perimeter.push([w - ff * w, h]);
      else perimeter.push([0, h - ff * h]);
    }
    setTimeout(() => {
      el.classList.add('is-bursting');
      perimeter.forEach((pt, i) => {
        const next = perimeter[(i + 1) % perimeter.length];
        const shard = document.createElement('div');
        shard.className = 'poke-shard';
        shard.style.clipPath = `polygon(${ox}px ${oy}px, ${pt[0]}px ${pt[1]}px, ${next[0]}px ${next[1]}px)`;
        layer.appendChild(shard);
        const cx = (ox + pt[0] + next[0]) / 3;
        const cy = (oy + pt[1] + next[1]) / 3;
        const dx = cx - ox;
        const dy = cy - oy;
        const dist = Math.hypot(dx, dy) || 1;
        const push = 28 + Math.random() * 46;
        const tx = (dx / dist) * push;
        const ty = (dy / dist) * push;
        const rot = (Math.random() - 0.5) * 120;
        shard.animate(
          [
            { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
            { transform: `translate(${tx * 0.7}px, ${ty * 0.7}px) rotate(${rot * 0.6}deg)`, opacity: 1, offset: 0.45 },
            { transform: `translate(${tx}px, ${ty + 40}px) rotate(${rot}deg)`, opacity: 0 }
          ],
          { duration: 560 + Math.random() * 160, easing: 'cubic-bezier(.2,.75,.35,1)', fill: 'forwards', transformOrigin: `${cx}px ${cy}px` }
        );
        shard.style.transformOrigin = `${cx}px ${cy}px`;
      });

      // 4. 紙屑：小碎片從戳點噴出再落下
      for (let i = 0; i < 16; i++) {
        const bit = document.createElement('span');
        bit.className = 'poke-bit';
        const size = 3 + Math.random() * 5;
        bit.style.width = `${size}px`;
        bit.style.height = `${size * (0.6 + Math.random() * 0.8)}px`;
        bit.style.left = `${ox}px`;
        bit.style.top = `${oy}px`;
        bit.style.background = Math.random() < 0.7 ? '#c9a06a' : '#f3e6cf';
        layer.appendChild(bit);
        const a = Math.random() * Math.PI * 2;
        const v = 30 + Math.random() * 60;
        bit.animate(
          [
            { transform: 'translate(-50%, -50%) rotate(0deg)', opacity: 1 },
            { transform: `translate(calc(-50% + ${Math.cos(a) * v}px), calc(-50% + ${Math.sin(a) * v - 18}px)) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.5 },
            { transform: `translate(calc(-50% + ${Math.cos(a) * v * 1.3}px), calc(-50% + ${Math.sin(a) * v + 50}px)) rotate(${Math.random() * 720}deg)`, opacity: 0 }
          ],
          { duration: 650 + Math.random() * 250, easing: 'cubic-bezier(.25,.8,.4,1)', fill: 'forwards' }
        );
      }
    }, 90);

    setTimeout(() => layer.remove(), 1100);
  },

  // 已戳開格子的撕裂邊緣：牛皮紙外框＋鋸齒狀破洞（依格子編號固定形狀，重新整理也不變）
  pokeTornClipPath(index) {
    let seed = index * 9301 + 49297;
    const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const pts = [];
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = 37 + rand() * 9;   // 破洞半徑（百分比）
      pts.push(`${(50 + Math.cos(a) * r).toFixed(1)}% ${(50 + Math.sin(a) * r).toFixed(1)}%`);
    }
    // evenodd：外框減去破洞
    return `polygon(evenodd, 0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%, ${pts.join(', ')}, ${pts[0]})`;
  },

  pokeRandomUnopenedCell() {
    const unopened = this.pokeCells.filter(c => !c.opened);
    if (unopened.length === 0) {
      App.toast('全部的格子都戳開了，按「重新補紙」換一張新的。');
      return;
    }
    const target = unopened[Math.floor(Math.random() * unopened.length)];
    this.pokeCell(target.index);
  },

  showPokeWonModal(cell) {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `恭喜！戳開第 ${cell.index} 號盲盒！`;

    modalBody.innerHTML = `
      <div style="text-align: center; padding: 20px 10px;">
        <div style="font-size: 3.5rem; animation: bounce 0.6s infinite alternate;">🎁</div>
        <div style="font-size: 1.1rem; color: var(--text-muted); margin-top: 10px;">第 ${cell.index} 號格子獲得獎勵：</div>
        <div style="font-size: 1.8rem; font-weight: bold; color: var(--color-terracotta); margin: 15px 0; padding: 14px; background: rgba(231, 111, 81, 0.1); border-radius: 12px; border: 2px dashed #e76f51;">
          ${cell.prize}
        </div>
        <div style="font-size: 0.9rem; color: var(--text-muted);">
          請老師現場登記加分或兌換特權獎勵 ✨
        </div>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '太棒了！';
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => { backdrop.classList.add('hidden'); };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;
    confirmBtn.onclick = closeModal;
  },

  setPokeGridSize(size) {
    this.pokeGridSize = size;
    this.generatePokeGrid();
    this.render();
  },

  resetPokeGrid() {
    if (confirm('確定要重新更換一張全新的牛皮紙（重置所有格子）嗎？')) {
      this.generatePokeGrid();
      this.render();
      App.toast('已換上新的一張紙。');
    }
  },

  // -------------------------------------------------------------
  // 2. 夜市彈珠台
  // -------------------------------------------------------------

  // 獎項（彈珠台下方 6 格與右側說明共用同一份）
  PINBALL_PRIZES: [
    { short: '+1 分', full: '個人加 1 分', color: '#d9963a' },
    { short: '免作業', full: '免寫作業一次', color: '#4f7fb8' },
    { short: '零食', full: '神秘零食一份', color: '#8a64b5' },
    { short: '+3 分', full: '個人加 3 分', color: '#c9533f' },
    { short: '選座位', full: '任選座位一天', color: '#3d8f72' },
    { short: '輪盤', full: '幸運輪盤一次', color: '#d67335' }
  ],

  // 台面尺寸（邏輯座標，實際繪製會依螢幕解析度放大，避免模糊）
  PB: {
    W: 420, H: 560,
    LEFT: 16, LANE_WALL: 372, RIGHT: 404,
    TOP: 22, ARCH_Y: 92, CORNER: 64,
    SLOT_TOP: 462, FLOOR: 546
  },

  renderPinballGame() {
    const legend = this.PINBALL_PRIZES.map((p, i) => `
      <li><span class="pb-dot" style="background:${p.color}"></span><span class="pb-legend-no">${i + 1}</span>${p.full}</li>
    `).join('');

    return `
      <div class="card pinball-card">
        <div class="pinball-head">
          <h3>夜市彈珠台</h3>
          <p>按住空白鍵或「拉桿」蓄力，放開就發射；彈珠掉進哪一格就得到該獎項。</p>
        </div>

        <div class="pinball-cabinet">
          <div class="pinball-stage">
            <canvas id="pinballCanvas" aria-label="彈珠台"></canvas>
            <div id="pinballResult" class="pinball-result hidden" role="status" aria-live="polite"></div>
          </div>

          <div class="pinball-panel">
            <div class="pinball-power">
              <div class="pinball-power-label"><span>力道</span><span id="pinballPowerText">0%</span></div>
              <div class="pinball-power-track"><div id="pinballPowerBar"></div></div>
            </div>

            <button type="button" id="pinballPlungerHandle" class="pinball-plunger"
                    onpointerdown="event.preventDefault(); GamesModule.startPinballCharge()"
                    onpointerup="GamesModule.releasePinballCharge()"
                    onpointerleave="GamesModule.releasePinballCharge()"
                    oncontextmenu="return false;">
              <span class="pinball-plunger-knob"></span>
              <span class="pinball-plunger-text">按住拉桿蓄力</span>
            </button>

            <div class="pinball-presets">
              <button type="button" class="btn btn-sm btn-outline" onclick="GamesModule.launchWithPresetPower(35)">輕</button>
              <button type="button" class="btn btn-sm btn-outline" onclick="GamesModule.launchWithPresetPower(65)">中</button>
              <button type="button" class="btn btn-sm btn-primary" onclick="GamesModule.launchWithPresetPower(100)">全力</button>
            </div>

            <ol class="pinball-legend">${legend}</ol>
          </div>
        </div>
      </div>
    `;
  },

  initPinballCanvas() {
    const canvas = document.getElementById('pinballCanvas');
    if (!canvas) return;
    const { W, H, LEFT, LANE_WALL, SLOT_TOP, FLOOR } = this.PB;

    // 依螢幕解析度建立清晰畫布（投影機、高解析螢幕都不會糊）
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.pinballDpr = dpr;

    // 釘子：7 排交錯排列
    this.pinballPegs = [];
    // 10 排交錯排列（共 95 根）：
    // - 偶數排 10 根，最外側的釘子緊貼左右牆，彈珠一定往內滾，不會卡在牆和釘子之間
    // - 奇數排 9 根，和牆之間留下比彈珠還寬的空隙
    const { LEFT: L, LANE_WALL: LW } = this.PB;
    const firstX = L + 4;
    const lastX = LW - 4;
    const gap = (lastX - firstX) / 9;
    for (let row = 0; row < 10; row++) {
      const even = row % 2 === 0;
      const cols = even ? 10 : 9;
      const startX = even ? firstX : firstX + gap / 2;
      for (let col = 0; col < cols; col++) {
        this.pinballPegs.push({ x: startX + col * gap, y: 132 + row * 31, r: 4.5, hitAnim: 0 });
      }
    }

    // 底部 6 格
    const slotW = (LANE_WALL - LEFT) / this.PINBALL_PRIZES.length;
    this.pinballSlots = this.PINBALL_PRIZES.map((p, i) => ({
      x: LEFT + i * slotW,
      width: slotW,
      prize: p.full,
      short: p.short,
      color: p.color,
      highlight: 0
    }));

    this.pinballBall = { x: 390, y: FLOOR - 40, r: 8.5, vx: 0, vy: 0, active: false, slot: null, trail: [] };
    this.pinballPower = 0;
    this.pinballStatic = this.buildPinballStaticLayer(dpr);
    this.hidePinballResult();

    if (this.pinballAnimId) cancelAnimationFrame(this.pinballAnimId);
    const loop = () => {
      // 離開彈珠台畫面就停止動畫，節省電腦資源
      if (!document.body.contains(canvas)) {
        this.pinballAnimId = null;
        return;
      }
      this.stepPinball();
      this.drawWoodenPinball(ctx);
      this.pinballAnimId = requestAnimationFrame(loop);
    };
    loop();
  },

  // 不會變動的部分（木紋台面、軌道、獎項格）先畫在另一張畫布，每一格動畫直接貼上，畫面順又省電
  buildPinballStaticLayer(dpr) {
    const { W, H, LEFT, LANE_WALL, RIGHT, TOP, ARCH_Y, SLOT_TOP, FLOOR } = this.PB;
    const layer = document.createElement('canvas');
    layer.width = W * dpr;
    layer.height = H * dpr;
    const ctx = layer.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 固定亂數，讓木紋每次都一樣
    let seed = 20261208;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

    // 1. 木質台面
    const wood = ctx.createLinearGradient(0, 0, W, H);
    wood.addColorStop(0, '#e6c08e');
    wood.addColorStop(0.5, '#dcad74');
    wood.addColorStop(1, '#cf9a60');
    ctx.fillStyle = wood;
    ctx.fillRect(0, 0, W, H);

    // 木紋（細緻的縱向波紋）
    for (let i = 0; i < 120; i++) {
      const x = rand() * W;
      const amp = 1 + rand() * 2.5;
      const period = 90 + rand() * 80;
      const phase = rand() * Math.PI * 2;
      ctx.beginPath();
      for (let y = 0; y <= H; y += 6) {
        const px = x + Math.sin(y / period + phase) * amp;
        if (y === 0) ctx.moveTo(px, y); else ctx.lineTo(px, y);
      }
      ctx.strokeStyle = `rgba(140, 82, 35, ${0.03 + rand() * 0.05})`;
      ctx.lineWidth = 0.5 + rand() * 1.2;
      ctx.stroke();
    }

    // 四周微暗，增加立體感
    const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.75);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(60,30,10,0.28)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);

    // 2. 台面上方的招牌字
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px "Iansui", "Noto Sans TC", sans-serif';
    ctx.fillStyle = 'rgba(110, 55, 20, 0.22)';
    ctx.fillText('呢喃夜市', (LEFT + LANE_WALL) / 2, 78);
    ctx.font = '12px "Noto Sans TC", sans-serif';
    ctx.fillStyle = 'rgba(110, 55, 20, 0.2)';
    ctx.fillText('LUCKY  PINBALL', (LEFT + LANE_WALL) / 2, 98);
    ctx.restore();

    // 3. 木框邊條（外框、頂部圓弧、發射軌道隔板）
    const rail = (draw, width) => {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.25)';
      ctx.lineWidth = width + 3;
      ctx.translate(1.5, 2);
      draw(); ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const g = ctx.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0, '#7a4520');
      g.addColorStop(0.5, '#93592b');
      g.addColorStop(1, '#6d3c1b');
      ctx.strokeStyle = g;
      ctx.lineWidth = width;
      draw(); ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 220, 170, 0.35)';
      ctx.lineWidth = 1;
      draw(); ctx.stroke();
      ctx.restore();
    };

    // 發射軌道隔板＋頂部導引圓弧
    rail(() => {
      ctx.beginPath();
      ctx.moveTo(LANE_WALL + 2, FLOOR + 6);
      ctx.lineTo(LANE_WALL + 2, ARCH_Y);
      ctx.arc(LANE_WALL - 38, ARCH_Y, 40, 0, Math.PI * 1.08, true);
    }, 5);

    // 外框：左牆、上方兩個圓角、右牆（圓角與彈珠碰撞的弧度一致）
    const R = this.PB.CORNER;
    rail(() => {
      ctx.beginPath();
      ctx.moveTo(LEFT - 3, FLOOR);
      ctx.lineTo(LEFT - 3, TOP + R);
      ctx.arc(LEFT + R, TOP + R, R + 3, Math.PI, Math.PI * 1.5);
      ctx.lineTo(RIGHT - R, TOP - 3);
      ctx.arc(RIGHT - R, TOP + R, R + 3, Math.PI * 1.5, Math.PI * 2);
      ctx.lineTo(RIGHT + 3, FLOOR);
    }, 5);

    // 4. 獎項格
    const slotH = FLOOR - SLOT_TOP;
    (this.pinballSlots || []).forEach((s, i) => {
      const x = s.x + 2;
      const w = s.width - 4;
      const g = ctx.createLinearGradient(0, SLOT_TOP, 0, FLOOR);
      g.addColorStop(0, this.pinballShade(s.color, 0.25));
      g.addColorStop(1, s.color);
      ctx.fillStyle = g;
      this.pinballRoundRect(ctx, x, SLOT_TOP + 6, w, slotH - 6, 6);
      ctx.fill();

      // 內陰影
      ctx.save();
      this.pinballRoundRect(ctx, x, SLOT_TOP + 6, w, slotH - 6, 6);
      ctx.clip();
      const inner = ctx.createLinearGradient(0, SLOT_TOP, 0, SLOT_TOP + 26);
      inner.addColorStop(0, 'rgba(0,0,0,0.28)');
      inner.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = inner;
      ctx.fillRect(x, SLOT_TOP, w, 26);
      ctx.restore();

      // 編號與獎項
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.font = 'bold 11px "Noto Sans TC", sans-serif';
      ctx.fillText(String(i + 1), x + w / 2, SLOT_TOP + 26);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 14px "Noto Sans TC", sans-serif';
      ctx.fillText(s.short, x + w / 2, SLOT_TOP + 50);
    });

    // 格子之間的黃銅隔柱
    for (let i = 0; i <= this.PINBALL_PRIZES.length; i++) {
      const x = LEFT + i * ((LANE_WALL - LEFT) / this.PINBALL_PRIZES.length);
      const g = ctx.createLinearGradient(x - 2, 0, x + 2, 0);
      g.addColorStop(0, '#8a6a1e');
      g.addColorStop(0.5, '#f3d77a');
      g.addColorStop(1, '#8a6a1e');
      ctx.fillStyle = g;
      ctx.fillRect(x - 1.6, SLOT_TOP, 3.2, FLOOR - SLOT_TOP);
      ctx.beginPath();
      ctx.arc(x, SLOT_TOP, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = '#e9c65a';
      ctx.fill();
    }

    // 底板
    ctx.fillStyle = '#5c3218';
    ctx.fillRect(0, FLOOR, W, H - FLOOR);
    ctx.fillStyle = 'rgba(255, 220, 170, 0.25)';
    ctx.fillRect(0, FLOOR, W, 1);

    return layer;
  },

  pinballRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  // 顏色變亮（amount 0~1）
  pinballShade(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const mix = (c) => Math.round(c + (255 - c) * amount);
    const r = mix(n >> 16), g = mix((n >> 8) & 255), b = mix(n & 255);
    return `rgb(${r}, ${g}, ${b})`;
  },

  startPinballCharge() {
    if (this.pinballBall && this.pinballBall.active) return;
    if (this.pinballCharging) return;
    this.hidePinballResult();
    this.pinballCharging = true;
    this.pinballPower = 0;

    if (this.pinballChargeInterval) clearInterval(this.pinballChargeInterval);
    this.pinballChargeInterval = setInterval(() => {
      if (this.pinballPower < 100) {
        this.pinballPower = Math.min(100, this.pinballPower + 3);
        this.updatePinballPowerUI();
      }
    }, 30);
  },

  releasePinballCharge() {
    if (!this.pinballCharging) return;
    this.pinballCharging = false;
    clearInterval(this.pinballChargeInterval);
    const power = Math.max(20, this.pinballPower);
    this.launchPinball(power);
  },

  launchWithPresetPower(power) {
    if (this.pinballBall && this.pinballBall.active) return;
    this.hidePinballResult();
    this.pinballPower = power;
    this.updatePinballPowerUI();
    setTimeout(() => this.launchPinball(power), 180);
  },

  updatePinballPowerUI() {
    const bar = document.getElementById('pinballPowerBar');
    const text = document.getElementById('pinballPowerText');
    if (bar) bar.style.width = `${this.pinballPower}%`;
    if (text) text.textContent = `${Math.round(this.pinballPower)}%`;
  },

  launchPinball(power) {
    const b = this.pinballBall;
    if (!b || b.active) return;
    AudioEngine.playPinballLaunch();

    // 任何力道都能把彈珠送上頂端；力道越大，越往左邊飛
    const speed = 18.5 + (power / 100) * 6;
    b.x = 390;
    b.y = this.PB.FLOOR - 40;
    b.vx = 0;
    b.vy = -speed;
    b.active = true;
    b.slot = null;
    b.trail = [];

    // 拉桿彈回
    const startPower = this.pinballPower;
    const t0 = performance.now();
    const spring = (t) => {
      const k = Math.min(1, (t - t0) / 160);
      this.pinballPower = startPower * (1 - k);
      this.updatePinballPowerUI();
      if (k < 1) requestAnimationFrame(spring);
    };
    requestAnimationFrame(spring);
  },

  // 每一格畫面分成兩個小步驟計算（釘子變密後，避免彈珠速度快時直接穿過釘子）
  stepPinball() {
    this.updatePinballPhysics(0.5);
    this.updatePinballPhysics(0.5);
  },

  updatePinballPhysics(dt = 1) {
    const b = this.pinballBall;
    if (!b || !b.active) return;
    const { LEFT, LANE_WALL, RIGHT, TOP, ARCH_Y, SLOT_TOP, FLOOR } = this.PB;

    b.vy += 0.35 * dt;                 // 重力
    b.vx *= Math.pow(0.995, dt);       // 空氣阻力
    b.vx = Math.max(-12, Math.min(12, b.vx));
    b.vy = Math.max(b.x > LANE_WALL ? -26 : -18, Math.min(15, b.vy)); // 發射軌道內允許較高初速
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // 殘影
    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 16) b.trail.shift();

    // 1. 發射軌道與台面之間的隔板
    if (b.y > ARCH_Y) {
      if (b.x > LANE_WALL) {
        if (b.x < LANE_WALL + 5 + b.r) { b.x = LANE_WALL + 5 + b.r; b.vx = Math.abs(b.vx) * 0.7; }
        if (b.x > RIGHT - b.r) { b.x = RIGHT - b.r; b.vx = -Math.abs(b.vx) * 0.7; }

        // 彈珠彈回發射軌道
        if (b.vy > 0 && b.y > FLOOR - 40) {
          b.active = false;
          b.x = 390; b.y = FLOOR - 40; b.vx = 0; b.vy = 0; b.trail = [];
          this.showPinballResult(null);
          return;
        }
      } else if (b.x > LANE_WALL - b.r) {
        b.x = LANE_WALL - b.r;
        b.vx = -Math.abs(b.vx) * 0.75;
      }
    }

    // 2. 頂部圓弧把彈珠導向左邊台面
    if (b.y < ARCH_Y && b.x > LANE_WALL - 52) b.vx -= 0.55 * dt;

    // 3. 天花板
    if (b.y < TOP + b.r) {
      b.y = TOP + b.r;
      b.vy = Math.abs(b.vy) * 0.65;
      b.vx = -4 - Math.random() * 2;
    }

    // 3b. 上方兩個圓角：彈珠沿著弧線滑過，不會跑到框外
    const R = this.PB.CORNER;
    [[LEFT + R, TOP + R, -1], [RIGHT - R, TOP + R, 1]].forEach(([cx, cy, side]) => {
      const inCorner = side < 0 ? (b.x < cx && b.y < cy) : (b.x > cx && b.y < cy);
      if (!inCorner) return;
      const dx = b.x - cx;
      const dy = b.y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > R - b.r) {
        const nx = dx / dist;
        const ny = dy / dist;
        b.x = cx + nx * (R - b.r);
        b.y = cy + ny * (R - b.r);
        const dot = b.vx * nx + b.vy * ny;
        if (dot > 0) {
          b.vx -= 1.7 * dot * nx;
          b.vy -= 1.7 * dot * ny;
        }
      }
    });

    // 4. 左右外牆
    if (b.x < LEFT + b.r) { b.x = LEFT + b.r; b.vx = Math.abs(b.vx) * 0.75; }
    if (b.x > RIGHT - b.r) { b.x = RIGHT - b.r; b.vx = -Math.abs(b.vx) * 0.75; }

    // 5. 釘子碰撞
    (this.pinballPegs || []).forEach(p => {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < b.r + p.r) {
        const nx = dx / (dist || 1);
        const ny = dy / (dist || 1);
        b.x = p.x + nx * (b.r + p.r + 0.5);
        b.y = p.y + ny * (b.r + p.r + 0.5);
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) { // 只在朝釘子撞過去時反彈，避免在密集釘子間來回抖動
          b.vx = (b.vx - 1.7 * dot * nx) + (Math.random() - 0.5) * 1.1;
          b.vy = (b.vy - 1.7 * dot * ny) + 0.3;
          p.hitAnim = 14;
          const now = performance.now();
          if (!this._lastPegSound || now - this._lastPegSound > 55) { // 音效節流，避免連續碰撞時太吵
            this._lastPegSound = now;
            AudioEngine.playPinballBounce();
          }
        }
      }
    });

    // 5b. 保險：彈珠在台面上幾乎靜止太久（例如剛好停在釘子頂端），輕推一下
    if (b.y + b.r <= SLOT_TOP && b.x < LANE_WALL) {
      if (Math.abs(b.vx) + Math.abs(b.vy) < 0.6) {
        b.idle = (b.idle || 0) + 1;
        if (b.idle > 60) {
          b.vx = (b.x < (LEFT + LANE_WALL) / 2 ? 1 : -1) * (1.5 + Math.random() * 1.5);
          b.vy = -1.5;
          b.idle = 0;
        }
      } else {
        b.idle = 0;
      }
    }

    // 6. 進入獎項格：在格子裡左右碰隔柱、落到底部停下
    if (b.x < LANE_WALL && b.y + b.r > SLOT_TOP) {
      const slots = this.pinballSlots || [];
      if (b.slot === null) {
        const idx = slots.findIndex(s => b.x >= s.x && b.x < s.x + s.width);
        b.slot = idx >= 0 ? idx : (b.x < LEFT + 1 ? 0 : slots.length - 1);
      }
      const s = slots[b.slot];
      const minX = s.x + 1.6 + b.r;
      const maxX = s.x + s.width - 1.6 - b.r;
      if (b.x < minX) { b.x = minX; b.vx = Math.abs(b.vx) * 0.5; }
      if (b.x > maxX) { b.x = maxX; b.vx = -Math.abs(b.vx) * 0.5; }

      if (b.y > FLOOR - b.r) {
        b.y = FLOOR - b.r;
        if (Math.abs(b.vy) > 1.6) {
          b.vy = -Math.abs(b.vy) * 0.32;
          b.vx *= 0.6;
          AudioEngine.playPinballBounce();
        } else {
          b.vy = 0;
          b.vx = 0;
          b.active = false;
          s.highlight = 90;
          this.showPinballResult(s);
        }
      }
    }
  },

  showPinballResult(slot) {
    const box = document.getElementById('pinballResult');
    if (!box) return;
    if (!slot) {
      box.innerHTML = `<div class="pinball-result-title">再試一次</div><div class="pinball-result-sub">彈珠彈回發射軌道了，再發射一次吧！</div>`;
    } else {
      const idx = this.pinballSlots.indexOf(slot) + 1;
      box.innerHTML = `
        <div class="pinball-result-tag" style="background:${slot.color}">第 ${idx} 格</div>
        <div class="pinball-result-title">${slot.prize}</div>
        <button type="button" class="btn btn-sm btn-primary" onclick="GamesModule.hidePinballResult()">再玩一次</button>`;
      AudioEngine.playFanfare();
      if (typeof confetti === 'function') {
        confetti({ particleCount: 70, spread: 70, origin: { y: 0.65 } });
      }
    }
    box.classList.remove('hidden');
    box.dataset.kind = slot ? 'win' : 'miss';
    if (!slot) setTimeout(() => this.hidePinballResult(), 1800);
  },

  hidePinballResult() {
    document.getElementById('pinballResult')?.classList.add('hidden');
  },

  drawWoodenPinball(ctx) {
    if (!ctx) return;
    const { W, H, LANE_WALL, FLOOR, SLOT_TOP } = this.PB;

    // 1. 靜態台面
    ctx.clearRect(0, 0, W, H);
    if (this.pinballStatic) ctx.drawImage(this.pinballStatic, 0, 0, W, H);

    // 2. 中獎格閃爍
    (this.pinballSlots || []).forEach(s => {
      if (s.highlight > 0) {
        const alpha = 0.25 + 0.25 * Math.sin(s.highlight / 4);
        ctx.fillStyle = `rgba(255, 244, 200, ${alpha})`;
        this.pinballRoundRect(ctx, s.x + 2, SLOT_TOP + 6, s.width - 4, FLOOR - SLOT_TOP - 6, 6);
        ctx.fill();
        s.highlight--;
      }
    });

    // 3. 黃銅釘
    (this.pinballPegs || []).forEach(p => {
      if (p.hitAnim > 0) {
        const glow = ctx.createRadialGradient(p.x, p.y, p.r, p.x, p.y, p.r + 10);
        glow.addColorStop(0, `rgba(255, 236, 150, ${p.hitAnim / 16})`);
        glow.addColorStop(1, 'rgba(255, 236, 150, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + 10, 0, Math.PI * 2);
        ctx.fill();
        p.hitAnim--;
      }
      ctx.beginPath();
      ctx.arc(p.x + 1.4, p.y + 2, p.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(60, 30, 10, 0.3)';
      ctx.fill();
      const grad = ctx.createRadialGradient(p.x - 1.8, p.y - 1.8, 0.5, p.x, p.y, p.r);
      grad.addColorStop(0, '#fff6c8');
      grad.addColorStop(0.45, '#e8c55a');
      grad.addColorStop(1, '#8f6a1c');
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    });

    // 4. 發射拉桿（彈簧隨力道壓縮）
    const laneX = (LANE_WALL + 5 + this.PB.RIGHT) / 2;
    const compress = (this.pinballPower || 0) / 100;
    const springTop = FLOOR - 31 + compress * 16;
    ctx.save();
    ctx.strokeStyle = '#b9bec7';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const coils = 6;
    for (let i = 0; i <= coils * 2; i++) {
      const y = springTop + 6 + (i / (coils * 2)) * (FLOOR - springTop - 6);
      const x = laneX + (i % 2 === 0 ? -7 : 7);
      if (i === 0) ctx.moveTo(laneX, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = '#7b4321';
    this.pinballRoundRect(ctx, laneX - 11, springTop, 22, 7, 3);
    ctx.fill();
    ctx.restore();

    // 5. 鋼珠（含殘影）
    const b = this.pinballBall;
    if (b) {
      if (b.active) {
        b.trail.forEach((pt, i) => {
          const a = (i + 1) / b.trail.length;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, b.r * (0.4 + a * 0.5), 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 255, 255, ${a * 0.18})`;
          ctx.fill();
        });
      }
      ctx.beginPath();
      ctx.arc(b.x + 2, b.y + 3, b.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(40, 20, 5, 0.35)';
      ctx.fill();

      const ballGrad = ctx.createRadialGradient(b.x - 3, b.y - 3.5, 0.5, b.x, b.y, b.r);
      ballGrad.addColorStop(0, '#ffffff');
      ballGrad.addColorStop(0.35, '#e9edf2');
      ballGrad.addColorStop(0.75, '#9aa4b1');
      ballGrad.addColorStop(1, '#5b6572');
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = ballGrad;
      ctx.fill();
      // 反射出的木頭色
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = 'rgba(214, 160, 96, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // 6. 玻璃反光
    const glass = ctx.createLinearGradient(0, 0, W * 0.7, H * 0.5);
    glass.addColorStop(0, 'rgba(255,255,255,0.10)');
    glass.addColorStop(0.45, 'rgba(255,255,255,0.03)');
    glass.addColorStop(0.46, 'rgba(255,255,255,0)');
    ctx.fillStyle = glass;
    ctx.fillRect(0, 0, W, H);
  },

  // -------------------------------------------------------------
  // 3. ✨ 幸運刮刮樂 (Lucky Scratch)
  // -------------------------------------------------------------

  renderScratchGame() {
    const randomPrize = this.prizesPool[Math.floor(Math.random() * this.prizesPool.length)];
    this.scratchState.prize = randomPrize;

    return `
      <div class="card" style="padding: 18px; background: var(--bg-card); border-radius: 12px; border: 1px solid var(--border-color); display: flex; flex-direction: column; align-items: center;">
        <div style="width: 100%; display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
          <span style="font-size: 1.1rem; font-weight: bold; color: var(--color-espresso);">
            幸運刮刮樂
          </span>
          <button class="btn btn-sm btn-outline" onclick="GamesModule.switchSubGame('scratch')">
            換一張全新刮刮樂
          </button>
        </div>

        <div style="position: relative; width: 340px; height: 180px; border-radius: 14px; overflow: hidden; box-shadow: 0 8px 24px rgba(0,0,0,0.2); border: 4px solid #f59e0b;">
          <!-- 底層獎項 -->
          <div class="scratch-prize-underlay">
            <div style="font-size: 0.9rem; color: var(--color-amber); font-weight: bold;">恭喜刮出大獎！</div>
            <div style="font-size: 1.5rem; font-weight: bold; color: var(--color-terracotta); margin-top: 6px; text-align: center;">
              ${this.scratchState.prize}
            </div>
          </div>

          <!-- 頂層可刮除銀色 Canvas -->
          <canvas id="scratchCanvas" width="340" height="180" style="position: absolute; inset: 0; cursor: crosshair;"></canvas>
        </div>

        <div style="margin-top: 18px; display: flex; gap: 10px;">
          <button class="btn btn-primary" onclick="GamesModule.revealScratchCard()">
            一鍵揭曉開獎 (Enter / 空白鍵)
          </button>
        </div>
      </div>
    `;
  },

  initScratchCanvas() {
    const canvas = document.getElementById('scratchCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    // 繪製銀色刮刮塗層
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, 0, 340, 180);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('滑鼠塗抹刮開塗層 ✨', 170, 95);

    let isDrawing = false;

    const scratch = (x, y) => {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(x, y, 22, 0, Math.PI * 2);
      ctx.fill();
      AudioEngine.playScratchSound();
    };

    canvas.onmousedown = (e) => { isDrawing = true; scratch(e.offsetX, e.offsetY); };
    canvas.onmousemove = (e) => { if (isDrawing) scratch(e.offsetX, e.offsetY); };
    window.onmouseup = () => { isDrawing = false; };

    canvas.ontouchstart = (e) => {
      const rect = canvas.getBoundingClientRect();
      scratch(e.touches[0].clientX - rect.left, e.touches[0].clientY - rect.top);
    };
    canvas.ontouchmove = (e) => {
      const rect = canvas.getBoundingClientRect();
      scratch(e.touches[0].clientX - rect.left, e.touches[0].clientY - rect.top);
    };
  },

  revealScratchCard() {
    const canvas = document.getElementById('scratchCanvas');
    if (canvas) {
      canvas.style.display = 'none';
      AudioEngine.playPokeSound();
    }
  },

  // -------------------------------------------------------------
  // 自訂獎品卡池 Modal
  // -------------------------------------------------------------
  showEditPrizesModal() {
    const modalBody = document.getElementById('modalBody');
    const modalTitle = document.getElementById('modalTitle');
    const backdrop = document.getElementById('modalBackdrop');
    const confirmBtn = document.getElementById('modalConfirmBtn');
    const cancelBtn = document.getElementById('modalCancelBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    if (!backdrop || !modalBody) return;

    modalTitle.textContent = `自訂遊戲獎懲卡池`;

    modalBody.innerHTML = `
      <div style="display: flex; flex-direction: column; gap: 12px; font-size: 0.95rem;">
        <div style="font-size: 0.85rem; color: var(--text-muted);">
          每行輸入一個獎勵或任務項目，戳戳樂、彈珠台與刮刮樂將隨機抽選這些項目：
        </div>
        <textarea id="prizesPoolTextarea" class="form-control" rows="8" style="width: 100%; font-family: monospace;">${this.prizesPool.join('\n')}</textarea>
      </div>
    `;

    backdrop.classList.remove('hidden');
    confirmBtn.textContent = '儲存卡池並重洗';
    confirmBtn.className = 'btn btn-primary';

    const closeModal = () => { backdrop.classList.add('hidden'); };
    closeBtn.onclick = closeModal;
    cancelBtn.onclick = closeModal;

    confirmBtn.onclick = () => {
      const text = document.getElementById('prizesPoolTextarea')?.value || '';
      const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      if (lines.length === 0) return alert('卡池至少需要一個項目！');

      this.prizesPool = lines;
      this.generatePokeGrid();
      this.saveState();
      closeModal();
      this.render();
      App.toast('獎懲卡池已更新並重新洗牌。');
    };
  }
};
