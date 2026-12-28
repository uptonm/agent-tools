import { expect, test } from "bun:test";

test("disk warnings and cleanup of synthetic worker checkouts", async () => {
  const child = Bun.spawn(
    ["python3", "-B", "scripts/worker-disk/test_watch.py"],
    {
      cwd: `${import.meta.dir}/..`,
      stderr: "pipe",
    },
  );
  const stderr = await new Response(child.stderr).text();
  expect(await child.exited, stderr).toBe(0);
});
