import { expect, test } from "bun:test";
import { startInProcess } from "./app-in-process";

test("live checks, queue reads and repeated agent pictures have bounded database replies", async () => {
  const app = await startInProcess();
  try {
    const { db } = await import("../apps/mcp/db/client");
    const queue = await import("../apps/mcp/db/queue");
    const { visibleVersion } = await import(
      "../apps/mcp/app/(modules)/version"
    );
    const { countWaiting } = await import("../apps/mcp/inbox/count");
    const { readPause } = await import("../apps/mcp/db/pause");
    const { listCalls } = await import("../apps/mcp/db/activity");
    const { listEnded } = await import("../apps/mcp/db/approvals");
    const user = "synthetic";
    await app.database.query(`
      insert into queue_settings(user_id,workers,models,projects,dispatch_order)
      values ('synthetic',4,'[]','[]','["a"]');
      insert into runs(id,user_id,issue_id,task,plan,attempt,model,state,encrypted_text,encrypted_report,version,ended_at)
      select gen_random_uuid(),'synthetic',i::text,'TEST-'||i,'plan',1,'model',
        case when i<=4 then 'works' else 'done' end,
        repeat('x',12000),repeat('r',4000),'v',
        case when i>4 then now() - interval '1 hour' end from generate_series(1,100) i;
      insert into agents(user_id,client_id,name,returns_to) values ('synthetic','one','one','local');
      insert into agent_profiles(agent_id,picture) select id,repeat('p',8000) from agents;
      insert into activity(user_id,agent_id,tool,duration_ms)
        select user_id,id,'test_read',10 from agents cross join generate_series(1,100);
      insert into approvals(id,user_id,agent_id,service,tool,digest,connection,status)
        select gen_random_uuid(),user_id,id,'test','test_read','d','c','denied' from agents cross join generate_series(1,100);
    `);
    // Count only server-to-client PostgreSQL protocol bytes, including field
    // descriptions and command completion. Never inspect the contents.
    let bytes = 0;
    const pool = db().$client;
    pool.on("connect", (client) => {
      const { stream } = (
        client as unknown as { connection: { stream: NodeJS.ReadableStream } }
      ).connection;
      stream.on("data", (chunk: Buffer) => {
        bytes += chunk.length;
      });
    });
    async function measure<T>(
      name: string,
      budget: number,
      read: () => PromiseLike<T>,
    ) {
      const start = bytes;
      const result = await read();
      const size = bytes - start;
      console.log(name, size);
      expect(size).toBeGreaterThan(0);
      expect(size).toBeLessThan(budget);
      return result;
    }
    const { listPending } = await import("../apps/mcp/inbox/for-agents");
    const { findAgent } = await import("../apps/mcp/db/agents");
    const { listEntries } = await import("../apps/mcp/connectors/entries");
    const { listUnaccepted } = await import(
      "../apps/mcp/repo-texts/unaccepted"
    );
    const agent = (
      await app.database.query(
        "update agents set allowed_at=now() returning id",
      )
    ).rows[0].id;
    await measure("agent", 10000, () => findAgent(user, agent));
    await measure("pending", 20000, () => listPending(user, { limit: 20 }));
    await measure("specs metadata", 10000, () => listUnaccepted(user));
    await measure("connector entries", 20000, () => listEntries(user));
    const since = new Date(0);
    await measure("full", 2000000, () =>
      db().$client.query("select * from runs where user_id=$1", [user]),
    );
    expect(
      await measure("plan", 20000, () => queue.planRuns(user, since)),
    ).toHaveLength(100);
    expect(
      await measure("dispatch", 1500, () => queue.dispatchRuns(user)),
    ).toHaveLength(4);
    expect(
      await measure("settling", 3000, () => queue.listRuns(user, since, true)),
    ).toEqual([]);
    expect(await queue.finishedSince(user, since)).toBe(true);
    expect(await queue.finishedSince("other", since)).toBe(false);
    for (const page of [
      "activity",
      "agents",
      "approvals",
      "connectors",
      "home-connection",
      "machines",
      "notifications",
      "specs",
      "tasks",
      "usage",
    ] as const) {
      await measure(page, 600, async () => {
        const waiting = await countWaiting(user);
        const version = await visibleVersion(user, page);
        const paused = (await readPause(user)) !== undefined;
        expect(version).toHaveLength(32);
        expect(
          Buffer.byteLength(
            JSON.stringify({ waiting, version, paused, checkedAt: Date.now() }),
          ),
        ).toBeLessThan(128);
      });
    }
    const version = () => visibleVersion(user, "tasks");
    const before = await version();
    const at = new Date("2026-01-01T00:01Z");
    await queue.recordSkips(user, ["a"], { a: "machine" }, at);
    const after = await version();
    expect(after).not.toBe(before);
    await queue.recordSkips(
      user,
      ["a"],
      { a: "machine" },
      new Date(at.getTime() + 1000),
    );
    expect(await version()).toBe(after);
    expect(
      (
        await app.database.query("select at from queue_pressure")
      ).rows[0].at.getTime(),
    ).toBe(at.getTime() + 1000);
    const calls = await measure("calls", 40000, () => listCalls(user));
    const history = await measure("history", 50000, () => listEnded(user));
    for (const rows of [calls, history]) {
      expect(rows).toHaveLength(100);
      expect(rows.every((row) => row.agentPicture?.length === 8000)).toBe(true);
    }
  } finally {
    await app.stop();
  }
});
