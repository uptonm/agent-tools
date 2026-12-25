# Spotify

28 tools today. They use 29 of the 55 calls in the API. Worth adding: **none** for now. Music doesn't help a runner build anything.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 15:** Search, Get track, Get album, Get artist, Get playlist, List album tracks, List artist albums, List playlist tracks, Get playback, List devices, Get queue, List my playlists, List liked songs, List saved albums, List followed artists.

**Writes, 13,** with the careful words in brackets: Play music, Pause music, Skip to the next track, Skip to the previous track, Set volume, Add to queue, Move playback, Create playlist, Update playlist (Others may see it), Add to playlist (Others may see it), Remove from playlist (Takes songs out), Save to my library, Remove from my library (Takes songs out).

## What the API has beyond that

**How to read it:** "10 of 14" means that our tools use 10 of the 14 calls in that area.

| Area                                   | We use   | What it could do                                                                                            | Pick                                                                           |
| -------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **What's playing, and controlling it** | 10 of 14 | Play, pause, skip, volume, queue, move to another device. New: shuffle, repeat, jump to a place in the song | **Only if he uses it.** The right for it is given. One tool could do all three |
| **What he heard lately and most**      | 0 of 2   | The last 50 songs, and his favorites of the last weeks, months or years                                     | **Only if he uses it.** Needs two new rights, so he'd have to connect again    |
| **Search, songs, albums and artists**  | 6 of 9   | Find them and look at one. Also: several at once                                                            | **Have it.** Complete for one person's app                                     |
| **Playlists**                          | 7 of 8   | List, make, rename, add and take out songs. Also: sort one again, or replace everything in it               | **Have it.** Replacing would lose the old list                                 |
| **Pictures of playlists**              | 0 of 2   | Put a picture on a playlist                                                                                 | **Only if he uses it.** Needs a new right                                      |
| **Podcasts and audiobooks**            | 0 of 13  | Find them, list the saved ones and what's new in them                                                       | **Only if he uses it.** Our tools leave podcasts out of playlists too          |
| **Saved songs, albums and artists**    | 6 of 6   | List, save, take out                                                                                        | **Have it.** Complete                                                          |
| **His profile**                        | 0 of 1   | His name                                                                                                    | **Better not.** Nobody needs it                                                |

## What I'd add

Nothing for runners. The two columns stay as they are.

**One more reason to wait:** [Spotify's policy](https://developer.spotify.com/policy) forbids building an AI agent with its service. Mike decided on December 24, 2026 to use it anyway. Spotify can block the app any day, and then the work on new tools is lost.

## What would help him most

None of these helps a runner. If he wants more music from his assistants, this is the order that I'd take:

|     | Tool                                                 | Without it                                       |
| --- | ---------------------------------------------------- | ------------------------------------------------ |
| 1   | **Shuffle, repeat, and jump to a place in the song** | He taps it in the app                            |
| 2   | **What he heard lately and most**                    | He looks it up in the app, or says what he likes |
| 3   | **Follow podcasts, and list new episodes**           | He looks it up in the app                        |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script ran 26 of the 28 tools in our own tests, against the pretend Spotify, and wrote down every call. The other two, for saved albums and followed artists, were read from the code. Signing in isn't counted.
- **Spotify's side:** its own OpenAPI description, version 1.0.0, from its developer site. It describes the API for one person's app, which is ours. Registered businesses get more. One count for each path and method.
