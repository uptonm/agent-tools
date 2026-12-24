# Agent Tools

One set of tools for every agent, used from the command line or from the cloud.

## Connectors

- You connect a service with **one button**.
- The site never asks for its own keys.

| Service | Reached |
| --- | --- |
| GitHub, Linear, Google | From the cloud |
| UniFi, Sonos, Home Assistant | Through Home Connection |

## Approvals

A change marked *Ask me* waits for you.

1. You approve it on the site.
2. It runs once, or not at all.
3. It expires after 24 hours.

## Design

Every page uses the approved design. Logos are always one color.

## Releases

The build on `main` always passes. Every machine updates with one command:

```sh
agent-tools upgrade
```
