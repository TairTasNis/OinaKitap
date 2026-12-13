import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getDatabase,
  ref,
  get,
  set,
  update,
  remove,
  onValue,
  onDisconnect,
  runTransaction,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js";
import { isTauriClient } from "../shared/tauri.js";
import { SKIN_COLORS, SKIN_SHAPES, isSkinTaken, findFirstFreeSkin } from "./skins.js";
import { createDefaultRoomSettings } from "./room-settings.js";

const firebaseConfig = {
  apiKey: "AIzaSyBukwNXAIHnX5E5Z82qsEyrBTk54jgmUuI",
  authDomain: "oinakitap.firebaseapp.com",
  databaseURL: "https://oinakitap-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "oinakitap",
  storageBucket: "oinakitap.firebasestorage.app",
  messagingSenderId: "809530217173",
  appId: "1:809530217173:web:6ea6ae47ed22d9b7c4885c",
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);

export const MAX_PLAYERS = 16;

export function getOrCreatePlayerId() {
  // В .exe (Tauri) используем localStorage, чтобы бан сохранялся после перезапуска;
  // в браузере — sessionStorage (сохраняется при F5 и позволяет тестировать несколько вкладок).
  const storage = isTauriClient() ? localStorage : sessionStorage;
  let id = storage.getItem("oinakitap_player_id");
  if (!id) {
    const rand =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
        : Math.random().toString(36).slice(2, 14);
    id = `p_${rand}`;
    storage.setItem("oinakitap_player_id", id);
  }
  return id;
}

function generateRoomCode() {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let out = "";
  for (let i = 0; i < 4; i++) {
    out += letters[Math.floor(Math.random() * letters.length)];
  }
  return out;
}

function findFirstFreeSeat(playersMap, selfId) {
  const used = new Set();
  if (playersMap) {
    for (const [id, p] of Object.entries(playersMap)) {
      if (id !== selfId && p && typeof p.seatIndex === "number") {
        used.add(p.seatIndex);
      }
    }
  }
  for (let i = 0; i < MAX_PLAYERS; i++) {
    if (!used.has(i)) return i;
  }
  return 0;
}

export class MultiplayerClient {
  constructor() {
    this.playerId = getOrCreatePlayerId();
    this.roomCode = null;
    this.roomData = null;
    this._unsub = null;
    this._disconnectRef = null;
    this._pingTimer = null;
    this._lastSentPing = null;
    this._lastStatus = "lobby";
    this._leavingVoluntarily = false;
    this.listeners = {
      onRoomUpdate: null,
      onGameStarted: null,
      onKicked: null,
      onRoomClosed: null,
    };
  }

  get isHost() {
    return Boolean(this.roomData && this.roomData.hostId === this.playerId);
  }

  get selfPlayer() {
    return this.roomData?.players?.[this.playerId] || null;
  }

  get playersList() {
    const map = this.roomData?.players || {};
    return Object.values(map)
      .filter(Boolean)
      .sort((a, b) => {
        if (a.id === this.roomData?.hostId) return -1;
        if (b.id === this.roomData?.hostId) return 1;
        return (a.joinedAt || 0) - (b.joinedAt || 0);
      });
  }

  _subscribe(code) {
    this._unsubscribeOnly();
    const roomRef = ref(db, `rooms/${code}`);
    this._leavingVoluntarily = false;
    this._lastStatus = this.roomData?.status || "lobby";

    this._unsub = onValue(roomRef, (snap) => {
      const data = snap.val();
      if (!data) {
        this.roomData = null;
        if (!this._leavingVoluntarily && this.roomCode) {
          this.roomCode = null;
          this._unsubscribeOnly();
          this.listeners.onRoomClosed?.();
        }
        return;
      }

      const hostPresent = Boolean(data.hostId && data.players && data.players[data.hostId]);
      if (!hostPresent) {
        this.roomData = null;
        if (!this._leavingVoluntarily && this.roomCode) {
          this.roomCode = null;
          this._unsubscribeOnly();
          this.listeners.onRoomClosed?.();
        }
        return;
      }

      const stillInRoom = Boolean(data.players && data.players[this.playerId]);
      const wasKicked = Boolean(data.kicked && data.kicked[this.playerId]);

      if (!stillInRoom) {
        this.roomData = null;
        if (!this._leavingVoluntarily && this.roomCode) {
          this.roomCode = null;
          this._unsubscribeOnly();
          if (wasKicked) {
            this.listeners.onKicked?.();
          } else {
            this.listeners.onRoomClosed?.();
          }
        }
        return;
      }

      const prevStatus = this._lastStatus;
      this.roomData = data;
      this._lastStatus = data.status || "lobby";
      this.listeners.onRoomUpdate?.(data);
      if (data.status === "playing" && prevStatus !== "playing") {
        this.listeners.onGameStarted?.(data);
      }
    });
  }

  _startPingLoop(code) {
    this._stopPingLoop();
    const measureOnce = async () => {
      if (!this.roomCode || this.roomCode !== code || this._leavingVoluntarily) return;
      const pRef = ref(db, `rooms/${code}/players/${this.playerId}`);
      const t0 = performance.now();
      try {
        await update(pRef, { lastPingAt: Date.now() });
        const rtt = Math.max(1, Math.min(999, Math.round(performance.now() - t0)));
        if (this.roomCode !== code || this._leavingVoluntarily) return;
        if (this._lastSentPing === null || Math.abs(rtt - this._lastSentPing) >= 2) {
          this._lastSentPing = rtt;
          await update(pRef, { pingMs: rtt });
        }
      } catch {
        // ignore transient ping error
      }
    };

    // Первый замер сразу после подключения, далее каждые 4 секунды
    measureOnce();
    this._pingTimer = setInterval(measureOnce, 4000);
  }

  _stopPingLoop() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
    this._lastSentPing = null;
  }

  _unsubscribeOnly() {
    this._stopPingLoop();
    if (this._unsub) {
      this._unsub();
      this._unsub = null;
    }
    if (this._disconnectRef) {
      try {
        this._disconnectRef.cancel();
      } catch {
        // ignore
      }
      this._disconnectRef = null;
    }
  }

  async createRoom({ bookId, nickname }) {
    await this.leaveRoom();
    const safeName = (nickname || "").trim().slice(0, 20) || "Игрок 1";
    const initialSkin = { color: SKIN_COLORS[0].hex, shape: SKIN_SHAPES[0].id };

    for (let attempt = 0; attempt < 6; attempt++) {
      const code = generateRoomCode();
      const roomRef = ref(db, `rooms/${code}`);
      const existing = await get(roomRef);
      if (existing.exists()) continue;

      const now = Date.now();
      const roomObj = {
        code,
        hostId: this.playerId,
        bookId: bookId || "chemistry",
        settings: createDefaultRoomSettings(),
        status: "lobby",
        createdAt: now,
        players: {
          [this.playerId]: {
            id: this.playerId,
            name: safeName,
            color: initialSkin.color,
            shape: initialSkin.shape,
            seatIndex: 0,
            score: 0,
            stats: { cheats: 0, snitches: 0, falseAlarms: 0, caught: 0, baits: 0 },
            look: { yaw: 0, pitch: -0.62, lookingAround: false, cheating: false, baiting: false },
            joinedAt: now,
          },
        },
      };

      await set(roomRef, roomObj);
      this.roomCode = code;
      this.roomData = roomObj;
      // При обрыве/выходе хоста Firebase автоматически удалит всю комнату
      this._disconnectRef = onDisconnect(roomRef);
      this._disconnectRef.remove().catch(() => {});
      this._subscribe(code);
      this._startPingLoop(code);
      return { ok: true, code, room: this.roomData };
    }

    return { ok: false, error: "Не удалось создать комнату, попробуйте снова" };
  }

  async joinRoom({ code, nickname }) {
    await this.leaveRoom();
    const cleanCode = (code || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
    if (cleanCode.length !== 4) {
      return { ok: false, error: "Введите 4 английские буквы кода" };
    }

    const roomRef = ref(db, `rooms/${cleanCode}`);
    const preSnap = await get(roomRef);
    if (!preSnap.exists()) {
      return { ok: false, error: `Комната ${cleanCode} не найдена` };
    }

    const preRoom = preSnap.val();
    if (preRoom?.kicked && preRoom.kicked[this.playerId]) {
      return { ok: false, error: "Вас исключили из этой комнаты" };
    }

    const prePlayers = preRoom?.players || {};
    if (!prePlayers[this.playerId] && Object.keys(prePlayers).length >= MAX_PLAYERS) {
      return { ok: false, error: `Комната заполнена (макс. ${MAX_PLAYERS})` };
    }

    let failureReason = null;
    const safeName = (nickname || "").trim().slice(0, 20);
    const now = Date.now();
    const playersRef = ref(db, `rooms/${cleanCode}/players`);

    // Firebase RTDB runTransaction всегда сначала вызывает колбэк с null при промахе кэша:
    // возврат оптимистичного объекта позволяет SDK подтянуть серверное состояние и повторить попытку.
    const tx = await runTransaction(playersRef, (currentPlayers) => {
      const players = currentPlayers ? { ...currentPlayers } : {};
      const count = Object.keys(players).length;

      if (!players[this.playerId] && count >= MAX_PLAYERS) {
        failureReason = `Комната заполнена (макс. ${MAX_PLAYERS})`;
        return;
      }

      if (!players[this.playerId]) {
        const skin = findFirstFreeSkin(players, this.playerId);
        const seatIndex = findFirstFreeSeat(players, this.playerId);
        players[this.playerId] = {
          id: this.playerId,
          name: safeName || `Игрок ${count + 1}`,
          color: skin.color,
          shape: skin.shape,
          seatIndex,
          score: 0,
          look: { yaw: 0, pitch: -0.62, lookingAround: false, cheating: false, baiting: false },
          joinedAt: now,
        };
      } else {
        if (safeName) players[this.playerId].name = safeName;
        if (typeof players[this.playerId].seatIndex !== "number") {
          players[this.playerId].seatIndex = findFirstFreeSeat(players, this.playerId);
        }
      }

      return players;
    });

    if (!tx.committed) {
      return { ok: false, error: failureReason || "Не удалось подключиться к комнате" };
    }

    const finalSnap = await get(roomRef);
    if (!finalSnap.exists()) {
      return { ok: false, error: `Комната ${cleanCode} была закрыта` };
    }
    const finalRoom = finalSnap.val();
    if (finalRoom?.kicked && finalRoom.kicked[this.playerId]) {
      await remove(ref(db, `rooms/${cleanCode}/players/${this.playerId}`)).catch(() => {});
      return { ok: false, error: "Вас исключили из этой комнаты" };
    }

    this.roomCode = cleanCode;
    this.roomData = finalRoom;
    const playerRef = ref(db, `rooms/${cleanCode}/players/${this.playerId}`);
    this._disconnectRef = onDisconnect(playerRef);
    await this._disconnectRef.remove();
    this._subscribe(cleanCode);
    this._startPingLoop(cleanCode);
    return { ok: true, code: cleanCode, room: this.roomData };
  }

  async updateNickname(newName) {
    if (!this.roomCode) return;
    const trimmed = (newName || "").trim().slice(0, 20);
    if (!trimmed) return;
    await update(ref(db, `rooms/${this.roomCode}/players/${this.playerId}`), {
      name: trimmed,
    });
  }

  async updateSkin(color, shape) {
    if (!this.roomCode) return { ok: false, error: "Нет активной комнаты" };
    let conflict = false;
    const playersRef = ref(db, `rooms/${this.roomCode}/players`);
    const tx = await runTransaction(playersRef, (players) => {
      if (!players || !players[this.playerId]) return;
      if (isSkinTaken(players, this.playerId, color, shape)) {
        conflict = true;
        return;
      }
      players[this.playerId].color = color;
      players[this.playerId].shape = shape;
      return players;
    });

    if (conflict || !tx.committed) {
      return { ok: false, error: "Такой скин уже занят другим игроком" };
    }
    return { ok: true };
  }

  async updateLook({ yaw, pitch, lookingAround, cheating = false, baiting = false }) {
    if (!this.roomCode || this._leavingVoluntarily) return;
    const ry = Math.round((Number(yaw) || 0) * 1000) / 1000;
    const rp = Math.round((Number(pitch) || 0) * 1000) / 1000;
    try {
      await update(ref(db, `rooms/${this.roomCode}/players/${this.playerId}`), {
        look: {
          yaw: ry,
          pitch: rp,
          lookingAround: Boolean(lookingAround),
          cheating: Boolean(cheating),
          baiting: Boolean(baiting),
        },
      });
    } catch {
      // ignore transient network error during look sync
    }
  }

  async updateScore(score) {
    if (!this.roomCode || this._leavingVoluntarily) return;
    const safeScore = Math.round(Number(score) || 0);
    try {
      await update(ref(db, `rooms/${this.roomCode}/players/${this.playerId}`), {
        score: safeScore,
      });
    } catch {
      // ignore transient network error during score sync
    }
  }

  async reportCaughtCheater(targetPlayerId) {
    if (!this.roomCode || this._leavingVoluntarily || !targetPlayerId || targetPlayerId === this.playerId) return;
    const myName = this.selfPlayer?.name || "Одноклассник";
    try {
      await update(ref(db, `rooms/${this.roomCode}/players/${targetPlayerId}`), {
        caughtNotice: {
          byId: this.playerId,
          byName: myName,
          at: Date.now(),
        },
      });
    } catch {
      // ignore transient error
    }
  }

  async reportBaitTriggered(targetPlayerId) {
    if (!this.roomCode || this._leavingVoluntarily || !targetPlayerId || targetPlayerId === this.playerId) return;
    const myName = this.selfPlayer?.name || "Соперник";
    try {
      await update(ref(db, `rooms/${this.roomCode}/players/${targetPlayerId}`), {
        baitNotice: {
          byId: this.playerId,
          byName: myName,
          at: Date.now(),
        },
      });
    } catch {
      // ignore transient error
    }
  }

  async submitQuizAnswer(answerKey, optionIndex, earnedPoints = 0) {
    if (!this.roomCode || this._leavingVoluntarily) return;
    try {
      await update(ref(db, `rooms/${this.roomCode}/players/${this.playerId}/answers/${answerKey}`), {
        optionIndex: optionIndex === null || optionIndex === undefined ? -1 : Number(optionIndex),
        earnedPoints: Math.round(Number(earnedPoints) || 0),
        answeredAt: Date.now(),
      });
    } catch {
      // ignore transient network error
    }
  }

  async resetQuizProgress() {
    if (!this.roomCode || this._leavingVoluntarily) return;
    try {
      await update(ref(db, `rooms/${this.roomCode}/players/${this.playerId}`), {
        score: 0,
        answers: null,
        caughtNotice: null,
        baitNotice: null,
        stats: { cheats: 0, snitches: 0, falseAlarms: 0, caught: 0, baits: 0 },
      });
    } catch {
      // ignore transient network error
    }
  }

  async updatePlayerStats(stats) {
    if (!this.roomCode || this._leavingVoluntarily || !stats) return;
    try {
      await update(ref(db, `rooms/${this.roomCode}/players/${this.playerId}/stats`), {
        cheats: Math.max(0, Math.round(Number(stats.cheats) || 0)),
        snitches: Math.max(0, Math.round(Number(stats.snitches) || 0)),
        falseAlarms: Math.max(0, Math.round(Number(stats.falseAlarms) || 0)),
        caught: Math.max(0, Math.round(Number(stats.caught) || 0)),
        baits: Math.max(0, Math.round(Number(stats.baits) || 0)),
      });
    } catch {
      // ignore transient network error
    }
  }

  async updateRoomBook(bookId) {
    if (!this.roomCode || !this.isHost || !bookId) return;
    try {
      await update(ref(db, `rooms/${this.roomCode}`), { bookId });
    } catch {
      // ignore transient network error
    }
  }

  async updateRoomSettings(settings) {
    if (!this.roomCode || !this.isHost || !settings) return;
    try {
      await set(ref(db, `rooms/${this.roomCode}/settings`), settings);
    } catch {
      // ignore transient network error
    }
  }

  async updateRedactedState(stateObj) {
    if (!this.roomCode || !this.isHost || !stateObj) return;
    try {
      await update(ref(db, `rooms/${this.roomCode}/redacted`), stateObj);
    } catch {
      // ignore transient network error
    }
  }

  async submitRedactedAnswer(roundIdx, playerId, text) {
    if (!this.roomCode || !playerId) return;
    try {
      await set(ref(db, `rooms/${this.roomCode}/redacted/r${roundIdx}/answers/${playerId}`), {
        text: String(text || "").slice(0, 64),
        submittedAt: Date.now(),
      });
    } catch {
      // ignore transient network error
    }
  }

  async submitRedactedVote(roundIdx, voterId, targetId) {
    if (!this.roomCode || !voterId || !targetId) return;
    try {
      await set(ref(db, `rooms/${this.roomCode}/redacted/r${roundIdx}/votes/${voterId}`), targetId);
    } catch {
      // ignore transient network error
    }
  }

  async startGame(gameConfig = null) {
    if (!this.roomCode || !this.isHost) return { ok: false };
    this._lastStatus = "playing";
    const payload = {
      status: "playing",
      startedAt: Date.now(),
    };
    if (gameConfig) {
      payload.game = gameConfig;
    }
    await update(ref(db, `rooms/${this.roomCode}`), payload);
    return { ok: true };
  }

  async kickPlayer(targetPlayerId) {
    if (!this.roomCode || !this.isHost || !targetPlayerId || targetPlayerId === this.playerId) {
      return;
    }
    const updates = {};
    updates[`rooms/${this.roomCode}/players/${targetPlayerId}`] = null;
    updates[`rooms/${this.roomCode}/kicked/${targetPlayerId}`] = Date.now();
    await update(ref(db), updates);
  }

  async leaveRoom() {
    if (!this.roomCode) return;
    const code = this.roomCode;
    const wasHost = this.isHost;
    this._leavingVoluntarily = true;
    this.roomCode = null;
    this.roomData = null;
    this._unsubscribeOnly();

    try {
      if (wasHost) {
        await remove(ref(db, `rooms/${code}`));
      } else {
        await remove(ref(db, `rooms/${code}/players/${this.playerId}`));
      }
    } catch {
      // ignore network error on leave
    } finally {
      this._leavingVoluntarily = false;
    }
  }
}
