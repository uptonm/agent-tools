#!/bin/sh
# Installs the agent-tools CLI for the current user, without sudo, and signs the
# machine in. The Machines page of the hosted app gives the command to run it:
#   curl -fsSL <app>/install.sh | AGENT_TOOLS_CODE=<code> sh -s <app>
# The code works once, for a few minutes, and only for downloading the CLI.
set -eu

fail() {
  echo "$1" >&2
  exit 1
}

add_to_path() {
  line='export PATH="$HOME/.local/bin:$PATH"'
  case "$(basename "${SHELL:-sh}")" in
    zsh) rc=$HOME/.zshrc ;;
    # A Mac's terminals only read this one.
    bash) if [ "$(uname -s)" = Darwin ]; then rc=$HOME/.bash_profile; else rc=$HOME/.bashrc; fi ;;
    fish)
      rc=$HOME/.config/fish/config.fish
      line='fish_add_path "$HOME/.local/bin"'
      ;;
    *) rc=$HOME/.profile ;;
  esac
  mkdir -p "$(dirname "$rc")"
  grep -qsF "$line" "$rc" || printf '\n# For agent-tools\n%s\n' "$line" >> "$rc"
  echo "Added $folder to your PATH in $rc. Open a new terminal to use agent-tools."
}

# Everything is in here, so a script that arrives cut off does nothing.
main() {
  # Not in the folder this was started in: others may have put files there.
  cd "$HOME"
  app=${1:-}
  code=${AGENT_TOOLS_CODE:-}
  unset AGENT_TOOLS_CODE
  [ -n "$app" ] && [ -n "$code" ] || fail "Get the whole command from the Machines page."

  case "$(uname -s) $(uname -m)" in
    'Linux x86_64') platform=linux-x64 ;;
    'Linux aarch64' | 'Linux arm64') platform=linux-arm64 ;;
    'Darwin arm64') platform=darwin-arm64 ;;
    *) fail "There's no agent-tools for $(uname -s) on $(uname -m)." ;;
  esac

  folder=$HOME/.local/bin
  mkdir -p "$folder"
  next=$(mktemp "$folder/.agent-tools-XXXXXX")
  trap 'rm -f "$next"' EXIT
  trap 'exit 1' HUP INT TERM

  # curl reads the code and the address from a pipe, because everyone on the
  # machine can see a program's arguments.
  answer=$(
    printf 'code=%s&platform=%s' "$code" "$platform" |
      curl -sS --data-binary @- -w '\n%{http_code}' "$app/api/cli/install"
  ) || fail "$app did not answer."
  line() { printf '%s\n' "$answer" | sed -n "$1p"; }
  # A refusal is one line that says why.
  [ "$(line '$')" = 200 ] || fail "$(line 1)"
  release=$(line 1)
  sha256=$(line 2)
  url=$(line 3)

  echo "Downloading agent-tools v$release..."
  printf 'url = "%s"\n' "$url" |
    curl -fsS --speed-limit 1 --speed-time 30 --config - -o "$next" ||
    fail "The download stopped, so nothing was installed. Make a new command on the Machines page."
  found=$(sha256sum "$next" 2> /dev/null || shasum -a 256 "$next")
  [ "${found%% *}" = "$sha256" ] ||
    fail "The download doesn't match its checksum, so nothing was installed. Make a new command on the Machines page."
  chmod 755 "$next"
  # Without a login, it only says its name.
  [ "$(HOME=/nonexistent "$next" version | head -n 1)" = "v$release" ] ||
    fail "agent-tools v$release doesn't start on this machine, so nothing was installed."
  file=$folder/agent-tools
  mv -f "$next" "$file"
  echo "Installed $file."

  case ":$PATH:" in
    *":$folder:"*)
      first=$(command -v agent-tools || true)
      [ "$first" = "$file" ] || echo "Another agent-tools comes first on your PATH: $first. Remove that one."
      ;;
    *) add_to_path ;;
  esac

  # A machine that is signed in already can see the newest release.
  if "$file" version 2> /dev/null | grep -q '^This is the newest release'; then
    echo "This machine is signed in already."
  else
    "$file" login --app "$app"
  fi
}

main "$@"
