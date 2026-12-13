const SETUP_UV = {
  modeSolo: { side: "left", u0: 132 / 1024, v0: 286 / 1536, u1: 822 / 1024, v1: 394 / 1536, padX: 2, padY: 2 },
  modeMultiplayer: { side: "left", u0: 132 / 1024, v0: 432 / 1536, u1: 822 / 1024, v1: 540 / 1536, padX: 2, padY: 2 },
  mpCreate: { side: "left", u0: 192 / 1024, v0: 576 / 1536, u1: 818 / 1024, v1: 672 / 1536, padX: 2, padY: 2 },
  mpJoin: { side: "left", u0: 192 / 1024, v0: 706 / 1536, u1: 818 / 1024, v1: 802 / 1536, padX: 2, padY: 2 },
  joinCodeBoxes: { side: "left", u0: 192 / 1024, v0: 912 / 1536, u1: 696 / 1024, v1: 1036 / 1536, padX: 2, padY: 2 },
  bookChemistry: { side: "right", u0: 296 / 1024, v0: 253 / 1536, u1: 756 / 1024, v1: 852 / 1536, padX: 2, padY: 2 },
  continueBtn: { side: "right", u0: 536 / 1024, v0: 1316 / 1536, u1: 918 / 1024, v1: 1414 / 1536, padX: 4, padY: 4 },
};

/**
 * Controls Spread 1: Game Mode ("Одиночный" / "Мультиплеер" -> Create/Join + 4-letter code),
 * Book Picker ("Выбор книги"), validation, and "Продолжить".
 */
export function createGameModeController({ scene, onContinue }) {
  const btnModeSolo = document.getElementById("btn-mode-solo");
  const btnModeMultiplayer = document.getElementById("btn-mode-multiplayer");
  const btnMpCreate = document.getElementById("btn-mp-create");
  const btnMpJoin = document.getElementById("btn-mp-join");
  const inputJoinCode = document.getElementById("input-join-code");
  const btnBookChemistry = document.getElementById("btn-book-chemistry");
  const btnBookContinue = document.getElementById("btn-book-continue");

  const state = {
    selectedMode: null, // 'solo' | 'multiplayer' | null
    mpAction: null, // 'create' | 'join' | null
    joinCode: "",
    joinCodeFocused: false,
    joinError: "",
    joining: false,
    selectedBook: null, // 'chemistry' | null
    hovered: null,
    bookCoverImage: null,
    canContinue: false,
  };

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
    const onSetup = scene.sceneState === "open" && scene.currentSpread === 0;
    const isMp = onSetup && state.selectedMode === "multiplayer";
    const isJoin = isMp && state.mpAction === "join";
    const booksDisabled = state.selectedMode === "multiplayer" && state.mpAction === "join";

    scene.placeHotspot(btnModeSolo, SETUP_UV.modeSolo, onSetup);
    scene.placeHotspot(btnModeMultiplayer, SETUP_UV.modeMultiplayer, onSetup);
    scene.placeHotspot(btnMpCreate, SETUP_UV.mpCreate, isMp);
    scene.placeHotspot(btnMpJoin, SETUP_UV.mpJoin, isMp);
    scene.placeHotspot(inputJoinCode, SETUP_UV.joinCodeBoxes, isJoin);
    scene.placeHotspot(btnBookChemistry, SETUP_UV.bookChemistry, onSetup && !booksDisabled);
    scene.placeHotspot(btnBookContinue, SETUP_UV.continueBtn, onSetup, !computeCanContinue());
  }

  function setHover(key, side) {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    if (state.hovered === key) return;
    state.hovered = key;
    refresh(true, side);
  }

  function bindHover(el, key, side) {
    el.addEventListener("pointerenter", () => setHover(key, side));
    el.addEventListener("pointerleave", () => {
      if (state.hovered === key) setHover(null, side);
    });
  }

  bindHover(btnModeSolo, "mode-solo", "left");
  bindHover(btnModeMultiplayer, "mode-multiplayer", "left");
  bindHover(btnMpCreate, "mp-create", "left");
  bindHover(btnMpJoin, "mp-join", "left");
  bindHover(btnBookChemistry, "book-chemistry", "right");
  bindHover(btnBookContinue, "continue", "right");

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
      mode: state.selectedMode,
      mpAction: state.mpAction,
      joinCode: state.joinCode,
      bookId: state.selectedBook || "chemistry",
    });
  }

  inputJoinCode.addEventListener("keydown", (e) => {
    if (e.key === "Enter") triggerContinue();
  });

  btnBookChemistry.addEventListener("click", () => {
    if (scene.sceneState !== "open" || scene.currentSpread !== 0) return;
    if (state.selectedMode === "multiplayer" && state.mpAction === "join") return;
    state.selectedBook = "chemistry";
    refresh(true, "right");
    updateHotspots();
  });

  btnBookContinue.addEventListener("click", triggerContinue);

  return {
    state,
    refresh,
    updateHotspots,
    setCoverImage(img) {
      state.bookCoverImage = img;
      refresh(scene.sceneState !== "menu" && scene.currentSpread === 0, "right");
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
