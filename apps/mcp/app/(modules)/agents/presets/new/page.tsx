import { requireOwner } from "../../../../../auth/clerk";
import { listPresets } from "../../../../../db/presets";
import { PageHeader } from "../../../../../design/page-header";
import { listEntries } from "../../../connectors/entries";
import { AlwaysAsks } from "../../always-asks";
import { itemsOf } from "../../levels";
import { PresetForm } from "../preset-form";

export const metadata = { title: "New preset" };

export default async function NewPreset() {
  const userId = await requireOwner();
  const [entries, presets] = await Promise.all([
    listEntries(userId),
    listPresets(userId),
  ]);
  return (
    <>
      <PageHeader
        title="New preset"
        parents={[{ label: "Agents", href: "/agents", icon: "bot" }]}
      />
      <PresetForm
        others={presets}
        items={itemsOf(entries)}
        alwaysAsks={
          <AlwaysAsks connectors={entries.map(({ connector }) => connector)} />
        }
      />
    </>
  );
}
