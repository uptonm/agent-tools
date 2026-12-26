import type { ApiConfig } from "@agent-tools/internal/api";

export const source = await Bun.file(
  new URL("./small.yaml", import.meta.url),
).text();

export const config: ApiConfig = {
  url: "https://api.example.invalid/description.yaml",
  groups: [
    { name: "test/things", label: "Things", careful: "Changes test data" },
  ],
  group: () => "test/things",
  never: ({ path }) =>
    path === "/login"
      ? "sign-in"
      : path === "/lookup/token"
        ? "gives out a key"
        : undefined,
  ours: [{ method: "GET", path: "/ours", tools: ["test_get_ours"] }],
  readPosts: [
    { method: "POST", path: "/search/run", reason: "only looks up matches" },
    { method: "POST", path: "/lookup/{part}", reason: "only looks up a part" },
    { method: "POST", path: "/events/query", reason: "only looks up events" },
  ],
  headers: ["X-Api-Version"],
};
