/**
 * OinaKitap Localization (RU / EN) — persisted in localStorage (`oinakitap_ui_lang`).
 * Exposes `window.OinaKitapI18n` so both ES modules and non-module 3D book textures
 * stay 100% synchronized when switching languages in Settings.
 */

const UI_LANG_KEY = "oinakitap_ui_lang";

const DICT = {
  ru: {
    // Main menu & Settings
    "menu.play": "Играть",
    "menu.settings": "Настройки",
    "menu.help": "Помощь",
    "menu.helpTipText": "💡 Совет: откройте вкладку «Помощь» — там о проекте, обучение режимам и ссылки!",
    "menu.helpTipBtn": "📖 Открыть",
    "menu.exit": "Выход",
    "settings.title": "Настройки",
    "settings.volume": "Громкость",
    "settings.music": "Музыка",
    "settings.uiLang": "Язык интерфейса",
    "settings.voiceLang": "Язык озвучки",
    "settings.fullscreen": "Полный экран",
    "settings.done": "Готово",

    // Pause menu
    "pause.title": "Пауза",
    "pause.sub": "Игра продолжается в реальном времени",
    "pause.resume": "Продолжить",
    "pause.settings": "Настройки",
    "pause.exit": "Выйти из игры",

    // Spread 1 (Setup)
    "setup.modeTitle": "Режим игры",
    "setup.bookTitle": "Выбор книги",
    "setup.bots": "Игра с ботами",
    "setup.botCount": "Количество ботов",
    "setup.botDiff": "Сложность ботов:",
    "setup.diffEasy": "Лёгкая",
    "setup.diffMedium": "Средняя",
    "setup.diffHard": "Сложная",
    "setup.diffHintEasy": "Медленные, часто ошибаются, почти не ловят",
    "setup.diffHintMedium": "Средняя скорость, списывают и следят за классом",
    "setup.diffHintHard": "Быстрые и точные, байтят и сразу ловят на списывании!",
    "setup.multiplayer": "Мультиплеер",
    "setup.createRoom": "Создать комнату",
    "setup.joinRoom": "Зайти в комнату",
    "setup.roomCode": "Код комнаты (4 англ. буквы):",
    "setup.searchingRoom": "Поиск комнаты...",
    "setup.bookChem": "Химия",
    "setup.bookPhys": "Физика и Космос",
    "setup.factsN": "{n} фактов",
    "setup.booksN": "{n} книг",
    "setup.hostPicksBook": "Книгу выбирает создатель комнаты",
    "setup.communityBooks": "Учебники сообщества",
    "setup.noCommBooks": "Пока нет учебников сообщества",
    "setup.noCommSub1": "Создайте свой учебник с фактами и тестами —",
    "setup.noCommSub2": "и он сразу появится здесь для всех игроков!",
    "setup.authorPrefix": "Автор: {author} · {n} фактов",
    "setup.rangeOf": "↕ {from}–{to} из {total}",
    "setup.createBook": "+ Создать учебник",
    "setup.continue": "Продолжить →",
    "setup.joining": "Подключение...",
    "setup.rightClickHint": "ПКМ (или долгое нажатие) по книге — сведения, факты и вопросы",

    // Spread 2 (Multiplayer Lobby)
    "lobby.roomTitle": "Комната",
    "lobby.codePrefix": "Код: {code}",
    "lobby.copyCode": "Скопировать код",
    "lobby.copyShort": "Копировать",
    "lobby.copied": "✓ Скопировано!",
    "lobby.copiedShort": "Скопировано ✓",
    "lobby.creatingRoom": "Создание комнаты...",
    "lobby.scrollHint": "↕ колёсико мыши",
    "lobby.gameMode": "Режим матча",
    "lobby.modeClassic": "Классика",
    "lobby.modeRedacted": "Замазано",
    "lobby.modeClassicHint": "Чтение факта + тест A/B/C/D + списывание",
    "lobby.modeRedactedHint": "Jackbox-шоу: угадай замазанное слово и голосуй!",
    "lobby.bookSection": "Учебник",
    "lobby.selectedBookCaps": "ВЫБРАННАЯ КНИГА",
    "lobby.memberRole": "Участник комнаты",
    "lobby.changeBook": "Сменить",
    "lobby.hideBooks": "✕ Скрыть книги",
    "lobby.changeBookBtn": "✎ Сменить книгу",
    "lobby.createCommTitle": "Создать свой учебник сообщества",
    "lobby.createCommRmbHint": "ПКМ по любой книге — просмотр фактов и вопросов",
    "lobby.createBtnShort": "+ Создать",
    "lobby.settingsTitle": "Настройки игры",
    "lobby.hostEdits": "настраивает хост",
    "lobby.guestViews": "просмотр (меняет хост)",
    "lobby.rounds": "Раундов",
    "lobby.roundsCount": "Количество раундов",
    "lobby.roundShort": "{n} р.",
    "lobby.roundN": "Раунд {n}",
    "lobby.roundChances": "Шанс модификатора по раундам",
    "lobby.doubleRead": "Двойное время на чтение (×2)",
    "lobby.doubleAnswer": "Двойное время на ответ (×2)",
    "lobby.allowCheating": "Разрешить списывание и байт",
    "lobby.modifiers": "Модификаторы раундов",
    "lobby.modsAllOn": "Включить все",
    "lobby.modsAllOff": "Выключить все",
    "lobby.modsReset": "Сброс весов",
    "lobby.yourCharCaps": "ВАШ ПЕРСОНАЖ",
    "lobby.players": "Участники",
    "lobby.yourName": "Ваше имя",
    "lobby.enterName": "Введите имя...",
    "lobby.connectingRoom": "Подключение к комнате...",
    "lobby.kick": "Кик",
    "lobby.youTag": "(вы)",
    "lobby.ms": "мс",
    "lobby.playerDefault": "Игрок",
    "lobby.startGame": "Начать игру",
    "lobby.waitHost": "Ожидание начала игры от хоста...",
    "lobby.onlyHost": "Настройки может менять только хост комнаты",
    "lobby.skinTitle": "Скин персонажа",
    "lobby.skinColorCaps": "ЦВЕТ СКИНА",
    "lobby.skinShapeCaps": "ФОРМА ФИГУРЫ",
    "lobby.taken": "Занято",

    // Gameplay HUD
    "hud.round": "Раунд {n} / {total}",
    "hud.results": "Итоги ({total} раундов)",
    "hud.reading": "Чтение",
    "hud.question": "Вопрос {n}/{total}",
    "hud.bonusPts": "⚡ ×{mult} очки за ответ",
    "hud.look": "👁 Осмотреться (зажмите / Пробел)",
    "hud.lookCompact": "👁 Осмотреться",
    "hud.backToBook": "↓ К книге (Пробел)",
    "hud.backToBookCompact": "↓ К книге",
    "hud.lookDisabled": "🚫 Осмотр отключён",
    "hud.lookDisabledCompact": "🚫 Осмотр",
    "hud.cheat": "📝 Списать (зажмите)",
    "hud.cheatCompact": "📝 Списать",
    "hud.cheatClose": "↓ Убрать шпаргалку",
    "hud.cheatCloseCompact": "↓ Убрать",
    "hud.cheatDisabled": "🚫 Списать нельзя",
    "hud.cheatDisabledCompact": "🚫 Нельзя",
    "hud.bait": "🎭 Байт",
    "hud.baitStop": "🎭 Отменить байт",
    "hud.baitStopCompact": "🎭 Стоп",
    "hud.baitToast": "Вы притворяетесь, что списываете! Если соперник клюнет — получите +50 очков",
    "hud.lookHintQuiz": "Зажмите мышь или A/D · Клик по списывающему: {mult} / ложная тревога: −{pen}",
    "hud.lookHintQuizMobile": "Водите пальцем · Тап по списывающему: {mult} / −{pen}",
    "hud.lookHintRead": "Зажмите мышь или клавиши A/D, чтобы осмотреть класс",
    "hud.lookHintReadMobile": "Водите пальцем, чтобы осмотреть класс",
    "hud.tapFactZoom": "🔍 Нажмите на факт, чтобы приблизить",
    "hud.factZoomCloseHint": "Нажмите снаружи или ✕, чтобы вернуться к парте",
    "hud.factTitle": "Факт №{n}",
    "hud.countdownPrepare": "Раунд {n}/{total} · Приготовьтесь читать…",
    "hud.page2": "Стр. 2 →",
    "hud.page1": "← Стр. 1",
    "hud.leaderboard": "Лидерборд →",
    "hud.toQuestion": "← К вопросу",
    "hud.endBoard": "📋 Доска итогов",
    "hud.endBook": "📖 К тетради",
    "hud.matchFacts": "📚 Факты этой игры ({n})",
    "hud.openFullBook": "📖 Открыть всю книгу ({n})",
    "hud.exitMenu": "Выйти в меню",

    // Redacted («Замазано» Jackbox Mode)
    "red.title": "ЗАМАЗАНО!",
    "red.subtitle": "Школьное шоу · Угадай, что стёрли с доски!",
    "red.roundBadge": "Раунд {n} / {total}",
    "red.phaseWrite": "Впиши ответ!",
    "red.phaseReveal": "Ответы класса!",
    "red.phaseVote": "Голосуй за лучший!",
    "red.phaseTruth": "Стираем замазку!",
    "red.phaseScores": "Доска почёта",
    "red.phaseFinale": "Финал шоу!",
    "red.inputPlaceholder": "Впиши пропущенное слово или смешную версию...",
    "red.submitBtn": "Мелом на доску!",
    "red.submitted": "✓ Ответ на доске! Ждём остальных...",
    "red.submittedCount": "Сдали: {done} / {total}",
    "red.yourCard": "Твой ответ",
    "red.voteBtn": "Голосовать!",
    "red.voted": "✓ Голос засчитан!",
    "red.votesLabel": "{n} гол.",
    "red.bestAnswerBadge": "★ Лучший ответ!",
    "red.exactMatchBadge": "🎯 В точку! +200",
    "red.realWordLabel": "В учебнике было:",
    "red.hostName": "Ведущий",
    "red.playAgain": "Сыграть ещё раунд!",
    "red.backLobby": "Выйти в меню",
    "red.nextRoundSoon": "Следующий раунд...",
    "red.skipWait": "Далее →",
    "red.voiceChanged": "Язык озвучки: {lang}",
    "red.uiChanged": "Язык интерфейса: {lang}",
  },
  en: {
    // Main menu & Settings
    "menu.play": "Play",
    "menu.settings": "Settings",
    "menu.help": "Help",
    "menu.helpTipText": "💡 Tip: open the «Help» book for project overview, mode tutorials & links!",
    "menu.helpTipBtn": "📖 Open Help",
    "menu.exit": "Exit",
    "settings.title": "Settings",
    "settings.volume": "Master Volume",
    "settings.music": "Soundtrack",
    "settings.uiLang": "Interface Language",
    "settings.voiceLang": "Voice-Over Language",
    "settings.fullscreen": "Fullscreen",
    "settings.done": "Done",

    // Pause menu
    "pause.title": "Paused",
    "pause.sub": "Game continues in real time",
    "pause.resume": "Resume",
    "pause.settings": "Settings",
    "pause.exit": "Leave Match",

    // Spread 1 (Setup)
    "setup.modeTitle": "Game Mode",
    "setup.bookTitle": "Choose Book",
    "setup.bots": "Play with Bots",
    "setup.botCount": "Number of Bots",
    "setup.botDiff": "Bot Difficulty:",
    "setup.diffEasy": "Easy",
    "setup.diffMedium": "Medium",
    "setup.diffHard": "Hard",
    "setup.diffHintEasy": "Slower, more mistakes, rarely catch you",
    "setup.diffHintMedium": "Balanced speed, sometimes cheat & watch class",
    "setup.diffHintHard": "Fast & accurate, bait & catch cheaters fast!",
    "setup.multiplayer": "Multiplayer",
    "setup.createRoom": "Create Room",
    "setup.joinRoom": "Join Room",
    "setup.roomCode": "Room Code (4 letters):",
    "setup.searchingRoom": "Searching room...",
    "setup.bookChem": "Chemistry",
    "setup.bookPhys": "Physics & Space",
    "setup.factsN": "{n} facts",
    "setup.booksN": "{n} books",
    "setup.hostPicksBook": "Room host chooses the textbook",
    "setup.communityBooks": "Community Textbooks",
    "setup.noCommBooks": "No community textbooks yet",
    "setup.noCommSub1": "Create your own textbook with facts & quizzes —",
    "setup.noCommSub2": "and it will appear here right away for everyone!",
    "setup.authorPrefix": "By: {author} · {n} facts",
    "setup.rangeOf": "↕ {from}–{to} of {total}",
    "setup.createBook": "+ Create Textbook",
    "setup.continue": "Continue →",
    "setup.joining": "Connecting...",
    "setup.rightClickHint": "Right-click (or long press) a book for details, facts & questions",

    // Spread 2 (Multiplayer Lobby)
    "lobby.roomTitle": "Room",
    "lobby.codePrefix": "Code: {code}",
    "lobby.copyCode": "Copy Code",
    "lobby.copyShort": "Copy",
    "lobby.copied": "✓ Copied!",
    "lobby.copiedShort": "Copied ✓",
    "lobby.creatingRoom": "Creating room...",
    "lobby.scrollHint": "↕ mouse wheel",
    "lobby.gameMode": "Match Mode",
    "lobby.modeClassic": "Classic",
    "lobby.modeRedacted": "Redacted",
    "lobby.modeClassicHint": "Read fact + A/B/C/D quiz + cheating",
    "lobby.modeRedactedHint": "Jackbox party: guess the smudged word & vote!",
    "lobby.bookSection": "Textbook",
    "lobby.selectedBookCaps": "SELECTED BOOK",
    "lobby.memberRole": "Room Member",
    "lobby.changeBook": "Switch",
    "lobby.hideBooks": "✕ Hide Books",
    "lobby.changeBookBtn": "✎ Switch Book",
    "lobby.createCommTitle": "Create your own Community Textbook",
    "lobby.createCommRmbHint": "Right-click any book to inspect facts & questions",
    "lobby.createBtnShort": "+ Create",
    "lobby.settingsTitle": "Match Settings",
    "lobby.hostEdits": "host controls",
    "lobby.guestViews": "view only (host edits)",
    "lobby.rounds": "Rounds",
    "lobby.roundsCount": "Number of Rounds",
    "lobby.roundShort": "{n} r.",
    "lobby.roundN": "Round {n}",
    "lobby.roundChances": "Modifier chance per round",
    "lobby.doubleRead": "Double reading time (×2)",
    "lobby.doubleAnswer": "Double answer time (×2)",
    "lobby.allowCheating": "Allow cheating & baiting",
    "lobby.modifiers": "Round Modifiers",
    "lobby.modsAllOn": "Enable All",
    "lobby.modsAllOff": "Disable All",
    "lobby.modsReset": "Reset Weights",
    "lobby.yourCharCaps": "YOUR CHARACTER",
    "lobby.players": "Players",
    "lobby.yourName": "Your Name",
    "lobby.enterName": "Enter name...",
    "lobby.connectingRoom": "Connecting to room...",
    "lobby.kick": "Kick",
    "lobby.youTag": "(you)",
    "lobby.ms": "ms",
    "lobby.playerDefault": "Player",
    "lobby.startGame": "Start Game",
    "lobby.waitHost": "Waiting for host to start...",
    "lobby.onlyHost": "Only the room host can change settings",
    "lobby.skinTitle": "Character Skin",
    "lobby.skinColorCaps": "SKIN COLOR",
    "lobby.skinShapeCaps": "FIGURE SHAPE",
    "lobby.taken": "Taken",

    // Gameplay HUD
    "hud.round": "Round {n} / {total}",
    "hud.results": "Results ({total} rounds)",
    "hud.reading": "Reading",
    "hud.question": "Q {n}/{total}",
    "hud.bonusPts": "⚡ ×{mult} answer points",
    "hud.look": "👁 Look Around (Hold / Space)",
    "hud.lookCompact": "👁 Look",
    "hud.backToBook": "↓ To Book (Space)",
    "hud.backToBookCompact": "↓ Book",
    "hud.lookDisabled": "🚫 Looking Disabled",
    "hud.lookDisabledCompact": "🚫 No Look",
    "hud.cheat": "📝 Cheat (Hold)",
    "hud.cheatCompact": "📝 Cheat",
    "hud.cheatClose": "↓ Hide Cheat Sheet",
    "hud.cheatCloseCompact": "↓ Hide",
    "hud.cheatDisabled": "🚫 No Cheating",
    "hud.cheatDisabledCompact": "🚫 Blocked",
    "hud.bait": "🎭 Bait",
    "hud.baitStop": "🎭 Cancel Bait",
    "hud.baitStopCompact": "🎭 Stop",
    "hud.baitToast": "Pretending to cheat! If a rival snitches on you, you earn +50 pts!",
    "hud.lookHintQuiz": "Drag mouse or A/D · Click a cheater: {mult} / false alarm: −{pen}",
    "hud.lookHintQuizMobile": "Drag finger · Tap a cheater: {mult} / −{pen}",
    "hud.lookHintRead": "Drag mouse or A/D keys to look around class",
    "hud.lookHintReadMobile": "Drag finger to look around class",
    "hud.tapFactZoom": "🔍 Tap the fact to zoom in",
    "hud.factZoomCloseHint": "Tap outside or ✕ to return to desk",
    "hud.factTitle": "Fact #{n}",
    "hud.countdownPrepare": "Round {n}/{total} · Get ready to read…",
    "hud.page2": "Page 2 →",
    "hud.page1": "← Page 1",
    "hud.leaderboard": "Scores →",
    "hud.toQuestion": "← Question",
    "hud.endBoard": "📋 Stats Board",
    "hud.endBook": "📖 To Book",
    "hud.matchFacts": "📚 Match Facts ({n})",
    "hud.openFullBook": "📖 Full Textbook ({n})",
    "hud.exitMenu": "Exit to Menu",

    // Redacted («Замазано» Jackbox Mode)
    "red.title": "REDACTED!",
    "red.subtitle": "Classroom Party · Fill in the chalk smudge!",
    "red.roundBadge": "Round {n} / {total}",
    "red.phaseWrite": "Write your answer!",
    "red.phaseReveal": "Class Answers!",
    "red.phaseVote": "Vote for the best!",
    "red.phaseTruth": "Wiping the smudge!",
    "red.phaseScores": "Chalkboard Scores",
    "red.phaseFinale": "Grand Finale!",
    "red.inputPlaceholder": "Type the missing word or your funniest fake...",
    "red.submitBtn": "Chalk it up!",
    "red.submitted": "✓ Answer on the board! Waiting for class...",
    "red.submittedCount": "Submitted: {done} / {total}",
    "red.yourCard": "Your answer",
    "red.voteBtn": "Vote!",
    "red.voted": "✓ Vote locked in!",
    "red.votesLabel": "{n} votes",
    "red.bestAnswerBadge": "★ Class Favorite!",
    "red.exactMatchBadge": "🎯 Spot On! +200",
    "red.realWordLabel": "The real textbook word:",
    "red.hostName": "Host",
    "red.playAgain": "Play Again!",
    "red.backLobby": "Exit to Menu",
    "red.nextRoundSoon": "Next round coming up...",
    "red.skipWait": "Next →",
    "red.voiceChanged": "Voice-over language: {lang}",
    "red.uiChanged": "Interface language: {lang}",
  },
};

let currentLang = "ru";
try {
  const saved = localStorage.getItem(UI_LANG_KEY);
  if (saved === "en" || saved === "ru") currentLang = saved;
} catch {
  // ignore
}

const listeners = new Set();

export function getUiLang() {
  return currentLang;
}

export function t(key, vars = null) {
  const table = DICT[currentLang] || DICT.ru;
  let str = table[key] ?? DICT.ru[key] ?? key;
  if (vars && typeof vars === "object") {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function applyDomTranslations(root = document) {
  if (!root) return;
  document.documentElement.lang = currentLang;
  root.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key);
  });
  root.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.setAttribute("placeholder", t(key));
  });
}

export function setUiLang(lang) {
  const next = lang === "en" ? "en" : "ru";
  if (currentLang === next) {
    applyDomTranslations();
    return;
  }
  currentLang = next;
  try {
    localStorage.setItem(UI_LANG_KEY, next);
  } catch {
    // ignore
  }
  applyDomTranslations();
  for (const fn of listeners) {
    try { fn(next); } catch {}
  }
}

export function onUiLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Global bridge for non-module canvas renderers (book-textures.js)
if (typeof window !== "undefined") {
  window.OinaKitapI18n = {
    getLang: getUiLang,
    t,
  };
}
