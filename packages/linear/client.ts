import {
  AppRefused,
  requestJson,
  type Tokens,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";

const API = "https://api.linear.app";

const errorSchema = z.object({
  message: z.string(),
  extensions: z
    .object({
      code: z.string().optional(),
      userPresentableMessage: z.string().optional(),
    })
    .optional(),
});
const errorsSchema = z.array(errorSchema);

type Send = <Data extends z.ZodType>(
  document: string,
  variables: Record<string, unknown>,
  schema: Data,
) => Promise<z.output<Data>>;

export interface LinearClient {
  /** Tried again when Linear is down. */
  query: Send;
  /** Sent once: Linear can't tell a second try from a second change. */
  mutate: Send;
  /** What Linear couldn't answer, when it did answer the rest. */
  readonly warnings: readonly string[];
}

/** For a token or a one-time code that Linear doesn't take, or no longer. */
class SignInRefused extends ToolError {
  constructor() {
    super(
      "unauthorized",
      "Linear doesn't accept this sign-in. Connect Linear again on the Connectors page.",
    );
  }
}

function toToolError(errors: z.output<typeof errorsSchema>): ToolError {
  // Comments get the second wording, everything else the first.
  const [, missing] =
    errors[0]?.message.match(/^Entity not found: (\w+)/) ??
    errors[0]?.message.match(/^(\w+) not found/) ??
    [];
  if (missing) {
    return new ToolError(
      "not_found",
      `Linear has no such ${missing.toLowerCase()}.`,
    );
  }
  const text = errors.map(({ message, extensions }) => {
    const detail = extensions?.userPresentableMessage;
    return detail && detail !== message ? `${message}: ${detail}` : message;
  });
  const message = `Linear: ${text.join("; ")}`;
  switch (errors[0]?.extensions?.code) {
    case "AUTHENTICATION_ERROR":
      return new ToolError("unauthorized", message);
    case "RATELIMITED":
      return new ToolError("rate_limited", message);
    case "INPUT_ERROR":
      return new ToolError("invalid_input", message);
    default:
      return new ToolError("upstream", message);
  }
}

/** Linear explains some refusals in the body of a 400. */
function explain(body: unknown, status: number): ToolError | undefined {
  if (status === 401) return new SignInRefused();
  if (status !== 400) return undefined;
  const parsed = z.object({ errors: errorsSchema.min(1) }).safeParse(body);
  return parsed.success ? toToolError(parsed.data.errors) : undefined;
}

/**
 * The only file that talks to Linear. Make one client for each tool call.
 * `authorization` is the whole header.
 */
export function createLinearClient(authorization: string): LinearClient {
  const warnings: string[] = [];

  const sendAs =
    (effect: "read" | "write"): Send =>
    async (document, variables, schema) => {
      const { data, errors = [] } = await requestJson({
        url: `${API}/graphql`,
        headers: { authorization },
        body: { query: document, variables },
        effect,
        explain,
        response: z.object({
          data: z.unknown(),
          errors: errorsSchema.optional(),
        }),
      });
      const parsed = schema.safeParse(data);
      if (parsed.success) {
        warnings.push(...errors.map(({ message }) => message));
        return parsed.data;
      }
      if (errors.length > 0) throw toToolError(errors);
      throw new ToolError("upstream", "Linear sent an unexpected response.", {
        cause: parsed.error,
      });
    };

  return { query: sendAs("read"), mutate: sendAs("write"), warnings };
}

/** What identifies this server to Linear. */
export interface LinearApp {
  clientId: string;
  clientSecret: string;
}

const tokensSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().optional(),
  expires_in: z.number().optional(),
});

function explainOAuth(body: unknown): ToolError | undefined {
  const refusal = z.object({ error: z.string() }).safeParse(body);
  switch (refusal.data?.error) {
    case "invalid_grant":
      return new SignInRefused();
    case "invalid_client":
      return new AppRefused(
        "Linear rejected this server's client ID or secret. The owner replaces them where it's deployed.",
      );
    // The ID and secret are right, but the app may not do this.
    case "unauthorized_client":
      return new ToolError(
        "unauthorized",
        "Linear doesn't let this server's app do that. The owner checks its settings at Linear.",
      );
    default:
      return undefined;
  }
}

/**
 * Asks for tokens, with a one-time code or a refresh token. Linear takes a
 * refresh token once. But for 30 minutes after that it answers the same one
 * again, for when its answer got lost, so asking again is safe:
 * https://linear.app/developers/oauth-2-0-authentication
 */
export async function requestTokens(
  { clientId, clientSecret }: LinearApp,
  grant: Record<string, string>,
): Promise<Tokens> {
  const tokens = await requestJson({
    url: `${API}/oauth/token`,
    headers: {},
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      ...grant,
    }),
    effect: "read",
    explain: explainOAuth,
    response: tokensSchema,
  });
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresIn: tokens.expires_in,
  };
}

async function ignoreRefusal(asking: Promise<unknown>): Promise<void> {
  try {
    await asking;
  } catch (error) {
    if (!(error instanceof SignInRefused)) throw error;
  }
}

/** Linear looks at the app before the token, so it only refuses a made-up token to an app it knows. */
export const checkApp = (app: LinearApp): Promise<void> =>
  ignoreRefusal(
    requestTokens(app, { grant_type: "refresh_token", refresh_token: "none" }),
  );

/** One that Linear doesn't know, or that ended already, counts as done. */
export const revokeToken = (token: string): Promise<void> =>
  ignoreRefusal(
    requestJson({
      url: `${API}/oauth/revoke`,
      headers: {},
      body: new URLSearchParams({ token }),
      effect: "read",
      explain: (_body, status) =>
        status === 400 || status === 401 ? new SignInRefused() : undefined,
      response: z.unknown(),
    }),
  );
