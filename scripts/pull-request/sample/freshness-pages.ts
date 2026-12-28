import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { ASSISTANT, CODER } from "./data";
import type { Sample } from "./start";

type Session = (width: number, path: string) => Promise<Page>;
const PHONE = 390;
const DESKTOP = 1440;

export async function checkPages(
  sample: Sample,
  session: Session,
  suite = "pages",
) {
  async function measure(
    widths: number[],
    paths: string[],
    label: string,
    write: () => unknown,
    visible: (page: Page) => Promise<unknown>,
    limit = 2000,
    ready?: (page: Page) => Promise<unknown>,
  ) {
    const pages = await Promise.all(
      widths.flatMap((width) => paths.map((path) => session(width, path))),
    );
    try {
      if (ready) await Promise.all(pages.map(ready));
      const reloaded = new Set<Page>();
      for (const page of pages) {
        page.on("request", (request) => {
          if (request.resourceType() === "document") reloaded.add(page);
        });
      }
      const started = performance.now();
      await write();
      const measured = await Promise.allSettled(
        pages.map(async (page) => {
          try {
            await visible(page);
          } catch (error) {
            console.error(
              "Did not reach",
              label,
              page.viewportSize()?.width,
              new URL(page.url()).pathname,
              await page.evaluate(() => ({
                scroll: document.querySelector(".ls-shell > .frame > .scroll")
                  ?.scrollTop,
                focus: document.activeElement?.tagName,
                content: document
                  .querySelector(".ls-shell > .frame > .scroll")
                  ?.textContent?.slice(0, 800),
                status: Array.from(
                  document.querySelectorAll('[role="status"]'),
                  (item) => item.textContent,
                ),
              })),
            );
            throw error;
          }
          const elapsed = Math.round(performance.now() - started);
          console.log(
            label,
            page.viewportSize()?.width,
            new URL(page.url()).pathname,
            elapsed,
            "ms",
          );
          assert(!reloaded.has(page), "The document reloaded");
          assert(
            elapsed <= limit,
            `${label} took ${elapsed} ms (target ${limit})`,
          );
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth === innerWidth,
            ),
          );
        }),
      );
      const failed = measured.find((result) => result.status === "rejected");
      if (failed?.status === "rejected") throw failed.reason;
    } finally {
      await Promise.all(pages.map((page) => page.close()));
    }
  }

  const failures: unknown[] = [];
  async function verify(run: () => Promise<void>) {
    try {
      await run();
    } catch (error) {
      failures.push(error);
      console.error(error);
    }
  }

  const widths = [PHONE, DESKTOP];
  if (suite !== "gestures" && suite !== "github") {
    const { database } = sample;
    await database.query("update agents set paused_at = null where id = $1", [
      CODER,
    ]);

    await verify(() =>
      measure(
        widths,
        ["/agents", `/agents/${ASSISTANT}`],
        "Agent identity",
        () =>
          database.query(
            `insert into agent_profiles (agent_id, display_name) values ($1, 'Synthetic live agent')
      on conflict (agent_id) do update set display_name = excluded.display_name`,
            [ASSISTANT],
          ),
        (page) =>
          page
            .getByText("Synthetic live agent", { exact: true })
            .filter({ visible: true })
            .first()
            .waitFor(),
      ),
    );

    const { rows: calls } = await database.query<{ id: string }>(
      "select id from activity where error_code is distinct from 'unfinished' order by created_at desc limit 1",
    );
    const call = calls[0];
    assert(call);
    await verify(() =>
      measure(
        widths,
        ["/activity", `/activity/${call.id}`],
        "Activity",
        () =>
          database.query("update activity set duration_ms = 47 where id = $1", [
            call.id,
          ]),
        (page) =>
          page
            .getByText("47 ms", { exact: true })
            .filter({ visible: true })
            .first()
            .waitFor(),
      ),
    );

    await verify(() =>
      measure(
        widths,
        ["/machines"],
        "Machine capacity",
        () =>
          database.query(
            "update queue_machines set capacity = 8 where name = 'Build workstation'",
          ),
        (page) =>
          page
            .getByText("7 free of 8", { exact: true })
            .filter({ visible: true })
            .first()
            .waitFor(),
        2000,
        (page) =>
          page
            .getByText("3 free of 4", { exact: true })
            .filter({ visible: true })
            .first()
            .waitFor(),
      ),
    );

    const { rows: notes } = await database.query<{ id: string }>(
      "select id from notifications where opened_at is null order by created_at desc limit 1",
    );
    const note = notes[0];
    assert(note);
    await verify(() =>
      measure(
        widths,
        [`/notifications/${note.id}`],
        "Notification detail",
        () =>
          database.query(
            "update notifications set opened_at = now() where id = $1",
            [note.id],
          ),
        (page) =>
          page
            .getByText(/Opened at/)
            .filter({ visible: true })
            .first()
            .waitFor(),
      ),
    );

    let messageId: string;
    await verify(() =>
      measure(
        widths,
        ["/approvals?view=requests&type=questions", "/notifications"],
        "Message and notification",
        async () => {
          const result = await sample.sendMessage(
            "Is the synthetic freshness check visible?",
          );
          assert(!result.isFailure, result.text);
          messageId = JSON.parse(result.text).id;
          assert(/^[a-f0-9-]{36}$/.test(messageId));
        },
        (page) =>
          new URL(page.url()).pathname === "/approvals"
            ? page
                .locator(`a[href^="/approvals/${messageId}"]`)
                .filter({ visible: true })
                .first()
                .waitFor()
            : page
                .getByText(/Is the synthetic freshness check visible/)
                .filter({ visible: true })
                .first()
                .waitFor(),
      ),
    );
    await verify(() =>
      measure(
        widths,
        ["/usage"],
        "Usage socket",
        () => sample.usagePending(2),
        (page) =>
          page
            .getByText("2 sources are waiting for access in T3 Code.", {
              exact: true,
            })
            .waitFor({ timeout: 30000 }),
        30000,
        (page) =>
          page
            .getByText("API-equivalent estimate", { exact: false })
            .filter({ visible: true })
            .first()
            .waitFor(),
      ),
    );
    await verify(() =>
      measure(
        widths,
        ["/home-connection", "/connectors"],
        "Home Connection source",
        () => sample.homeOnline(false),
        (page) => {
          const changed =
            new URL(page.url()).pathname === "/home-connection"
              ? page.locator("[data-state=offline]")
              : page
                  .getByRole("heading", {
                    name: "Home Connection",
                    exact: true,
                  })
                  .filter({ visible: true })
                  .first();
          return changed.waitFor({ timeout: 30000 });
        },
        30000,
        (page) =>
          new URL(page.url()).pathname === "/home-connection"
            ? page.locator("[data-state=online]").waitFor()
            : page
                .getByRole("heading", { name: "Connectors", exact: true })
                .first()
                .waitFor(),
      ),
    );
    sample.homeOnline(true);
  }

  if (suite !== "gestures") {
    await verify(async () => {
      try {
        await measure(
          widths,
          ["/specs?view=changes"],
          "GitHub source",
          () =>
            sample.pushSpec(
              "docs/specs/live-check.md",
              "# Synthetic GitHub change\n",
            ),
          (page) =>
            page
              .getByText(/Synthetic GitHub change|live-check/i)
              .filter({ visible: true })
              .first()
              .waitFor({ timeout: 30000 }),
          30000,
        );
      } catch (error) {
        const { rows } = await sample.database.query(
          `select problem, skipped_at, read_at, pushed_at,
            exists(select 1 from repo_texts where path = 'docs/specs/live-check.md') as copied,
            (select max(looked_at) from repo_looks) as last_attempt
          from repo_folders where name = 'example/basement'`,
        );
        console.error("Synthetic GitHub copy", rows);
        throw error;
      }
    });
  }

  if (suite === "github") {
    if (failures.length) throw new Error("GitHub freshness check failed");
    return;
  }

  for (const width of widths) {
    for (const path of [
      "/activity",
      "/agents",
      "/connectors",
      "/connectors/github",
      "/machines",
      "/home-connection",
      "/specs",
      "/usage",
      "/notifications",
    ]) {
      const page = await session(width, path);
      try {
        const refresh = page
          .getByRole("button", { name: "Refresh", exact: true })
          .first();
        await refresh.waitFor();
        await page.route("**/freshness*", (route) => route.abort());
        const stale = page.getByText(/Reconnecting/);
        await stale.waitFor({ timeout: 10000 });
        await page.unroute("**/freshness*");
        const received = page.waitForResponse(
          (response) =>
            response.url().includes("/freshness?page=") && response.ok(),
          { timeout: 4000 },
        );
        const started = performance.now();
        if (width === PHONE) {
          const cdp = await page.context().newCDPSession(page);
          const { x, y } = await page.evaluate(() => {
            const area = document.querySelector(".ls-shell > .frame > .scroll");
            if (!area) throw new Error("Missing page scroller");
            area.scrollTop = 0;
            const { left, top, width } = area.getBoundingClientRect();
            const excluded =
              'a,button,input,select,textarea,code,pre,[contenteditable],dialog,[role="dialog"],[aria-modal="true"]';
            function isSurface(target: Element | null) {
              if (
                !target ||
                !area?.contains(target) ||
                target.closest(excluded)
              )
                return false;
              for (
                let node: Element | null = target;
                node && node !== area;
                node = node.parentElement
              ) {
                const { overflowX, overflowY } = getComputedStyle(node);
                if (
                  /auto|scroll/.test(overflowY) &&
                  node.scrollHeight > node.clientHeight
                )
                  return false;
                if (
                  /auto|scroll/.test(overflowX) &&
                  node.scrollWidth > node.clientWidth
                )
                  return false;
              }
              return true;
            }
            for (const dy of [12, 28, 48, 72, 112, 160, 200]) {
              for (const dx of [
                width / 2,
                width / 3,
                24,
                width - 24,
                8,
                width - 8,
              ]) {
                const x = left + dx;
                const y = top + dy;
                if (isSurface(document.elementFromPoint(x, y))) return { x, y };
              }
            }
            throw new Error("No noninteractive starting point");
          });
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x, y }],
          });
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x, y: y + 130 }],
          });
          await page
            .getByText("Release to refresh.")
            .waitFor({ timeout: 2000 });
          await cdp.send("Input.dispatchTouchEvent", {
            type: "touchEnd",
            touchPoints: [],
          });
          await cdp.detach();
        } else {
          await refresh.click();
        }
        await received;
        await stale.waitFor({ state: "hidden", timeout: 3000 });
        console.log(
          "Recovered",
          width,
          path,
          Math.round(performance.now() - started),
          "ms",
        );
      } catch (error) {
        failures.push(error);
        console.error("Recovery failed", width, path, error);
      } finally {
        await page.close();
      }
    }
  }
  if (failures.length)
    throw new Error(`${failures.length} freshness checks failed`);
}
