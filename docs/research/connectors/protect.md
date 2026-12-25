# UniFi Protect

38 tools today. They use 23 of the 83 calls in the API. Worth adding: **none** for now. Cameras at home don't help a runner build anything.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 27:** List cameras, Get camera, List liveviews, Get liveview, List events, List detections, Get event, Take snapshot, Get nvr, List lights, Get light, List sensors, Get sensor, List doorlocks, Get doorlock, List chimes, Get chime, List viewers, Get viewer, List bridges, Get bridge, List ringtones, List users, Get user, List groups, Get group, List alarm profiles.

**Writes, 11,** with the careful words in brackets: Move camera (Changes what it sees), Set infrared (Changes what it sees), Set spotlight (Others see it), Open talkback (Others hear it), Turn on light (Others see it), Turn off light (Others see it), Toggle light (Others see it), Set doorbell message (Others see it), Set chime volume (Can mute the doorbell), Arm alarm (Can set off alarms), Disarm alarm (Turns the alarm off).

**Everything here is off** for a new agent until he turns it on. Reads show every camera.

**Two ways in:** the official API with a key, and the one that Protect's own app uses, with a user. That second one isn't documented, and an update can break it. Our tools use 10 of its addresses, such as those for past events and for turning a camera.

## What the API has beyond that

**How to read it:** "1 of 3" means that our tools use 1 of the 3 calls in that area.

| Area                                           | We use                | What it could do                                                                                 | Pick                                                                                     |
| ---------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| **Microphone off for good**                    | 0 of 1                | Turn off a camera's microphone so that nobody can turn it on again                               | **Never.** Can't be undone. Left out on purpose                                          |
| **Live video**                                 | 0 of 3                | Make an address that shows a camera live, and take it away                                       | **Never.** Whoever has the address can watch                                             |
| **Turning cameras**                            | 1 of 3, 2 unofficial  | Turn one in steps, or back home. Also: go to a saved place, start and stop a round               | **Only if he uses it.** Only for cameras that can turn                                   |
| **Cameras**                                    | 4 of 5, 1 unofficial  | See them, take a picture, message on the doorbell, talk through one. Also: change their settings | **Have it.** Covers the usual. A changed setting can blind a camera                      |
| **Events and recordings**                      | 0 of 3, 4 unofficial  | List what happened. New: the picture of an event, a piece of a recording                         | **Only if he uses it.** Unofficial. A picture from the camera as of now is there already |
| **Alarm**                                      | 7 of 14               | See the ways to arm it, arm, disarm. Also: make, change and delete one                           | **Have it.** Making and changing is left out on purpose                                  |
| **Setting off an alarm from outside**          | 0 of 1                | Start whatever he set up in the alarm manager                                                    | **Better not.** What happens is up to a setting that the agent doesn't see               |
| **Lights, sensors, chimes, displays, bridges** | 7 of 15, 3 unofficial | See them, switch lights, volume of a chime. Also: change sensors and displays                    | **Have it.** Covers the usual                                                            |
| **Views with several cameras**                 | 1 of 4                | See them. Also: make and change one                                                              | **Have it.** Looking is enough                                                           |
| **Sirens and speakers**                        | 0 of 11               | New: see them. Also: play and stop one, set how loud                                             | **Only if he uses it.** If he has one. Playing one wakes the house                       |
| **Switches, key fobs, alarm hubs**             | 0 of 14               | New: see them. Also: switch what's connected to them                                             | **Only if he uses it.** A switch can open a gate                                         |
| **People**                                     | 1 of 4                | See who can use Protect. Also: people from UniFi Identity                                        | **Have it.** Changing them is left out on purpose                                        |
| **The recorder**                               | 2 of 2, 4 unofficial  | See its state. Also: restart it, change its settings                                             | **Have it.** While it restarts, nothing gets recorded                                    |
| **Devices as a whole**                         | 6 unofficial          | Take one in, throw one out, restart one                                                          | **Better not.** He stands next to it for that anyway                                     |
| **Keys**                                       | 1 unofficial          | Make a new key for Protect                                                                       | **Never.** It hands out a key                                                            |
| **Pictures and sounds for devices**            | 0 of 2                | Put a sound or picture on the console                                                            | **Only if he uses it.** For doorbells with a screen                                      |
| **Cash registers**                             | 0 of 1                | Show what was sold next to the video                                                             | **Never.** For shops                                                                     |

"2 unofficial" means that a program made by others has 2 things that the undocumented way can do there. There are 21 in all, and that list has gaps. How many of those we use isn't counted.

## What I'd add

Nothing for runners, and I'd leave it off for them. A worker that something misled shouldn't see his home.

## What would help him most

None of these helps a runner. If he wants more from his assistants, this is the order that I'd take:

|     | Tool                                  | Without it                                                                |
| --- | ------------------------------------- | ------------------------------------------------------------------------- |
| 1   | **See sirens, speakers and switches** | He opens Protect. Only worth it if he has any                             |
| 2   | **Get the picture of an event**       | He opens the event in Protect. An agent can only take a picture as of now |
| 3   | **Send a camera to a saved place**    | He does it in the app. Our tool only turns in steps, or back home         |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script ran each of the 38 tools in our own tests, against the pretend Protect, and wrote down every call. It then looked each one up in the description.
- **Official:** Protect's own OpenAPI description, version 7.4.119, the newest on developer.ui.com. His console may run an older one, with fewer calls. One count for each path and method.
- **Unofficial:** the functions of `uilibs/uiprotect` on GitHub that ask the recorder something in the undocumented way, counted by a script.
