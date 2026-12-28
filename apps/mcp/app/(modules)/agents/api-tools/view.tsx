import { SearchField, TextLink } from "@agent-tools/design-kit";
import { partsOf } from "@agent-tools/internal";
import type { LoadedApi } from "../../../../access/api-catalog";
import type { Permissions } from "../../../../access/permissions";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { SavedPermissionRow } from "../agent-permissions";
import { type AgentProfile, Identity } from "../identity";
import { PermissionGroup, PermissionList } from "../permission-rows";
import { apiGroupsPath } from "../permission-words";
import { toolItems } from "../permissions";
import { AgentWorkspace } from "../sections";
import { toolsFor, type Wanted } from "./model";
import styles from "./view.module.css";

interface Props {
  readonly agent: string;
  readonly agentName: string;
  readonly returnsTo: string;
  readonly profile?: AgentProfile | undefined;
  readonly loaded: LoadedApi;
  readonly permissions: Permissions;
  readonly wanted: Wanted;
}

export function ApiToolsView({
  agent,
  agentName,
  returnsTo,
  profile,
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
  // Keep existing search and category URLs, with the same controls and
  // per-tool caps as the editor reached from either side of the pair.
  const selected = result.showingTools
    ? new Set(result.tools.map((call) => call.name))
    : undefined;
  const tools = toolItems(
    service,
    loaded.tools.filter((tool) => !selected || selected.has(tool.name)),
  );
  const parts = partsOf(loaded.toolbox)
    .map(({ id, label }) => ({
      id,
      label,
      service,
      group: loaded.toolbox.group,
      notes: [],
      apiVersion: loaded.api.update,
      tools: tools.filter((tool) => tool.fromApi?.group.startsWith(`${id}/`)),
    }))
    .filter((item) => item.tools.length > 0);
  return (
    <>
      <PageHeader
        title={title}
        wrapBreadcrumb
        parents={[
          { label: "Agents", href: "/agents", icon: "bot" },
          { label: "Agent settings", href: `/agents/${agent}?open=${service}` },
          ...(result.selected ? [{ label, href: base }] : []),
        ]}
      />
      <AgentWorkspace>
        <div className={styles.workspace}>
          <header className={styles.agent}>
            <Identity
              agent={{ name: agentName, returnsTo }}
              profile={profile}
            />
            {result.showingTools && <TextLink href={base}>All groups</TextLink>}
          </header>
          <div>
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
                aria-label="Find an API tool"
                name="q"
                placeholder="Find an API tool"
                defaultValue={wanted.q ?? ""}
              />
              <SubmitButton variant="secondary">Search</SubmitButton>
            </form>
            <nav
              data-workspace-tabs
              className={styles.filters}
              aria-label="Filter API tools"
            >
              {[
                ["", "All"],
                ["on", "On"],
                ["new", "New or changed"],
                ["rights", "Needs a right"],
              ].map(
                ([filter, text]) =>
                  filter !== undefined && (
                    <a
                      key={filter}
                      href={url({ ...wanted, filter })}
                      aria-current={
                        (wanted.filter ?? "") === filter ? "page" : undefined
                      }
                    >
                      {text}
                    </a>
                  ),
              )}
            </nav>
          </div>
          {parts.length ? (
            <PermissionList roster>
              <PermissionGroup>
                {parts.map((item) => (
                  <SavedPermissionRow
                    key={item.id}
                    item={item}
                    agentId={agent}
                    permissions={permissions}
                    startsOpen
                    results={item.tools}
                  />
                ))}
              </PermissionGroup>
            </PermissionList>
          ) : (
            <p role="status">No matching tools</p>
          )}
        </div>
      </AgentWorkspace>
    </>
  );
}
