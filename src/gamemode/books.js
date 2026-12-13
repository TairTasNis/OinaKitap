export const BOOK_CATALOG = {
  chemistry: {
    id: "chemistry",
    title: "Интересные факты: Химия",
    coverUrl: "./assets/book-cover-1.jpeg",
  },
};

export function preloadBookCovers(onLoad) {
  const images = {};
  for (const book of Object.values(BOOK_CATALOG)) {
    const img = new Image();
    img.onload = () => {
      images[book.id] = img;
      onLoad?.(book.id, img);
    };
    img.src = book.coverUrl;
  }
  return images;
}
