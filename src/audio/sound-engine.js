/**
 * OinaKitap Sound Engine (Web Audio API + real CC0 recorded .ogg / .wav SFX).
 * Works identically in browsers (`npm run web`) and Tauri desktop `.exe`.
 * Respects the volume slider in Settings (`oinakitap_volume`).
 */

const SAMPLE_URLS = {
  bookOpen: "./assets/sfx/bookOpen.ogg",
  bookFlip1: "./assets/sfx/bookFlip1.ogg",
  bookFlip2: "./assets/sfx/bookFlip2.ogg",
  bookFlip3: "./assets/sfx/bookFlip3.ogg",
  click1: "./assets/sfx/click_001.wav",
  click3: "./assets/sfx/click_003.wav",
  back: "./assets/sfx/back_001.wav",
  toggle: "./assets/sfx/toggle_001.wav",
  select1: "./assets/sfx/select_001.wav",
  select2: "./assets/sfx/select_002.wav",
  confirm1: "./assets/sfx/confirmation_001.wav",
  confirm2: "./assets/sfx/confirmation_002.wav",
  error1: "./assets/sfx/error_005.wav",
  error2: "./assets/sfx/error_008.wav",
  tick: "./assets/sfx/tick_001.wav",
  bong: "./assets/sfx/bong_001.wav",
  slam: "./assets/sfx/drop_003.wav",
  pluck1: "./assets/sfx/pluck_001.wav",
  pluck2: "./assets/sfx/pluck_002.wav",
  scratch1: "./assets/sfx/scratch_001.wav",
  scratch4: "./assets/sfx/scratch_004.wav",
  question: "./assets/sfx/question_002.wav",
  maximize: "./assets/sfx/maximize_006.wav",
  minimize: "./assets/sfx/minimize_006.wav",
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.volume = this._loadSavedVolume();
    this.buffers = {};
    this._loadingStarted = false;
    this._noiseBuffer = null;
    this._volumeListeners = new Set();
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

  getContext() {
    return this._ensureContext();
  }

  getMasterGain() {
    this._ensureContext();
    return this.masterGain;
  }

  onVolumeChange(fn) {
    this._volumeListeners.add(fn);
    return () => this._volumeListeners.delete(fn);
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

    const loadOne = async (key, url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        this.buffers[key] = await ctx.decodeAudioData(arr);
      } catch {
        // graceful fallback
      }
    };

    await Promise.all(Object.entries(SAMPLE_URLS).map(([k, u]) => loadOne(k, u)));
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
    for (const fn of this._volumeListeners) {
      try { fn(this.volume); } catch {}
    }
  }

  _playSample(key, gainVal = 0.72, rate = 1.0, delay = 0) {
    const ctx = this._ensureContext();
    const buf = this.buffers[key];
    if (!ctx || !buf || this.volume <= 0.001) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gainVal;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(ctx.currentTime + delay);
    return true;
  }

  _playRandom(keys, gainVal = 0.72, rateMin = 0.96, rateMax = 1.04) {
    const available = keys.filter((k) => this.buffers[k]);
    if (!available.length) return false;
    const key = available[Math.floor(Math.random() * available.length)];
    const rate = rateMin + Math.random() * (rateMax - rateMin);
    return this._playSample(key, gainVal, rate);
  }

  _tone(freq, startOffset, dur, { type = "triangle", gain = 0.16, endFreq = null, attack = 0.008 } = {}) {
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

  _filteredNoise(startOffset, dur, { filterType = "bandpass", freqStart = 1400, freqEnd = 2400, q = 1.4, gain = 0.15 } = {}) {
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

  // ---- Tactile UI & Book Sound Effects ----

  /** Открытие 3D-книги */
  playBookOpen() {
    if (this._playSample("bookOpen", 0.85, 0.96 + Math.random() * 0.08)) return;
    this._filteredNoise(0, 0.28, { freqStart: 900, freqEnd: 1800, q: 1.0, gain: 0.20 });
  }

  /** Перелистывание страницы */
  playPageFlip() {
    if (this._playRandom(["bookFlip1", "bookFlip2", "bookFlip3"], 0.88, 0.95, 1.05)) return;
    this._filteredNoise(0, 0.26, { freqStart: 1200, freqEnd: 2900, q: 1.2, gain: 0.20 });
  }

  /** Приятный тактильный клик кнопки (Kenney CC0 click_001/003) */
  playUiClick() {
    if (this._playRandom(["click1", "click3"], 0.42, 0.96, 1.06)) return;
    this._tone(480, 0, 0.05, { type: "triangle", gain: 0.08, endFreq: 340, attack: 0.003 });
  }

  /** Клик «Назад / Закрыть» */
  playUiBack() {
    if (this._playSample("back", 0.46, 0.98 + Math.random() * 0.06)) return;
    this.playUiClick();
  }

  /** Переключатель / чекбокс */
  playUiToggle() {
    if (this._playSample("toggle", 0.48, 0.96 + Math.random() * 0.08)) return;
    this.playUiClick();
  }

  /** Выбор варианта ответа A / B / C / D или голосование */
  playOptionSelect() {
    if (this._playRandom(["select1", "select2"], 0.56, 0.96, 1.05)) {
      this._playSample("scratch1", 0.16, 1.15);
      return;
    }
    this._tone(540, 0, 0.07, { type: "triangle", gain: 0.14, endFreq: 720, attack: 0.004 });
  }

  /** Отсчёт 3, 2, 1 */
  playCountdownTick(num) {
    const rate = num === 3 ? 0.90 : num === 2 ? 1.0 : 1.14;
    if (this._playSample("tick", 0.65, rate)) {
      this._playSample("pluck1", 0.36, rate);
      return;
    }
    const freqs = { 3: 392.0, 2: 440.0, 1: 523.25 };
    this._tone(freqs[num] || 440, 0, 0.18, { type: "triangle", gain: 0.18 });
  }

  /** Старт раунда (звонкий школьный колокольчик / гонг) */
  playCountdownGo() {
    if (this._playSample("bong", 0.58, 1.15)) {
      this._playSample("confirm1", 0.50, 1.04, 0.05);
      return;
    }
    this._tone(523.25, 0, 0.24, { type: "triangle", gain: 0.18 });
    this._tone(783.99, 0.08, 0.34, { type: "sine", gain: 0.16 });
  }

  /** Достать / убрать бумажную шпаргалку из кармана */
  playCheatOpen() {
    if (this._playSample("maximize", 0.42, 1.12)) {
      this._playSample("scratch1", 0.30, 1.05, 0.04);
      return;
    }
    this._filteredNoise(0, 0.18, { freqStart: 1900, freqEnd: 4200, q: 1.6, gain: 0.18 });
  }

  playCheatClose() {
    if (this._playSample("minimize", 0.38, 1.08)) return;
    this._filteredNoise(0, 0.14, { freqStart: 2800, freqEnd: 1100, q: 1.5, gain: 0.14 });
  }

  /** Спалил игрока на списывании (бонус ×2 / ×4!) */
  playCatchSuccess() {
    if (this._playSample("confirm2", 0.72, 1.06)) {
      this._playSample("pluck2", 0.48, 1.24, 0.07);
      return;
    }
    this._tone(587.33, 0, 0.14, { type: "triangle", gain: 0.20 });
    this._tone(880.0, 0.08, 0.22, { type: "triangle", gain: 0.22 });
  }

  /** Ложная тревога / ошибка */
  playFalseAlarm() {
    if (this._playSample("error1", 0.58, 0.96)) return;
    this._tone(210, 0, 0.16, { type: "sawtooth", gain: 0.12, endFreq: 145 });
  }

  /** Показ мелового графика результатов вопроса */
  playRevealChart() {
    if (this._playSample("question", 0.56, 1.02)) {
      this._playSample("scratch4", 0.28, 1.0);
      return;
    }
    this._tone(440, 0.05, 0.24, { type: "sine", gain: 0.12 });
  }

  /** Правильный / неправильный ответ */
  playCorrectAnswer() {
    if (this._playSample("confirm1", 0.66, 1.02)) return;
    this._tone(523.25, 0.04, 0.18, { type: "triangle", gain: 0.18 });
    this._tone(783.99, 0.16, 0.30, { type: "sine", gain: 0.18 });
  }

  playWrongAnswer() {
    if (this._playSample("error2", 0.54, 0.94)) return;
    this._tone(310, 0.04, 0.22, { type: "triangle", gain: 0.14, endFreq: 220 });
  }

  /** Окончание раунда / фанфара победы */
  playRoundEnd() {
    this._playSample("confirm2", 0.62, 1.0);
    this._playSample("bong", 0.45, 1.25, 0.12);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone(f, i * 0.08, 0.42, { type: "triangle", gain: 0.11 });
    });
  }

  // ---- Jackbox «Замазано» Expressive SFX ----

  /** Карточка ответа с грохотом вылетает на меловую доску */
  playCardSlam(index = 0) {
    const pitch = 0.92 + Math.min(index, 6) * 0.045;
    if (this._playSample("slam", 0.68, pitch)) {
      this._playSample("scratch1", 0.22, 1.1, 0.02);
      return;
    }
    this._tone(160 + index * 20, 0, 0.12, { type: "triangle", gain: 0.2, endFreq: 75 });
  }

  /** Игрок сдал ответ / голова приклеилась штампом на голос */
  playVoteStamp(pitchBoost = 0) {
    const rate = 0.98 + Math.min(pitchBoost, 6) * 0.07;
    if (this._playSample("pluck2", 0.64, rate)) return;
    this._tone(520 + pitchBoost * 55, 0, 0.10, { type: "triangle", gain: 0.16 });
  }

  /** Шуршание мела / стирание тряпкой с доски */
  playChalkWipe() {
    if (this._playSample("scratch4", 0.66, 0.95)) {
      this._playSample("scratch1", 0.42, 1.15, 0.14);
      return;
    }
    this._filteredNoise(0, 0.34, { freqStart: 2200, freqEnd: 1100, q: 1.8, gain: 0.20 });
  }

  /** Барабанная дробь перед раскрытием настоящего слова */
  playDrumroll(durationSec = 1.2) {
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * durationSec;
      const rate = 0.85 + (i / steps) * 0.45;
      const g = 0.22 + (i / steps) * 0.32;
      if (!this._playSample("tick", g, rate, t)) {
        this._tone(240 + i * 28, t, 0.06, { type: "triangle", gain: 0.12 });
      }
    }
  }

  /** Фанфара при раскрытии правды и награждении лучшего ответа */
  playTruthFanfare() {
    this._playSample("bong", 0.56, 1.05);
    this._playSample("confirm2", 0.72, 1.04, 0.08);
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this._tone(f, 0.05 + i * 0.065, 0.48, { type: "triangle", gain: 0.12 });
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
