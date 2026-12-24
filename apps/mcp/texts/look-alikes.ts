/** Letters that look like an "a", an "o" or another one of the English alphabet. */
const LOOK_ALIKES = new Set(
  "\
аеорсухѕіјһкԁԛԝӏѵАВЕКМНОРСТУХЅІЈԌԚԜӀѴҮ\
οϲϳνΑΒΕΖΗΙΚΜΝΟΡΤΥΧϹϺ\
օոսհցԼՕՍ\
ɑɡ",
);
/** In a word with English letters, any of these is there to fool somebody. */
const FOREIGN =
  /[\p{sc=Cyrillic}\p{sc=Armenian}\p{sc=Cherokee}\p{sc=Lisu}\p{sc=Coptic}]/v;
const WORD = /[\p{L}\p{M}\p{Nl}]+/gu;
const LATIN = /\p{sc=Latin}/u;

/** Such as "𝖺", which is a sign for mathematics. */
const isOtherWayToWrite = (letter: string) =>
  letter > "\x7F" && /^[a-z]+$/i.test(letter.normalize("NFKC"));

export interface LookAlikes {
  readonly letters: string;
  /** Where their word ends. */
  readonly end: number;
}

/**
 * Letters that a reader takes for others, by word: from another alphabet in the
 * middle of a word, or a whole word of them in a text with English letters.
 */
export function lookAlikesIn(
  text: string,
  isEnglish = LATIN.test(text),
): LookAlikes[] {
  return [...text.matchAll(WORD)].flatMap(({ 0: word, index }) => {
    const letters = Array.from(word);
    const isMixed = LATIN.test(word);
    const isFake =
      isMixed || (isEnglish && letters.every((one) => LOOK_ALIKES.has(one)));
    const found = letters.filter(
      (one) =>
        isOtherWayToWrite(one) ||
        (isFake && (LOOK_ALIKES.has(one) || FOREIGN.test(one))),
    );
    return found.length > 0
      ? { letters: found.join(""), end: index + word.length }
      : [];
  });
}
