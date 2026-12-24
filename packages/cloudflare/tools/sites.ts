import { z } from "zod";
import {
  defineCloudflareChange,
  defineCloudflareTool,
} from "../cloudflare-tool";
import {
  getBuildLog,
  listDeployments,
  listProjects,
  planDeployment,
  planRollback,
} from "../operations/pages";
import {
  listRedirects,
  planRedirect,
  planRedirectChange,
  planRedirectDeletion,
  REDIRECT_CODES,
} from "../operations/redirects";
import { getTraffic } from "../operations/traffic";
import { listBuckets, listWorkers } from "../operations/workers";
import {
  given,
  isOn,
  limit,
  newName,
  onOff,
  redirectedAddress,
  ruleId,
  text,
  webAddress,
  zoneRef,
} from "./inputs";

/** Sites: where visitors are sent, what runs, and how many come. */

const redirectId = ruleId("cloudflare_list_redirects");
const redirectName = newName("A name to recognize it by.");
const from = redirectedAddress().describe(
  "What's redirected: old.example.com for all of it, old.example.com/page for one page, or old.example.com/blog/* for everything below.",
);
const to = webAddress().describe(
  "Where it leads, such as https://www.example.com.",
);
const status = z
  .int()
  .refine((code) => REDIRECT_CODES.some((each) => each === code), {
    message: `Must be ${REDIRECT_CODES.join(", ")}.`,
  })
  .describe(
    "301 or 308 when it's for good, 302 or 307 when it isn't. Browsers remember the first two.",
  );
const keepPath = onOff.describe(
  "Whether the path that was asked for goes at the end of `to`.",
);
const keepQuery = onOff.describe("Whether what's after a ? goes along.");

const redirectTools = [
  defineCloudflareTool({
    name: "cloudflare_list_redirects",
    description:
      "List a zone's redirect rules, with their IDs, in the order they count.",
    effect: "read",
    input: z.strictObject({ zone: zoneRef }),
    run: ({ zone }, context) => listRedirects(context, zone),
  }),
  defineCloudflareChange({
    name: "cloudflare_create_redirect",
    description:
      "Send visitors of one address on to another. Refuses to redirect an address that Agent Tools itself needs. Needs confirm: true.",
    effect: "destructive",
    careful: "Changes a live address",
    input: z.strictObject({
      zone: zoneRef,
      name: redirectName,
      from,
      to,
      status: status.default(302),
      keepPath: keepPath.default("off"),
      keepQuery: keepQuery.default("on"),
    }),
    action: ({ from, to }) => `redirect ${from} to ${to}`,
    plan: ({ zone, keepPath, keepQuery, ...values }, context) =>
      planRedirect(context, zone, {
        ...values,
        keepsPath: keepPath === "on",
        keepsQuery: keepQuery === "on",
        isOn: true,
      }),
  }),
  defineCloudflareChange({
    name: "cloudflare_update_redirect",
    description:
      "Change a redirect rule, or turn it on or off. Leaves alone what you don't send. Without confirm: true, it shows the rule as it is now and as it would be.",
    effect: "destructive",
    careful: "Changes a live address",
    input: z.strictObject({
      zone: zoneRef,
      redirect: redirectId,
      name: redirectName.optional(),
      from: from.optional(),
      to: to.optional(),
      status: status.optional(),
      keepPath: keepPath.optional(),
      keepQuery: keepQuery.optional(),
      state: onOff.optional(),
    }),
    action: ({ zone, redirect }) => `change redirect ${redirect} in ${zone}`,
    plan: (
      { zone, redirect, keepPath, keepQuery, state, ...values },
      context,
    ) =>
      planRedirectChange(
        context,
        zone,
        redirect,
        given({
          ...values,
          keepsPath: isOn(keepPath),
          keepsQuery: isOn(keepQuery),
          isOn: isOn(state),
        }),
      ),
  }),
  defineCloudflareChange({
    name: "cloudflare_delete_redirect",
    description:
      "Delete a redirect rule. Without confirm: true, it shows the rule that would be deleted.",
    effect: "destructive",
    careful: "Deletes",
    input: z.strictObject({ zone: zoneRef, redirect: redirectId }),
    action: ({ zone, redirect }) => `delete redirect ${redirect} from ${zone}`,
    plan: ({ zone, redirect }, context) =>
      planRedirectDeletion(context, zone, redirect),
  }),
];

const project = text().describe(
  "The project's exact name. cloudflare_list_pages_projects has them.",
);
const deployment = text().describe(
  "The deployment's ID, from cloudflare_list_pages_deployments.",
);

const pagesTools = [
  defineCloudflareTool({
    name: "cloudflare_list_pages_projects",
    description:
      "List the sites on Cloudflare Pages: their addresses, their repository, and what's live.",
    effect: "read",
    input: z.strictObject({ limit: limit(50) }),
    run: (input, context) => listProjects(context, input.limit),
  }),
  defineCloudflareTool({
    name: "cloudflare_list_pages_deployments",
    description:
      "List a Cloudflare Pages project's deployments, newest first, with whether each build worked and which one is live.",
    effect: "read",
    input: z.strictObject({ project, limit: limit(20) }),
    run: (input, context) =>
      listDeployments(context, input.project, input.limit),
  }),
  defineCloudflareTool({
    name: "cloudflare_get_pages_build_log",
    description:
      "Get the last lines of a Cloudflare Pages build, to see why it failed.",
    effect: "read",
    input: z.strictObject({ project, deployment, limit: limit(200, 2_000) }),
    run: ({ limit, ...input }, context) => getBuildLog(context, input, limit),
  }),
  defineCloudflareChange({
    name: "cloudflare_deploy_pages_branch",
    description:
      "Build and publish the newest commit of a branch on Cloudflare Pages. The production branch goes live, any other gets an address of its own. Needs confirm: true.",
    effect: "destructive",
    careful: "Goes live",
    input: z.strictObject({
      project,
      branch: text()
        .max(250)
        .optional()
        .describe("The production branch when missing."),
    }),
    action: ({ project, branch }) =>
      `build and publish ${branch ? `the branch ${branch}` : "the production branch"} of ${project}`,
    plan: ({ project, branch }, context) =>
      planDeployment(context, project, branch),
  }),
  defineCloudflareChange({
    name: "cloudflare_roll_back_pages",
    description:
      "Make an earlier production deployment of a Cloudflare Pages project live again. Without confirm: true, it shows what's live now and what would be.",
    effect: "destructive",
    careful: "Goes live",
    input: z.strictObject({ project, deployment }),
    action: ({ project, deployment }) =>
      `make deployment ${deployment} of ${project} live again`,
    plan: ({ project, deployment }, context) =>
      planRollback(context, project, deployment),
  }),
];

export const siteTools = [
  defineCloudflareTool({
    name: "cloudflare_get_zone_traffic",
    description:
      "Get how much a zone was visited, for each day: requests, visitors, data, and how much came from the cache. Only totals, never who.",
    effect: "read",
    input: z.strictObject({
      zone: zoneRef,
      days: z
        .int()
        .min(1)
        .max(30)
        .default(7)
        .describe("How many days, with today."),
    }),
    run: ({ zone, days }, context) => getTraffic(context, zone, days),
  }),
  ...redirectTools,
  defineCloudflareTool({
    name: "cloudflare_list_workers",
    description:
      "List the Workers in the account, with the addresses that each one answers at.",
    effect: "read",
    input: z.strictObject({}),
    run: (_input, context) => listWorkers(context),
  }),
  ...pagesTools,
  defineCloudflareTool({
    name: "cloudflare_list_r2_buckets",
    description:
      "List the storage buckets (R2) in the account, not their files.",
    effect: "read",
    input: z.strictObject({}),
    run: (_input, context) => listBuckets(context),
  }),
];
