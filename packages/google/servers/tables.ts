import { z } from "zod";
import type { GoogleServers } from "./client";

/** A cell holds text, a number, or yes and no. */
export type Cell = string | number | boolean;

const valuesSchema = z.object({
  range: z.string().optional(),
  values: z
    .array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])))
    .default([]),
});

/** What a range shows. Google leaves out empty cells at the end. */
export const readValues = (
  google: GoogleServers,
  spreadsheetId: string,
  range: string,
) =>
  google.read("sheets", "get_values", { spreadsheetId, range }, valuesSchema);

const sheetsSchema = z.object({
  content: z.object({
    sheets: z
      .array(
        z.looseObject({
          properties: z.looseObject({ title: z.string() }),
        }),
      )
      .default([]),
  }),
});

/** The names of the sheets in a spreadsheet, in order. */
export async function listSheets(
  google: GoogleServers,
  spreadsheetId: string,
): Promise<string[]> {
  const { content } = await google.read(
    "sheets",
    "get_spreadsheet",
    { spreadsheetId, fields: ["sheets.properties.title"] },
    sheetsSchema,
  );
  return content.sheets.map(({ properties }) => properties.title);
}

/** A whole sheet as a range. */
export const wholeSheet = (title: string) => `'${title.replaceAll("'", "''")}'`;

export const writeValues = (
  google: GoogleServers,
  spreadsheetId: string,
  range: string,
  values: Cell[][],
) =>
  google.change(
    "sheets",
    "update_values",
    { spreadsheetId, range, values },
    z.unknown(),
  );

/** Adds rows below the last one of a sheet. */
export const appendValues = (
  google: GoogleServers,
  spreadsheetId: string,
  range: string,
  values: Cell[][],
) =>
  google.change(
    "sheets",
    "append_values",
    { spreadsheetId, range, values },
    z.unknown(),
  );
