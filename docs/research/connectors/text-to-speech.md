# Text to speech

1 tool today. There's no service behind it and no key: it starts a program on the machine that calls it, `say` on a Mac and `espeak-ng` on Linux. It uses 4 of the 39 options of `espeak-ng`. Worth adding: **none** for now. It turns text into a sound file, mostly for a Sonos speaker.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 1:** Synthesize speech.

**It isn't a connector.** It runs on the machine that calls it, so it's not in the hosted app, and Off, Ask and Allow don't apply to it.

## What `espeak-ng` has beyond that

**How to read it:** "2 of 11" means that our tools use 2 of the 11 options in that area.

| Area                         | We use  | What it could do                                                                 | Pick                                                                          |
| ---------------------------- | ------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **Playing on that machine**  | 0 of 1  | Say it out loud right there                                                      | **Better not.** Nobody is there to hear it                                    |
| **How it sounds**            | 2 of 11 | Choose the voice and how fast. Also: how high, how loud, longer breaks           | **Have it.** Covers the usual                                                 |
| **Text in, sound out**       | 2 of 8  | Turn text into a file. Also: cut a long one into parts, follow marks in the text | **Have it.** Up to about four minutes is enough to say something on a speaker |
| **Which voices there are**   | 0 of 5  | List them                                                                        | **Only if he uses it.** `espeak-ng --voices` shows them                       |
| **How words are pronounced** | 0 of 9  | Write down the sounds of a word                                                  | **Better not.** For people who work on voices                                 |
| **Making a voice**           | 0 of 5  | Build one from files                                                             | **Better not.** For people who work on voices                                 |

## What I'd add

**Why nothing:** runners build things, and don't have to speak. Agents reach him only through Agent Tools' own notifications, as he decided. Neither `espeak-ng` nor `lame`, which it needs too, is installed on the machine where the queue runs its workers.

**A nicer voice** would come from a service on the internet. That mostly costs money and needs a new key, so it's only worth a look if he asks for it.

## What would help him most

Nothing here.

## How this was counted

- **Our side:** a script looked in our code for each option that we give to `espeak-ng`.
- **Its side:** a script counted the options in [the manual of `espeak-ng`](https://github.com/espeak-ng/espeak-ng/blob/master/src/espeak-ng.1.ronn), as it was on December 25, 2026: 39. `say` on a Mac has others, and they weren't counted.
