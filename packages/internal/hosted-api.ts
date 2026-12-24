import { z } from "zod";
import { TOOL_ERROR_CODES } from "./errors";

/** What the CLI and the hosted app say to each other. */

/** What a machine calls itself. No characters that nobody sees, or that turn text around. */
const ownNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\p{C}\p{Zl}\p{Zp}]+$/u);

/**
 * POST /api/machines: asks the owner to connect a machine. It makes its token
 * itself, and this hash is all that the app saves of it.
 */
export const newMachineSchema = z.object({
  tokenHash: z.string().regex(/^[0-9a-f]{64}$/),
  name: ownNameSchema,
  system: ownNameSchema,
});
export type NewMachine = z.output<typeof newMachineSchema>;

/** What the owner compares on the page `/device`. */
export const machineCodeSchema = z.object({
  code: z.string().regex(/^[A-Z]{4}-[A-Z]{4}$/),
});

/** GET /api/machines, with the machine's own token as the bearer from here on. */
export const machineAnswerSchema = z.object({
  answer: z.enum(["waiting", "connected", "denied", "expired"]),
});
export type MachineAnswer = z.output<typeof machineAnswerSchema>["answer"];

/** POST /api/home-box/token, from `agent-tools serve`. Null when that machine isn't the home box. */
export const homeBoxTokenSchema = z.object({
  token: z.string().nullable(),
  /** Opens the Cloudflare Tunnel, when the hosted app made it. */
  tunnelToken: z.string().nullish(),
});

/** GET /api/home-box/status, from any machine that is signed in: whether Home Connection works. */
const machineSchema = z.object({ id: z.string(), name: z.string() });
export const homeBoxStatusSchema = z
  .object({
    /** The machine that asks, as the pages call it. */
    you: machineSchema,
  })
  .and(
    z.discriminatedUnion("state", [
      z.object({ state: z.literal("not-set-up") }),
      /** Made on Cloudflare, but nobody has seen yet that the address is locked. */
      z.object({ state: z.literal("unlocked"), machine: machineSchema }),
      z.object({
        state: z.literal("offline"),
        machine: machineSchema,
        /** Why, and what to do about it. */
        message: z.string(),
      }),
      z.object({
        state: z.literal("online"),
        machine: machineSchema,
        /** Its CLI is older than the hosted app. */
        isOutdated: z.boolean(),
      }),
    ]),
  );
export type HomeBoxStatus = z.output<typeof homeBoxStatusSchema>;

/** What the CLI is built for. Each has a file in every release. */
export const cliPlatformSchema = z.enum([
  "linux-x64",
  "linux-arm64",
  "darwin-arm64",
]);
export type CliPlatform = z.output<typeof cliPlatformSchema>;

/** GET /api/cli/release: the number of the newest release. A ToolResult, like a tool's answer. */
export const cliReleaseSchema = z.object({ release: z.int().positive() });

/** POST /api/cli/release: where to download its file for one platform. The address works for minutes. */
export const cliDownloadAskSchema = z.object({ platform: cliPlatformSchema });
export const cliDownloadSchema = cliReleaseSchema.extend({
  url: z.url(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});

/** GET /api/tools */
const catalogToolSchema = z.object({
  name: z.string(),
  description: z.string(),
  effect: z.enum(["read", "write", "destructive"]),
  returnsFile: z.boolean().default(false),
  inputSchema: z.looseObject({
    type: z.literal("object"),
    required: z.array(z.string()).optional(),
    properties: z
      .record(
        z.string(),
        z.looseObject({
          type: z.string().optional(),
          description: z.string().optional(),
          contentEncoding: z.string().optional(),
          enum: z.array(z.unknown()).optional(),
        }),
      )
      .optional(),
  }),
});
export const catalogSchema = z.object({ tools: z.array(catalogToolSchema) });
export type CatalogTool = z.output<typeof catalogToolSchema>;

/**
 * What a service asks the owner itself, for whoever sits at the terminal. All
 * of its text comes from the service, and can quote anybody.
 */
const terminalQuestionSchema = z.object({
  from: z.string(),
  title: z.string(),
  message: z.string(),
  choices: z.array(
    z.object({ value: z.string(), label: z.string(), isNo: z.boolean() }),
  ),
  /** Goes back with the answer. It's for one exact call, and runs out after minutes. */
  ticket: z.string(),
});
export type TerminalQuestion = z.output<typeof terminalQuestionSchema>;

/** POST /api/tools/:name/answer: the same call again, now with a person's answer. */
export const answeredCallSchema = z.object({
  input: z.unknown(),
  ticket: z.string(),
  choice: z.string(),
});
export type AnsweredCall = z.input<typeof answeredCallSchema>;

/** POST /api/tools/:name. A tool that fails still answers 200: 401 only ever means signed out. */
export const toolResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), output: z.unknown() }),
  z.object({
    ok: z.literal(false),
    error: z.object({
      code: z.enum(TOOL_ERROR_CODES),
      message: z.string(),
      /** For the caller only. The activity log keeps the message. */
      preview: z.string().optional(),
      /** Only for a CLI, which can ask the person who runs it. */
      question: terminalQuestionSchema.optional(),
    }),
  }),
]);
export type ToolResult = z.output<typeof toolResultSchema>;

/** GET /api/connectors: asks each service whether its saved keys work. */
const connectorStatusSchema = z.object({
  service: z.string(),
  status: toolResultSchema,
});
export const connectorStatusesSchema = z.object({
  connectors: z.array(connectorStatusSchema),
});
export type ConnectorStatus = z.output<typeof connectorStatusSchema>;
