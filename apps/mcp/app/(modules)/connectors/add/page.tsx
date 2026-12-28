import { Icon, ListRow } from "@agent-tools/design-kit";
import { Suspense } from "react";
import { requireOwner } from "../../../../auth/clerk";
import { type Entry, listEntries } from "../../../../connectors/entries";
import { Page } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { ServiceTile } from "../../../../services/service-tile";
import { SearchShortcut } from "../../guided-search";
import { livePage } from "../../live-page";
import { check } from "../check";
import { pathOf } from "../draft";
import { HomeLegend, HomeMark } from "../home";
import { Catalog } from "./catalog";
import styles from "./page.module.css";

export const metadata = { title: "Add a connector" };

/** Every connector there is. Each has a page of its own, where it's connected. */
async function AddConnector({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const { q } = await searchParams;
  const asked = typeof q === "string" ? q : "";
  const entries = await listEntries(userId);
  return (
    <>
      <PageHeader
        title="Add a connector"
        parents={[{ label: "Connectors", href: "/connectors", icon: "grid" }]}
      >
        <SearchShortcut noun="service" />
      </PageHeader>
      <Page isWide>
        <Catalog
          query={asked ? new URLSearchParams({ q: asked }).toString() : ""}
          items={entries.map((entry) => {
            const {
              service,
              label,
              about,
              cardText,
              group,
              abilities,
              runsOn,
            } = entry.connector;
            return {
              id: service,
              words: [
                label,
                about,
                cardText,
                ...abilities.look,
                ...abilities.change,
              ].join(" "),
              fields: {
                name: label,
                category: group,
                location: runsOn,
                reads: abilities.look,
                writes: abilities.change,
              },
              content: <Item entry={entry} userId={userId} />,
            };
          })}
          legend={
            entries.some(
              ({ connector }) => connector.runsOn === "home-box",
            ) && <HomeLegend userId={userId} verb="Needs" />
          }
        />
      </Page>
    </>
  );
}

function Item({ entry, userId }: { entry: Entry; userId: string }) {
  const { service, label, cardText, runsOn } = entry.connector;
  return (
    <ListRow
      href={pathOf(service)}
      lead={<ServiceTile service={service} size={24} />}
      title={
        <>
          {label}
          {runsOn === "home-box" && <HomeMark />}
        </>
      }
      subtitle={cardText}
      trail={
        <Suspense fallback={<Add />}>
          <End entry={entry} userId={userId} />
        </Suspense>
      }
    />
  );
}

const Add = () => <Icon name="plus" size={15} label="Add" />;

async function End({ entry, userId }: { entry: Entry; userId: string }) {
  const { connector, isConnected, hasSaved } = entry;
  const isThere =
    isConnected && (hasSaved || (await check(connector, userId)).ok);
  if (!isThere) return <Add />;
  return (
    <span className={styles.connected}>
      <Icon name="check" size={16} color="success" />
      <span className="ls-time">Connected</span>
    </span>
  );
}

export default livePage("connectors", AddConnector);
