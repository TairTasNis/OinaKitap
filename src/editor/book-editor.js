import { showToast } from "../shared/toast.js";
import { getUiLang, onUiLangChange } from "../shared/i18n.js";
import { sound } from "../audio/sound-engine.js";
import { countWords, computeReadingTimeSec } from "../gameplay/books-repository.js";
import { COVER_THEMES, publishCommunityBook } from "./community-books.js";

function makeNewQuestion(factIdx, qIdx) {
  return {
    id: `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    prompt: "",
    options: ["", "", "", ""],
    correctIndex: 0,
    isTrap: false,
    points: 100,
    timeSec: 20,
  };
}

function makeNewFact(num) {
  return {
    id: `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    number: num,
    title: `Факт №${num}`,
    text: "",
    questions: [makeNewQuestion(num - 1, 0)],
  };
}

function createInitialDraft() {
  const savedNick = (localStorage.getItem("oinakitap_nickname") || "").trim();
  return {
    title: "",
    author: savedNick || "Игрок",
    description: "",
    readingSpeedWpm: 250,
    coverTheme: "emerald",
    facts: [makeNewFact(1)],
  };
}

/**
 * Полноценный редактор пользовательских учебников сообщества:
 *  - Левая боковая панель со списком фактов и кнопкой «+» возле каждого факта для добавления тестового вопроса
 *  - Редактирование вопроса: текст, варианты A/B/C/D, правильный ответ, баллы за ответ и время на вопрос
 *  - Публикация в Firebase RTDB (`communityBooks/`)
 */
export function createBookEditorController({ onPublished, onClose } = {}) {
  const modal = document.createElement("div");
  modal.id = "book-editor-modal";
  modal.className = "chalk-modal hidden";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Редактор учебника");
  modal.innerHTML = `
    <div class="chalk-modal-backdrop" data-close="1"></div>
    <div class="chalk-modal-shell">
      <div class="chalk-modal-header">
        <h2 class="chalk-modal-title">✎ Редактор учебника</h2>
        <div class="chalk-modal-header-actions">
          <button id="btn-editor-publish" class="chalk-btn chalk-btn--primary" type="button">✦ Опубликовать</button>
          <button id="btn-editor-close" class="chalk-btn chalk-btn--icon" type="button" aria-label="Закрыть">✕</button>
        </div>
      </div>
      <div class="editor-body">
        <aside class="editor-sidebar">
          <div class="editor-sidebar-top">
            <button id="btn-editor-book-settings" class="chalk-btn chalk-btn--sm" type="button">⚙ Настройки учебника</button>
            <button id="btn-editor-add-fact" class="chalk-btn chalk-btn--primary chalk-btn--sm" type="button">+ Добавить факт</button>
          </div>
          <div id="editor-tree" class="editor-tree"></div>
        </aside>
        <div id="editor-main" class="editor-main"></div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const treeEl = modal.querySelector("#editor-tree");
  const mainEl = modal.querySelector("#editor-main");
  const btnPublish = modal.querySelector("#btn-editor-publish");
  const btnClose = modal.querySelector("#btn-editor-close");
  const btnBookSettings = modal.querySelector("#btn-editor-book-settings");
  const btnAddFact = modal.querySelector("#btn-editor-add-fact");
  const backdrop = modal.querySelector(".chalk-modal-backdrop");

  let openFlag = false;
  let publishing = false;
  let draft = createInitialDraft();
  // selection: { type: 'book' } | { type: 'fact', factIdx } | { type: 'question', factIdx, qIdx }
  let selection = { type: "book" };

  function renderTree() {
    treeEl.innerHTML = "";
    btnBookSettings.classList.toggle("chalk-btn--primary", selection.type === "book");

    draft.facts.forEach((fact, fIdx) => {
      fact.number = fIdx + 1;
      const group = document.createElement("div");
      group.className = "editor-fact-group";

      const row = document.createElement("div");
      row.className = "editor-fact-row";

      const factBtn = document.createElement("button");
      factBtn.type = "button";
      factBtn.className =
        "editor-tree-item" +
        (selection.type === "fact" && selection.factIdx === fIdx ? " editor-tree-item--active" : "");
      factBtn.textContent = `${fIdx + 1}. ${fact.title || `Факт №${fIdx + 1}`}`;
      factBtn.addEventListener("click", () => {
        selection = { type: "fact", factIdx: fIdx };
        sound.playUiClick();
        renderAll();
      });

      const addQBtn = document.createElement("button");
      addQBtn.type = "button";
      addQBtn.className = "editor-plus-btn";
      addQBtn.title = "Добавить тестовый вопрос к этому факту";
      addQBtn.textContent = "+";
      addQBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        fact.questions.push(makeNewQuestion(fIdx, fact.questions.length));
        selection = { type: "question", factIdx: fIdx, qIdx: fact.questions.length - 1 };
        sound.playUiClick();
        renderAll();
      });

      row.appendChild(factBtn);
      row.appendChild(addQBtn);

      if (draft.facts.length > 1) {
        const delFBtn = document.createElement("button");
        delFBtn.type = "button";
        delFBtn.className = "editor-del-btn";
        delFBtn.title = "Удалить факт";
        delFBtn.textContent = "✕";
        delFBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          draft.facts.splice(fIdx, 1);
          selection = { type: "fact", factIdx: Math.max(0, fIdx - 1) };
          sound.playUiClick();
          renderAll();
        });
        row.appendChild(delFBtn);
      }

      group.appendChild(row);

      if (fact.questions.length > 0) {
        const nest = document.createElement("div");
        nest.className = "editor-questions-nest";
        fact.questions.forEach((q, qIdx) => {
          const qRow = document.createElement("div");
          qRow.className = "editor-q-row";

          const qBtn = document.createElement("button");
          qBtn.type = "button";
          qBtn.className =
            "editor-q-item" +
            (selection.type === "question" && selection.factIdx === fIdx && selection.qIdx === qIdx
              ? " editor-q-item--active"
              : "");
          const labelSpan = document.createElement("span");
          labelSpan.className = "editor-q-text";
          labelSpan.textContent = `В${qIdx + 1}: ${q.prompt ? q.prompt.slice(0, 24) : "Новый вопрос"}`;
          const metaSpan = document.createElement("span");
          metaSpan.className = "editor-q-meta";
          metaSpan.textContent = `${q.points || 100}б · ${q.timeSec || 20}с`;
          qBtn.appendChild(labelSpan);
          qBtn.appendChild(metaSpan);
          qBtn.addEventListener("click", () => {
            selection = { type: "question", factIdx: fIdx, qIdx };
            sound.playUiClick();
            renderAll();
          });

          qRow.appendChild(qBtn);

          if (fact.questions.length > 1) {
            const delQBtn = document.createElement("button");
            delQBtn.type = "button";
            delQBtn.className = "editor-del-btn";
            delQBtn.title = "Удалить вопрос";
            delQBtn.textContent = "✕";
            delQBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              fact.questions.splice(qIdx, 1);
              selection = { type: "fact", factIdx: fIdx };
              sound.playUiClick();
              renderAll();
            });
            qRow.appendChild(delQBtn);
          }

          nest.appendChild(qRow);
        });
        group.appendChild(nest);
      }

      treeEl.appendChild(group);
    });
  }

  function renderMain() {
    mainEl.innerHTML = "";

    if (selection.type === "book") {
      const h = document.createElement("div");
      h.className = "editor-section-title";
      h.textContent = "Настройки учебника";
      mainEl.appendChild(h);

      const titleField = document.createElement("div");
      titleField.className = "editor-field";
      titleField.innerHTML = `<label class="editor-label">Название учебника</label>`;
      const titleInput = document.createElement("input");
      titleInput.className = "editor-input";
      titleInput.maxLength = 64;
      titleInput.placeholder = "Например: Удивительная биология";
      titleInput.value = draft.title;
      titleInput.addEventListener("input", () => {
        draft.title = titleInput.value;
      });
      titleField.appendChild(titleInput);
      mainEl.appendChild(titleField);

      const row = document.createElement("div");
      row.className = "editor-field-row";

      const authorField = document.createElement("div");
      authorField.className = "editor-field";
      authorField.innerHTML = `<label class="editor-label">Автор</label>`;
      const authorInput = document.createElement("input");
      authorInput.className = "editor-input";
      authorInput.maxLength = 28;
      authorInput.value = draft.author;
      authorInput.addEventListener("input", () => {
        draft.author = authorInput.value;
      });
      authorField.appendChild(authorInput);

      const wpmField = document.createElement("div");
      wpmField.className = "editor-field";
      wpmField.innerHTML = `<label class="editor-label">Скорость чтения (сл/мин)</label>`;
      const wpmInput = document.createElement("input");
      wpmInput.type = "number";
      wpmInput.className = "editor-input";
      wpmInput.min = "80";
      wpmInput.max = "500";
      wpmInput.value = String(draft.readingSpeedWpm);
      wpmInput.addEventListener("input", () => {
        draft.readingSpeedWpm = Math.max(80, Math.min(500, Number(wpmInput.value) || 250));
      });
      wpmField.appendChild(wpmInput);

      row.appendChild(authorField);
      row.appendChild(wpmField);
      mainEl.appendChild(row);

      const descField = document.createElement("div");
      descField.className = "editor-field";
      descField.innerHTML = `<label class="editor-label">Описание учебника</label>`;
      const descArea = document.createElement("textarea");
      descArea.className = "editor-textarea";
      descArea.maxLength = 280;
      descArea.style.minHeight = "96px";
      descArea.placeholder = "О чём этот учебник? Увидят игроки при нажатии ПКМ по книге.";
      descArea.value = draft.description;
      descArea.addEventListener("input", () => {
        draft.description = descArea.value;
      });
      descField.appendChild(descArea);
      mainEl.appendChild(descField);

      const themeField = document.createElement("div");
      themeField.className = "editor-field";
      themeField.innerHTML = `<label class="editor-label">Цвет обложки</label>`;
      const themesWrap = document.createElement("div");
      themesWrap.className = "editor-themes";
      for (const th of COVER_THEMES) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "editor-theme-chip" + (draft.coverTheme === th.id ? " editor-theme-chip--active" : "");
        chip.style.background = `linear-gradient(135deg, ${th.bgA}, ${th.bgB})`;
        chip.textContent = th.name;
        chip.addEventListener("click", () => {
          draft.coverTheme = th.id;
          sound.playUiClick();
          renderMain();
        });
        themesWrap.appendChild(chip);
      }
      themeField.appendChild(themesWrap);
      mainEl.appendChild(themeField);
      return;
    }

    if (selection.type === "fact") {
      const fact = draft.facts[selection.factIdx];
      if (!fact) return;

      const h = document.createElement("div");
      h.className = "editor-section-title";
      h.textContent = `Факт №${selection.factIdx + 1}`;
      mainEl.appendChild(h);

      const titleField = document.createElement("div");
      titleField.className = "editor-field";
      titleField.innerHTML = `<label class="editor-label">Заголовок факта</label>`;
      const titleInput = document.createElement("input");
      titleInput.className = "editor-input";
      titleInput.maxLength = 72;
      titleInput.placeholder = "Короткое название факта";
      titleInput.value = fact.title;
      titleInput.addEventListener("input", () => {
        fact.title = titleInput.value;
        renderTree();
      });
      titleField.appendChild(titleInput);
      mainEl.appendChild(titleField);

      const textField = document.createElement("div");
      const wordsSpan = document.createElement("span");
      wordsSpan.className = "editor-label-hint";
      const updateWordHint = () => {
        const wc = countWords(fact.text);
        const sec = computeReadingTimeSec(fact.text, draft.readingSpeedWpm);
        wordsSpan.textContent = `${wc} сл. · ~${sec} сек на чтение`;
      };
      updateWordHint();

      const lbl = document.createElement("label");
      lbl.className = "editor-label";
      lbl.textContent = "Текст факта";
      lbl.appendChild(wordsSpan);
      textField.className = "editor-field";
      textField.appendChild(lbl);

      const area = document.createElement("textarea");
      area.className = "editor-textarea";
      area.style.minHeight = "220px";
      area.placeholder = "Напишите интересный факт, который игроки будут читать перед тестом...";
      area.value = fact.text;
      area.addEventListener("input", () => {
        fact.text = area.value;
        updateWordHint();
      });
      textField.appendChild(area);
      mainEl.appendChild(textField);

      const quickAdd = document.createElement("button");
      quickAdd.type = "button";
      quickAdd.className = "chalk-btn chalk-btn--primary";
      quickAdd.style.alignSelf = "flex-start";
      quickAdd.textContent = `+ Добавить тестовый вопрос к факту (${fact.questions.length})`;
      quickAdd.addEventListener("click", () => {
        fact.questions.push(makeNewQuestion(selection.factIdx, fact.questions.length));
        selection = { type: "question", factIdx: selection.factIdx, qIdx: fact.questions.length - 1 };
        sound.playUiClick();
        renderAll();
      });
      mainEl.appendChild(quickAdd);
      return;
    }

    if (selection.type === "question") {
      const fact = draft.facts[selection.factIdx];
      const q = fact?.questions?.[selection.qIdx];
      if (!fact || !q) return;

      const h = document.createElement("div");
      h.className = "editor-section-title";
      h.textContent = `Факт №${selection.factIdx + 1} · Вопрос ${selection.qIdx + 1}`;
      mainEl.appendChild(h);

      const promptField = document.createElement("div");
      promptField.className = "editor-field";
      promptField.innerHTML = `<label class="editor-label">Текст вопроса</label>`;
      const promptArea = document.createElement("textarea");
      promptArea.className = "editor-textarea";
      promptArea.style.minHeight = "92px";
      promptArea.placeholder = "Введите тестовый вопрос по факту...";
      promptArea.value = q.prompt;
      promptArea.addEventListener("input", () => {
        q.prompt = promptArea.value;
        renderTree();
      });
      promptField.appendChild(promptArea);
      mainEl.appendChild(promptField);

      // Options A, B, C, D + correct answer button
      const optField = document.createElement("div");
      optField.className = "editor-field";
      optField.innerHTML = `<label class="editor-label">Варианты ответа A / B / C / D <span class="editor-label-hint">выберите верный</span></label>`;
      const grid = document.createElement("div");
      grid.className = "editor-options-grid";
      const letters = ["A", "B", "C", "D"];

      letters.forEach((letter, idx) => {
        const row = document.createElement("div");
        row.className = "editor-opt-row";

        const corrBtn = document.createElement("button");
        corrBtn.type = "button";
        corrBtn.className =
          "editor-opt-correct" + (q.correctIndex === idx ? " editor-opt-correct--active" : "");
        corrBtn.textContent = q.correctIndex === idx ? `✓ ${letter} верный` : `Вариант ${letter}`;
        corrBtn.addEventListener("click", () => {
          q.correctIndex = idx;
          sound.playUiClick();
          renderMain();
        });

        const inp = document.createElement("input");
        inp.className = "editor-input";
        inp.placeholder = `Текст варианта ${letter}...`;
        inp.value = q.options[idx] || "";
        inp.addEventListener("input", () => {
          q.options[idx] = inp.value;
        });

        row.appendChild(corrBtn);
        row.appendChild(inp);
        grid.appendChild(row);
      });
      optField.appendChild(grid);
      mainEl.appendChild(optField);

      // Custom Points & Time per Question!
      const cfgRow = document.createElement("div");
      cfgRow.className = "editor-field-row";

      const ptsField = document.createElement("div");
      ptsField.className = "editor-field";
      ptsField.innerHTML = `<label class="editor-label">Баллы за ответ <span class="editor-label-hint">10–1000</span></label>`;
      const ptsInput = document.createElement("input");
      ptsInput.type = "number";
      ptsInput.className = "editor-input";
      ptsInput.min = "10";
      ptsInput.max = "1000";
      ptsInput.step = "10";
      ptsInput.value = String(q.points ?? 100);
      ptsInput.addEventListener("input", () => {
        q.points = Math.max(10, Math.min(1000, Number(ptsInput.value) || 100));
        renderTree();
      });
      ptsField.appendChild(ptsInput);

      const timeField = document.createElement("div");
      timeField.className = "editor-field";
      timeField.innerHTML = `<label class="editor-label">Время на вопрос (сек) <span class="editor-label-hint">5–120</span></label>`;
      const timeInput = document.createElement("input");
      timeInput.type = "number";
      timeInput.className = "editor-input";
      timeInput.min = "5";
      timeInput.max = "120";
      timeInput.step = "1";
      timeInput.value = String(q.timeSec ?? 20);
      timeInput.addEventListener("input", () => {
        q.timeSec = Math.max(5, Math.min(120, Number(timeInput.value) || 20));
        renderTree();
      });
      timeField.appendChild(timeInput);

      cfgRow.appendChild(ptsField);
      cfgRow.appendChild(timeField);
      mainEl.appendChild(cfgRow);

      // Trap question checkbox
      const trapLbl = document.createElement("label");
      trapLbl.className = "editor-checkbox-label";
      const trapChk = document.createElement("input");
      trapChk.type = "checkbox";
      trapChk.checked = Boolean(q.isTrap);
      trapChk.addEventListener("change", () => {
        q.isTrap = trapChk.checked;
      });
      trapLbl.appendChild(trapChk);
      trapLbl.appendChild(document.createTextNode("⚠ Отметить как «вопрос-ловушку» (на точные детали)"));
      mainEl.appendChild(trapLbl);
    }
  }

  function renderAll() {
    renderTree();
    renderMain();
  }

  function validateDraft() {
    if (!draft.title.trim()) {
      selection = { type: "book" };
      renderAll();
      return "Введите название учебника";
    }
    if (!draft.facts.length) {
      return "Добавьте хотя бы один факт";
    }
    for (let i = 0; i < draft.facts.length; i++) {
      const f = draft.facts[i];
      if (!f.text.trim()) {
        selection = { type: "fact", factIdx: i };
        renderAll();
        return `Заполните текст для Факта №${i + 1}`;
      }
      if (!f.questions.length) {
        selection = { type: "fact", factIdx: i };
        renderAll();
        return `Добавьте хотя бы один вопрос к Факту №${i + 1}`;
      }
      for (let qi = 0; qi < f.questions.length; qi++) {
        const q = f.questions[qi];
        if (!q.prompt.trim()) {
          selection = { type: "question", factIdx: i, qIdx: qi };
          renderAll();
          return `Введите текст вопроса ${qi + 1} в Факте №${i + 1}`;
        }
        const filled = q.options.filter((o) => o && o.trim().length > 0);
        if (filled.length < 2 || !(q.options[q.correctIndex] || "").trim()) {
          selection = { type: "question", factIdx: i, qIdx: qi };
          renderAll();
          return `Заполните варианты ответа (включая верный) в Факте №${i + 1}, вопрос ${qi + 1}`;
        }
      }
    }
    return null;
  }

  btnBookSettings.addEventListener("click", () => {
    selection = { type: "book" };
    sound.playUiClick();
    renderAll();
  });

  btnAddFact.addEventListener("click", () => {
    draft.facts.push(makeNewFact(draft.facts.length + 1));
    selection = { type: "fact", factIdx: draft.facts.length - 1 };
    sound.playUiClick();
    renderAll();
  });

  btnPublish.addEventListener("click", async () => {
    if (publishing) return;
    const errMsg = validateDraft();
    if (errMsg) {
      showToast(errMsg, 3200);
      return;
    }
    publishing = true;
    btnPublish.textContent = "Публикация...";
    const res = await publishCommunityBook(draft);
    publishing = false;
    btnPublish.textContent = "✦ Опубликовать";
    if (!res.ok) {
      showToast(res.error || "Не удалось опубликовать учебник", 3200);
      return;
    }
    sound.playCatchSuccess();
    showToast(`Учебник «${res.book.title}» опубликован в учебниках сообщества!`, 3400);
    close();
    onPublished?.(res.book);
  });

  function syncEditorChrome() {
    const en = getUiLang() === "en";
    const h2 = modal.querySelector(".chalk-modal-title");
    if (h2) h2.textContent = en ? "✎ Textbook Editor" : "✎ Редактор учебника";
    if (!publishing) btnPublish.textContent = en ? "✦ Publish" : "✦ Опубликовать";
    btnBookSettings.textContent = en ? "⚙ Textbook Settings" : "⚙ Настройки учебника";
    btnAddFact.textContent = en ? "+ Add Fact" : "+ Добавить факт";
  }

  onUiLangChange(() => {
    syncEditorChrome();
    if (openFlag) renderAll();
  });

  function open(reset = true) {
    if (reset) {
      draft = createInitialDraft();
      selection = { type: "book" };
    }
    syncEditorChrome();
    openFlag = true;
    modal.classList.remove("hidden");
    renderAll();
  }

  function close() {
    if (!openFlag) return;
    openFlag = false;
    modal.classList.add("hidden");
    onClose?.();
  }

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
