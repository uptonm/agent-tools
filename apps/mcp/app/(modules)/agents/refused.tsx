import { DescriptionList, InlineCode } from "@agent-tools/design-kit";
import type { listRefusals } from "../../../db/agents";
import { ago } from "../../../server/time";
import { Address } from "../../untrusted";
import { Identity } from "./identity";

export type Refusal = Awaited<ReturnType<typeof listRefusals>>[number];

export function Refused({
  refusal: { name, returnsTo, clientId, issuedFor, lastTriedAt },
}: {
  refusal: Refusal;
}) {
  return (
    <>
      <Identity agent={{ name, returnsTo }} />
      <DescriptionList
        labelWidth={88}
        items={[
          { label: "Client ID", value: <Address text={clientId} isWhole /> },
          { label: "Tried", value: ago(lastTriedAt) },
          {
            label: "Why",
            value: issuedFor ? (
              <span>
                Its sign-in is for another server:{" "}
                <Address text={issuedFor} isWhole />
              </span>
            ) : (
              <span>
                Its sign-in doesn't say which server it's for. The agent has to
                send this server's address as <InlineCode>resource</InlineCode>{" "}
                when it signs in.
              </span>
            ),
          },
        ]}
      />
    </>
  );
}
