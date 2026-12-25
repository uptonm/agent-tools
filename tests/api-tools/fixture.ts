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
  never: ({ path }) => (path === "/login" ? "sign-in" : undefined),
  ours: [{ method: "GET", path: "/ours", tools: ["test_get_ours"] }],
  readPosts: [
    { method: "POST", path: "/search/run", reason: "only looks up matches" },
  ],
};
