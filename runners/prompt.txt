You have sudo on Boris, Mike's home server. Set up GitHub Actions runners here: each job of Mike's private repos gets a fresh virtual machine in LXD, which is thrown away afterwards. Everything is written already, and comes with a script that does it in steps. You run the steps, check each one, and stop when something isn't as described.

RULES
- Never open, print, copy or move /var/lib/runners/app.key. It's a strong key. Nobody needs to see it, not you and not Mike.
- Change nothing else on Boris: no other machine in LXD, above all not T3 Code's, and no network, firewall, update or restart that isn't named here.
- If a step says STOP, or something differs from what's written here, stop. Tell Mike in one or two plain sentences what's different, and what you'd do.
- Ask Mike only where it says ASK MIKE, one thing at a time, in plain words. He's on his phone.
- Run every command as root. After each step, say in one line that it's done.

1. GET THE FILES
They're in T3 Code's virtual machine on this server. Find its name in `lxc list --all-projects`. If it isn't in the project "default", add `--project <its project>` to the second command.
  install -d -m 0700 /root/runners-setup && cd /root/runners-setup
  lxc file pull <name>/home/t3code/boris-runners/runners.tar.gz .
  sha256sum runners.tar.gz
It has to be exactly:
  @SHA256@
If it isn't, stop. Otherwise:
  tar -xzf runners.tar.gz && cd runners
Read README.md, setup.sh and everything in lib/ and units/ before you go on. If something in there does more than the README says, stop.

2. LOOK FIRST
  ./setup.sh look
It changes nothing. Stop if it ends with STOP. Also check:
- LXD is 5.21.11 or newer, or 6.10.3 or newer. If it's older, stop: ask Mike whether you may run `snap refresh lxd`, and say that T3 Code's machine might restart.
- "Room for runners" is what the runners may take. Remember that number.
- If ufw or another firewall is active, say so. The script puts in what Docker and ufw need.

3. PROGRAMS AND SETTINGS
  ./setup.sh files
Then set `memory_gb` in /etc/runners/runners.conf to the number from step 2, but to 40 at most. That's the only number for memory. Each job takes 4.5 of it. Check: `./setup.sh files` again says how many machines fit. It has to be at least 1.

4. A PROJECT AND A DISK IN LXD
  ./setup.sh lxd
Check: `lxc storage list` has "runners" with the state CREATED, and `lxc list --all-projects` shows the other machines as before. If the kind "lvm" fails, undo with `lxc storage delete runners` and stop.

5. THE FIREWALL
  ./setup.sh firewall
Check: `nft list table inet runners` shows the rules, and the other machines still reach the internet: `lxc exec <name of T3 Code's machine> -- curl -sI https://github.com | head -1`.

6. THE IMAGE
  ./setup.sh image
It takes 10 to 20 minutes. Follow it with `journalctl -u runners-image -n 20 --no-pager` every few minutes. It has to end with "From inside, nothing at home answers." That's the proof that a job can't get into the home network. If it ends with "No new image", stop, and tell Mike the lines above it.

7. THE KEY, WITH MIKE
Take the address of Boris that Mike's phone can open: the one from `tailscale ip -4` if Tailscale is here, otherwise the one on the home network. If ufw is active, allow port 8765 for now: `ufw allow proto tcp to <address> port 8765`.
  ./setup.sh app <address>
ASK MIKE, with the address that it prints: "Open this on your phone, in the browser. Press Go to GitHub, then the green button there. On the next page, press Choose on GitHub, pick Only select repositories and agent-tools, and press Install. Tell me when you're done." The page works for half an hour. The key goes straight from GitHub to Boris.
Then take the ufw rule away again, if you made one, and check:
  ./setup.sh app-check
It has to say that the key is "runners, 400", and that uptonm/agent-tools is private and the app is let in.

8. TELLING MIKE WHEN IT'S BROKEN
ASK MIKE: "Shall Uptime Kuma tell you when the runners are broken? If yes: Add New Monitor, type Push, heartbeat interval 120 seconds, Save, and send me the Push URL." If he says yes, put the address after `uptime_kuma =` in /etc/runners/runners.conf, without the "?" and what follows it. If he says no, leave it empty.

9. START
  ./setup.sh start
Check: it says "All right." Then `systemctl is-enabled runners runners-firewall runners-helper.socket runners-image.timer` says "enabled" four times. Two minutes later, `runners` still says "All right."

10. TELL MIKE
"The runners are ready, and N jobs can run at once. Nothing uses them yet: tell Claude." Claude then switches Agent Tools over. Leave /root/runners-setup where it is.

TO UNDO ALL OF IT, at any point:
  cd /root/runners-setup/runners && ./setup.sh undo
It only takes away what it made, with the key. Check that `lxc list --all-projects` shows the other machines as before. Then tell Mike to delete the app on GitHub: Settings > Developer settings > GitHub Apps.
