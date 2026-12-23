#!/usr/bin/env bash
# Lancia un comando in bwrap (niente sudo): sul disco può scrivere solo in <cartella>.
# Anche /tmp e la home sono scrivibili, ma stanno in memoria e spariscono alla fine.
# Della home vera si vede solo questo, in sola lettura: Node con Pi, models.json, settings.json, .gitconfig e la
# config di chat-transcript-local (make check vuole la lista privata dei nomi).
# Le variabili d'ambiente, chiavi API comprese, non passano.
# Le sessioni di Pi restano in <cartella>/.git/pi-sessions: git status non le mostra.
# La rete NON è chiusa qui: lo fa `unshare -rn` in pi-strata.sh.
# Uso: scripts/chiuso.sh <clone git> <comando> [argomenti…]
set -eu
[ $# -ge 2 ] && [ -d "$1/.git" ] || { echo "uso: scripts/chiuso.sh <clone git> <comando> [argomenti…]" >&2; exit 2; }
CARTELLA=$(cd "$1" && pwd -P)
shift
PI=$(readlink -f "$(command -v pi)") || { echo "pi non è nel PATH" >&2; exit 1; }
NODE=${PI%%/lib/node_modules/*}

args=(
  --ro-bind /usr /usr --ro-bind /etc /etc
  --symlink usr/bin /bin --symlink usr/sbin /sbin --symlink usr/lib /lib --symlink usr/lib64 /lib64
  --proc /proc --dev /dev --tmpfs /tmp --tmpfs /run --tmpfs "$HOME"
)
for f in "$NODE" "$HOME/.pi/agent/models.json" "$HOME/.pi/agent/settings.json" "$HOME/.gitconfig" "$HOME/.config/chat-transcript-local"; do
  [ ! -e "$f" ] || args+=(--ro-bind "$f" "$f")
done
args+=(
  --bind "$CARTELLA" "$CARTELLA" --chdir "$CARTELLA"
  --unshare-user --unshare-pid --unshare-ipc --cap-drop ALL --die-with-parent
  --clearenv --setenv HOME "$HOME" --setenv USER "${USER:-pi}" --setenv SHELL /bin/bash
  --setenv PATH "$NODE/bin:/usr/bin" --setenv LANG "${LANG:-C.UTF-8}"
  --setenv TERM "${TERM:-xterm-256color}" --setenv COLORTERM "${COLORTERM:-}"
  --setenv GOPROXY off --setenv GOTOOLCHAIN local
  --setenv PI_OFFLINE 1 --setenv PI_CODING_AGENT_SESSION_DIR "$CARTELLA/.git/pi-sessions"
)
exec bwrap "${args[@]}" -- "$@"
