import { parseArgs } from "node:util";
import {
  type ApprovalAnswer,
  ToolError,
  type ToolErrorCode,
} from "@agent-tools/internal";
import { checkedResult, getApprovalAnswer } from "./hosted-app";
import type { SavedLogin } from "./saved-login";

/**
 * A call that the owner has to approve first. The request is saved in the
 * hosted app, and runs there at most once, whatever this CLI does. So waiting
 * here is only for the comfort of whoever runs it: Ctrl-C loses nothing.
 */

/** Long enough for an owner who's there. They have a day, and no command should stay open that long. */
const LONGEST_WAIT_MS = 10 * 60_000;

const laterBy = (request: string, run?: string) =>
  `agent-tools answer ${request}${run ? ` --run ${run}` : ""}`;

/** While the owner hasn't decided, and while it runs. */
const isOpen = ({ status }: ApprovalAnswer) =>
  status === "waiting" || status === "running";

/** What kind of error it is when a request is over and there's no answer of the tool itself. */
const ENDED: Record<ApprovalAnswer["status"], ToolErrorCode> = {
  waiting: "approval_required",
  running: "approval_required",
  // Its time ran out, so it would need the owner again.
  expired: "approval_required",
  denied: "not_allowed",
  cancelled: "not_allowed",
  // It ran, and its answer is gone.
  done: "not_found",
  // It may have run.
  unknown: "internal",
};

/** The tool's own output once there is one, or what became of the request as an error. */
function settled(answer: ApprovalAnswer, request: string, run?: string) {
  // This receipt is for the caller alongside the tool output. Keep stdout usable as JSON or raw file bytes.
  if (answer.delegation) console.error(JSON.stringify(answer.delegation));
  if (answer.result) return checkedResult(answer.result);
  if (isOpen(answer)) {
    throw new ToolError(
      "approval_required",
      `${answer.message} To get the answer: ${laterBy(request, run)}`,
    );
  }
  throw new ToolError(ENDED[answer.status], answer.message);
}

/** Waits for the owner, and returns what the tool answered. Throws when it didn't run, and when the time here is up. */
export async function waitForApproval(
  login: SavedLogin,
  request: string,
  waitMs = LONGEST_WAIT_MS,
  runsHere: boolean | "captured" = false,
  run?: string,
) {
  console.error(
    [
      runsHere === "captured"
        ? "The owner has to review the captured output in Approvals."
        : "The owner has to approve this first. It's waiting in Approvals, and didn't run yet.",
      runsHere === true
        ? "Keep this CLI open so it can run the call after approval."
        : `Ctrl-C stops the waiting here and loses nothing. To get the answer later: ${laterBy(request, run)}`,
      "Don't send this call again.",
    ].join("\n"),
  );
  const start = Date.now();
  for (;;) {
    const answer = await getApprovalAnswer(login, request, run).catch(
      (error) => {
        // An answer that gets lost costs nothing: it asks again.
        if (error instanceof ToolError && error.code === "upstream") {
          return undefined;
        }
        throw error;
      },
    );
    const waited = Date.now() - start;
    if (runsHere === true && waited >= waitMs && (!answer || isOpen(answer))) {
      throw new ToolError(
        "approval_required",
        "The CLI stopped waiting. Nothing ran on this machine.",
      );
    }
    if (answer && (!isOpen(answer) || waited >= waitMs)) {
      return settled(answer, request, run);
    }
    if (!answer && waited >= waitMs) {
      throw new ToolError(
        "approval_required",
        `The owner hasn't decided yet, as far as this machine could ask. It didn't run. To get the answer: ${laterBy(request, run)}`,
      );
    }
    await Bun.sleep(waited < 60_000 ? 2_000 : 5_000);
  }
}

const USAGE =
  "Usage: agent-tools answer <request> [--run <id>] [--out <file>] [--stdout]";

function read(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      options: {
        run: { type: "string" },
        out: { type: "string" },
        stdout: { type: "boolean" },
      },
      allowPositionals: true,
    });
  } catch (cause) {
    throw new ToolError("invalid_input", USAGE, { cause });
  }
}

/**
 * `agent-tools answer <request>`: what became of a call that waited. Asking
 * changes nothing, and can be done as often as it takes. `print` gets the tool
 * that it was, and its output.
 */
export async function answer(
  login: SavedLogin,
  argv: string[],
  print: (
    tool: string,
    result: ReturnType<typeof checkedResult>,
    to: { out?: string | undefined; stdout?: boolean | undefined },
  ) => Promise<void>,
): Promise<void> {
  const parsed = read(argv);
  const [request, ...more] = parsed.positionals;
  if (!request || more.length > 0) throw new ToolError("invalid_input", USAGE);
  const { run, ...to } = parsed.values;
  const found = await getApprovalAnswer(login, request, run);
  return print(found.tool, settled(found, request, run), to);
}
