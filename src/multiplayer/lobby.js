import { clamp } from "../shared/easing.js";
import { showToast } from "../shared/toast.js";
import { MAX_PLAYERS } from "./firebase-client.js";
import { getCachedOrDefaultBook, buildMatchSchedule } from "../gameplay/books-repository.js";
import { TOTAL_ROUNDS } from "../gameplay/modifiers.js";
import {
  SKIN_COLORS,
  SKIN_SHAPES,
  getColorName,
  getShapeName,
  isSkinTaken,
} from "./skins.js";

const VISIBLE_PLAYER_ROWS = 8;

const LOBBY_UV = {
  copyCode: { side: "left", u0: 248 / 1024, v0: 194 / 1536, u1: 490 / 1024, v1: 250 / 1536, padX: 4, padY: 4 },
  playerName: { side: "right", u0: 138 / 1024, v0: 120 / 1536, u1: 706 / 1024, v1: 196 / 1536, padX: 2, padY: 2 },
  hangerBtn: { side: "right", u0: 766 / 1024, v0: 90 / 1536, u1: 882 / 1024, v1: 206 / 1536, padX: 4, padY: 4 },
  scrollZone: { side: "right", u0: 140 / 1024, v0: 318 / 1536, u1: 896 / 1024, v1: 1244 / 1536 },
  scrollUp: { side: "right", u0: 834 / 1024, v0: 320 / 1536, u1: 892 / 1024, v1: 378 / 1536, padX: 4, padY: 4 },
  scrollDown: { side: "right", u0: 834 / 1024, v0: 1170 / 1536, u1: 892 / 1024, v1: 1236 / 1536, padX: 4, padY: 4 },
  startGame: { side: "right", u0: 306 / 1024, v0: 1314 / 1536, u1: 726 / 1024, v1: 1414 / 1536, padX: 4, padY: 4 },
  closeSkin: { side: "right", u0: 822 / 1024, v0: 238 / 1536, u1: 890 / 1024, v1: 306 / 1536, padX: 4, padY: 4 },
};

/**
 * Controls Spread 2: 3D on-paper Multiplayer Lobby (4-letter room code, copy button,
 * live nickname editor, scrollable 16-player list, Admin kick, and Hanger skin picker).
 */
export function createMultiplayerLobbyController({
  scene,
  mp,
  onJoinError,
  onForceReturnSpread0,
  onStartGame,
  onPlayersChanged,
}) {
  const btnCopyCode = document.getElementById("btn-copy-code");
  const inputPlayerName = document.getElementById("input-player-name");
  const btnHanger = document.getElementById("btn-hanger");
  const lobbyScrollZone = document.getElementById("lobby-scroll-zone");
  const btnScrollUp = document.getElementById("btn-scroll-up");
  const btnScrollDown = document.getElementById("btn-scroll-down");
  const btnStartGame = document.getElementById("btn-start-game");
  const dynamicLobbyHost = document.getElementById("dynamic-lobby-hotspots");

  let activeSpreadMode = null; // 'multiplayer' | 'solo' | null
  let activeConnectSeq = 0;
  let bookCoverImage = null;

  const state = {
    hovered: null,
    copiedCode: false,
    connectingText: "Генерация кода...",
    localName: "",
    nameDraft: "",
    nameFocused: false,
    scrollOffset: 0,
    skinPickerOpen: false,
    skinError: "",
    isHostPending: false,
    pendingCode: "",
  };

  // Переиспользуемые хитбоксы (создаются один раз при старте -> 0 DOM-мутаций при кликах!)
  const kickButtons = [];
  const skinColorButtons = [];
  const skinShapeButtons = [];

  const btnCloseSkin = document.createElement("button");
  btnCloseSkin.type = "button";
  btnCloseSkin.className = "book-hotspot book-hotspot--round";
  btnCloseSkin.setAttribute("aria-label", "Закрыть выбор скина");
  btnCloseSkin.tabIndex = -1;
  dynamicLobbyHost.appendChild(btnCloseSkin);

  for (let i = 0; i < VISIBLE_PLAYER_ROWS; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "book-hotspot";
    b.dataset.slot = String(i);
    b.setAttribute("aria-label", "Исключить участника");
    b.tabIndex = -1;
    dynamicLobbyHost.appendChild(b);
    kickButtons.push(b);
  }

  for (let i = 0; i < SKIN_COLORS.length; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "book-hotspot";
    b.dataset.colorIdx = String(i);
    b.setAttribute("aria-label", `Цвет: ${SKIN_COLORS[i].name}`);
    b.tabIndex = -1;
    dynamicLobbyHost.appendChild(b);
    skinColorButtons.push(b);
  }

  for (let i = 0; i < SKIN_SHAPES.length; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "book-hotspot";
    b.dataset.shapeIdx = String(i);
    b.setAttribute("aria-label", `Фигура: ${SKIN_SHAPES[i].name}`);
    b.tabIndex = -1;
    dynamicLobbyHost.appendChild(b);
    skinShapeButtons.push(b);
  }

  function buildDrawState() {
    const players = mp.roomData ? mp.playersList : [];
    const self = mp.selfPlayer;
    const maxOffset = Math.max(0, players.length - VISIBLE_PLAYER_ROWS);
    state.scrollOffset = clamp(state.scrollOffset, 0, maxOffset);

    const curColor = self?.color || SKIN_COLORS[0].hex;
    const curShape = self?.shape || SKIN_SHAPES[0].id;
    const playersMap = mp.roomData?.players || {};

    return {
      mode: activeSpreadMode,
      roomCode: mp.roomCode || state.pendingCode || "",
      connectingText: state.connectingText,
      copiedCode: state.copiedCode,
      bookCoverImage,
      isHost: mp.roomData ? mp.isHost : state.isHostPending,
      hostId: mp.roomData?.hostId || mp.playerId,
      selfId: mp.playerId,
      selfPlayer: self,
      localName: state.localName,
      nameDraft: state.nameFocused ? state.nameDraft : (self?.name || state.localName),
      nameFocused: state.nameFocused,
      selfColorName: getColorName(curColor),
      selfShapeName: getShapeName(curShape),
      players,
      maxPlayers: MAX_PLAYERS,
      scrollOffset: state.scrollOffset,
      skinPickerOpen: state.skinPickerOpen,
      skinColors: SKIN_COLORS,
      skinShapes: SKIN_SHAPES,
      skinError: state.skinError,
      hovered: state.hovered,
      isSkinTakenFn: (col, shp) => isSkinTaken(playersMap, mp.playerId, col, shp),
    };
  }

  function refresh(renderNow = true, which = "both") {
    if (!window.BookTextures) return;
    const drawState = buildDrawState();
    if (which === "both" || which === "left") {
      const lCanvas = window.BookTextures.createLobbyLeftPageTexture(drawState);
      scene.updateTexture("pageNextLeft", lCanvas, false);
    }
    if (which === "both" || which === "right") {
      const rCanvas = window.BookTextures.createLobbyRightPageTexture(drawState);
      scene.updateTexture("pageNextRight", rCanvas, false);
    }
    if (renderNow && scene.engine && scene.sceneState !== "menu") {
      scene.engine.render();
    }
  }

  function updateHotspots() {
    const onMpLobby =
      scene.sceneState === "open" &&
      scene.currentSpread === 1 &&
      activeSpreadMode === "multiplayer";

    scene.placeHotspot(btnCopyCode, LOBBY_UV.copyCode, onMpLobby && Boolean(mp.roomCode));
    scene.placeHotspot(inputPlayerName, LOBBY_UV.playerName, onMpLobby);
    scene.placeHotspot(btnHanger, LOBBY_UV.hangerBtn, onMpLobby);

    const players = onMpLobby && mp.roomData ? mp.playersList : [];
    const showList = onMpLobby && !state.skinPickerOpen;
    const needsScroll = showList && players.length > VISIBLE_PLAYER_ROWS;

    scene.placeHotspot(lobbyScrollZone, LOBBY_UV.scrollZone, needsScroll);
    scene.placeHotspot(btnScrollUp, LOBBY_UV.scrollUp, needsScroll, state.scrollOffset <= 0);
    scene.placeHotspot(
      btnScrollDown,
      LOBBY_UV.scrollDown,
      needsScroll,
      state.scrollOffset >= Math.max(0, players.length - VISIBLE_PLAYER_ROWS)
    );
    const isHostNow = mp.roomData ? mp.isHost : state.isHostPending;
    scene.placeHotspot(btnStartGame, LOBBY_UV.startGame, showList && isHostNow);

    const listX = 148;
    const listY = 322;
    const rowW = players.length > VISIBLE_PLAYER_ROWS ? 684 : 736;
    const rowH = 102;
    const rowGap = 12;
    for (let slot = 0; slot < VISIBLE_PLAYER_ROWS; slot++) {
      const idx = state.scrollOffset + slot;
      const p = showList && idx < players.length ? players[idx] : null;
      const canKick = Boolean(p && mp.isHost && p.id !== mp.playerId);
      if (canKick) {
        const ry = listY + slot * (rowH + rowGap);
        const kbW = 86;
        const kbH = 48;
        const kbX = listX + rowW - 16 - kbW;
        const kbY = ry + (rowH - kbH) * 0.5;
        kickButtons[slot].dataset.targetId = p.id;
        scene.placeHotspot(
          kickButtons[slot],
          { side: "right", u0: kbX / 1024, v0: kbY / 1536, u1: (kbX + kbW) / 1024, v1: (kbY + kbH) / 1536, padX: 3, padY: 3 },
          true
        );
      } else {
        kickButtons[slot].dataset.targetId = "";
        scene.placeHotspot(kickButtons[slot], LOBBY_UV.scrollZone, false);
      }
    }

    const showSkin = onMpLobby && state.skinPickerOpen;
    scene.placeHotspot(btnCloseSkin, LOBBY_UV.closeSkin, showSkin);

    const self = mp.selfPlayer;
    const curColor = self?.color || SKIN_COLORS[0].hex;
    const curShape = self?.shape || SKIN_SHAPES[0].id;
    const playersMap = mp.roomData?.players || {};

    const cStartX = 148, cStartY = 558, cW = 166, cH = 92, cGapX = 24, cGapY = 22;
    for (let i = 0; i < SKIN_COLORS.length; i++) {
      const gx = cStartX + (i % 4) * (cW + cGapX);
      const gy = cStartY + Math.floor(i / 4) * (cH + cGapY);
      const taken = isSkinTaken(playersMap, mp.playerId, SKIN_COLORS[i].hex, curShape);
      scene.placeHotspot(
        skinColorButtons[i],
        { side: "right", u0: gx / 1024, v0: gy / 1536, u1: (gx + cW) / 1024, v1: (gy + cH) / 1536 },
        showSkin,
        taken
      );
    }

    const sStartX = 148, sStartY = 870, sW = 228, sH = 176, sGapX = 26, sGapY = 24;
    for (let i = 0; i < SKIN_SHAPES.length; i++) {
      const gx = sStartX + (i % 3) * (sW + sGapX);
      const gy = sStartY + Math.floor(i / 3) * (sH + sGapY);
      const taken = isSkinTaken(playersMap, mp.playerId, curColor, SKIN_SHAPES[i].id);
      scene.placeHotspot(
        skinShapeButtons[i],
        { side: "right", u0: gx / 1024, v0: gy / 1536, u1: (gx + sW) / 1024, v1: (gy + sH) / 1536 },
        showSkin,
        taken
      );
    }
  }

  function setHover(key, side) {
    if (scene.sceneState !== "open" || scene.currentSpread !== 1 || activeSpreadMode !== "multiplayer") return;
    if (state.hovered === key) return;
    state.hovered = key;
    refresh(true, side);
  }

  btnCopyCode.addEventListener("pointerenter", () => setHover("copy-code", "left"));
  btnCopyCode.addEventListener("pointerleave", () => {
    if (state.hovered === "copy-code") setHover(null, "left");
  });
  btnCopyCode.addEventListener("click", async () => {
    const code = mp.roomCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      showToast(`Код комнаты: ${code}`);
    }
    state.copiedCode = true;
    refresh(true, "left");
    setTimeout(() => {
      state.copiedCode = false;
      if (scene.currentSpread === 1 && activeSpreadMode === "multiplayer") {
        refresh(true, "left");
      }
    }, 1300);
  });

  // Живое редактирование «Ваше имя»
  let nameDebounceTimer = null;
  function commitPlayerName() {
    const val = inputPlayerName.value.trim().slice(0, 20);
    if (!val) return;
    state.localName = val;
    localStorage.setItem("oinakitap_nickname", val);
    mp.updateNickname(val);
  }

  inputPlayerName.addEventListener("focus", () => {
    state.nameFocused = true;
    state.nameDraft = inputPlayerName.value;
    refresh(true, "right");
  });
  inputPlayerName.addEventListener("blur", () => {
    state.nameFocused = false;
    commitPlayerName();
    refresh(true, "both");
  });
  inputPlayerName.addEventListener("input", () => {
    const val = inputPlayerName.value.slice(0, 20);
    inputPlayerName.value = val;
    state.nameDraft = val;
    state.localName = val || state.localName;
    refresh(true, "both");
    if (nameDebounceTimer) clearTimeout(nameDebounceTimer);
    nameDebounceTimer = setTimeout(commitPlayerName, 240);
  });
  inputPlayerName.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      commitPlayerName();
      inputPlayerName.blur();
    }
  });

  // Круглая кнопка вешалки (выбор скина)
  btnHanger.addEventListener("pointerenter", () => setHover("hanger", "right"));
  btnHanger.addEventListener("pointerleave", () => {
    if (state.hovered === "hanger") setHover(null, "right");
  });
  btnHanger.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 1 || activeSpreadMode !== "multiplayer") return;
    state.skinPickerOpen = !state.skinPickerOpen;
    state.skinError = "";
    state.hovered = null;
    refresh(true, "right");
    updateHotspots();
  });

  btnCloseSkin.addEventListener("pointerenter", () => setHover("close-skin", "right"));
  btnCloseSkin.addEventListener("pointerleave", () => {
    if (state.hovered === "close-skin") setHover(null, "right");
  });
  btnCloseSkin.addEventListener("click", () => {
    state.skinPickerOpen = false;
    state.skinError = "";
    state.hovered = null;
    refresh(true, "right");
    updateHotspots();
  });

  // Скролл списка участников (до 16 человек)
  function scrollPlayersBy(delta) {
    const players = mp.roomData ? mp.playersList : [];
    const maxOff = Math.max(0, players.length - VISIBLE_PLAYER_ROWS);
    const next = clamp(state.scrollOffset + delta, 0, maxOff);
    if (next === state.scrollOffset) return;
    state.scrollOffset = next;
    refresh(true, "right");
    updateHotspots();
  }

  lobbyScrollZone.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      scrollPlayersBy(e.deltaY > 0 ? 1 : -1);
    },
    { passive: false }
  );
  btnScrollUp.addEventListener("click", () => scrollPlayersBy(-1));
  btnScrollDown.addEventListener("click", () => scrollPlayersBy(1));

  // Кнопка «Начать игру» снизу посередине правой страницы
  btnStartGame.addEventListener("pointerenter", () => setHover("start-game", "right"));
  btnStartGame.addEventListener("pointerleave", () => {
    if (state.hovered === "start-game") setHover(null, "right");
  });
  btnStartGame.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 1 || activeSpreadMode !== "multiplayer") {
      return;
    }
    if (!mp.roomCode) {
      showToast("Подождите, комната ещё создаётся...", 2000);
      return;
    }
    if (!mp.isHost) {
      showToast("Только администратор может начать игру", 2400);
      return;
    }
    // Хост генерирует синхронный план из 7 раундов (7 уникальных фактов + модификаторы)
    const bookId = mp.roomData?.bookId || "chemistry";
    const gameConfig = buildMatchSchedule(getCachedOrDefaultBook(bookId), TOTAL_ROUNDS);
    onStartGame?.({ gameConfig });
    mp.startGame(gameConfig).catch((err) => console.error(err));
  });

  // Кнопки «Кик» (админ)
  for (let slot = 0; slot < VISIBLE_PLAYER_ROWS; slot++) {
    const btn = kickButtons[slot];
    btn.addEventListener("pointerenter", () => setHover(`kick-${slot}`, "right"));
    btn.addEventListener("pointerleave", () => {
      if (state.hovered === `kick-${slot}`) setHover(null, "right");
    });
    btn.addEventListener("click", () => {
      const targetId = btn.dataset.targetId;
      if (targetId) mp.kickPlayer(targetId);
    });
  }

  // Палитра цветов скина
  for (let i = 0; i < SKIN_COLORS.length; i++) {
    const btn = skinColorButtons[i];
    const col = SKIN_COLORS[i];
    btn.addEventListener("pointerenter", () => setHover(`skin-color-${i}`, "right"));
    btn.addEventListener("pointerleave", () => {
      if (state.hovered === `skin-color-${i}`) setHover(null, "right");
    });
    btn.addEventListener("click", async () => {
      const self = mp.selfPlayer;
      if (!self) return;
      if (isSkinTaken(mp.roomData?.players, mp.playerId, col.hex, self.shape)) return;
      state.skinError = "";
      const res = await mp.updateSkin(col.hex, self.shape);
      if (!res.ok) {
        state.skinError = res.error || "Этот скин уже занят";
        refresh(true, "right");
      }
    });
  }

  // Палитра форм фигур скина
  for (let i = 0; i < SKIN_SHAPES.length; i++) {
    const btn = skinShapeButtons[i];
    const shp = SKIN_SHAPES[i];
    btn.addEventListener("pointerenter", () => setHover(`skin-shape-${i}`, "right"));
    btn.addEventListener("pointerleave", () => {
      if (state.hovered === `skin-shape-${i}`) setHover(null, "right");
    });
    btn.addEventListener("click", async () => {
      const self = mp.selfPlayer;
      if (!self) return;
      if (isSkinTaken(mp.roomData?.players, mp.playerId, self.color, shp.id)) return;
      state.skinError = "";
      const res = await mp.updateSkin(self.color, shp.id);
      if (!res.ok) {
        state.skinError = res.error || "Этот скин уже занят";
        refresh(true, "right");
      }
    });
  }

  // События Firebase RTDB
  mp.listeners.onRoomUpdate = () => {
    if (activeSpreadMode !== "multiplayer") return;
    if (mp.selfPlayer && !state.nameFocused) {
      state.localName = mp.selfPlayer.name || state.localName;
      state.nameDraft = state.localName;
      inputPlayerName.value = state.localName;
    }
    onPlayersChanged?.(mp.playersList, mp.playerId);
    refresh(true, "both");
    updateHotspots();
  };

  mp.listeners.onGameStarted = (roomData) => {
    if (activeSpreadMode !== "multiplayer") return;
    onStartGame?.({ gameConfig: roomData?.game || null });
  };

  mp.listeners.onKicked = () => {
    showToast("Администратор исключил вас из комнаты", 3200);
    onForceReturnSpread0?.();
  };

  mp.listeners.onRoomClosed = () => {
    showToast("Разорвано соединение с хостом", 3600);
    onForceReturnSpread0?.();
  };

  /**
   * Проверяет и входит в комнату ДО перелистывания страницы:
   * если комната не найдена (или игрок кикнут / нет мест), возвращает { ok: false, error }
   * и страница НЕ перелистывается.
   */
  async function joinBeforeFlip({ joinCode }) {
    const seq = ++activeConnectSeq;
    const savedNick = (localStorage.getItem("oinakitap_nickname") || "").trim();

    let res;
    try {
      res = await mp.joinRoom({ code: joinCode, nickname: savedNick || "" });
    } catch (err) {
      console.error(err);
      return { ok: false, error: "Ошибка сети Firebase" };
    }

    if (seq !== activeConnectSeq) {
      if (res?.ok && mp.roomCode) mp.leaveRoom();
      return { ok: false, cancelled: true };
    }

    if (!res || !res.ok) {
      return { ok: false, error: res?.error || "Комната не найдена" };
    }

    activeSpreadMode = "multiplayer";
    state.copiedCode = false;
    state.scrollOffset = 0;
    state.skinPickerOpen = false;
    state.skinError = "";
    state.isHostPending = false;
    state.pendingCode = res.code;
    state.connectingText = "";
    state.localName = mp.selfPlayer?.name || savedNick || "Игрок";
    state.nameDraft = state.localName;
    inputPlayerName.value = state.localName;

    refresh(false, "both");
    return { ok: true, code: res.code };
  }

  /**
   * Мгновенно подготавливает 2-й разворот и запускает создание комнаты в фоне.
   */
  function enterMode({ mode, mpAction, joinCode, bookId }) {
    if (mode === "solo") {
      activeSpreadMode = "solo";
      refresh(false, "both");
      return;
    }

    const seq = ++activeConnectSeq;
    const savedNick = (localStorage.getItem("oinakitap_nickname") || "").trim();
    const isCreate = mpAction === "create";

    activeSpreadMode = "multiplayer";
    state.copiedCode = false;
    state.scrollOffset = 0;
    state.skinPickerOpen = false;
    state.skinError = "";
    state.isHostPending = isCreate;
    state.pendingCode = isCreate ? "" : joinCode;
    state.connectingText = isCreate ? "Генерация кода..." : `Вход в ${joinCode}...`;
    state.localName = savedNick || (isCreate ? "Игрок 1" : "Игрок");
    state.nameDraft = state.localName;
    inputPlayerName.value = state.localName;

    refresh(false, "both");

    const promise = isCreate
      ? mp.createRoom({ bookId, nickname: state.localName })
      : mp.joinRoom({ code: joinCode, nickname: savedNick || "" });

    promise
      .then((res) => {
        if (seq !== activeConnectSeq) {
          if (res.ok && mp.roomCode) mp.leaveRoom();
          return;
        }
        if (!res.ok) {
          const msg = res.error || "Ошибка подключения";
          onJoinError?.(msg);
          showToast(msg, 3000);
          onForceReturnSpread0?.();
          return;
        }
        state.pendingCode = res.code;
        if (mp.selfPlayer && !state.nameFocused) {
          state.localName = mp.selfPlayer.name || state.localName;
          state.nameDraft = state.localName;
          inputPlayerName.value = state.localName;
        }
        refresh(true, "both");
        updateHotspots();
      })
      .catch((err) => {
        if (seq !== activeConnectSeq) return;
        console.error(err);
        onJoinError?.("Ошибка сети Firebase");
        showToast("Ошибка сети Firebase", 3000);
        onForceReturnSpread0?.();
      });
  }

  function handleBackPress() {
    if (state.skinPickerOpen) {
      state.skinPickerOpen = false;
      state.skinError = "";
      refresh(true, "right");
      updateHotspots();
      return true; // consumed
    }
    leaveAndReset();
    return false; // let main flip back to Spread 0
  }

  function leaveAndReset() {
    activeConnectSeq++;
    state.skinPickerOpen = false;
    state.hovered = null;
    state.nameFocused = false;
    if (mp.roomCode) mp.leaveRoom();
  }

  return {
    state,
    getActiveMode: () => activeSpreadMode,
    clearActiveMode: () => {
      activeSpreadMode = null;
    },
    setCoverImage(img) {
      bookCoverImage = img;
      if (activeSpreadMode === "multiplayer") {
        refresh(scene.sceneState !== "menu" && scene.currentSpread === 1, "left");
      }
    },
    enterMode,
    joinBeforeFlip,
    handleBackPress,
    leaveAndReset,
    refresh,
    updateHotspots,
    resetInteractiveOverlays() {
      state.skinPickerOpen = false;
      state.hovered = null;
      state.nameFocused = false;
    },
  };
}
