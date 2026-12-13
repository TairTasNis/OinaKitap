/**
 * Automatic Mobile Fullscreen & Landscape Orientation helper for OinaKitap.
 *
 * - Detects touch phones/tablets and maintains `body.is-mobile-device`,
 *   `body.is-mobile-landscape`, `body.is-mobile-portrait` classes.
 * - On the first user gesture on a phone (and when starting play), requests
 *   fullscreen + locks orientation to `"landscape"` (Android Chrome/Edge/Firefox).
 * - When a phone is held vertically (e.g. iOS Safari or before rotating), shows a
 *   compact, non-blocking chalk rotate/fullscreen banner that disappears automatically
 *   once horizontal.
 */

import { getUiLang } from "./i18n.js";

export function isMobilePhoneDevice() {
  if (typeof window === "undefined") return false;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent || ""
  );
  const coarse = Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  const smallSide = Math.min(window.innerWidth || 9999, window.innerHeight || 9999) <= 680;
  return (uaMobile || coarse) && smallSide;
}

export async function requestMobileLandscapeFullscreen() {
  if (!isMobilePhoneDevice()) return;
  const docEl = document.documentElement;
  try {
    const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (!isFs) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen({ navigationUI: "hide" });
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen();
      }
    }
  } catch {
    // Fullscreen may be blocked on iOS Safari or without gesture
  }

  try {
    if (screen.orientation && typeof screen.orientation.lock === "function") {
      await screen.orientation.lock("landscape");
    }
  } catch {
    // Orientation lock not supported on all mobile browsers (e.g. iOS Safari)
  }
}

export function initMobileLandscapeManager() {
  if (typeof window === "undefined") return;

  let bannerEl = null;
  let dismissed = false;

  function ensureBanner() {
    if (bannerEl) return bannerEl;
    bannerEl = document.createElement("div");
    bannerEl.id = "mobile-landscape-banner";
    bannerEl.className = "mobile-landscape-banner hidden";
    bannerEl.innerHTML = `
      <span class="mobile-landscape-text" id="mobile-landscape-text">📱 Поверните телефон горизонтально</span>
      <button type="button" class="mobile-landscape-btn" id="btn-mobile-fs-lock">⛶ Полный экран</button>
      <button type="button" class="mobile-landscape-close" id="btn-mobile-banner-close" aria-label="Скрыть">✕</button>
    `;
    document.body.appendChild(bannerEl);

    bannerEl.querySelector("#btn-mobile-fs-lock")?.addEventListener("click", (e) => {
      e.stopPropagation();
      requestMobileLandscapeFullscreen();
    });
    bannerEl.querySelector("#btn-mobile-banner-close")?.addEventListener("click", (e) => {
      e.stopPropagation();
      dismissed = true;
      bannerEl.classList.add("hidden");
    });
    return bannerEl;
  }

  function syncBodyClasses() {
    const mobile = isMobilePhoneDevice();
    const isLandscape = window.innerWidth >= window.innerHeight;
    document.body.classList.toggle("is-mobile-device", mobile);
    document.body.classList.toggle("is-mobile-landscape", mobile && isLandscape);
    document.body.classList.toggle("is-mobile-portrait", mobile && !isLandscape);

    if (mobile && !isLandscape && !dismissed) {
      const b = ensureBanner();
      const en = getUiLang() === "en";
      const txt = b.querySelector("#mobile-landscape-text");
      const btn = b.querySelector("#btn-mobile-fs-lock");
      if (txt) txt.textContent = en ? "📱 Rotate phone to landscape" : "📱 Поверните телефон горизонтально";
      if (btn) btn.textContent = en ? "⛶ Fullscreen" : "⛶ Полный экран";
      b.classList.remove("hidden");
    } else if (bannerEl) {
      bannerEl.classList.add("hidden");
    }
  }

  // Trigger fullscreen + landscape lock automatically on the very first touch on a phone
  let firstGestureTried = false;
  const onFirstTouch = () => {
    if (!isMobilePhoneDevice()) return;
    if (firstGestureTried) return;
    firstGestureTried = true;
    requestMobileLandscapeFullscreen();
  };
  window.addEventListener("pointerdown", onFirstTouch, { passive: true, capture: true });
  window.addEventListener("touchend", onFirstTouch, { passive: true, capture: true });

  window.addEventListener("resize", syncBodyClasses);
  window.addEventListener("orientationchange", () => setTimeout(syncBodyClasses, 120));
  document.addEventListener("fullscreenchange", syncBodyClasses);
  syncBodyClasses();

  return {
    syncBodyClasses,
    requestFullscreenLandscape: requestMobileLandscapeFullscreen,
  };
}
