import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { type ToolResult, toolResultSchema } from "./hosted-api";
import { seal, unseal } from "./seal";

/**
 * What the hosted app and `agent-tools serve` say to each other. Both sides
 * hold the home box token. It never travels: every message is encrypted with
 * it, so a message that opens came from the other side, and Cloudflare can't
 * read the connector keys inside.
 */

/**
 * Where each kind of request goes. An older `serve` refuses a path it doesn't
 * know, which tells the user to update it. So a new kind gets a path of its
 * own, and so does a kind that an older `serve` could no longer understand.
 */
const PATHS = {
  hello: "/v1/ask",
  relay: "/v1/daemon/relay",
  call: "/v1/ask",
  check: "/v1/ask",
  "sign-in": "/v1/sign-in",
  "log-in": "/v1/log-in",
  find: "/v1/find",
  look: "/v1/look",
  api: "/v1/api",
  "t3-usage-history": "/v1/t3-usage-history",
} as const;
export const homeBoxPathOf = ({ kind }: Pick<HomeBoxAsk, "kind">) =>
  PATHS[kind];
export const HOME_BOX_PATHS: ReadonlySet<string> = new Set(
  Object.values(PATHS),
);

/** Where `serve` listens on the box, unless it's told otherwise. */
export const HOME_BOX_PORT = 8765;

const savedFields = z.record(z.string(), z.string());

/** One step of a connector's `connection`, for a service on the home network. */
const signInStepSchema = z.discriminatedUnion("name", [
  z.object({
    name: z.literal("exchange"),
    code: z.string(),
    issuer: z.string().optional(),
    verifier: z.string(),
  }),
  z.object({ name: z.literal("refresh"), refreshToken: z.string() }),
  z.object({
    name: z.literal("revoke"),
    accessToken: z.string(),
    refreshToken: z.string().optional(),
  }),
]);
export type SignInStep = z.output<typeof signInStepSchema>;

const askSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("relay"),
    tool: z.string().min(1).max(100),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  /** Are you there, and which code do you run? */
  z.object({ kind: z.literal("hello") }),
  z.strictObject({
    kind: z.literal("t3-usage-history"),
    address: z.string(),
    days: z.union([z.literal(7), z.literal(30)]),
  }),
  z.object({
    kind: z.literal("call"),
    userId: z.string(),
    service: z.string(),
    saved: savedFields,
    tool: z.string(),
    /** Must match on both sides, so an older box can't run something as harmless that no longer is. */
    effect: z.string(),
    input: z.unknown(),
    /** What `ToolContext.ownHosts` gives there. Left out when the hosted app can't tell, and for a tool that only reads. */
    ownHosts: z.array(z.string()).optional(),
  }),
  /** Runs a connector's status check. */
  z.object({
    kind: z.literal("check"),
    userId: z.string(),
    service: z.string(),
    saved: savedFields,
  }),
  /** The only kind that may hold a refresh token. No tool ever sees it. */
  z.object({
    kind: z.literal("sign-in"),
    service: z.string(),
    client: z.object({
      app: savedFields,
      settings: savedFields,
      redirectUri: z.string(),
    }),
    step: signInStepSchema,
  }),
  /** The only kind that may hold a password that isn't saved. The box forgets it with the answer. */
  z.object({
    kind: z.literal("log-in"),
    service: z.string(),
    settings: savedFields,
    entered: savedFields,
  }),
  /** Looks for the service on the box's own network. The box knows where and how, so nothing else is in here. */
  z.object({ kind: z.literal("find"), service: z.string() }),
  /** Whether the service is at an address that the user typed in. Sends it nothing secret. */
  z.object({
    kind: z.literal("look"),
    service: z.string(),
    address: z.url({ protocol: /^https?$/ }),
  }),
  /**
   * One finished API request. The hosted app has already decided and built it.
   * The box sends it only to the saved address of that connector.
   */
  z.object({
    kind: z.literal("api"),
    userId: z.string(),
    service: z.string(),
    saved: savedFields,
    method: z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]),
    path: z.string(),
    query: z.string(),
    body: z.string().optional(),
    media: z.string().optional(),
    headers: z.record(z.string(), z.string()).optional(),
    effect: z.enum(["read", "write"]),
  }),
]);
export type HomeBoxAsk = z.output<typeof askSchema>;

export const MAX_FOUND = 10;
/** What a search found. Only what the box worked out, never a text that a device sent. */
export const foundSchema = z
  .array(
    z.object({
      address: z.url(),
      /** False for a certificate that nobody signed. */
      isTrusted: z.boolean(),
    }),
  )
  .max(MAX_FOUND);
export type Found = z.output<typeof foundSchema>;

/** What answers at an address. Again only what the box worked out. */
export const lookedSchema = z.object({
  is: z.enum(["it", "something-else", "nothing"]),
  /** False for a certificate that nobody signed. */
  isTrusted: z.boolean(),
});
export type Looked = z.output<typeof lookedSchema>;

const requestSchema = z.object({
  id: z.uuid(),
  sentAt: z.int(),
  ask: askSchema,
});
export type HomeBoxRequest = z.output<typeof requestSchema>;

const replySchema = z.object({
  /** Which code the box runs. See apps/cli/serve/code-id.ts. */
  code: z.string(),
  /** False when this box has no such tool or connector, or an older kind of it. */
  known: z.boolean(),
  result: toolResultSchema,
});
export type HomeBoxReply = z.output<typeof replySchema>;

/** Why `serve` wouldn't open a request. Sent in the clear, so it says no more than this. */
export const homeBoxRefusalSchema = z.object({
  refused: z.enum(["token", "old", "repeated", "version"]),
});
export type HomeBoxRefusal = z.output<typeof homeBoxRefusalSchema>["refused"];

const keyOf = (token: string) => createHash("sha256").update(token).digest();
const REQUEST = "home box request";
const replyTo = (id: string) => `home box reply to ${id}`;

export function sealRequest(token: string, ask: HomeBoxAsk) {
  const request: HomeBoxRequest = {
    id: randomUUID(),
    sentAt: Date.now(),
    ask,
  };
  return {
    body: seal(keyOf(token), REQUEST, JSON.stringify(request)),
    /** Undefined when this isn't the box's reply to this very request. */
    openReply(text: string): HomeBoxReply | undefined {
      return tryToOpen(token, replyTo(request.id), text, replySchema);
    },
  };
}

/** Undefined when the token is wrong. */
export function openRequest(
  token: string,
  text: string,
): HomeBoxRequest | undefined {
  return tryToOpen(token, REQUEST, text, requestSchema);
}

export function sealReply(
  token: string,
  id: string,
  reply: { code: string; known: boolean; result: ToolResult },
): string {
  return seal(keyOf(token), replyTo(id), JSON.stringify(reply));
}

function tryToOpen<Schema extends z.ZodType>(
  token: string,
  label: string,
  text: string,
  schema: Schema,
): z.output<Schema> | undefined {
  try {
    return schema.parse(JSON.parse(unseal(keyOf(token), label, text)));
  } catch {
    return undefined;
  }
}
