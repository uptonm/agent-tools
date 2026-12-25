# Sonos

50 tools today. They use 48 of the 207 calls that the speakers take. Worth adding: **none** for now. Speakers don't help a runner build anything.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 20:** List players, Get player, List groups, Get group, Get now playing, Get volume, Get group volume, List queue, List favorites, List playlists, Get playlist, Get play mode, Get sleep timer, Get eq, Browse library, Search library, List music services, List spotify accounts, List alarms, Get alarm.

**Writes, 30,** with the careful words in brackets: Join group, Leave group, Group all rooms, Ungroup all rooms, Resume playing, Pause, Skip to the next track, Skip to the previous track, Jump in a track, Set volume, Set mute, Set group volume, Set group mute, Clear queue (Can't be undone), Remove from queue, Save queue, Play favorite, Play playlist, Play line in, Set play mode, Set sleep timer, Set eq, Create alarm (Plays out loud later), Update alarm (Plays out loud later), Enable alarm (Plays out loud later), Disable alarm (Won't wake you), Delete alarm (Deletes), Play a link (Plays any link), Add to queue (Plays any link), Play a sound over the music (Plays any link).

**All of it is on Allow** for a new agent, also the Writes. A new tool would be, too. In the preset **Builder,** which is for code, the home is off.

## What a speaker has beyond that

**How to read it:** "4 of 7" means that our tools use 4 of the 7 calls in that area.

| Area                                  | We use   | What it could do                                                                                  | Pick                                                                                              |
| ------------------------------------- | -------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Accounts of music services**        | 0 of 15  | Add and remove an account, such as Spotify's, get its sign-in                                     | **Never.** It hands out a sign-in                                                                 |
| **Alarms**                            | 4 of 7   | List, make, change, delete. Also: snooze one that rings                                           | **Only if he uses it.** Snoozing is missing. The app does it, and so does a press on the speaker  |
| **Clock and time zone**               | 0 of 13  | Set the time and the time zone of all speakers                                                    | **Better not.** A wrong one moves every alarm                                                     |
| **What's playing**                    | 14 of 29 | Play, pause, skip, jump, shuffle, repeat                                                          | **Have it.** Complete                                                                             |
| **The queue, and playlists of Sonos** | 4 of 22  | See, add, take out, clear, save. Also: put it in another order, change a saved playlist           | **Only if he uses it.** The order is missing. Taking a song out and adding it again does the same |
| **Sleep timer**                       | 2 of 2   | See and set it                                                                                    | **Have it.** Complete                                                                             |
| **Rooms together**                    | 2 of 11  | Group rooms, take one out. Also: hand the music to another room, so that the first one goes quiet | **Only if he uses it.** Handing over takes two calls today: join, then leave                      |
| **Volume and sound**                  | 17 of 34 | Volume, mute, bass, treble, and more. Also: get louder slowly                                     | **Have it.** Covers the usual                                                                     |
| **Finding music**                     | 2 of 13  | Favorites, playlists, his own music at home, services                                             | **Have it.** Complete                                                                             |
| **His music library**                 | 0 of 8   | Look for new files, delete an entry                                                               | **Better not.** Deleting favorites and playlists can't be undone                                  |
| **Line in**                           | 0 of 7   | How loud a record player comes in, pass it on to other rooms                                      | **Only if he uses it.** Playing it is there already                                               |
| **Light and buttons on the speaker**  | 1 of 5   | Turn the light off, lock the buttons                                                              | **Only if he uses it.** Seeing the light is there already                                         |
| **Remote of the TV**                  | 0 of 8   | Teach a soundbar the TV's remote                                                                  | **Better not.** He does it once, with the remote in his hand                                      |
| **Setup of the rooms**                | 2 of 23  | Rename a room, make a stereo pair, add a subwoofer                                                | **Better not.** He does it once, and stands in the room                                           |
| **Updates and reports**               | 0 of 10  | Start an update, send a report to Sonos                                                           | **Better not.** A report leaves the house. An update stops the music                              |

**None of this is official.** The speakers at home answer whoever is on the network, without a key, and Sonos doesn't document it. An update can change it. The official way goes through Sonos's cloud with a sign-in. We don't use that, and it isn't counted here.

## What I'd add

Nothing for runners. If a worker should tell him something, that goes through [Agent Tools' own notifications](../../specs/messages.md), and not over a speaker.

## What would help him most

None of these helps a runner. If he wants more from his assistants, this is the order that I'd take:

|     | Tool                                                     | Without it                                                                   |
| --- | -------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | **Hand the music to another room**                       | An agent does it in two steps already. As one tool, nothing stops in between |
| 2   | **Snooze an alarm**                                      | He presses the speaker, or opens the app                                     |
| 3   | **Turn off the light and lock the buttons of a speaker** | He does it in the app                                                        |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script ran each of the 50 tools in our own tests, against pretend speakers, and wrote down every call.
- **Sonos's side:** there's no official list. A script counted what 18 speakers of others said about themselves, in `svrooij/sonos-api-docs` on GitHub. The oldest is from 2021, the newest from July 2026. No single model takes all 207, and his may take fewer.
