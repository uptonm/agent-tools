/** The only tool that can answer an approval for the owner. */
export const DELEGATED_ANSWER_TOOL = "approvals_answer";

export const GET_APPROVAL_TOOL = "approvals_get_approval";

/** The requester's own call, without what only its approver was allowed to see. */
export function originalRequest(context: string) {
  const {
    action: _action,
    preview: _preview,
    answer: _answer,
    aboutLasting: _aboutLasting,
    ...request
  } = JSON.parse(context) as Record<string, unknown>;
  return request;
}

export const UPDATE = "approvals_update";
export const WITHDRAW = "approvals_withdraw";
export const WITHDRAW_FOR_OWNER = "approvals_withdraw_for_owner";
