import { z } from "zod";
import { TOOL_ERROR_CODES } from "./errors";
import { githubCredentialSchema } from "./github-credential";

/** What the CLI and the hosted app say to each other. */

/** What a machine calls itself. No characters that nobody sees, or that turn text around. */
const ownNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\p{C}\p{Zl}\p{Zp}]+$/u);

/**
 * The name of a machine as an agent's sign-in keeps it. Letters that are
 * written in two ways become one (NFKC), and each run of spaces becomes one
 * space. So two names that read the same on a page are the same name. "Boris"
 * and "boris" stay two machines, and so do letters of another alphabet: a name
 * gives no rights, so it only has to be what the owner reads.
 */
export const machineNameOf = (name: string) =>
  name
    .normalize("NFKC")
    .replace(/\p{Zs}+/gu, " ")
    .trim();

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

/** Why a name that reads as Unnamed is refused: that agent is already there. */
export const UNNAMED_AGENT =
  "No agent may be called unnamed. That is the built-in agent for a call that gives no name.";

/** Whether this name is Unnamed, in any case and with spaces around it. */
export const isUnnamedName = (name: string) =>
  name.trim().toLowerCase() === "unnamed";

/**
 * What an agent on a machine calls itself. Short and plain, so that no two
 * names look alike, and so that it can stand in a command. Unnamed is taken.
 */
export const agentNameSchema = z
  .string()
  .refine((name) => !isUnnamedName(name), UNNAMED_AGENT)
  .regex(/^[a-z0-9][a-z0-9-]{0,39}$/);

/** A way to become root that the CLI found. Root reads every sign-in on its machine. */
export const ROOT_BY = [
  /** It runs as root, and not in a container. */
  "root",
  /** `sudo` asked it for no password. */
  "sudo",
  /** It may use Docker, which can start a container as root over the whole machine. */
  "docker",
] as const;
export type RootBy = (typeof ROOT_BY)[number];

const tokenHashSchema = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * POST /api/sign-ins: an agent on a machine asks its owner to let it in. Like a
 * machine, it makes its token itself and sends only the hash. Everything else
 * is what its own CLI found where it runs, and so it's a claim.
 *
 * Not /api/machines: a version of the app from before this would take it for a
 * machine that asks, and a machine is its owner.
 */
export const newAgentSchema = z.object({
  tokenHash: tokenHashSchema,
  name: agentNameSchema,
  /** The machine that it says it's on. Saved as `machineNameOf` makes it. */
  machine: ownNameSchema.transform(machineNameOf).pipe(ownNameSchema),
  system: ownNameSchema,
  /** The user that it runs as there. */
  runsAs: ownNameSchema,
  inContainer: z.boolean(),
  /** Null when it found no way. */
  rootBy: z.enum(ROOT_BY).nullable(),
  /** The hashes of the sign-ins that it could read there and that could be the owner's. The app knows which of them are. */
  readsTokenHashes: z.array(tokenHashSchema).max(20),
});
export type NewAgent = z.output<typeof newAgentSchema>;

/** GET /api/sign-ins, with the agent's own token as the bearer. */
export const agentAnswerSchema = z.object({
  answer: z.enum(["waiting", "allowed", "denied", "expired"]),
});
export type AgentAnswer = z.output<typeof agentAnswerSchema>["answer"];

/** GET /api/who: whose the sign-in is that came with the call. The site says it, by the token alone. */
export const whoSchema = z.discriminatedUnion("is", [
  z.object({ is: z.literal("owner"), machine: z.string() }),
  z.object({ is: z.literal("home-connection"), machine: z.string() }),
  z.object({
    is: z.literal("agent"),
    name: z.string(),
    machine: z.string(),
    /** Empty for "Unnamed": nobody looked. */
    runsAs: z.string(),
    state: z.enum(["waiting", "paused", "allowed"]),
    /** The sign-in was the owner's own there, until they said that it no longer counts as them. */
    unnamed: z.boolean().optional(),
    /** Where the owner changes what it may do. Only with `unnamed`. */
    page: z.string().optional(),
  }),
]);
export type Who = z.output<typeof whoSchema>;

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
  access: z.enum(["allow", "ask", "off"]).optional(),
  githubCredential: githubCredentialSchema.optional(),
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
/** Null records an unavailable local result without exposing why to the agent. */
export const localSnapshotSchema = z.string().max(20_000).nullable();

/** A verdict for one CLI invocation. Only that invocation can carry it out. */
export const localRunSchema = z.object({
  invocation: z.uuid(),
  details: z.boolean(),
  capture: z.literal(true).optional(),
  approvedOutput: z.string().optional(),
  approvedPlan: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});

export const catalogSchema = z.object({ tools: z.array(catalogToolSchema) });
export type CatalogTool = z.output<typeof catalogToolSchema>;

export const foundToolsSchema = catalogSchema.extend({
  otherNames: z.array(z.string()),
  andMore: z.number().optional(),
});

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
  z.object({
    ok: z.literal(true),
    output: z.unknown(),
    /** Set by the hosted app, never by the service's output. */
    returnsFile: z.boolean().optional(),
  }),
  z.object({
    ok: z.literal(false),
    error: z.object({
      code: z.enum(TOOL_ERROR_CODES),
      message: z.string(),
      /** For the caller only. The activity log keeps the message. */
      preview: z.string().optional(),
      /** Only for a CLI, which can ask the person who runs it. */
      question: terminalQuestionSchema.optional(),
      /** Only for a CLI: the request that the owner decides about, to ask for its answer with. */
      request: z.uuid().optional(),
    }),
  }),
]);
export type ToolResult = z.output<typeof toolResultSchema>;

/** GET /api/connectors: asks each service whether its saved keys work. */
const connectorStatusSchema = z.object({
  availability: z.literal("partial").optional(),
  githubCredentials: z.array(githubCredentialSchema).optional(),
  service: z.string(),
  status: toolResultSchema,
});
export const connectorStatusesSchema = z.object({
  connectors: z.array(connectorStatusSchema),
});
export type ConnectorStatus = z.output<typeof connectorStatusSchema>;

/**
 * POST /api/tools/get_approval_result, for a CLI: what became of a call that
 * the owner had to approve. `result` is the tool's own, once there is one.
 */
export const approvalAnswerSchema = z.object({
  status: z.enum([
    "waiting",
    "denied",
    "expired",
    "cancelled",
    "running",
    "done",
    "unknown",
  ]),
  message: z.string(),
  /** Which tool it was, so that a CLI knows what to do with a file. */
  tool: z.string(),
  result: toolResultSchema.optional(),
  /** An answer for the requesting agent only, kept alongside the tool's own output. */
  delegation: z
    .object({
      notice: z.string(),
      answeredForOwner: z.object({
        by: z.string(),
        pictureUrl: z.string().optional(),
        at: z.string(),
        text: z.string(),
        request: z.record(z.string(), z.unknown()),
      }),
    })
    .optional(),
});
export type ApprovalAnswer = z.output<typeof approvalAnswerSchema>;
