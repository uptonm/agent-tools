import { DescriptionList } from "@agent-tools/design-kit";
import { type Connector, partsOf } from "@agent-tools/internal";
import { Fold } from "../../../design/fold";
import { Stack } from "../../../design/page";
import { titleOf } from "../../../services/words";
import styles from "./defaults.module.css";
import { alwaysAskIn, defaultsOf } from "./levels";

const count = (many: number, one: string) =>
  `${many} ${one}${many === 1 ? "" : "s"}`;

const Preview = ({ connectors }: { connectors: readonly Connector[] }) => (
  <div className={styles.facts}>
    <DescriptionList
      items={defaultsOf(connectors).map(({ about, names }) => ({
        label: about,
        value: names.join(", "),
      }))}
    />
  </div>
);

/** What an agent gets when the owner allows it, or goes back to the defaults. */
export function Defaults({
  offered,
  connected,
  saysWhatAsks = true,
}: {
  offered: readonly Connector[];
  connected: readonly Connector[];
  /** Not where the page already says it. */
  saysWhatAsks?: boolean;
}) {
  const later = offered.filter(
    ({ service }) => !connected.some((each) => each.service === service),
  );
  return (
    <Stack>
      {connected.length > 0 ? (
        <Preview connectors={connected} />
      ) : (
        <p>Nothing yet, because no connector is connected.</p>
      )}
      {saysWhatAsks && <AlwaysAsks connectors={connected} />}
      {later.length > 0 && (
        <Fold
          title={`${connected.length > 0 ? "Also " : ""}${count(later.length, "connector")}, once you connect ${later.length === 1 ? "it" : "them"}`}
        >
          <Preview connectors={later} />
        </Fold>
      )}
    </Stack>
  );
}

/** What Allow doesn't cover, by name. */
export function AlwaysAsks({
  connectors,
}: {
  connectors: readonly Connector[];
}) {
  const items = connectors.flatMap((connector) => {
    const { service, label } = connector;
    const tools = partsOf(connector).flatMap(alwaysAskIn);
    return tools.length > 0 ? [{ service, label, tools }] : [];
  });
  const many = items.flatMap(({ tools }) => tools).length;
  if (many === 0) return null;
  return (
    <Fold
      title={`${count(many, "tool")} always ${many === 1 ? "asks" : "ask"} you first, also on Allow`}
    >
      <div className={styles.facts}>
        <DescriptionList
          items={items.map(({ service, label, tools }) => ({
            label,
            value: tools.map(({ name }) => titleOf(service, name)).join(", "),
          }))}
        />
      </div>
    </Fold>
  );
}
