export interface MachineChoice {
  id: string;
  name: string;
  system: string;
}

export function MachineField({ machines }: { machines: MachineChoice[] }) {
  return (
    <p>
      <label>
        Machine{" "}
        <select name="machineId" required>
          {machines.map(({ id, name, system }) => (
            <option key={id} value={id}>
              {name} ({system})
            </option>
          ))}
        </select>
      </label>{" "}
      <small>Only this machine can get the agent-tools token.</small>
    </p>
  );
}
