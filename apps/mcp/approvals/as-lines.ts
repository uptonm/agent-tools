/** Everything that starts a new line somewhere. */
const LINE_END = /\r\n|[\n\r\v\f\u0085\u2028\u2029]/u;

const inside = (lines: readonly string[]) => lines.map((line) => `  ${line}`);

function linesOf(value: unknown): string[] {
  if (typeof value === "string") {
    const lines = value.split(LINE_END);
    // Marked, so that no line of a text can look like the next thing in the answer.
    return lines.length === 1 ? lines : lines.map((line) => `| ${line}`);
  }
  if (Array.isArray(value)) {
    return value.flatMap((each) => {
      const [first = "", ...rest] = linesOf(each);
      return [`- ${first}`, ...inside(rest)];
    });
  }
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).flatMap(([name, each]) => {
      if (each === undefined) return [];
      const lines = linesOf(each);
      const isShort = typeof each !== "object" && lines.length === 1;
      return isShort
        ? [`${name}: ${lines[0]}`]
        : [`${name}:${lines.length === 0 ? " none" : ""}`, ...inside(lines)];
    });
  }
  return [String(value)];
}

/** A tool's whole answer for a person to read before they let an agent have it. Nothing is left out or cut. */
export const asLines = (answer: unknown): string => linesOf(answer).join("\n");
