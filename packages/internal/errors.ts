export const TOOL_ERROR_CODES = [
  "invalid_input",
  "confirmation_required",
  "approval_required",
  "not_allowed",
  "not_found",
  "ambiguous",
  "missing_key",
  "unauthorized",
  "rate_limited",
  "home_box_offline",
  "home_box_outdated",
  "upstream",
  "signed_out",
  "internal",
] as const;

export type ToolErrorCode = (typeof TOOL_ERROR_CODES)[number];

/** A failure the caller can act on. Its message is shown as is, so never put a key in it. */
export class ToolError extends Error {
  readonly code: ToolErrorCode;
  /** More for the caller, such as what a service answered. Never logged. */
  readonly preview: string | undefined;

  constructor(
    code: ToolErrorCode,
    message: string,
    options?: ErrorOptions & { preview?: string | undefined },
  ) {
    super(message, options);
    this.name = "ToolError";
    this.code = code;
    this.preview = options?.preview;
  }
}

/**
 * A service's clear no to this server's own app. It stops a deploy, so throw it
 * only for the service's own words. A bare 403 may come from a firewall, and
 * says nothing about the app.
 */
export class AppRefused extends ToolError {
  constructor(message: string) {
    super("unauthorized", message);
  }
}

/**
 * The same no from a service that may have blocked an app that was set right.
 * That's its decision, and nothing else here may stop working because of it.
 * So it doesn't stop a deploy, and signing in again wouldn't help.
 */
export class AppBlocked extends ToolError {
  constructor(message: string) {
    super("not_allowed", message);
  }
}

/**
 * Something was sent to change a thing, and nobody knows whether it was done.
 * So look before you send it again, or send it with the same ID when the
 * service knows it again by that.
 */
export class NotSure extends ToolError {
  constructor() {
    super(
      "upstream",
      "The answer got lost, so nobody knows whether this was done.",
    );
  }
}

/** The destination is closed to new work. The caller can leave it waiting. */
export class MachineCordoned extends ToolError {
  constructor(readonly machines: readonly string[] = []) {
    super(
      "not_allowed",
      "The machine is cordoned. New work waits until it is uncordoned.",
    );
  }
}

/** This attempt sent no launch and can be retried when a destination is ready. */
export class StartDeferred extends ToolError {
  constructor(message: string) {
    super("upstream", message);
  }
}

/** One answer to a service's own question, in the service's own words. */
export interface QuestionChoice {
  readonly value: string;
  readonly label: string;
  /** Then the call isn't sent again, so nothing happens. */
  readonly isNo: boolean;
  /** The service won't ask about the like of it for a while. */
  readonly isLasting: boolean;
}

/** What a service asks the owner itself. All of it comes from the service, and can quote anybody. */
export interface Question {
  /** Who asks: "Google Calendar". */
  readonly from: string;
  readonly title: string;
  /** What it's about, in Markdown. */
  readonly message: string;
  /** In the service's order. Shown exactly like this, with none picked in advance. */
  readonly choices: readonly QuestionChoice[];
  /** In our words: what a lasting choice does, and where the owner takes it back. */
  readonly aboutLasting?: string;
}

/**
 * A service asks the owner itself before it does something, so nothing was
 * changed yet. Whoever has no way to ask the owner treats it as the error that
 * it is. The owner's approval process decides who may answer.
 */
export class ServiceAsks extends ToolError {
  readonly question: Question;
  /** What `ToolContext.answer` takes back. Not for anybody to see. */
  readonly state: string;

  constructor(question: Question, state: string) {
    super(
      "approval_required",
      `${question.from} wants the owner to confirm this, and nobody could ask them here. Nothing was changed.`,
    );
    this.question = question;
    this.state = state;
  }
}

/** The owner answered a question about another call than the one that would run now. Nothing was changed. */
export class AnswerOutdated extends ToolError {
  constructor() {
    super(
      "approval_required",
      "This would now do something else than what the owner was asked about. Nothing was changed.",
    );
  }
}

/** What the caller sees of a failure, in the CLI and over MCP alike. */
export const describeError = ({
  code,
  message,
  preview,
}: Pick<ToolError, "code" | "message"> & { preview?: string | undefined }) =>
  `${code}: ${message}${preview ? `\n${preview}` : ""}`;
