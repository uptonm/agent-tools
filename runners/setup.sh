#!/bin/bash
# Sets the runners up on this computer, in steps. As root. Each step can run
# again: it only makes what's missing. `undo` takes everything away.
#
#   setup.sh look              only looks: is this computer as expected?
#   setup.sh files             the user, the programs and the settings
#   setup.sh lxd               a project and a disk of a fixed size, in LXD
#   setup.sh firewall          keeps runners out of the home network
#   setup.sh image             the image that jobs start from. 10 to 20 minutes
#   setup.sh app <address>     a page on which the app on GitHub is made
#   setup.sh app-check         is the key here, and does GitHub take it?
#   setup.sh start             starts the service
#   setup.sh undo              takes all of it away
set -euo pipefail
export LC_ALL=C PATH=/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin
here=$(dirname "$(readlink -f "$0")")
lib=/usr/local/lib/runners
mark="Made by runners/setup.sh"
ours=/etc/runners/made-by-setup
POOL_DRIVER=${POOL_DRIVER:-lvm}
POOL_GB=${POOL_GB:-120}

say() { printf '%s\n' "$*"; }
stop() { printf 'STOP: %s\n' "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || stop "this needs root"
# `lxc ... create` reads settings from its input, and would wait for them for ever.
exec < /dev/null

has_our_mark() { lxc "$1" show "$2" 2>/dev/null | grep -qF "$mark"; }
is_there() { lxc "$1" show "$2" > /dev/null 2>&1; }

# What has our names and isn't from here. `undo` would take it away, so nothing starts.
strangers() {
  [ ! -e $ours ] || return 0
  for there in $lib /usr/local/bin/runners /etc/runners /var/lib/runners /etc/systemd/system/runners*; do
    [ ! -e "$there" ] || say "$there"
  done
  ! id runners > /dev/null 2>&1 || say "the user runners"
  ! nft list table inet runners > /dev/null 2>&1 || say "the nftables table inet runners"
  ip -o link | sed -n 's/^[0-9]*: \(runner[^:@]*\).*/the network card \1/p'
}

look() {
  wrong=0
  odd() { say "  ODD: $*"; wrong=1; }

  say "System: $(sed -n 's/^PRETTY_NAME="\(.*\)"/\1/p' /etc/os-release), kernel $(uname -r), $(uname -m)"
  [ "$(uname -m)" = x86_64 ] || odd "this isn't an x64 computer"
  [ "$(printf '%s\n' 6.1 "$(uname -r)" | sort -V | head -n 1)" = 6.1 ] ||
    odd "the firewall's rules need Linux 6.1 or newer"
  [ -e /dev/kvm ] || odd "it has no /dev/kvm, so no fast virtual machines"
  for program in python3 nft ip curl openssl systemctl lxc; do
    command -v $program > /dev/null || odd "$program is missing"
  done
  python3 -c 'import sys; sys.exit(sys.version_info < (3, 9))' || odd "Python is older than 3.9"

  say "LXD: $(lxc version 2>/dev/null | tr '\n' ' ')"
  snap list lxd 2>/dev/null | tail -n 1 | sed 's/^/  snap: /' || true
  version=$(lxc query /1.0 2>/dev/null | sed -n 's/.*"server_version": *"\([0-9.]*\)".*/\1/p')
  case $version in 5.21.*) needs=5.21.12 ;; *) needs=6.10.4 ;; esac
  [ "$(printf '%s\n' "$needs" "$version" | sort -V | head -n 1)" = "$needs" ] ||
    odd "LXD ${version:-(no answer)} misses important fixes from December 18, 2026. $needs has them"
  say "Machines in LXD, with the memory that each may take:"
  lxc list --all-projects -f csv -c nst,limits.memory 2>/dev/null | sed 's/^/  /'

  # What other machines may take counts as taken, also if they don't use it yet.
  total=$(awk '/^MemTotal/ {print int($2 / 1024)}' /proc/meminfo)
  used=$((total - $(awk '/^MemAvailable/ {print int($2 / 1024)}' /proc/meminfo)))
  in_machines=$({ ps -C qemu-system-x86_64 -o rss= || :; } | awk '{t += $1} END {print int(t / 1024)}')
  promised=$(for project in $(lxc project list -f csv 2>/dev/null | cut -d, -f1 | sed 's/ (current)//'); do
    [ "$project" = runners ] || lxc list --project "$project" type=virtual-machine -f csv -c limits.memory
  done | awk '
    /GiB$/ {t += $1 * 1024; next} /MiB$/ {t += $1; next} /GB$/ {t += $1 * 954; next}
    /MB$/ {t += $1 * 0.954; next} {t += 1024} END {print int(t)}')
  outside=$((used > in_machines ? used - in_machines : 0))
  room=$(((total - promised - outside - 3072) / 1024))
  say "Room for runners: $room GB. That's $((total / 1024)) GB, without $((promised / 1024)) GB for the other"
  say "  machines, $((outside / 1024)) GB for everything else, and 3 GB to spare."
  [ $room -ge 5 ] || odd "that isn't enough for one job"
  say "Memory in GB: $(free -g | awk '/^Mem/ {print $2" in all, "$7" to spare now"}')"
  say "Processor: $(nproc) threads, $(lscpu | sed -n 's/^Model name: *//p')"
  say "Disk for LXD: $(df -BG --output=avail /var/snap/lxd/common 2>/dev/null | tail -n 1 | tr -d ' ') free"
  avail=$(df -BG --output=avail /var/snap/lxd/common 2>/dev/null | tail -n 1 | tr -dc 0-9)
  [ "${avail:-0}" -ge $((POOL_GB + 60)) ] || odd "less than $((POOL_GB + 60)) GB are free"

  if ip -4 route | grep -q '^10\.214\.' && ! ip -4 route | grep '^10\.214\.' | grep -q ' dev runner'; then
    odd "something here uses 10.214.x.x already"
  fi
  while read -r there; do
    [ -z "$there" ] || odd "$there is there already, and isn't ours"
  done < <(strangers)
  if is_there project runners && ! has_our_mark project runners; then
    odd "LXD has a project runners that isn't ours"
  fi
  if is_there storage runners && ! has_our_mark storage runners; then
    odd "LXD has a storage pool runners that isn't ours"
  fi

  say "Other firewalls:"
  systemctl is-active --quiet docker && say "  Docker runs here"
  command -v ufw > /dev/null && say "  $(ufw status | head -n 1)"
  systemctl is-active --quiet firewalld && odd "firewalld runs here, and this was never tried with it"
  command -v iptables > /dev/null && iptables -S 2>/dev/null | grep -- '^-P' | sed 's/^/  /'
  [ $wrong = 0 ] || stop "something is different from what was expected"
  say "Nothing odd."
}

files() {
  [ -z "$(strangers)" ] || stop "there's something with our names that isn't ours: $(strangers | paste -sd,)"
  install -d -m 0755 /etc/runners
  echo "$mark" > $ours
  id runners > /dev/null 2>&1 ||
    useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin runners
  # Everything that runs belongs to root, and nobody else can change it.
  rm -rf $lib.new
  install -d -m 0755 $lib.new $lib.new/image
  install -m 0644 "$here"/lib/*.py $lib.new/
  install -m 0755 "$here"/lib/firewall.sh $lib.new/
  install -m 0644 "$here"/image/* $lib.new/image/
  rm -rf $lib
  mv $lib.new $lib
  [ -e /etc/runners/runners.conf ] ||
    install -m 0640 -g runners "$here"/runners.conf /etc/runners/runners.conf
  printf '#!/bin/sh\nexec /usr/bin/python3 -s -E %s/status.py\n' $lib > /usr/local/bin/runners
  chmod 0755 /usr/local/bin/runners
  install -m 0644 "$here"/units/* /etc/systemd/system/
  systemctl daemon-reload
  PYTHONPATH=$lib python3 -s -B -c 'import config; c = config.read(); print("Settings: %d machines at once, for %s" % (c.slots, ", ".join(c.repos)))'
}

lxd() {
  for kind in project storage; do
    ! is_there $kind runners || has_our_mark $kind runners ||
      stop "LXD has a $kind called runners that isn't ours"
  done
  # Beside everything else in LXD, and never in the project of other machines.
  is_there project runners || lxc query --wait -X POST /1.0/projects -d '{
    "name": "runners", "description": "'"$mark"'", "config": {
      "features.images": "true", "features.profiles": "true",
      "features.storage.volumes": "true", "limits.containers": "0"}}'
  # One file of a fixed size. When it's full, jobs fail, and nothing else does.
  is_there storage runners || lxc query --wait -X POST /1.0/storage-pools -d '{
    "name": "runners", "description": "'"$mark"'", "driver": "'"$POOL_DRIVER"'",
    "config": {"size": "'"$POOL_GB"'GiB"}}'
  lxc storage info runners | sed -n '1,12p'
}

firewall() {
  systemctl enable --quiet runners-firewall.service
  systemctl restart runners-firewall.service
  $lib/firewall.sh once || stop "the firewall isn't whole"
  nft list table inet runners > /dev/null
  say "The rules are in."
}

image() {
  systemctl enable --now --quiet runners-helper.socket
  systemctl enable --quiet runners-image.timer
  systemctl start runners-image.timer
  systemctl start --no-block runners-image.service
  say "It's being made. Follow it with: journalctl -fu runners-image"
}

app() {
  address=${1:?the address of this computer in Tailscale, or 127.0.0.1}
  # The page isn't encrypted, and whoever reads along at home could take the key.
  # Tailscale encrypts by itself, and so does a tunnel to 127.0.0.1.
  ip -4 -o addr | grep -E ' (tailscale[0-9]+|lo) ' | grep -qF " $address/" ||
    stop "$address isn't this computer's address in Tailscale, and isn't 127.0.0.1"
  [ ! -e /var/lib/runners/app.key ] || stop "there's a key already. See: setup.sh app-check"
  printf 'ADDRESS=%s\nPORT=%s\n' "$address" 8765 > /run/runners-app.env
  systemctl restart runners-app.service
  for _ in $(seq 50); do [ -s /run/runners-app/address ] && break; sleep 0.2; done
  [ -s /run/runners-app/address ] || stop "the page didn't start: journalctl -u runners-app"
  say "For Mike, for half an hour: $(cat /run/runners-app/address)"
}

app_check() {
  [ -s /var/lib/runners/app.key ] || stop "there's no key yet"
  stat -c 'The key: %U, %a' /var/lib/runners/app.key
  runuser -u runners -- env PYTHONPATH=$lib python3 -s -B - << 'PYTHON'
import json, config, github, sys
app = json.load(open("/var/lib/runners/app.json"))
settings = config.read()
if settings.organization != app["organization"]:
    sys.exit("The app was made for another `organization` than the one in runners.conf")
hub = github.GitHub(app["client_id"], "/var/lib/runners/app.key", settings.organization)
wrong = 0
for one in filter(None, (settings.organization, *settings.repos)):
    try:
        why = hub.why_not(one)
        if not why and one != settings.organization:
            hub.waiting_jobs(one, settings.label)
        if not why and one == (settings.organization or one):
            hub.runners(one, settings.label)
    except github.GitHubError as error:
        why = "can't be used: " + str(error)
    wrong += bool(why)
    print(one, why or ("is private, and the app is let in" if "/" in one else
                       "keeps public repos away from its runners, and the app is let in"))
if not wrong:
    listed = {repo.lower() for repo in settings.repos}
    for repo in hub.let_into(settings.organization or settings.repos[0]):
        if repo.lower() not in listed:
            wrong += 1
            print(repo, "isn't in runners.conf, and the app is let into it too")
sys.exit(1 if wrong else 0)
PYTHON
}

start() {
  systemctl enable --quiet runners.service
  systemctl restart runners.service
  sleep 15
  /usr/local/bin/runners
}

undo() {
  if [ -e $ours ]; then
    systemctl disable --now runners.service runners-app.service runners-image.timer \
      runners-image.service runners-helper.socket 2>/dev/null || :
    systemctl stop 'runners-helper@*' 2>/dev/null || :
  fi
  if has_our_mark project runners; then
    for name in $(lxc list --project runners -f csv -c n); do
      lxc delete --force --project runners "$name" 2>/dev/null || :
    done
    for image in $(lxc image list --project runners -f csv -c f); do
      lxc image delete --project runners "$image"
    done
    lxc project delete runners
  fi
  for network in $(lxc network list -f csv | cut -d, -f1 | grep -xE 'runner[0-9]+' || :); do
    has_our_mark network "$network" && lxc network delete "$network"
  done
  if has_our_mark storage runners; then lxc storage delete runners; fi
  [ -e $ours ] || { say "Nothing of ours is left. What else has our names isn't from here."; return; }
  # Last, when no machine is left that they hold back.
  systemctl disable --now runners-firewall.service 2>/dev/null || :
  [ ! -x $lib/firewall.sh ] || $lib/firewall.sh out
  rm -rf /etc/systemd/system/runners.service /etc/systemd/system/runners.service.d \
    /etc/systemd/system/runners-*
  systemctl daemon-reload
  rm -rf $lib /usr/local/bin/runners /etc/runners /var/lib/runners /run/runners /run/runners-*
  id runners > /dev/null 2>&1 && userdel runners || :
  say "Gone, with the key. On GitHub, the app is still there: only Mike can delete it."
}

case ${1:-} in
  look | files | lxd | firewall | image | start | undo) "$1" ;;
  app) app "${2:-}" ;;
  app-check) app_check ;;
  *) sed -n '2,/^set/p' "$0" | sed '$d; s/^# \{0,1\}//'; exit 2 ;;
esac
