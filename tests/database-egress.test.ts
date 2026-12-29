import { expect, spyOn, test } from "bun:test";
import { Client } from "pg";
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
    const { listCalls, connectorCalls } = await import(
      "../apps/mcp/db/activity"
    );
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
    const { queueJob } = await import("../apps/mcp/queue/look");
    const now = new Date();
    expect(await measure("queue due", 150, () => queueJob.due(now))).toEqual(
      now,
    );
    await app.database.query(
      "update runs set state='done', ended_at=now() where ended_at is null",
    );
    const quietQueries = spyOn(Client.prototype, "query");
    try {
      expect(
        await measure("quiet queue", 100, () => queueJob.due(now)),
      ).toBeNull();
      expect(quietQueries).toHaveBeenCalledTimes(1);
    } finally {
      quietQueries.mockRestore();
    }
    await app.database.query(`insert into machine_drains(user_id,environment,name,started_at)
      values ('synthetic','test','test',now())`);
    expect(await queueJob.due(now)).toEqual(now);
    for (const state of ["running", "unresolved", "waiting", "checkpoint"]) {
      await app.database.query("update machine_drains set report=$1", [
        { threads: [{ state }], unavailable: false },
      ]);
      expect(await queueJob.due(now)).toEqual(
        ["running", "unresolved"].includes(state) ? now : null,
      );
    }
    await app.database.query(
      "update runs set state='works', ended_at=null where attempt=1 and issue_id in ('1','2','3','4')",
    );
    await measure("pending", 20000, () => listPending(user, { limit: 20 }));
    await measure("specs metadata", 10000, () => listUnaccepted(user));
    await measure("connector entries", 20000, () => listEntries(user));
    const { sealValues } = await import("../apps/mcp/db/sealed-values");
    const { listAbout, sealText } = await import("../apps/mcp/db/repo-texts");
    const { openTexts } = await import("../apps/mcp/repo-texts/opened");
    const { listNotifications, startNotification, finishNotification } =
      await import("../apps/mcp/db/notifications");
    const { listSent } = await import("../apps/mcp/db/messages");
    const shelf = { userId: user, folder: "docs/specs" };
    // No provider calls after installing the synthetic copy.
    await app.database.query(`
      insert into connections(user_id,service,encrypted_values) values ('synthetic','github','unused');
      insert into connection_picks(user_id,service,item_id,name) values ('synthetic','github','1','example');
      insert into repo_folders(user_id,folder,repo_id,name,branch,is_archived)
        values ('synthetic','docs/specs',1,'example','main',false);
      insert into tasks(user_id,issue_id,version,plan,approved_at)
        select 'synthetic',i::text,repeat('v',64),'plan',now() from generate_series(1,100) i;
    `);
    for (let i = 0; i < 50; i++) {
      const path = `docs/specs/${i}.md`;
      const blob = String(i);
      await app.database.query(
        `insert into repo_texts(user_id,folder,repo_id,path,blob,approved_blob,encrypted_text,encrypted_about)
       values ('synthetic','docs/specs',1,$1,$2,$2,$3,$4)`,
        [
          path,
          blob,
          sealText(shelf, 1, blob, "x".repeat(12000)),
          sealValues(`${user}/repo-text-about/docs/specs/1/${path}`, {
            heading: "Test",
          }),
        ],
      );
      const id = crypto.randomUUID();
      await app.database.query(
        `insert into messages_to_owner(id,user_id,agent_id,kind,digest,status,encrypted_words)
       values ($1,'synthetic',$2,'test','digest','done',$3)`,
        [
          id,
          agent,
          sealValues(`${user}/message/${id}/${agent}/test/words`, {
            text: "y".repeat(500),
          }),
        ],
      );
      const key = { userId: user, id };
      await startNotification(key, "test", {
        title: "Example",
        text: "x".repeat(100),
        path: "/test",
      });
      await finishNotification(key, [], []);
    }
    const { listKnown, takeTurn, saveFolder } = await import(
      "../apps/mcp/db/repo-texts"
    );
    const turn = await takeTurn(shelf);
    if (!turn) throw new Error("No turn");
    await measure("compare files", 5000, () => listKnown(shelf, 1));
    await measure("one changed path", 22000, () =>
      saveFolder(
        turn,
        1,
        {
          branch: "main",
          pushedAt: null,
          tree: "tree",
          commit: "commit",
          problem: null,
        },
        {
          paths: ["docs/specs/1.md"],
          merge(copies) {
            expect(copies).toHaveLength(1);
            return copies;
          },
        },
      ),
    );
    const files = await measure("spec index", 15000, () => listAbout(shelf));
    expect(files).toHaveLength(50);
    await measure("cold specs", 900000, () =>
      openTexts(shelf, files, "approved"),
    );
    const warm = bytes;
    expect((await openTexts(shelf, files, "approved")).size).toBe(50);
    expect(bytes).toBe(warm);
    await measure("notifications list", 40000, () => listNotifications(user));
    await measure("sent messages", 60000, () =>
      listSent({ userId: user, agentId: agent }),
    );
    expect(
      (await measure("all approvals", 30000, () => queue.approvals(user))).size,
    ).toBe(100);
    expect(
      (await measure("one approval", 1500, () => queue.approvals(user, ["1"])))
        .size,
    ).toBe(1);
    const { findHomeBox, saveHomeBox } = await import(
      "../apps/mcp/db/home-box"
    );
    const { openHomeBox } = await import("../apps/mcp/home-box/request");
    const machineId = (
      await app.database.query(
        "insert into machines(user_id,name,system,token_hash) values ('synthetic','test','test','test') returning id",
      )
    ).rows[0].id;
    await saveHomeBox(user, {
      machineId,
      accessId: "test",
      accessSecret: "fake",
      accessExpiresOn: null,
      address: "https://example.invalid",
    });
    await app.database.query(`update home_boxes set health=json_build_object('observations',
      (select json_agg(json_build_object('at',1700000000000+i,'since',1700000000000,'online',true)) from generate_series(1,1000) i))`);
    const box = await measure("availability", 90000, () => findHomeBox(user));
    expect(box?.health?.observations).toHaveLength(1000);
    await measure("hosted lookup", 1500, () => openHomeBox(user));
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
    await app.database.query(
      "update activity set input=json_build_object('body',repeat('a',12000))",
    );
    await app.database.query(`
      insert into agents(user_id,client_id,name,returns_to,allowed_at,disconnected_at)
      select 'synthetic',i::text,'old','local',now(),now() from generate_series(1,20) i;
      insert into agent_profiles(agent_id,picture)
      select id,repeat('p',8000) from agents where disconnected_at is not null;
    `);
    const { connectorAgents } = await import("../apps/mcp/connectors/usage");
    const { listAgents, machineAgents } = await import("../apps/mcp/db/agents");
    const { listAgentProfiles } = await import("../apps/mcp/db/agent-profiles");
    await measure("all agents", 200000, () =>
      Promise.all([listAgents(user), listAgentProfiles(user)]),
    );
    const [connected, profiles] = await measure("connected", 12000, () =>
      connectorAgents(user),
    );
    expect(connected.map((row) => row.id)).toEqual([agent]);
    expect(profiles.size).toBe(1);
    expect(
      await measure("machines", 500, () => machineAgents(user)),
    ).toHaveLength(1);
    const recent = await measure("connector activity", 10000, () =>
      connectorCalls(user, ["test_"]),
    );
    expect(recent).toHaveLength(4);
    expect(recent[0]).not.toHaveProperty("input");
    expect(await connectorCalls("other", ["test_"])).toEqual([]);
  } finally {
    await app.stop();
  }
});
