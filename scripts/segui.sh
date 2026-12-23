#!/usr/bin/env bash
# Mostra in parole semplici cosa sta facendo Pi in un'evocazione, viva o finita. Sola lettura: non lancia test e non
# tocca il clone. Ctrl+C chiude solo questa schermata, Pi continua.
# Uso: scripts/segui.sh [nome evocazione | cartella] [--una-volta]
#      senza nome prende l'ultima; --una-volta stampa una schermata sola.
set -eu
exec node "$(dirname "$0")/segui.ts" "$@"
