/** Something the controller stores. Which fields it has depends on its firmware. */
export type UnifiRecord = Record<string, unknown>;

/** A field as text, or nothing when it's missing or isn't text. */
export function textOf(record: UnifiRecord, field: string): string {
  const value = record[field];
  return typeof value === "string" ? value : "";
}

/** The first of these fields that has text in it. */
export function firstText(
  record: UnifiRecord,
  ...fields: readonly string[]
): string {
  for (const field of fields) {
    const text = textOf(record, field);
    if (text) return text;
  }
  return "";
}
