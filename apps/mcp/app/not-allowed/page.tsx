import { accountInUse } from "../../auth/clerk";
import { AccountActions } from "../../frame/account-actions";
import "../plain.css";

export const metadata = { title: "Not allowed" };

export default async function NotAllowed() {
  return (
    <main className="plain">
      <h1>This account can't use Agent Tools</h1>
      <p>
        Only the owner can. You are signed in as{" "}
        <code>{await accountInUse()}</code>.
      </p>
      <AccountActions />
    </main>
  );
}
