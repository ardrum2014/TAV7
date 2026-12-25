/**
 * Web Audio API 溫和舒壓音效引擎 (無需外連音效檔，支援夜市遊戲與午休白噪音/甦醒鬧鐘)
 */
const AudioEngine = {
  ctx: null,
  muted: false,
  whiteNoiseNode: null,
  whiteNoiseGain: null,

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
  },

  // 播放頻率音符
  playNote(freq, type = 'sine', duration = 0.3, startOffset = 0, volume = 0.15) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.value = freq;

    const now = this.ctx.currentTime + startOffset;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
  },

  // 計時器結束提醒 (舒緩雙音)
  playChime() {
    this.playNote(523.25, 'sine', 0.5, 0);     // C5
    this.playNote(659.25, 'sine', 0.5, 0.15);  // E5
    this.playNote(783.99, 'sine', 0.8, 0.3);   // G5
    this.playNote(1046.50, 'sine', 1.2, 0.45); // C6
  },

  // 輪盤旋轉喀嗒聲
  playTick() {
    this.playNote(300, 'triangle', 0.05, 0, 0.1);
  },

  // 抽中慶祝音效
  playFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.50];
    notes.forEach((freq, idx) => {
      this.playNote(freq, 'sine', 0.4, idx * 0.1, 0.2);
    });
  },

  // 加分獎勵音效果
  playPointSound() {
    this.playNote(587.33, 'sine', 0.2, 0);    // D5
    this.playNote(880.00, 'sine', 0.4, 0.1);  // A5
  },

  // 🏮 戳戳樂破紙音效
  // 戳破紙張的撕裂聲：一小段經過濾波的雜訊，快速衰減
  playPaperTear() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const ctx = this.ctx;
    const duration = 0.22;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      // 不規則的顆粒感，像紙纖維一條條斷開
      data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.35 ? 1 : 0.25);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(2600, ctx.currentTime);
    band.frequency.exponentialRampToValueAtTime(900, ctx.currentTime + duration);
    band.Q.value = 0.9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    src.connect(band).connect(gain).connect(ctx.destination);
    src.start();
    src.stop(ctx.currentTime + duration);
  },

  playPokeSound() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    // 1. 低頻打擊感
    this.playNote(120, 'triangle', 0.15, 0, 0.3);
    this.playNote(220, 'sine', 0.2, 0.02, 0.25);
    
    // 2. 開獎驚喜短音
    setTimeout(() => {
      this.playNote(784, 'sine', 0.2, 0, 0.2);
      this.playNote(1046, 'sine', 0.35, 0.08, 0.25);
    }, 80);
  },

  // 🕹️ 復古彈珠台碰撞音效 (金屬釘碰撞叮噹聲)
  playPinballBounce() {
    const freqs = [880, 987, 1046, 1174, 1318, 1567, 1760];
    const randFreq = freqs[Math.floor(Math.random() * freqs.length)];
    this.playNote(randFreq, 'sine', 0.1, 0, 0.12);
  },

  // 🕹️ 彈簧拉桿發射音效
  playPinballLaunch() {
    this.playNote(150, 'sawtooth', 0.25, 0, 0.2);
    this.playNote(350, 'triangle', 0.2, 0.1, 0.25);
    this.playNote(700, 'sine', 0.3, 0.2, 0.2);
  },

  // ✨ 刮刮樂刮除音效
  playScratchSound() {
    this.playNote(400 + Math.random() * 300, 'triangle', 0.04, 0, 0.05);
  },

  // 🔔 午休結束甦醒鬧鐘 (柔和晨鳥鳴笛 / 優雅鐘聲)
  playGentleWakeup() {
    if (this.muted) return;
    const arpeggio = [523.25, 659.25, 783.99, 1046.50, 1318.51, 1567.98];
    arpeggio.forEach((freq, idx) => {
      this.playNote(freq, 'sine', 0.8, idx * 0.2, 0.18);
    });
    setTimeout(() => {
      [1046.50, 1318.51, 1567.98, 2093.00].forEach((freq, idx) => {
        this.playNote(freq, 'sine', 1.2, idx * 0.25, 0.15);
      });
    }, 1500);
  },

  // 🌿 專注舒眠白噪音 (粉紅噪音模擬細雨與微風)
  startWhiteNoise(volume = 0.05) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.stopWhiteNoise();

    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;

    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      output[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      output[i] *= 0.11;
      b6 = white * 0.115926;
    }

    const whiteNoise = this.ctx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;
    whiteNoise.loop = true;

    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(volume, this.ctx.currentTime);
    this.whiteNoiseVolume = volume;

    whiteNoise.connect(gainNode);
    gainNode.connect(this.ctx.destination);
    whiteNoise.start(0);

    this.whiteNoiseNode = whiteNoise;
    this.whiteNoiseGain = gainNode;
  },

  // 靜音切換（上方工具列與計時膠囊的喇叭按鈕共用）
  toggleMute() {
    this.muted = !this.muted;

    // 午休白噪音正在播放時，靜音只把音量調成 0，取消靜音再恢復，不中斷播放狀態
    if (this.whiteNoiseGain && this.ctx) {
      const target = this.muted ? 0 : (this.whiteNoiseVolume || 0.05);
      this.whiteNoiseGain.gain.setValueAtTime(target, this.ctx.currentTime);
    }

    const iconClass = this.muted ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high';
    document.querySelectorAll('[onclick="AudioEngine.toggleMute()"] i').forEach(icon => {
      icon.className = iconClass;
    });
    return this.muted;
  },

  stopWhiteNoise() {
    if (this.whiteNoiseNode) {
      try {
        this.whiteNoiseNode.stop();
        this.whiteNoiseNode.disconnect();
      } catch (e) {}
      this.whiteNoiseNode = null;
      this.whiteNoiseGain = null;
    }
  }
};
