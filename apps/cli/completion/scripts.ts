/**
 * What each shell runs to ask `agent-tools complete` what can come next. It
 * answers one per line, with a tab before the description. Exit code 3 means a file.
 */
export const SCRIPTS = {
  bash: `_agent_tools() {
  local cur=\${COMP_WORDS[COMP_CWORD]} found line
  found=$(agent-tools complete "\${COMP_WORDS[@]:1:COMP_CWORD}" 2>/dev/null)
  if [ $? -eq 3 ]; then
    compopt -o filenames 2>/dev/null
    COMPREPLY=()
    while IFS= read -r line; do COMPREPLY+=("$line"); done < <(compgen -f -- "$cur")
    return
  fi
  COMPREPLY=()
  while IFS= read -r line; do
    [ -n "$line" ] && COMPREPLY+=("\${line%%$'\\t'*}")
  done <<< "$found"
}
complete -F _agent_tools agent-tools
`,
  zsh: `(( $+functions[compdef] )) || { autoload -Uz compinit && compinit }
_agent_tools() {
  local found line text
  local -a items
  found=$(agent-tools complete "\${(@)words[2,CURRENT]}" 2>/dev/null)
  if (( $? == 3 )); then _files; return; fi
  for line in "\${(@f)found}"; do
    [[ -n $line ]] || continue
    text=\${line#*$'\\t'}
    items+=("\${\${line%%$'\\t'*}//:/\\\\:}\${text:+:$text}")
  done
  _describe -V agent-tools items
}
compdef _agent_tools agent-tools
`,
  fish: `function __agent_tools
    set -l typed (commandline -opc) (commandline -ct)
    set -l found (agent-tools complete $typed[2..] 2>/dev/null)
    if test $status -eq 3
        __fish_complete_path (commandline -ct)
    else
        printf '%s\\n' $found
    end
end
complete -c agent-tools -f -a '(__agent_tools)'
`,
};
export type Shell = keyof typeof SCRIPTS;
