import { getUiLang, setUiLang, onUiLangChange } from "../shared/i18n.js";
import { sound } from "../audio/sound-engine.js";
import { renderHelpSpread, HELP_SPREAD_COUNT } from "./help-textures.js";

const POOL_SIZE = 16;

/**
 * Controls the 3D On-Book Help Guide ("Помощь / Help"):
 * Opens the exact same WebGL2 3D book on the desk as "Play", draws all 4 spreads
 * (8 illustrated pages) directly onto the curved 3D paper textures, and projects
 * invisible interactive 3D->2D hotspots for TOC jump links, RU/EN toggle,
 * external links (GitHub / Google Drive / Live), and 3D page-flip navigation.
 */
export function createHelpBookController({ scene, onLanguageChanged, onSwitchToPlay } = {}) {
  const hotspotsHost = document.getElementById("book-hotspots");
  const container = document.createElement("div");
  container.id = "help-book-hotspots";
  hotspotsHost?.appendChild(container);

  let active = false;
  let spreadIndex = 0;
  let hovered = null;
  let currentRendered = null;
  let slotToggle = false;

  // Reusable pool of button & anchor hotspots (zero DOM churn during hover/flip!)
  const buttonPool = [];
  const anchorPool = [];

  for (let i = 0; i < POOL_SIZE; i++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "book-hotspot";
    b.tabIndex = -1;
    container.appendChild(b);
    buttonPool.push(b);

    const a = document.createElement("a");
    a.className = "book-hotspot help-hotspot-link";
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.tabIndex = -1;
    container.appendChild(a);
    anchorPool.push(a);
  }

  function hideAllHotspots() {
    for (const b of buttonPool) {
      b.classList.remove("is-active", "is-disabled");
      b.tabIndex = -1;
      b._def = null;
    }
    for (const a of anchorPool) {
      a.classList.remove("is-active", "is-disabled");
      a.tabIndex = -1;
      a._def = null;
    }
  }

  function nextSlot() {
    slotToggle = !slotToggle;
    return slotToggle ? "A" : "B";
  }

  function refresh(renderNow = true) {
    if (!active) return;
    const slot = slotToggle ? "A" : "B";
    currentRendered = renderHelpSpread(spreadIndex, {
      lang: getUiLang(),
      hovered,
      slot,
    });
    scene.updateTexture("pageLeftMiddle", currentRendered.leftCanvas, false);
    scene.updateTexture("pageRightMiddle", currentRendered.rightCanvas, false);
    if (renderNow && scene.engine && scene.sceneState !== "menu") {
      scene.engine.render();
    }
  }

  function updateHotspots() {
    hideAllHotspots();
    if (!active || scene.sceneState !== "open" || !currentRendered) return;

    let bIdx = 0;
    let aIdx = 0;
    for (const h of currentRendered.hotspots) {
      if (h.kind === "external") {
        if (aIdx >= anchorPool.length) continue;
        const a = anchorPool[aIdx++];
        a.href = h.url;
        a.setAttribute("aria-label", h.label || "Link");
        a._def = h;
        scene.placeHotspot(a, h, true);
      } else {
        if (bIdx >= buttonPool.length) continue;
        const b = buttonPool[bIdx++];
        b.setAttribute("aria-label", h.label || "Button");
        b._def = h;
        scene.placeHotspot(b, h, true);
      }
    }
  }

  function setHover(id) {
    if (!active || scene.sceneState !== "open") return;
    if (hovered === id) return;
    hovered = id;
    refresh(true);
  }

  function flipToSpread(targetIdx) {
    const clamped = Math.max(0, Math.min(HELP_SPREAD_COUNT - 1, targetIdx));
    if (!active || scene.sceneState !== "open" || clamped === spreadIndex) return;

    const direction = clamped > spreadIndex ? 1 : -1;
    const fromLeft = currentRendered?.leftCanvas;
    const fromRight = currentRendered?.rightCanvas;

    hovered = null;
    spreadIndex = clamped;
    const targetSlot = nextSlot();
    const targetRendered = renderHelpSpread(spreadIndex, {
      lang: getUiLang(),
      hovered: null,
      slot: targetSlot,
    });
    currentRendered = targetRendered;
    hideAllHotspots();

    scene.flipBetweenCanvases({
      direction,
      fromLeft,
      fromRight,
      toLeft: targetRendered.leftCanvas,
      toRight: targetRendered.rightCanvas,
      onComplete: () => {
        updateHotspots();
      },
    });
  }

  function handleAction(def) {
    if (!def || !active || scene.sceneState !== "open") return;
    if (def.kind === "flip") {
      flipToSpread(def.targetSpread);
    } else if (def.kind === "lang") {
      if (def.lang !== getUiLang()) {
        sound.playUiToggle();
        setUiLang(def.lang);
        onLanguageChanged?.(def.lang);
        refresh(true);
        updateHotspots();
      }
    } else if (def.kind === "play") {
      sound.playPageFlip();
      onSwitchToPlay?.();
    }
  }

  // Bind hover & click once on pooled hotspots
  for (const b of buttonPool) {
    b.addEventListener("pointerenter", () => {
      if (b._def) setHover(b._def.id);
    });
    b.addEventListener("pointerleave", () => {
      if (b._def && hovered === b._def.id) setHover(null);
    });
    b.addEventListener("click", () => handleAction(b._def));
  }

  for (const a of anchorPool) {
    a.addEventListener("pointerenter", () => {
      if (a._def) setHover(a._def.id);
    });
    a.addEventListener("pointerleave", () => {
      if (a._def && hovered === a._def.id) setHover(null);
    });
    a.addEventListener("click", () => sound.playUiClick());
  }

  onUiLangChange(() => {
    if (!active) return;
    refresh(true);
    updateHotspots();
  });

  function enter(initialSpread = 0) {
    active = true;
    hovered = null;
    spreadIndex = Math.max(0, Math.min(HELP_SPREAD_COUNT - 1, initialSpread));
    const slot = nextSlot();
    currentRendered = renderHelpSpread(spreadIndex, {
      lang: getUiLang(),
      hovered: null,
      slot,
    });
    scene.updateTexture("pageLeftMiddle", currentRendered.leftCanvas, false);
    scene.updateTexture("pageRightMiddle", currentRendered.rightCanvas, false);
  }

  function deactivate() {
    active = false;
    hovered = null;
    spreadIndex = 0;
    hideAllHotspots();
  }

  /**
   * Returns true if Back arrow / Escape was handled internally (flipped back to TOC),
   * or false if we are already on Spread 0 and should close the 3D book to Main Menu.
   */
  function handleBackPress() {
    if (!active) return false;
    if (spreadIndex > 0) {
      flipToSpread(0);
      return true;
    }
    return false;
  }

  return {
    enter,
    deactivate,
    refresh,
    updateHotspots,
    flipToSpread,
    handleBackPress,
    isActive: () => active,
    getSpreadIndex: () => spreadIndex,
    getCurrentCanvases: () =>
      currentRendered
        ? { leftCanvas: currentRendered.leftCanvas, rightCanvas: currentRendered.rightCanvas }
        : null,
  };
}
