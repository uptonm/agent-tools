import { afterAll, expect, spyOn, test } from "bun:test";
import { type HomeBoxAsk, openRequest, sealReply } from "@agent-tools/internal";
import { ask } from "../apps/mcp/home-box/send";

// How long the hosted app waits for the machine at home, on a stand-in for the
// tunnel and the machine. tests/home-box.test.ts has the real ones.

const TOKEN = "ahb_test";
const read = {
  kind: "call",
  userId: "user_owner",
  service: "assistant",
  saved: {},
  tool: "assistant_get_config",
  effect: "read",
  input: {},
} as const;
/** Without a confirmation, the machine only says what would change. */
const preview = { ...read, effect: "destructive" } as const;
const change = { ...preview, input: { confirm: true } } as const;

const silence = () => new Promise<Response>(() => {});
const badGateway = async () => new Response("Bad gateway", { status: 502 });
const noTunnel = async () => new Response("error code: 1033", { status: 530 });
const after = (seconds: number) => async () => {
  await Bun.sleep(seconds * 1000);
  return undefined;
};

const servers: { stop(now: boolean): Promise<void> }[] = [];
afterAll(async () => {
  for (const server of servers) await server.stop(true);
});

/** `hello` is asked with how many hellos came before. Undefined means that the machine answers it. */
function startBox(how: {
  call(): Promise<Response | undefined>;
  hello(before: number): Promise<Response | undefined>;
}) {
  const seen = { calls: 0, hellos: 0, finished: 0 };
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 60,
    async fetch(request) {
      const opened = openRequest(TOKEN, await request.text());
      if (!opened) throw new Error("It isn't sealed with our token.");
      const isHello = opened.ask.kind === "hello";
      if (!isHello) seen.calls++;
      const answer = await (isHello ? how.hello(seen.hellos++) : how.call());
      if (answer) return answer;
      if (!isHello) seen.finished++;
      const result = { ok: true, output: isHello ? "hello" : "done" } as const;
      const reply = { code: "test", known: true, result };
      return new Response(sealReply(TOKEN, opened.id, reply));
    },
  });
  servers.push(server);
  const box = {
    address: server.url.origin,
    accessId: "id",
    accessSecret: "secret",
    token: TOKEN,
  };
  async function send(request: HomeBoxAsk) {
    const startedAt = performance.now();
    const sent = await ask(box, request);
    const seconds = (performance.now() - startedAt) / 1000;
    const answer =
      "reply" in sent && sent.reply.result.ok ? sent.reply.result.output : sent;
    return { answer, seconds };
  }
  return { seen, send };
}

const NO_ANSWER = { problem: "no-answer" };

test.concurrent.each([
  ["read", read],
  ["change", change],
])(
  "a slow %s isn't cut off by one failed hello",
  async (_, request) => {
    const { seen, send } = startBox({
      call: after(7),
      hello: (before) => (before === 0 ? badGateway() : after(0)()),
    });
    expect((await send(request)).answer).toBe("done");
    expect(seen).toMatchObject({ calls: 1, finished: 1 });
  },
  20_000,
);

test.concurrent("a slow change isn't cut off by any number of them", async () => {
  const { seen, send } = startBox({ call: after(7), hello: badGateway });
  expect((await send(change)).answer).toBe("done");
  expect(seen).toMatchObject({ calls: 1, finished: 1 });
}, 20_000);

test.concurrent.each([
  ["read", "silent", read, silence],
  ["read", "cut off after it got the call", read, badGateway],
  ["preview", "silent", preview, silence],
])(
  "a %s from a machine that is %s is given up on after two hellos",
  async (_, _how, request, hello) => {
    const { seen, send } = startBox({ call: silence, hello });
    const { answer, seconds } = await send(request);
    expect(answer).toEqual(NO_ANSWER);
    expect(seconds).toBeLessThan(9.8);
    expect(seen).toEqual({ calls: 1, hellos: 2, finished: 0 });
  },
  20_000,
);

test.concurrent.each([
  ["tunnel is down", noTunnel, "tunnel"],
  ["serve isn't running", badGateway, "serve"],
])(
  "a call that never got through fails at once: %s",
  async (_, call, problem) => {
    for (const request of [read, change]) {
      const { seen, send } = startBox({ call, hello: call });
      const { answer, seconds } = await send(request);
      expect(answer).toEqual({ problem });
      expect(seconds).toBeLessThan(1);
      expect(seen.hellos).toBe(0);
    }
  },
);

test("a change that gets no answer is given up on at its own limit", async () => {
  const { timeout } = AbortSignal;
  const limits: number[] = [];
  // Eight times as fast, or this would take 40 seconds.
  const spy = spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    limits.push(ms);
    return timeout.call(AbortSignal, ms / 8);
  });
  const { send } = startBox({ call: silence, hello: badGateway });
  const { answer, seconds } = await send(change);
  spy.mockRestore();
  expect(answer).toEqual(NO_ANSWER);
  expect(limits[0]).toBe(40_000);
  expect(seconds).toBeGreaterThan(4.7);
}, 20_000);
