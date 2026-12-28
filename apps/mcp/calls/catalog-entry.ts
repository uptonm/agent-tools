import type { Tool } from "@agent-tools/internal";

/** A tool's description for the CLI, including the schema and file handling. */
export const catalogEntry = ({
  name,
  description,
  effect,
  returnsFile,
  inputSchema,
  access,
  githubCredential,
}: Tool) => ({
  name,
  description,
  effect,
  returnsFile,
  inputSchema,
  ...(access && { access }),
  ...(githubCredential && { githubCredential }),
});
