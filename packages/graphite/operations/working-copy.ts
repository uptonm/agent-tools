import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readlink, realpath } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { ToolError } from "@agent-tools/internal";
import { git } from "../client";

async function regularFile(path: string) {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile())
      throw new ToolError("invalid_input", "A working-copy file changed type.");
    const hash = createHash("sha256");
    for await (const chunk of file.createReadStream({ autoClose: false }))
      hash.update(chunk);
    return `file ${stat.mode.toString(8)} sha256:${hash.digest("hex")}`;
  } finally {
    await file.close();
  }
}

async function describePath(root: string, name: string) {
  const path = join(root, name);
  const parent = await realpath(dirname(path)).catch((error) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  });
  if (parent === null) return "missing";
  const location = relative(root, parent);
  if (location === ".." || location.startsWith("../")) {
    throw new ToolError("invalid_input", "A path leads outside this worktree.");
  }
  const stat = await lstat(path).catch((error) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  });
  if (!stat) return "missing";
  if (stat.isFile()) return regularFile(path);
  if (stat.isSymbolicLink()) {
    const digest = createHash("sha256")
      .update(await readlink(path, { encoding: "buffer" }))
      .digest("hex");
    return `symlink sha256:${digest}`;
  }
  if (stat.isDirectory()) {
    if ((await git(["-C", path, "rev-parse", "--show-prefix"])) !== "")
      return "directory";
    // The containing repository stages a gitlink, which identifies the submodule's commit.
    return `submodule @ ${await git(["-C", path, "rev-parse", "--verify", "HEAD"])}`;
  }
  throw new ToolError(
    "invalid_input",
    "Git found a working-copy path that cannot be identified.",
  );
}

async function withoutFilters() {
  const names = await git(["config", "--name-only", "--list", "-z"], {
    trim: false,
  });
  return [
    "--no-optional-locks",
    "-c",
    "core.fsmonitor=false",
    ...names.split("\0").flatMap((name) => {
      if (/^filter\..+\.(clean|process)$/.test(name)) return ["-c", `${name}=`];
      if (/^filter\..+\.required$/.test(name)) return ["-c", `${name}=false`];
      return [];
    }),
  ];
}

/** Hash paths without opening symlink targets, invoking filters or writing Git objects. */
export async function workingCopy(path?: {
  name: string;
  includeUntracked: boolean;
}) {
  const options = await withoutFilters();
  const literal = path ? ["--literal-pathspecs"] : [];
  const selection = path ? ["--", path.name] : [];
  const [root, status, staged, listing] = await Promise.all([
    git(["rev-parse", "--show-toplevel"], { trim: false }).then((output) =>
      realpath(output.replace(/\n$/, "")),
    ),
    git(
      [
        ...options,
        ...literal,
        "status",
        "--porcelain=v1",
        "-z",
        "--no-renames",
        "--ignore-submodules=dirty",
        path?.includeUntracked === false
          ? "--untracked-files=no"
          : "--untracked-files=all",
        ...selection,
      ],
      { trim: false },
    ),
    git(
      [
        ...options,
        ...literal,
        "diff",
        "--cached",
        "--raw",
        "--no-abbrev",
        "--no-ext-diff",
        "--no-textconv",
        "-z",
        ...selection,
      ],
      { trim: false },
    ),
    path &&
      git(
        [
          ...options,
          ...literal,
          "ls-files",
          "-z",
          "--full-name",
          "--cached",
          ...(path.includeUntracked ? ["--others", "--exclude-standard"] : []),
          ...selection,
        ],
        { trim: false },
      ),
  ]);
  const changed = status
    .split("\0")
    .filter(Boolean)
    .map((entry) => entry.slice(3));
  const names = [
    ...new Set(
      listing === undefined ? changed : listing.split("\0").filter(Boolean),
    ),
  ].sort();
  const hash = createHash("sha256").update(JSON.stringify([status, staged]));
  const shown = [];
  for (const name of names) {
    const description = await describePath(root, name);
    hash.update(JSON.stringify([name, description]));
    if (names.length <= 12 && name.length <= 240)
      shown.push(`  ${JSON.stringify(name)}: ${description}`);
  }
  return [
    `Working copy and index: ${names.length} paths, sha256:${hash.digest("hex")}`,
    ...shown,
  ];
}
