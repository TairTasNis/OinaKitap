/**
 * OinaKitap Sound Engine (Web Audio API + real CC0 recorded book/page-flip .ogg assets).
 * Works identically in browsers (`npm run web`) and Tauri desktop `.exe`.
 * Respects the volume slider in Settings (`oinakitap_volume`).
 */

const FLIP_URLS = [
  "./assets/sfx/bookFlip1.ogg",
  "./assets/sfx/bookFlip2.ogg",
  "./assets/sfx/bookFlip3.ogg",
];
const BOOK_OPEN_URL = "./assets/sfx/bookOpen.ogg";

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.volume = this._loadSavedVolume();
    this.flipBuffers = [];
    this.openBuffer = null;
    this._loadingStarted = false;
    this._noiseBuffer = null;
  }

  _loadSavedVolume() {
    try {
      const saved = localStorage.getItem("oinakitap_volume");
      if (saved !== null) {
        const v = Number(saved);
        if (Number.isFinite(v)) return Math.max(0, Math.min(1, v / 100));
      }
    } catch {
      // ignore
    }
    return 0.8;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    if (!this._loadingStarted) {
      this._loadingStarted = true;
      this._preloadSamples();
    }
    return this.ctx;
  }

  _getNoiseBuffer(ctx) {
    if (this._noiseBuffer && this._noiseBuffer.sampleRate === ctx.sampleRate) {
      return this._noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.8);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this._noiseBuffer = buf;
    return buf;
  }

  async _preloadSamples() {
    const ctx = this.ctx;
    if (!ctx) return;

    const loadOne = async (url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        return await ctx.decodeAudioData(arr);
      } catch {
        return null;
      }
    };

    const [openBuf, ...flips] = await Promise.all([
      loadOne(BOOK_OPEN_URL),
      ...FLIP_URLS.map(loadOne),
    ]);
    if (openBuf) this.openBuffer = openBuf;
    this.flipBuffers = flips.filter(Boolean);
  }

  unlock() {
    this._ensureContext();
  }

  setVolume(pct) {
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    this.volume = clamped / 100;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  _playBuffer(buf, gainVal = 0.85, rate = 1.0) {
    const ctx = this._ensureContext();
    if (!ctx || !buf || this.volume <= 0.001) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gainVal;
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
    return true;
  }

  _tone(freq, startOffset, dur, { type = "triangle", gain = 0.18, endFreq = null, attack = 0.008 } = {}) {
    const ctx = this._ensureContext();
    if (!ctx || this.volume <= 0.001) return;
    const t0 = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _filteredNoise(startOffset, dur, { filterType = "bandpass", freqStart = 1400, freqEnd = 2400, q = 1.4, gain = 0.16 } = {}) {
    const ctx = this._ensureContext();
    if (!ctx || this.volume <= 0.001) return;
    const t0 = ctx.currentTime + startOffset;
    const src = ctx.createBufferSource();
    src.buffer = this._getNoiseBuffer(ctx);
    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(freqStart, t0);
    flt.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), t0 + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + Math.min(0.04, dur * 0.28));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(this.masterGain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  // ---- Game Sound Effects ----

  /** Открытие 3D-книги (реальная запись CC0 bookOpen.ogg) */
  playBookOpen() {
    if (this.openBuffer) {
      this._playBuffer(this.openBuffer, 0.85, 0.96 + Math.random() * 0.08);
      return;
    }
    this._filteredNoise(0, 0.28, { freqStart: 900, freqEnd: 1800, q: 1.0, gain: 0.20 });
    this._tone(130, 0.02, 0.12, { type: "sine", gain: 0.14, endFreq: 75 });
  }

  /** Перелистывание страницы (3 реальные записи CC0 bookFlip1-3.ogg + фолбэк) */
  playPageFlip() {
    if (this.flipBuffers.length > 0) {
      const buf = this.flipBuffers[Math.floor(Math.random() * this.flipBuffers.length)];
      this._playBuffer(buf, 0.90, 0.95 + Math.random() * 0.10);
      return;
    }
    this._filteredNoise(0, 0.26, { freqStart: 1200, freqEnd: 2900, q: 1.2, gain: 0.22 });
    this._filteredNoise(0.11, 0.14, { freqStart: 2200, freqEnd: 900, q: 1.4, gain: 0.14 });
  }

  /** Отсчёт при старте игры: 3, 2, 1 */
  playCountdownTick(num) {
    const freqs = { 3: 392.0, 2: 440.0, 1: 523.25 };
    const f = freqs[num] || 440.0;
    this._tone(f, 0, 0.20, { type: "triangle", gain: 0.22 });
    this._tone(f * 2, 0, 0.10, { type: "sine", gain: 0.07 });
  }

  /** Момент появления факта после «1» */
  playCountdownGo() {
    this._tone(523.25, 0, 0.26, { type: "triangle", gain: 0.20 });
    this._tone(659.25, 0.06, 0.30, { type: "triangle", gain: 0.20 });
    this._tone(783.99, 0.12, 0.38, { type: "sine", gain: 0.16 });
  }

  /** Выбор варианта ответа A / B / C / D (штрих карандаша + мягкий клик) */
  playOptionSelect() {
    this._filteredNoise(0, 0.075, { freqStart: 2400, freqEnd: 3800, q: 2.2, gain: 0.14 });
    this._tone(540, 0, 0.07, { type: "triangle", gain: 0.15, endFreq: 720, attack: 0.004 });
  }

  /** Лёгкий клик интерфейса */
  playUiClick() {
    this._tone(480, 0, 0.055, { type: "triangle", gain: 0.10, endFreq: 340, attack: 0.003 });
  }

  /** Достать / убрать бумажную шпаргалку из кармана */
  playCheatOpen() {
    this._filteredNoise(0, 0.18, { freqStart: 1900, freqEnd: 4200, q: 1.6, gain: 0.20 });
    this._filteredNoise(0.08, 0.14, { freqStart: 3200, freqEnd: 1700, q: 1.8, gain: 0.14 });
  }

  playCheatClose() {
    this._filteredNoise(0, 0.14, { freqStart: 2800, freqEnd: 1100, q: 1.5, gain: 0.15 });
  }

  /** Спалил игрока на списывании (бонус ×2 очки!) */
  playCatchSuccess() {
    this._tone(587.33, 0, 0.14, { type: "triangle", gain: 0.22 });
    this._tone(880.0, 0.08, 0.18, { type: "triangle", gain: 0.24 });
    this._tone(1174.66, 0.16, 0.34, { type: "sine", gain: 0.20 });
  }

  /** Ложная тревога при попытке спалить (-20 очков) */
  playFalseAlarm() {
    this._tone(210, 0, 0.15, { type: "sawtooth", gain: 0.13, endFreq: 175 });
    this._tone(165, 0.14, 0.24, { type: "sawtooth", gain: 0.14, endFreq: 120 });
  }

  /** Показ мелового графика результатов вопроса */
  playRevealChart() {
    this._filteredNoise(0, 0.22, { freqStart: 2600, freqEnd: 1800, q: 2.5, gain: 0.14 });
    this._tone(440, 0.05, 0.24, { type: "sine", gain: 0.12 });
    this._tone(554.37, 0.12, 0.28, { type: "sine", gain: 0.12 });
  }

  /** Правильный / неправильный ответ при раскрытии */
  playCorrectAnswer() {
    this._tone(523.25, 0.04, 0.18, { type: "triangle", gain: 0.18 });
    this._tone(659.25, 0.12, 0.20, { type: "triangle", gain: 0.19 });
    this._tone(783.99, 0.20, 0.34, { type: "sine", gain: 0.20 });
  }

  playWrongAnswer() {
    this._tone(330, 0.04, 0.18, { type: "triangle", gain: 0.15, endFreq: 290 });
    this._tone(261.63, 0.18, 0.30, { type: "triangle", gain: 0.15, endFreq: 220 });
  }

  /** Окончание раунда / теста (школьный звонок + финальный аккорд) */
  playRoundEnd() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone(f, i * 0.09, 0.45, { type: "triangle", gain: 0.18 });
      this._tone(f * 2, i * 0.09, 0.25, { type: "sine", gain: 0.06 });
    });
  }
}

export const sound = new SoundEngine();

// Автоматически разблокируем AudioContext при первом клике/нажатии клавиши
const unlockOnce = () => {
  sound.unlock();
  window.removeEventListener("pointerdown", unlockOnce, true);
  window.removeEventListener("keydown", unlockOnce, true);
};
window.addEventListener("pointerdown", unlockOnce, true);
window.addEventListener("keydown", unlockOnce, true);
