import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { SpecPullInput } from "../apps/mcp/db/spec-pulls";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";

let stack: Awaited<ReturnType<typeof startInProcess>>;
let app: Awaited<ReturnType<typeof load>>;
async function load() {
  return {
    ...(await import("../apps/mcp/db/suggestions")),
    ...(await import("../apps/mcp/db/spec-pulls")),
  };
}
beforeAll(async () => {
  stack = await startInProcess();
  app = await load();
}, 60000);
afterAll(() => stack.stop());

const draft: SpecPullInput = {
  repoId: 41,
  path: "docs/specs/routing.md",
  branch: "draft/topic",
  number: 29,
  baseSha: "a".repeat(40),
  headSha: "b".repeat(40),
  url: "https://github.com/example/fixture/pull/29",
};
const receipt = { reviewId: 27, url: `${draft.url}#pullrequestreview-27` };
const change = { after: "Some new text", section: "Routing", why: "Clarify" };
const text = {
  userId: OWNER,
  kind: "specs",
  place: "41/docs/specs/routing.md",
  change,
};

async function author() {
  const id = randomUUID();
  await stack.database.query(
    "insert into agents(id,user_id,client_id,name,returns_to,allowed_at) values($1,$2,$3,'Author','https://example.org',now())",
    [id, OWNER, randomUUID()],
  );
  return id;
}

async function propose(
  agentId = "",
  pull: SpecPullInput = draft,
  requestId: string = randomUUID(),
) {
  const source = { ...text, agentId: agentId || (await author()), pull };
  const choice = await app.joinRequest(source, () => requestId);
  if (!choice) throw new Error("Missing test choice");
  const batch = {
    userId: OWNER,
    requestId,
    suggestionId: choice.id,
    version: choice.id,
    headSha: pull.headSha,
    batchId: randomUUID(),
    digest: "comment digest",
  };
  return { source, choice, batch };
}

test("earlier deployments can still open ordinary suggestions but cannot directly save a linked draft", async () => {
  const { openValues } = await import("../apps/mcp/db/sealed-values");
  const request = randomUUID();
  const legacy = await app.joinRequest(
    { ...text, agentId: await author() },
    () => request,
  );
  if (!legacy) throw new Error("Missing original choice");
  const { choice } = await propose(await author(), draft, request);
  async function stored(id: string) {
    const {
      rows: [row],
    } = await stack.database.query(
      "select agent_id, text_digest, encrypted_change from suggestions where id=$1",
      [id],
    );
    const oldLabel = `${OWNER}/suggestion/${id}/${row.agent_id}/specs/${row.text_digest}/change`;
    return { oldLabel, sealed: row.encrypted_change as string };
  }
  const ordinary = await stored(legacy.id);
  expect(openValues(ordinary.oldLabel, ordinary.sealed)).toMatchObject({
    place: text.place,
    after: change.after,
  });
  const input = { userId: OWNER, kind: "specs", request };
  for (const retry of [false, true]) {
    const choices = await app.listRequest(input);
    const linked = choices.find((row) => row.id === choice.id);
    expect(
      choices.find((row) => row.id === legacy.id)?.hasPull,
    ).toBeUndefined();
    if (!linked?.hasPull) throw new Error("Draft missing its binding");
    if (retry) await app.noteSaving(linked, { place: text.place, change });
    const { oldLabel, sealed } = await stored(choice.id);
    expect(sealed.startsWith("spec-pull-v1:")).toBe(true);
    expect(() => openValues(oldLabel, sealed)).toThrow();
    expect(() =>
      openValues(oldLabel, sealed.slice("spec-pull-v1:".length)),
    ).toThrow();
  }
  expect(
    (await app.listRequest(input)).find((row) => row.id === choice.id)?.hasPull,
  ).toBe(true);
});

test("a linked choice differs from a legacy suggestion and the binding survives approval retries", async () => {
  const agentId = await author();
  const request = randomUUID();
  const legacy = await app.joinRequest({ ...text, agentId }, () => request);
  const { choice } = await propose(agentId, draft, request);
  expect(choice.id).not.toEqual(legacy?.id);
  expect((await propose(agentId, draft, request)).choice).toMatchObject({
    id: choice.id,
    isNew: false,
  });
  const second = await author();
  const other = await propose(
    second,
    { ...draft, number: 31, url: "https://github.com/example/fixture/pull/31" },
    request,
  );
  expect(await app.findSpecPull(OWNER, other.choice.id)).toMatchObject({
    agentId: second,
    requestId: request,
    number: 31,
  });
  expect(await app.findSpecPull("other", choice.id)).toBeUndefined();
  const input = { userId: OWNER, kind: "specs", request };
  const first = (await app.listRequest(input)).find((x) => x.id === choice.id);
  if (!first) throw new Error("missing");
  expect(first.hasPull).toBe(true);
  await app.noteSaving(first, { place: text.place, change });
  expect(
    (await app.listRequest(input)).find((x) => x.id === choice.id)?.hasPull,
  ).toBe(true);
  expect(await app.findSpecPull(OWNER, choice.id)).toMatchObject({
    agentId,
    requestId: request,
    status: "saving",
    headSha: draft.headSha,
  });
});

test("a mismatched file or worker rolls the choice back, only a verified active worker is captured", async () => {
  const agentId = await author();
  const runId = randomUUID();
  const request = randomUUID();
  const { addRun, findRun } = await import("../apps/mcp/db/queue");
  const { findAgent } = await import("../apps/mcp/db/agents");
  const { notifyAuthor } = await import(
    "../apps/mcp/app/(modules)/specs/review-feedback"
  );
  await addRun(OWNER, {
    id: runId,
    issueId: "fixture",
    task: "Test",
    plan: "test",
    attempt: 1,
    model: "fixture",
    text: "test",
    version: "fixture",
  });
  await stack.database.query(
    "update runs set state='works',agent_id=$2,worker_run='private-worker' where id=$1",
    [runId, agentId],
  );
  await expect(
    propose(await author(), { ...draft, runId }, request),
  ).rejects.toMatchObject({ code: "not_allowed" });
  await expect(
    propose(agentId, { ...draft, path: "docs/specs/other.md" }, request),
  ).rejects.toMatchObject({ code: "invalid_input" });
  expect(
    await app.listRequest({ userId: OWNER, kind: "specs", request }),
  ).toEqual([]);
  const { choice } = await propose(agentId, { ...draft, runId }, request);
  expect(await app.findSpecPull(OWNER, choice.id)).toMatchObject({
    agentId,
    runId,
    workerRun: "private-worker",
  });
  const pull = await app.findSpecPull(OWNER, choice.id);
  if (!pull) throw new Error("Missing binding");
  let dispatched = 0;
  const delivery: NonNullable<Parameters<typeof notifyAuthor>[2]> = {
    findRun,
    findAgent,
    isHeld: async () => false,
    steerWorker: async (run, message, key) => {
      expect(run.workerRun).toBe("private-worker");
      expect(message).toContain(receipt.url);
      expect(key).toEqual(`spec-review-${choice.id}-27`);
      dispatched++;
      return true;
    },
  };
  expect(
    await notifyAuthor({ ...pull, workerRun: "other" }, receipt, delivery),
  ).toBe(false);
  expect(
    await notifyAuthor({ ...pull, agentId: randomUUID() }, receipt, delivery),
  ).toBe(false);
  expect(
    await notifyAuthor(pull, { ...receipt, url: draft.url }, delivery),
  ).toBe(false);
  expect(
    await notifyAuthor(pull, receipt, {
      ...delivery,
      isHeld: async () => true,
    }),
  ).toBe(false);
  expect(dispatched).toBe(0);
  expect(await notifyAuthor(pull, receipt, delivery)).toBe(true);
  await stack.database.query("update runs set state='asks' where id=$1", [
    runId,
  ]);
  expect(await notifyAuthor(pull, receipt, delivery)).toBe(false);
  expect(dispatched).toBe(1);
  const result = await stack.database.query(
    "select * from spec_pulls where suggestion_id = $1",
    [choice.id],
  );
  for (const value of ["private-worker", draft.url, draft.path, draft.headSha])
    expect(JSON.stringify(result.rows)).not.toContain(value);
});

test("concurrent feedback posts once, records the link first and retries only the failed notification", async () => {
  const { batch, source } = await propose();
  let posted = 0;
  let notices = 0;
  const post = async () => {
    posted++;
    return receipt;
  };
  const first = await app.publishSpecReview(batch, post, async () => {
    throw new Error("delivery failed");
  });
  expect(first).toEqual({ ...receipt, notified: false });
  const pending = await app.findPendingSpecReview(OWNER, batch.suggestionId);
  expect(pending).toEqual({ ...batch, ...receipt });
  expect(
    await app.findPendingSpecReview("other", batch.suggestionId),
  ).toBeUndefined();
  const links = () =>
    app.listSpecReviews(OWNER, source.agentId, batch.suggestionId);
  expect(await links()).toEqual([receipt]);
  expect(
    await app.listSpecReviews(OWNER, await author(), batch.suggestionId),
  ).toEqual([]);
  const retry = () =>
    app.publishSpecReview(batch, post, async (pull, saved) => {
      expect(pull.agentId).toEqual(source.agentId);
      expect(saved).toEqual(receipt);
      notices++;
      return true;
    });
  const done = await Promise.all([retry(), retry(), retry()]);
  expect(done.every(({ notified }) => notified)).toBe(true);
  expect([posted, notices]).toEqual([1, 1]);
  expect(
    await app.findPendingSpecReview(OWNER, batch.suggestionId),
  ).toBeUndefined();
  expect((await app.findSpecPull(OWNER, batch.suggestionId))?.status).toBe(
    "waiting",
  );
  const result = await stack.database.query(
    "select * from spec_reviews where suggestion_id=$1",
    [batch.suggestionId],
  );
  for (const value of [batch.batchId, batch.digest, receipt.url, batch.headSha])
    expect(JSON.stringify(result.rows)).not.toContain(value);
});

test("reject stale revisions and mutated batches, roll back failed posts, serialize simultaneous clicks", async () => {
  const { batch } = await propose();
  const send = async () => true;
  let posted = 0;
  const post = async () => {
    posted++;
    return receipt;
  };
  for (const bad of [
    { headSha: draft.baseSha },
    { requestId: randomUUID() },
    { version: randomUUID() },
    { userId: "other" },
  ]) {
    await expect(
      app.publishSpecReview({ ...batch, ...bad }, post, send),
    ).rejects.toMatchObject({ code: "invalid_input" });
  }
  expect(posted).toBe(0);
  await expect(
    app.publishSpecReview(
      batch,
      async () => {
        throw new Error("GitHub unavailable");
      },
      send,
    ),
  ).rejects.toThrow("GitHub unavailable");
  expect(
    await app.findPendingSpecReview(OWNER, batch.suggestionId),
  ).toBeUndefined();
  const submit = () => app.publishSpecReview(batch, post, send);
  await Promise.all([submit(), submit()]);
  await expect(
    app.publishSpecReview({ ...batch, digest: "changed" }, post, send),
  ).rejects.toMatchObject({ code: "invalid_input" });
  await stack.database.query(
    "update suggestions set status='denied' where id=$1",
    [batch.suggestionId],
  );
  await expect(
    app.publishSpecReview({ ...batch, batchId: randomUUID() }, post, send),
  ).rejects.toMatchObject({ code: "invalid_input" });
  expect(posted).toBe(1);
});

test("legacy owner reads work before rollout", async () => {
  await app.requireSpecPullStorage();
  const id = randomUUID();
  await stack.database.query(
    "alter table spec_reviews rename to pending_reviews;alter table spec_pulls rename to pending_pulls",
  );
  try {
    await expect(app.requireSpecPullStorage()).rejects.toMatchObject({
      code: "not_allowed",
    });
    expect(await app.findSpecPull(OWNER, id)).toBeUndefined();
    expect(await app.findPendingSpecReview(OWNER, id)).toBeUndefined();
    expect(await app.listSpecReviews(OWNER, randomUUID(), id)).toEqual([]);
  } finally {
    await stack.database.query(
      "alter table pending_pulls rename to spec_pulls;alter table pending_reviews rename to spec_reviews",
    );
  }
});
