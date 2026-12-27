import { createHash } from "node:crypto";
import { Button, Icon, InlineCode, ListRow } from "@agent-tools/design-kit";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import type { HomeBoxState } from "../../../home-box/state";
import { dayOf, lengthOf } from "../../../server/time";
import { AccessFields } from "./access-fields";
import { remove, replaceAccess, replaceToken } from "./actions";
import { ChangeDialog } from "./change-dialog";
import overview from "./overview.module.css";
import styles from "./setup.module.css";

const fingerprint = (key: string) =>
  createHash("sha256").update(key).digest("hex").slice(0, 8);

function ageOf(saved: Date | null) {
  if (!saved) return "Age unknown";
  const age = Date.now() - saved.getTime();
  return age < 60_000 ? "Just saved" : `${lengthOf(age)} old`;
}

function expiryOf(on: string | null, saved: Date | null) {
  if (!on) return ageOf(saved);
  const day = new Date(on);
  const left = day.getTime() - Date.now();
  if (left <= 0) return `Expired ${dayOf(day)}`;
  return left < 30 * 24 * 60 * 60_000
    ? `${lengthOf(left)} left`
    : `Expires ${dayOf(day)}`;
}

/** Only fingerprints and dates reach the page. */
export function Locks({ box }: { box: HomeBoxState["box"] }) {
  const keys = [
    {
      label: "Cloudflare",
      change: "cloudflare",
      fingerprint: fingerprint(box.accessSecret),
      age: expiryOf(box.accessExpiresOn, box.accessSavedAt),
    },
    {
      label: "Agent Tools",
      change: "agent-tools",
      fingerprint: fingerprint(box.token),
      age: ageOf(box.tokenSavedAt),
    },
  ];
  return (
    <TitledCard title="Connection keys" flush>
      {keys.map((key) => (
        <ListRow
          key={key.change}
          lead={<Icon name="key" size={14} color="text-muted" />}
          title={
            <span className={overview.keyMeta}>
              <span>{key.label}</span>
              <span className={overview.muted}>{key.age}</span>
              <InlineCode>{key.fingerprint}</InlineCode>
            </span>
          }
          actions={
            <Button size="sm" href={`/home-connection?change=${key.change}`}>
              Replace…<span className="ls-sr"> {key.label} key</span>
            </Button>
          }
        />
      ))}
    </TitledCard>
  );
}

export function RemoveConnection() {
  return (
    <div>
      <Button
        size="sm"
        variant="ghost"
        icon="trash"
        className={overview.remove}
        href="/home-connection?change=remove"
      >
        Remove Home Connection…
      </Button>
    </div>
  );
}

export function ConnectionChange({
  change,
  isOurTunnel,
}: {
  change: string | undefined;
  isOurTunnel: boolean;
}) {
  const cancel = (
    <Button size="sm" href="/home-connection">
      Cancel
    </Button>
  );
  switch (change) {
    case "cloudflare":
      return (
        <ChangeDialog title="Replace the Cloudflare key?">
          <form action={replaceAccess} className={styles.fields}>
            <p>The current key stays in use until the new one works.</p>
            <AccessFields />
            <div className={overview.dialogActions}>
              {cancel}
              <SubmitButton size="sm" working="Checking…">
                Check and replace
              </SubmitButton>
            </div>
          </form>
        </ChangeDialog>
      );
    case "agent-tools":
      return (
        <ChangeDialog title="Replace the Agent Tools key?">
          <form action={replaceToken} className={styles.fields}>
            <p>
              The old key stops working once the machine at home gets the new
              one. If it doesn't pick up the new key, run Home Connection setup
              there again.
            </p>
            <div className={overview.dialogActions}>
              {cancel}
              <SubmitButton size="sm" variant="danger">
                Replace Agent Tools key
              </SubmitButton>
            </div>
          </form>
        </ChangeDialog>
      );
    case "remove":
      return (
        <ChangeDialog title="Remove Home Connection?">
          <form action={remove} className={styles.fields}>
            <p>
              Local connectors stop working right away. The tunnel, its DNS
              record, the application and the service token stay on Cloudflare.
            </p>
            {isOurTunnel && (
              <p>The next setup with Cloudflare deletes what this one made.</p>
            )}
            <div className={overview.dialogActions}>
              {cancel}
              <SubmitButton size="sm" variant="danger">
                Remove Home Connection
              </SubmitButton>
            </div>
          </form>
        </ChangeDialog>
      );
    default:
      return null;
  }
}
