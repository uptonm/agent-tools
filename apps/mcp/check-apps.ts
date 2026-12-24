import { connectors } from "@agent-tools/catalog";
import { AppBlocked, AppRefused, type Connector } from "@agent-tools/internal";
import { readServerApp, settingNamesOf } from "./connect/saved";

/**
 * Asks each service whether this server's app there is set right. The deploy
 * runs it first, so a wrong value is found here, and not when somebody presses
 * Connect. Prints the names of settings, and never a value or what a service
 * answered.
 */

const TIME_LIMIT_MS = 20_000;

/** One line about a service, and whether the deploy has to stop. */
async function report(
  connector: Connector,
): Promise<{ line: string; isWrong?: true }> {
  const { label, connection } = connector;
  const names = settingNamesOf(connector);
  const { app, missing } = readServerApp(connector);
  if (!connection?.app || missing.length === names.length) {
    const without = connection?.byHand
      ? "is connected by hand"
      : "isn't offered";
    return { line: `${label}: not set, so it ${without}.` };
  }
  if (missing.length > 0) {
    const line = `${label}: WRONG. ${missing.join(" and ")} isn't set.`;
    return { line, isWrong: true };
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Too slow.")), TIME_LIMIT_MS);
  });
  try {
    await Promise.race([connection.app.check(app), timeUp]);
    return { line: `${label}: right.` };
  } catch (error) {
    if (error instanceof AppBlocked) {
      return {
        line: `${label}: REFUSED. Either it blocked the app, or ${names.join(" or ")} is wrong. The deploy goes on, and only ${label} doesn't work.`,
      };
    }
    // Being down, or a firewall in between, says nothing about the values.
    if (!(error instanceof AppRefused)) {
      return {
        line: `${label}: not checked, because it gave no clear answer.`,
      };
    }
    const line = `${label}: WRONG. It refuses ${names.join(", ")}.`;
    return { line, isWrong: true };
  } finally {
    clearTimeout(timer);
  }
}

const reports = await Promise.all(
  connectors.filter(({ connection }) => connection?.app).map(report),
);
for (const { line } of reports) console.log(line);
const isWrong = reports.some((each) => each.isWrong);
if (isWrong) {
  console.error(
    "Correct these settings, or remove all of a service's to hide it. docs/setup.md says where each value comes from.",
  );
}
// Now, even if a slow check is still waiting.
process.exit(isWrong ? 1 : 0);
