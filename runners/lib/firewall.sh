#!/bin/sh
# Lets runners out to the internet, and nowhere else. As root.
#   firewall.sh once    puts the rules in, all at once. Fails if they aren't whole
#   firewall.sh stay    looks every 5 seconds whether they're still there, in case
#                       something else on this machine throws them out
#   firewall.sh out     takes them away
set -eu
export PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
STATE=/run/runners-root

# Home's own address on the internet. From inside, the router answers there
# itself, so it counts as home. It can change, so it's asked for every two minutes.
# The last one that's known counts until there's another.
own_address() {
  file=$STATE/own-address
  if [ ! -s "$file" ] || [ -z "$(find "$file" $STATE/asked -mmin -2 2>/dev/null)" ]; then
    : > $STATE/asked
    for place in https://1.1.1.1/cdn-cgi/trace https://checkip.amazonaws.com; do
      # The first line that's an address and nothing else.
      found=$(curl -4 -fs --max-time 5 "$place" |
        sed -n 's/^ip=//; /^\([0-9]\{1,3\}\.\)\{3\}[0-9]\{1,3\}$/{p;q}') || found=
      if [ -n "$found" ]; then
        printf '%s\n' "$found" > "$file"
        break
      fi
    done
  fi
  [ ! -s "$file" ] || cat "$file"
}

# The network cards with the way to the internet, as nftables writes a list.
way_out() {
  ip -4 route show default | sed -n 's/.* dev \([^ ]*\).*/"\1"/p' | sort -u | paste -sd,
}

rules() {
  cat << RULES
table inet runners {}
delete table inet runners
table inet runners {
  counter false_sender {}
  set home {
    type ipv4_addr
    flags interval
    auto-merge
    elements = {
      0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16,
      172.16.0.0/12, 192.0.0.0/24, 192.168.0.0/16, 198.18.0.0/15,
      224.0.0.0/3${1:+, $1}
    }
  }
  chain to_this_machine {
    type filter hook input priority filter - 10; policy accept;
    iifname "runner*" jump only_an_address
  }
  chain only_an_address {
    ip daddr { 255.255.255.255, 10.214.0.0/16 } udp sport 68 udp dport 67 accept
    drop
  }
  chain through {
    type filter hook forward priority filter - 10; policy accept;
    iifname "runner*" jump only_internet
    oifname "runner*" ct state established,related accept
    oifname "runner*" drop
  }
  chain only_internet {
    meta nfproto != ipv4 drop
    # Only with the sender that it was given. Otherwise, somebody at home gets the answers.
    fib saddr . iif oif missing counter name "false_sender" drop
    ip daddr @home drop
    # Not into a VPN, Docker or another machine either, whatever its addresses are.
    oifname != { $2 } drop
    meta l4proto != { tcp, udp, icmp } drop
    # Some routers open a port to home when they see these. And nobody sends mail from here.
    tcp dport { 21, 25, 554, 1720, 1723, 5060, 5061, 6566, 6667 } drop
    udp dport { 69, 161, 1719, 5060, 5061, 10080 } drop
    # The router only remembers so many connections, and home needs some too.
    ct state new ct count over 8000 drop
    accept
  }
}
RULES
}

# Fails if there's nothing.
now_in() {
  listed=$(nft -s list table inet runners 2> /dev/null) || return 1
  [ -n "$listed" ] || return 1
  printf '%s\n' "$listed" | sha256sum
}

# Docker and ufw drop everything that they don't know. Lets runners through
# there. What's dropped above stays dropped: an "accept" here can't undo it.
through_others() {
  command -v iptables > /dev/null || return 0
  if iptables -S FORWARD 2>/dev/null | grep -qx -- '-P FORWARD DROP'; then
    ours FORWARD -i runner+ -j ACCEPT
    ours FORWARD -o runner+ -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT
  fi
  if iptables -S INPUT 2>/dev/null | grep -qx -- '-P INPUT DROP'; then
    ours INPUT -i runner+ -p udp --sport 68 --dport 67 -j ACCEPT
  fi
}
ours() {
  chain=$1; shift
  iptables -w 5 -C "$chain" "$@" 2>/dev/null || iptables -w 5 -I "$chain" "$@"
}

once() {
  [ -d $STATE ] || mkdir -m 0700 $STATE
  # One at a time, so that nothing gets in twice.
  exec 9> $STATE/firewall-lock
  flock 9
  own=$(own_address)
  out=$(way_out)
  # Without a way out, this one takes its place, and nothing gets anywhere.
  wanted=$(rules "$own" "${out:-\"none\"}")
  found=$(now_in) || found=
  if [ -z "$found" ] || [ "$found" != "$(cat $STATE/in 2>/dev/null)" ] ||
    [ "$wanted" != "$(cat $STATE/wanted 2>/dev/null)" ]; then
    rm -f $STATE/in
    printf '%s\n' "$wanted" | nft -f - || { echo "the rules can't be loaded" >&2; exit 3; }
    found=$(now_in) || { echo "the rules can't be read after loading them" >&2; exit 3; }
    printf '%s\n' "$wanted" > $STATE/wanted
    printf '%s\n' "$found" > $STATE/in
  fi
  through_others
  [ -n "$out" ] || { echo "there's no way to the internet" >&2; exit 3; }
  if [ -z "$own" ]; then
    echo "home's own address on the internet can't be found out" >&2
    exit 3
  fi
}

case ${1:-} in
  once) once ;;
  stay)
    before=
    while :; do
      said=$("$0" once 2>&1) || said=${said:-it fails and doesn\'t say why}
      # For `runners`: see problems() in vms.py.
      printf '%s\n' "$said" > $STATE/wrong 2>/dev/null || :
      [ "$said" = "$before" ] || printf '%s\n' "${said:-The rules are whole again.}"
      before=$said
      sleep 5
    done ;;
  out)
    nft delete table inet runners 2>/dev/null || :
    if command -v iptables > /dev/null; then
      iptables -D FORWARD -i runner+ -j ACCEPT 2>/dev/null || :
      iptables -D FORWARD -o runner+ -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT 2>/dev/null || :
      iptables -D INPUT -i runner+ -p udp --sport 68 --dport 67 -j ACCEPT 2>/dev/null || :
    fi ;;
  *) echo "once, stay or out" >&2; exit 2 ;;
esac
