import type { Connector } from "@agent-tools/internal";

interface Props {
  connector: Connector;
  savedAt: Map<string, Date>;
  connect(form: FormData): Promise<void>;
  disconnect(form: FormData): Promise<void>;
}

/** For services that are connected on their own page. */
export function SignIn({ connector, savedAt, connect, disconnect }: Props) {
  const { service, label, fields, signIn } = connector;
  if (!signIn) return null;
  const { field } = signIn;
  const missing = Object.entries(fields).filter(
    ([key, { required }]) => key !== field && required && !savedAt.has(key),
  );
  if (missing.length > 0) {
    const names = missing.map(([, field]) => field.label).join(" and ");
    return <p>{`To connect ${label}, first save its ${names} below.`}</p>;
  }
  const connectedAt = savedAt.get(field);
  return (
    <>
      <form action={connect}>
        <input type="hidden" name="service" value={service} />
        <button type="submit">
          {connectedAt ? `Connect ${label} again` : `Connect ${label}`}
        </button>
      </form>
      {connectedAt && (
        <form action={disconnect}>
          <input type="hidden" name="service" value={service} />
          <button type="submit">{`Disconnect ${label}`}</button>{" "}
          <small>{`Connected ${connectedAt.toISOString()}.`}</small>
        </form>
      )}
    </>
  );
}
