import { Card, ListRow } from "@agent-tools/design-kit";
import { OFF } from "../../../access/permissions";
import type { ApiPresetLine } from "./api-preset";
import styles from "./api-preset-rows.module.css";
import { labelOf } from "./permission-words";
import { Section } from "./sections";

const nameWith = (
  name: string,
  before: string | undefined,
  after: string | undefined,
) => `${name} ${before && before !== after ? `${before} → ` : ""}${after}`;

function wordsOf(
  line: ApiPresetLine,
  before?: ApiPresetLine,
  removed = false,
  comparing = false,
) {
  if ("setting" in line) {
    if (removed) return `${labelOf(line.setting)} → Follows its group`;
    const now = labelOf(line.setting);
    if (!before) return comparing ? `Follows its group → ${now}` : now;
    const was = "setting" in before ? labelOf(before.setting) : undefined;
    return was && was !== now ? `${was} → ${now}` : now;
  }
  const after = removed ? OFF : line.group;
  const was = removed
    ? line.group
    : before && "group" in before
      ? before.group
      : undefined;
  const old = was ?? (comparing ? OFF : undefined);
  const settings = [
    nameWith("Reads", old && labelOf(old.reads), labelOf(after.reads)),
    nameWith("Writes", old && labelOf(old.writes), labelOf(after.writes)),
  ];
  if (!removed && line.newer > 0) settings.push(`${line.newer} new, off`);
  if (!removed && was && was.upTo !== line.group.upTo)
    settings.push("Tools included in this group change");
  return settings.join(" · ");
}

export function ApiPresetRows({
  lines,
  before,
}: {
  lines: readonly ApiPresetLine[];
  before?: readonly ApiPresetLine[];
}) {
  const old = new Map(before?.map((line) => [line.name, line]));
  const names = new Set(lines.map(({ name }) => name));
  const removed = before?.filter(({ name }) => !names.has(name)) ?? [];
  if (lines.length === 0 && removed.length === 0) return null;
  return (
    <Section title="From the services’ APIs">
      <div className={styles.rows}>
        <Card flush>
          {lines.map((line) => (
            <ListRow
              key={line.name}
              title={line.title}
              subtitle={wordsOf(
                line,
                old.get(line.name),
                false,
                before !== undefined,
              )}
            />
          ))}
          {removed.map((line) => (
            <ListRow
              key={line.name}
              title={line.title}
              subtitle={wordsOf(line, undefined, true)}
            />
          ))}
        </Card>
      </div>
    </Section>
  );
}
