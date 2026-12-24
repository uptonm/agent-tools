/** What a preview says about one thing. Left out when there's nothing to say. */
export type Line = readonly [
  label: string,
  value: string | readonly string[] | undefined,
];

/** The lines of a preview: `To: ann@example.com, ben@example.com`. */
export const lines = (all: readonly Line[]): string =>
  all
    .flatMap(([label, value]) => {
      const text = typeof value === "object" ? value.join(", ") : value;
      return text ? [`${label}: ${text}`] : [];
    })
    .join("\n");

/** Parts of a preview, with an empty line between them. */
export const parts = (...all: (string | false | undefined)[]): string =>
  all.filter(Boolean).join("\n\n");

/** The start of a long text, saying how much is missing. */
export function startOf(text: string, most: number): string {
  if (text.length <= most) return text;
  return `${text.slice(0, most)}\n(and ${text.length - most} more characters)`;
}
