import { clamp } from "../shared/easing.js";
import { sound } from "../audio/sound-engine.js";
import { attachLongPressContextMenu } from "../shared/long-press.js";

const SETUP_UV = {
  matchClassic: { side: "left", u0: 132 / 1024, v0: 182 / 1536, u1: 468 / 1024, v1: 236 / 1536, padX: 2, padY: 2 },
  matchRedacted: { side: "left", u0: 486 / 1024, v0: 182 / 1536, u1: 822 / 1024, v1: 236 / 1536, padX: 2, padY: 2 },
  modeSolo: { side: "left", u0: 132 / 1024, v0: 286 / 1536, u1: 822 / 1024, v1: 394 / 1536, padX: 2, padY: 2 },
  botDec: { side: "left", u0: 602 / 1024, v0: 435 / 1536, u1: 658 / 1024, v1: 493 / 1536, padX: 3, padY: 3 },
  botInc: { side: "left", u0: 734 / 1024, v0: 435 / 1536, u1: 790 / 1024, v1: 493 / 1536, padX: 3, padY: 3 },
  botDiffEasy: { side: "left", u0: 192 / 1024, v0: 568 / 1536, u1: 390 / 1024, v1: 648 / 1536, padX: 2, padY: 2 },
  botDiffMedium: { side: "left", u0: 406 / 1024, v0: 568 / 1536, u1: 604 / 1024, v1: 648 / 1536, padX: 2, padY: 2 },
  botDiffHard: { side: "left", u0: 620 / 1024, v0: 568 / 1536, u1: 818 / 1024, v1: 648 / 1536, padX: 2, padY: 2 },
  modeMultiplayer: { side: "left", u0: 132 / 1024, v0: 432 / 1536, u1: 822 / 1024, v1: 540 / 1536, padX: 2, padY: 2 },
  modeMultiplayerShifted: { side: "left", u0: 132 / 1024, v0: 748 / 1536, u1: 822 / 1024, v1: 856 / 1536, padX: 2, padY: 2 },
  mpCreate: { side: "left", u0: 192 / 1024, v0: 576 / 1536, u1: 818 / 1024, v1: 672 / 1536, padX: 2, padY: 2 },
  mpJoin: { side: "left", u0: 192 / 1024, v0: 706 / 1536, u1: 818 / 1024, v1: 802 / 1536, padX: 2, padY: 2 },
  joinCodeBoxes: { side: "left", u0: 192 / 1024, v0: 912 / 1536, u1: 696 / 1024, v1: 1036 / 1536, padX: 2, padY: 2 },
  bookChemistry: { side: "right", u0: 162 / 1024, v0: 198 / 1536, u1: 498 / 1024, v1: 690 / 1536, padX: 2, padY: 2 },
  bookPhysics: { side: "right", u0: 530 / 1024, v0: 198 / 1536, u1: 866 / 1024, v1: 690 / 1536, padX: 2, padY: 2 },
  communityToggle: { side: "right", u0: 160 / 1024, v0: 736 / 1536, u1: 880 / 1024, v1: 814 / 1536, padX: 2, padY: 2 },
  communityCreate: { side: "right", u0: 290 / 1024, v0: 1152 / 1536, u1: 750 / 1024, v1: 1240 / 1536, padX: 2, padY: 2 },
  communityScrollZone: { side: "right", u0: 160 / 1024, v0: 828 / 1536, u1: 880 / 1024, v1: 1146 / 1536 },
  continueBtn: { side: "right", u0: 536 / 1024, v0: 1316 / 1536, u1: 918 / 1024, v1: 1414 / 1536, padX: 4, padY: 4 },
};

const VISIBLE_COMM_ROWS = 3;

function attachInspectTrigger(el, getBookId, onInspectBook) {
  if (!el) return;
  attachLongPressContextMenu(el, () => {
    const id = getBookId();
    if (id) onInspectBook?.(id);
  });
}

/**
 * Controls Spread 1: Game Mode ("Одиночный" / "Мультиплеер"), Book Picker ("Выбор книги" +
 * live "Учебники сообщества" + Right-Click/Long-Press Book Inspector), validation, and "Продолжить".
 */
export function createGameModeController({ scene, isSuppressed, onContinue, onOpenEditor, onInspectBook }) {
  const btnModeSolo = document.getElementById("btn-mode-solo");
  const btnModeMultiplayer = document.getElementById("btn-mode-multiplayer");
  const btnMpCreate = document.getElementById("btn-mp-create");
  const btnMpJoin = document.getElementById("btn-mp-join");
  const inputJoinCode = document.getElementById("input-join-code");
  const btnBookChemistry = document.getElementById("btn-book-chemistry");
  const btnBookPhysics = document.getElementById("btn-book-physics");
  const btnCommunityToggle = document.getElementById("btn-community-toggle");
  const btnCommunityCreate = document.getElementById("btn-community-create");
  const btnBookContinue = document.getElementById("btn-book-continue");
  const bookHotspotsRoot = document.getElementById("book-hotspots");

  const state = {
    gameMode: "classic", // 'classic' | 'redacted' (selectable directly on Spread 1 & changeable in Lobby!)
    selectedMode: null, // 'solo' (Игра с ботами) | 'multiplayer' | null
    botCount: 3, // 0..15
    botDifficulty: "medium", // 'easy' | 'medium' | 'hard'
    mpAction: null, // 'create' | 'join' | null
    joinCode: "",
    joinCodeFocused: false,
    joinError: "",
    joining: false,
    selectedBook: null,
    communityExpanded: false,
    communityBooks: [],
    communityCovers: new Map(),
    communityScrollOffset: 0,
    hovered: null,
    bookCoverImage: null,
    bookCovers: {},
    canContinue: false,
  };

  // Dynamic bot setup hotspots (0..15 count & 3 difficulties)
  const makeLeftBtn = (id, label) => {
    const b = document.createElement("button");
    b.id = id;
    b.type = "button";
    b.className = "book-hotspot";
    b.setAttribute("aria-label", label);
    b.tabIndex = -1;
    bookHotspotsRoot.appendChild(b);
    return b;
  };
  const btnMatchClassic = makeLeftBtn("btn-setup-mode-classic", "Режим: Классика");
  const btnMatchRedacted = makeLeftBtn("btn-setup-mode-redacted", "Режим: Замазано");
  const btnBotDec = makeLeftBtn("btn-bot-dec", "Уменьшить количество ботов");
  const btnBotInc = makeLeftBtn("btn-bot-inc", "Увеличить количество ботов");
  const btnBotDiffEasy = makeLeftBtn("btn-bot-diff-easy", "Сложность: Лёгкая");
  const btnBotDiffMedium = makeLeftBtn("btn-bot-diff-medium", "Сложность: Средняя");
  const btnBotDiffHard = makeLeftBtn("btn-bot-diff-hard", "Сложность: Сложная");

  // Reusable hotspots for 3 visible community book rows + wheel scroll zone
  const commScrollZone = document.createElement("div");
  commScrollZone.className = "book-hotspot book-scroll-zone";
  commScrollZone.setAttribute("aria-hidden", "true");
  bookHotspotsRoot.appendChild(commScrollZone);

  const commBookButtons = [];
  for (let i = 0; i < VISIBLE_COMM_ROWS; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "book-hotspot";
    b.dataset.commSlot = String(i);
    b.dataset.bookId = "";
    b.setAttribute("aria-label", "Учебник сообщества");
    b.tabIndex = -1;
    bookHotspotsRoot.appendChild(b);
    commBookButtons.push(b);
  }

  function computeCanContinue() {
    if (state.joining) return false;
    if (state.selectedMode === "solo") return Boolean(state.selectedBook);
    if (state.selectedMode === "multiplayer") {
      if (state.mpAction === "create") return Boolean(state.selectedBook);
      if (state.mpAction === "join") return state.joinCode.length === 4;
    }
    return false;
  }

  function refresh(renderNow = true, which = "both") {
    state.canContinue = computeCanContinue();
    if (isSuppressed?.()) return;
    if (!window.BookTextures) return;
    if (which === "both" || which === "left") {
      const leftCanvas = window.BookTextures.createSetupLeftPageTexture(state);
      scene.updateTexture("pageLeftMiddle", leftCanvas, false);
    }
    if (which === "both" || which === "right") {
      const rightCanvas = window.BookTextures.createSetupRightPageTexture(state);
      scene.updateTexture("pageRightMiddle", rightCanvas, false);
    }
    if (renderNow && scene.engine && scene.sceneState !== "menu") {
      scene.engine.render();
    }
  }

  function updateHotspots() {
    const onSetup = !isSuppressed?.() && scene.sceneState === "open" && scene.currentSpread === 0;
    const isBots = onSetup && state.selectedMode === "solo";
    const isMp = onSetup && state.selectedMode === "multiplayer";
    const isJoin = isMp && state.mpAction === "join";
    const booksDisabled = state.selectedMode === "multiplayer" && state.mpAction === "join";

    scene.placeHotspot(btnMatchClassic, SETUP_UV.matchClassic, onSetup && !isJoin);
    scene.placeHotspot(btnMatchRedacted, SETUP_UV.matchRedacted, onSetup && !isJoin);
    scene.placeHotspot(btnModeSolo, SETUP_UV.modeSolo, onSetup);
    scene.placeHotspot(btnBotDec, SETUP_UV.botDec, isBots, state.botCount <= 0);
    scene.placeHotspot(btnBotInc, SETUP_UV.botInc, isBots, state.botCount >= 15);
    scene.placeHotspot(btnBotDiffEasy, SETUP_UV.botDiffEasy, isBots);
    scene.placeHotspot(btnBotDiffMedium, SETUP_UV.botDiffMedium, isBots);
    scene.placeHotspot(btnBotDiffHard, SETUP_UV.botDiffHard, isBots);
    scene.placeHotspot(
      btnModeMultiplayer,
      state.selectedMode === "solo" ? SETUP_UV.modeMultiplayerShifted : SETUP_UV.modeMultiplayer,
      onSetup
    );
    scene.placeHotspot(btnMpCreate, SETUP_UV.mpCreate, isMp);
    scene.placeHotspot(btnMpJoin, SETUP_UV.mpJoin, isMp);
    scene.placeHotspot(inputJoinCode, SETUP_UV.joinCodeBoxes, isJoin);
    scene.placeHotspot(btnBookChemistry, SETUP_UV.bookChemistry, onSetup && !booksDisabled);
    if (btnBookPhysics) {
      scene.placeHotspot(btnBookPhysics, SETUP_UV.bookPhysics, onSetup && !booksDisabled);
    }
    if (btnCommunityToggle) {
      scene.placeHotspot(btnCommunityToggle, SETUP_UV.communityToggle, onSetup && !booksDisabled);
    }
    const showComm = onSetup && !booksDisabled && state.communityExpanded;
    if (btnCommunityCreate) {
      scene.placeHotspot(btnCommunityCreate, SETUP_UV.communityCreate, showComm);
    }
    scene.placeHotspot(
      commScrollZone,
      SETUP_UV.communityScrollZone,
      showComm && state.communityBooks.length > VISIBLE_COMM_ROWS
    );

    const maxOff = Math.max(0, state.communityBooks.length - VISIBLE_COMM_ROWS);
    state.communityScrollOffset = clamp(state.communityScrollOffset, 0, maxOff);
    for (let slot = 0; slot < VISIBLE_COMM_ROWS; slot++) {
      const idx = state.communityScrollOffset + slot;
      const bk = showComm && idx < state.communityBooks.length ? state.communityBooks[idx] : null;
      const btn = commBookButtons[slot];
      if (bk) {
        const ry = 828 + 18 + slot * (90 + 12);
        btn.dataset.bookId = bk.id;
        btn.setAttribute("aria-label", `Учебник сообщества: ${bk.title}`);
        scene.placeHotspot(
          btn,
          { side: "right", u0: 178 / 1024, v0: ry / 1536, u1: 862 / 1024, v1: (ry + 90) / 1536, padX: 2, padY: 1 },
          true
        );
      } else {
        btn.dataset.bookId = "";
        scene.placeHotspot(btn, SETUP_UV.communityScrollZone, false);
      }
    }

    scene.placeHotspot(btnBookContinue, SETUP_UV.continueBtn, onSetup, !computeCanContinue());
  }

  function setHover(key, side) {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    if (state.hovered === key) return;
    state.hovered = key;
    refresh(true, side);
  }

  function bindHover(el, key, side) {
    if (!el) return;
    el.addEventListener("pointerenter", () => setHover(key, side));
    el.addEventListener("pointerleave", () => {
      if (state.hovered === key) setHover(null, side);
    });
  }

  bindHover(btnMatchClassic, "match-classic", "left");
  bindHover(btnMatchRedacted, "match-redacted", "left");
  bindHover(btnModeSolo, "mode-solo", "left");
  bindHover(btnBotDec, "bot-dec", "left");
  bindHover(btnBotInc, "bot-inc", "left");
  bindHover(btnBotDiffEasy, "bot-diff-easy", "left");
  bindHover(btnBotDiffMedium, "bot-diff-medium", "left");
  bindHover(btnBotDiffHard, "bot-diff-hard", "left");
  bindHover(btnModeMultiplayer, "mode-multiplayer", "left");
  bindHover(btnMpCreate, "mp-create", "left");
  bindHover(btnMpJoin, "mp-join", "left");
  bindHover(btnBookChemistry, "book-chemistry", "right");
  bindHover(btnBookPhysics, "book-physics", "right");
  bindHover(btnCommunityToggle, "community-toggle", "right");
  bindHover(btnCommunityCreate, "community-create", "right");
  bindHover(btnBookContinue, "continue", "right");

  function scrollCommunityBy(delta) {
    const maxOff = Math.max(0, state.communityBooks.length - VISIBLE_COMM_ROWS);
    const next = clamp(state.communityScrollOffset + delta, 0, maxOff);
    if (next === state.communityScrollOffset) return;
    state.communityScrollOffset = next;
    refresh(true, "right");
    updateHotspots();
  }

  const onCommWheel = (e) => {
    if (state.communityBooks.length <= VISIBLE_COMM_ROWS) return;
    e.preventDefault();
    scrollCommunityBy(e.deltaY > 0 ? 1 : -1);
  };
  commScrollZone.addEventListener("wheel", onCommWheel, { passive: false });

  commBookButtons.forEach((btn, slot) => {
    bindHover(btn, `comm-book-${slot}`, "right");
    btn.addEventListener("wheel", onCommWheel, { passive: false });
    btn.addEventListener("click", () => {
      const id = btn.dataset.bookId;
      if (id) selectBook(id);
    });
    attachInspectTrigger(btn, () => btn.dataset.bookId, onInspectBook);
  });

  attachInspectTrigger(btnBookChemistry, () => "chemistry", onInspectBook);
  attachInspectTrigger(btnBookPhysics, () => "physics", onInspectBook);

  const bindMatchModeClick = (btn, gm) => {
    btn.addEventListener("click", () => {
      if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
      if (state.selectedMode === "multiplayer" && state.mpAction === "join") return;
      state.gameMode = gm;
      sound.playUiToggle();
      refresh(true, "left");
    });
  };
  bindMatchModeClick(btnMatchClassic, "classic");
  bindMatchModeClick(btnMatchRedacted, "redacted");

  btnBotDec.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0 || state.selectedMode !== "solo") return;
    if (state.botCount <= 0) return;
    state.botCount = clamp(state.botCount - 1, 0, 15);
    sound.playUiClick();
    refresh(true, "left");
    updateHotspots();
  });

  btnBotInc.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0 || state.selectedMode !== "solo") return;
    if (state.botCount >= 15) return;
    state.botCount = clamp(state.botCount + 1, 0, 15);
    sound.playUiClick();
    refresh(true, "left");
    updateHotspots();
  });

  const bindDiffClick = (btn, diffId) => {
    btn.addEventListener("click", () => {
      if (scene.sceneState !== "open" || scene.currentSpread !== 0 || state.selectedMode !== "solo") return;
      state.botDifficulty = diffId;
      sound.playUiClick();
      refresh(true, "left");
    });
  };
  bindDiffClick(btnBotDiffEasy, "easy");
  bindDiffClick(btnBotDiffMedium, "medium");
  bindDiffClick(btnBotDiffHard, "hard");

  btnModeSolo.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    state.selectedMode = "solo";
    state.mpAction = null;
    state.joinError = "";
    refresh(true, "both");
    updateHotspots();
  });

  btnModeMultiplayer.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    state.selectedMode = "multiplayer";
    state.joinError = "";
    refresh(true, "both");
    updateHotspots();
  });

  btnMpCreate.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    state.mpAction = "create";
    state.joinError = "";
    refresh(true, "both");
    updateHotspots();
  });

  btnMpJoin.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    state.mpAction = "join";
    state.joinError = "";
    refresh(true, "both");
    updateHotspots();
    inputJoinCode.focus();
  });

  inputJoinCode.addEventListener("focus", () => {
    state.joinCodeFocused = true;
    refresh(true, "left");
  });

  inputJoinCode.addEventListener("blur", () => {
    state.joinCodeFocused = false;
    refresh(true, "left");
  });

  inputJoinCode.addEventListener("input", () => {
    const clean = inputJoinCode.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
    inputJoinCode.value = clean;
    state.joinCode = clean;
    state.joinError = "";
    refresh(true, "both");
    updateHotspots();
  });

  function triggerContinue() {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    if (!computeCanContinue()) return;
    onContinue?.({
      gameMode: state.gameMode || "classic",
      mode: state.selectedMode,
      botCount: state.botCount,
      botDifficulty: state.botDifficulty,
      mpAction: state.mpAction,
      joinCode: state.joinCode,
      bookId: state.selectedBook || "chemistry",
    });
  }

  inputJoinCode.addEventListener("keydown", (e) => {
    if (e.key === "Enter") triggerContinue();
  });

  function selectBook(bookId) {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    if (state.selectedMode === "multiplayer" && state.mpAction === "join") return;
    state.selectedBook = bookId;
    sound.playUiClick();
    refresh(true, "right");
    updateHotspots();
  }

  btnBookChemistry.addEventListener("click", () => selectBook("chemistry"));
  btnBookPhysics?.addEventListener("click", () => selectBook("physics"));

  btnCommunityToggle?.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    if (state.selectedMode === "multiplayer" && state.mpAction === "join") return;
    state.communityExpanded = !state.communityExpanded;
    sound.playUiClick();
    refresh(true, "right");
    updateHotspots();
  });

  btnCommunityCreate?.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    sound.playUiClick();
    onOpenEditor?.();
  });

  btnBookContinue.addEventListener("click", triggerContinue);

  return {
    state,
    refresh,
    updateHotspots,
    setCoverImage(bookIdOrImg, maybeImg) {
      if (typeof bookIdOrImg === "string") {
        state.bookCovers[bookIdOrImg] = maybeImg;
        if (bookIdOrImg === "chemistry") state.bookCoverImage = maybeImg;
      } else {
        state.bookCoverImage = bookIdOrImg;
        state.bookCovers.chemistry = bookIdOrImg;
      }
      refresh(scene.sceneState !== "menu" && scene.currentSpread === 0, "right");
    },
    setCommunityBooks(list, coversMap) {
      state.communityBooks = Array.isArray(list) ? list : [];
      state.communityCovers = coversMap || new Map();
      refresh(scene.sceneState !== "menu" && scene.currentSpread === 0, "right");
      if (scene.sceneState === "open" && scene.currentSpread === 0) {
        updateHotspots();
      }
    },
    selectBookById(bookId) {
      state.selectedBook = bookId;
      state.communityExpanded = true;
      refresh(scene.sceneState !== "menu" && scene.currentSpread === 0, "right");
      updateHotspots();
    },
    setJoinError(msg, renderNow = false) {
      state.joinError = msg || "";
      refresh(renderNow, "both");
      updateHotspots();
    },
    setJoining(flag) {
      state.joining = Boolean(flag);
      if (state.joining) state.joinError = "";
      refresh(scene.sceneState !== "menu" && scene.currentSpread === 0, "both");
      updateHotspots();
    },
    resetHover() {
      state.hovered = null;
    },
  };
}
