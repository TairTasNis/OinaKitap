/**
 * Expressive Host Voice-Over Engine for OinaKitap («Замазано» / Redacted mode).
 * Plays recorded Gemini 3.8 Flash TTS clips stored in `./assets/Voice-over/{ru|en}/`,
 * automatically ducks background music while speaking, prevents consecutive repeats,
 * and exposes live subtitle + speaking-energy callbacks for the animated Jackbox host!
 */

import { sound } from "./sound-engine.js";
import { soundtrack } from "./soundtrack.js";

const VOICE_LANG_STORAGE_KEY = "oinakitap_voice_lang";

/**
 * Full catalog of expressive RU & EN host cues.
 * Each entry maps to `./assets/Voice-over/{lang}/{id}.wav` (or `.ogg`/`.mp3` if present in manifest).
 */
export const VOICE_LINES = {
  ru: {
    intro: [
      { id: "intro_01", text: "Добро пожаловать в «Замазано»! Кто-то залил наш учебник мелом, и теперь спасать знания придётся вам!" },
    ],
    round_start: [
      { id: "round_01", text: "Новый раунд! Смотрите на доску — одно важное слово бесследно исчезло. Что же там было?" },
      { id: "round_02", text: "Внимание, класс! Придумайте ответ так, чтобы все поверили — или хотя бы рассмеялись до слёз!" },
      { id: "round_03", text: "Факт на доске! Вписывайте свою версию — чем хитрее, тем больше голосов вы соберёте!" },
    ],
    hurry: [
      { id: "hurry_01", text: "Тсс... Кто-то уже строчит гениальную версию. Торопитесь, звонок скоро прозвенит!" },
      { id: "hurry_02", text: "Тик-так, класс! Осталось совсем чуть-чуть — дописывайте, пока мел не сломался!" },
      { id: "hurry_03", text: "Ха-ха, вижу, кое-кто задумался всерьёз! Смелее, даже самая дикая догадка может победить!" },
    ],
    reveal_react: [
      { id: "react_01", text: "Ого! Вот это необычно... Честно, такого поворота я вообще не ожидал!" },
      { id: "react_02", text: "Ха-ха-ха! Подождите, кто это вообще написал?! Это же чистый шедевр!" },
      { id: "react_03", text: "Хм-м... А ведь звучит на удивление правдоподобно! Я бы почти поверил!" },
      { id: "react_04", text: "Стоп, что?! Вот это смелая версия — прямо на пятёрку с плюсом за фантазию!" },
      { id: "react_05", text: "О да, точно, именно так и пишут в серьёзных учебниках... Или нет?" },
      { id: "react_06", text: "Интересненько... Кто-то здесь либо настоящий отличник, либо гениальный выдумщик!" },
      { id: "react_07", text: "А вот и ещё один вариант! Смотрите внимательно — здесь явно спрятана ловушка!" },
      { id: "react_08", text: "Ну ничего себе! У нашего класса с воображением всё более чем в порядке!" },
    ],
    vote_start: [
      { id: "vote_01", text: "Все ответы на доске! Голосуйте за лучший вариант — время выбирать фаворита!" },
      { id: "vote_02", text: "Ну что, класс, чей ответ покорил ваши сердца? Тыкайте скорее!" },
      { id: "vote_03", text: "Голоса посыпались! Посмотрим, кто сегодня сорвёт овации всего класса!" },
    ],
    drumroll: [
      { id: "drum_01", text: "Барабанная дробь... Голоса подсчитаны, и сейчас мы сотрём пятно с доски!" },
      { id: "drum_02", text: "Момент истины... Готовы узнать, что на самом деле было написано в учебнике?" },
      { id: "drum_03", text: "Тряпка готова! Стираем замазку через три... два... один!" },
      { id: "drum_04", text: "Итак, за кого же проголосовал наш дружный класс? Смотрим результаты!" },
    ],
    truth_reveal: [
      { id: "truth_01", text: "Вот он — настоящий ответ из учебника! Ну кто бы мог подумать, а?!" },
      { id: "truth_02", text: "Браво! Вот это попадание — настоящий знаток нашего класса!" },
      { id: "truth_03", text: "Ха-ха, класс выбрал своего чемпиона! Овации автору лучшего ответа!" },
      { id: "truth_04", text: "Ничего себе! Оказывается, правда была ещё безумнее ваших версий!" },
      { id: "truth_05", text: "Эх, совсем рядышком! Но попытка была просто потрясающая!" },
    ],
    finale: [
      { id: "finale_01", text: "Потрясающая игра! Давайте посмотрим на итоговую доску почёта!" },
      { id: "finale_02", text: "Ура! Наш победитель получает золотой мелок и вечную славу на перемене!" },
    ],
  },
  en: {
    intro: [
      { id: "intro_01", text: "Welcome to Redacted! Someone smudged our textbook with chalk, and now it's up to you to fill in the blanks!" },
    ],
    round_start: [
      { id: "round_01", text: "New round! Eyes on the chalkboard — a key word just vanished. What on earth was written there?" },
      { id: "round_02", text: "Alright class, write something convincing... or so wildly funny that nobody can resist voting for it!" },
      { id: "round_03", text: "The fact is up! Type your best guess — clever, chaotic, or pure genius, anything goes!" },
    ],
    hurry: [
      { id: "hurry_01", text: "Shhh... Someone is already cooking up a masterpiece. Hurry before the school bell rings!" },
      { id: "hurry_02", text: "Tick-tock, class! Just a few seconds left — lock in your answer right now!" },
      { id: "hurry_03", text: "Haha, I can practically hear the gears turning! Go for it, even a wild guess can steal the show!" },
    ],
    reveal_react: [
      { id: "react_01", text: "Whoa! Now THAT is unusual... Honestly, I did not see that coming at all!" },
      { id: "react_02", text: "Hahaha! Wait a second, who actually wrote that?! Pure comedy gold!" },
      { id: "react_03", text: "Hmm... You know what? That actually sounds suspiciously real! Almost fooled me!" },
      { id: "react_04", text: "Hold on, what?! Bold move — definitely getting an A-plus for imagination!" },
      { id: "react_05", text: "Oh sure, yeah, totally straight out of a real textbook... Or is it?" },
      { id: "react_06", text: "Very interesting... Someone in this room is either a straight-A genius or a master prankster!" },
      { id: "react_07", text: "And here comes another contender! Look closely — there is definitely a trap hiding here!" },
      { id: "react_08", text: "Well well well! Clearly this classroom has zero shortage of wild imagination!" },
    ],
    vote_start: [
      { id: "vote_01", text: "Every answer is on the board! Cast your vote for the best one — pick your champion!" },
      { id: "vote_02", text: "Alright class, whose answer won you over? Tap your favorite before time runs out!" },
      { id: "vote_03", text: "Votes are flying in! Let's see who is about to earn a standing ovation!" },
    ],
    drumroll: [
      { id: "drum_01", text: "Drumroll please... The votes are locked in, and now we wipe the smudge off the board!" },
      { id: "drum_02", text: "Moment of truth... Are you ready to see what the textbook really said?" },
      { id: "drum_03", text: "Grab the eraser! Wiping away the mystery in three... two... one!" },
      { id: "drum_04", text: "Let's see who stole the spotlight this round! Eyes on the board!" },
    ],
    truth_reveal: [
      { id: "truth_01", text: "There it is — the real answer from the textbook! Who would have guessed that?!" },
      { id: "truth_02", text: "Bravo! Spot-on brilliance — we have a true classroom legend right here!" },
      { id: "truth_03", text: "Haha, the class has crowned its favorite! Big round of applause for the winning answer!" },
      { id: "truth_04", text: "No way! Turns out the real textbook fact is even crazier than your guesses!" },
      { id: "truth_05", text: "Oh, so close! Still, an unforgettable effort — respect!" },
    ],
    finale: [
      { id: "finale_01", text: "What a phenomenal game! Let's check out the final chalkboard leaderboard!" },
      { id: "finale_02", text: "Woohoo! Our champion takes home the Golden Chalk and eternal hallway glory!" },
    ],
  },
};

class VoiceOverEngine {
  constructor() {
    this.lang = this._loadSavedLang();
    this.manifest = null;
    this._manifestPromise = null;
    this._bufferCache = new Map();
    this._bags = new Map();
    this._activeSource = null;
    this._activeDoneResolve = null;
    this._activeDonePromise = Promise.resolve();
    this._activeSafetyTimer = null;
    this._ducked = false;
    this._listeners = new Set();
    this._langListeners = new Set();
  }

  _loadSavedLang() {
    try {
      const s = localStorage.getItem(VOICE_LANG_STORAGE_KEY);
      if (s === "en" || s === "ru") return s;
    } catch {
      // ignore
    }
    return "ru";
  }

  getLanguage() {
    return this.lang;
  }

  setLanguage(lang) {
    const next = lang === "en" ? "en" : "ru";
    if (this.lang === next) return;
    this.lang = next;
    try {
      localStorage.setItem(VOICE_LANG_STORAGE_KEY, next);
    } catch {
      // ignore
    }
    this.stop();
    for (const fn of this._langListeners) {
      try { fn(next); } catch {}
    }
  }

  onLanguageChange(fn) {
    this._langListeners.add(fn);
    return () => this._langListeners.delete(fn);
  }

  onSpeakEvent(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emitSpeak(payload) {
    for (const fn of this._listeners) {
      try { fn(payload); } catch {}
    }
  }

  async _ensureManifest() {
    if (this.manifest) return this.manifest;
    if (!this._manifestPromise) {
      this._manifestPromise = fetch("./assets/Voice-over/manifest.json")
        .then((r) => (r.ok ? r.json() : {}))
        .catch(() => ({}))
        .then((data) => {
          this.manifest = data || {};
          return this.manifest;
        });
    }
    return this._manifestPromise;
  }

  _pickFromBag(lang, category) {
    const pool = VOICE_LINES[lang]?.[category] || VOICE_LINES.ru[category] || [];
    if (!pool.length) return null;
    const bagKey = `${lang}:${category}`;
    let bag = this._bags.get(bagKey);
    if (!bag || bag.length === 0) {
      bag = [...pool].sort(() => Math.random() - 0.5);
      this._bags.set(bagKey, bag);
    }
    return bag.pop();
  }

  isSpeaking() {
    return Boolean(this._activeSource);
  }

  /**
   * Resolves once the currently playing voice-over clip finishes (plus optional breathing pause).
   * Safe to await even if nothing is playing (resolves immediately).
   */
  async waitUntilFinished(extraGraceMs = 220) {
    if (!this._activeSource) return;
    await this._activeDonePromise;
    if (extraGraceMs > 0) {
      await new Promise((r) => setTimeout(r, extraGraceMs));
    }
  }

  _finishActivePlayback() {
    if (this._activeSafetyTimer) {
      clearTimeout(this._activeSafetyTimer);
      this._activeSafetyTimer = null;
    }
    this._activeSource = null;
    if (this._ducked) {
      this._ducked = false;
      soundtrack.duck(false);
    }
    if (this._activeDoneResolve) {
      const res = this._activeDoneResolve;
      this._activeDoneResolve = null;
      res();
    }
  }

  stop() {
    if (this._activeSource) {
      const src = this._activeSource;
      this._activeSource = null;
      try { src.onended = null; src.stop(); } catch {}
    }
    this._finishActivePlayback();
    if (typeof window !== "undefined" && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch {}
    }
    this._emitSpeak({ speaking: false, text: "" });
  }

  async _loadClipBuffer(url) {
    if (this._bufferCache.has(url)) return this._bufferCache.get(url);
    const ctx = sound.getContext();
    if (!ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) {
        this._bufferCache.set(url, null);
        return null;
      }
      const arr = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr);
      this._bufferCache.set(url, buf);
      return buf;
    } catch {
      this._bufferCache.set(url, null);
      return null;
    }
  }

  _startBufferPlayback(buf, meta) {
    const ctx = sound.getContext();
    const master = sound.getMasterGain();
    if (!buf || !ctx || !master || sound.volume <= 0.005) return false;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 1.05;
    src.connect(g);
    g.connect(master);

    this._activeSource = src;
    this._ducked = true;
    soundtrack.duck(true);

    this._activeDonePromise = new Promise((resolve) => {
      this._activeDoneResolve = resolve;
    });

    const maxMs = Math.min(16000, Math.ceil((buf.duration || 4) * 1000) + 600);
    this._activeSafetyTimer = setTimeout(() => {
      if (this._activeSource === src) {
        this._finishActivePlayback();
        this._emitSpeak({ speaking: false, ...meta });
      }
    }, maxMs);

    src.onended = () => {
      if (this._activeSource === src) {
        this._finishActivePlayback();
        this._emitSpeak({ speaking: false, ...meta });
      }
    };
    src.start();
    return true;
  }

  /**
   * Speaks a specific clip by ID (e.g. `react_07`, `truth_02`, `finale_01`) for classic mode events.
   */
  async speakClip(clipId) {
    if (!clipId) return { text: "", playedAudio: false };
    const lang = this.lang;
    const langCats = VOICE_LINES[lang] || VOICE_LINES.ru;
    let found = null;
    for (const arr of Object.values(langCats)) {
      const hit = arr.find((x) => x.id === clipId);
      if (hit) { found = hit; break; }
    }
    const manifest = await this._ensureManifest();
    const customRel = manifest?.[lang]?.[clipId];
    const url = customRel
      ? `./assets/Voice-over/${customRel}`
      : `./assets/Voice-over/${lang}/${clipId}.wav`;

    this.stop();
    const text = found?.text || "";
    this._emitSpeak({ speaking: true, text, category: clipId, lang });

    const buf = await this._loadClipBuffer(url);
    if (this._startBufferPlayback(buf, { text, category: clipId, lang })) {
      return { text, playedAudio: true };
    }
    this._emitSpeak({ speaking: false, text, category: clipId, lang });
    return { text, playedAudio: false };
  }

  /**
   * Speaks a random non-repeating expressive line for the given category.
   * Returns `{ text, playedAudio }`.
   */
  async speak(category, { allowSynthFallback = false } = {}) {
    const lang = this.lang;
    const item = this._pickFromBag(lang, category);
    if (!item) return { text: "", playedAudio: false };

    this.stop();
    const manifest = await this._ensureManifest();
    const customRel = manifest?.[lang]?.[item.id];
    const url = customRel
      ? `./assets/Voice-over/${customRel}`
      : `./assets/Voice-over/${lang}/${item.id}.wav`;

    this._emitSpeak({ speaking: true, text: item.text, category, lang });

    const buf = await this._loadClipBuffer(url);
    if (this._startBufferPlayback(buf, { text: item.text, category, lang })) {
      return { text: item.text, playedAudio: true };
    }

    // Optional clean Web Speech fallback if AI Studio clips haven't been placed yet
    if (allowSynthFallback && typeof window !== "undefined" && window.speechSynthesis && sound.volume > 0.01) {
      try {
        const u = new SpeechSynthesisUtterance(item.text);
        u.lang = lang === "en" ? "en-US" : "ru-RU";
        u.rate = 1.06;
        u.pitch = 1.08;
        u.volume = Math.min(1, sound.volume);
        this._ducked = true;
        soundtrack.duck(true);
        u.onend = () => {
          if (this._ducked) {
            this._ducked = false;
            soundtrack.duck(false);
          }
          this._emitSpeak({ speaking: false, text: item.text, category, lang });
        };
        window.speechSynthesis.speak(u);
        return { text: item.text, playedAudio: true };
      } catch {
        // ignore
      }
    }

    // Even without audio file, keep subtitle active for reading duration
    setTimeout(() => {
      this._emitSpeak({ speaking: false, text: item.text, category, lang });
    }, 3400);
    return { text: item.text, playedAudio: false };
  }
}

export const voiceover = new VoiceOverEngine();
