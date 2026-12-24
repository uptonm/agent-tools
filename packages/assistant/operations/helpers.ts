import { type Plan, ToolError } from "@agent-tools/internal";
import type { AssistantClient } from "../client";
import { findState } from "./find-entity";
import { callService } from "./services";
import { isPassword, listStates, nameOf, type State } from "./states";

/** The values that people keep in Home Assistant, for their automations to go by. */
const DOMAINS = [
  "input_boolean",
  "input_number",
  "input_select",
  "input_text",
  "input_datetime",
] as const;
type Domain = (typeof DOMAINS)[number];

const domainOf = ({ entity_id }: State) => entity_id.split(".")[0] as Domain;

const refuse = (helper: State, wants: string) =>
  new ToolError("invalid_input", `${nameOf(helper)} takes ${wants}.`);

interface Call {
  service: string;
  data: Record<string, unknown>;
  /** What its state is after that. */
  next: string;
}

/** Checks the value against what the helper takes, so a refusal says what that is. */
const TO_CALL: Record<Domain, (helper: State, value: string) => Call> = {
  input_boolean(helper, value) {
    const next = value.toLowerCase();
    if (next !== "on" && next !== "off") throw refuse(helper, "on or off");
    return { service: `input_boolean.turn_${next}`, data: {}, next };
  },
  input_number(helper, value) {
    const number = Number(value);
    const { min, max } = helper.attributes;
    if (
      value.trim() === "" ||
      !Number.isFinite(number) ||
      number < Number(min ?? Number.NEGATIVE_INFINITY) ||
      number > Number(max ?? Number.POSITIVE_INFINITY)
    ) {
      throw refuse(helper, `a number from ${min} to ${max}`);
    }
    return {
      service: "input_number.set_value",
      data: { value: number },
      next: String(number),
    };
  },
  input_select(helper, value) {
    const options = [helper.attributes.options ?? []].flat().map(String);
    if (!options.includes(value)) {
      throw refuse(helper, `one of: ${options.join(", ")}`);
    }
    return {
      service: "input_select.select_option",
      data: { option: value },
      next: value,
    };
  },
  input_text(helper, value) {
    const { min = 0, max = 255 } = helper.attributes;
    if (value.length < Number(min) || value.length > Number(max)) {
      throw refuse(helper, `a text of ${min} to ${max} letters`);
    }
    return { service: "input_text.set_value", data: { value }, next: value };
  },
  input_datetime(helper, value) {
    const { has_date, has_time } = helper.attributes;
    const [form, field, example] =
      has_date && has_time
        ? ([
            /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/,
            "datetime",
            "2026-12-31 18:30",
          ] as const)
        : has_date
          ? ([/^\d{4}-\d{2}-\d{2}$/, "date", "2026-12-31"] as const)
          : ([/^\d{2}:\d{2}(:\d{2})?$/, "time", "18:30"] as const);
    if (!form.test(value)) throw refuse(helper, `a value like ${example}`);
    const data = { [field]: value.replace("T", " ") };
    return { service: "input_datetime.set_datetime", data, next: value };
  },
};

export const listHelpers = async (client: AssistantClient) =>
  (await listStates(client)).filter((each) =>
    DOMAINS.some((domain) => domain === domainOf(each)),
  );

export async function planHelperChange(
  client: AssistantClient,
  { helper: ref, value }: { helper: string; value: string },
): Promise<Plan> {
  const helper = await findState(client, {
    domain: DOMAINS,
    ref,
    match: "exact",
  });
  const { entity_id, state } = helper;
  const { service, data, next } = TO_CALL[domainOf(helper)](helper, value);
  const said = isPassword(helper)
    ? "It's a password, so neither the old nor the new one is shown."
    : next === state
      ? `It's "${state}" already. Nothing would change.`
      : `"${state}" becomes "${next}".`;
  return {
    description: `${nameOf(helper)}: ${said} Automations may react to it.`,
    async apply() {
      await callService(client, service, { entity_id, ...data });
      return { entity_id, set: true };
    },
  };
}
