import { z } from "zod";
import type { GoogleServers } from "./client";

const contentSchema = z.object({ content: z.unknown() });

/** The text of each paragraph anywhere in a document: its tabs, tables, headers and footnotes too. */
function paragraphsIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(paragraphsIn);
  if (typeof value !== "object" || value === null) return [];
  const runs = z
    .object({
      elements: z.array(
        z.looseObject({
          textRun: z.looseObject({ content: z.string() }).optional(),
        }),
      ),
    })
    .safeParse(value).data;
  if (runs) {
    return [
      runs.elements.map(({ textRun }) => textRun?.content ?? "").join(""),
    ];
  }
  return Object.values(value).flatMap(paragraphsIn);
}

/** Every paragraph, each with the line break at its end. */
export async function readParagraphs(
  google: GoogleServers,
  documentId: string,
): Promise<string[]> {
  const input = { documentId };
  const { content } = await google.read(
    "docs",
    "read_doc",
    input,
    contentSchema,
  );
  return paragraphsIn(content);
}

/** Adds text at the end, as a paragraph of its own. */
export const appendText = (
  google: GoogleServers,
  documentId: string,
  text: string,
) =>
  google.change(
    "docs",
    "update_doc",
    {
      documentId,
      requests: [
        { insertText: { text: `\n${text}`, endOfSegmentLocation: {} } },
      ],
    },
    z.unknown(),
  );

const repliesSchema = z.object({
  content: z
    .object({
      replies: z
        .array(
          z.looseObject({
            replaceAllText: z
              .object({ occurrencesChanged: z.number().default(0) })
              .optional(),
          }),
        )
        .default([]),
    })
    .optional(),
});

/** Replaces a text everywhere. Returns how often, if Google says it. */
export async function replaceText(
  google: GoogleServers,
  documentId: string,
  text: string,
  replaceText: string,
): Promise<number | undefined> {
  const { content } = await google.change(
    "docs",
    "update_doc",
    {
      documentId,
      requests: [
        {
          replaceAllText: {
            containsText: { text, matchCase: true },
            replaceText,
          },
        },
      ],
    },
    repliesSchema,
  );
  return content?.replies[0]?.replaceAllText?.occurrencesChanged;
}
