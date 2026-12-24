import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { defineServerTool } from "../../google-tool";
import { parts, startOf } from "../../lines";
import { readRows, rowsText } from "../../operations/table";
import type { GoogleServers } from "../../servers/client";
import { findSpreadsheet } from "../../servers/files";
import {
  appendValues,
  listSheets,
  readValues,
  wholeSheet,
  writeValues,
} from "../../servers/tables";
import { untrusted } from "../../untrusted";
import { text } from "../inputs";
import { describeOpenFile } from "./documents";
import { file } from "./inputs";

const MOST_SHOWN = 10_000;

const rows = z
  .string()
  .min(1)
  .describe("The rows, as CSV. Text and numbers, no formulas.");

/** The name of the sheet to use: the first one, or the one that was asked for. */
async function findSheet(google: GoogleServers, id: string, asked?: string) {
  const sheets = await listSheets(google, id);
  const [first] = sheets;
  const sheet = asked === undefined ? first : sheets.find((s) => s === asked);
  if (sheet !== undefined) return sheet;
  throw new ToolError(
    "not_found",
    "There's no sheet with exactly this name in the spreadsheet.",
  );
}

export const readSheetTool = defineServerTool("drive", {
  name: "google_drive_read_sheet",
  description:
    "Read the cells of a Google Sheet, and the names of its sheets. Without a range, all of the first sheet.",
  effect: "read",
  input: z.strictObject({
    file,
    range: text()
      .optional()
      .describe(
        "Such as Budget!A1:C20. The name of a sheet alone is all of it.",
      ),
  }),
  async run({ file, range }, google) {
    const { id, title } = await findSpreadsheet(google, file);
    const sheets = await listSheets(google, id);
    const asked = range ?? wholeSheet(sheets[0] ?? "Sheet1");
    const { values, range: read } = await readValues(google, id, asked);
    return untrusted({ id, name: title, sheets, range: read, rows: values });
  },
});

export const appendRowsTool = defineServerTool("driveFiles", {
  name: "google_drive_append_rows",
  description:
    "Add rows below the last one in a Google Sheet. Needs confirm: true.",
  effect: "write",
  careful: "Others may see it",
  input: z.strictObject({
    file,
    rows,
    sheet: text()
      .optional()
      .describe(
        "The exact name of the sheet, from google_drive_read_sheet. The first one by default.",
      ),
  }),
  privateInputs: ["rows"],
  action: ({ file }) => `add rows to ${file}`,
  async preview({ file, rows, sheet }, google) {
    const added = readRows(rows);
    const found = await findSpreadsheet(google, file);
    const [about, name] = await Promise.all([
      describeOpenFile(google, found),
      findSheet(google, found.id, sheet),
    ]);
    const count = added.length === 1 ? "1 row" : `${added.length} rows`;
    return parts(
      about,
      `Adds ${count} to the sheet ${name}:`,
      startOf(rowsText(added), MOST_SHOWN),
    );
  },
  async run({ file, rows, sheet }, google) {
    const values = readRows(rows);
    const { id, viewUrl } = await findSpreadsheet(google, file);
    const name = await findSheet(google, id, sheet);
    await appendValues(google, id, wholeSheet(name), values);
    return { added: values.length, id, url: viewUrl };
  },
});

export const writeCellsTool = defineServerTool("driveFiles", {
  name: "google_drive_write_cells",
  description:
    "Write over cells in a Google Sheet. The refusal without confirm shows what's there now. Needs confirm: true.",
  effect: "destructive",
  careful: "Replaces what's there",
  input: z.strictObject({
    file,
    range: text().describe("The cells to write to, such as Budget!B2:C3."),
    rows: rows.describe(
      "What to write, as CSV. Text and numbers, no formulas. An empty cell is emptied.",
    ),
  }),
  privateInputs: ["rows"],
  action: ({ file, range }) => `write over ${range} in ${file}`,
  async preview({ file, range, rows }, google) {
    const values = readRows(rows);
    const found = await findSpreadsheet(google, file);
    const [about, now] = await Promise.all([
      describeOpenFile(google, found),
      readValues(google, found.id, range),
    ]);
    return parts(
      about,
      `${now.range ?? range} as it is now:`,
      startOf(rowsText(now.values), MOST_SHOWN) || "(empty)",
      "What would be there:",
      startOf(rowsText(values), MOST_SHOWN),
    );
  },
  async run({ file, range, rows }, google) {
    const values = readRows(rows);
    const { id, viewUrl } = await findSpreadsheet(google, file);
    await writeValues(google, id, range, values);
    return { written: true, id, range, url: viewUrl };
  },
});
