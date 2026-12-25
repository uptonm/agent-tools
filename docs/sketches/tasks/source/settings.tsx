import { Button, IconButton, Select } from "@agent-tools/design-kit";
import { useState } from "react";
import { PLACES } from "./data";

/**
 * Which providers have which models, and what each calls its effort. Taken from
 * what T3 Code lists, cut to a few.
 */
const CLAUDE = ["low", "medium", "high", "xhigh", "max", "ultrathink"];
const PROVIDERS: Record<string, Record<string, string[]>> = {
  Claude: { "Claude Opus 5.6": CLAUDE, "Claude Sonnet 5.6": CLAUDE },
  Codex: {
    "GPT-6.2 Sol": ["low", "medium", "high", "xhigh", "max", "ultra"],
    "GPT-6 Luna": ["low", "medium", "high", "xhigh", "max"],
  },
  "Grok Build": {
    "Claude Opus 5.6": ["low", "medium", "high", "xhigh", "max"],
    "Grok 4.7": ["low", "medium", "high", "xhigh"],
  },
};

const START = [
  { key: 1, provider: "Claude", model: "Claude Opus 5.6", effort: "high" },
  { key: 2, provider: "Codex", model: "GPT-6.2 Sol", effort: "xhigh" },
  { key: 3, provider: "Grok Build", model: "Claude Opus 5.6", effort: "high" },
];

type Choice = (typeof START)[number];

/** A provider, one of its models, and one of that model's efforts. */
function Pick({
  choice,
  onChange,
}: {
  choice: Choice;
  onChange: (next: Choice) => void;
}) {
  const models = PROVIDERS[choice.provider] ?? {};
  const efforts = models[choice.model] ?? [];
  // What the new pick doesn't have is taken from what it does have.
  const fit = (provider: string, wanted: string) => {
    const has = PROVIDERS[provider] ?? {};
    const model = has[wanted] ? wanted : (Object.keys(has)[0] ?? "");
    const effort = has[model]?.includes(choice.effort)
      ? choice.effort
      : "high";
    onChange({ ...choice, provider, model, effort });
  };
  return (
    <>
      <Select
        options={Object.keys(PROVIDERS)}
        value={choice.provider}
        onChange={(provider: string) => fit(provider, choice.model)}
      />
      <Select
        options={Object.keys(models)}
        value={choice.model}
        onChange={(model: string) => fit(choice.provider, model)}
      />
      <Select
        options={efforts}
        value={choice.effort}
        onChange={(effort: string) => onChange({ ...choice, effort })}
      />
    </>
  );
}

/** Two things to set: how many work at once, and on what, in which order. */
export function SettingsBody() {
  const [order, setOrder] = useState(START);
  const move = (from: number, to: number) =>
    setOrder((before) => {
      const after = [...before];
      const [item] = after.splice(from, 1);
      if (item) after.splice(to, 0, item);
      return after;
    });
  return (
    <div className="sk-settings">
      <section>
        <h3>At once</h3>
        <p className="ls-help">How many work at the same time.</p>
        <Select
          options={["1", "2", "3", "4", "5", "6", "7", "8"]}
          defaultValue={String(PLACES)}
        />
      </section>
      <section>
        <h3>Models, in order</h3>
        <p className="ls-help">
          The first one builds. The next takes over when it's out of usage. A
          pull request is reviewed by the first one from another provider.
        </p>
        {order.map((choice, index) => (
          <div key={choice.key} className="q-pick">
            <div className="head">
              <span>{index === 0 ? "Builds" : `Then ${index + 1}`}</span>
              <IconButton
                size="sm"
                icon="arrow-up"
                label="Move up"
                disabled={index === 0}
                onClick={() => move(index, index - 1)}
              />
              <IconButton
                size="sm"
                icon="arrow-down"
                label="Move down"
                disabled={index === order.length - 1}
                onClick={() => move(index, index + 1)}
              />
              <IconButton
                size="sm"
                icon="x"
                label="Take out"
                disabled={order.length === 1}
                onClick={() =>
                  setOrder(order.filter(({ key }) => key !== choice.key))
                }
              />
            </div>
            <div className="selects">
              <Pick
                choice={choice}
                onChange={(next) =>
                  setOrder(
                    order.map((one) => (one.key === next.key ? next : one)),
                  )
                }
              />
            </div>
          </div>
        ))}
        <Button
          size="sm"
          icon="plus"
          onClick={() =>
            setOrder([
              ...order,
              {
                key: Math.max(...order.map(({ key }) => key)) + 1,
                provider: "Claude",
                model: "Claude Sonnet 5.6",
                effort: "medium",
              },
            ])
          }
        >
          Add a model
        </Button>
      </section>
    </div>
  );
}
