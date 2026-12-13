import { showToast } from "./shared/toast.js";
import { parseRoute, navigateTo } from "./shared/router.js";
import { initMobileLandscapeManager } from "./shared/mobile-landscape.js";
import { BookSceneController, BACK_ARROW_UV } from "./book/book-scene.js";
import { createMenuController } from "./menu/menu.js";
import { preloadBookCovers } from "./gamemode/books.js";
import { createGameModeController } from "./gamemode/gamemode.js";
import { MultiplayerClient } from "./multiplayer/firebase-client.js";
import { createMultiplayerLobbyController } from "./multiplayer/lobby.js";
import { createGameplayController } from "./gameplay/gameplay.js";
import { fetchBookContent, getCachedOrDefaultBook } from "./gameplay/books-repository.js";
import { subscribeCommunityBooks } from "./editor/community-books.js";
import { createBookEditorController } from "./editor/book-editor.js";
import { createBookInspectorController } from "./editor/book-inspector.js";
import { createRedactedController } from "./redacted/redacted.js";
import { createHelpBookController } from "./help/help-book.js";
import { soundtrack } from "./audio/soundtrack.js";

const btnBookBack = document.getElementById("btn-book-back");
const mp = new MultiplayerClient();
const mobileLandscape = initMobileLandscapeManager();

let menu = null;
let gameMode = null;
let lobby = null;
let gameplay = null;
let redacted = null;
let bookEditor = null;
let bookInspector = null;
let helpBook = null;

function syncAllHotspots() {
  scene.placeHotspot(btnBookBack, BACK_ARROW_UV, scene.sceneState === "open");
  gameMode?.updateHotspots();
  lobby?.updateHotspots();
  helpBook?.updateHotspots();
}

const scene = new BookSceneController({
  onStateChange: syncAllHotspots,
  onMenuVisibility: (visible) => menu?.setMenuVisible(visible),
});

bookInspector = createBookInspectorController();

helpBook = createHelpBookController({
  scene,
  onLanguageChanged: () => {
    if (!helpBook.isActive()) {
      gameMode?.refresh(true);
      lobby?.refresh?.(true, "both");
    }
  },
  onSwitchToPlay: () => {
    const from = helpBook.getCurrentCanvases();
    helpBook.deactivate();
    lobby.clearActiveMode();
    gameMode.resetHover();
    gameMode.setJoinError("", false);
    navigateTo("/play");
    if (from && window.BookTextures) {
      const toLeft = window.BookTextures.createSetupLeftPageTexture(gameMode.state);
      const toRight = window.BookTextures.createSetupRightPageTexture(gameMode.state);
      scene.flipBetweenCanvases({
        direction: 1,
        fromLeft: from.leftCanvas,
        fromRight: from.rightCanvas,
        toLeft,
        toRight,
        onComplete: () => {
          gameMode.refresh(true);
          syncAllHotspots();
        },
      });
    } else {
      gameMode.refresh(true);
      syncAllHotspots();
    }
  },
});

bookEditor = createBookEditorController({
  onPublished: (book) => {
    if (book?.id) {
      gameMode?.selectBookById(book.id);
    }
    if (parseRoute().view === "editor") {
      navigateTo(scene.sceneState === "menu" ? "/" : "/play", { replace: true });
    }
  },
  onClose: () => {
    if (parseRoute().view === "editor") {
      navigateTo(scene.sceneState === "menu" ? "/" : "/play", { replace: true });
    }
  },
});

menu = createMenuController({
  canOpenSettings: () => scene.sceneState === "menu" || gameplay?.isPauseMenuOpen() || redacted?.isActive(),
  onPlay: () => {
    mobileLandscape?.requestFullscreenLandscape();
    navigateTo("/play");
    scene.enterBook(() => {
      helpBook.deactivate();
      lobby.clearActiveMode();
      gameMode.resetHover();
      gameMode.setJoinError("", false);
      gameMode.refresh(false);
    });
  },
  onHelp: () => {
    mobileLandscape?.requestFullscreenLandscape();
    scene.enterBook(() => {
      lobby.leaveAndReset();
      lobby.clearActiveMode();
      helpBook.enter(0);
    });
  },
  onBeforeExit: () => {
    lobby.leaveAndReset();
  },
  onLanguageChanged: () => {
    if (helpBook?.isActive()) {
      helpBook.refresh(true);
      helpBook.updateHotspots();
    } else {
      gameMode?.refresh(true);
      lobby?.refresh?.(true, "both");
    }
  },
});

redacted = createRedactedController({
  mp,
  onExitToMenu: () => {
    soundtrack.setMood("menu");
    lobby.leaveAndReset();
    lobby.resetInteractiveOverlays();
    navigateTo("/play");
    if (scene.currentSpread === 1 && scene.sceneState === "open") {
      scene.flipToSpread(0, () => lobby.clearActiveMode());
    } else {
      lobby.clearActiveMode();
    }
  },
});

gameMode = createGameModeController({
  scene,
  isSuppressed: () => Boolean(helpBook?.isActive()),
  onOpenEditor: () => {
    navigateTo("/editor");
    bookEditor.open(true);
  },
  onInspectBook: (bookId) => {
    bookInspector.open(bookId);
  },
  onContinue: async (selection) => {
    gameMode.resetHover();
    if (selection.mode === "solo") {
      lobby.leaveAndReset();
      lobby.clearActiveMode();
      const bId = selection.bookId || "chemistry";
      if (selection.gameMode === "redacted") {
        navigateTo(`/solo/${bId}`);
        redacted.start({
          book: getCachedOrDefaultBook(bId),
          players: [],
          selfId: mp.playerId,
          isHost: true,
          totalRounds: 5,
          botCount: Math.max(1, selection.botCount ?? 3),
        });
        return;
      }
      navigateTo(`/solo/${bId}`);
      gameplay.start({
        players: [],
        selfId: mp.playerId,
        bookId: bId,
        botsConfig: {
          count: selection.botCount ?? 3,
          difficulty: selection.botDifficulty || "medium",
        },
      });
      return;
    }

    if (selection.mode === "multiplayer" && selection.mpAction === "join") {
      gameMode.setJoining(true);
      const res = await lobby.joinBeforeFlip({ joinCode: selection.joinCode });
      gameMode.setJoining(false);
      if (!res.ok) {
        if (!res.cancelled) {
          const msg = res.error || "Комната не найдена";
          gameMode.setJoinError(msg, true);
          showToast(msg, 3000);
        }
        return;
      }
      navigateTo(`/room/${res.code}`);
      lobby.resetInteractiveOverlays();
      scene.flipToSpread(1);
      return;
    }

    lobby.resetInteractiveOverlays();
    lobby.enterMode(selection);
    scene.flipToSpread(1);
  },
});

gameplay = createGameplayController({
  onExit: () => {
    menu.closeSettings();
    lobby.leaveAndReset();
    lobby.resetInteractiveOverlays();
    navigateTo("/play");
    if (scene.currentSpread === 1 && scene.sceneState === "open") {
      scene.flipToSpread(0, () => lobby.clearActiveMode());
    } else {
      lobby.clearActiveMode();
    }
  },
  onLookChange: (look) => {
    mp.updateLook(look);
  },
  onScoreChange: (score) => {
    mp.updateScore(score);
  },
  onSubmitAnswer: (qIdx, optIdx, earnedPoints) => {
    mp.submitQuizAnswer(qIdx, optIdx, earnedPoints);
  },
  onReportCaught: (targetId) => {
    mp.reportCaughtCheater(targetId);
  },
  onReportBait: (targetId) => {
    mp.reportBaitTriggered(targetId);
  },
  onResetQuiz: () => {
    mp.resetQuizProgress();
  },
  onStatsChange: (stats) => {
    mp.updatePlayerStats(stats);
  },
  onOpenSettings: () => {
    menu.openSettings();
  },
});

lobby = createMultiplayerLobbyController({
  scene,
  mp,
  onOpenEditor: () => {
    bookEditor.open(true);
  },
  onInspectBook: (bookId) => {
    bookInspector.open(bookId);
  },
  onRoomCodeReady: (code) => {
    if (code) navigateTo(`/room/${code}`, { replace: true });
  },
  onJoinError: (msg) => gameMode.setJoinError(msg, false),
  onForceReturnSpread0: () => {
    if (gameplay.isActive()) {
      gameplay.stop();
    }
    if (redacted.isActive()) {
      redacted.stop();
      soundtrack.setMood("menu");
    }
    lobby.resetInteractiveOverlays();
    navigateTo("/play", { replace: true });
    if (scene.currentSpread === 1 && (scene.sceneState === "open" || scene.sceneState === "flipping")) {
      scene.flipToSpread(0, () => lobby.clearActiveMode());
    } else {
      lobby.clearActiveMode();
    }
  },
  onStartGame: ({ gameConfig = null } = {}) => {
    const mode = gameConfig?.gameMode || mp.roomData?.settings?.gameMode || "classic";
    const bookId = gameConfig?.bookId || mp.roomData?.bookId || "chemistry";
    if (mode === "redacted") {
      if (redacted.isActive()) return;
      if (gameplay.isActive()) gameplay.stop();
      redacted.start({
        book: getCachedOrDefaultBook(bookId),
        players: mp.playersList,
        selfId: mp.playerId,
        isHost: mp.isHost,
        totalRounds: gameConfig?.totalRounds || mp.roomData?.settings?.totalRounds || 5,
      });
      return;
    }
    if (gameplay.isActive()) return;
    gameplay.start({
      players: mp.playersList,
      selfId: mp.playerId,
      bookId,
      gameConfig,
    });
  },
  onPlayersChanged: (players, selfId) => {
    if (gameplay.isActive()) {
      gameplay.updatePlayers(players, selfId);
    }
    if (redacted.isActive()) {
      redacted.updatePlayers(players);
    }
  },
  onRedactedUpdate: (redactedData) => {
    if (redacted.isActive()) {
      redacted.handleRemoteState(redactedData);
    }
  },
});

function handleBackAction() {
  if (scene.sceneState !== "open") return;
  if (helpBook.isActive()) {
    const consumed = helpBook.handleBackPress();
    if (!consumed) {
      navigateTo("/");
      scene.exitToMenu(() => {
        helpBook.deactivate();
      });
    }
    return;
  }
  if (scene.currentSpread === 1) {
    const consumed = lobby.handleBackPress();
    if (!consumed) {
      navigateTo("/play");
      scene.flipToSpread(0, () => lobby.clearActiveMode());
    }
  } else {
    lobby.leaveAndReset();
    navigateTo("/");
    scene.exitToMenu(() => {
      gameMode.resetHover();
      gameMode.refresh(false);
    });
  }
}

async function applyRoute(route) {
  if (!route) return;
  if (route.view === "menu") {
    if (bookEditor.isOpen()) bookEditor.close();
    if (bookInspector.isOpen()) bookInspector.close();
    if (gameplay.isActive()) gameplay.stop();
    lobby.leaveAndReset();
    if (scene.sceneState !== "menu") {
      scene.exitToMenu(() => gameMode.refresh(false));
    }
    return;
  }

  if (route.view === "editor") {
    if (gameplay.isActive()) gameplay.stop();
    if (scene.sceneState === "menu") {
      scene.enterBook(() => gameMode.refresh(false));
    }
    bookEditor.open(true);
    return;
  }

  if (route.view === "play") {
    if (bookEditor.isOpen()) bookEditor.close();
    if (gameplay.isActive()) gameplay.stop();
    if (scene.sceneState === "menu") {
      scene.enterBook(() => {
        lobby.clearActiveMode();
        gameMode.refresh(false);
      });
    } else if (scene.currentSpread === 1 && scene.sceneState === "open") {
      lobby.leaveAndReset();
      scene.flipToSpread(0, () => lobby.clearActiveMode());
    }
    return;
  }

  if (route.view === "solo") {
    const bId = route.bookId || "chemistry";
    await fetchBookContent(bId).catch(() => {});
    if (scene.sceneState === "menu") {
      scene.applyTransition(1);
      scene.sceneState = "open";
      scene.canvas.classList.add("is-visible");
      menu.setMenuVisible(false);
    }
    gameplay.start({
      players: [],
      selfId: mp.playerId,
      bookId: bId,
      botsConfig: {
        count: gameMode?.state?.botCount ?? 3,
        difficulty: gameMode?.state?.botDifficulty || "medium",
      },
    });
    return;
  }

  if (route.view === "room" && route.code) {
    if (mp.roomCode === route.code && scene.currentSpread === 1) return;
    if (gameplay.isActive()) gameplay.stop();

    // Open the 3D book cleanly, then join the room from the URL!
    if (scene.sceneState === "menu") {
      scene.applyTransition(1);
      scene.sceneState = "open";
      scene.canvas.classList.add("is-visible");
      menu.setMenuVisible(false);
      syncAllHotspots();
    }

    gameMode.state.selectedMode = "multiplayer";
    gameMode.state.mpAction = "join";
    gameMode.state.joinCode = route.code;
    const joinInput = document.getElementById("input-join-code");
    if (joinInput) joinInput.value = route.code;

    gameMode.setJoining(true);
    const res = await lobby.joinBeforeFlip({ joinCode: route.code });
    gameMode.setJoining(false);

    if (!res.ok) {
      const msg = res.error || `Комната ${route.code} не найдена`;
      gameMode.setJoinError(msg, true);
      showToast(msg, 3400);
      navigateTo("/play", { replace: true });
      return;
    }

    lobby.resetInteractiveOverlays();
    scene.flipToSpread(1);
  }
}

btnBookBack.addEventListener("click", handleBackAction);

window.addEventListener("resize", () => scene.handleResize());
window.addEventListener("popstate", () => {
  applyRoute(parseRoute());
});

// Disable native browser right-click menu globally across the app
// (custom right-click / long-press Book Inspector still fires on book hotspots!)
document.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (bookInspector.isOpen()) {
    bookInspector.close();
  } else if (bookEditor.isOpen()) {
    bookEditor.close();
  } else if (menu.isSettingsOpen()) {
    menu.closeSettings();
  } else if (redacted.isActive()) {
    menu.openSettings();
  } else if (gameplay.isActive() && gameplay.isFactZoomOpen()) {
    gameplay.closeFactZoom();
  } else if (gameplay.isActive() && gameplay.isBookReaderOpen()) {
    gameplay.closeBookReader();
  } else if (gameplay.isActive()) {
    gameplay.setPauseMenuOpen(!gameplay.isPauseMenuOpen());
  } else if (scene.sceneState === "open") {
    handleBackAction();
  } else if (scene.sceneState === "entering") {
    lobby.leaveAndReset();
    helpBook.deactivate();
    navigateTo("/");
    scene.exitToMenu(() => gameMode.refresh(false));
  }
});

window.addEventListener("beforeunload", () => {
  if (mp.roomCode) mp.leaveRoom();
});

window.addEventListener("DOMContentLoaded", () => {
  menu.initSettings();
  fetchBookContent("chemistry").catch(() => {});
  fetchBookContent("physics").catch(() => {});

  // Live subscription to Community Textbooks in Firebase RTDB
  subscribeCommunityBooks((list, coversMap) => {
    gameMode.setCommunityBooks(list, coversMap);
    lobby.setCommunityBooks(list, coversMap);
  });

  preloadBookCovers((bookId, img) => {
    gameMode.setCoverImage(bookId, img);
    lobby.setCoverImage(bookId, img);
  });

  if (window.BookEngine && window.BookTextures) {
    scene.ensureEngine();
    gameMode.refresh(false);
    scene.applyTransition(0);
  }

  // Handle direct URL entry (/room/WQZD, /play, /solo/chemistry, /editor)
  const initialRoute = parseRoute();
  if (initialRoute.view !== "menu") {
    applyRoute(initialRoute);
  }
});

window.OinaKitapScene = {
  startPlay: () => {
    menu.closeSettings();
    navigateTo("/play");
    scene.enterBook(() => gameMode.refresh(false));
  },
  returnToMenu: () => {
    navigateTo("/");
    scene.exitToMenu(() => gameMode.refresh(false));
  },
  openEditor: () => bookEditor.open(true),
  inspectBook: (id) => bookInspector.open(id),
  openHelpBook: (spreadIdx = 0) => {
    scene.enterBook(() => {
      lobby.leaveAndReset();
      lobby.clearActiveMode();
      helpBook.enter(spreadIdx);
    });
  },
  flipHelpSpread: (spreadIdx) => helpBook.flipToSpread(spreadIdx),
  closeHelpBook: () => {
    if (helpBook.isActive() && scene.sceneState === "open") {
      scene.exitToMenu(() => helpBook.deactivate());
    }
  },
  setCheating: (flag) => gameplay.setCheating(flag),
  setLookAround: (flag) => gameplay.setLookAround(flag),
  panCamera: (yaw, pitch) => gameplay.panCamera(yaw, pitch),
  getClassmateScreenCenter: (id) => gameplay.getClassmateScreenCenter(id),
  forceModifierForTest: (id) => gameplay.forceModifierForTest(id),
  jumpToEndForTest: () => gameplay.jumpToEndForTest(),
  finishReadingNow: () => gameplay.finishReadingNow(),
  openFactZoom: () => gameplay.openFactZoom(),
  closeFactZoom: () => gameplay.closeFactZoom(),
  startRedactedTest: (bookId = "chemistry", totalRounds = 3) => {
    if (gameplay.isActive()) gameplay.stop();
    redacted.start({
      book: getCachedOrDefaultBook(bookId),
      players: [{ id: mp.playerId, name: "Вы", color: "#c43e3a", shape: "circle" }],
      selfId: mp.playerId,
      isHost: true,
      totalRounds,
    });
  },
  getState: () => ({
    pathname: window.location.pathname,
    sceneState: scene.sceneState,
    currentSpread: scene.currentSpread,
    activeSpreadMode: lobby.getActiveMode(),
    gameplayActive: gameplay.isActive(),
    factZoomOpen: gameplay.isFactZoomOpen(),
    redactedActive: redacted.isActive(),
    redacted: redacted.getState(),
    lookingAround: gameplay.isLookingAround(),
    pauseMenuOpen: gameplay.isPauseMenuOpen(),
    editorOpen: bookEditor.isOpen(),
    inspectorOpen: bookInspector.isOpen(),
    helpBookOpen: helpBook.isActive(),
    helpSpreadIndex: helpBook.getSpreadIndex(),
    round: gameplay.getRoundState(),
    localSeatIndex: gameplay.getLocalSeatIndex(),
    isHost: mp.isHost,
    roomCode: mp.roomCode,
    playersCount: mp.playersList.length,
    skinPickerOpen: lobby.state.skinPickerOpen,
    ...gameMode.state,
  }),
};
