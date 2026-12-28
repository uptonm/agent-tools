import { expect, test } from "bun:test";
import {
  IDLE,
  type PullView,
  pullInteraction,
  type RefreshPage,
} from "../apps/mcp/frame/pull-to-refresh";

const finger = (y: number, x = 0, id = 1) => ({ id, x, y });

function fixture() {
  let top = true;
  const views: PullView[] = [];
  let requests = 0;
  let started: (() => void) | undefined;
  let response = Promise.withResolvers<void>();
  const refresh: RefreshPage = (show) => {
    requests++;
    started = show;
    return response.promise;
  };
  const pull = pullInteraction({
    atTop: () => top,
    refresh,
    show: (view) => views.push(view),
  });
  return {
    pull,
    view: () => views.at(-1) ?? IDLE,
    requests: () => requests,
    away: () => {
      top = false;
    },
    atTop: () => {
      top = true;
    },
    start: () => started?.(),
    resolve: () => response.resolve(),
    reject: () => response.reject(),
    next: () => {
      response = Promise.withResolvers<void>();
    },
  };
}

test("a short pull closes and never requests refresh", () => {
  const { pull, view, requests } = fixture();
  pull.start(finger(0));
  expect(pull.move(finger(40), true)).toBe(true);
  expect(view()).toMatchObject({ phase: "pulling" });
  expect(view().offset).toBeLessThan(40);
  pull.end(finger(40));
  expect(view()).toEqual(IDLE);
  expect(requests()).toBe(0);
});

test("crossing arms a pull and only one request can run until it settles", async () => {
  const f = fixture();
  f.pull.start(finger(0));
  f.pull.move(finger(110), true);
  expect(f.view().phase).toBe("ready");
  expect(f.requests()).toBe(0);
  const request = f.pull.end(finger(110));
  f.start();
  expect(f.view()).toMatchObject({ phase: "refreshing", offset: 48 });
  f.pull.start(finger(0));
  expect(f.pull.move(finger(140), true)).toBe(false);
  f.pull.end(finger(140));
  void f.pull.request();
  expect(f.requests()).toBe(1);
  f.resolve();
  await request;
  expect(f.view()).toEqual({ ...IDLE, announcement: "Page refreshed." });
});

test("refresh failure retracts the page and accepts a retry", async () => {
  const f = fixture();
  const request = f.pull.request();
  f.start();
  f.reject();
  await request;
  expect(f.view()).toMatchObject({ phase: "error", offset: 0 });
  f.next();
  const retry = f.pull.request();
  f.start();
  expect(f.view().phase).toBe("refreshing");
  f.resolve();
  await retry;
  expect(f.requests()).toBe(2);
  expect(f.view().offset).toBe(0);
});

test("a pull beginning below the top cannot arm even if it reaches the top", () => {
  const f = fixture();
  f.away();
  f.pull.start(finger(0));
  f.atTop();
  expect(f.pull.move(finger(150), true)).toBe(false);
  expect(f.view()).toEqual(IDLE);
  f.pull.end(finger(150));
  expect(f.requests()).toBe(0);
});

test("cancelling, reversing or losing the top disarms a ready pull", () => {
  for (const reason of [
    "cancel",
    "reverse",
    "scroll",
    "second finger",
  ] as const) {
    const f = fixture();
    f.pull.start(finger(0));
    f.pull.move(finger(120), true);
    expect(f.view().phase).toBe("ready");
    if (reason === "cancel") f.pull.cancel();
    if (reason === "reverse") f.pull.move(finger(-10), true);
    if (reason === "scroll") {
      f.away();
      f.pull.move(finger(140), true);
    }
    if (reason === "second finger") f.pull.move(finger(120, 0, 2), true);
    expect(f.view()).toEqual(IDLE);
    f.pull.end(finger(140));
    expect(f.requests()).toBe(0);
  }
});

test("horizontal and upward movement leave native scrolling alone", () => {
  for (const move of [finger(4, 20), finger(-30)]) {
    const f = fixture();
    f.pull.start(finger(0));
    expect(f.pull.move(move, true)).toBe(false);
    expect(f.pull.move(finger(120), true)).toBe(false);
    expect(f.view()).toEqual(IDLE);
  }
});

test("a deferred refresh closes the gesture and remains single flight", async () => {
  const f = fixture();
  f.pull.start(finger(0));
  f.pull.move(finger(120), true);
  const request = f.pull.end(finger(120));
  expect(f.view()).toEqual(IDLE);
  void f.pull.request();
  expect(f.requests()).toBe(1);
  f.start();
  expect(f.view().phase).toBe("refreshing");
  f.pull.dispose();
  f.resolve();
  await request;
  expect(f.view().phase).toBe("refreshing");
});
