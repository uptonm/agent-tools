import {
  Badge,
  Card,
  Checkbox,
  InlineCode,
  ListRow,
  SearchField,
  StatusIndicator,
  TextLink,
} from "@agent-tools/design-kit";
import { count } from "@agent-tools/internal";
import type { ReactNode } from "react";
import type { LoadedApi } from "../../../../access/api-catalog";
import type { Permissions } from "../../../../access/permissions";
import { Choice } from "../../../../design/choice";
import { Page, PageTitle, Stack } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { Name } from "../../../untrusted";
import {
  ASK_MOST,
  apiGroupsPath,
  COLUMNS,
  NO_ALLOW,
  SETTINGS,
} from "../permission-words";
import { setApiPermission } from "./action";
import { ApiBulk } from "./bulk";
import { customFor, settingFor, toolsFor, type Wanted } from "./model";
import styles from "./view.module.css";

interface Props {
  readonly agent: string;
  readonly agentName: string;
  readonly loaded: LoadedApi;
  readonly permissions: Permissions;
  readonly wanted: Wanted;
}

export function ApiToolsView({
  agent,
  agentName,
  loaded,
  permissions,
  wanted,
}: Props) {
  const { service, label } = loaded.toolbox;
  const base = apiGroupsPath(agent, service);
  const result = toolsFor(loaded, permissions, wanted);
  const title = result.selected?.label ?? `${label} API tools`;
  const url = (next: Wanted) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(next))
      if (value) query.set(key, value);
    return `${base}${query.size ? `?${query}` : ""}`;
  };
  const hidden = (
    <>
      <input type="hidden" name="agent" value={agent} />
      <input type="hidden" name="service" value={service} />
      <input type="hidden" name="version" value={loaded.api.update} />
      <input type="hidden" name="upTo" value={loaded.api.update} />
    </>
  );
  const form = (children: ReactNode) => (
    <form action={setApiPermission}>
      {hidden}
      {children}
    </form>
  );
  const bulk = `api-groups-${service}`;
  return (
    <>
      <PageHeader
        title={title}
        wrapBreadcrumb
        parents={[
          { label: "Agents", href: "/agents", icon: "bot" },
          {
            label: "",
            lead: <Name text={agentName} isWhole />,
            href: `/agents/${agent}?open=${service}`,
          },
        ]}
      />
      <Page>
        <Stack>
          <PageTitle
            title={title}
            lead={
              result.selected
                ? result.selected.note
                : "Set what this agent can use from the API."
            }
          />
          <Card>
            <form
              action={base}
              className={`${styles.controls} ${styles.search}`}
            >
              {wanted.group && (
                <input type="hidden" name="group" value={wanted.group} />
              )}
              {wanted.filter && (
                <input type="hidden" name="filter" value={wanted.filter} />
              )}
              <SearchField
                name="q"
                placeholder="Find an API tool"
                defaultValue={wanted.q ?? ""}
              />
              <SubmitButton variant="secondary">Search</SubmitButton>
            </form>
            <nav className={styles.controls} aria-label="Filter API tools">
              {[
                ["", "All"],
                ["on", "On"],
                ["new", "New or changed"],
                ["rights", "Needs a right"],
              ].map(
                ([filter, text]) =>
                  filter !== undefined && (
                    <TextLink
                      key={filter}
                      href={url({ ...wanted, filter, page: undefined })}
                    >
                      {(wanted.filter ?? "") === filter ? (
                        <strong>{text}</strong>
                      ) : (
                        text
                      )}
                    </TextLink>
                  ),
              )}
              {result.selected && <TextLink href={base}>All groups</TextLink>}
            </nav>
          </Card>
          {result.groups.length > 0 && (
            <Card flush title="Groups">
              <ApiBulk id={bulk}>{hidden}</ApiBulk>
              {result.groups.map((group) => (
                <div className={styles.entry} key={group.name}>
                  <ListRow
                    lead={
                      <Checkbox
                        form={bulk}
                        name="group"
                        value={group.name}
                        label={
                          <span className="ls-sr">Select {group.label}</span>
                        }
                      />
                    }
                    title={
                      <TextLink href={url({ group: group.name })} inline>
                        {group.label}
                      </TextLink>
                    }
                    subtitle={[
                      count(group.calls.length, "tool"),
                      ...COLUMNS.filter(({ column }) => group[column] > 0).map(
                        ({ column }) =>
                          count(
                            group[column],
                            column === "reads" ? "read" : "write",
                          ),
                      ),
                    ].join(" · ")}
                    trail={
                      group.pending.length > 0 && (
                        <Badge tone="warning">
                          {group.pending.length} new, off
                        </Badge>
                      )
                    }
                  />
                  <div className={styles.groupDetails}>
                    {group.note && <p>{group.note}</p>}
                    {group.mostIs === "ask" && <p>{NO_ALLOW}</p>}
                    {group.carefulWords.length > 0 && (
                      <p>{group.carefulWords.join(" · ")}</p>
                    )}
                    {group.pending.length > 0 && (
                      <ul>
                        {group.pending.map((call) => (
                          <li key={call.name}>
                            {call.title} <InlineCode>{call.name}</InlineCode>
                          </li>
                        ))}
                      </ul>
                    )}
                    {group.needs.length > 0 && (
                      <p>Needs {group.needs.join(", ")}</p>
                    )}
                    <div className={styles.controls}>
                      {COLUMNS.filter(({ column }) => group[column] > 0).map(
                        ({ column, label }) => (
                          <div key={column}>
                            <span className="ls-help">{label}</span>
                            {form(
                              <>
                                <input
                                  type="hidden"
                                  name="group"
                                  value={group.name}
                                />
                                <input
                                  type="hidden"
                                  name="column"
                                  value={column}
                                />
                                <Choice
                                  label={`${label} of ${group.label}`}
                                  name="setting"
                                  options={
                                    group.mostIs === "ask" ? ASK_MOST : SETTINGS
                                  }
                                  chosen={group.chosen[column]}
                                />
                              </>,
                            )}
                          </div>
                        ),
                      )}
                      {group.pending.length > 0 &&
                        form(
                          <>
                            <input
                              type="hidden"
                              name="group"
                              value={group.name}
                            />
                            <SubmitButton size="sm">
                              {group.keepOff
                                ? `Keep these ${group.pending.length} off`
                                : `Turn on these ${group.pending.length}`}
                            </SubmitButton>
                            <TextLink
                              href={url({ group: group.name, filter: "new" })}
                            >
                              See new tools
                            </TextLink>
                          </>,
                        )}
                    </div>
                  </div>
                </div>
              ))}
            </Card>
          )}
          {result.showingTools && (
            <Card flush title={count(result.total, "tool")}>
              {result.tools.map((call) => (
                <div className={styles.entry} id={call.name} key={call.name}>
                  <ListRow
                    title={call.title}
                    subtitle={<InlineCode>{call.name}</InlineCode>}
                    trail={
                      result.pending.has(call.name) && (
                        <Badge tone="warning">New, off</Badge>
                      )
                    }
                  />
                  <div className={styles.groupDetails}>
                    {call.careful && (
                      <p>
                        <StatusIndicator tone="warning">
                          {call.careful}
                        </StatusIndicator>
                        {call.careful === "Makes a key" &&
                          " The key is hidden."}
                      </p>
                    )}
                    <div className={styles.controls}>
                      {form(
                        <>
                          <input type="hidden" name="tool" value={call.name} />
                          <Choice
                            label={call.title}
                            name="setting"
                            options={
                              loaded.api.config.groups.find(
                                ({ name }) => name === call.group,
                              )?.mostIs === "ask"
                                ? ASK_MOST
                                : SETTINGS
                            }
                            chosen={settingFor(
                              permissions,
                              call,
                              loaded.api.config.groups.find(
                                ({ name }) => name === call.group,
                              )?.mostIs,
                            )}
                          />
                        </>,
                      )}
                      {customFor(permissions, call) && (
                        <>
                          <Badge>Custom</Badge>
                          {form(
                            <>
                              <input
                                type="hidden"
                                name="tool"
                                value={call.name}
                              />
                              <input
                                type="hidden"
                                name="setting"
                                value="reset"
                              />
                              <SubmitButton size="sm" variant="ghost">
                                Reset
                              </SubmitButton>
                            </>,
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </Card>
          )}
          {result.pages > 1 && (
            <nav className={styles.controls} aria-label="Pages">
              {result.page > 1 && (
                <TextLink
                  href={url({ ...wanted, page: String(result.page - 1) })}
                >
                  Previous
                </TextLink>
              )}
              <span>
                Page {result.page} of {result.pages}
              </span>
              {result.page < result.pages && (
                <TextLink
                  href={url({ ...wanted, page: String(result.page + 1) })}
                >
                  Next
                </TextLink>
              )}
            </nav>
          )}
        </Stack>
      </Page>
    </>
  );
}
