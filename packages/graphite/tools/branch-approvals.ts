import { type Tool, ToolError } from "@agent-tools/internal";
import { act, git } from "../client";
import {
  branchAt,
  branchRevisions,
  checkedPreview,
  checkoutRevision,
} from "../operations/branch-revisions";
import { pullRequestLine } from "../operations/get-branch";
import {
  insertionPoint,
  listBranches,
  pickBranch,
} from "../operations/list-branches";
import { navigationPath } from "../operations/navigation";
import {
  destinationLines,
  repositoryConfig,
  repositoryDestination,
  repositoryIdentity,
} from "../operations/repository-destination";
import { workingCopy } from "../operations/working-copy";
import { branch as branchInput, navigationSteps } from "./inputs";

type Target = "branch" | "onto" | "source" | "parent" | "trunk";
type Change = {
  targets?: readonly Target[];
  all?: true;
  worktree?: true;
  workingCopy?: "tracked" | "with-untracked";
  pr?: true;
  remote?: true;
  insert?: true;
  restack?: true;
  cleanup?: true;
  navigation?: "up" | "down";
  toEnd?: true;
};

const worktree = { worktree: true } as const;
const repository = { all: true, worktree: true } as const;
const branch = { targets: ["branch"] } as const;
const branchAndPr = { ...branch, pr: true } as const;

// A change can rebase other branches in the connected part of its stack.
const changes: Readonly<Record<string, Change>> = {
  graphite_checkout_branch: { ...worktree, ...branch },
  graphite_checkout_trunk: worktree,
  graphite_go_to_bottom: { ...worktree, navigation: "down", toEnd: true },
  graphite_go_to_top: { ...worktree, navigation: "up", toEnd: true },
  graphite_go_down: { ...worktree, navigation: "down" },
  graphite_go_up: { ...worktree, navigation: "up" },
  graphite_abort_operation: repository,
  graphite_continue_operation: repository,
  graphite_undo_operation: repository,
  graphite_absorb_changes: worktree,
  graphite_delete_branch: { ...worktree, ...branch },
  graphite_delete_branch_and_close_pr: { ...worktree, ...branchAndPr },
  graphite_fold_branch: worktree,
  graphite_fold_stack: worktree,
  graphite_fold_branch_and_close_pr: { ...worktree, pr: true },
  graphite_modify_branch: { ...worktree, ...branch },
  graphite_reset_commit_author: { ...worktree, ...branch },
  graphite_pop_branch: worktree,
  graphite_rename_branch: { pr: true },
  graphite_revert_commit: worktree,
  graphite_split_branch_by_file: worktree,
  graphite_split_branch_by_paths: worktree,
  graphite_squash_branch: worktree,
  graphite_freeze_branch: branch,
  graphite_unfreeze_branch: branch,
  graphite_move_branch: { ...worktree, targets: ["onto", "source"] },
  graphite_unlink_pr: branchAndPr,
  graphite_untrack_branch: branch,
  graphite_get_stack: { ...repository, remote: true },
  graphite_get_stack_and_clean_up: { ...repository, pr: true, cleanup: true },
  graphite_restack_branches: { ...worktree, ...branch, restack: true },
  graphite_stage_file: { ...worktree, workingCopy: "with-untracked" },
  graphite_cherry_pick_commit: worktree,
  graphite_rebase_branch: { ...branch, ...worktree },
  graphite_unstage_file: { ...worktree, workingCopy: "tracked" },
  graphite_restore_file: { ...worktree, workingCopy: "tracked" },
  graphite_add_trunk: branch,
  graphite_reset_tracking: repository,
  graphite_create_branch_on: { targets: ["onto"], ...worktree },
  graphite_insert_branch: { ...worktree, insert: true },
  graphite_sync_all_trunks: { ...repository, remote: true },
  graphite_sync_without_restack: { ...repository, remote: true },
  graphite_sync_and_clean_up: { ...repository, pr: true, cleanup: true },
  // Standalone tools bypass the Ask flow, so their previews are never run.
  graphite_create_branch: worktree,
  graphite_track_branch: { targets: ["branch", "parent"] },
  graphite_restack_stack: { ...worktree, ...branch },
  graphite_sync_stack: repository,
  graphite_submit_stack: { pr: true },
  graphite_merge_stack: { pr: true },
};

/** Graphite writes that cannot change a branch because of the current checkout. */
export const branchIndependentWrites: Readonly<Record<string, string>> = {
  graphite_send_feedback: "Sends the supplied feedback.",
  graphite_set_setting: "Sets a named CLI preference.",
  graphite_unset_setting: "Clears a named CLI preference.",
  graphite_add_legacy_aliases: "Updates CLI aliases.",
  graphite_reset_aliases: "Resets CLI aliases.",
  graphite_open_dashboard: "Opens a browser.",
  graphite_open_docs: "Opens a browser.",
  graphite_open_pr: "Opens a browser.",
  graphite_upgrade_cli: "Updates the CLI installation.",
  graphite_initialize_repository:
    "Selects an explicitly named trunk in an uninitialized repository.",
};

async function trackedBranches() {
  try {
    return await listBranches();
  } catch (error) {
    if (!(error instanceof ToolError && error.code === "not_found"))
      throw error;
    return {
      current: (await git(["branch", "--show-current"])) || null,
      branches: [],
    };
  }
}

async function readBranchPlan(input: Record<string, unknown>, change: Change) {
  const identity =
    change.pr || change.remote ? await repositoryIdentity() : undefined;
  const { current, branches } = await trackedBranches();
  const insert = change.insert
    ? insertionPoint({ current, branches })
    : undefined;
  const byName = new Map(branches.map((entry) => [entry.name, entry]));
  const targets = (change.targets ?? [])
    .map((key) => input[key])
    .filter((name): name is string => typeof name === "string");
  const path = change.navigation
    ? navigationPath(
        { current, branches },
        change.navigation,
        change.toEnd ? Infinity : navigationSteps.parse(input.steps),
        typeof input.toward === "string" ? input.toward : undefined,
      )
    : undefined;
  const names = new Set(path ?? targets);
  if (insert) names.add(insert.child);
  // Upstack restack may explicitly start at trunk, affecting every stack based on it.
  const upstackRoot =
    change.restack && input.scope === "upstack"
      ? pickBranch(targets[0], current)
      : undefined;
  if (upstackRoot) names.add(upstackRoot);
  if (change.all) for (const { name } of branches) names.add(name);
  if (current) names.add(current);
  // Include ancestry plus any descendants that can be restacked. Stop at a
  // trunk instead of following every other stack based on that trunk.
  for (const name of names) {
    const parent = byName.get(name)?.parent;
    if (parent) names.add(parent);
    if (name === upstackRoot || !byName.get(name)?.isTrunk) {
      for (const child of branches)
        if (child.parent === name) names.add(child.name);
    }
  }
  return {
    current,
    identity,
    insert,
    path,
    affected: [...names].sort().map((name) => {
      const entry = byName.get(name);
      return {
        name,
        parent: entry?.parent,
        isTrunk: entry?.isTrunk,
        showPr:
          entry &&
          !entry.isTrunk &&
          (change.pr || name === current || targets.includes(name)),
      };
    }),
  };
}

async function branchPreview(input: Record<string, unknown>, change: Change) {
  const file =
    change.workingCopy && typeof input.path === "string"
      ? {
          name: input.path,
          includeUntracked: change.workingCopy === "with-untracked",
        }
      : undefined;
  const { plan, preview } = await checkedPreview(
    () => readBranchPlan(input, change),
    async ({ current, identity, insert, path, affected }) => {
      const withPullRequests = [];
      for (const entry of affected) {
        withPullRequests.push({
          ...entry,
          pullRequest: entry.showPr
            ? await pullRequestLine(entry.name)
            : undefined,
        });
      }
      const files = change.worktree ? await workingCopy(file) : [];
      const destination = identity
        ? await repositoryDestination(identity, await repositoryConfig())
        : undefined;
      const refs = await branchRevisions();
      const head = await checkoutRevision(current, refs);
      const tracked = new Set(affected.map(({ name }) => name));
      const untracked = change.all
        ? [...refs.keys()]
            .filter((name) => !tracked.has(name))
            .sort()
            .map((name) => branchAt(refs, name))
        : [];
      return {
        current,
        head,
        destination,
        files,
        insert: insert && { ...insert, revision: branchAt(refs, insert.child) },
        target: path && branchInput.parse(path.at(-1)),
        route: path?.map((name) => branchAt(refs, name)),
        affected: withPullRequests.map((entry) => ({
          ...entry,
          revision: branchAt(refs, entry.name),
        })),
        untracked,
      };
    },
    ({
      current,
      head,
      insert,
      route,
      affected,
      untracked,
      destination,
      files,
    }) => {
      const lines = [`Checked out: ${current ?? "(detached HEAD)"} @ ${head}`];
      if (destination) lines.push(...destinationLines(destination));
      if (change.cleanup)
        lines.push(
          "Graphite checks pull request status on the remote and deletes eligible local branches for merged or closed pull requests.",
        );
      if (insert)
        lines.push(
          `Insert before: ${insert.revision} (child of ${insert.parent})`,
        );
      if (route) {
        lines.push(`Checkout destination: ${route.at(-1)}`);
        if (route.length === 1 && !change.toEnd) {
          lines.push(
            change.navigation === "up"
              ? "There is no child branch to switch to."
              : "There is no parent branch to switch to.",
          );
        }
        lines.push(
          "Checkout path:",
          ...route.map((revision) => `  ${revision}`),
        );
      }
      for (const { revision, parent, pullRequest } of affected) {
        lines.push(`${revision}${parent ? ` (parent: ${parent})` : ""}`);
        if (pullRequest) lines.push(`  ${pullRequest}`);
      }
      lines.push(...untracked, ...files);
      return lines.join("\n");
    },
  );
  return { preview, target: plan.target, current: plan.current };
}

export function withBranchApproval(
  tool: Tool,
  execute?: (input: Record<string, unknown>) => Promise<unknown>,
): Tool {
  const change = changes[tool.name];
  if (!change || tool.localChangePreview) return tool;
  return {
    ...tool,
    async localChangePreview(raw) {
      tool.check(raw);
      const input = tool.clean(raw);
      const { preview, target, current } = await branchPreview(input, change);
      if (!target)
        return { input, preview, execute: execute && (() => execute(input)) };
      return {
        input,
        preview,
        async execute() {
          if (target !== current) return act(["checkout", target]);
          if (change.toEnd) return { output: `Already checked out ${target}.` };
          throw new ToolError(
            "upstream",
            change.navigation === "up"
              ? "Graphite has no child branch to switch to."
              : "Graphite has no parent branch to switch to.",
          );
        },
      };
    },
  };
}
