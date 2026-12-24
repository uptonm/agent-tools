import type { AppAddresses, AppCreation, Service } from "@agent-tools/internal";
import { createState } from "../../auth/callback-state";
import { creationStep } from "./creation-step";

interface Props {
  service: Service;
  label: string;
  creation: AppCreation;
  addresses: AppAddresses;
  userId: string;
}

/** Sends the service everything it needs to make the app. It shows the app and asks first. */
export function CreateAppForm(props: Props) {
  const { service, label, creation, addresses, userId } = props;
  const { action, inputs } = creation.form({
    ...addresses,
    created: `${addresses.home}/server-setup/${service}/created`,
    state: createState(userId, creationStep(service)),
  });
  return (
    <form action={action} method="post">
      {Object.entries(inputs).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button type="submit">{`Create the app on ${label} ↗`}</button>
    </form>
  );
}
