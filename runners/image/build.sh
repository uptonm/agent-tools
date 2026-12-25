#!/bin/bash
# Turns a fresh Ubuntu 24.04 into the machine that every job starts from.
# Runs as root, inside a machine that never sees a job. It's not GitHub's whole
# image: only what the workflows of the served repos use and don't install
# themselves. Add a package below when a job says that something is missing.
set -euxo pipefail
export DEBIAN_FRONTEND=noninteractive LC_ALL=C.UTF-8
here=$(dirname "$(readlink -f "$0")")
cloud-init status --wait > /dev/null || true

# One network card, IPv4 only, and public servers for DNS: nobody else may be asked.
# From the next start on, nothing waits for cloud-init.
rm -f /etc/netplan/*
cat > /etc/netplan/01-runner.yaml << 'YAML'
network:
  version: 2
  ethernets:
    all:
      match: { name: "e*" }
      dhcp4: true
      dhcp4-overrides: { use-dns: false }
      nameservers: { addresses: [1.1.1.1, 9.9.9.9] }
      dhcp6: false
      accept-ra: false
      link-local: []
      dhcp-identifier: mac
YAML
chmod 0600 /etc/netplan/01-runner.yaml
netplan apply
touch /etc/cloud/cloud-init.disabled

get() { curl -fsSL --retry 5 --retry-all-errors --connect-timeout 20 "$@"; }

# What nobody needs on a machine that lives for minutes.
systemctl disable --now apt-daily.timer apt-daily-upgrade.timer unattended-upgrades.service || true
apt-get -o DPkg::Lock::Timeout=300 purge -y \
  snapd unattended-upgrades openssh-server multipath-tools landscape-common ubuntu-pro-client

# Ubuntu's own gh is too old for `gh release list --json`.
get https://cli.github.com/packages/githubcli-archive-keyring.gpg \
  -o /usr/share/keyrings/githubcli.gpg
echo "deb [arch=amd64 signed-by=/usr/share/keyrings/githubcli.gpg] https://cli.github.com/packages stable main" \
  > /etc/apt/sources.list.d/github-cli.list

apt-get update
apt-get upgrade -y
# Docker is for repos whose jobs start a service, such as Postgres.
apt-get install -y --no-install-recommends \
  build-essential ca-certificates curl docker.io docker-buildx docker-compose-v2 \
  file gh git jq openssl python3 rsync unzip wget xz-utils zip zstd
apt-get autoremove -y --purge
# They start when a job first asks for them.
systemctl disable docker.service containerd.service
systemctl enable docker.socket

# GitHub's user for jobs is a normal one that may use sudo without a password.
useradd --create-home --shell /bin/bash --uid 1001 --groups docker runner
echo "runner ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/runner
chmod 0440 /etc/sudoers.d/runner

# The runner's program: the newest, and exactly the file that GitHub names.
get https://api.github.com/repos/actions/runner/releases/latest -o /tmp/runner.json
read -r url digest < <(jq -r '.assets[]
  | select(.name | test("^actions-runner-linux-x64-[0-9.]+\\.tar\\.gz$"))
  | "\(.browser_download_url) \(.digest)"' /tmp/runner.json)
get "$url" -o /tmp/runner.tar.gz
echo "${digest#sha256:}  /tmp/runner.tar.gz" | sha256sum --check
home=/home/runner/actions-runner
mkdir "$home"
tar -xzf /tmp/runner.tar.gz -C "$home"
"$home/bin/installdependencies.sh"
# Some actions look at this to know which Ubuntu they're on.
printf 'ImageOS=ubuntu24\nLANG=C.UTF-8\n' > "$home/.env"
chown -R runner:runner "$home"

install -D -m 0755 "$here/start-job.sh" /opt/runner/start-job.sh
install -D -m 0755 "$here/check-inside.py" /opt/runner/check-inside.py
install -m 0644 "$here/runner-job.service" /etc/systemd/system/runner-job.service

# Nothing of this machine goes along into the ones that are made from it.
apt-get clean
rm -rf /tmp/* /var/lib/apt/lists/* /var/lib/cloud /var/log/journal/* \
  /var/lib/systemd/random-seed /root/.cache
truncate -s 0 /etc/machine-id
sync
fstrim / || true
