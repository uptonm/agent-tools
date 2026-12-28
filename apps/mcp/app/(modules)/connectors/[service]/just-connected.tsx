import { Button, Card, SuccessState } from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import { listEntries } from "../../../../connectors/entries";
import { headlineOf } from "../answer";
import { pathOf } from "../draft";
import type { Notice } from "../notice";

/** The end of the steps: what the service said, and the next one at home. */
export async function JustConnected({
  connector: { service, runsOn },
  userId,
  notice: { text, facts = [] },
}: {
  connector: Connector;
  userId: string;
  notice: Notice;
}) {
  const next = runsOn === "home-box" && (await nextAtHome(userId, service));
  // How much is there says the most: "42 connected devices".
  const count = facts.find(([, value]) => /^\d+$/.test(value)) ?? facts[0];
  return (
    <div role="status">
      <Card>
        <SuccessState
          title={text}
          heading="h2"
          actions={
            next ? (
              <Button
                href={pathOf(next.service)}
                size="lg"
                variant="primary"
                className="main-action"
              >
                {`Next: ${next.label}`}
              </Button>
            ) : (
              <Button href="/connectors" size="lg" className="main-action">
                All connectors
              </Button>
            )
          }
        >
          {count && headlineOf(Object.fromEntries([count]))}
        </SuccessState>
      </Card>
    </div>
  );
}

/** The next service at home that isn't connected yet, in the order of the list and around its end. */
async function nextAtHome(userId: string, service: string) {
  const local = (await listEntries(userId)).filter(
    ({ connector }) => connector.runsOn === "home-box",
  );
  const at = local.findIndex(({ connector }) => connector.service === service);
  return [...local.slice(at + 1), ...local.slice(0, at)].find(
    ({ isConnected }) => !isConnected,
  )?.connector;
}
