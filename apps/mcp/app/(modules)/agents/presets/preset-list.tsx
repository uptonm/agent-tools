import {
  AppIconTile,
  Button,
  Card,
  EmptyState,
  Icon,
  ListRow,
} from "@agent-tools/design-kit";
import { OFF } from "../../../../access/permissions";
import type { Preset } from "../../../../db/presets";
import { SubmitButton } from "../../../../design/submit-button";
import { hasApiSettings } from "../api-preset";
import { customIn } from "../differences";
import type { PermissionItem } from "../permission-rows";
import { COLUMNS, columnsWith, SETTINGS } from "../permission-words";
import { Section } from "../sections";
import { bringBack } from "./actions";
import styles from "./preset-list.module.css";

/** "Reads 12 Allow", "Writes 4 Allow, 8 Ask" and "2 custom". What's off isn't in it. */
function describe(
  { permissions }: Preset,
  items: readonly PermissionItem[],
): string[] {
  const columns = COLUMNS.map((each) => {
    const { column, label: name } = each;
    const having = items.filter(({ tools }) =>
      columnsWith(tools).includes(each),
    );
    const counts = SETTINGS.toReversed()
      .filter(({ value }) => value !== "off")
      .map(({ value, label }) => {
        const many = having.filter(
          ({ id }) => (permissions.columns.get(id) ?? OFF)[column] === value,
        ).length;
        return many > 0 && `${many} ${label}`;
      })
      .filter(Boolean);
    return `${name} ${counts.join(", ") || "Off"}`;
  });
  const custom = items.flatMap((item) => customIn(item, permissions).custom);
  return [
    ...columns,
    ...(custom.length > 0 ? [`${custom.length} custom`] : []),
    ...(hasApiSettings(permissions) ? ["API settings"] : []),
  ];
}

const NewPreset = ({ size }: { size?: "sm" }) => (
  <Button size={size} icon="plus" href="/agents/presets/new">
    New preset
  </Button>
);

/** The owner's presets, each with a page of its own. */
export const PresetList = ({
  presets,
  items,
}: {
  presets: readonly Preset[];
  items: readonly PermissionItem[];
}) => (
  <Section
    title="Presets"
    description="What a new agent starts with. It's copied, so changing one changes no agent."
    actions={presets.length > 0 && <NewPreset size="sm" />}
  >
    <Card flush>
      {presets.length === 0 && (
        <EmptyState
          icon="layers"
          title="No presets"
          actions={
            <>
              <form action={bringBack}>
                <SubmitButton>Bring back the four</SubmitButton>
              </form>
              <NewPreset />
            </>
          }
        >
          A new agent starts with everything off, and you choose each setting
          yourself. Agents you already allowed keep theirs.
        </EmptyState>
      )}
      {presets.map((preset) => (
        <ListRow
          key={preset.id}
          href={`/agents/presets/${preset.id}`}
          lead={<AppIconTile name="" icon="layers" size={32} />}
          title={preset.name}
          subtitle={preset.about}
          trail={
            <>
              <span className={`ls-time ${styles.gives}`}>
                {describe(preset, items).map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </span>
              <Icon name="chevron-right" size={14} color="text-muted" />
            </>
          }
        />
      ))}
    </Card>
  </Section>
);
