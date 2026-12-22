// How big a place's name can be set. Pure: widths in, size out.

// A name in the pieces a line may break between. Japanese and Chinese break
// between any two characters, everything else at its spaces.
const TIGHT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]/u;
export function pieces(name) {
  return name.trim().split(/\s+/).flatMap((word, i) => (TIGHT.test(word) ? [...word].map((text, j) => ({ text, gap: i > 0 && j === 0 })) : [{ text: word, gap: i > 0 }]));
}

// words: [{w, gap}] with w the width at size 1; space: a space at size 1.
// The longest word always fits, in as few lines as leave the letters large.
export function fitName(words, space, room, { most = 76, least = 28, large = [46, 38] } = {}) {
  const lines = (size) => {
    let count = 1, x = 0;
    for (const { w, gap } of words) {
      const next = x + (gap && x ? space * size : 0) + w * size;
      if (next <= room || !x) x = next; else { count += 1; x = w * size; }
    }
    return count;
  };
  const longest = Math.max(...words.map(({ w }) => w)), top = Math.min(most, Math.floor(room / longest));
  const sizeIn = (n) => { let size = top; while (size > least && lines(size) > n) size -= 1; return Math.max(least, size); };
  for (const [i, enough] of large.entries()) if (lines(sizeIn(i + 1)) <= i + 1 && sizeIn(i + 1) >= Math.min(enough, most)) return sizeIn(i + 1);
  return sizeIn(3);
}
