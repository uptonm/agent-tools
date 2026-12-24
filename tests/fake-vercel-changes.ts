import { z } from "zod";
import {
  FAKE_ENV_VALUE,
  findDeployment,
  findProject,
  NEWEST,
  projectDomains,
  Refusal,
} from "./fake-vercel-data.ts";

/**
 * What the fake Vercel does for tools that change something. It checks each
 * change as strictly as it can and writes it down, but keeps nothing, so every
 * test finds the same projects. What Vercel answers when it refuses isn't in
 * its docs word for word, so those texts are the docs' descriptions.
 */

export interface VercelChange {
  method: string;
  /** With the query, but without the team. */
  path: string;
  body: unknown;
}

/** What it was asked to change, and did. */
export const made: VercelChange[] = [];

let failure: number | "no answer" | undefined;
/** The next change goes wrong at Vercel, and nobody knows whether it was made. */
export const failNextChange = (how: number | "no answer") => {
  failure = how;
};

const text = z.string().min(1);
const setting = text.max(256).nullable().optional();
const settings = {
  framework: setting,
  ...{ buildCommand: setting, installCommand: setting },
  ...{ outputDirectory: setting, rootDirectory: setting },
};
const environments = z
  .array(z.enum(["production", "preview", "development"]))
  .min(1);
const nothing = z.strictObject({});

const empty = (status: number) => new Response(null, { status });

const checkName = (name: string | undefined) => {
  if (name === "shop" || name === "site") {
    throw new Refusal(409, `The name ${name} is already being used.`);
  }
};

const isOver = (state: string) => ["READY", "ERROR"].includes(state);

function checkLive(project = "", deployment = "") {
  const { id } = findProject(project);
  const found = findDeployment(deployment);
  if (found.projectId !== id || found.readyState !== "READY") {
    throw new Refusal(409, "This deployment can't go live.");
  }
  if (found.target !== "production") {
    throw new Refusal(422, "This deployment isn't for production.");
  }
}

function findAttached(project = "", name = "") {
  const { id } = findProject(project);
  const found = projectDomains.find(
    (each) => each.projectId === id && each.name === name,
  );
  if (!found) throw new Refusal(404, "The domain isn't in this project.");
  return found;
}

/** Null when nothing comes with it. */
type Route = [
  method: string,
  RegExp,
  z.ZodType | null,
  // biome-ignore lint/suspicious/noExplicitAny: the schema next to it says what it is.
  (body: any, parts: string[], query: URLSearchParams) => Response,
];

const ROUTES: Route[] = [
  [
    "POST",
    /^\/v13\/deployments$/,
    z.strictObject({
      ...{ name: text, project: text, deploymentId: text },
      target: z.enum(["production", "staging"]).optional(),
      customEnvironmentSlugOrId: text.optional(),
    }),
    ({ project, deploymentId, target }, _, query) => {
      findProject(project);
      const before = findDeployment(deploymentId);
      if (query.get("forceNew") !== "1") return Response.json(before);
      return Response.json({
        id: "dpl_again",
        url: "again.vercel.app",
        readyState: "QUEUED",
        target: target ?? null,
        env: [FAKE_ENV_VALUE],
      });
    },
  ],
  [
    "POST",
    /^\/v10\/projects\/([^/]+)\/promote\/([^/]+)$/,
    nothing,
    (_, [project, deployment]) => {
      checkLive(project, deployment);
      return empty(202);
    },
  ],
  [
    "POST",
    /^\/v1\/projects\/([^/]+)\/rollback\/([^/]+)$/,
    nothing,
    (_, [project, deployment]) => {
      checkLive(project, deployment);
      return empty(201);
    },
  ],
  [
    "PATCH",
    /^\/v12\/deployments\/([^/]+)\/cancel$/,
    null,
    (_, [ref]) => {
      const found = findDeployment(ref);
      if (isOver(found.readyState)) {
        throw new Refusal(400, "This deployment can't be canceled any more.");
      }
      return Response.json({ ...found, readyState: "CANCELED" });
    },
  ],
  [
    "DELETE",
    /^\/v13\/deployments\/([^/]+)$/,
    null,
    (_, [ref]) =>
      Response.json({ uid: findDeployment(ref).id, state: "DELETED" }),
  ],
  [
    "POST",
    /^\/v11\/projects$/,
    z.strictObject({
      name: text.max(100),
      ...settings,
      gitRepository: z
        .strictObject({ type: z.literal("github"), repo: text })
        .optional(),
    }),
    (body) => {
      checkName(body.name);
      const [org, repo] = body.gitRepository?.repo.split("/") ?? [];
      if (org === "elsewhere") {
        throw new Refusal(400, "Install the GitHub integration first.");
      }
      return Response.json({
        ...body,
        id: `prj_${body.name}`,
        updatedAt: NEWEST,
        link: org && { type: "github", org, repo },
        env: [{ key: "API_SECRET", value: FAKE_ENV_VALUE }],
      });
    },
  ],
  [
    "PATCH",
    /^\/v9\/projects\/([^/]+)$/,
    z.strictObject({
      name: text.max(100).optional(),
      ...settings,
      nodeVersion: z.enum(["24.x", "22.x", "20.x"]).optional(),
    }),
    (body, [ref]) => {
      checkName(body.name);
      return Response.json({ ...findProject(ref), ...body });
    },
  ],
  [
    "DELETE",
    /^\/v9\/projects\/([^/]+)$/,
    null,
    (_, [ref]) => {
      findProject(ref);
      return empty(204);
    },
  ],
  [
    "POST",
    /^\/v1\/projects\/([^/]+)\/(?:un)?pause$/,
    nothing,
    (_, [ref]) => {
      findProject(ref);
      return empty(200);
    },
  ],
  [
    "POST",
    /^\/v10\/projects\/([^/]+)\/env$/,
    z.strictObject({
      ...{ key: text, value: text },
      type: z.enum(["encrypted", "sensitive"]),
      target: environments,
    }),
    ({ key, value, type, target }, [ref]) => {
      findProject(ref);
      if (type === "sensitive" && target.includes("development")) {
        throw new Refusal(400, "Development has no sensitive variables.");
      }
      if (key === "TAKEN") {
        throw new Refusal(403, `${key} already exists.`, "env_already_exists");
      }
      if (key === "TWO_LINES") {
        throw new Refusal(400, `The value ${value} isn't valid.`);
      }
      if (key === "FAILS") {
        const error = { code: "failed", message: `Can't save ${value}.` };
        return Response.json({ failed: [{ error }] }, { status: 201 });
      }
      const created = { id: "env_new", key, value, type, target };
      return Response.json({ created, failed: [] }, { status: 201 });
    },
  ],
  [
    "PATCH",
    /^\/v9\/projects\/([^/]+)\/env\/([^/]+)$/,
    z.strictObject({ value: text }),
    ({ value }, [ref, id]) => {
      findProject(ref);
      return Response.json({ id, key: "SOME_KEY", value });
    },
  ],
  [
    "DELETE",
    /^\/v9\/projects\/([^/]+)\/env\/([^/]+)$/,
    null,
    (_, [ref, id]) => {
      findProject(ref);
      return Response.json({ id, value: FAKE_ENV_VALUE });
    },
  ],
  [
    "POST",
    /^\/v10\/projects\/([^/]+)\/domains$/,
    z.strictObject({
      name: text,
      gitBranch: text.optional(),
      redirect: text.optional(),
      redirectStatusCode: z.literal(307).optional(),
    }),
    (body, [ref]) => {
      const { id } = findProject(ref);
      if (projectDomains.some(({ name }) => name === body.name)) {
        throw new Refusal(409, "The domain is already assigned to a project.");
      }
      if (body.name.endsWith(".forbidden.example")) {
        const message = "You don't have access to the domain you are adding";
        throw new Refusal(403, message, "domain_not_allowed");
      }
      const verified = body.name.endsWith(".example.com");
      const challenge = {
        type: "TXT",
        domain: "_vercel.example.org",
        value: `vc-domain-verify=${body.name},abc123`,
        reason: "pending_domain_verification",
      };
      return Response.json({
        ...{ ...body, projectId: id, verified },
        ...(!verified && { verification: [challenge] }),
      });
    },
  ],
  [
    "POST",
    /^\/v9\/projects\/([^/]+)\/domains\/([^/]+)\/verify$/,
    nothing,
    (_, [ref, name]) => {
      const found = findAttached(ref, name);
      if (name?.startsWith("wrong.")) {
        const message = "No TXT record for this domain.";
        throw new Refusal(400, message, "missing_txt_record");
      }
      return Response.json({ ...found, verified: true });
    },
  ],
  [
    "DELETE",
    /^\/v9\/projects\/([^/]+)\/domains\/([^/]+)$/,
    z.strictObject({ removeRedirects: z.literal(false) }),
    (_, [ref, name]) => {
      findAttached(ref, name);
      return Response.json({});
    },
  ],
];

export async function answerChange(request: Request): Promise<Response> {
  const { method } = request;
  const { pathname, searchParams } = new URL(request.url);
  for (const team of ["slug", "teamId"]) searchParams.delete(team);
  const sent = await request.text();
  for (const [wanted, route, schema, answer] of ROUTES) {
    const parts = pathname.match(route)?.slice(1).map(decodeURIComponent);
    if (!parts || wanted !== method) continue;
    const body = sent === "" ? undefined : JSON.parse(sent);
    const parsed = (schema ?? z.undefined()).safeParse(body);
    if (!parsed.success) {
      throw new Refusal(400, `Invalid request: ${parsed.error.message}`);
    }
    const query = searchParams.size > 0 ? `?${searchParams}` : "";
    const write = () => made.push({ method, path: pathname + query, body });
    const how = failure;
    failure = undefined;
    if (how === "no answer") {
      write();
      throw new TypeError("The connection was closed.");
    }
    if (how) {
      write();
      return new Response("Something went wrong.", { status: how });
    }
    const response = answer(body, parts, searchParams);
    write();
    return response;
  }
  throw new Refusal(404, `The fake can't ${method} ${pathname}.`);
}
