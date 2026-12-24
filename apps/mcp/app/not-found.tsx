import { Button } from "@agent-tools/design-kit";
import { LonePage } from "../design/lone-page";

export const metadata = { title: "Not found" };

/** For an address that no page has. */
export default function NotFound() {
  return (
    <LonePage
      icon="compass"
      title="There's no page here"
      description="The address may be wrong, or what was here is gone."
    >
      <Button href="/" variant="primary" size="touch" block>
        Go to Agent Tools
      </Button>
    </LonePage>
  );
}
