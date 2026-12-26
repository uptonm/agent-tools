import {
  AppRefused,
  pathPart,
  requestJson,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";

const API = "https://api.vercel.com";

const refusalSchema = z.object({ error: z.object({ message: z.string() }) });

type Query = Record<string, string | undefined>;

/** Whose projects are asked for. */
export type Team = { readonly slug: string } | { readonly teamId: string };

export interface VercelAccess {
  readonly team: Team;
  /** Asked for with each request, so it has to remember its answer. */
  token(): Promise<string>;
  /** What it means when Vercel doesn't show something. Left out when only the token can be wrong. */
  readonly whenForbidden?: string;
}

interface Change<Data extends z.ZodType> {
  method: "POST" | "PATCH" | "DELETE";
  path: string;
  query?: Query;
  body?: object;
  /** Left out when the answer says nothing. */
  response?: Data;
  /** The permissions that it takes, by their names on Vercel's pages. */
  needs: string;
  /** What Vercel refuses an integration even with those. */
  limit?: string;
  /** Do not quote the service or follow redirects when writing generated secrets. */
  sealed?: true;
}

export interface VercelClient {
  get<Data extends z.ZodType>(
    path: string,
    query: Query,
    response: Data,
  ): Promise<z.output<Data>>;
  /** Sent once. Without an answer, nobody knows whether it went through. */
  change<Data extends z.ZodType = z.ZodUnknown>(
    change: Change<Data>,
  ): Promise<z.output<Data>>;
}

/** Refusals in which Vercel says what's wrong with the request. */
const EXPLAINED = [400, 402, 404, 409, 410, 422, 428];

/** Talks to Vercel for the tools. */
export function createVercelClient(access: VercelAccess): VercelClient {
  /** What Vercel says about a refusal. */
  function readRefusal(token: string, body: unknown): string {
    const { data } = refusalSchema.safeParse(body);
    return data?.error.message.replaceAll(token, "[token]") ?? "";
  }

  function explain(
    token: string,
    body: unknown,
    status: number,
  ): ToolError | undefined {
    const reason = readRefusal(token, body);
    if (!reason || !EXPLAINED.includes(status)) return undefined;
    return new ToolError(
      status === 404 ? "not_found" : "invalid_input",
      `Vercel: ${reason}`,
    );
  }

  function addressOf(path: string, query: Query = {}): string {
    const url = new URL(path, API);
    for (const [name, value] of Object.entries({ ...access.team, ...query })) {
      if (value !== undefined) url.searchParams.set(name, value);
    }
    return url.href;
  }

  return {
    async get(path, query, response) {
      const token = await access.token();
      return requestJson({
        url: addressOf(path, query),
        headers: { authorization: `Bearer ${token}` },
        response,
        effect: "read",
        explain: (body, status) =>
          status === 403 && access.whenForbidden
            ? new ToolError("unauthorized", access.whenForbidden)
            : explain(token, body, status),
      });
    },

    async change<Data extends z.ZodType = z.ZodUnknown>({
      method,
      path,
      query,
      body,
      response,
      needs,
      limit,
      sealed,
    }: Change<Data>): Promise<z.output<Data>> {
      const token = await access.token();
      return requestJson({
        url: addressOf(path, query),
        headers: { authorization: `Bearer ${token}` },
        effect: "write",
        ...(sealed && { redirect: "error" }),
        // Vercel wants a body with a POST, also when there's nothing to say.
        ...(method === "POST" ? { body: body ?? {} } : { method, body }),
        // biome-ignore lint/suspicious/noExplicitAny: nobody reads an answer without a schema.
        response: response ?? (z.unknown() as any),
        explain(refused, status) {
          if (sealed) return undefined;
          if (status !== 403) return explain(token, refused, status);
          // It says 403 for a missing permission, and also for a domain or a
          // variable that it won't take. So its own reason always comes along.
          const reason = readRefusal(token, refused) || "no reason given";
          const hint = access.whenForbidden
            ? ` If Agent Tools may not change that yet: on Vercel, under Integrations, check that it may reach this project, and that it has Read and write for ${needs}.${limit ? ` ${limit}` : ""}`
            : "";
          return new ToolError(
            "unauthorized",
            `Vercel refused this change: ${reason}${/[.!?]$/.test(reason) ? "" : "."}${hint}`,
          );
        },
      });
    },
  };
}

const teamSchema = z.object({ slug: z.string() });

/** The team's name in Vercel's addresses. */
export async function readTeamName(
  client: VercelClient,
  teamId: string,
): Promise<string> {
  const path = `/v2/teams/${pathPart(teamId)}`;
  return (await client.get(path, {}, teamSchema)).slug;
}

/** What identifies this server's integration to Vercel. */
export interface AppCredential {
  readonly clientId: string;
  readonly clientSecret: string;
}

export function credentialOf({
  clientId,
  clientSecret,
}: Partial<AppCredential>): AppCredential {
  if (!clientId || !clientSecret) {
    throw new Error("The Vercel integration isn't complete.");
  }
  return { clientId, clientSecret };
}

/** Vercel's code for a refusal. It's in `error` itself for a token, and one level deeper for a sign-in's code. */
const tokenRefusalSchema = z.object({
  error: z.union([
    z.string(),
    z.object({ code: z.string() }).transform(({ code }) => code),
  ]),
});

const installationSchema = z.object({
  installation_id: z.string().min(1),
  /** Null for an account without a team. */
  team_id: z.string().nullish(),
  access_token: z.string().min(1),
});

const tokenSchema = z.object({
  access_token: z.string().min(1),
  /** What it may do, such as "read:project read:domain". */
  scope: z.string().optional(),
});

/** Has the form of an installation's ID, and is nobody's. */
const NOBODYS_INSTALLATION = "icfg_000000000000000000000000";

/** Vercel knows the integration, but it isn't installed there. */
class NotInstalled extends ToolError {
  constructor() {
    super(
      "unauthorized",
      "Agent Tools isn't installed on Vercel any more, or was turned off there. Connect Vercel again on the Connectors page.",
    );
  }
}

/** Talks to Vercel as this server's integration, which only gets into teams that installed it. */
export function createAppClient({ clientId, clientSecret }: AppCredential) {
  const ask = <Data extends z.ZodType>(
    form: Record<string, string>,
    response: Data,
    refused: (code: string, status: number) => ToolError | undefined,
  ) =>
    requestJson({
      url: `${API}/v2/oauth/access_token`,
      headers: {},
      body: new URLSearchParams({
        ...form,
        client_id: clientId,
        client_secret: clientSecret,
      }),
      response,
      // Can be sent again: if the first try did work, its answer is lost anyway.
      effect: "read",
      explain(body, status) {
        const refusal = tokenRefusalSchema.safeParse(body);
        if (!refusal.success) return undefined;
        const code = refusal.data.error;
        // The second one is for an ID that Vercel doesn't know.
        if (code === "invalid_client" || code === "unauthorized_client") {
          return new AppRefused(
            "Vercel rejected the integration's client ID or client secret.",
          );
        }
        return refused(code, status);
      },
    });

  /** Lasts for an hour. Vercel gives out a new one at any time, so none is ever saved. */
  const createToken = (installationId: string) =>
    ask(
      { grant_type: "client_credentials", installation_id: installationId },
      tokenSchema,
      (code) => (code === "invalid_grant" ? new NotInstalled() : undefined),
    );

  return {
    createToken,

    /** Fails for a wrong ID or secret. Vercel looks at those first, and only then for the installation. */
    async check(): Promise<void> {
      try {
        await createToken(NOBODYS_INSTALLATION);
      } catch (error) {
        if (!(error instanceof NotInstalled)) throw error;
      }
    },

    /**
     * Where the user just installed the integration. Refuses every team but
     * this one, by its name in Vercel's addresses. The token that comes along
     * is only used to ask for that name.
     */
    async findInstallation(code: string, redirectUri: string, team: string) {
      const { installation_id, team_id, access_token } = await ask(
        { code, redirect_uri: redirectUri },
        installationSchema,
        (_code, status) =>
          status === 400
            ? new ToolError(
                "unauthorized",
                "Vercel didn't accept the code it sent, because it was used already or is too old. Press Connect again.",
              )
            : undefined,
      );
      if (team_id) {
        const client = createVercelClient({
          team: { teamId: team_id },
          token: async () => access_token,
          whenForbidden:
            "Vercel was not connected, because it didn't say which team this is. The integration needs the Teams permission, at least Read.",
        });
        if ((await readTeamName(client, team_id)) === team) {
          return { installationId: installation_id, teamId: team_id };
        }
      }
      throw new ToolError(
        "unauthorized",
        `Vercel was not connected, because this isn't the team ${team}. Remove Agent Tools from the other one on Vercel, then press Connect again.`,
      );
    },
  };
}
