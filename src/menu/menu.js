import { getTauriWindow, closeAppWindow } from "../shared/tauri.js";
import { sound } from "../audio/sound-engine.js";

export function createMenuController({ onPlay, onBeforeExit, canOpenSettings }) {
  const menuButtons = document.getElementById("menu-buttons");
  const settingsModal = document.getElementById("settings-modal");
  const btnPlay = document.getElementById("btn-play");
  const btnSettings = document.getElementById("btn-settings");
  const btnExit = document.getElementById("btn-exit");
  const btnCloseSettings = document.getElementById("btn-close-settings");
  const settingsBackdrop = document.getElementById("settings-backdrop");
  const volumeRange = document.getElementById("volume-range");
  const volumeValue = document.getElementById("volume-value");
  const fullscreenToggle = document.getElementById("fullscreen-toggle");

  function openSettings() {
    if (canOpenSettings && !canOpenSettings()) return;
    settingsModal.classList.remove("hidden");
  }

  function closeSettings() {
    settingsModal.classList.add("hidden");
  }

  function isSettingsOpen() {
    return !settingsModal.classList.contains("hidden");
  }

  function setMenuVisible(visible) {
    if (visible) {
      menuButtons.classList.remove("is-fading-out");
      menuButtons.removeAttribute("aria-hidden");
    } else {
      menuButtons.classList.add("is-fading-out");
      menuButtons.setAttribute("aria-hidden", "true");
    }
  }

  async function initSettings() {
    const savedVolume = localStorage.getItem("oinakitap_volume");
    if (savedVolume !== null) {
      volumeRange.value = savedVolume;
      volumeValue.textContent = savedVolume;
      sound.setVolume(savedVolume);
    }

    const appWindow = getTauriWindow();
    if (appWindow) {
      try {
        fullscreenToggle.checked = await appWindow.isFullscreen();
      } catch {
        fullscreenToggle.checked = false;
      }
    }
  }

  btnPlay.addEventListener("click", () => {
    sound.playUiClick();
    closeSettings();
    onPlay?.();
  });
  btnSettings.addEventListener("click", () => {
    sound.playUiClick();
    openSettings();
  });
  btnCloseSettings.addEventListener("click", () => {
    sound.playUiClick();
    closeSettings();
  });
  settingsBackdrop.addEventListener("click", closeSettings);
  btnExit.addEventListener("click", () => {
    onBeforeExit?.();
    closeAppWindow();
  });

  volumeRange.addEventListener("input", () => {
    volumeValue.textContent = volumeRange.value;
    localStorage.setItem("oinakitap_volume", volumeRange.value);
    sound.setVolume(volumeRange.value);
  });

  fullscreenToggle.addEventListener("change", async () => {
    const appWindow = getTauriWindow();
    if (appWindow) {
      await appWindow.setFullscreen(fullscreenToggle.checked);
    }
  });

  return {
    initSettings,
    openSettings,
    closeSettings,
    isSettingsOpen,
    setMenuVisible,
  };
}
