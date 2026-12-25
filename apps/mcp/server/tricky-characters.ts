/**
 * Characters that can fool a reader. One list for both places that show an
 * agent's own words: texts/hidden.tsx marks them on a page, and
 * notify/quoted.ts takes them out of a notification. Each is a class for a
 * regular expression with the flag `v`.
 */

/** Nobody can see them, or they turn the text around. */
export const HIDDEN = String.raw`[\p{C}\p{Default_Ignorable_Code_Point}\u2028\u2029\u2800]`;

/** Marks that strike a letter out. */
export const STRIKING = String.raw`[\u0334-\u0338\u20D2\u20D3\u20E5\u20EB]`;

/** They look like the end of a quote. */
export const DOUBLE_QUOTES = String.raw`["\u00AB\u00BB\u02BA\u02DD\u02EE\u02F6\u05F4\u201C-\u201F\u2033\u2034\u2036\u2037\u2057\u275D\u275E\u2E42\u3003\u301D-\u301F\u309B\uFF02\uFF9E\u{1F676}-\u{1F678}]`;

/** Two of them side by side look like that too. */
export const SINGLE_QUOTES = String.raw`['\u0060\u00B4\u02B9\u02BB-\u02BD\u02C8\u02CA\u02CB\u0384\u055A\u05F3\u1FBF\u1FFE\u2018-\u201B\u2032\u2035\u275B\u275C\uA78C\uFF07\uFF40]`;
