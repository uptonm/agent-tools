import { cliDownloadAskSchema, cliDownloadSchema } from "@agent-tools/internal";
import { z } from "zod";
import { cliDownload } from "../../../../connect/cli-release";
import { isInstallCode, spendInstallCode } from "../../../../db/install-codes";
import { attempt } from "../../../../server/attempt";

const askSchema = cliDownloadAskSchema.extend({
  code: z.string().regex(/^[0-9a-f]{40}$/),
});

/** One line, which public/install.sh shows as it is. */
const refuse = (why: string, status: number) =>
  new Response(`${why}\n`, { status });

/** The same answer for a wrong code, so guessing tells nobody anything. */
const refuseCode = () =>
  refuse(
    "This command was used already, or it's too old. Make a new one on the Machines page.",
    403,
  );

/**
 * Where a new machine downloads the CLI, in exchange for a code from the
 * Machines page. It gets nothing else for it. Answers in lines, for a script
 * without a JSON parser.
 */
export async function POST(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => new FormData());
  const ask = askSchema.safeParse(Object.fromEntries(form));
  if (!ask.success) return refuseCode();
  const { code, platform } = ask.data;
  // Before GitHub is asked anything.
  if (!(await isInstallCode(code))) return refuseCode();
  const result = await attempt(() => cliDownload(platform));
  if (!result.ok) {
    return refuse(
      `${result.error.message} Nothing was installed, and this command still works: try it again soon.`,
      502,
    );
  }
  const { release, sha256, url } = cliDownloadSchema.parse(result.output);
  // Only now, so that a failed lookup doesn't use it up. Of several at once, one gets the address.
  if (!(await spendInstallCode(code))) return refuseCode();
  return new Response(`${release}\n${sha256}\n${url}`);
}
