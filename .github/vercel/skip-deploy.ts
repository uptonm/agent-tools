import { appendFile } from "node:fs/promises";

type ReadDeployment = (url: URL, init: RequestInit) => Promise<Response>;
type Environment = Record<string, string | undefined>;

// Resolve the production domain, so a failed deploy or a rollback cannot
// advance the comparison base. Only CI deploys carry this commit marker.
async function productionCommit(env: Environment, request: ReadDeployment) {
  const { VERCEL_ORG_ID, VERCEL_PRODUCTION_HOST, VERCEL_TOKEN } = env;
  if (!VERCEL_ORG_ID || !VERCEL_PRODUCTION_HOST || !VERCEL_TOKEN) return;
  const url = new URL(
    `/v13/deployments/${VERCEL_PRODUCTION_HOST}`,
    "https://api.vercel.com",
  );
  url.searchParams.set("teamId", VERCEL_ORG_ID);
  const response = await request(url, {
    headers: { Authorization: `Bearer ${VERCEL_TOKEN}` },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return;
  const deployment = await response.json();
  if (
    deployment?.name === "agent-tools" &&
    deployment.target === "production" &&
    deployment.readyState === "READY"
  ) {
    return deployment.meta?.agentToolsCommit;
  }
}

const commit = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{40}$/.test(value);

export async function canSkipProduction(
  env: Environment,
  cwd: string,
  request: ReadDeployment = fetch,
): Promise<boolean> {
  try {
    const head = env.GITHUB_SHA;
    const base = await productionCommit(env, request);
    if (!commit(base) || !commit(head)) return false;

    const git = (...args: string[]) =>
      Bun.spawnSync(["git", ...args], { cwd, stderr: "ignore" }).exitCode === 0;
    if (!git("merge-base", "--is-ancestor", base, head)) return false;

    const unchanged = (...paths: string[]) =>
      git(
        "diff",
        "--quiet",
        "--no-ext-diff",
        "--no-textconv",
        base,
        head,
        "--",
        ...paths,
      );

    // tests/package.json belongs to the workspace install even though test
    // code and fixtures sit outside the app and CLI builds.
    return (
      unchanged("tests/package.json") &&
      unchanged(
        ".",
        ":(top,exclude,glob)docs/**",
        ":(top,exclude,glob)*.md",
        ":(top,exclude,glob)tests/**",
      )
    );
  } catch {
    // A failed lookup or Git comparison must never prevent a deploy.
    return false;
  }
}

if (import.meta.main) {
  // biome-ignore lint/plugin: The GitHub runner supplies the deploy job's OIDC token and output path.
  const env = process.env;
  const skip = await canSkipProduction(env, process.cwd());
  console.log(
    skip
      ? "Skipping Vercel: only documentation or test files changed since the production deployment."
      : "Deploying to Vercel: production inputs changed or the deployed commit could not be verified.",
  );
  if (skip) {
    await appendFile(env.GITHUB_OUTPUT ?? "", "skip=true\n");
  }
}
