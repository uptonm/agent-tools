/* What the CLI prints, as plain text. No line is longer than 50 letters, so it fits a phone. */
export const TERMINALS = {
  "add-claude-code": `$ agent-tools agent add claude-code
Looking at this machine. Nothing is changed yet.
  ok    MacBook is Guarded
  ok    Claude Code v2.4 is installed
  note  It runs under your user, mike
        So it can reach the other sign-ins under
        mike: Codex and Unnamed.

This will be made:
  1. A sign-in   Claude Code on MacBook
  2. One line    in ~/.claude/settings.json, so
                 that Claude Code says its name

Go on? [y/N] y

Open this link and choose what it may do:
  https://tools.example.com/add/KTRV-MWQD
Check that the page shows this code: KTRV-MWQD
Waiting for you to allow it...
  done  Allowed, from the preset Standard.
  done  From its next start, it says its name.

Claude Code on MacBook is in.`,

  "add-codex": `$ sudo -u codex agent-tools agent add codex
Looking at this machine. Nothing is changed yet.
  ok    boris is Separate
  ok    Codex v0.98 is installed
  ok    It runs under its own user, codex
  ok    codex can't become root
  ok    codex can't read another sign-in here

This will be made:
  1. A sign-in   Codex on boris
Everything that runs as codex will be Codex.
Nothing else changes.

Go on? [y/N] y

Open this link and choose what it may do:
  https://tools.example.com/add/QHPD-XWLT
Check that the page shows this code: QHPD-XWLT
Waiting for you to allow it...
  done  Allowed, from the preset Look only.

Codex on boris is in.`,

  "add-t3-code": `$ agent-tools agent add t3-code
Looking at this machine. Nothing is changed yet.
  ok    This is a container on boris
  ok    No sign-in is in here
  ok    Nothing in here can reach Docker on boris
  note  /srv/projects is shared in from boris
        No sign-in is in it. Keep it that way.

This will be made:
  1. A sign-in   T3 Code on boris
Everything in this container will be T3 Code.
Nothing else changes.

Go on? [y/N] y

Open this link and choose what it may do:
  https://tools.example.com/add/BNVC-RJHF
Check that the page shows this code: BNVC-RJHF
Waiting for you to allow it...
  done  Allowed, from the preset Builder.

T3 Code on boris is in.`,

  you: `$ agent-tools who
MacBook is Guarded. On it:
  You          by Touch ID, one command at a time
  Claude Code  shares your user
  Codex        shares your user
  Unnamed      every call without a name
This call is from Unnamed.

$ agent-tools linear list-my-issues
3 issues
  ACM-212  Move the status page      In progress
  ACM-208  Rotate the deploy key     Todo
  ACM-197  Dark mode for invoices    Todo

$ agent-tools cloudflare update-dns-record \\
    --zone example.com --name www \\
    --content 203.0.113.7 --confirm
Unnamed may not change Cloudflare by itself.
Touch ID runs it as you. Ctrl-c stops it.
  done  Ran as you. www now points to 203.0.113.7.

$ agent-tools cloudflare delete-dns-record \\
    --zone example.com --name old --confirm
Deleting always asks on your phone, for you too.
Waiting in Approvals...
  done  You approved. old.example.com is deleted.`,

  agent: `$ agent-tools who
This call is from Claude Code on MacBook.

$ agent-tools linear list-my-issues
3 issues
  ACM-212  Move the status page      In progress
  ACM-208  Rotate the deploy key     Todo
  ACM-197  Dark mode for invoices    Todo

$ agent-tools cloudflare update-dns-record \\
    --zone example.com --name www \\
    --content 203.0.113.7 --confirm
Claude Code on MacBook has to ask first.
Waiting in Approvals for the owner, up to 24h.
  done  The owner approved.
        www now points to 203.0.113.7.

$ agent-tools google gmail-list-messages
Gmail is off for Claude Code on MacBook.
Only the owner can change that, on Agents.

$ agent-tools me cloudflare update-dns-record \\
    --zone example.com --name www \\
    --content 198.51.100.9 --confirm
That's for the owner. Touch ID is asking on the
screen, and says what would run.
Nobody touched in 60 seconds. Nothing ran.
Activity keeps that Claude Code tried.`,

  empty: `$ agent-tools who
Nobody is signed in on this machine.
  For an agent   agent-tools agent add <name>
  For yourself   agent-tools login

$ agent-tools linear list-my-issues
This machine is signed out. Run: agent-tools login`,

  check: `$ agent-tools check
Looking at boris. Nothing is changed.
  ok    Your sign-in: only mike can read it
  ok    Claude Code: its own user, claude,
        without sudo
  ok    T3 Code: its own container,
        without Docker
  no    Scout: its user, scout, is in the
        group sudo
        Whoever can become root can read every
        sign-in here, yours too.
  ok    Home Connection: its own user,
        agent-tools

boris was Separate. It counts as Open now:
Scout can do everything that you can.

To close it, take scout out of the group sudo,
then run this again. Or disconnect Scout:
  https://tools.example.com/machines/boris`,
};
