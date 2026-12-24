import { SubmitButton } from "../../../design/submit-button";
import { denyRequest } from "./actions";

export const Deny = ({ id }: { id: string }) => (
  <form action={denyRequest}>
    <input type="hidden" name="id" value={id} />
    <SubmitButton size="lg" working="Denying…">
      Deny
    </SubmitButton>
  </form>
);
