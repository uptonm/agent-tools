import {
  AppIconTile,
  Button,
  Card,
  EmptyState,
  Icon,
  ListRow,
} from "@agent-tools/design-kit";
import type { Preset } from "../../../../db/presets";
import { SubmitButton } from "../../../../design/submit-button";
import type { LevelItem } from "../level-rows";
import { LEVELS } from "../level-words";
import { Section } from "../sections";
import { bringBack } from "./actions";
import styles from "./preset-list.module.css";

/** "3 Allow, 9 Ask, 3 Off". No line ends between a number and its level. */
const describe = ({ levels }: Preset, items: readonly LevelItem[]) =>
  LEVELS.toReversed()
    .map(({ value, label }) => {
      const many = items.filter(
        ({ id }) => (levels.get(id) ?? "off") === value,
      ).length;
      return many > 0 && `${many}\u00a0${label}`;
    })
    .filter(Boolean)
    .join(", ");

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
  items: readonly LevelItem[];
}) => (
  <Section
    title="Presets"
    description="Levels to start a new agent with. They're copied, so changing one changes no agent."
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
          A new agent starts with everything off, and you choose each level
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
                {describe(preset, items)}
              </span>
              <Icon name="chevron-right" size={14} color="text-muted" />
            </>
          }
        />
      ))}
    </Card>
  </Section>
);
