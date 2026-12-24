import {
  type CliPlatform,
  cliPlatformSchema,
  ToolError,
} from "@agent-tools/internal";

/** Which of a release's files this machine needs. */
export function platform(): CliPlatform {
  const parsed = cliPlatformSchema.safeParse(
    `${process.platform}-${process.arch}`,
  );
  if (parsed.success) return parsed.data;
  throw new ToolError(
    "not_found",
    `There's no release for ${process.platform} on ${process.arch}.`,
  );
}
