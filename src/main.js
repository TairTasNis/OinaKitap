import { showToast } from "./shared/toast.js";
import { BookSceneController, BACK_ARROW_UV } from "./book/book-scene.js";
import { createMenuController } from "./menu/menu.js";
import { preloadBookCovers } from "./gamemode/books.js";
import { createGameModeController } from "./gamemode/gamemode.js";
import { MultiplayerClient } from "./multiplayer/firebase-client.js";
import { createMultiplayerLobbyController } from "./multiplayer/lobby.js";
import { createGameplayController } from "./gameplay/gameplay.js";
import { fetchBookContent } from "./gameplay/books-repository.js";

const btnBookBack = document.getElementById("btn-book-back");
const mp = new MultiplayerClient();

let menu = null;
let gameMode = null;
let lobby = null;
let gameplay = null;

function syncAllHotspots() {
  scene.placeHotspot(btnBookBack, BACK_ARROW_UV, scene.sceneState === "open");
  gameMode?.updateHotspots();
  lobby?.updateHotspots();
}

const scene = new BookSceneController({
  onStateChange: syncAllHotspots,
  onMenuVisibility: (visible) => menu?.setMenuVisible(visible),
});

menu = createMenuController({
  canOpenSettings: () => scene.sceneState === "menu" || gameplay?.isPauseMenuOpen(),
  onPlay: () => {
    scene.enterBook(() => {
      lobby.clearActiveMode();
      gameMode.resetHover();
      gameMode.setJoinError("", false);
    });
  },
  onBeforeExit: () => {
    lobby.leaveAndReset();
  },
});

gameMode = createGameModeController({
  scene,
  onContinue: async (selection) => {
    gameMode.resetHover();
    if (selection.mode === "solo") {
      lobby.leaveAndReset();
      lobby.clearActiveMode();
      gameplay.start({
        players: [],
        selfId: mp.playerId,
        bookId: selection.bookId || "chemistry",
      });
      return;
    }

    // При входе по коду сначала проверяем комнату: если её нет — страница НЕ перелистывается!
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
  onOpenSettings: () => {
    menu.openSettings();
  },
});

lobby = createMultiplayerLobbyController({
  scene,
  mp,
  onJoinError: (msg) => gameMode.setJoinError(msg, false),
  onForceReturnSpread0: () => {
    if (gameplay.isActive()) {
      gameplay.stop();
    }
    lobby.resetInteractiveOverlays();
    if (scene.currentSpread === 1 && (scene.sceneState === "open" || scene.sceneState === "flipping")) {
      scene.flipToSpread(0, () => lobby.clearActiveMode());
    } else {
      lobby.clearActiveMode();
    }
  },
  onStartGame: ({ gameConfig = null } = {}) => {
    if (gameplay.isActive()) return;
    gameplay.start({
      players: mp.playersList,
      selfId: mp.playerId,
      bookId: gameConfig?.bookId || mp.roomData?.bookId || "chemistry",
      gameConfig,
    });
  },
  onPlayersChanged: (players, selfId) => {
    if (gameplay.isActive()) {
      gameplay.updatePlayers(players, selfId);
    }
  },
});

function handleBackAction() {
  if (scene.sceneState !== "open") return;
  if (scene.currentSpread === 1) {
    const consumed = lobby.handleBackPress();
    if (!consumed) {
      scene.flipToSpread(0, () => lobby.clearActiveMode());
    }
  } else {
    lobby.leaveAndReset();
    scene.exitToMenu(() => {
      gameMode.resetHover();
      gameMode.refresh(false);
    });
  }
}

btnBookBack.addEventListener("click", handleBackAction);

window.addEventListener("resize", () => scene.handleResize());

window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (menu.isSettingsOpen()) {
    menu.closeSettings();
  } else if (gameplay.isActive() && gameplay.isBookReaderOpen()) {
    gameplay.closeBookReader();
  } else if (gameplay.isActive()) {
    gameplay.setPauseMenuOpen(!gameplay.isPauseMenuOpen());
  } else if (scene.sceneState === "open") {
    handleBackAction();
  } else if (scene.sceneState === "entering") {
    lobby.leaveAndReset();
    scene.exitToMenu(() => gameMode.refresh(false));
  }
});

window.addEventListener("beforeunload", () => {
  if (mp.roomCode) mp.leaveRoom();
});

window.addEventListener("DOMContentLoaded", () => {
  menu.initSettings();
  // Предзагрузка и инициализация каталога книг/фактов в Firebase RTDB (`books/chemistry`)
  fetchBookContent("chemistry").catch(() => {});

  preloadBookCovers((bookId, img) => {
    if (bookId === "chemistry") {
      gameMode.setCoverImage(img);
      lobby.setCoverImage(img);
    }
  });

  if (window.BookEngine && window.BookTextures) {
    scene.ensureEngine();
    gameMode.refresh(false);
    scene.applyTransition(0);
  }
});

window.OinaKitapScene = {
  startPlay: () => menu.closeSettings() || scene.enterBook(() => gameMode.refresh(false)),
  returnToMenu: () => scene.exitToMenu(() => gameMode.refresh(false)),
  setLookAround: (flag) => gameplay.setLookAround(flag),
  panCamera: (yaw, pitch) => gameplay.panCamera(yaw, pitch),
  getClassmateScreenCenter: (id) => gameplay.getClassmateScreenCenter(id),
  forceModifierForTest: (id) => gameplay.forceModifierForTest(id),
  jumpToEndForTest: () => gameplay.jumpToEndForTest(),
  finishReadingNow: () => gameplay.finishReadingNow(),
  getState: () => ({
    sceneState: scene.sceneState,
    currentSpread: scene.currentSpread,
    activeSpreadMode: lobby.getActiveMode(),
    gameplayActive: gameplay.isActive(),
    lookingAround: gameplay.isLookingAround(),
    pauseMenuOpen: gameplay.isPauseMenuOpen(),
    round: gameplay.getRoundState(),
    localSeatIndex: gameplay.getLocalSeatIndex(),
    isHost: mp.isHost,
    roomCode: mp.roomCode,
    playersCount: mp.playersList.length,
    skinPickerOpen: lobby.state.skinPickerOpen,
    ...gameMode.state,
  }),
};
