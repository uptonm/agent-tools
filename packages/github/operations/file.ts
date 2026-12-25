import { createHash } from "node:crypto";
import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, pathOf, type Repo } from "../refs";
import { readUpTo } from "../text";

const fileSchema = z.object({
  type: z.string(),
  sha: z.string(),
  size: z.int(),
  /** Empty for a file over 1 MB. */
  content: z.string().default(""),
  encoding: z.string().default("none"),
});

/** GitHub answers with a list for a folder. */
export const foundSchema = z.union([
  fileSchema,
  z.array(
    z.object({
      name: z.string(),
      path: z.string(),
      type: z.string(),
      size: z.int(),
      /** Another one as soon as anything in it changes. */
      sha: z.string(),
    }),
  ),
]);

/** Undefined for bytes that aren't text, such as a picture's. */
export function asText(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    );
  } catch {
    return undefined;
  }
}

/** Not the text of a picture or a program, nor of what came without its content. */
export function readText({
  content,
  encoding,
  size,
}: Pick<z.output<typeof fileSchema>, "content" | "encoding" | "size">):
  | string
  | undefined {
  if (encoding !== "base64") return undefined;
  const bytes = Buffer.from(content, "base64");
  return bytes.length === size ? asText(bytes) : undefined;
}

/** GitHub's ID of a file with this text, as Git makes it. */
export function blobIdOf(text: string): string {
  const bytes = Buffer.from(text);
  return createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
}

/** The commit that a branch, a tag or the start of a commit's ID stands for. A name that isn't there fails here, and not as a missing file. */
export async function findSha(
  client: GithubClient,
  repo: Repo,
  ref: string | undefined,
): Promise<string> {
  const body = await client.getBody(
    `${pathOf(repo)}/commits/${pathPart(ref ?? "HEAD")}`,
    ref
      ? `branch, tag or commit ${ref} in ${nameOf(repo)}`
      : `commit in ${nameOf(repo)}`,
    "application/vnd.github.sha",
  );
  return (await readUpTo(body, 100)).text.trim();
}
