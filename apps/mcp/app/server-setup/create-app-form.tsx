import type { AppCreation, Service } from "@agent-tools/internal";
import { createState } from "../../auth/callback-state";
import { appAddress, callbackOf } from "../../connect/pending";
import { creationStep } from "./creation-step";

interface Props {
  service: Service;
  label: string;
  creation: AppCreation;
  userId: string;
}

/** Sends the service everything it needs to make the app. It shows the app and asks first. */
export async function CreateAppForm(props: Props) {
  const { service, label, creation, userId } = props;
  const home = await appAddress();
  const { action, inputs } = creation.form({
    home,
    created: `${home}/server-setup/${service}/created`,
    connected: callbackOf(home, service),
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
