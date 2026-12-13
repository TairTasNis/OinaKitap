/**
 * Multi-route History API router for OinaKitap:
 *  - `/`              -> Main Menu
 *  - `/play`          -> Book Spread 1 (Mode & Book Selection)
 *  - `/room/WQZD`     -> Direct Multiplayer Room Lobby
 *  - `/solo/:bookId`  -> Solo Classroom Gameplay
 *  - `/editor`        -> Community Textbook Editor
 * Safe in both Web (`http`/`https`) and Tauri `.exe`.
 */

function canUseHistoryPaths() {
  try {
    const proto = window.location.protocol;
    return proto === "http:" || proto === "https:";
  } catch {
    return false;
  }
}

export function parseRoute(pathname = window.location.pathname) {
  const clean = String(pathname || "/").replace(/\/+$/, "") || "/";

  const roomMatch = clean.match(/^\/room\/([A-Za-z]{4})$/);
  if (roomMatch) {
    return { view: "room", code: roomMatch[1].toUpperCase() };
  }

  const soloMatch = clean.match(/^\/solo\/([A-Za-z0-9_-]+)$/);
  if (soloMatch) {
    return { view: "solo", bookId: soloMatch[1] };
  }

  if (clean === "/play") {
    return { view: "play" };
  }

  if (clean === "/editor") {
    return { view: "editor" };
  }

  return { view: "menu" };
}

export function navigateTo(path, { replace = false } = {}) {
  if (!canUseHistoryPaths()) return;
  const target = path.startsWith("/") ? path : `/${path}`;
  if (window.location.pathname === target) return;
  try {
    if (replace) {
      window.history.replaceState({ path: target }, "", target);
    } else {
      window.history.pushState({ path: target }, "", target);
    }
  } catch {
    // ignore in restricted environments
  }
}
