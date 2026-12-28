# Research

What workers need, and tools by others that could become a part of Agent Tools. Each page is an idea: nothing in it is decided, and no worker builds by it.

**Start with [what workers need](what-workers-need.md).** It describes work that needs the owner and what workers could handle.

**A tool fits when**

1. it runs on the worker machine and keeps its data there
2. its license lets us run it and change it
3. an agent can use it through MCP, a CLI or an API
4. one thin connector is enough, so that we can take something else later
5. it does its job clearly better than what we have

We run such a tool as it is, and don't fork it into this repo. T3 Code is the example: it runs the workers, and the queue is ours.

| Tool                            | For                                   | Where it stands                   |
| ------------------------------- | ------------------------------------- | --------------------------------- |
| [OpenDesign](open-design.md)    | Designs with our own kit              | Try it on a worker machine        |
| [Computer use](computer-use.md) | A computer of their own for workers   | Try Cua, after the security check |
| [Memory](memory.md)             | What agents look up when they need it | Build it ourselves                |

**[GitHub's pull request artifacts](pr-artifacts.md)** is about how we show evidence, not about a tool to run: use them as an extra, once the owner says yes.

**What each connector could still do** gets a page for each one, in `docs/research/connectors/`: the tools that we have or plan, and all that the service's API could do. The pages also say which tools workers need first. They're being written.

[From a spoken request to a confirmed action](upt-434-recipes-and-tool-latency.md) records the discovery measurements and proposed cross-service trials for UPT-434.
