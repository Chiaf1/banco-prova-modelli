#!/usr/bin/env bash
# Qwen4-35B-A3B su Strata, i 13 esercizi del banco, SENZA internet. Stesso metodo di notte.sh:
# PC sveglio (systemd-inhibit), log con orari in log/, server avviato e spento da qui, GPU in P8 prima del banco.
# Uso: scripts/mercoledi.sh          13 esercizi
#      scripts/mercoledi.sh --prova  1 esercizio (con --forza: il banco non salta un giro già fatto)
# Senza rete per costruzione: tutto gira in `unshare -rn` (spazio di rete vuoto con solo localhost, niente sudo).
# Se Strata o il banco provassero a scaricare qualcosa fallirebbero qui, non mercoledì.
set -u
cd "$(dirname "$0")/.."
MODELLO=strata-qwen4-35b-a3b
PORTA=8081

PROVA=0
[ "${1:-}" = "--prova" ] && PROVA=1
[ $# -gt 0 ] && [ $PROVA = 0 ] && { echo "uso: scripts/mercoledi.sh [--prova]"; exit 2; }

# 1. PC sveglio finché lo script gira.
if [ -z "${MERC_INIBITO:-}" ]; then
  export MERC_INIBITO=1
  exec systemd-inhibit --what=sleep:idle --who="banco-prova-modelli" --why="Qwen4 su Strata" "$0" "$@"
fi
# 2. Ancora con la rete di casa: Ollama libera la GPU (dopo non si raggiunge più), la porta deve essere libera.
if [ -z "${MERC_SENZA_RETE:-}" ]; then
  for m in $(ollama ps 2>/dev/null | awk 'NR>1 {print $1}'); do ollama stop "$m"; done
  if curl -sf -o /dev/null "http://localhost:$PORTA/v1/models"; then
    echo "la porta $PORTA risponde già: non avvio niente e non spengo un server che non è mio"; exit 1
  fi
  export MERC_SENZA_RETE=1
  exec unshare -rn sh -c 'ip link set lo up && exec "$0" "$@"' "$0" "$@"
fi

mkdir -p log
LOG="log/mercoledi-$(date +%Y-%m-%dT%H-%M-%S)$([ $PROVA = 1 ] && echo -prova).log"
ESERCIZI=(); [ $PROVA = 1 ] && ESERCIZI=(--esercizi 1 --forza)
touch "$LOG.inizio"
ACCESO=0

scrivi() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*" | tee -a "$LOG"; }
esegui() {
  "$@" 2>&1 | while IFS= read -r riga; do printf '%s   %s\n' "$(date +%H:%M:%S)" "$riga"; done | tee -a "$LOG"
  return "${PIPESTATUS[0]}"
}
spegni() {
  [ $ACCESO = 1 ] || return 0
  esegui strata launch --stop
  ACCESO=0
  scrivi "Strata spento"
}
trap 'spegni' EXIT
trap 'scrivi "interrotto"; exit 130' INT TERM

scrivi "mercoledi.sh$([ $PROVA = 1 ] && echo ' --prova'), log in $LOG"
if curl -s -m 5 -o /dev/null https://huggingface.co; then scrivi "! internet raggiungibile: la prova senza rete non vale"; else scrivi "internet: non raggiungibile (atteso)"; fi

# Il comando di avvio sta in bench/modelli.json: una sola fonte. ~ diventa la home; niente argomenti tra virgolette.
avvio=$(node -e "process.stdout.write(require('./bench/modelli.json').modelli['$MODELLO'].avvio)") || exit 1
read -ra cmd <<< "${avvio//\~\//$HOME/}"
scrivi "avvio: ${cmd[*]}"
ACCESO=1
if ! esegui "${cmd[@]}"; then scrivi "Strata non è partito"; spegni; exit 1; fi
curl -sf -o /dev/null "http://localhost:$PORTA/v1/models" || { scrivi "Strata non risponde sulla porta $PORTA"; spegni; exit 1; }
# Appena caricato la GPU resta un po' in P2 a circa 34 W, e il banco la prenderebbe per riposo (falsa i Wh).
for _ in $(seq 60); do [ "$(nvidia-smi --query-gpu=pstate --format=csv,noheader)" = "P8" ] && break; sleep 2; done
scrivi "GPU prima del banco: $(nvidia-smi --query-gpu=pstate,power.draw,memory.used --format=csv,noheader)"

esegui npm run bench -- --model "$MODELLO" "${ESERCIZI[@]}"; codice=$?
scrivi "banco: codice $codice"
spegni

scrivi "risultati nuovi: $(find risultati -maxdepth 1 -name '*.jsonl' -newer "$LOG.inizio" 2>/dev/null | tr '\n' ' ')"
rm -f "$LOG.inizio"
if pgrep -af "llama-server|strata" | grep -v mercoledi > "$LOG.pgrep"; then scrivi "! ancora acceso:"; tee -a "$LOG" < "$LOG.pgrep"; else scrivi "nessun server locale acceso"; fi
rm -f "$LOG.pgrep"
exit $codice
