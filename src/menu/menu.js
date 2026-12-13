import { getTauriWindow, closeAppWindow } from "../shared/tauri.js";
import { getUiLang, setUiLang, applyDomTranslations, t } from "../shared/i18n.js";
import { showToast } from "../shared/toast.js";
import { sound } from "../audio/sound-engine.js";
import { soundtrack } from "../audio/soundtrack.js";
import { voiceover } from "../audio/voiceover.js";

export function createMenuController({ onPlay, onHelp, onBeforeExit, canOpenSettings, onLanguageChanged }) {
  const menuButtons = document.getElementById("menu-buttons");
  const settingsModal = document.getElementById("settings-modal");
  const btnPlay = document.getElementById("btn-play");
  const btnSettings = document.getElementById("btn-settings");
  const btnHelp = document.getElementById("btn-help");
  const btnExit = document.getElementById("btn-exit");
  const welcomeTipEl = document.getElementById("welcome-help-tip");
  const btnWelcomeOpenHelp = document.getElementById("btn-welcome-open-help");
  const btnWelcomeCloseTip = document.getElementById("btn-welcome-close-tip");
  let welcomeTipTimer = null;
  let welcomeTipDismissed = false;

  function hideWelcomeTip() {
    welcomeTipDismissed = true;
    if (welcomeTipTimer) {
      clearTimeout(welcomeTipTimer);
      welcomeTipTimer = null;
    }
    welcomeTipEl?.classList.add("hidden");
  }

  function showWelcomeTip() {
    if (welcomeTipDismissed || !welcomeTipEl) return;
    if (menuButtons.classList.contains("is-fading-out")) return;
    welcomeTipEl.classList.remove("hidden");
    if (welcomeTipTimer) clearTimeout(welcomeTipTimer);
    welcomeTipTimer = setTimeout(() => {
      welcomeTipEl.classList.add("hidden");
    }, 15000);
  }
  const btnCloseSettings = document.getElementById("btn-close-settings");
  const settingsBackdrop = document.getElementById("settings-backdrop");
  const volumeRange = document.getElementById("volume-range");
  const volumeValue = document.getElementById("volume-value");
  const musicRange = document.getElementById("music-volume-range");
  const musicValue = document.getElementById("music-volume-value");
  const fullscreenToggle = document.getElementById("fullscreen-toggle");
  const btnLangRu = document.getElementById("btn-lang-ru");
  const btnLangEn = document.getElementById("btn-lang-en");
  const btnVoiceRu = document.getElementById("btn-voice-ru");
  const btnVoiceEn = document.getElementById("btn-voice-en");

  function syncLangPills() {
    const uiLang = getUiLang();
    const vLang = voiceover.getLanguage();
    btnLangRu?.classList.toggle("setting-lang-pill--active", uiLang === "ru");
    btnLangEn?.classList.toggle("setting-lang-pill--active", uiLang === "en");
    btnVoiceRu?.classList.toggle("setting-lang-pill--active", vLang === "ru");
    btnVoiceEn?.classList.toggle("setting-lang-pill--active", vLang === "en");
  }

  function openSettings() {
    if (canOpenSettings && !canOpenSettings()) return;
    syncLangPills();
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
      hideWelcomeTip();
    }
  }

  async function initSettings() {
    const savedVolume = localStorage.getItem("oinakitap_volume");
    if (savedVolume !== null) {
      volumeRange.value = savedVolume;
      volumeValue.textContent = savedVolume;
      sound.setVolume(savedVolume);
    }

    if (musicRange && musicValue) {
      const savedMusic = localStorage.getItem("oinakitap_music_volume");
      const mVal = savedMusic !== null ? savedMusic : String(soundtrack.getMusicVolumePct());
      musicRange.value = mVal;
      musicValue.textContent = mVal;
      soundtrack.setMusicVolume(mVal);
    }

    applyDomTranslations();
    syncLangPills();
    setTimeout(showWelcomeTip, 550);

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
    soundtrack.setMood("menu");
    hideWelcomeTip();
    closeSettings();
    onPlay?.();
  });
  btnSettings.addEventListener("click", () => {
    sound.playUiClick();
    openSettings();
  });
  btnHelp?.addEventListener("click", () => {
    sound.playUiClick();
    hideWelcomeTip();
    closeSettings();
    onHelp?.();
  });
  btnWelcomeOpenHelp?.addEventListener("click", () => {
    sound.playUiClick();
    hideWelcomeTip();
    closeSettings();
    onHelp?.();
  });
  btnWelcomeCloseTip?.addEventListener("click", () => {
    sound.playUiBack();
    hideWelcomeTip();
  });
  btnCloseSettings.addEventListener("click", () => {
    sound.playUiBack();
    closeSettings();
  });
  settingsBackdrop.addEventListener("click", () => {
    sound.playUiBack();
    closeSettings();
  });
  btnExit.addEventListener("click", () => {
    sound.playUiBack();
    onBeforeExit?.();
    closeAppWindow();
  });

  volumeRange.addEventListener("input", () => {
    volumeValue.textContent = volumeRange.value;
    localStorage.setItem("oinakitap_volume", volumeRange.value);
    sound.setVolume(volumeRange.value);
  });

  musicRange?.addEventListener("input", () => {
    musicValue.textContent = musicRange.value;
    localStorage.setItem("oinakitap_music_volume", musicRange.value);
    soundtrack.setMusicVolume(musicRange.value);
  });

  const handleUiLangPick = (lang) => {
    sound.playUiToggle();
    setUiLang(lang);
    syncLangPills();
    onLanguageChanged?.(lang);
    showToast(t("red.uiChanged", { lang: lang === "en" ? "English" : "Русский" }), 1800);
  };
  btnLangRu?.addEventListener("click", () => handleUiLangPick("ru"));
  btnLangEn?.addEventListener("click", () => handleUiLangPick("en"));

  const handleVoiceLangPick = (lang) => {
    sound.playUiToggle();
    voiceover.setLanguage(lang);
    syncLangPills();
    showToast(t("red.voiceChanged", { lang: lang === "en" ? "English" : "Русский" }), 1800);
    voiceover.speak("reveal_react");
  };
  btnVoiceRu?.addEventListener("click", () => handleVoiceLangPick("ru"));
  btnVoiceEn?.addEventListener("click", () => handleVoiceLangPick("en"));

  fullscreenToggle.addEventListener("change", async () => {
    sound.playUiToggle();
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
