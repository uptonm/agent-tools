#!/bin/sh
# Lets runners out to the internet, and nowhere else. As root.
#   firewall.sh once    puts the rules in, all at once
#   firewall.sh stay    does that every 30 seconds, in case something else
#                       on this machine throws them out
#   firewall.sh out     takes them away
set -eu
export PATH=/usr/sbin:/usr/bin:/sbin:/bin LC_ALL=C
STATE=/run/runners-root

# Home's own address on the internet. From inside, the router answers there
# itself, so it counts as home. It can change, so it's asked for every ten minutes.
own_address() {
  file=$STATE/own-address
  if [ -z "$(find "$file" -mmin -10 2>/dev/null)" ]; then
    found=$(curl -4 -s --max-time 5 https://1.1.1.1/cdn-cgi/trace | sed -n 's/^ip=//p') || found=
    if printf %s "$found" | grep -qxE '([0-9]{1,3}\.){3}[0-9]{1,3}'; then
      printf '%s\n' "$found" > "$file"
    fi
  fi
  [ -s "$file" ] && cat "$file"
  return 0
}

rules() {
  own=$(own_address)
  cat << RULES
table inet runners {}
delete table inet runners
table inet runners {
  set home {
    type ipv4_addr
    flags interval
    auto-merge
    elements = {
      0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16,
      172.16.0.0/12, 192.0.0.0/24, 192.168.0.0/16, 198.18.0.0/15,
      224.0.0.0/3${own:+, $own}
    }
  }
  chain to_this_machine {
    type filter hook input priority filter - 10; policy accept;
    iifname "runner*" jump only_an_address
  }
  chain only_an_address {
    meta nfproto ipv4 udp sport 68 udp dport 67 accept
    drop
  }
  chain through {
    type filter hook forward priority filter - 10; policy accept;
    oifname "runner*" ct state established,related accept
    oifname "runner*" drop
    iifname "runner*" jump only_internet
  }
  chain only_internet {
    meta nfproto != ipv4 drop
    ip daddr @home drop
    accept
  }
}
RULES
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
  (
    flock 9
    rules | nft -f -
    through_others
  ) 9> $STATE/firewall-lock
}

case ${1:-} in
  once) once ;;
  stay) while :; do once; sleep 30; done ;;
  out)
    nft delete table inet runners 2>/dev/null || :
    if command -v iptables > /dev/null; then
      iptables -D FORWARD -i runner+ -j ACCEPT 2>/dev/null || :
      iptables -D FORWARD -o runner+ -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT 2>/dev/null || :
      iptables -D INPUT -i runner+ -p udp --sport 68 --dport 67 -j ACCEPT 2>/dev/null || :
    fi ;;
  *) echo "once, stay or out" >&2; exit 2 ;;
esac
