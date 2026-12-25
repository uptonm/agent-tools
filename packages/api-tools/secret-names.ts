export const wordsOf = (text: string) =>
  text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .match(/[a-z0-9]+/g) ?? [];

const COUNTER_OR_CURSOR =
  /^(?:(?:next|prev|previous|page|pagination|cursor|continuation|sync|resume|start|end|continue)_?tokens?|(?:input|output|prompt|completion|total|cached|max|used)_?tokens?|tokens?_(?:count|limit|used|remaining))$/;
const SECRET_NAME =
  /(?:^|_)(?:passwords?|passwd|passphrase|credentials?|tokens?|secrets?|psk|otp|(?:api|private|client|access|auth|secret|shared|signing|encryption|preshared|master|license)_?keys?|(?:backup|recovery)_?codes?|connection_string|authorization|cookie|set_cookie)(?:_|$)/;

export const isCursorOrCount = (name: string) =>
  COUNTER_OR_CURSOR.test(wordsOf(name).join("_"));

export const isSecretName = (name: string): boolean => {
  const key = wordsOf(name).join("_");
  return !isCursorOrCount(name) && SECRET_NAME.test(key);
};
