import { SelectField } from "../../../design/field";

export interface MachineChoice {
  id: string;
  name: string;
  system: string;
}

export function MachineField({
  machines,
  chosen,
}: {
  machines: MachineChoice[];
  chosen?: string | undefined;
}) {
  const first = machines.find(({ id }) => id === chosen) ?? machines[0];
  return (
    <SelectField
      label="Machine"
      help="Only this machine can get the agent-tools token."
      name="machineId"
      defaultValue={first?.id ?? ""}
      options={machines.map(({ id, name, system }) => ({
        value: id,
        label: `${name} (${system})`,
      }))}
    />
  );
}
