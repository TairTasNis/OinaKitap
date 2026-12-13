export function getTauriWindow() {
  return window.__TAURI__?.window?.getCurrentWindow?.() ?? null;
}

export function isTauriClient() {
  return typeof window !== "undefined" && Boolean(window.__TAURI__);
}

export function closeAppWindow() {
  const appWindow = getTauriWindow();
  if (appWindow) {
    appWindow.close();
  } else {
    window.close();
  }
}
