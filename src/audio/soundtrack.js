/**
 * OinaKitap Cozy School Soundtrack Engine (Web Audio API).
 * Generates warm, non-fatiguing acoustic/lofi/game-show background music for:
 *  - 'menu'     : Cozy classroom lo-fi Rhodes chords (~78 BPM)
 *  - 'reading'  : Focused bright study marimba & pizzicato (~96 BPM)
 *  - 'quiz'     : Bouncy classroom game-show groove (~114 BPM)
 *  - 'redacted' : Cheeky Jackbox Party funky classroom groove (~118 BPM)
 *
 * Supports independent Music Volume (`oinakitap_music_volume`), master volume,
 * smooth fade transitions, and automatic volume ducking when the Host speaks!
 */

import { sound } from "./sound-engine.js";

// MIDI note -> frequency
function mtof(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const MOODS = {
  menu: {
    bpm: 78,
    bars: [
      { bass: 41, chord: [53, 57, 60, 64], melody: [69, null, 67, null, 64, null, 60, null] }, // Fmaj7
      { bass: 38, chord: [50, 53, 57, 60], melody: [65, null, 64, null, 60, null, 57, null] }, // Dm7
      { bass: 43, chord: [55, 58, 62, 65], melody: [67, null, 65, null, 62, null, 65, null] }, // Gm7
      { bass: 48, chord: [52, 55, 58, 62], melody: [64, null, 67, null, 65, null, 64, null] }, // C9
    ],
    leadWave: "sine",
    percLevel: 0.04,
    chordGain: 0.045,
    melGain: 0.042,
    bassGain: 0.065,
  },
  reading: {
    bpm: 96,
    bars: [
      { bass: 48, chord: [60, 64, 67, 71], melody: [72, 76, 79, 76, 74, 72, 71, 67] }, // Cmaj7
      { bass: 45, chord: [57, 60, 64, 67], melody: [69, 72, 76, 72, 71, 69, 67, 64] }, // Am7
      { bass: 41, chord: [53, 57, 60, 64], melody: [65, 69, 72, 76, 74, 72, 69, 65] }, // Fmaj7
      { bass: 43, chord: [55, 59, 62, 67], melody: [67, 71, 74, 71, 72, 71, 67, 62] }, // G6
    ],
    leadWave: "triangle",
    percLevel: 0.055,
    chordGain: 0.040,
    melGain: 0.052,
    bassGain: 0.068,
  },
  quiz: {
    bpm: 114,
    bars: [
      { bass: 43, chord: [55, 59, 62, 67], melody: [71, null, 74, 71, 76, null, 74, 71] }, // G
      { bass: 40, chord: [52, 55, 59, 64], melody: [71, null, 67, 71, 74, null, 71, 67] }, // Em
      { bass: 48, chord: [55, 60, 64, 67], melody: [72, null, 76, 72, 79, null, 76, 74] }, // C
      { bass: 50, chord: [54, 57, 60, 66], melody: [74, null, 72, 69, 71, null, 69, 66] }, // D7
    ],
    leadWave: "triangle",
    percLevel: 0.085,
    chordGain: 0.042,
    melGain: 0.060,
    bassGain: 0.085,
  },
  redacted: {
    bpm: 118,
    bars: [
      { bass: 50, chord: [53, 57, 60, 64], melody: [69, null, 72, 69, 74, null, 72, 69] }, // Dm9 funky
      { bass: 43, chord: [53, 55, 59, 62], melody: [71, null, 74, 71, 77, null, 74, 71] }, // G7
      { bass: 48, chord: [52, 55, 59, 62], melody: [76, null, 74, 72, 71, null, 67, 72] }, // Cmaj9
      { bass: 45, chord: [52, 55, 57, 61], melody: [69, 72, 73, null, 76, null, 73, 69] }, // A7
    ],
    leadWave: "triangle",
    percLevel: 0.10,
    chordGain: 0.048,
    melGain: 0.062,
    bassGain: 0.092,
  },
};

class SoundtrackEngine {
  constructor() {
    this.musicVolume = this._loadSavedMusicVolume();
    this.mood = null;
    this.playing = false;
    this._musicGain = null;
    this._duckGain = null;
    this._warmFilter = null;
    this._moodGain = null;
    this._moodNodes = new Set();
    this._timerId = null;
    this._stepIdx = 0;
    this._nextNoteTime = 0;
    this._duckCount = 0;
    this._noiseBuf = null;
  }

  _loadSavedMusicVolume() {
    try {
      const saved = localStorage.getItem("oinakitap_music_volume");
      if (saved !== null) {
        const v = Number(saved);
        if (Number.isFinite(v)) return Math.max(0, Math.min(1, v / 100));
      }
    } catch {
      // ignore
    }
    return 0.55;
  }

  setMusicVolume(pct) {
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    this.musicVolume = clamped / 100;
    const ctx = sound.ctx;
    if (this._musicGain && ctx) {
      this._musicGain.gain.setTargetAtTime(this.musicVolume, ctx.currentTime, 0.06);
    }
  }

  getMusicVolumePct() {
    return Math.round(this.musicVolume * 100);
  }

  _ensureBus() {
    const ctx = sound.getContext();
    const master = sound.getMasterGain();
    if (!ctx || !master) return null;

    if (!this._musicGain) {
      this._warmFilter = ctx.createBiquadFilter();
      this._warmFilter.type = "lowpass";
      this._warmFilter.frequency.value = 3400;
      this._warmFilter.Q.value = 0.6;

      this._duckGain = ctx.createGain();
      this._duckGain.gain.value = 1.0;

      this._musicGain = ctx.createGain();
      this._musicGain.gain.value = this.musicVolume;

      this._warmFilter.connect(this._duckGain);
      this._duckGain.connect(this._musicGain);
      this._musicGain.connect(master);
    }
    return ctx;
  }

  _getHatNoise(ctx) {
    if (this._noiseBuf && this._noiseBuf.sampleRate === ctx.sampleRate) return this._noiseBuf;
    const len = Math.floor(ctx.sampleRate * 0.12);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this._noiseBuf = buf;
    return buf;
  }

  /** Smoothly lowers music while host voice-over speaks */
  duck(active) {
    this._duckCount = Math.max(0, this._duckCount + (active ? 1 : -1));
    const ctx = sound.ctx;
    if (!this._duckGain || !ctx) return;
    const target = this._duckCount > 0 ? 0.24 : 1.0;
    this._duckGain.gain.setTargetAtTime(target, ctx.currentTime, active ? 0.08 : 0.22);
  }

  _fadeOutCurrentMood(fadeSec = 0.16) {
    const oldGain = this._moodGain;
    const oldNodes = this._moodNodes;
    this._moodGain = null;
    this._moodNodes = new Set();

    if (!oldGain) return;
    const ctx = sound.ctx;
    if (ctx) {
      const now = ctx.currentTime;
      try {
        oldGain.gain.cancelScheduledValues(now);
        oldGain.gain.setValueAtTime(Math.max(0.0001, oldGain.gain.value), now);
        oldGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      } catch {
        // ignore
      }
      setTimeout(() => {
        for (const node of oldNodes) {
          try { node.stop(); } catch {}
          try { node.disconnect(); } catch {}
        }
        oldNodes.clear();
        try { oldGain.disconnect(); } catch {}
      }, Math.ceil((fadeSec + 0.05) * 1000));
    } else {
      for (const node of oldNodes) {
        try { node.stop(); } catch {}
        try { node.disconnect(); } catch {}
      }
      oldNodes.clear();
      try { oldGain.disconnect(); } catch {}
    }
  }

  _createFreshMoodBus(ctx, delaySec = 0.22) {
    const g = ctx.createGain();
    const now = ctx.currentTime;
    const startAt = now + Math.max(0, delaySec);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.linearRampToValueAtTime(1.0, startAt + 0.32);
    g.connect(this._warmFilter);
    this._moodGain = g;
    this._moodNodes = new Set();
    return g;
  }

  setMood(moodName, { delaySec = 0.24 } = {}) {
    if (!moodName || !MOODS[moodName]) {
      this.stop();
      return;
    }
    if (this.mood === moodName && this.playing && this._moodGain) return;
    const prevMood = this.mood;
    this.mood = moodName;
    const ctx = this._ensureBus();
    if (!ctx) return;

    // Cleanly fade out & stop all ringing voices from the previous mood so two keys NEVER overlap!
    if (prevMood || this._moodGain) {
      this._fadeOutCurrentMood(0.16);
    }
    this._createFreshMoodBus(ctx, delaySec);
    this._startScheduler(delaySec);
  }

  stop(fadeSec = 0.16) {
    this.playing = false;
    this.mood = null;
    this._duckCount = 0;
    if (this._timerId) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
    this._fadeOutCurrentMood(fadeSec);
    const ctx = sound.ctx;
    if (this._duckGain && ctx) {
      this._duckGain.gain.setTargetAtTime(1.0, ctx.currentTime, 0.08);
    }
  }

  _startScheduler(delaySec = 0.08) {
    const ctx = this._ensureBus();
    if (!ctx) return;
    this.playing = true;
    this._stepIdx = 0;
    this._nextNoteTime = ctx.currentTime + Math.max(0.08, delaySec);
    if (this._timerId) clearInterval(this._timerId);
    this._timerId = setInterval(() => this._tick(), 65);
  }

  _tick() {
    if (!this.playing || !this.mood) return;
    const ctx = sound.ctx;
    if (!ctx || ctx.state !== "running") return;
    if (this.musicVolume <= 0.005 || sound.volume <= 0.005) {
      this._nextNoteTime = ctx.currentTime + 0.1;
      return;
    }

    const cfg = MOODS[this.mood];
    const stepDur = 60 / cfg.bpm / 2; // 8th-note steps

    if (this._nextNoteTime < ctx.currentTime - 0.3) {
      this._nextNoteTime = ctx.currentTime + 0.05;
    }

    while (this._nextNoteTime < ctx.currentTime + 0.18) {
      this._scheduleStep(ctx, cfg, this._stepIdx, this._nextNoteTime, stepDur);
      this._nextNoteTime += stepDur;
      this._stepIdx = (this._stepIdx + 1) % (cfg.bars.length * 8);
    }
  }

  _trackNode(node) {
    const setRef = this._moodNodes;
    setRef.add(node);
    node.onended = () => {
      setRef.delete(node);
    };
  }

  _playVoice(ctx, freq, t, dur, gainPeak, type = "sine") {
    if (!this._moodGain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this._moodGain);
    this._trackNode(osc);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _playBrushHat(ctx, t, gainPeak, accent = false) {
    if (!this._moodGain) return;
    const src = ctx.createBufferSource();
    src.buffer = this._getHatNoise(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = accent ? 4800 : 6200;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (accent ? 0.065 : 0.038));
    src.connect(hp);
    hp.connect(g);
    g.connect(this._moodGain);
    this._trackNode(src);
    src.start(t);
    src.stop(t + 0.09);
  }

  _playSoftKick(ctx, t, gainPeak) {
    if (!this._moodGain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.11);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainPeak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g);
    g.connect(this._moodGain);
    this._trackNode(osc);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  _scheduleStep(ctx, cfg, stepIdx, t, stepDur) {
    const barIdx = Math.floor(stepIdx / 8) % cfg.bars.length;
    const s = stepIdx % 8;
    const bar = cfg.bars[barIdx];

    // 1. Warm plucked acoustic / pizzicato bass on beats 1, 3 (and syncopated beat 4.5 for funky/quiz!)
    if (s === 0 || s === 4 || ((this.mood === "redacted" || this.mood === "quiz") && s === 7)) {
      const note = s === 7 ? bar.bass + 7 : bar.bass;
      this._playVoice(ctx, mtof(note), t, stepDur * 1.7, cfg.bassGain, "triangle");
    }

    // 2. Soft felt-piano / Rhodes chord pad on beat 1 (plus light offbeat comp on Jackbox mode!)
    if (s === 0) {
      for (const n of bar.chord) {
        this._playVoice(ctx, mtof(n), t, stepDur * 6.2, cfg.chordGain * 0.55, "sine");
      }
    } else if (this.mood === "redacted" && (s === 3 || s === 6)) {
      for (const n of bar.chord) {
        this._playVoice(ctx, mtof(n), t, stepDur * 1.1, cfg.chordGain * 0.42, "triangle");
      }
    }

    // 3. Playful marimba / bell melody note
    const mel = bar.melody[s];
    if (mel !== null && mel !== undefined) {
      this._playVoice(ctx, mtof(mel), t, stepDur * 1.45, cfg.melGain, cfg.leadWave);
      // Soft octave shimmer
      this._playVoice(ctx, mtof(mel + 12), t, stepDur * 0.65, cfg.melGain * 0.22, "sine");
    }

    // 4. Cozy light groove percussion
    if (s === 0 || (this.mood !== "menu" && s === 4)) {
      this._playSoftKick(ctx, t, cfg.percLevel * 1.35);
    }
    if (s === 2 || s === 6) {
      this._playBrushHat(ctx, t, cfg.percLevel * 0.85, true);
    } else if (s % 2 === 1 && this.mood !== "menu") {
      this._playBrushHat(ctx, t, cfg.percLevel * 0.40, false);
    }
  }
}

export const soundtrack = new SoundtrackEngine();

// Unlock & start gentle menu ambience once user interacts
const resumeMusicOnce = () => {
  if (soundtrack.mood && !soundtrack.playing) {
    soundtrack.setMood(soundtrack.mood);
  }
  window.removeEventListener("pointerdown", resumeMusicOnce, true);
  window.removeEventListener("keydown", resumeMusicOnce, true);
};
window.addEventListener("pointerdown", resumeMusicOnce, true);
window.addEventListener("keydown", resumeMusicOnce, true);
