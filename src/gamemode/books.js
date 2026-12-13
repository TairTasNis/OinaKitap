function createPhysicsCoverCanvas() {
  const c = document.createElement("canvas");
  c.width = 480;
  c.height = 640;
  const ctx = c.getContext("2d");

  // Deep starry indigo cloth cover
  const bg = ctx.createLinearGradient(0, 0, 480, 640);
  bg.addColorStop(0, "#101b36");
  bg.addColorStop(0.55, "#192a4e");
  bg.addColorStop(1, "#0d162c");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 480, 640);

  // Subtle starfield
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 140; i++) {
    const x = rnd() * 480;
    const y = rnd() * 640;
    const r = 0.6 + rnd() * 1.9;
    ctx.fillStyle = `rgba(255, 246, 220, ${(0.25 + rnd() * 0.7).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Gold filigree border
  ctx.strokeStyle = "rgba(232, 198, 122, 0.78)";
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 432, 592);
  ctx.strokeStyle = "rgba(232, 198, 122, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(34, 34, 412, 572);

  // Golden ringed planet & orbital ellipses
  const cx = 240;
  const cy = 285;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.28);
  ctx.strokeStyle = "rgba(242, 212, 140, 0.72)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 148, 36, 0, 0, Math.PI * 2);
  ctx.stroke();

  const pGrad = ctx.createRadialGradient(-24, -24, 12, 0, 0, 76);
  pGrad.addColorStop(0, "#f9dfa0");
  pGrad.addColorStop(0.55, "#d89a4a");
  pGrad.addColorStop(1, "#6f3c1e");
  ctx.fillStyle = pGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 72, 0, Math.PI * 2);
  ctx.fill();

  // Front half of ring
  ctx.strokeStyle = "rgba(252, 228, 166, 0.92)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(0, 0, 148, 36, 0, 0, Math.PI);
  ctx.stroke();
  ctx.restore();

  // Typography
  ctx.fillStyle = "rgba(238, 212, 152, 0.85)";
  ctx.font = 'italic 24px Georgia, "Times New Roman", serif';
  ctx.textAlign = "center";
  ctx.fillText("ИНТЕРЕСНЫЕ ФАКТЫ", 240, 96);

  ctx.fillStyle = "#fbf3de";
  ctx.font = '700 46px Georgia, "Times New Roman", serif';
  ctx.fillText("ФИЗИКА", 240, 476);
  ctx.font = '700 34px Georgia, "Times New Roman", serif';
  ctx.fillStyle = "#e8c87e";
  ctx.fillText("И КОСМОС", 240, 524);

  ctx.strokeStyle = "rgba(232, 198, 122, 0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(116, 552);
  ctx.lineTo(364, 552);
  ctx.stroke();

  return c;
}

export const BOOK_CATALOG = {
  chemistry: {
    id: "chemistry",
    title: "Интересные факты: Химия",
    shortTitle: "Химия",
    factCount: 25,
    coverUrl: "./assets/book-cover-1.jpeg",
  },
  physics: {
    id: "physics",
    title: "Интересные факты: Физика и Космос",
    shortTitle: "Физика и Космос",
    factCount: 10,
    coverUrl: null, // procedural cover canvas
  },
};

export const BOOK_LIST = Object.values(BOOK_CATALOG);

export function getBookMeta(bookId) {
  return BOOK_CATALOG[bookId] || BOOK_CATALOG.chemistry;
}

const loadedCoverImages = {};

export function getBookCoverImage(bookId) {
  return loadedCoverImages[bookId] || null;
}

export function preloadBookCovers(onLoad) {
  for (const book of BOOK_LIST) {
    if (book.coverUrl) {
      const img = new Image();
      img.onload = () => {
        loadedCoverImages[book.id] = img;
        onLoad?.(book.id, img);
      };
      img.src = book.coverUrl;
    } else if (book.id === "physics") {
      const canvas = createPhysicsCoverCanvas();
      loadedCoverImages[book.id] = canvas;
      // Call async so listeners after preload still fire consistently
      setTimeout(() => onLoad?.(book.id, canvas), 0);
    }
  }
  return loadedCoverImages;
}
