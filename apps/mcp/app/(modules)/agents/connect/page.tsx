import { requireOwner } from "../../../../auth/clerk";
import { listEntries } from "../../../../connectors/entries";
import { listPresets } from "../../../../db/presets";
import { PageHeader } from "../../../../design/page-header";
import { Connect } from "../connect";
import { itemsOf } from "../permissions";
import { PresetList } from "../presets/preset-list";
import { AgentWorkspace, Sections } from "../sections";

export const metadata = { title: "Connect an agent" };

export default async function ConnectAgent() {
  const userId = await requireOwner();
  const [presets, entries] = await Promise.all([
    listPresets(userId),
    listEntries(userId),
  ]);
  return (
    <>
      <PageHeader
        title="Connect an agent"
        parents={[{ label: "Agents", href: "/agents", icon: "bot" }]}
      />
      <AgentWorkspace>
        <Sections>
          <Connect />
          <PresetList presets={presets} items={itemsOf(entries)} />
        </Sections>
      </AgentWorkspace>
    </>
  );
}
