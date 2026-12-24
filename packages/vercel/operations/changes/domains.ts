import {
  lines,
  type Plan,
  pathPart,
  refuse,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import type { VercelContext } from "../../connect";
import { listed } from "./describe";
import { openProject, projectPath } from "./open-project";

const NEEDS = "Projects and Domains";

/** Browsers don't remember this one, so it can still be changed later. */
const TEMPORARY = 307;

const addedSchema = z.object({
  name: z.string(),
  verified: z.boolean(),
  /** The DNS records that show whose domain it is. */
  verification: z
    .array(
      z.object({ type: z.string(), domain: z.string(), value: z.string() }),
    )
    .default([]),
});

/** The project may not take over an address that Agent Tools needs, also not with a wildcard. */
async function guardOwnHosts({ ownHosts }: VercelContext, domain: string) {
  const covers = (host: string) =>
    host === domain ||
    (domain.startsWith("*.") && host.endsWith(domain.slice(1)));
  const host = (await ownHosts()).find(covers);
  if (!host) return;
  throw refuse(
    `Agent Tools itself needs ${host}. If you mean to use it for something else, do it on Vercel.`,
  );
}

export interface NewDomain {
  domain: string;
  redirectTo?: string | undefined;
  branch?: string | undefined;
}

export async function planDomain(
  context: VercelContext,
  idOrName: string,
  { domain, redirectTo, branch }: NewDomain,
): Promise<Plan> {
  if (redirectTo && branch) {
    throw refuse("A domain can't have both a redirect and a branch.");
  }
  await guardOwnHosts(context, domain);
  const { project, domains, label } = await openProject(context, idOrName);
  if (domains.some(({ name }) => name === domain)) {
    throw refuse(`${label} has the domain ${domain} already.`);
  }
  const leads = redirectTo
    ? `it sends visitors on to ${redirectTo}`
    : branch
      ? `it shows the newest build of the branch ${branch}`
      : "it shows what's in production";
  return {
    description: lines(
      `This adds the domain ${domain} to ${label}. Once its DNS leads to Vercel, ${leads}.`,
      domains.length > 0
        ? `The project has these now: ${listed(domains.map(({ name }) => name))}.`
        : "The project has no other domain.",
    ),
    async apply() {
      const { verified, verification } = await context.client.change({
        method: "POST",
        path: projectPath("v10", project.id, "/domains"),
        body: {
          name: domain,
          ...(redirectTo && {
            redirect: redirectTo,
            redirectStatusCode: TEMPORARY,
          }),
          ...(branch && { gitBranch: branch }),
        },
        response: addedSchema,
        needs: NEEDS,
      });
      return { project: project.name, domain, verified, verification };
    },
  };
}

async function openDomain(
  context: VercelContext,
  idOrName: string,
  domain: string,
) {
  const opened = await openProject(context, idOrName);
  const found = opened.domains.find(({ name }) => name === domain);
  if (found) return { ...opened, found };
  throw new ToolError(
    "not_found",
    `${opened.label} doesn't have the domain ${domain}.`,
  );
}

export async function planVerification(
  context: VercelContext,
  idOrName: string,
  domain: string,
): Promise<Plan> {
  const { project, label, found } = await openDomain(context, idOrName, domain);
  if (found.verified) throw refuse(`${domain} is verified already.`);
  return {
    description: `This asks Vercel to check the DNS record that shows whose domain ${domain} is. If it's right, ${label} gets the domain, and it goes live there.`,
    async apply() {
      const { verified } = await context.client.change({
        method: "POST",
        path: projectPath(
          "v9",
          project.id,
          `/domains/${pathPart(domain)}/verify`,
        ),
        response: z.object({ verified: z.boolean() }),
        needs: NEEDS,
      });
      return { project: project.name, domain, verified };
    },
  };
}

export async function planDomainRemoval(
  context: VercelContext,
  idOrName: string,
  domain: string,
): Promise<Plan> {
  const { project, domains, label, found } = await openDomain(
    context,
    idOrName,
    domain,
  );
  const from = domains
    .filter(({ redirect }) => redirect === domain)
    .map(({ name }) => name);
  const now = found.redirect
    ? `sends visitors on to ${found.redirect}`
    : found.gitBranch
      ? `shows the branch ${found.gitBranch}`
      : "shows what's in production";
  return {
    description: lines(
      `This takes the domain ${domain} away from ${label}. Now it ${found.verified ? now : "isn't verified yet"}.`,
      from.length > 0 &&
        `These send visitors there, and would lead nowhere: ${listed(from)}.`,
      "Its DNS records stay as they are.",
    ),
    async apply() {
      await context.client.change({
        method: "DELETE",
        path: projectPath("v9", project.id, `/domains/${pathPart(domain)}`),
        body: { removeRedirects: false },
        needs: NEEDS,
      });
      return { project: project.name, removed: domain };
    },
  };
}
