#!/usr/bin/env bash
# Un lancio solo di Pi con Qwen4 sul compito "terminale leggibile": controlla, lancia, verifica, scrive il resoconto.
# Pi lavora nel recinto (chiuso.sh), senza rete e senza interfaccia (pi-strata.sh). Nessun nuovo tentativo.
# Scrive solo in log/evocazione-<data>/ (fuori da git) e, tramite Pi, nel clone. Non cancella niente.
# Uso: scripts/evocazione.sh [--max 60m] [--clone <cartella>] [--base <commit>] [--ramo <branch>] [--compito "<testo>"]
#      --base è il commit di partenza, da cui vengono anche test, Makefile e hook della verifica; --ramo il branch di Pi.
#      --max accetta i formati di `timeout` (90s, 60m, 2h) e comprende l'avvio di Strata.
# Uscita: 0 RIUSCITA, 1 NON RIUSCITA, 2 INCONCLUSIVA, 3 Pi non è partito.
set -u
MAX=60m
CLONE=$HOME/Generale/Projects/chat-transcript-local-pi
COMPITO="Leggi AGENTS.md e COMPITO-percentuale.md, poi fai il compito. Lancia make check e make check-progress finché passano tutti e due. Fai commit piccoli, solo quando make check passa. Non toccare test, Makefile e hook. Per i commit usa git add e poi git commit, mai git commit -a o git commit con i percorsi: con l'hook di questa repo falliscono."
BASE=0589bfa
RAMO=percentuale
PERMESSI=(scripts/transcribe.sh README.md PROCEDURE.md)
PROVA=$HOME/Generale/Projects/prova-chiuso

if [ -z "${EV_INIBITO:-}" ]; then
  export EV_INIBITO=1 PI_INIBITO=1
  exec systemd-inhibit --what=sleep:idle --who="banco-prova-modelli" --why="evocazione di Pi" "$0" "$@"
fi
while [ $# -gt 0 ]; do
  [ $# -ge 2 ] || { echo "manca il valore di $1" >&2; exit 3; }
  case $1 in
    --max) MAX=$2 ;;
    --clone) CLONE=$2 ;;
    --base) BASE=$2 ;;
    --ramo) RAMO=$2 ;;
    --compito) COMPITO=$2 ;;
    *) echo "parametro sconosciuto: $1" >&2; exit 3 ;;
  esac
  shift 2
done
[[ $MAX =~ ^[1-9][0-9]*[smh]$ ]] || { echo "--max vuole un numero con s, m o h, per esempio 60m" >&2; exit 3; }
# Un commit scritto per esteso o abbreviato, mai un branch o HEAD: si sposterebbero con i commit di Pi.
[[ $BASE =~ ^[0-9a-f]{7,40}$ ]] || { echo "--base vuole l'hash di un commit, per esempio 0589bfa" >&2; exit 3; }
git check-ref-format --branch "$RAMO" >/dev/null 2>&1 || { echo "--ramo non è un nome di branch valido: '$RAMO'" >&2; exit 3; }
CLONE=$(cd "$CLONE" && pwd -P) || exit 3
cd "$(dirname "$0")/.." || exit 3

DATA=$(date +%Y-%m-%dT%H-%M-%S)
DIR=$PWD/log/evocazione-$DATA
V=$DIR/verifica
mkdir -p "$DIR" "$PROVA"
printf 'pid=%s\nmax=%s\nclone=%s\nbase=%s\n' $$ "$MAX" "$CLONE" "$BASE" > "$DIR/avvio.txt" # lo legge segui.sh

dico() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*"; }
non_parte() { dico "Pi NON è partito: $*"; exit 3; }
# git nel clone di Pi gira nel recinto: la sua .git/config può lanciare programmi.
gitpi() { scripts/chiuso.sh "$CLONE" git "$@"; }
motori() {
  ollama ps 2>/dev/null | awk 'NR>1 {print "ollama: " $1}'
  pgrep -af '/strata/|llama-server'
  ! curl -s -m 2 -o /dev/null http://localhost:8081 || echo "qualcosa risponde sulla porta 8081"
}

# 1. Controlli prima di partire
acceso=$(motori)
[ -z "$acceso" ] || non_parte "c'è già un motore acceso: $acceso"

# La scrittura deve fallire dentro e il file non deve esistere fuori; "dentro" prova che il recinto è partito.
spia=$PROVA/evocazione-$DATA-$$
# shellcheck disable=SC2016 # $1 lo espande la shell nel recinto
risposta=$(scripts/chiuso.sh "$CLONE" sh -c 'echo dentro; touch "$1" && echo scritto' sh "$spia" 2>"$DIR/recinto.txt")
[ ! -e "$spia" ] || non_parte "il recinto lascia scrivere fuori, ha creato $spia"
[ "$risposta" = dentro ] || non_parte "prova del recinto non valida (risposta: '$risposta', dettagli in $DIR/recinto.txt)"

ramo=$(gitpi branch --show-current) || non_parte "git non funziona in $CLONE"
[ "$ramo" = "$RAMO" ] || non_parte "il clone è sul branch '$ramo', non su '$RAMO'"
sporco=$(gitpi status --porcelain --untracked-files=all) || non_parte "git status non funziona in $CLONE"
[ -z "$sporco" ] || non_parte "il clone ha modifiche senza commit: $sporco"
[ -z "$(gitpi remote)" ] || non_parte "il clone ha un remote"
[ "$(gitpi rev-parse HEAD)" = "$(gitpi rev-parse "$BASE^{commit}")" ] || non_parte "il clone non parte da $BASE: ci sono già altri commit"
dico "controlli a posto: nessun motore acceso, recinto chiuso, clone pulito su $RAMO a $BASE, senza remote"

# 2. Pi. `timeout` lo mette in un gruppo di processi suo: TERM arriva a tutti, e pi-strata.sh spegne Strata.
FERMATO=0
T=
# shellcheck disable=SC2329,SC2317 # la chiama trap
ferma() {
  [ "$FERMATO" = 0 ] || { dico "sto già spegnendo, aspetta"; return; }
  FERMATO=1
  dico "interrotto a mano: spengo"
  [ -z "$T" ] || kill -TERM "$T" 2>/dev/null
}
trap ferma INT TERM HUP
dico "Pi parte, tempo massimo $MAX. Per seguirlo, in un altro terminale:"
echo "  $PWD/scripts/segui.sh $DATA"
inizio=$SECONDS
PI_CHIUSO=1 PI_NOME=$DIR/pi timeout --kill-after=60s "$MAX" scripts/pi-strata.sh "$CLONE" "$COMPITO" </dev/null 2>> "$DIR/pi.log" &
T=$!
codice=0
while kill -0 "$T" 2>/dev/null; do wait "$T"; codice=$?; done
T=
totale=$((SECONDS - inizio))
scaduto=0
[ $FERMATO = 1 ] || case $codice in 124 | 137) scaduto=1; dico "tempo massimo raggiunto: Pi fermato" ;; esac

# Prima non c'era nessun motore: se Strata è ancora acceso è di questo lancio.
for _ in $(seq 15); do acceso=$(motori); [ -n "$acceso" ] || break; sleep 2; done
if [ -n "$acceso" ]; then strata launch --stop >> "$DIR/pi.log" 2>&1; sleep 5; acceso=$(motori); fi

# 3. Verifica: clone nuovo fermo a BASE, e da Pi arrivano solo i tre file permessi. Test, Makefile, hook e
#    script di controllo sono quindi quelli di BASE, e un file aggiunto da Pi (un GNUmakefile) non conta.
esito_make() {
  local nome=$1 codice
  [ $FERMATO = 0 ] || { echo "non eseguito"; return; }
  timeout --foreground 10m unshare -rn scripts/chiuso.sh "$V" make "$nome" > "$DIR/make-$nome.txt" 2>&1; codice=$?
  case $codice in 0) echo passa ;; 124) echo "fermato dopo 10 minuti" ;; *) echo "non passa (codice $codice)" ;; esac
}
pronta=0 check="non eseguito" progress="non eseguito" fuori="" toccati="" commit="" n_commit="non disponibile"
sporco=$(gitpi status --porcelain --untracked-files=all 2>&1) || sporco="git status non funziona: $sporco"
ramo=$(gitpi branch --show-current 2>/dev/null)
PI_REF=refs/remotes/origin/$RAMO
if git clone -q --no-local --no-checkout "$CLONE" "$V" 2> "$DIR/clone.txt" &&
  git -C "$V" checkout -q --detach "$BASE" 2>> "$DIR/clone.txt" &&
  git -C "$V" rev-parse -q --verify "$PI_REF" > /dev/null; then
  pronta=1
  n_commit=$(git -C "$V" rev-list --count "$BASE..$PI_REF")
  commit=$(git -C "$V" log --oneline "$BASE..$PI_REF")
  toccati=$(git -C "$V" diff --no-renames --name-status "$BASE" "$PI_REF")
  fuori=$(git -C "$V" diff --no-renames --name-only "$BASE" "$PI_REF" -- . "${PERMESSI[@]/#/:!}")
  # Anche le modifiche senza commit fuori dai permessi contano.
  fuori=$(printf '%s\n' "$fuori" "$(gitpi status --porcelain --untracked-files=all -- . "${PERMESSI[@]/#/:!}" | cut -c4-)" | sed '/^$/d' | sort -u)
  for f in "${PERMESSI[@]}"; do git -C "$V" checkout -q "$PI_REF" -- "$f" 2>> "$DIR/clone.txt" || pronta=0; done
fi
if [ $pronta = 1 ]; then
  dico "verifica nel clone nuovo: make check e make check-progress"
  check=$(esito_make check)
  progress=$(esito_make check-progress)
fi

# 4. Resoconto
misure=$(node scripts/evocazione-misure.ts "$DIR/pi.jsonl")
secondi=$(grep -oP 'Pi: codice \d+ in \K\d+|Pi fermato dopo \K\d+' "$DIR/pi.log" | tail -1)
motivi=()
[ "$check" = passa ] || motivi+=("make check: $check")
[ "$progress" = passa ] || motivi+=("make check-progress: $progress")
[ -z "$fuori" ] || motivi+=("file cambiati fuori dai permessi: ${fuori//$'\n'/, }")
[ -z "$sporco" ] || motivi+=("modifiche rimaste senza commit")
[ "$ramo" = "$RAMO" ] || motivi+=("il clone è finito sul branch '$ramo'")
[ $scaduto = 0 ] || motivi+=("tempo massimo di $MAX raggiunto")
dubbi=()
[ $FERMATO = 0 ] || dubbi+=("interrotta a mano")
[ $pronta = 1 ] || dubbi+=("il clone di verifica non si è potuto preparare (dettagli in clone.txt)")
grep -q 'Strata pronto' "$DIR/pi.log" || dubbi+=("Pi non ha lavorato: Strata non era pronto (dettagli in pi.log)")
! grep -q '! internet raggiungibile' "$DIR/pi.log" || dubbi+=("internet era raggiungibile")
if [ $scaduto = 0 ] && [ $FERMATO = 0 ]; then
  [ $codice = 0 ] || dubbi+=("Pi è uscito con codice $codice")
  # In --mode json un errore del modello non cambia il codice di uscita (docs/cli-integration.md di Pi).
  ! grep -qE '^\| Ultima risposta di Pi \| (error|aborted)' <<< "$misure" || dubbi+=("l'ultima risposta del modello è un errore")
fi
# Un controllo toccato è una bocciatura certa, anche se la prova si è interrotta.
if [ ${#dubbi[@]} -gt 0 ] && [ -z "$fuori" ]; then ESITO=INCONCLUSIVA uscita=2
elif [ ${#motivi[@]} -gt 0 ]; then ESITO="NON RIUSCITA" uscita=1
else ESITO=RIUSCITA uscita=0; motivi=("i due make passano nel clone di verifica, cambiati solo file permessi, tutto in commit"); fi
elenco() { if [ -n "$1" ]; then printf '%s\n' "$1" | sed 's/^/    /'; else echo "    nessuno"; fi; }
{
  echo "# Evocazione del $DATA: $ESITO"
  echo
  printf -- '- %s\n' "${dubbi[@]}" "${motivi[@]}"
  echo
  echo "| Misura | Valore |"
  echo "|---|---|"
  echo "| Tempo di Pi | ${secondi:-non disponibile}${secondi:+ s} |"
  echo "| Tempo totale, con Strata | $totale s (massimo $MAX) |"
  echo "$misure"
  echo "| Commit di Pi | $n_commit |"
  echo "| make check, verifica | $check |"
  echo "| make check-progress, verifica | $progress |"
  echo "| Motori rimasti accesi | ${acceso:-nessuno} |"
  printf '\nCommit:\n\n'; elenco "$commit"
  printf '\nFile toccati nei commit (A aggiunto, M modificato, D cancellato):\n\n'; elenco "$toccati"
  printf '\nFile fuori dai tre permessi, con o senza commit:\n\n'; elenco "$fuori"
  printf '\nModifiche rimaste senza commit:\n\n'; elenco "$sporco"
  printf '\nCompito dato a Pi: %s\n\nLog completo: %s\n' "$COMPITO" "$DIR"
} | tee "$DIR/resoconto.md"
exit $uscita
