import { ToolError } from "@agent-tools/internal";
import type { GithubClient } from "../client";
import { contentsPath, nameOf, type Repo } from "../refs";
import { asText, findSha, foundSchema, readText } from "./file";

const MAX_BYTES = 10_000_000;
/** Of the lines that are shown. */
const MAX_TEXT = 100_000;

interface Lines {
  fromLine: number;
  lines: number;
}

/** Whole lines, as many as fit. */
function pickLines(text: string, { fromLine, lines }: Lines) {
  const all = text.split("\n");
  // What follows the last line break isn't a line.
  if (all.at(-1) === "") all.pop();
  const shown: string[] = [];
  let left = MAX_TEXT;
  for (const line of all.slice(fromLine - 1, fromLine - 1 + lines)) {
    // The first one always shows, even if it's all that fits.
    if (shown.length > 0 && line.length > left) break;
    shown.push(line.slice(0, MAX_TEXT));
    left -= line.length + 1;
  }
  const next = fromLine + shown.length;
  return {
    totalLines: all.length,
    fromLine,
    nextLine: next <= all.length ? next : null,
    text: shown.join("\n"),
  };
}

export async function getFile(
  client: GithubClient,
  repo: Repo,
  path: string,
  { ref, ...lines }: Lines & { ref?: string | undefined },
) {
  const commit = await findSha(client, repo, ref);
  const address = `${contentsPath(repo, path)}?ref=${commit}`;
  const what = `file ${path} in ${nameOf(repo)}${ref ? ` at ${ref}` : ""}`;
  const found = await client.get({
    path: address,
    what,
    response: foundSchema,
  });
  if (Array.isArray(found)) {
    throw new ToolError(
      "invalid_input",
      `${path} is a folder. github_list_files shows what's in it.`,
    );
  }
  const { type, size } = found;
  if (type !== "file") {
    throw new ToolError("invalid_input", `${path} is a ${type}, not a file.`);
  }
  if (size > MAX_BYTES) {
    throw new ToolError(
      "invalid_input",
      `${path} has ${size} bytes. Only files up to ${MAX_BYTES} bytes can be read.`,
    );
  }
  let text = readText(found);
  if (text === undefined && found.encoding === "none" && size > 0) {
    // GitHub sends a large file only by itself.
    const accept = "application/vnd.github.raw+json";
    const body = await client.getBody(address, what, accept);
    text = asText(new Uint8Array(await new Response(body).arrayBuffer()));
  }
  if (text === undefined) {
    throw new ToolError(
      "invalid_input",
      `${path} isn't text. It has ${size} bytes.`,
    );
  }
  return { path, commit, size, ...pickLines(text, lines) };
}
