#!/usr/bin/env bash
# Pi con Qwen4 su Strata, SENZA internet. Stesso schema di mercoledi.sh: PC sveglio, tutto dentro `unshare -rn`
# (solo localhost, niente sudo), Strata avviato e spento da qui, controllo finale che non resti niente acceso.
# Uso: scripts/pi-strata.sh <cartella>             Pi interattivo nella cartella (mercoledì)
#      scripts/pi-strata.sh <cartella> "<compito>"  Pi da solo: eventi JSON in log/pi-<data>.jsonl
# Con PI_CHIUSO=1 Pi gira dentro scripts/chiuso.sh e scrive solo nella cartella, che deve essere un clone git.
# PI_NOME=<percorso senza estensione> cambia nome a .log e .jsonl (lo usa scripts/evocazione.sh).
# Configurazione di Pi: ~/.pi/agent/models.json, provider "strata" (vedi note/pi-mercoledi.md).
set -u
cd "$(dirname "$0")/.."
MODELLO=strata-qwen4-35b-a3b
PORTA=8081
PI_MODELLO=strata/qwen4-35b-a3b-ud-iq4_xs
PI_CONTESTO=128k   # solo per Pi (il banco resta a 32k); deve combaciare con contextWindow in ~/.pi/agent/models.json

[ $# -ge 1 ] && [ $# -le 2 ] && [ -d "$1" ] || { echo 'uso: scripts/pi-strata.sh <cartella> ["<compito>"]'; exit 2; }
CARTELLA=$(cd "$1" && pwd)

if [ -z "${PI_INIBITO:-}" ]; then
  export PI_INIBITO=1
  exec systemd-inhibit --what=sleep:idle --who="banco-prova-modelli" --why="Pi con Qwen4 su Strata" "$0" "$@"
fi
if [ -z "${PI_SENZA_RETE:-}" ]; then
  for m in $(ollama ps 2>/dev/null | awk 'NR>1 {print $1}'); do ollama stop "$m"; done
  if curl -sf -o /dev/null "http://localhost:$PORTA/v1/models"; then
    echo "la porta $PORTA risponde già: non avvio niente e non spengo un server che non è mio"; exit 1
  fi
  export PI_SENZA_RETE=1
  exec unshare -rn sh -c 'ip link set lo up && exec "$0" "$@"' "$0" "$@"
fi

mkdir -p log
NOME="${PI_NOME:-log/pi-$(date +%Y-%m-%dT%H-%M-%S)}"
LOG="$NOME.log"
ACCESO=0
scrivi() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*" | tee -a "$LOG"; }
spegni() {
  [ $ACCESO = 1 ] || return 0
  strata launch --stop >> "$LOG" 2>&1
  ACCESO=0
  scrivi "Strata spento"
  local acceso
  acceso=$(pgrep -af "llama-server|strata" | grep -v pi-strata)
  if [ -n "$acceso" ]; then scrivi "! ancora acceso: $acceso"; else scrivi "nessun server locale acceso"; fi
}
trap 'spegni' EXIT
t0=
trap 'scrivi "interrotto${t0:+: Pi fermato dopo $((SECONDS - t0)) s}"; exit 130' INT TERM

PI_CMD=(pi)
[ "${PI_CHIUSO:-}" != 1 ] || PI_CMD=("$PWD/scripts/chiuso.sh" "$CARTELLA" pi)

scrivi "pi-strata.sh in $CARTELLA, log in $LOG, comando: ${PI_CMD[*]}"
if curl -s -m 5 -o /dev/null https://pi.dev; then scrivi "! internet raggiungibile: la prova senza rete non vale"; else scrivi "internet: non raggiungibile (atteso)"; fi

avvio=$(node -e "process.stdout.write(require('./bench/modelli.json').modelli['$MODELLO'].avvio)") || exit 1
[[ $avvio == *"--context 32k"* ]] || { scrivi "in modelli.json non trovo --context 32k da sostituire: $avvio"; exit 1; }
avvio=${avvio/--context 32k/--context $PI_CONTESTO --kv int8}
read -ra cmd <<< "${avvio//\~\//$HOME/}"
scrivi "avvio: ${cmd[*]}"
ACCESO=1
"${cmd[@]}" >> "$LOG" 2>&1 || { scrivi "Strata non è partito (dettagli in $LOG)"; exit 1; }
curl -sf -o /dev/null "http://localhost:$PORTA/v1/models" || { scrivi "Strata non risponde sulla porta $PORTA"; exit 1; }
scrivi "Strata pronto; Pi $(pi --version 2>&1 | head -1)"

# --offline: niente controllo della versione né aggiornamento del catalogo modelli da pi.dev all'avvio.
if [ $# = 2 ]; then
  t0=$SECONDS
  (cd "$CARTELLA" && "${PI_CMD[@]}" --offline --model "$PI_MODELLO" --mode json "$2") > "$NOME.jsonl" 2>> "$LOG"; codice=$?
  scrivi "Pi: codice $codice in $((SECONDS - t0)) s, eventi in $NOME.jsonl"
else
  (cd "$CARTELLA" && "${PI_CMD[@]}" --offline --model "$PI_MODELLO"); codice=$?
  scrivi "Pi chiuso: codice $codice"
fi
spegni
exit $codice
