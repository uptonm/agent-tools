# Research

What workers need, and tools by others that could become a part of Agent Tools. Each page is an idea: nothing in it is decided, and no worker builds by it.

**Start with [what workers need](what-workers-need.md).** It says why work came to Mike so far, and what takes that away.

**A tool fits when**

1. it runs on Boris, and our data stays there
2. its license lets us run it and change it
3. an agent can use it through MCP, a CLI or an API
4. one thin connector is enough, so that we can take something else later
5. it does its job clearly better than what we have

We run such a tool as it is, and don't fork it into this repo. T3 Code is the example: it runs the workers, and the queue is ours.

| Tool                            | For                                   | Where it stands                   |
| ------------------------------- | ------------------------------------- | --------------------------------- |
| [OpenDesign](open-design.md)    | Designs with our own kit              | Try it on Boris                   |
| [Computer use](computer-use.md) | A computer of their own for workers   | Try Cua, after the security check |
| [Memory](memory.md)             | What agents look up when they need it | Build it ourselves                |

**[GitHub's pull request artifacts](pr-artifacts.md)** is about how we show evidence, not about a tool to run: use them as an extra, once Mike says yes.

**What each connector could still do** gets a page for each one, in `docs/research/connectors/`: the tools that we have or plan, and all that the service's API could do. Mike asked for it, and wants as many tools as possible. So the pages also say which ones runners need first. They're being written.
