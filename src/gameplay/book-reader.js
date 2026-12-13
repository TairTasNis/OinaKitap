import { sound } from "../audio/sound-engine.js";

/**
 * Контроллер интерактивной читалки книги после окончания 7 раундов:
 *  - Режим «match»: все 7 фактов и вопросов, которые выпали в этой игре
 *  - Режим «full»: вся книга целиком (все 25 фактов и все тесты с правильными ответами)
 */
export function createBookReaderController() {
  const modalEl = document.getElementById("book-reader-modal");
  const backdropEl = document.getElementById("book-reader-backdrop");
  const btnClose = document.getElementById("btn-reader-close");
  const tabMatch = document.getElementById("btn-reader-tab-match");
  const tabFull = document.getElementById("btn-reader-tab-full");
  const titleEl = document.getElementById("reader-book-title");
  const factMetaEl = document.getElementById("reader-fact-meta");
  const factTitleEl = document.getElementById("reader-fact-title");
  const factTextEl = document.getElementById("reader-fact-text");
  const questionsEl = document.getElementById("reader-questions-list");
  const btnPrev = document.getElementById("btn-reader-prev");
  const btnNext = document.getElementById("btn-reader-next");
  const counterEl = document.getElementById("reader-page-counter");
  const pillsEl = document.getElementById("reader-fact-pills");

  let openState = false;
  let mode = "match"; // 'match' | 'full'
  let bookTitle = "Интересные факты: Химия";
  let matchEntries = []; // [{ roundNumber, modifierName, fact, questions }]
  let fullEntries = [];  // [{ fact, questions }]
  let pageIndex = 0;

  function getActiveList() {
    return mode === "match" && matchEntries.length > 0 ? matchEntries : fullEntries;
  }

  function renderPage() {
    const list = getActiveList();
    if (!list.length) return;
    pageIndex = Math.max(0, Math.min(list.length - 1, pageIndex));
    const item = list[pageIndex];

    titleEl.textContent = bookTitle;
    tabMatch.classList.toggle("reader-tab--active", mode === "match");
    tabFull.classList.toggle("reader-tab--active", mode === "full");
    tabMatch.classList.toggle("hidden", matchEntries.length === 0);

    if (mode === "match" && item.roundNumber) {
      const modSuffix = item.modifierName ? ` · Модификатор: ${item.modifierName}` : "";
      factMetaEl.textContent = `Раунд ${item.roundNumber} · Факт №${item.fact.number}${modSuffix}`;
    } else {
      factMetaEl.textContent = `Факт №${item.fact.number} из ${fullEntries.length}`;
    }

    factTitleEl.textContent = item.fact.title || `Факт №${item.fact.number}`;
    factTextEl.textContent = item.fact.text || "";

    // Список вопросов и правильных ответов на правой странице
    questionsEl.innerHTML = "";
    const letters = ["A", "B", "C", "D"];
    const qs = item.questions || item.fact.questions || [];
    qs.forEach((q, qi) => {
      const qCard = document.createElement("div");
      qCard.className = "reader-q-card";

      const qHead = document.createElement("div");
      qHead.className = "reader-q-prompt";
      if (q.isTrap) {
        const badge = document.createElement("span");
        badge.className = "reader-trap-tag";
        badge.textContent = "⚠ Ловушка";
        qHead.appendChild(badge);
      }
      const pSpan = document.createElement("span");
      pSpan.textContent = `${qi + 1}. ${q.prompt}`;
      qHead.appendChild(pSpan);
      qCard.appendChild(qHead);

      const optsWrap = document.createElement("div");
      optsWrap.className = "reader-q-options";
      (q.options || []).forEach((optText, oi) => {
        const row = document.createElement("div");
        const isCorrect = oi === q.correctIndex;
        row.className = isCorrect ? "reader-q-opt reader-q-opt--correct" : "reader-q-opt";
        row.textContent = `${letters[oi]}. ${optText}${isCorrect ? " ✓" : ""}`;
        optsWrap.appendChild(row);
      });
      qCard.appendChild(optsWrap);
      questionsEl.appendChild(qCard);
    });

    counterEl.textContent = `${pageIndex + 1} / ${list.length}`;
    btnPrev.disabled = pageIndex <= 0;
    btnNext.disabled = pageIndex >= list.length - 1;

    // Быстрые номера страниц
    pillsEl.innerHTML = "";
    list.forEach((entry, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = idx === pageIndex ? "reader-pill reader-pill--active" : "reader-pill";
      b.textContent = mode === "match" ? `Р${entry.roundNumber}` : String(entry.fact.number);
      b.title = entry.fact.title || `Факт №${entry.fact.number}`;
      b.addEventListener("click", () => {
        if (idx === pageIndex) return;
        pageIndex = idx;
        sound.playPageFlip();
        renderPage();
      });
      pillsEl.appendChild(b);
    });
  }

  function open({ title, matchRounds = [], allFacts = [], initialMode = "match" } = {}) {
    bookTitle = title || "Интересные факты: Химия";
    matchEntries = matchRounds.map((r) => ({
      roundNumber: r.roundNumber,
      modifierName: r.modifier?.name || "",
      fact: {
        number: r.factNumber,
        title: r.factTitle,
        text: r.factText,
        questions: r.allQuestions || r.questions || [],
      },
      questions: r.questions || [],
    }));
    fullEntries = (allFacts || []).map((f) => ({
      fact: f,
      questions: f.questions || [],
    }));

    mode = initialMode === "full" || matchEntries.length === 0 ? "full" : "match";
    pageIndex = 0;
    openState = true;
    modalEl.classList.remove("hidden");
    sound.playBookOpen();
    renderPage();
  }

  function close() {
    if (!openState) return;
    openState = false;
    modalEl.classList.add("hidden");
  }

  btnClose.addEventListener("click", () => {
    sound.playUiClick();
    close();
  });
  backdropEl.addEventListener("click", close);

  tabMatch.addEventListener("click", () => {
    if (mode === "match") return;
    mode = "match";
    pageIndex = 0;
    sound.playPageFlip();
    renderPage();
  });
  tabFull.addEventListener("click", () => {
    if (mode === "full") return;
    mode = "full";
    pageIndex = 0;
    sound.playPageFlip();
    renderPage();
  });

  btnPrev.addEventListener("click", () => {
    if (pageIndex <= 0) return;
    pageIndex--;
    sound.playPageFlip();
    renderPage();
  });
  btnNext.addEventListener("click", () => {
    const list = getActiveList();
    if (pageIndex >= list.length - 1) return;
    pageIndex++;
    sound.playPageFlip();
    renderPage();
  });

  return {
    open,
    close,
    isOpen: () => openState,
    getState: () => ({
      open: openState,
      mode,
      pageIndex,
      totalPages: getActiveList().length,
    }),
  };
}
