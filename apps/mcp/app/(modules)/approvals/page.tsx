import { requireOwner } from "../../../auth/clerk";
import { Inbox } from "./inbox";

export const metadata = { title: "Approvals" };

export default async function Approvals() {
  return <Inbox userId={await requireOwner()} />;
}
