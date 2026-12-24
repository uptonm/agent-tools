import { type Plan, pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../../client";
import { type ItemRef, nameOf, pathOf, type Repo } from "../../refs";
import { compareNames, quote } from "./describe";
import { openRepo, refuse } from "./open-repo";

/** GitHub counts pull requests as issues here: they share their numbers, labels, assignees and comments. */

export const itemSchema = z.object({
  number: z.int(),
  title: z.string(),
  body: z.string().nullable(),
  state: z.string(),
  state_reason: z.string().nullish(),
  html_url: z.url(),
  labels: z.array(
    z
      .union([z.string(), z.object({ name: z.string() })])
      .transform((label) => (typeof label === "string" ? label : label.name)),
  ),
  assignees: z.array(z.object({ login: z.string() })),
  /** Only there when it's a pull request. */
  pull_request: z.unknown().optional(),
});
type Item = z.output<typeof itemSchema>;

export type Kind = "issue" | "pull request";

const showItem = (item: Item) => ({
  number: item.number,
  title: item.title,
  state: item.state,
  stateReason: item.state_reason ?? null,
  labels: item.labels,
  assignees: item.assignees.map(({ login }) => login),
  url: item.html_url,
});

const nameItem = (kind: string, { repo, number }: ItemRef) =>
  `${kind} ${nameOf(repo)}#${number}`;

/** An issue or a pull request, and the repo it's in. Refuses one of the other kind. */
export async function openItem(
  client: GithubClient,
  ref: ItemRef,
  wanted?: Kind,
) {
  const path = `${pathOf(ref.repo)}/issues/${ref.number}`;
  const repo = await openRepo(client, ref.repo);
  const item = await client.get({
    path,
    what: nameItem(wanted ?? "issue or pull request", ref),
    response: itemSchema,
  });
  const kind: Kind = item.pull_request ? "pull request" : "issue";
  if (wanted && wanted !== kind) {
    throw refuse(`#${ref.number} is ${kind === "issue" ? "an" : "a"} ${kind}.`);
  }
  return {
    ...{ repo, item, kind, path },
    what: nameItem(kind, ref),
    label: `${kind} #${item.number} "${item.title}" (${item.state}) in ${repo.label}`,
  };
}

/** GitHub makes up a label that it doesn't know, so a typing mistake would add one to the repo. */
async function checkLabels(
  client: GithubClient,
  repo: Repo,
  labels: readonly string[],
): Promise<void> {
  await Promise.all(
    labels.map((label) =>
      client.get({
        path: `${pathOf(repo)}/labels/${pathPart(label)}`,
        what: `label "${label}" in ${nameOf(repo)}`,
        response: z.object({ name: z.string() }),
      }),
    ),
  );
}

/** GitHub leaves out somebody who can't be assigned, and doesn't say so. */
async function checkAssignees(
  client: GithubClient,
  repo: Repo,
  logins: readonly string[],
): Promise<void> {
  await Promise.all(
    logins.map(async (login) => {
      const path = `${pathOf(repo)}/assignees/${pathPart(login)}`;
      const isFound = await client.exists(path, `user ${login}`);
      if (!isFound) {
        throw refuse(`${login} can't be assigned in ${nameOf(repo)}.`);
      }
    }),
  );
}

export interface NewIssue {
  title: string;
  body?: string | undefined;
  labels: string[];
  assignees: string[];
}

export async function planIssue(
  client: GithubClient,
  repo: Repo,
  { title, body, labels, assignees }: NewIssue,
): Promise<Plan> {
  const { label } = await openRepo(client, repo);
  await checkLabels(client, repo, labels);
  await checkAssignees(client, repo, assignees);
  return {
    description: [
      `This opens an issue in ${label}: "${title}".`,
      ...(labels.length > 0 ? [`Labels: ${labels.join(", ")}.`] : []),
      ...(assignees.length > 0
        ? [`Assigned to ${assignees.join(", ")}, who GitHub tells about it.`]
        : []),
    ].join("\n"),
    apply: async () =>
      showItem(
        await client.change({
          method: "POST",
          path: `${pathOf(repo)}/issues`,
          what: `issues in ${nameOf(repo)}`,
          body: { title, body, labels, assignees },
          response: itemSchema,
        }),
      ),
  };
}

export interface IssueChanges {
  title?: string | undefined;
  body?: string | undefined;
  state?: "open" | "closed" | undefined;
  reason?: "completed" | "not_planned" | undefined;
}

export async function planIssueUpdate(
  client: GithubClient,
  ref: ItemRef,
  { title, body, state, reason }: IssueChanges,
): Promise<Plan> {
  const { item, label, path, what } = await openItem(client, ref, "issue");
  const changes = [
    ...compareNames("the title", [item.title], [title ?? item.title]),
    ...compareNames("the state", [item.state], [state ?? item.state]),
    ...(reason && reason !== item.state_reason
      ? [`the reason to ${reason.replace("_", " ")}`]
      : []),
    ...(body !== undefined && body !== (item.body ?? "") ? ["the text"] : []),
  ];
  if (changes.length === 0) throw refuse(`${what} is like that already.`);
  return {
    description: [
      `This changes ${changes.join(", ")} of ${label}.`,
      ...(changes.includes("the text")
        ? [`Its text now, which would be gone:\n${quote(item.body)}`]
        : []),
    ].join("\n"),
    apply: async () =>
      showItem(
        await client.change({
          method: "PATCH",
          path,
          what,
          body: { title, body, state, state_reason: reason },
          response: itemSchema,
        }),
      ),
  };
}

/** For both kinds. */
export async function planComment(
  client: GithubClient,
  ref: ItemRef,
  kind: Kind,
  body: string,
): Promise<Plan> {
  const { label, path, what } = await openItem(client, ref, kind);
  return {
    description: `This comments on ${label}. GitHub mails it to everyone who follows that, and to everyone it names with an @.`,
    async apply() {
      const { id, html_url } = await client.change({
        method: "POST",
        path: `${path}/comments`,
        what,
        body: { body },
        response: z.object({ id: z.int(), html_url: z.url() }),
      });
      return { id, url: html_url };
    },
  };
}

const without = (names: readonly string[], gone: readonly string[]) =>
  names.filter(
    (name) => !gone.some((each) => each.toLowerCase() === name.toLowerCase()),
  );

export async function planLabels(
  client: GithubClient,
  ref: ItemRef,
  add: readonly string[],
  remove: readonly string[],
): Promise<Plan> {
  const { item, kind, label, path, what } = await openItem(client, ref);
  await checkLabels(client, ref.repo, add);
  const extra = without(add, item.labels);
  const unknown = without(remove, item.labels);
  if (unknown.length > 0) {
    throw refuse(`${what} doesn't have the label ${unknown.join(", ")}.`);
  }
  const labels = [...without(item.labels, remove), ...extra];
  const changes = compareNames("the labels", item.labels, labels);
  if (changes.length === 0) throw refuse(`${what} has those labels already.`);
  return {
    description: [
      `This changes ${changes} of ${label}.`,
      ...(kind === "pull request" && extra.length > 0
        ? [
            "In some repos, a certain label merges a pull request or starts a build.",
          ]
        : []),
    ].join("\n"),
    async apply() {
      // One by one, so labels that somebody else adds meanwhile stay.
      if (extra.length > 0) {
        await client.change({
          method: "POST",
          path: `${path}/labels`,
          what,
          body: { labels: extra },
        });
      }
      for (const name of remove) {
        await client.change({
          method: "DELETE",
          path: `${path}/labels/${pathPart(name)}`,
          what,
        });
      }
      return { number: item.number, labels, url: item.html_url };
    },
  };
}

export async function planAssignees(
  client: GithubClient,
  ref: ItemRef,
  add: readonly string[],
  remove: readonly string[],
): Promise<Plan> {
  const { item, label, path, what } = await openItem(client, ref);
  await checkAssignees(client, ref.repo, add);
  const before = item.assignees.map(({ login }) => login);
  const after = [...without(before, remove), ...without(add, before)];
  const changes = compareNames("who is assigned", before, after);
  if (changes.length === 0)
    throw refuse(`${what} is assigned that way already.`);
  return {
    description: `This changes ${changes} on ${label}. GitHub tells whoever is new.`,
    async apply() {
      const send = (method: "POST" | "DELETE", assignees: readonly string[]) =>
        client.change({
          method,
          path: `${path}/assignees`,
          what,
          body: { assignees },
          response: itemSchema,
        });
      const added = add.length > 0 ? await send("POST", add) : undefined;
      const last = remove.length > 0 ? await send("DELETE", remove) : added;
      return showItem(last ?? item);
    },
  };
}
