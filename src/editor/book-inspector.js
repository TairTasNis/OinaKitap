import { sound } from "../audio/sound-engine.js";
import { getUiLang, onUiLangChange } from "../shared/i18n.js";
import { countWords, computeReadingTimeSec, getCachedOrDefaultBook } from "../gameplay/books-repository.js";
import { getCommunityBookById } from "./community-books.js";
import { getBookMeta } from "../gamemode/books.js";

/**
 * Модальное окно «Сведения об учебнике» (открывается по ПКМ / долгому нажатию по любой книге):
 * показывает метаданные и настройки, все факты и все тестовые вопросы с баллами, временем и верными ответами.
 */
export function createBookInspectorController() {
  const modal = document.createElement("div");
  modal.id = "book-inspector-modal";
  modal.className = "chalk-modal hidden";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Сведения об учебнике");
  modal.innerHTML = `
    <div class="chalk-modal-backdrop"></div>
    <div class="chalk-modal-shell">
      <div class="chalk-modal-header">
        <h2 id="inspector-title" class="chalk-modal-title">Сведения об учебнике</h2>
        <button id="btn-inspector-close" class="chalk-btn chalk-btn--icon" type="button" aria-label="Закрыть">✕</button>
      </div>
      <div class="inspector-tabs">
        <button class="inspector-tab inspector-tab--active" data-tab="info" type="button">⚙ Сведения и настройки</button>
        <button class="inspector-tab" data-tab="facts" type="button">📚 Все факты</button>
        <button class="inspector-tab" data-tab="questions" type="button">❓ Все вопросы</button>
      </div>
      <div id="inspector-body" class="inspector-body"></div>
    </div>
  `;
  document.body.appendChild(modal);

  const titleEl = modal.querySelector("#inspector-title");
  const bodyEl = modal.querySelector("#inspector-body");
  const btnClose = modal.querySelector("#btn-inspector-close");
  const backdrop = modal.querySelector(".chalk-modal-backdrop");
  const tabButtons = Array.from(modal.querySelectorAll(".inspector-tab"));

  let openFlag = false;
  let activeTab = "info";
  let currentBook = null;

  function resolveBookForInspect(bookId) {
    const comm = getCommunityBookById(bookId);
    if (comm) return comm;
    const cached = getCachedOrDefaultBook(bookId);
    const meta = getBookMeta(bookId);
    return {
      ...cached,
      isCommunity: false,
      author: cached.author || "OinaKitap",
      description:
        cached.description ||
        (bookId === "physics"
          ? "Встроенный учебник по физике и космосу с вопросами-ловушками."
          : "Встроенный учебник с 25 удивительными фактами по химии и вопросами-ловушками."),
      title: cached.title || meta.title,
    };
  }

  function render() {
    if (!currentBook) return;
    const en = getUiLang() === "en";
    const facts = Array.isArray(currentBook.facts) ? currentBook.facts : [];
    const totalQuestions = facts.reduce((acc, f) => acc + (f.questions?.length || 0), 0);
    const wpm = currentBook.readingSpeedWpm || 250;

    titleEl.textContent =
      en && currentBook.id === "chemistry"
        ? "Fun Facts: Chemistry"
        : en && currentBook.id === "physics"
        ? "Fun Facts: Physics & Space"
        : currentBook.title || (en ? "Textbook" : "Учебник");
    tabButtons.forEach((b) => {
      b.classList.toggle("inspector-tab--active", b.dataset.tab === activeTab);
      if (b.dataset.tab === "info") b.textContent = en ? "⚙ Info & Settings" : "⚙ Сведения и настройки";
      if (b.dataset.tab === "facts") b.textContent = en ? `📚 All Facts (${facts.length})` : `📚 Все факты (${facts.length})`;
      if (b.dataset.tab === "questions") b.textContent = en ? `❓ All Questions (${totalQuestions})` : `❓ Все вопросы (${totalQuestions})`;
    });

    bodyEl.innerHTML = "";

    if (activeTab === "info") {
      const allQs = facts.flatMap((f) => f.questions || []);
      const avgPts = allQs.length
        ? Math.round(allQs.reduce((a, q) => a + (Number(q.points) || 100), 0) / allQs.length)
        : 100;
      const avgTime = allQs.length
        ? Math.round(allQs.reduce((a, q) => a + (Number(q.timeSec) || 20), 0) / allQs.length)
        : 20;
      const trapCount = allQs.filter((q) => q.isTrap).length;

      const grid = document.createElement("div");
      grid.className = "inspector-meta-grid";
      const stats = en
        ? [
            { label: "Textbook Type", val: currentBook.isCommunity ? "Community Textbook" : "Built-in" },
            { label: "Author", val: currentBook.author || "OinaKitap" },
            { label: "Facts", val: String(facts.length) },
            { label: "Total Questions", val: `${totalQuestions} (traps: ${trapCount})` },
            { label: "Reading Speed", val: `${wpm} wpm` },
            { label: "Points / Question Time", val: `~${avgPts} pts · ~${avgTime} s` },
          ]
        : [
            { label: "Тип учебника", val: currentBook.isCommunity ? "Учебник сообщества" : "Встроенный" },
            { label: "Автор", val: currentBook.author || "OinaKitap" },
            { label: "Фактов", val: String(facts.length) },
            { label: "Всего вопросов", val: `${totalQuestions} (ловушек: ${trapCount})` },
            { label: "Скорость чтения", val: `${wpm} сл/мин` },
            { label: "Баллы / время вопроса", val: `~${avgPts} б. · ~${avgTime} сек` },
          ];
      for (const s of stats) {
        const card = document.createElement("div");
        card.className = "inspector-stat-card";
        card.innerHTML = `<div class="inspector-stat-label"></div><div class="inspector-stat-val"></div>`;
        card.querySelector(".inspector-stat-label").textContent = s.label;
        card.querySelector(".inspector-stat-val").textContent = s.val;
        grid.appendChild(card);
      }
      bodyEl.appendChild(grid);

      if (currentBook.description) {
        const descCard = document.createElement("div");
        descCard.className = "inspector-card";
        const tEl = document.createElement("div");
        tEl.className = "inspector-card-title";
        tEl.textContent = en ? "Description" : "Описание";
        const p = document.createElement("div");
        p.className = "inspector-card-text";
        p.textContent = currentBook.description;
        descCard.appendChild(tEl);
        descCard.appendChild(p);
        bodyEl.appendChild(descCard);
      }
      return;
    }

    if (activeTab === "facts") {
      facts.forEach((f, idx) => {
        const card = document.createElement("div");
        card.className = "inspector-card";
        const wc = countWords(f.text);
        const readSec = computeReadingTimeSec(f.text, wpm);

        const head = document.createElement("div");
        head.className = "inspector-card-title";
        const left = document.createElement("span");
        left.textContent = en
          ? `Fact #${f.number || idx + 1}: ${f.title || "Untitled"}`
          : `Факт №${f.number || idx + 1}: ${f.title || "Без названия"}`;
        const right = document.createElement("span");
        right.style.fontSize = "17px";
        right.style.color = "#a9f2b8";
        right.textContent = en
          ? `${wc} words · ${readSec} s · ${f.questions?.length || 0} Q`
          : `${wc} сл. · ${readSec} сек · ${f.questions?.length || 0} вопр.`;
        head.appendChild(left);
        head.appendChild(right);

        const text = document.createElement("div");
        text.className = "inspector-card-text";
        text.textContent = f.text || "";

        card.appendChild(head);
        card.appendChild(text);
        bodyEl.appendChild(card);
      });
      return;
    }

    if (activeTab === "questions") {
      const letters = ["A", "B", "C", "D"];
      facts.forEach((f, idx) => {
        const card = document.createElement("div");
        card.className = "inspector-card";
        const head = document.createElement("div");
        head.className = "inspector-card-title";
        head.textContent = en
          ? `Fact #${f.number || idx + 1}: ${f.title || ""}`
          : `Факт №${f.number || idx + 1}: ${f.title || ""}`;
        card.appendChild(head);

        (f.questions || []).forEach((q, qi) => {
          const qb = document.createElement("div");
          qb.className = "inspector-q-box";

          const qh = document.createElement("div");
          qh.className = "inspector-q-head";
          const qPrompt = document.createElement("span");
          qPrompt.textContent = `${qi + 1}. ${q.prompt || ""}`;
          const badges = document.createElement("span");
          badges.className = "inspector-q-badges";
          badges.textContent = en
            ? `${q.isTrap ? "⚠ Trap · " : ""}${q.points || 100} pts · ${q.timeSec || 20} s`
            : `${q.isTrap ? "⚠ Ловушка · " : ""}${q.points || 100} б. · ${q.timeSec || 20} сек`;
          qh.appendChild(qPrompt);
          qh.appendChild(badges);
          qb.appendChild(qh);

          (q.options || []).forEach((opt, oi) => {
            if (!opt) return;
            const oEl = document.createElement("div");
            oEl.className = "inspector-opt" + (oi === q.correctIndex ? " inspector-opt--correct" : "");
            oEl.textContent = `${letters[oi] || oi + 1}) ${opt}${oi === q.correctIndex ? "  ✓" : ""}`;
            qb.appendChild(oEl);
          });

          card.appendChild(qb);
        });
        bodyEl.appendChild(card);
      });
    }
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tab || "info";
      sound.playUiClick();
      render();
    });
  });

  function open(bookId) {
    currentBook = resolveBookForInspect(bookId);
    activeTab = "info";
    openFlag = true;
    modal.classList.remove("hidden");
    sound.playUiClick();
    render();
  }

  function close() {
    if (!openFlag) return;
    openFlag = false;
    modal.classList.add("hidden");
  }

  onUiLangChange(() => {
    if (openFlag) render();
  });

  btnClose.addEventListener("click", () => {
    sound.playUiClick();
    close();
  });
  backdrop.addEventListener("click", close);

  return {
    open,
    close,
    isOpen: () => openFlag,
  };
}
