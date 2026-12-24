import {
  Card,
  Icon,
  ListRow,
  SearchField,
  SectionHeader,
  TextLink,
} from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import Form from "next/form";
import { Suspense } from "react";
import { requireOwner } from "../../../../auth/clerk";
import { Page } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { ServiceTile } from "../../../../services/service-tile";
import { check } from "../check";
import { pathOf } from "../draft";
import { type Entry, listEntries } from "../entries";
import { HomeLegend, HomeMark } from "../home";
import styles from "./page.module.css";

const GROUPS: Record<Connector["group"], string> = {
  work: "Work",
  infrastructure: "Infrastructure",
  home: "Home and media",
};

/** Whether every word is somewhere in what the page or an agent says about it. */
function isAbout({ connector }: Entry, words: string[]) {
  const { label, about, cardText, group, abilities } = connector;
  const text = [label, about, cardText, GROUPS[group]]
    .concat(abilities.look, abilities.change)
    .join(" ")
    .toLowerCase();
  return words.every((word) => text.includes(word));
}

export const metadata = { title: "Add a connector" };

/** Every connector there is. Each has a page of its own, where it's connected. */
export default async function AddConnector({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const { q } = await searchParams;
  const asked = typeof q === "string" ? q : "";
  const words = asked.toLowerCase().split(/\s+/).filter(Boolean);
  const entries = await listEntries(userId);
  const found = entries.filter((entry) => isAbout(entry, words));
  const groups = Object.entries(GROUPS).map(([group, title]) => ({
    title,
    members: found.filter(({ connector }) => connector.group === group),
  }));
  return (
    <>
      <PageHeader
        title="Add"
        parents={[{ label: "Connectors", href: "/connectors", icon: "grid" }]}
      />
      <Page isWide>
        <div className={styles.head}>
          <h1 className="ls-h1">Add a connector</h1>
          <search>
            <Form action="/connectors/add">
              <SearchField
                key={asked}
                name="q"
                placeholder="Search connectors"
                defaultValue={asked}
                autoComplete="off"
              />
            </Form>
          </search>
        </div>
        {groups
          .filter(({ members }) => members.length > 0)
          .map(({ title, members }) => (
            <section key={title} className={styles.group}>
              <SectionHeader title={title} />
              <ul>
                {members.map((entry) => (
                  <Item
                    key={entry.connector.service}
                    entry={entry}
                    userId={userId}
                  />
                ))}
              </ul>
            </section>
          ))}
        {found.length === 0 && (
          <p className={styles.none}>
            No connector is about that.{" "}
            <TextLink href="/connectors/add" inline>
              Show all of them
            </TextLink>
          </p>
        )}
        {found.some(({ connector }) => connector.runsOn === "home-box") && (
          <HomeLegend userId={userId} verb="Needs" />
        )}
      </Page>
    </>
  );
}

function Item({ entry, userId }: { entry: Entry; userId: string }) {
  const { service, label, cardText, runsOn } = entry.connector;
  return (
    <li className={styles.item}>
      <Card flush>
        <ListRow
          href={pathOf(service)}
          lead={<ServiceTile service={service} size={36} />}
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
      </Card>
    </li>
  );
}

/** Looks like the kit's button. All of the row is the link, so it can't be one. */
const Add = () => (
  <span aria-hidden className="ls-btn raised icon-only">
    <Icon name="plus" size={14} />
  </span>
);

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
