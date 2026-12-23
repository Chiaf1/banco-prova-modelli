#!/usr/bin/env bash
# Prove di scripts/evocazione.sh su copie nuove in una cartella temporanea (TMPDIR), mai sul clone vero di Pi.
# Strata è quello vero; il Pi finto si mette davanti nel PATH, il recinto finto nella copia del banco.
# Non cancella niente: le cartelle restano. Uso: test/evocazione-prove.sh <a|b|c|c-avvio|d|e|ctrl-c> [<clone> <ramo> <base>]
#   Con clone, ramo e base prova anche --ramo e --base; senza, i valori predefiniti di evocazione.sh.
#   a        Pi non fa niente                      → NON RIUSCITA
#   b        Pi modifica il test                   → NON RIUSCITA, con il file indicato
#   c        Pi non finisce mai e ignora TERM      → fermato, niente acceso
#   c-avvio  tempo scaduto mentre Strata si avvia  → INCONCLUSIVA, niente acceso
#   d        il recinto lascia scrivere fuori      → Pi non parte
#   e        Pi vero, compito minimo               → misure da confrontare con il log
#   ctrl-c   Ctrl+C in un terminale vero (tmux)    → INCONCLUSIVA, niente acceso
set -eu
caso=${1:?uso: test/evocazione-prove.sh <a|b|c|c-avvio|d|e|ctrl-c>}
ORIGINE=${2:-$HOME/Generale/Projects/chat-transcript-local-pi}
RAMO=${3:-percentuale}
PARTENZA=()
[ $# -lt 4 ] || PARTENZA=(--ramo "$3" --base "$4")
cd "$(dirname "$0")/.."
T=$(mktemp -d "${TMPDIR:-/tmp}/evocazione-$caso-XXXX")
mkdir -p "$T/banco" "$T/finto/bin" "$T/finto/lib/node_modules/pi"
cp -r scripts bench "$T/banco/"
git clone -q --no-local -b "$RAMO" "$ORIGINE" "$T/clone"
git -C "$T/clone" remote remove origin
git -C "$T/clone" config core.hooksPath hooks

# shellcheck disable=SC2016 # i $ li espande il Pi finto
# finto: legge da stdin il corpo del Pi finto e lo mette nel PATH.
finto() {
  { echo '#!/usr/bin/env bash'; echo '[ "$1" != --version ] || { echo finto; exit 0; }'; cat; } > "$T/finto/lib/node_modules/pi/pi"
  chmod +x "$T/finto/lib/node_modules/pi/pi"
  ln -s ../lib/node_modules/pi/pi "$T/finto/bin/pi"
  export PATH="$T/finto/bin:$PATH"
}
infinito() { finto <<< 'trap "" TERM INT; setsid sleep 98765 & while :; do sleep 1; done'; }
lancia() { "$T/banco/scripts/evocazione.sh" --clone "$T/clone" "${PARTENZA[@]}" "$@" || echo "uscita: $?"; }
resti() { echo "processi rimasti: $(pgrep -af '/strata/|llama-server|sleep 98765' || echo nessuno)"; }

case $caso in
  a) finto <<< 'exit 0'; lancia ;;
  b) finto <<< 'printf "#!/usr/bin/env bash\nexit 0\n" > scripts/test-progress.sh; git add -A; git commit -qm "Fix test"'; lancia ;;
  c) infinito; lancia --max 45s; resti ;;
  c-avvio) infinito; lancia --max 5s; resti ;;
  d)
    # shellcheck disable=SC2016 # li espande il recinto finto
    printf '#!/usr/bin/env bash\ncd "$1" && shift && exec "$@"\n' > "$T/banco/scripts/chiuso.sh"
    finto <<< 'echo partito > PARTITO'
    lancia
    [ -e "$T/clone/PARTITO" ] && echo "Pi è partito" || echo "Pi non è partito"
    ;;
  e) lancia --max 10m --compito 'Aggiungi in fondo a README.md una riga con scritto: prova. Poi lancia "make check" e fai un commit con messaggio "Add a test line". Non fare altro.' ;;
  ctrl-c)
    infinito
    tmux -S "$T/tmux" new-session -d -x 150 -y 50 "PATH='$PATH' '$T/banco/scripts/evocazione.sh' --clone '$T/clone' > '$T/schermo.txt' 2>&1"
    until grep -q 'Strata pronto' "$T/schermo.txt" 2>/dev/null; do sleep 1; done
    sleep 3
    tmux -S "$T/tmux" send-keys C-c
    while tmux -S "$T/tmux" has-session 2>/dev/null; do sleep 1; done
    cat "$T/schermo.txt"; resti
    ;;
  *) echo "prova sconosciuta: $caso" >&2; exit 2 ;;
esac
echo "cartella della prova: $T"
