/**
 * Unified Right-Click (desktop) + Reliable Long-Press (mobile touch) utility.
 *
 * Allows natural thumb micro-movement (up to `moveTolerancePx`, default 14px) during
 * a ~460ms press so long-press works effortlessly on phones without accidentally
 * firing a trailing click when the finger lifts.
 */

import { sound } from "../audio/sound-engine.js";

function spawnHoldRing(x, y) {
  const ring = document.createElement("div");
  ring.className = "touch-longpress-ring";
  ring.style.left = `${x}px`;
  ring.style.top = `${y}px`;
  document.body.appendChild(ring);
  return ring;
}

export function attachLongPressContextMenu(
  el,
  onTrigger,
  { delayMs = 460, moveTolerancePx = 14 } = {}
) {
  if (!el || typeof onTrigger !== "function") return;

  let holdTimer = null;
  let startX = 0;
  let startY = 0;
  let triggered = false;
  let ringEl = null;

  function cleanupRing() {
    if (ringEl) {
      ringEl.remove();
      ringEl = null;
    }
  }

  function cancelHold() {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    cleanupRing();
  }

  // Desktop right-click
  el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    cancelHold();
    onTrigger(e);
  });

  // Mobile touch long-press
  el.addEventListener(
    "touchstart",
    (e) => {
      if (!e.touches || e.touches.length !== 1) {
        cancelHold();
        return;
      }
      triggered = false;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      cancelHold();

      ringEl = spawnHoldRing(startX, startY);

      holdTimer = setTimeout(() => {
        holdTimer = null;
        triggered = true;
        cleanupRing();
        try {
          navigator.vibrate?.(22);
        } catch {
          // ignore
        }
        sound.playUiToggle();
        onTrigger(e);
      }, delayMs);
    },
    { passive: true }
  );

  el.addEventListener(
    "touchmove",
    (e) => {
      if (!holdTimer || !e.touches || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (Math.hypot(dx, dy) > moveTolerancePx) {
        cancelHold();
      }
    },
    { passive: true }
  );

  el.addEventListener("touchend", cancelHold, { passive: true });
  el.addEventListener("touchcancel", cancelHold, { passive: true });

  // Suppress the synthetic click that follows a completed long-press!
  el.addEventListener(
    "click",
    (e) => {
      if (triggered) {
        triggered = false;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );
}
