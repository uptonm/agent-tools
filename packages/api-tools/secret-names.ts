export const wordsOf = (text: string) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .match(/[a-z0-9]+/g) ?? [];

const COUNTER_OR_CURSOR =
  /^(?:(?:next|prev|previous|page|pagination|cursor|continuation|sync|resume|start|end|continue)_?(?:page_?)?tokens?|(?:input|output|prompt|completion|total|cached|max|used)_?tokens?|tokens?_(?:count|limit|used|remaining))$/;
const SECRET_NAME =
  /(?:^|_)(?:passwords?|passwd|passphrase|credentials?|tokens?|secrets?|psk|otp|(?:api|private|client|access|auth|secret|shared|signing|encryption|preshared|master|license)_?keys?|(?:backup|recovery)_?codes?|connection_string|authorization|cookie|set_cookie|signatures?|sig)(?:_|$)/;
const COMPACT_SECRET =
  /^(?:access|refresh|id|client|api|auth)?(?:tokens?|secrets?)\d*$|^(?:password|passwd|passphrase)\d+$|^(?:api|private|client|access|auth|secret)keys?\d*$/;

export const isCursorOrCount = (name: string) => {
  const key = wordsOf(name).join("_");
  const compact = key.replaceAll("_", "");
  return (
    COUNTER_OR_CURSOR.test(key) ||
    /^(?:next|prev|previous)?pagetokens?$/.test(compact)
  );
};

export const isSecretName = (name: string): boolean => {
  const key = wordsOf(name).join("_");
  const compact = key.replaceAll("_", "").replace(/\d+$/, (digits) => digits);
  const numbered = key.replaceAll("_", "");
  return (
    !isCursorOrCount(name) &&
    (SECRET_NAME.test(key) ||
      COMPACT_SECRET.test(numbered) ||
      COMPACT_SECRET.test(compact))
  );
};
