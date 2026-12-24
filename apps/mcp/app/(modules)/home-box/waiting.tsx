import { checkLock } from "./actions";
import { CheckButton } from "./check-button";

/** Between the setup with Cloudflare and the box: the lock has to be seen first. */
export function Waiting(props: {
  hostname: string;
  finding: string | undefined;
}) {
  const { hostname, finding } = props;
  return (
    <>
      <h2>Checking the lock</h2>
      <p>
        Everything is on Cloudflare. The machine at home gets the way in as soon
        as <strong>{hostname}</strong> refuses a request without the service
        token. That can take a few minutes.
      </p>
      {finding && <p>Not yet: {finding}</p>}
      <CheckButton check={checkLock} />
    </>
  );
}
