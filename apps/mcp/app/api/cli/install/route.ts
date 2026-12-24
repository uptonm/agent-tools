import { cliDownloadAskSchema, cliDownloadSchema } from "@agent-tools/internal";
import { z } from "zod";
import { attempt } from "../../../../attempt";
import { cliDownload } from "../../../../cli-release";
import { spendInstallCode } from "../../../../db/install-codes";

const askSchema = cliDownloadAskSchema.extend({
  code: z.string().regex(/^[0-9a-f]{40}$/),
});

/** One line, which public/install.sh shows as it is. */
const refuse = (why: string, status: number) =>
  new Response(`${why}\n`, { status });

/**
 * Where a new machine downloads the CLI, in exchange for a code from the
 * Machines page. It gets nothing else for it. Answers in lines, for a script
 * without a JSON parser.
 */
export async function POST(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => new FormData());
  const ask = askSchema.safeParse(Object.fromEntries(form));
  // The same answer for a wrong code, so guessing tells nobody anything.
  if (!ask.success || !(await spendInstallCode(ask.data.code))) {
    return refuse(
      "This command was used already, or it's too old. Make a new one on the Machines page.",
      403,
    );
  }
  const result = await attempt(() => cliDownload(ask.data.platform));
  if (!result.ok) return refuse(result.error.message, 502);
  const { release, sha256, url } = cliDownloadSchema.parse(result.output);
  return new Response(`${release}\n${sha256}\n${url}`);
}
