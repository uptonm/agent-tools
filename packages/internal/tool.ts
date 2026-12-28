import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import type { OwnPart } from "./access";
import type { ApiInput } from "./api";
import { ToolError } from "./errors";
import type {
  GitHubCredential,
  GitHubTokenObservation,
} from "./github-credential";
import type { KeyStore, Service } from "./key-store/key-store";

/**
 * What a tool does to the world. `read` only looks. `write` only adds.
 * `destructive` replaces or removes something, even if it can be undone.
 */
export type ToolEffect = "read" | "write" | "destructive";

export interface ToolContext {
  readonly userId: string;
  readonly keys: KeyStore;
  /** Only installed on the hosted GitHub personal-token routes. */
  githubNotificationsToken?(name: string, scopes: string): Promise<string>;
  observeGitHubNotifications?(
    observation: GitHubTokenObservation,
  ): Promise<void>;
  dispatchedWith?(authentication: string): void;
  /**
   * The host names that this server itself needs, such as its own. Throws when
   * it can't work out all of them. Left out where nobody knows them, and then a
   * tool that could break one has to refuse.
   */
  ownHosts?(): Promise<readonly string[]>;
  isSeparateClerkKey?(candidate: string): boolean;
  clerkOwner?(): Promise<{ ids: string[]; emails: string[] }>;
  /** Dispatches work under the same destination lock as cordon changes. */
  dispatchOnMachine?<T>(
    machine: { readonly id: string; readonly name?: string },
    send: () => Promise<T>,
  ): Promise<T>;
  /**
   * The MAC and IP addresses of the machine at home, while the tool runs there.
   * Left out elsewhere. A tool that could cut that machine off refuses when it
   * recognizes it, and otherwise says in its preview that it can't tell.
   */
  readonly ownAddresses?: readonly string[];
  /** What the owner answered to a `ServiceAsks`. Only set after an authorized approval. */
  readonly answer?: { readonly choice: string; readonly state: string };
  /** The connection version bound to the owner's approval, for a tool that must check it again before a write. */
  readonly approvedConnection?: string;
  /**
   * Which agent or machine makes the call. Only a part of Agent Tools itself
   * gets it, such as its tasks, and that one gets no keys. A connector never
   * learns who calls it.
   */
  /** Host-supplied information about this execution of an Agent Tools tool. */
  readonly execution?: {
    readonly activityId: string;
    readonly approvedRequest?: string | undefined;
  };
  readonly calledBy?:
    | { readonly agentId: string; readonly onMachine?: true }
    | { readonly machineId: string };
}

interface ToolBasics<Input extends z.ZodObject, Context> {
  readonly name: `${Service | OwnPart | "t3"}_${string}`;
  readonly startsOff?: true;
  /** What a person calls it, where its name in plain words would be wrong or say too little: "Reply to a mail". */
  readonly title?: string;
  readonly description: string;
  readonly input: Input;
  /** Set when `run` returns a `file`, made with `toolFile`. */
  readonly returnsFile?: true;
  /** Inputs such as a message's text. The activity log keeps only their length. */
  readonly privateInputs?: readonly Extract<keyof z.input<Input>, string>[];
  run(input: z.output<Input>, context: Context): Promise<unknown>;
}

/** What nobody may see, such as a key or a password, it leaves out of its answer. */
interface ReadTool<Input extends z.ZodObject, Context>
  extends ToolBasics<Input, Context> {
  readonly effect: "read";
  readonly careful?: string;
  /** Runs on Home Connection with only its local settings, even for a hosted connector. */
  readonly readsOnHomeConnection?: true;
}

/** Gets a `confirm` input, and doesn't run without it. */
interface ChangingTool<Input extends z.ZodObject, Context>
  extends ToolBasics<Input, Context> {
  readonly effect: "write" | "destructive";
  /** A new approval is required for each call. */
  readonly mostIs?: "ask";
  /**
   * Why to be careful with it, in two to four words that stand next to its
   * name: "Sends to other people", "Deletes", "Opens a lock". For what other
   * people see, what can lock the owner out or let somebody in, and what's hard
   * to undo. It decides nothing. False when there's nothing to say.
   *
   * If one gets words that ran on Allow while levels were still there, the test
   * of the older levels fails: put it in `RAN_ON_ALLOW` in `older-levels.ts`,
   * or a rollback would give an agent more.
   */
  readonly careful: string | false;
  /**
   * Inputs that nobody gets to see again, such as a password that it sets. The
   * activity log and the owner who approves the call only get their length.
   * Unlike with a message, the owner decides without having read them, so
   * `action` has to say what it's for.
   */
  readonly secretInputs?: readonly Extract<keyof z.input<Input>, string>[];
  /** What it's about to do, for the refusal: "create issue ...". */
  action(input: z.output<Input>): string;
}

/**
 * For a change where `action` can't say enough, because it depends on what is
 * there now. For a home box tool, the hosted app asks the box for it.
 */
export interface PreviewedTool<Input extends z.ZodObject, Context = ToolContext>
  extends ChangingTool<Input, Context> {
  /**
   * Looks up what is there now and says exactly what would change. The caller
   * sees it in the refusal, and the activity log never keeps it. Must only
   * read. When it throws, that's the refusal.
   */
  preview(input: z.output<Input>, context: Context): Promise<string>;
}

/** `Context` is what `run` gets. Connectors can prepare their own. */
export type ToolDefinition<Input extends z.ZodObject, Context = ToolContext> =
  ReadTool<Input, Context> | ChangingTool<Input, Context>;

export interface ToolSummary {
  readonly action: string;
  readonly preview: string | undefined;
}

/** A generated tool belongs to one group and one version of its call. */
export interface ApiToolAccess {
  readonly group: string;
  readonly since: number;
  readonly mostIs?: "ask";
}

/** What the apps see: input arrives unchecked and `run` validates it. */
export interface Tool {
  readonly access?: "allow" | "ask" | "off";
  readonly githubCredential?: GitHubCredential;
  readonly fromApi?: ApiToolAccess | undefined;
  readonly mostIs?: "ask" | undefined;
  readonly apiDetails?: {
    readonly inputs: readonly ApiInput[];
    readonly missing: readonly string[];
    readonly hasCurrent: boolean;
    readonly groupLabel: string;
    readonly authentication?: string;
    readonly personalScopes?: string;
    requestOf(input: unknown): string;
    previewForApproval?(
      preview: string,
      input: Readonly<Record<string, unknown>>,
    ): string;
  };
  /** Starts Off for agents, independently of its column. */
  readonly startsOff?: true | undefined;
  readonly readsOnHomeConnection?: true | undefined;
  /** Execution belongs to the calling CLI. The hosted app only checks access. */
  readonly onCallingMachine?: true;
  /** On Ask, the owner approves the captured output before the CLI can show it. */
  readonly approvesLocalOutput?: true;
  /** Describes the local state to verify immediately before executing an approved change. */
  localChangePreview?(input: unknown): Promise<{
    preview: string;
    input: Record<string, unknown>;
    execute?: () => Promise<unknown>;
  }>;
  readonly name: string;
  readonly title: string | undefined;
  readonly description: string;
  readonly effect: ToolEffect;
  /** Why to be careful with it, in a few words for whoever sets it. It decides nothing. */
  readonly careful: string | undefined;
  /** Whether a refusal says more than `action`, after a look at what is there now. */
  readonly hasPreview: boolean;
  readonly returnsFile: boolean;
  readonly privateInputs?: readonly string[];
  readonly secretInputs?: readonly string[];
  readonly inputForApproval?: (
    name: string,
    value: unknown,
    values?: Readonly<Record<string, unknown>>,
  ) => unknown;
  readonly inputSchema: z.core.JSONSchema.ObjectSchema;
  /**
   * The input as the tool reads it, for whoever approves it: spaces that it
   * cuts off are gone, and JSON only holds what counts. A call with this does
   * the same as one with the original. Throws for bad input.
   */
  clean(input: unknown): Record<string, unknown>;
  /** Throws the ToolError that `run` would for bad input or a missing confirmation. */
  check(input: unknown): void;
  /**
   * What a call would do, in a few words: "comment on issue ENG-18". Looks
   * nothing up. Every tool has it that changes something. Throws for bad input.
   */
  actionOf?(input: unknown): string;
  /**
   * The same with a preview, for whoever approves it. Throws for bad input, and
   * when the preview throws. It asks the service, so for a home box tool it only
   * works on the box: the hosted app has `describeCall`.
   */
  describe?(input: unknown, context: ToolContext): Promise<ToolSummary>;
  run(input: unknown, context: ToolContext): Promise<unknown>;
}

const CONFIRM = {
  confirm: z
    .boolean()
    .default(false)
    .describe("Must be true, or nothing is changed."),
};
const confirmSchema = z.looseObject(CONFIRM);

function check<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
): z.output<Schema> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new ToolError("invalid_input", z.prettifyError(parsed.error));
}

/** Anything shorter, such as a 1, is in so many words that hiding it would only make those unreadable. */
const FEWEST_SECRET_CHARACTERS = 4;

/** The plainest form that a tool reads as the same value. */
function cleanValue(schema: z.ZodType, raw: unknown): unknown {
  const value = check(schema, raw);
  // A list and an object come as text, because inputs are flat.
  const asText = Array.isArray(value) ? value.join(",") : JSON.stringify(value);
  const isSame = (form: unknown) =>
    isDeepStrictEqual(schema.safeParse(form).data, value);
  return [value, asText].find(isSame) ?? raw;
}

export function defineTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input> | PreviewedTool<Input>,
): Tool {
  const { name, description, effect, input } = definition;
  const shown = effect === "read" ? input : input.extend(CONFIRM);

  const secretInputs =
    definition.effect === "read" ? undefined : definition.secretInputs;

  const action = "action" in definition ? definition.action : undefined;

  /** Takes the call's own secrets out of a text about it, whoever wrote that: the tool, or the service in an error. */
  function withoutSecrets(text: string, rawInput: unknown): string {
    const given = new Map(Object.entries(Object(rawInput)));
    return (secretInputs ?? [])
      .map((name) => String(given.get(name) ?? "").trim())
      .filter(({ length }) => length >= FEWEST_SECRET_CHARACTERS)
      .reduce((rest, secret) => rest.replaceAll(secret, "[hidden]"), text);
  }

  /** The values for `run`, and why it can't run yet. Throws for bad input. */
  function prepare(rawInput: unknown): {
    values: z.output<Input>;
    refusal?: string;
  } {
    if (definition.effect === "read") return { values: check(input, rawInput) };
    // Taken out first, so the tool's own checks never see it.
    const { confirm, ...rest } = check(confirmSchema, rawInput);
    const values = check(input, rest);
    if (confirm) return { values };
    return {
      values,
      refusal: `Refusing to ${withoutSecrets(definition.action(values), rawInput)} without confirmation. Nothing was changed. Send confirm: true, or --confirm in the CLI.`,
    };
  }

  async function previewOf(
    values: z.output<Input>,
    rawInput: unknown,
    context: ToolContext,
  ): Promise<string | undefined> {
    if (!("preview" in definition)) return undefined;
    return withoutSecrets(await definition.preview(values, context), rawInput);
  }

  /** Runs what may name the call's secrets when it fails. */
  async function guarded<Result>(
    rawInput: unknown,
    act: () => Promise<Result>,
  ): Promise<Result> {
    try {
      return await act();
    } catch (error) {
      if (!secretInputs || !(error instanceof ToolError)) throw error;
      const { code, message, preview } = error;
      throw new ToolError(code, withoutSecrets(message, rawInput), {
        cause: error.cause,
        preview: preview && withoutSecrets(preview, rawInput),
      });
    }
  }

  return {
    name,
    ...(definition.startsOff && { startsOff: definition.startsOff }),
    ...(definition.effect !== "read" &&
      definition.mostIs && { mostIs: definition.mostIs }),
    ...("readsOnHomeConnection" in definition && {
      readsOnHomeConnection: definition.readsOnHomeConnection,
    }),
    title: definition.title,
    description,
    effect,
    careful: definition.careful || undefined,
    hasPreview: "preview" in definition,
    returnsFile: definition.returnsFile ?? false,
    privateInputs: definition.privateInputs,
    secretInputs,
    inputSchema: {
      ...z.toJSONSchema(shown, { io: "input" }),
      type: "object",
    },
    check(rawInput) {
      const { refusal } = prepare(rawInput);
      if (refusal) throw new ToolError("confirmation_required", refusal);
    },
    clean(rawInput) {
      prepare(rawInput);
      const given = Object.entries(Object(rawInput));
      return Object.fromEntries(
        given.flatMap(([name, raw]) => {
          const schema = shown.shape[name];
          return schema ? [[name, cleanValue(schema, raw)]] : [];
        }),
      );
    },
    async run(rawInput, context) {
      const { values, refusal } = prepare(rawInput);
      return guarded(rawInput, async () => {
        if (!refusal) return definition.run(values, context);
        const preview = await previewOf(values, rawInput, context);
        throw new ToolError("confirmation_required", refusal, { preview });
      });
    },
    ...(action && {
      actionOf: (rawInput: unknown) =>
        withoutSecrets(action(prepare(rawInput).values), rawInput),
      async describe(rawInput: unknown, context: ToolContext) {
        const { values } = prepare(rawInput);
        return {
          action: withoutSecrets(action(values), rawInput),
          preview: await guarded(rawInput, () =>
            previewOf(values, rawInput, context),
          ),
        };
      },
    }),
  };
}
