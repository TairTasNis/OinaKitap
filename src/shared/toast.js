let toastTimer = null;

export function showToast(msg, durationMs = 2600) {
  const el = document.getElementById("book-toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("is-visible");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove("is-visible");
  }, durationMs);
}
