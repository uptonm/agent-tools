// Loads one entry of the built app, as Vercel does in a function of its own, and
// prints every value that code saw in CLERK_SECRET_KEY. Run by node, in apps/mcp.
const { createRequire } = require("node:module");
const { join } = require("node:path");

const seen = [];
process.env = new Proxy(
  { ...process.env },
  {
    get(env, name) {
      if (name === "CLERK_SECRET_KEY") seen.push(env[name] ?? null);
      return env[name];
    },
  },
);

const fromApp = createRequire(join(process.cwd(), "package.json"));
fromApp("next/dist/server/node-environment");

/** A page's layouts and the page itself each load when they're first needed. */
async function loadTree([, children, modules]) {
  for (const load of Object.values(modules)) {
    if (typeof load?.[0] === "function") await load[0]();
  }
  for (const child of Object.values(children)) await loadTree(child);
}

(async () => {
  const entry = await fromApp(`./.next/server/${process.argv[2]}`);
  await entry.routeModule?.ensureUserland?.();
  const tree = entry.routeModule?.userland?.loaderTree;
  if (tree) await loadTree(tree);
  console.log(JSON.stringify(seen));
  process.exit(0);
})();
