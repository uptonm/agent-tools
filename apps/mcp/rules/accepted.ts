import { RULES_FILE } from "./files";
import { readRules } from "./rules";

export interface Accepted {
  /** Undefined when there are none. */
  readonly rules: string | undefined;
  readonly skills: readonly { readonly name: string; readonly text: string }[];
}

/**
 * All that an agent ever gets of the owner's repo: what they accepted, also
 * while the repo has something else or GitHub doesn't answer. It asks GitHub
 * nothing.
 */
export async function acceptedRules(userId: string): Promise<Accepted> {
  const { files } = await readRules(userId);
  const rules = files.find(({ path }) => path === RULES_FILE)?.approved?.trim();
  return {
    rules: rules || undefined,
    skills: files.flatMap(({ skill, approved }) =>
      skill !== undefined && approved !== undefined
        ? [{ name: skill, text: approved }]
        : [],
    ),
  };
}
