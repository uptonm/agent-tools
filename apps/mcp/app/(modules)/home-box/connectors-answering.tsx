import { homeBoxConnectors } from "@agent-tools/catalog/home-box";
import { checkConnector } from "../../../check-connector";
import { listSavedFields } from "../../../db/key-store";

/** Asks every home lab connector that has something saved, through the box. */
export async function ConnectorsAnswering({ userId }: { userId: string }) {
  const saved = new Set(
    (await listSavedFields(userId)).map(({ service }) => service),
  );
  const answers = await Promise.all(
    homeBoxConnectors
      .filter(({ service }) => saved.has(service))
      .map(async (connector) => ({
        label: connector.label,
        result: await checkConnector(connector, userId),
      })),
  );
  const failed = answers.filter(({ result }) => !result.ok);
  return (
    <>
      <td>{answers.length - failed.length} answering</td>
      <td>
        {answers.map(({ label, result }) => (
          <div key={label}>
            {label}
            {!result.ok && `: ${result.error.message}`}
          </div>
        ))}
        {answers.length === 0 && "None added on the Connectors page yet."}
      </td>
    </>
  );
}
