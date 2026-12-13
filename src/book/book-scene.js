import { clamp, lerp, easeOutSharp, smootherstep } from "../shared/easing.js";
import { sound } from "../audio/sound-engine.js";

const ENTER_DURATION_MS = 1550;
const EXIT_DURATION_MS = 850;
const PAGE_FLIP_DURATION_MS = 520;

export const BACK_ARROW_UV = {
  side: "left",
  u0: 0.085,
  v0: 0.052,
  u1: 0.235,
  v1: 0.125,
  padX: 8,
  padY: 8,
};

/**
 * Manages the 3D WebGL2 book lifecycle: desk zoom, slide-in/slide-out,
 * opening to the middle spread, single-page forward/back flips, and 3D->2D hotspot projection.
 */
export class BookSceneController {
  constructor({ onStateChange, onMenuVisibility }) {
    this.deskBg = document.getElementById("desk-bg");
    this.canvas = document.getElementById("book-stage-canvas");
    this.onStateChange = onStateChange || (() => {});
    this.onMenuVisibility = onMenuVisibility || (() => {});

    this.engine = null;
    this.sceneState = "menu"; // 'menu' | 'entering' | 'open' | 'flipping' | 'exiting'
    this.currentSpread = 0; // 0 = gamemode/book setup, 1 = next spread (lobby / solo)
    this.singleTurnValue = 0;
    this.currentPlayT = 0;

    this._rafId = null;
    this._animStartTs = 0;
  }

  ensureEngine() {
    if (this.engine) return this.engine;
    this.resizeCanvas();
    this.engine = new window.BookEngine(this.canvas, {
      transparentBg: true,
      drawBackArrow: true,
    });
    return this.engine;
  }

  resizeCanvas() {
    const isMobile = window.innerWidth <= 820 || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 2.5 : 2);
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  updateTexture(name, canvas, renderNow = true) {
    if (!this.engine || !canvas) return;
    this.engine.updateTextureFromCanvas(name, canvas);
    if (renderNow && this.sceneState !== "menu") {
      this.engine.render();
    }
  }

  placeHotspot(el, uvDef, active, disabled = false) {
    if (!active || !this.engine) {
      el.classList.remove("is-active", "is-disabled");
      el.tabIndex = -1;
      return;
    }
    const rect =
      uvDef.side === "left"
        ? this.engine.getLeftPageRegionRect(uvDef.u0, uvDef.v0, uvDef.u1, uvDef.v1)
        : this.engine.getRightPageRegionRect(uvDef.u0, uvDef.v0, uvDef.u1, uvDef.v1);
    if (!rect) {
      el.classList.remove("is-active", "is-disabled");
      el.tabIndex = -1;
      return;
    }
    const px = uvDef.padX || 0;
    const py = uvDef.padY || 0;
    el.style.left = `${(rect.left - px).toFixed(1)}px`;
    el.style.top = `${(rect.top - py).toFixed(1)}px`;
    el.style.width = `${(rect.width + px * 2).toFixed(1)}px`;
    el.style.height = `${(rect.height + py * 2).toFixed(1)}px`;
    el.classList.add("is-active");
    el.classList.toggle("is-disabled", disabled);
    el.tabIndex = disabled ? -1 : 0;
  }

  applyTransition(p) {
    this.currentPlayT = clamp(p, 0, 1);
    const engine = this.ensureEngine();

    // 1) Выезд книги снизу стола: резкое начало, плавный конец
    const slideRaw = clamp(this.currentPlayT / 0.44, 0, 1);
    const slideEase = easeOutSharp(slideRaw, 4.4);
    const slideZ = lerp(4.35, 0.0, slideEase);
    const rotY = lerp(-0.15, 0.0, slideEase);

    // 2) Плавное раскрытие книги строго в диапазоне активного открытия t=[0.08..0.88]
    const openRaw = clamp((this.currentPlayT - 0.08) / 0.92, 0, 1);
    const openEase = 0.25 * easeOutSharp(openRaw, 2.4) + 0.75 * smootherstep(openRaw);
    const bookProg = openRaw <= 0 ? 0 : lerp(0.08, 0.88, openEase);

    // 3) Синхронное приближение камеры, заканчивающееся ровно при полном открытии
    const zoomRaw = clamp(this.currentPlayT / 0.88, 0, 1);
    const zoomEase = easeOutSharp(zoomRaw, 2.6);

    const aspect = Math.max(0.42, window.innerWidth / Math.max(1, window.innerHeight));
    // On narrow portrait phones, pull camera back proportionally so 100% of the open 3D book fits horizontally!
    const mobilePull = aspect < 1.35 ? Math.min(3.6, 1.58 / aspect) : 1.0;

    const startEye = [0.22, 5.10 * mobilePull, 3.70 * mobilePull];
    const endEye = [0.0, 3.84 * mobilePull, 1.82 * mobilePull];
    const startTarget = [0.0, 0.05, 0.40];
    const endTarget = [0.0, 0.05, 0.07];

    const eye = [
      lerp(startEye[0], endEye[0], zoomEase),
      lerp(startEye[1], endEye[1], zoomEase),
      lerp(startEye[2], endEye[2], zoomEase),
    ];
    const target = [
      lerp(startTarget[0], endTarget[0], zoomEase),
      lerp(startTarget[1], endTarget[1], zoomEase),
      lerp(startTarget[2], endTarget[2], zoomEase),
    ];
    const fov = lerp(38.0, 33.5, zoomEase);

    const deskScale = 1 + 0.36 * zoomEase;
    const deskShiftY = -5.5 * zoomEase;
    this.deskBg.style.transform = `scale(${deskScale.toFixed(4)}) translate3d(0, ${deskShiftY.toFixed(3)}%, 0)`;

    engine.setBookTransform({ slideX: 0, slideZ, rotY });
    engine.setCameraOverride({ eye, target, fov });
    engine.setSinglePageTurn(this.singleTurnValue);
    engine.setProgress(bookProg);
    engine.render();
  }

  stopAnimation() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  enterBook(beforeStart) {
    if (this.sceneState === "entering" || this.sceneState === "open" || this.sceneState === "flipping") {
      return;
    }
    this.stopAnimation();
    this.currentSpread = 0;
    this.singleTurnValue = 0;
    beforeStart?.();

    this.sceneState = "entering";
    sound.playBookOpen();
    this.onMenuVisibility(false);
    this.canvas.classList.add("is-visible");
    this.onStateChange();

    const startFrom = this.currentPlayT;
    const duration = ENTER_DURATION_MS * Math.max(0.05, 1 - startFrom);
    this._animStartTs = performance.now();

    const step = (now) => {
      const t = clamp((now - this._animStartTs) / duration, 0, 1);
      this.applyTransition(lerp(startFrom, 1, t));

      if (t < 1) {
        this._rafId = requestAnimationFrame(step);
      } else {
        this._rafId = null;
        this.sceneState = "open";
        this.onStateChange();
      }
    };

    this.applyTransition(startFrom);
    this._rafId = requestAnimationFrame(step);
  }

  flipToSpread(targetSpread, onComplete) {
    if (targetSpread === this.currentSpread && this.sceneState === "open") return;
    this.stopAnimation();

    this.sceneState = "flipping";
    sound.playPageFlip();
    this.onStateChange();

    const fromTurn = this.singleTurnValue;
    const toTurn = targetSpread === 1 ? 1 : 0;
    const engine = this.ensureEngine();
    this._animStartTs = performance.now();

    const step = (now) => {
      const t = clamp((now - this._animStartTs) / PAGE_FLIP_DURATION_MS, 0, 1);
      this.singleTurnValue = lerp(fromTurn, toTurn, t);
      engine.setSinglePageTurn(this.singleTurnValue);
      engine.render();

      if (t < 1) {
        this._rafId = requestAnimationFrame(step);
      } else {
        this._rafId = null;
        this.singleTurnValue = toTurn;
        this.currentSpread = targetSpread;
        this.sceneState = "open";
        engine.setSinglePageTurn(this.singleTurnValue);
        engine.render();
        onComplete?.(targetSpread);
        this.onStateChange();
      }
    };

    this._rafId = requestAnimationFrame(step);
  }

  /**
   * Performs a seamless 3D page flip (forward: dir > 0, backward: dir < 0) between any two spreads,
   * committing the destination textures onto pageLeftMiddle / pageRightMiddle at rest.
   */
  flipBetweenCanvases({ direction = 1, fromLeft, fromRight, toLeft, toRight, onComplete }) {
    this.stopAnimation();
    const engine = this.ensureEngine();

    this.sceneState = "flipping";
    sound.playPageFlip();
    this.onStateChange();

    const forward = direction >= 0;
    if (forward) {
      if (fromLeft) engine.updateTextureFromCanvas("pageLeftMiddle", fromLeft);
      if (fromRight) engine.updateTextureFromCanvas("pageRightMiddle", fromRight);
      if (toLeft) engine.updateTextureFromCanvas("pageNextLeft", toLeft);
      if (toRight) engine.updateTextureFromCanvas("pageNextRight", toRight);
      this.singleTurnValue = 0;
      engine.setSinglePageTurn(0);
    } else {
      if (toLeft) engine.updateTextureFromCanvas("pageLeftMiddle", toLeft);
      if (toRight) engine.updateTextureFromCanvas("pageRightMiddle", toRight);
      if (fromLeft) engine.updateTextureFromCanvas("pageNextLeft", fromLeft);
      if (fromRight) engine.updateTextureFromCanvas("pageNextRight", fromRight);
      this.singleTurnValue = 1;
      engine.setSinglePageTurn(1);
    }
    engine.render();

    const fromTurn = forward ? 0 : 1;
    const toTurn = forward ? 1 : 0;
    this._animStartTs = performance.now();

    const step = (now) => {
      const t = clamp((now - this._animStartTs) / PAGE_FLIP_DURATION_MS, 0, 1);
      this.singleTurnValue = lerp(fromTurn, toTurn, t);
      engine.setSinglePageTurn(this.singleTurnValue);
      engine.render();

      if (t < 1) {
        this._rafId = requestAnimationFrame(step);
      } else {
        this._rafId = null;
        if (forward) {
          if (toLeft) engine.updateTextureFromCanvas("pageLeftMiddle", toLeft);
          if (toRight) engine.updateTextureFromCanvas("pageRightMiddle", toRight);
        }
        this.singleTurnValue = 0;
        this.currentSpread = 0;
        this.sceneState = "open";
        engine.setSinglePageTurn(0);
        engine.render();
        onComplete?.();
        this.onStateChange();
      }
    };

    this._rafId = requestAnimationFrame(step);
  }

  exitToMenu(beforeStart) {
    if (this.sceneState === "menu" || this.sceneState === "exiting") return;
    this.stopAnimation();

    this.sceneState = "exiting";
    this.currentSpread = 0;
    this.singleTurnValue = 0;
    beforeStart?.();
    this.onStateChange();

    const startFrom = this.currentPlayT;
    const duration = EXIT_DURATION_MS * Math.max(0.05, startFrom);
    this._animStartTs = performance.now();
    let menuShown = false;

    const step = (now) => {
      const t = clamp((now - this._animStartTs) / duration, 0, 1);
      const p = lerp(startFrom, 0, smootherstep(t));
      this.applyTransition(p);

      if (p < 0.28 && !menuShown) {
        menuShown = true;
        this.onMenuVisibility(true);
      }

      if (t < 1) {
        this._rafId = requestAnimationFrame(step);
      } else {
        this._rafId = null;
        this.sceneState = "menu";
        this.canvas.classList.remove("is-visible");
        this.deskBg.style.transform = "";
        this.onMenuVisibility(true);
        this.onStateChange();
      }
    };

    this._rafId = requestAnimationFrame(step);
  }

  handleResize() {
    this.resizeCanvas();
    if (this.engine && this.sceneState !== "menu") {
      this.applyTransition(this.currentPlayT);
      this.onStateChange();
    }
  }
}
