import { Button, Card, SuccessState } from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import { headlineOf } from "../answer";
import { pathOf } from "../draft";
import { listEntries } from "../entries";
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
  const found = facts.flatMap((fact) => headlineOf(Object.fromEntries([fact])));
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
          {found.join(" · ")}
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
