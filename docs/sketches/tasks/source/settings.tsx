import {
  Button,
  IconButton,
  SegmentedControl,
  Select,
  SidePanel,
} from "@agent-tools/design-kit";
import { DEFAULT_MODEL, MODELS, PLACES, projects, REVIEWER } from "./data";
import { Address, Name } from "./parts";

const options = MODELS.map(({ name, by }) => ({
  value: name,
  label: name,
  description: by,
}));

/**
 * What the owner sets for the queue, out of the way: how many work at once,
 * the model that builds and what takes over, the one that reviews, and each
 * project's repo. Every change saves itself.
 */
export function QueueSettings({ onClose }: { onClose?: () => void }) {
  return (
    <SidePanel title="Queue settings" width={480} onClose={onClose}>
      <SettingsBody />
    </SidePanel>
  );
}

/** The same content, for wherever it's shown. */
export function SettingsBody() {
  const others = MODELS.filter(({ name }) => name !== DEFAULT_MODEL);
  return (
      <div className="sk-settings">
        <section>
          <h3>At once</h3>
          <p className="ls-help">
            How many work at the same time. The others wait in line.
          </p>
          <SegmentedControl
            label="At once"
            options={["1", "2", "3", "4", "5", "6"]}
            defaultValue={String(PLACES)}
          />
        </section>
        <section>
          <h3>Your model</h3>
          <p className="ls-help">
            It builds what you delegate, unless you pick another one for that
            task.
          </p>
          <div className="pair">
            <Select options={options} defaultValue={DEFAULT_MODEL} />
            <Select
              options={["Thinks low", "Thinks medium", "Thinks high"]}
              defaultValue="Thinks high"
            />
          </div>
        </section>
        <section>
          <h3>When it's out of usage</h3>
          <p className="ls-help">The next one takes over, in this order.</p>
          {others.map(({ name, by }, index) => (
            <div key={name} className="line">
              <span className="sk-place">{index + 1}</span>
              <Name text={name} />
              <Address text={by} />
              <span className="ls-grow" />
              <IconButton size="sm" icon="arrow-up" label={`Move ${name} up`} />
              <IconButton
                size="sm"
                icon="arrow-down"
                label={`Move ${name} down`}
              />
              <IconButton size="sm" icon="x" label={`Take ${name} out`} />
            </div>
          ))}
          <Button size="sm" icon="plus">
            Add a model
          </Button>
        </section>
        <section>
          <h3>Reviews each pull request</h3>
          <p className="ls-help">
            A second model reads every pull request before it's merged. Never
            the one that built it, while you have two.
          </p>
          <Select options={options} defaultValue={REVIEWER} />
        </section>
        <section>
          <h3>Where each project's work goes</h3>
          <p className="ls-help">
            Its workers write to this repo, and the queue merges there.
          </p>
          {projects("running").map(({ name, repo }) => (
            <div key={name} className="line">
              <Name text={name} />
              <span className="ls-grow" />
              {repo ? (
                <Button size="sm" iconEnd="chevron-down" variant="ghost">
                  <Address text={repo} />
                </Button>
              ) : (
                <Button size="sm" icon="branch">
                  Pick its repo
                </Button>
              )}
            </div>
          ))}
        </section>
      </div>
  );
}
