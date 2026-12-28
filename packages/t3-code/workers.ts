import {
  MachineCordoned,
  NotSure,
  StartDeferred,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { atEnvironment, type Relay, type T3CodeClient } from "./client";
import { connect } from "./connect";
import type { Level } from "./levels";
import { inventory, repositoryOf } from "./operations/inventory";
import {
  linkedMachines,
  readMachine,
  type WorkerMachine,
} from "./operations/machine";
import { readModels } from "./operations/models";
import { sendMessage, stopThread } from "./operations/send";
import {
  findStartedThread,
  type NewThread,
  startThread,
} from "./operations/start";
import { readThread } from "./operations/thread";
import {
  CannotStartHere,
  ConstrainedModel,
  Refused,
  UnrecognizedCall,
} from "./refusals";
import { threadLink } from "./shown";

export type { WorkerMachine } from "./operations/machine";
export { MOST_LETTERS } from "./operations/start";

interface Routing {
  relay?: Relay;
  isCordoned(machine: WorkerMachine): Promise<boolean>;
  admit(request: string, machine: WorkerMachine): Promise<boolean>;
  releaseRefused(request: string, machine: WorkerMachine): Promise<boolean>;
  eligible?(machine: WorkerMachine, primary: boolean): Promise<boolean>;
}

/** The host refused the launch, and no other attempt may have arrived. */
class LaunchRefused extends CannotStartHere {}

async function peersOf(client: T3CodeClient, primary: WorkerMachine) {
  const peers = await linkedMachines(client);
  return peers.filter(({ id }) => id !== primary.id);
}

export async function t3CodeMachines(context: ToolContext) {
  const client = await connect(context);
  const primary = await readMachine(client);
  const peers = await peersOf(client, primary).catch(() => []);
  return [
    { ...primary, canStart: true, online: true, primary: true },
    ...peers.map(({ id, name, reachable, launchLevel }) => ({
      id,
      name,
      canStart: launchLevel !== undefined,
      primary: false,
      online: reachable,
    })),
  ];
}

/** Verify a linked destination's own platform before registering it. */
export async function t3CodeWorkerMachine(
  context: ToolContext,
  environment: string,
) {
  const client = await connect(context);
  const machine = await readMachine(atEnvironment(client, environment));
  if (machine.id !== environment)
    throw new ToolError("upstream", "T3 Code could not verify this machine.");
  return machine;
}

/**
 * T3 Code behind the site's line to whatever runs workers, which is `Workers`
 * in apps/mcp/workers. A worker is a thread here. What only T3 Code has, such
 * as its access levels, projects and worktrees, is settled in this package.
 *
 * With the owner's sign-in this reads every thread there and starts agents on
 * their machine. So whoever calls it decides who may start or see what.
 */
export const t3CodeWorkers = (context: ToolContext, routing?: Routing) => {
  const at = (client: T3CodeClient, id: string, primary: WorkerMachine) =>
    id === primary.id ? client : atEnvironment(client, id);

  async function forRun(run: string) {
    const [machine, thread] = partsOf(run);
    const client = await connect(context, routing?.relay);
    // Run IDs that predate routing already contain the primary environment ID.
    const target = routing && machine ? atEnvironment(client, machine) : client;
    return { client, machine, thread, target };
  }

  return {
    async start(
      thread: NewThread & {
        readonly environment?: string;
        readonly recoverPrimary?: true;
        readonly primaryOnly?: boolean;
        readonly previousEnvironment?: string;
      },
      dispatch: (
        launch: () => Promise<string>,
        machine: WorkerMachine,
      ) => Promise<string> = (launch) => launch(),
    ) {
      const client = await connect(context, routing?.relay);
      const primary = await readMachine(client);
      if (!routing)
        return `${primary.id}/${await startThread(client, thread, { launch: (send) => dispatch(send, primary) })}`;

      // A launch with a lost reply can be recovered but never moved to another machine.
      const startOn = async (
        machine: WorkerMachine,
        admitted: () => void,
        maxLevel?: Level,
      ) => {
        const target = at(client, machine.id, primary);
        const started = await startThread(
          target,
          onMachine(thread, machine.id),
          {
            maxLevel,
            recover: (send) => dispatch(send, machine),
            async beforePrepare() {
              if (await routing.isCordoned(machine))
                throw new MachineCordoned([machine.name]);
              if (
                routing.eligible &&
                !(await routing.eligible(machine, machine.id === primary.id))
              )
                throw new StartDeferred(
                  "This worker waits for its eligible machine.",
                );
            },
            async launch(send) {
              admitted();
              if (!(await routing.admit(thread.requestId, machine)))
                throw new MachineCordoned([machine.name]);
              try {
                return await dispatch(
                  () =>
                    context.dispatchOnMachine
                      ? context.dispatchOnMachine(machine, send)
                      : send(),
                  machine,
                );
              } catch (error) {
                if (error instanceof MachineCordoned) {
                  // The cordon won after the reservation but before dispatch.
                  await routing.releaseRefused(thread.requestId, machine);
                } else if (error instanceof Refused) {
                  if (
                    !(await routing.releaseRefused(thread.requestId, machine))
                  )
                    throw new NotSure();
                  throw new LaunchRefused(error.code, error.message);
                }
                throw error;
              }
            },
          },
        );
        return `${machine.id}/${started}`;
      };
      const recovery =
        thread.environment ?? (thread.recoverPrimary ? primary.id : undefined);
      if (recovery) {
        const target = at(client, recovery, primary);
        const machine = target === client ? primary : await readMachine(target);
        if (machine.id !== recovery)
          throw new ToolError(
            "upstream",
            "T3 Code could not verify the start's original machine.",
          );
        const link =
          target === client
            ? undefined
            : (await peersOf(client, primary).catch(() => [])).find(
                (peer) => peer.id === machine.id,
              );
        return startOn(machine, () => {}, link?.launchLevel).catch((error) => {
          if (
            error instanceof CannotStartHere &&
            !(error instanceof LaunchRefused)
          )
            throw new NotSure();
          throw error;
        });
      }
      const cordoned = new Set<string>();
      let primaryRefusal: CannotStartHere | MachineCordoned | StartDeferred;
      let unavailable: ToolError | undefined;
      try {
        if (await routing.isCordoned(primary))
          throw new MachineCordoned([primary.name]);
        return await startOn(primary, () => {});
      } catch (error) {
        if (
          !(
            error instanceof MachineCordoned ||
            error instanceof CannotStartHere ||
            error instanceof StartDeferred
          )
        )
          throw error;
        primaryRefusal = error;
        if (error instanceof MachineCordoned) cordoned.add(primary.name);
        else if (error.code === "upstream" || error instanceof ConstrainedModel)
          unavailable = error;
      }
      if (thread.primaryOnly) {
        if (
          primaryRefusal instanceof CannotStartHere &&
          primaryRefusal.code === "upstream"
        )
          throw new StartDeferred(primaryRefusal.message);
        throw primaryRefusal;
      }
      const peers = await peersOf(client, primary).catch((error) => {
        if (
          error instanceof UnrecognizedCall ||
          (error instanceof Refused && error.code === "not_allowed")
        )
          return [];
        unavailable ??= new ToolError(
          "upstream",
          "T3 Code couldn't list its linked machines. The queue will check again.",
        );
        return [];
      });
      for (const peer of peers) {
        if (routing.eligible && !(await routing.eligible(peer, false)))
          continue;
        if (peer.canLaunchWhenReachable && (await routing.isCordoned(peer))) {
          cordoned.add(peer.name);
          continue;
        }
        if (!peer.launchLevel) {
          if (peer.canLaunchWhenReachable)
            unavailable ??= new ToolError(
              "upstream",
              "A linked worker machine is unreachable.",
            );
          continue;
        }
        let admitted = false;
        try {
          const machine = await readMachine(atEnvironment(client, peer.id));
          if (machine.id !== peer.id)
            throw new ToolError(
              "upstream",
              "T3 Code could not verify a linked destination.",
            );
          return await startOn(
            machine,
            () => {
              admitted = true;
            },
            peer.launchLevel,
          );
        } catch (error) {
          if (error instanceof MachineCordoned) {
            for (const name of error.machines) cordoned.add(name);
            continue;
          }
          if (error instanceof CannotStartHere) {
            if (error.code === "upstream" || error instanceof ConstrainedModel)
              unavailable ??= error;
            continue;
          }
          if (error instanceof StartDeferred) {
            unavailable ??= error;
            continue;
          }
          if (admitted || !(error instanceof ToolError)) throw error;
          unavailable ??= error;
        }
      }
      if (cordoned.size > 0) throw new MachineCordoned([...cordoned]);
      if (unavailable) throw new StartDeferred(unavailable.message);
      throw primaryRefusal;
    },
    async find(
      job: Pick<NewThread, "requestId" | "text" | "model"> & {
        readonly environment?: string;
        readonly previousEnvironment?: string;
      },
    ) {
      const client = await connect(context, routing?.relay);
      const target = job.environment
        ? atEnvironment(client, job.environment)
        : client;
      const destination = job.environment ?? (await readMachine(client)).id;
      const thread = await findStartedThread(
        target,
        onMachine(job, destination),
      );
      return thread && `${destination}/${thread}`;
    },
    async inventory(environment: string) {
      return inventory(
        atEnvironment(await connect(context, routing?.relay), environment),
        environment,
      );
    },
    async repository(environment: string, project: string) {
      return repositoryOf(
        atEnvironment(await connect(context, routing?.relay), environment),
        project,
      );
    },
    async look(run: string) {
      const { machine, thread, target } = await forRun(run);
      if (routing && (await readMachine(target)).id !== machine)
        throw new StartDeferred(
          "T3 Code could not verify the worker's machine.",
        );
      const now = await readThread(target, thread);
      return { ...now, link: threadLink(machine, thread) };
    },
    async write(run: string, text: string) {
      const { client, machine, thread, target } = await forRun(run);
      const send = async () => {
        if (routing && machine) {
          const links = await linkedMachines(client).catch(() => []);
          if (links.some(({ id, reachable }) => id === machine && !reachable))
            throw new ToolError(
              "upstream",
              "The worker's machine is unreachable.",
            );
        }
        return sendMessage(target, thread, text);
      };
      if (context.dispatchOnMachine) {
        // A saved destination can be cordoned while it is unreachable.
        const destination =
          routing && machine ? { id: machine } : await readMachine(target);
        return context.dispatchOnMachine(destination, send);
      }
      return send();
    },
    async steer(
      run: string,
      text: string,
      requestId: string,
      dispatch = (send: () => Promise<void>) => send(),
    ) {
      // Resolve credentials before taking a dispatch lock. A busy drain
      // must not reserve every database connection while waiting for keys.
      const { thread, target } = await forRun(run);
      await dispatch(async () => {
        await sendMessage(target, thread, text, { mode: "steer", requestId });
      });
    },
    async resume(run: string, text: string, requestId: string) {
      const { machine, thread, target } = await forRun(run);
      const send = () =>
        sendMessage(target, thread, text, { mode: "auto", requestId });
      await (context.dispatchOnMachine
        ? context.dispatchOnMachine({ id: machine }, send)
        : send());
    },
    async stop(run: string) {
      const { thread, target } = await forRun(run);
      await stopThread(target, thread);
    },
    async models(requested: readonly string[] = []) {
      const client = await connect(context, routing?.relay);
      const local = await modelsOf(client, requested);
      const offered = new Map(local.map((model) => [model.id, model]));
      if (routing) {
        const peers = await linkedMachines(client).catch(() => []);
        const linked = await Promise.all(
          peers
            .filter(({ launchLevel }) => launchLevel !== undefined)
            .map(({ id }) =>
              modelsOf(atEnvironment(client, id), requested).catch(() => []),
            ),
        );
        for (const model of linked.flat()) {
          if (!offered.has(model.id)) offered.set(model.id, model);
        }
      }
      return [...offered.values()].map(
        ({ id, name, providerName: provider, providerDriver, effort }) => ({
          ...{ id, name, provider },
          ...(providerDriver && { providerDriver }),
          efforts: effort.values,
        }),
      );
    },
  };
};

async function modelsOf(client: T3CodeClient, requested: readonly string[]) {
  const { models, ready } = await readModels(client);
  const offered = new Map(models.map((model) => [model.id, model]));
  // The default capabilities response can omit models that aren't favorites.
  const omitted = requested.filter((id) => {
    const provider = id.split("/")[0] ?? "";
    return ready.includes(provider) && !offered.has(id);
  });
  const names = new Set(omitted.map((id) => id.slice(id.indexOf("/") + 1)));
  for (const name of names) {
    const extra = await readModels(client, name).catch(() => undefined);
    for (const model of extra?.models ?? []) offered.set(model.id, model);
  }
  return [...offered.values()];
}

/** The same launch text is required to find a worker after a lost reply. */
function onMachine<T extends { text: string; previousEnvironment?: string }>(
  job: T,
  destination: string,
): T {
  if (!job.previousEnvironment || job.previousEnvironment === destination)
    return job;
  return {
    ...job,
    text: `${job.text}\n\nThis retry is on a different machine. Use the saved branch or pull request for any earlier work.`,
  };
}

/** A run's ID is the machine's and the thread's, because its link needs both. */
function partsOf(run: string): [machine: string, thread: string] {
  const [machine = "", ...thread] = run.split("/");
  return [machine, thread.join("/")];
}
