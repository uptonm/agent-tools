import { z } from "zod";

const headerSchema = z.object({
  name: z.string().default(""),
  value: z.string().default(""),
});

const bodySchema = z.looseObject({
  size: z.number().optional(),
  attachmentId: z.string().optional(),
  data: z.string().optional(),
});

const partSchema = z.looseObject({
  mimeType: z.string().optional(),
  filename: z.string().optional(),
  headers: z.array(headerSchema).optional(),
  body: bodySchema.optional(),
  get parts(): z.ZodOptional<z.ZodArray<typeof partSchema>> {
    return z.array(partSchema).optional();
  },
});
type Part = z.output<typeof partSchema>;

export const messageSchema = z.looseObject({
  id: z.string(),
  threadId: z.string().optional(),
  labelIds: z.array(z.string()).optional(),
  snippet: z.string().optional(),
  payload: partSchema.optional(),
});
export type Message = z.output<typeof messageSchema>;

function decode(data: string): string | undefined {
  try {
    const bytes = Buffer.from(data, "base64url");
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** Gmail sends text as base64. Swaps `data` for readable `text`, where it is text. */
function readablePart(part: Part): Part {
  const { body, parts, mimeType } = part;
  const isText = mimeType?.startsWith("text/") && body?.data !== undefined;
  const text = isText ? decode(body.data ?? "") : undefined;
  const { data: _, ...rest } = body ?? {};
  return {
    ...part,
    ...(text !== undefined && { body: { ...rest, text } }),
    ...(parts && { parts: parts.map(readablePart) }),
  };
}

export function readable(message: Message): Message {
  const { payload } = message;
  return payload ? { ...message, payload: readablePart(payload) } : message;
}

/** The headers `summarize` reads. */
export const SUMMARY_HEADERS = ["From", "To", "Subject", "Date"];

export function summarize({ payload, ...message }: Message) {
  const header = (name: string) =>
    payload?.headers?.find((each) => each.name.toLowerCase() === name)?.value;
  return {
    id: message.id,
    threadId: message.threadId,
    from: header("from"),
    to: header("to"),
    subject: header("subject"),
    date: header("date"),
    snippet: message.snippet,
    labelIds: message.labelIds,
  };
}
