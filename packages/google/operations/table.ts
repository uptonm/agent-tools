import { ToolError } from "@agent-tools/internal";
import type { Cell } from "../servers/tables";

const refuse = (message: string) => new ToolError("invalid_input", message);

/** Splits CSV into rows. A cell in quotes can hold commas, line breaks and doubled quotes. */
function split(csv: string): string[][] {
  const rows: string[][] = [[]];
  // Each match is one cell and what ends it.
  const cells = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/gy;
  for (const [, quoted, plain = "", end] of csv.matchAll(cells)) {
    rows.at(-1)?.push(quoted?.replaceAll('""', '"') ?? plain);
    if (end === ",") continue;
    if (end === "") return rows;
    rows.push([]);
  }
  throw refuse("That isn't CSV: a quote is missing, or is in the wrong place.");
}

/**
 * Whether a sheet could take a cell as a formula. One of those can send what's
 * in the sheet to any address, without anybody pressing anything.
 */
const isFormula = (cell: string) =>
  /^\s*=/.test(cell) || /^\s*[+\-@].*[A-Za-z]\s*\(/s.test(cell);

const NUMBER = /^-?(0|[1-9]\d{0,14})(\.\d+)?$/;

/** The rows of a CSV for a sheet: text and numbers, and no formulas. */
export function readRows(csv: string): Cell[][] {
  // A line break at the end doesn't start another row.
  const rows = split(csv.replace(/\r?\n$/, ""));
  if (rows.flat().some(isFormula)) {
    throw refuse(
      "A cell looks like a formula. This only writes text and numbers, because a formula can send data to other places.",
    );
  }
  return rows.map((row) =>
    row.map((cell) => (NUMBER.test(cell) ? Number(cell) : cell)),
  );
}

/**
 * CSV with every cell in quotes. So Google splits it where `readRows` did, also
 * when it would take a tab or a semicolon for the end of a cell.
 */
export const toCsv = (rows: readonly (readonly Cell[])[]): string =>
  rows
    .map((row) =>
      row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","),
    )
    .join("\n");

/** Rows as text, for a preview. */
export const rowsText = (rows: readonly (readonly (Cell | null)[])[]) =>
  rows.map((row) => row.map((cell) => cell ?? "").join(" | ")).join("\n");
