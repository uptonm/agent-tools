# Home Assistant

34 tools today. They use 14 of the 20 calls that Home Assistant documents. Worth adding: **5 tools,** 4 that look and 1 that changes something. In our list it's called the assistant. It helps a runner only when the thing to build is at home, such as an automation.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 17:** List rooms, List states, Search states, Get state, List services, List events, List calendars, List calendar events, Get config, Get history, List logbook, Get camera snapshot, Render template, Get error log, List todo items, List helpers, List notification targets.

**Writes, 17,** with the careful words in brackets: Control light, Activate scene (Can open a lock), Set state (Can set off automations), Control switch (Can open a gate), Control climate (Changes the heating), Run script (Can open a lock), Call service (Can open a lock), Trigger automation (Can open a lock), Add todo item, Update todo item, Remove todo item (Deletes), Set helper (Can set off automations), Switch automation (Can stop automations), Create calendar event (Others may see it), Send notification (Sends to other people), Control cover (Opens a door), Control lock (Opens a lock).

**One tool can call any action,** and Home Assistant has 1,160 of those for 367 kinds of devices and services. His home only has the ones for what he owns.

## What the API has beyond that

**How to read it:** "5 of 9" means that our tools use 5 of the 9 calls in that area.

| Area                                | We use                | What it could do                                                                                                               | Pick                                                                                                                                            |
| ----------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **Keys and sign-ins**               | 34 unofficial         | Make a key that lasts for years, end sign-ins, change a password                                                               | **Never.** It hands out a key, or locks him out                                                                                                 |
| **People**                          | 5 unofficial          | Add and remove people                                                                                                          | **Never.** Lets somebody in                                                                                                                     |
| **Automations, scripts and scenes** | 30 unofficial         | New: read one, write one, see why one ran or didn't. Also: delete one, ready-made ones from others                             | **Add.** Today a tool can only start one, or switch it on and off. Whoever wants another one has to build it by hand                            |
| **Checking the settings**           | 0 of 1, 16 unofficial | New: check the settings for mistakes, see what needs repair. Also: more or fewer lines in the log, a full report on one device | **Add.** Only looking. Those reports can hold private things                                                                                    |
| **Backups**                         | 18 unofficial         | Make, download, bring back and delete one                                                                                      | **Never.** A backup has every password in it, and bringing one back replaces everything. When the last one was made is among the states already |
| **States and events**               | 5 of 9, 18 unofficial | See what everything at home says, set a state. Also: send an event, listen all the time                                        | **Have it.** A tool answers once, so listening doesn't fit. An event can set off anything                                                       |
| **Doing something**                 | 2 of 2, 13 unofficial | Lights, heating, covers, locks, scenes, and any other action                                                                   | **Have it.** Complete: one tool can call any action that his home has                                                                           |
| **Texts with values in them**       | 1 of 1, 3 unofficial  | Work something out from all states                                                                                             | **Have it.** Complete                                                                                                                           |
| **What happened before**            | 3 of 3, 27 unofficial | States, events and errors of the last days. Also: numbers over years, clear old ones                                           | **Have it.** Clearing can't be undone                                                                                                           |
| **Calendars and lists**             | 2 of 2, 20 unofficial | See, add, tick off. Also: change and delete events                                                                             | **Have it.** Changing and deleting events is left out on purpose                                                                                |
| **Cameras, pictures, music**        | 1 of 1, 33 unofficial | Take a picture. Also: watch live, look through music and recordings                                                            | **Have it.** A live address lets whoever has it watch                                                                                           |
| **Rooms, names and labels**         | 32 unofficial         | List rooms. Also: make one, put a device in it, rename things, see what depends on what                                        | **Only if he uses it.** Renaming breaks automations that go by the old name                                                                     |
| **Pages with buttons (dashboards)** | 12 unofficial         | Read one and change it                                                                                                         | **Only if he uses it.** A change replaces the whole page. It could come after automations                                                       |
| **Voice and assistants**            | 0 of 1, 37 unofficial | Say a sentence and Home Assistant does it, decide what voice can reach                                                         | **Better not.** Our tools do this directly. A sentence can be understood wrong                                                                  |
| **Energy**                          | 6 unofficial          | See what uses how much, set up the energy page                                                                                 | **Only if he uses it.** The numbers are among the states                                                                                        |
| **The system, and new devices**     | 128 unofficial        | Add a device or a service, install things, open the home to the internet, restart                                              | **Better not.** Can let somebody in or lock him out. New devices want passwords that no agent should have                                       |
| **What single devices bring along** | 225 unofficial        | Pair a Zigbee device, change how a Z-Wave one works, and the like for 40 kinds in all                                          | **Only if he uses it.** Each is for one kind of device                                                                                          |

"6 unofficial" means that Home Assistant's source has 6 more calls there. Its documentation for others doesn't have them, and an update can change them. There are 657 in all, and some may be missing.

## What I'd add

| Tool                                        | Column | Careful words   | Needs                               |
| ------------------------------------------- | ------ | --------------- | ----------------------------------- |
| Read an automation, a script or a scene     | Reads  | none            | his user has to be an administrator |
| See why an automation ran, or why it didn't | Reads  | none            | the same                            |
| Check the settings for mistakes             | Reads  | none            | the same                            |
| See what Home Assistant wants repaired      | Reads  | none            | the same                            |
| Write an automation, a script or a scene    | Writes | Can open a lock | the same                            |

**When:** Tools that only look can come now. What changes something comes once workers have sign-ins of their own, [step 5](../../roadmap.md#by-hand-in-this-order). That's in [the decisions](../../decisions.md#december-25-2026), as Claude's pick.

**Rights:** the sign-in that he has does all of this, if his user is an administrator there. Some tools need that already.

**Only the check for mistakes is documented.** The other four go the way that Home Assistant's own pages go. Our connector can talk to it that way already, for texts with values.

**Two things that a tool has to keep:** an automation can hold the address of a webhook, and whoever has that can start it. So the tool hides it. And writing one belongs on **Ask** from the start, like running a script does today, because it can open a lock at night when nobody looks.

## The five that would help runners most

|     | Tool                                            | Without it                                                                           |
| --- | ----------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | **Write an automation, a script or a scene**    | He clicks it together in Home Assistant, or pastes in what an agent wrote            |
| 2   | **See why an automation ran, or why it didn't** | He opens it in Home Assistant, looks at its last run and describes that to the agent |
| 3   | **Read an automation, a script or a scene**     | He copies it out, so that an agent can change it                                     |
| 4   | **Check the settings for mistakes**             | He presses the button for it before a restart                                        |
| 5   | **See what Home Assistant wants repaired**      | He finds it in the settings, or doesn't                                              |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script looked for each address in the code of our tools, and our own tests ran 30 of the 34 tools and wrote down the same ones. The other four were only read in the code.
- **Documented:** the 20 calls on [Home Assistant's page for its REST API](https://developers.home-assistant.io/docs/api/rest), as it was on December 25, 2026.
- **Unofficial:** a script went through the source of version 2026.12.3 and counted each command and each address that it declares. A few are put together while it runs, so they can be missing.
