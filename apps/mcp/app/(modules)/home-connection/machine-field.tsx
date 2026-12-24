import { SelectField } from "../../../design/field";
import { systemName } from "../../../server/system-name";

export interface MachineChoice {
  id: string;
  name: string;
  system: string;
}

/** What `install` needs. It's what the CLI calls the machine's system. */
const USUAL_SYSTEM = "linux";

/** Without a choice from before, it suggests a machine that `install` works on. */
export function MachineField({
  machines,
  chosen,
}: {
  machines: MachineChoice[];
  chosen?: string | undefined;
}) {
  const first =
    machines.find(({ id }) => id === chosen) ??
    machines.find(({ system }) => system === USUAL_SYSTEM) ??
    machines[0];
  return (
    <SelectField
      label="Machine"
      help="Only this machine can get the agent-tools token."
      name="machineId"
      defaultValue={first?.id ?? ""}
      options={machines.map(({ id, name, system }) => ({
        value: id,
        label: `${name} (${systemName(system)})`,
      }))}
    />
  );
}
