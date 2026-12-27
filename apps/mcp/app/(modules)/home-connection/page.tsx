import { InlineAlert, StatusIndicator } from "@agent-tools/design-kit";
import { redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { requireOwner } from "../../../auth/clerk";
import { homeBoxAddress } from "../../../db/home-box";
import { readSetup } from "../../../db/home-box-setups";
import { listMachines } from "../../../db/machines";
import { Fold } from "../../../design/fold";
import { Page, PageTitle, Stack } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { EXPLANATIONS } from "../../../home-box/problems";
import { waitingIn } from "../../../home-box/setup/lock";
import { isSetupOffered } from "../../../home-box/setup/run";
import { readNotice } from "../connectors/notice";
import { NoticeAlert } from "../connectors/notice-alert";
import { checkBox, checkLock } from "./actions";
import { CheckButton } from "./check-button";
import { OpenSignIn } from "./open-sign-in";
import { Saved } from "./saved";
import { Setup } from "./setup";
import { UNGUARDED, UNKNOWN_GUARD } from "./texts";

/** What an action found, from its redirect. Unknown words show nothing. */
function noticeFor(problem: string | string[] | undefined) {
  if (problem === undefined) return undefined;
  if (problem === "unguarded") return UNGUARDED;
  if (problem === "unknown-guard") return UNKNOWN_GUARD;
  if (problem === "input") return "Something in the form isn't right.";
  return Object.entries(EXPLANATIONS).find(([name]) => name === problem)?.[1]
    .message;
}

const textIn = (value: string | string[] | undefined) =>
  typeof value === "string" ? value : undefined;

export const metadata = { title: "Home Connection" };

export default async function HomeBoxPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const search = await props.searchParams;
  const problem = noticeFor(search.problem);
  const notice = readNotice(userId, search.notice);
  const [address, last] = await Promise.all([
    homeBoxAddress(userId),
    readSetup(userId),
  ]);
  const alerts = (
    <>
      {notice && <NoticeAlert notice={notice} />}
      {problem && (
        <InlineAlert tone="danger" title="Not saved.">
          {problem}
        </InlineAlert>
      )}
      <OpenSignIn last={last} />
    </>
  );
  if (address) {
    return (
      <Suspense
        fallback={
          <>
            <PageHeader title="Home Connection" isRepeated />
            <Page>
              <PageTitle title="Home Connection">
                <StatusIndicator busy>Checking…</StatusIndicator>
              </PageTitle>
              <noscript>
                <InlineAlert title="This page needs JavaScript.">
                  It asks the machine at home how it's doing, and shows the
                  answer once it's there.
                </InlineAlert>
              </noscript>
            </Page>
          </>
        }
      >
        <Saved
          userId={userId}
          address={address}
          alerts={alerts}
          change={textIn(search.change)}
        />
      </Suspense>
    );
  }

  const machines = (await listMachines(userId)).filter(
    (each) => !each.revokedAt,
  );
  const waiting = waitingIn(last);
  const hostname = textIn(search.hostname);
  // The link that the command at home shows. Any other machine counts as none.
  const machineId = machines.find(({ id }) => id === search.machine)?.id;
  const hasFailed = notice?.tone === "danger";
  const isClear = machineId && hostname === undefined && !hasFailed;
  if (isClear && !waiting && !last?.isBusy && isSetupOffered()) {
    redirect(`/home-connection/cloudflare?machineId=${machineId}`);
  }
  // Usually the owner has nothing to decide, and only runs the command.
  const isDeciding = waiting || machineId || (hasFailed && machines.length > 0);
  const setup = (
    <Setup
      machines={machines}
      last={last}
      chosen={{ machineId: machineId ?? waiting?.machineId, hostname }}
      choice={problem ? "tunnel" : isDeciding ? "address" : undefined}
    />
  );
  return waiting ? (
    <Waiting
      hostname={waiting.hostname}
      finding={noticeFor(search.waiting)}
      alerts={alerts}
    >
      {setup}
    </Waiting>
  ) : (
    <>
      <PageHeader title="Home Connection" isRepeated>
        {last?.isBusy && <CheckButton check={checkBox} isWaiting />}
      </PageHeader>
      <Page>
        <PageTitle
          title="Set up Home Connection"
          lead="A private tunnel from Agent Tools to one machine at home. Local connectors go through it."
        />
        <Stack>
          {alerts}
          {setup}
        </Stack>
      </Page>
    </>
  );
}

/** Between the setup with Cloudflare and the box: the lock has to be seen first. */
function Waiting(props: {
  hostname: string;
  finding: string | undefined;
  alerts: ReactNode;
  children: ReactNode;
}) {
  const { hostname, finding, alerts, children } = props;
  return (
    <>
      <PageHeader title="Home Connection" isRepeated>
        <CheckButton check={checkLock} isWaiting />
      </PageHeader>
      <Page>
        <PageTitle title="Home Connection">
          <StatusIndicator busy>Checking the lock</StatusIndicator>
        </PageTitle>
        <Stack>
          {alerts}
          <InlineAlert title="Everything is on Cloudflare">
            <p>
              The machine at home gets the way in as soon as{" "}
              <strong>{hostname}</strong> refuses a request without the service
              token. That can take a few minutes. This page checks by itself
              every few seconds.
            </p>
            {finding && <p>Not yet: {finding}</p>}
          </InlineAlert>
          <Fold title="Start again">{children}</Fold>
        </Stack>
      </Page>
    </>
  );
}
