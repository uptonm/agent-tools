import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../../auth/clerk";
import { listEntries } from "../../../../../connectors/entries";
import { listPresets } from "../../../../../db/presets";
import { PageHeader } from "../../../../../design/page-header";
import { livePage } from "../../../live-page";
import { showPresets } from "../../api-preset";
import { itemsOf } from "../../permissions";
import { DeletePreset } from "../delete-preset";
import { PresetForm } from "../preset-form";

export const metadata = { title: "Preset" };

async function PresetPage({ params }: { params: Promise<{ id: string }> }) {
  const userId = await requireOwner();
  const { data: id } = z.uuid().safeParse((await params).id);
  const [entries, presets] = await Promise.all([
    listEntries(userId),
    listPresets(userId),
  ]);
  const preset = presets.find((each) => each.id === id);
  if (!preset) notFound();
  const [shown] = await showPresets(
    entries.map(({ connector }) => connector),
    [preset],
  );
  return (
    <>
      <PageHeader
        title="Preset"
        parents={[{ label: "Agents", href: "/agents", icon: "bot" }]}
      >
        <DeletePreset
          id={preset.id}
          name={preset.name}
          isLast={presets.length === 1}
        />
      </PageHeader>
      <PresetForm preset={shown} items={itemsOf(entries)} />
    </>
  );
}

export default livePage("agents", PresetPage);
