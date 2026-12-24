/** Cuts long text, and says whether it did. */
export function cut(text: string, maxLength: number) {
  return {
    text: text.slice(0, maxLength),
    isTruncated: text.length > maxLength,
  };
}

/** Reads at most `maxBytes` of a body and drops the rest without downloading it. */
export async function readUpTo(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
) {
  const decoder = new TextDecoder();
  let text = "";
  let left = maxBytes;
  if (body) {
    for await (const chunk of body) {
      if (chunk.length > left) {
        // Decoding as a stream leaves off a character that was cut in half.
        text += decoder.decode(chunk.subarray(0, left), { stream: true });
        return { text, isTruncated: true };
      }
      text += decoder.decode(chunk, { stream: true });
      left -= chunk.length;
    }
  }
  return { text: text + decoder.decode(), isTruncated: false };
}

/** A long text line by line, without keeping all of it. */
export async function* linesOf(
  body: ReadableStream<Uint8Array> | null,
): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const chunk of body ?? []) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split("\n");
    rest = lines.pop() ?? "";
    yield* lines;
  }
  rest += decoder.decode();
  if (rest) yield rest;
}
