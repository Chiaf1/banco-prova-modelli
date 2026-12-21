#!/usr/bin/env bash
# La notte del banco: gemma (Ollama), Inkling (llama-server avviato e spento da qui), poi Qwen4 controllato e scaricato.
# Uso: scripts/notte.sh          tutto: 13 esercizi per modello, poi scarica qwen4-35b-a3b
#      scripts/notte.sh --prova  un esercizio per modello e "mostra" al posto di "scarica"
# Se un passo fallisce lo scrive e passa al successivo. Il PC non va in sospensione (systemd-inhibit).
# Log con orari in log/notte-<data>.log (ignorato da git), riassunto alla fine.
# Il banco salta un modello già eseguito con le stesse impostazioni: una seconda --prova non rimisura niente.
set -u
cd "$(dirname "$0")/.."

PROVA=0
[ "${1:-}" = "--prova" ] && PROVA=1
[ $# -gt 0 ] && [ $PROVA = 0 ] && { echo "uso: scripts/notte.sh [--prova]"; exit 2; }

# Una sola volta: rilancia se stesso sotto systemd-inhibit, che tiene sveglio il PC finché lo script gira.
if [ -z "${NOTTE_INIBITO:-}" ]; then
  export NOTTE_INIBITO=1
  exec systemd-inhibit --what=sleep:idle --who="banco-prova-modelli" --why="notte del banco" "$0" "$@"
fi

mkdir -p log
LOG="log/notte-$(date +%Y-%m-%dT%H-%M-%S)$([ $PROVA = 1 ] && echo -prova).log"
ESERCIZI=(); [ $PROVA = 1 ] && ESERCIZI=(--esercizi 1)
touch "$LOG.inizio"
RIASSUNTO=()
SERVER_PID=""

scrivi() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*" | tee -a "$LOG"; }

# Esegue un comando, ogni riga dell'output va nel log con l'orario. Ritorna il codice del comando.
esegui() {
  "$@" 2>&1 | while IFS= read -r riga; do printf '%s   %s\n' "$(date +%H:%M:%S)" "$riga"; done | tee -a "$LOG"
  return "${PIPESTATUS[0]}"
}

# passo "nome" funzione-o-comando...: segna inizio, durata ed esito nel riassunto.
passo() {
  local nome=$1; shift
  local t0=$SECONDS
  scrivi "== $nome"
  "$@"; local codice=$?
  local esito="ok"; [ $codice != 0 ] && esito="FALLITO (codice $codice)"
  scrivi "== $nome: $esito in $(( (SECONDS - t0) / 60 )) min"
  RIASSUNTO+=("$(printf '%-40s %-22s %4d min' "$nome" "$esito" $(( (SECONDS - t0) / 60 )))")
}

spegni_server() {
  [ -n "$SERVER_PID" ] || return 0
  if kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID"
    for _ in $(seq 30); do kill -0 "$SERVER_PID" 2>/dev/null || break; sleep 1; done
    kill -0 "$SERVER_PID" 2>/dev/null && kill -9 "$SERVER_PID"
    wait "$SERVER_PID" 2>/dev/null
    scrivi "llama-server (pid $SERVER_PID) spento"
  fi
  SERVER_PID=""
}
trap 'spegni_server' EXIT
trap 'scrivi "interrotto"; exit 130' INT TERM

inkling() {
  if curl -sf -o /dev/null http://localhost:8080/health; then
    scrivi "la porta 8080 risponde già: non avvio niente e non spengo un server che non è mio"; return 1
  fi
  ollama stop gemma4:e4b >/dev/null 2>&1   # gemma non deve restare in VRAM
  # Il comando di avvio sta in bench/modelli.json: una sola fonte. ~ diventa la home; niente argomenti tra virgolette.
  local avvio
  avvio=$(node -e 'process.stdout.write(require("./bench/modelli.json").modelli.inkling2mini.avvio)') || return 1
  read -ra cmd <<< "${avvio//\~\//$HOME/}"
  scrivi "avvio: ${cmd[*]}"
  "${cmd[@]}" >> "$LOG.llama-server" 2>&1 &
  SERVER_PID=$!
  local pronto=0
  for _ in $(seq 150); do
    curl -sf -o /dev/null http://localhost:8080/health && { pronto=1; break; }
    kill -0 "$SERVER_PID" 2>/dev/null || break
    sleep 2
  done
  if [ $pronto = 0 ]; then
    scrivi "llama-server non risponde; ultime righe del suo log ($LOG.llama-server):"
    tail -5 "$LOG.llama-server" | tee -a "$LOG"
    spegni_server; return 1
  fi
  scrivi "llama-server pronto (pid $SERVER_PID)"
  # Appena caricato la GPU resta per circa 20 s in P2 a 34 W, e il banco la prenderebbe per riposo (falsa i Wh).
  for _ in $(seq 60); do [ "$(nvidia-smi --query-gpu=pstate --format=csv,noheader)" = "P8" ] && break; sleep 2; done
  scrivi "GPU prima del banco: $(nvidia-smi --query-gpu=pstate,power.draw --format=csv,noheader)"
  esegui npm run bench -- --model inkling2mini "${ESERCIZI[@]}"; local codice=$?
  spegni_server
  return $codice
}

scrivi "notte.sh$([ $PROVA = 1 ] && echo ' --prova'), log in $LOG"
passo "gemma4:e4b (Ollama)" esegui npm run bench -- --model gemma4:e4b "${ESERCIZI[@]}"
passo "inkling2mini (llama-server)" inkling
# controlla esce con 1 se un modello non è a posto: prima del download Qwen4 manca, ed è atteso.
passo "modelli: controlla (1 = qualcosa manca)" esegui npm run modelli -- controlla
if [ $PROVA = 1 ]; then
  passo "modelli: mostra qwen4-35b-a3b" esegui npm run modelli -- mostra qwen4-35b-a3b
else
  passo "modelli: scarica qwen4-35b-a3b" esegui npm run modelli -- scarica qwen4-35b-a3b
  passo "modelli: controlla dopo il download" esegui npm run modelli -- controlla
fi

scrivi "== riassunto"
printf '%s\n' "${RIASSUNTO[@]}" | tee -a "$LOG"
scrivi "risultati nuovi: $(find risultati -maxdepth 1 -name '*.jsonl' -newer "$LOG.inizio" 2>/dev/null | tr '\n' ' ')"
rm -f "$LOG.inizio"
if pgrep -af "llama-server|strata-inkling" > "$LOG.pgrep"; then scrivi "! ancora acceso:"; tee -a "$LOG" < "$LOG.pgrep"; else scrivi "nessun server locale acceso"; fi
rm -f "$LOG.pgrep"
