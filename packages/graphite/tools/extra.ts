import { defineTool, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import { act, gitChange, graphCli, initializeGraphite } from "../client";
import { branch, branchToRead } from "./inputs";
import { submitTargetArgs, withSubmitPreview } from "./submit-preview";

const empty = z.strictObject({});
const currentBranch = z.strictObject({ branch: branchToRead });
const target = z.strictObject({
  branch: branch.describe("An exact branch name."),
});
const steps = z.strictObject({ steps: z.int().positive().default(1) });
const paths = z.strictObject({
  path: z.string().min(1).describe("A pathspec in the current repository."),
});
const message = z.string().trim().min(1);
const setting = z.enum(["tips", "branch-date", "cursor-pr-links"]);
const sha = z
  .string()
  .regex(/^[a-f0-9]{7,40}$/i)
  .describe("The commit SHA.");
const positioned = (value: string | undefined) => (value ? [value] : []);

function read<Input extends z.ZodObject>(
  name: `graphite_${string}`,
  description: string,
  input: Input,
  args: (values: z.output<Input>) => string[],
  run = act,
): Tool {
  return defineTool({
    name,
    description,
    effect: "read",
    input,
    run: (values) => run(args(values)),
  });
}

function change<Input extends z.ZodObject>(
  name: `graphite_${string}`,
  description: string,
  careful: string | false,
  input: Input,
  args: (values: z.output<Input>) => string[],
  run = act,
): Tool {
  return defineTool({
    name,
    description,
    effect: "destructive",
    careful,
    input,
    action: () =>
      description.charAt(0).toLowerCase() + description.slice(1, -1),
    run: (values) => run(args(values), 120),
  });
}

export const graphiteExtraTools: readonly Tool[] = [
  read(
    "graphite_list_children",
    "Show the children of the current branch.",
    empty,
    () => ["children"],
  ),
  read(
    "graphite_show_parent",
    "Show the parent of the current branch.",
    empty,
    () => ["parent"],
  ),
  read(
    "graphite_show_trunk",
    "Show the current trunk or list all configured trunks.",
    z.strictObject({ all: z.boolean().default(false) }),
    ({ all }) => ["trunk", ...(all ? ["--all"] : [])],
  ),
  read(
    "graphite_show_log",
    "Show tracked stacks with optional worktree paths, or show all branch history with the long format.",
    z
      .strictObject({
        format: z.enum(["default", "short", "long"]).default("short"),
        scope: z
          .enum(["current", "tracked", "all-trunks", "all-branches"])
          .default("tracked"),
        steps: z.int().positive().optional(),
        reverse: z.boolean().default(false),
        showUntracked: z.boolean().default(false),
        classic: z.boolean().default(false),
      })
      .refine(
        ({ format, scope }) =>
          (format === "long") === (scope === "all-branches"),
        {
          message:
            "Graphite's long log shows all branches. Use all-branches with the long format, or choose a tracked scope with the default or short format.",
          path: ["scope"],
        },
      )
      .refine(({ format, scope, steps, reverse, showUntracked, classic }) => {
        const extra = steps !== undefined || reverse || showUntracked;
        if (classic) return format === "short" && scope === "tracked" && !extra;
        if (format === "long") return !extra;
        return steps === undefined || scope === "current";
      }, "Long and classic logs ignore extra options. A step limit requires current scope."),
    ({ format, scope, steps, reverse, showUntracked, classic }) => [
      "log",
      ...(format === "default" ? [] : [format]),
      ...{
        current: ["--stack"],
        tracked: [],
        "all-trunks": ["--all"],
        "all-branches": [],
      }[scope],
      ...(steps === undefined ? [] : [`--steps=${steps}`]),
      ...(reverse ? ["--reverse"] : []),
      ...(showUntracked ? ["--show-untracked"] : []),
      ...(classic ? ["--classic"] : []),
    ],
  ),
  read(
    "graphite_show_changes",
    "Show a branch's diff against its parent, its commit patches or a summary.",
    z.strictObject({
      branch: branchToRead,
      format: z.enum(["diff", "patch", "stat"]).default("diff"),
    }),
    ({ branch, format }) => ["info", ...positioned(branch), `--${format}`],
  ),
  read(
    "graphite_show_pr_body",
    "Show the pull request description for a branch.",
    currentBranch,
    ({ branch }) => ["info", ...positioned(branch), "--body"],
  ),
  read(
    "graphite_preview_absorb",
    "Show where staged changes would be absorbed downstack.",
    empty,
    () => ["absorb", "--dry-run"],
  ),
  read(
    "graphite_preview_merge",
    "Show which pull requests Graphite would merge.",
    empty,
    () => ["merge", "--dry-run"],
  ),

  change(
    "graphite_checkout_branch",
    "Switch to a named branch.",
    false,
    target,
    ({ branch }) => ["checkout", branch],
  ),
  change(
    "graphite_checkout_trunk",
    "Switch to the current trunk.",
    false,
    empty,
    () => ["checkout", "--trunk"],
  ),
  change(
    "graphite_go_to_bottom",
    "Switch to the branch nearest trunk in this stack.",
    false,
    empty,
    () => ["bottom"],
  ),
  change(
    "graphite_go_to_top",
    "Switch to the tip of this stack.",
    false,
    empty,
    () => ["top"],
  ),
  change(
    "graphite_go_down",
    "Switch toward trunk by the given number of steps.",
    false,
    steps,
    ({ steps }) => ["down", String(steps)],
  ),
  change(
    "graphite_go_up",
    "Switch toward the stack tip by the given number of steps.",
    false,
    steps.extend({
      toward: branch
        .optional()
        .describe("Resolve a fork by following the path toward this branch."),
    }),
    ({ steps, toward }) => [
      "up",
      String(steps),
      ...(toward ? [`--to=${toward}`] : []),
    ],
  ),

  change(
    "graphite_abort_operation",
    "Abort the Graphite operation paused at a rebase conflict.",
    "Discards conflict resolution",
    empty,
    () => ["abort"],
  ),
  change(
    "graphite_continue_operation",
    "Continue the paused Graphite operation after conflicts are resolved and staged.",
    "Rewrites local commits",
    empty,
    () => ["continue"],
  ),
  change(
    "graphite_undo_operation",
    "Undo the most recent Graphite change in this worktree.",
    "Reverts local changes",
    empty,
    () => ["undo"],
  ),
  change(
    "graphite_absorb_changes",
    "Apply staged changes to the relevant downstack commits and restack.",
    "Rewrites local commits",
    empty,
    () => ["absorb"],
  ),
  change(
    "graphite_delete_branch",
    "Delete a local branch and restack its children.",
    "Deletes a branch",
    target,
    ({ branch }) => ["delete", branch],
  ),
  change(
    "graphite_delete_branch_and_close_pr",
    "Delete a local branch, close its pull request and restack its children.",
    "Closes a pull request",
    target,
    ({ branch }) => ["delete", branch, "--close"],
  ),
  change(
    "graphite_fold_branch",
    "Combine the current branch with its parent and restack descendants.",
    "Rewrites local commits",
    empty.extend({ keepName: z.boolean().default(false) }),
    ({ keepName }) => ["fold", ...(keepName ? ["--keep"] : [])],
  ),
  change(
    "graphite_fold_stack",
    "Combine the stack into one branch.",
    "Rewrites local commits",
    empty,
    () => ["fold", "--stack"],
  ),
  change(
    "graphite_fold_branch_and_close_pr",
    "Combine the current branch with its parent and close the associated pull request.",
    "Closes a pull request",
    empty,
    () => ["fold", "--close"],
  ),
  change(
    "graphite_modify_branch",
    "Amend the current or a downstack branch with staged changes and restack.",
    "Rewrites local commits",
    z.strictObject({
      branch: branchToRead,
      message: message.optional(),
      newCommit: z.boolean().default(false),
    }),
    ({ branch, message, newCommit }) => [
      "modify",
      ...(branch ? [`--into=${branch}`] : []),
      ...(message ? [`--message=${message}`] : []),
      ...(newCommit ? ["--commit"] : []),
    ],
  ),
  change(
    "graphite_reset_commit_author",
    "Amend a branch with staged changes and set the commit author to the current Git user.",
    "Rewrites local commits",
    currentBranch,
    ({ branch }) => [
      "modify",
      "--reset-author",
      ...(branch ? [`--into=${branch}`] : []),
    ],
  ),
  change(
    "graphite_pop_branch",
    "Delete the current branch and leave its changes in the worktree.",
    "Deletes a branch",
    empty,
    () => ["pop"],
  ),
  change(
    "graphite_rename_branch",
    "Rename the current branch and detach its pull request association.",
    "Unlinks a pull request",
    target,
    ({ branch }) => ["rename", branch],
  ),
  change(
    "graphite_revert_commit",
    "Create a branch that reverts a trunk commit.",
    false,
    z.strictObject({ sha }),
    ({ sha }) => ["revert", sha],
  ),
  change(
    "graphite_split_branch_by_file",
    "Split the current branch by a file pathspec.",
    "Rewrites local commits",
    paths,
    ({ path }) => ["split", `--by-file=${path}`],
  ),
  change(
    "graphite_split_branch_by_paths",
    "Split changes matching multiple file pathspecs into one new parent branch.",
    "Rewrites local commits",
    z.strictObject({
      pathspecs: z
        .string()
        .refine((value) => {
          const parts = value.split(/\r?\n/);
          return (
            parts.length >= 2 &&
            parts.every((part) => part.length > 0 && !part.includes("\0"))
          );
        }, "Give at least two nonempty pathspecs, one per line.")
        .describe("One Git pathspec per line."),
    }),
    ({ pathspecs }) => [
      "split",
      ...pathspecs.split(/\r?\n/).map((path) => `--by-file=${path}`),
    ],
  ),
  change(
    "graphite_squash_branch",
    "Squash the current branch's commits and restack upstack branches.",
    "Rewrites local commits",
    z.strictObject({ message: message.optional() }),
    ({ message }) => ["squash", message ? `--message=${message}` : "--no-edit"],
  ),
  change(
    "graphite_freeze_branch",
    "Freeze a branch and its ancestors against local changes.",
    false,
    currentBranch,
    ({ branch }) => ["freeze", ...positioned(branch)],
  ),
  change(
    "graphite_unfreeze_branch",
    "Unfreeze a branch and its descendants so they can change locally.",
    false,
    currentBranch,
    ({ branch }) => ["unfreeze", ...positioned(branch)],
  ),
  change(
    "graphite_move_branch",
    "Rebase a branch onto a different parent and restack its descendants.",
    "Rewrites local commits",
    z.strictObject({
      onto: branch,
      source: branchToRead,
      only: z.boolean().default(false),
    }),
    ({ onto, source, only }) => [
      "move",
      `--onto=${onto}`,
      ...(source ? [`--source=${source}`] : []),
      ...(only ? ["--only"] : []),
    ],
  ),
  change(
    "graphite_unlink_pr",
    "Detach a branch from its pull request.",
    "Unlinks a pull request",
    currentBranch,
    ({ branch }) => ["unlink", ...positioned(branch)],
  ),
  change(
    "graphite_untrack_branch",
    "Stop tracking a branch and its descendants in Graphite.",
    "Removes branch tracking",
    currentBranch,
    ({ branch }) => ["untrack", ...positioned(branch)],
  ),
  change(
    "graphite_get_stack",
    "Fetch the stack for a branch or pull request and update local branches.",
    "Updates local branches",
    z.strictObject({
      ref: branch.describe("A branch name or pull request number."),
      remoteUpstack: z.boolean().default(false),
      checkout: z.boolean().default(false),
      downstack: z.boolean().default(false),
      unfrozen: z.boolean().default(false),
      skipRestack: z.boolean().default(false),
    }),
    ({ ref, remoteUpstack, checkout, downstack, unfrozen, skipRestack }) => [
      "get",
      ref,
      checkout ? "--checkout" : "--no-checkout",
      ...(remoteUpstack ? ["--remote-upstack"] : []),
      ...(downstack ? ["--downstack"] : []),
      ...(unfrozen ? ["--unfrozen"] : []),
      ...(skipRestack ? ["--no-restack"] : []),
    ],
  ),
  withSubmitPreview(
    change(
      "graphite_submit_downstack",
      "Push the selected branch and its ancestors and open or update their pull requests.",
      "Sends to other people",
      currentBranch.extend({
        draft: z.boolean().default(false),
        updateOnly: z.boolean().default(false),
        targetTrunk: branchToRead.describe(
          "The remote base. Defaults to the configured target of the stack's trunk.",
        ),
      }),
      ({ branch, draft, updateOnly, targetTrunk }) => [
        "submit",
        "--no-stack",
        "--no-ai",
        "--no-edit",
        ...(branch ? [`--branch=${branch}`] : []),
        ...(draft ? ["--draft"] : []),
        ...(updateOnly ? ["--update-only"] : []),
        ...submitTargetArgs(targetTrunk),
      ],
    ),
    "downstack",
  ),
  change(
    "graphite_restack_branches",
    "Rebase just one branch, its upstack, or its downstack onto their parents.",
    false,
    currentBranch.extend({ scope: z.enum(["only", "upstack", "downstack"]) }),
    ({ branch, scope }) => [
      "restack",
      `--${scope}`,
      ...(branch ? [`--branch=${branch}`] : []),
    ],
    (args) => act(args, 60),
  ),
  defineTool({
    name: "graphite_send_feedback",
    description: "Send a message to the Graphite team.",
    effect: "destructive",
    careful: "Sends to other people",
    privateInputs: ["message"],
    input: z.strictObject({ message: message.regex(/^[^-]/).max(4000) }),
    action: () => "send feedback to the Graphite team",
    run: ({ message }) => act(["feedback", message], 120),
  }),
  read(
    "graphite_show_changelog",
    "Show the installed Graphite CLI's changelog.",
    empty,
    () => ["changelog"],
    graphCli,
  ),
  read(
    "graphite_show_guide",
    "Read Graphite's guide to using the CLI.",
    empty,
    () => ["guide", "workflow"],
    graphCli,
  ),
  read(
    "graphite_get_setting",
    "Read a Graphite preference for tips, branch names or pull request links.",
    z.strictObject({ key: setting }),
    ({ key }) => ["config", "get", key],
    graphCli,
  ),
  read(
    "graphite_list_pr_templates",
    "List pull request templates in the current repository.",
    empty,
    () => ["config", "get", "pr-templates"],
  ),
  change(
    "graphite_set_setting",
    "Change a Graphite preference for tips, branch names or pull request links.",
    "Changes Graphite settings",
    z
      .strictObject({
        key: setting,
        value: z.enum(["true", "false", "auto", "never"]),
      })
      .refine(
        ({ key, value }) =>
          key === "cursor-pr-links"
            ? value === "auto" || value === "never"
            : value === "true" || value === "false",
        {
          message:
            "Use auto or never for cursor-pr-links, and true or false for the other settings.",
        },
      ),
    ({ key, value }) => ["config", "set", key, value],
    graphCli,
  ),
  change(
    "graphite_unset_setting",
    "Reset a Graphite preference for tips, branch names or pull request links.",
    "Changes Graphite settings",
    z.strictObject({ key: setting }),
    ({ key }) => ["config", "unset", key],
    graphCli,
  ),
  change(
    "graphite_add_legacy_aliases",
    "Add Graphite's legacy aliases to the current user's configuration.",
    "Changes Graphite aliases",
    empty,
    () => ["aliases", "--legacy"],
    graphCli,
  ),
  change(
    "graphite_reset_aliases",
    "Reset the current user's Graphite aliases.",
    "Replaces Graphite aliases",
    empty,
    () => ["aliases", "--reset"],
    graphCli,
  ),
  change(
    "graphite_open_dashboard",
    "Open the Graphite dashboard in the calling machine's browser.",
    "Opens a browser",
    empty,
    () => ["dash"],
    graphCli,
  ),
  change(
    "graphite_open_docs",
    "Open the Graphite documentation in the calling machine's browser.",
    "Opens a browser",
    empty,
    () => ["docs"],
    graphCli,
  ),
  change(
    "graphite_open_pr",
    "Open a branch or pull request in the calling machine's browser.",
    "Opens a browser",
    currentBranch.extend({ stack: z.boolean().default(false) }),
    ({ branch, stack }) => [
      "pr",
      ...positioned(branch),
      ...(stack ? ["--stack"] : []),
    ],
  ),
  change(
    "graphite_stage_file",
    "Stage a specified path in the current repository.",
    false,
    paths,
    ({ path }) => ["--literal-pathspecs", "add", "--", path],
    gitChange,
  ),
  change(
    "graphite_cherry_pick_commit",
    "Apply a Git commit to the current branch.",
    false,
    z.strictObject({ sha }),
    ({ sha }) => ["cherry-pick", sha],
    gitChange,
  ),
  change(
    "graphite_rebase_branch",
    "Rebase the current Git branch onto the specified branch.",
    "Rewrites local commits",
    target,
    ({ branch }) => ["rebase", branch],
    gitChange,
  ),
  change(
    "graphite_unstage_file",
    "Remove a specified path from the Git index while keeping the working copy.",
    false,
    paths,
    ({ path }) => ["--literal-pathspecs", "reset", "--", path],
    gitChange,
  ),
  change(
    "graphite_restore_file",
    "Replace a specified working copy path with its staged contents.",
    "Discards local changes",
    paths,
    ({ path }) => ["--literal-pathspecs", "restore", "--", path],
    gitChange,
  ),
  read(
    "graphite_get_cli_version",
    "Show which version of Graphite is installed.",
    empty,
    () => ["--version"],
    graphCli,
  ),
  read(
    "graphite_get_completion_script",
    "Show the completion script for Graphite in Bash, Zsh or Fish.",
    z.strictObject({ shell: z.enum(["bash", "zsh", "fish"]) }),
    ({ shell }) => [shell === "fish" ? "fish" : "completion"],
    graphCli,
  ),
  change(
    "graphite_add_trunk",
    "Configure another trunk branch in the current repository.",
    "Changes repository settings",
    target,
    ({ branch }) => ["trunk", `--add=${branch}`],
  ),
  change(
    "graphite_upgrade_cli",
    "Update the current machine's Graphite installation to the latest stable version.",
    "Changes installed software",
    empty,
    () => ["upgrade"],
    graphCli,
  ),
  defineTool({
    name: "graphite_initialize_repository",
    description: "Set the Graphite trunk for the current Git repository.",
    effect: "destructive",
    careful: "Changes repository settings",
    input: z.strictObject({ trunk: branch }),
    action: ({ trunk }) => `set the Graphite trunk to ${trunk}`,
    run: ({ trunk }) => initializeGraphite(trunk),
  }),
  defineTool({
    name: "graphite_reset_tracking",
    description:
      "Stop tracking all Graphite branches and select the trunk again.",
    effect: "destructive",
    careful: "Removes all branch tracking",
    input: z.strictObject({ trunk: branch }),
    action: ({ trunk }) =>
      `reset Graphite tracking and set the trunk to ${trunk}`,
    run: ({ trunk }) => initializeGraphite(trunk, true),
  }),
];
