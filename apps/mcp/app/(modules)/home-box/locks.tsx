import {
  Accordion,
  DescriptionList,
  InlineCode,
  StatusIndicator,
} from "@agent-tools/design-kit";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import type { HomeBoxState } from "../../../home-box/state";
import { dayOf, lengthOf } from "../../../time";
import { AccessFields } from "./access-fields";
import { replaceAccess, replaceToken } from "./actions";
import styles from "./setup.module.css";

const lastFour = (text: string) => `••••${text.slice(-4)}`;

/** From then on, it says how long is left. */
const SOON_MS = 30 * 24 * 60 * 60_000;

function Expiry({ on }: { on: string | null }) {
  if (!on) return "Expiry not noted";
  const day = new Date(on);
  const left = day.getTime() - Date.now();
  if (left <= 0) {
    return (
      <StatusIndicator tone="danger">{`Expired ${dayOf(day)}`}</StatusIndicator>
    );
  }
  if (left > SOON_MS) return `Expires ${dayOf(day)}`;
  return (
    <StatusIndicator tone="warning">
      {`Expires in ${lengthOf(left)}`}
    </StatusIndicator>
  );
}

/** The two locks. Only their last four characters are ever shown. */
export function Locks({ box }: { box: HomeBoxState["box"] }) {
  const { accessId, accessExpiresOn, token } = box;
  return (
    <>
      <TitledCard
        title="Locks"
        footer={
          <form action={replaceToken}>
            <SubmitButton>Replace Agent Tools' own</SubmitButton>
          </form>
        }
      >
        <DescriptionList
          items={[
            { label: "Cloudflare", value: <Expiry on={accessExpiresOn} /> },
            {
              label: "Its key",
              value: (
                <InlineCode>
                  {lastFour(accessId.replace(/\.access$/, ""))}
                </InlineCode>
              ),
            },
            {
              label: "Agent Tools",
              value: (
                <>
                  Own key <InlineCode>{lastFour(token)}</InlineCode>
                </>
              ),
            },
          ]}
        />
      </TitledCard>
      <Accordion
        items={[
          {
            title: "Replace Cloudflare's",
            children: (
              <form action={replaceAccess} className={styles.fields}>
                <AccessFields />
                <p>
                  We check the new one first and keep the old one until it
                  works.
                </p>
                <div className={styles.action}>
                  <SubmitButton size="lg" working="Checking…">
                    Check and replace
                  </SubmitButton>
                </div>
              </form>
            ),
          },
        ]}
      />
    </>
  );
}
