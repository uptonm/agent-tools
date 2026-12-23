/**
 * Stands in for Linear: importing this answers api.linear.app from memory.
 * Preload it to run the real CLI or the real server without a Linear key.
 */
export const FAKE_KEY = "fake-linear-key";

const issues = [
  ["ENG-12", "Ship the first slice", "In Progress", "High"],
  ["ENG-15", "Add Clerk sign-in", "Todo", "Medium"],
  ["ENG-18", "Publish CLI binaries", "Backlog", "Low"],
].map(([identifier, title, state, priorityLabel]) => ({
  identifier,
  title,
  url: `https://linear.app/example/issue/${identifier}`,
  priorityLabel,
  dueDate: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
  state: { name: state },
}));

const realFetch = globalThis.fetch;

async function fakeFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  if (new URL(request.url).host !== "api.linear.app") {
    return realFetch(input, init);
  }
  if (request.headers.get("authorization") !== FAKE_KEY) {
    return Response.json({ errors: [{ message: "bad key" }] }, { status: 401 });
  }
  const { variables } = await request.json();
  return Response.json({
    data: {
      viewer: {
        assignedIssues: {
          nodes: issues.slice(0, variables.limit),
          pageInfo: { hasNextPage: variables.limit < issues.length },
        },
      },
    },
  });
}

globalThis.fetch = Object.assign(fakeFetch, realFetch);
