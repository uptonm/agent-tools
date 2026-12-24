/** What the service says about the account, by name. */
export const factsOf = (output: unknown): [name: string, value: string][] =>
  Object.entries(Object(output))
    .filter(([, value]) => value)
    .map(([key, value]) => [
      key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`),
      String(value),
    ]);

/** The first of them, for a place without room for its name: "5 systems", or "3 rooms" for a list of them. */
export function headlineOf(output: unknown): string | undefined {
  const [first] = factsOf(output);
  if (!first) return undefined;
  const [name, value] = first;
  const isCount = /^\d+$/.test(value);
  const isList = name.endsWith("s") && value.includes(", ");
  if (!isCount && !isList) return value;
  const count = isCount ? value : String(value.split(", ").length);
  return `${count} ${count === "1" ? name.replace(/s$/, "") : name}`;
}
