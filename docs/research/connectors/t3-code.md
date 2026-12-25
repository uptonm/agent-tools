# T3 Code

No tools today. The queue itself uses 8 of the 104 tools that T3 Code has. Worth adding: **4 tools,** 1 that looks and 3 that change something. Agents have none of it today. That was on purpose.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 0. Writes, 0.** T3 Code is only there for the queue. It does five things: start a worker, look at it, write to it, stop it, and list the models.

**Workers have more than that already.** T3 Code gives each agent that runs in it its own tools, such as a browser, helpers and pull requests. Nothing in our setup switches them off.

## What T3 Code has beyond that

**How to read it:** "5 of 12" means that our tools use 5 of the 12 calls in that area.

| Area                                      | We use  | What it could do                                                                                      | Pick                                                                                                           |
| ----------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **Start a worker, look, write, stop**     | 5 of 12 | The queue does this. New, as tools for agents: start one, see what one is doing, write to it, stop it | **Add.** It's an idea on [the roadmap](../../roadmap.md#ideas) already, with no spec yet                       |
| **Which models, which machine**           | 2 of 3  | See what a worker can run on, and how busy the machine is                                             | **Have it.** The queue asks this itself                                                                        |
| **Helpers of a running agent**            | 0 of 8  | An agent there starts a helper and waits for it                                                       | **Better not.** Only works from inside T3 Code. A worker there has it already                                  |
| **Pull requests and builds**              | 0 of 18 | Open, change, review and merge a pull request, read a failed check and run it again                   | **Better not.** That's GitHub's connector. T3 Code does it in his own name                                     |
| **Issues**                                | 0 of 8  | Read and write issues at Linear or GitHub                                                             | **Better not.** That's Linear's connector                                                                      |
| **Schedules and workflows**               | 0 of 6  | Start something at a certain time, or as a chain of steps                                             | **Never.** He decided that the queue, its order and its schedules are ours                                     |
| **A browser on that machine**             | 0 of 14 | Open a page, press, type, take a picture, record it                                                   | **Better not.** Only works from inside T3 Code. A worker there has it already                                  |
| **Phones and tablets to try things on**   | 0 of 4  | Open one on the screen and take a picture                                                             | **Better not.** Only works from inside T3 Code                                                                 |
| **Projects and copies of a repo**         | 1 of 9  | List projects. Also: get a repo, add a project for it, change or remove one                           | **Only if he uses it.** Adding a project would help with each new repo: without one, no worker can start there |
| **Tidying up threads**                    | 0 of 8  | Rename, pin, put away, copy or move a thread, change what waits in it                                 | **Better not.** Nobody has to look at workers there, and nothing of ours should live in T3 Code                |
| **Settings of that machine**              | 0 of 5  | Give all agents there a new server with tools, link another machine                                   | **Never.** One wrong entry gives every worker there something new to run                                       |
| **Asking for a secret**                   | 0 of 1  | Ask him for a password or key                                                                         | **Never.** The key would end up where an agent can read it                                                     |
| **How T3 Code looks, and showing things** | 0 of 8  | Show a page or picture in the chat, change the colors, write to its makers                            | **Better not.** Only for somebody who sits in front of it                                                      |

**67 of the 104** are there for a program outside T3 Code, like ours. The other 37 weren't on the list that such a program gets. Most of them only work for an agent that runs in it.

## What I'd add

| Tool                       | Column | Careful words                                    | Needs                         |
| -------------------------- | ------ | ------------------------------------------------ | ----------------------------- |
| See what a worker is doing | Reads  | none                                             | nothing                       |
| Start a worker             | Writes | Uses your subscription, and works without asking | his yes to a spec, and step 5 |
| Write to a worker          | Writes | It does what it's told                           | his yes to a spec, and step 5 |
| Stop a worker              | Writes | Ends its work                                    | his yes to a spec, and step 5 |

**These would be tools of Tasks,** and not of T3 Code. He decided that they're named after what they do, so nobody notices when something else runs the workers.

**What to know:** whoever can start a worker can do everything that a worker can, whatever the agent's own settings say. The specs allow that as an exception, once he sets it to Allow. He isn't worried about that, because the machine gets locked down first. So seeing can come now, and the other three after [step 5](../../roadmap.md). Until then they should start on **Ask**.

## What would help runners most

Four, because the rest is either there for workers already or belongs to another connector.

|     | Tool                           | Without it                                                                                                                      |
| --- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **See what a worker is doing** | He opens T3 Code and reads. An agent only sees on Tasks where each task stands, and not what its worker said last               |
| 2   | **Start a worker**             | He opens T3 Code, picks the project and the model, and pastes the text. Or he waits for the queue, which only takes whole tasks |
| 3   | **Write to a worker**          | He opens its thread and writes there                                                                                            |
| 4   | **Stop a worker**              | He presses Stop on Tasks, or in T3 Code                                                                                         |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script looked in our code for the name of each tool of T3 Code.
- **T3 Code's side:** it has no list to download. A script counted the tools in its source, `pingdotgg/t3code` on GitHub, as it was on December 25, 2026. A newer or older version can have others. We tried ours with version 0.1.17.
- **The 67** are from the list that T3 Code gave the session that wrote this. That one was signed in from outside, too.
