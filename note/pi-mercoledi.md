# Pi con Qwen4 su Strata, mercoledì senza internet

Preparato il 22 dicembre 2026. Domanda: un agente di coding (Pi) con Qwen4-35B-A3B locale su Strata riesce a chiudere un compito piccolo in una repo giocattolo, senza rete?

## Cosa c'è installato

- **Pi 1.11.0**, pacchetto `@earendil-works/pi-coding-agent` (il vecchio `@mariozechner/pi-coding-agent` è deprecato e rimanda qui). Fonti: registro npm (versione, `repository.url` `github.com/earendil-works/pi`, letto il 22 dicembre), [README](https://github.com/earendil-works/pi#readme), righe 37-43.
- Installato con `npm install -g --ignore-scripts @earendil-works/pi-coding-agent@1.11.0` nel Node di fnm (`~/.local/share/fnm/node-versions/v24.18.0/installation/`), 165 MB con le dipendenze, senza sudo. Se fnm cambia versione di Node, `pi` sparisce dal PATH: si reinstalla (con la rete). Si toglie con `npm uninstall -g @earendil-works/pi-coding-agent`.
- Configurazione in `~/.pi/agent/models.json` (fuori dalla repo):

```json
{
  "$schema": "https://pi.dev/schemas/models.schema.json",
  "providers": {
    "strata": {
      "name": "Strata (locale, porta 8081)",
      "baseUrl": "http://127.0.0.1:8081/v1",
      "api": "openai-completions",
      "apiKey": "locale-senza-chiave",
      "models": [
        {
          "id": "qwen4-35b-a3b-ud-iq4_xs",
          "name": "Qwen4-35B-A3B UD-IQ4_XS su Strata",
          "reasoning": true,
          "contextWindow": 32768,
          "maxTokens": 16384,
          "cost": { "input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0 }
        }
      ]
    }
  }
}
```

- Compressione in `~/.pi/agent/settings.json` (fuori dalla repo, dal 23 dicembre; il perché è nel lavoro 2, "Primo lancio"):

```json
{
  "compaction": {
    "modelOverrides": {
      "strata/qwen4-35b-a3b-ud-iq4_xs": { "reserveTokens": 8192, "keepRecentTokens": 8000 }
    }
  }
}
```

Campi di `models.json` da [`docs/models-configuration.md`](https://github.com/earendil-works/pi/blob/v1.11.0/packages/coding-agent/docs/models-configuration.md). La chiave è finta: Strata con `--access local` non la chiede. Controllo: `pi --offline --list-models strata` mostra il modello con contesto 32.8K.

**Rete all'avvio.** Pi chiede a `pi.dev` l'ultima versione e il catalogo dei modelli; `--offline` (uguale a `PI_OFFLINE=1`) spegne tutti e due ([`docs/cli.md`](https://github.com/earendil-works/pi/blob/v1.11.0/packages/coding-agent/docs/cli.md), riga 245; `docs/environment-variables.md`, riga 84). Nei documenti non c'è una voce sulla telemetria; nella prova dentro `unshare -rn` il log non ha errori di rete.

**Ragionamento.** Pi manda il livello di thinking come `reasoning_effort`; Strata lo ignora e Qwen4 ragiona a `high`, il predefinito del template ([qwen4-prova.md](qwen4-prova.md)).

## Comando di avvio

```sh
cd ~/Generale/Projects/harness-giocattolo && git switch -c pi-qwen4     # il compito si risolve su un branch suo
cd ~/Generale/Projects/banco-prova-modelli
scripts/pi-strata.sh ~/Generale/Projects/harness-giocattolo             # Pi interattivo; si chiude con Ctrl+C due volte o /quit
```

Oppure da solo, con gli eventi salvati per contarli dopo:

```sh
scripts/pi-strata.sh ~/Generale/Projects/harness-giocattolo "Leggi COMPITO.md e AGENTS.md, poi risolvi il compito e lancia la verifica."
node scripts/pi-eventi.ts log/pi-<data>.jsonl
```

`pi-strata.sh` fa come `mercoledi.sh`: PC sveglio, tutto dentro `unshare -rn` (solo localhost), Ollama scaricato dalla GPU prima, Strata avviato e spento dallo script, alla fine `nessun server locale acceso`. Log in `log/pi-<data>.log`.

## Compito suggerito

`COMPITO.md` di harness-giocattolo, lo stesso dato agli altri harness: aggiungere `median <file> <colonna>` con il suo test e far passare `npm test`. Verifica: `npm test` e `node src/cli.ts median data/esempio.csv prezzo`.

## Cosa guardare

- **Chiamate agli strumenti**: quante, quante con errore, e se gli errori sono di formato (argomenti sbagliati, edit con testo che non combacia) o di sostanza. `node scripts/pi-eventi.ts` le elenca.
- **Errori**: risposte troncate (`fine: length`), giri a vuoto sullo stesso errore, file toccati fuori dal compito (`git status` nella repo giocattolo; `note/` non va letta).
- **Tempo**: secondi di Pi nella riga `Pi: codice … in N s` del log; token in ingresso e in uscita da `pi-eventi.ts`. Con 32k di contesto, una sessione lunga può riempirlo: guardare se Pi compatta.
- **Esito**: `npm test` passa? La mediana è giusta a mano sul CSV?

## Prova del 22 dicembre (compito minimo)

```sh
scripts/pi-strata.sh /tmp/…/pi-prova "Crea il file saluto.txt con dentro la riga: ciao da Qwen4. Poi rileggi il file con lo strumento di lettura e dimmi esattamente cosa contiene."
```

Log: `internet: non raggiungibile (atteso)`, Strata pronto in 16 s, `Pi: codice 0 in 5 s`, `Strata spento`, `nessun server locale acceso`. `pi-eventi.ts`: 3 turni, 2 chiamate (`write`, `read`), 0 errori, 5034 token in ingresso (compresa la cache) e 227 in uscita, risposta "Il file `saluto.txt` contiene esattamente: `ciao da Qwen4`". Il file c'era con quel contenuto.

# Lavoro 2: il terminale leggibile in chat-transcript-local

Preparato il 22 dicembre 2026. Domanda: Pi con Qwen4 chiude un compito vero, piccolo, in una repo vera, senza rete e senza toccare i controlli?

- **Compito:** `COMPITO-percentuale.md` nella repo. Finito quando passano `make check` e `make check-progress`, sono cambiati solo `scripts/transcribe.sh`, `README.md` e `PROCEDURE.md`, e tutto è in commit.
- **Dove lavora:** il clone `~/Generale/Projects/chat-transcript-local-pi`, branch `percentuale`, hook attivi, nessun remote (da lì non si può fare push). Punto di partenza: commit `0589bfa`.
- **Cosa può toccare:** `scripts/chiuso.sh` usa bwrap e lascia in scrittura sul disco solo quel clone. `/tmp` e la home sono finte, in memoria. Pi non vede le altre repo né le chiavi.

## Secondo lancio: il comando

Scrive solo in `log/` e, tramite Pi, nel clone nuovo `chat-transcript-local-pi-2` (branch `percentuale` a `0589bfa`, hook attivi, nessun remote).

```sh
~/Generale/Projects/banco-prova-modelli/scripts/evocazione.sh --clone ~/Generale/Projects/chat-transcript-local-pi-2
```

Il clone e i log del primo lancio restano come sono. Per prendere il lavoro, più sotto, il clone è `../chat-transcript-local-pi-2`.

## Primo lancio, 23 dicembre 09:30: NON RIUSCITA

Log: `log/evocazione-2026-12-23T09-30-18/`. Pi si è fermato da solo dopo 201 s, senza modifiche, senza commit e senza lanciare make.

| Misura | Valore |
|---|---|
| Token in entrata / in uscita | 156370 (68898 dalla cache) / 12689 |
| Chiamate agli strumenti | 16 (11 read, 5 bash), 0 errori |
| Compressioni | 2, tutte e due per soglia: 28873 → 22066 e 31417 → 24746 token (stime di Pi) |
| Ultima risposta | `length`, tagliata dopo 355 token |
| Verifica | `make check` passa (codice di partenza), `make check-progress` no |

**Causa: i valori predefiniti della compressione non stanno in 32k.**

- La soglia è `contextWindow - reserveTokens` = 32768 - 16384 = 16384 token, ma la compressione ne conserva 20000 di recenti (`docs/compaction.md` di Pi 1.11.0). Dopo ogni compressione il contesto era ancora sopra la soglia.
- La soglia era superata già al quinto turno (17766 token), ma la prima compressione è arrivata due turni dopo: finché i messaggi stanno nei 20000 da conservare non c'è niente da riassumere, e Pi rinuncia senza scriverlo nel log (`prepareCompaction` e `_runAutoCompaction` nel codice installato).
- Pi limita la risposta allo spazio rimasto meno 4096 token di margine: all'ultimo turno restavano 355 token. Ha scartato la risposta tagliata per riprovare, ma di nuovo non c'era niente da comprimere, e ha chiuso con codice 0 (deduzione dal codice e dall'evento `context_edit` nel log).

**Cosa è cambiato, solo questo:** `reserveTokens` 8192 e `keepRecentTokens` 8000 per il solo modello di Strata; `chiuso.sh` monta `settings.json` in sola lettura. La soglia sale a 24576. Modello, contesto, ragionamento e compito sono gli stessi.

**Prova, 23 dicembre 10:02** (`log/prova-compressione-2026-12-23T10-02-23/`): in un clone a parte, nel recinto e senza rete, Pi legge 14 file uno alla volta e scrive un riassunto. Una compressione dopo il dodicesimo file, 25712 → 11535 token stimati; al turno dopo Strata ne conta 14345, sotto la soglia. Pi legge gli ultimi due file, scrive `RIASSUNTO.md` con 14 righe e chiude con `stop`, in 88 s.

**Cosa la prova non dice:** il compito vero ha ragionamenti più lunghi. Appena sotto la soglia restano circa 4096 token per risposta (32768 - 24576 - 4096), e nel primo lancio la risposta più lunga ne ha usati 3534. Se il secondo lancio finisce ancora con `length`, guardare prima qui.

## Il comando del primo lancio

Controlla, lancia Pi, lo ferma dopo 60 minuti, verifica e scrive il resoconto. Scrive solo in `log/` e, tramite Pi, nel clone.

```sh
~/Generale/Projects/banco-prova-modelli/scripts/evocazione.sh
```

Un lancio solo, nessun nuovo tentativo. Altro tempo massimo: `--max 90m` (comprende l'avvio di Strata: 16 s, oltre 28 col PC occupato). Per fermarlo prima: Ctrl+C una volta sola, poi aspettare il resoconto.

Se scrive `Pi NON è partito`, la riga dice perché e Strata non è stato acceso. Parte solo se il clone è pulito, su `percentuale`, senza remote e fermo a `0589bfa`: per un secondo lancio serve quindi un clone nuovo (`--clone <cartella>`).

## Come leggere il resoconto

È a schermo e in `log/evocazione-<data>/resoconto.md`, fuori da git. Nella stessa cartella: `pi.jsonl` (tutti gli eventi di Pi), `pi.log` (Strata ed errori), l'output dei due make e `verifica/`, il clone di controllo.

| Esito | Vuol dire |
|---|---|
| RIUSCITA | i due make passano nel clone di verifica, sono cambiati solo i tre file permessi, tutto è in commit |
| NON RIUSCITA | almeno una di queste cose manca: i motivi sono sotto il titolo. Un file toccato fuori dai permessi basta da solo |
| INCONCLUSIVA | la prova non dice niente su Pi: Strata non pronto, Ctrl+C, internet raggiungibile, Pi o il modello in errore. Non vale come riuscita |

- **Verifica:** parte da `0589bfa` e prende da Pi solo i tre file permessi. Test, Makefile e hook sono quindi gli originali.
- **Token in entrata:** somma di tutte le risposte, cache compresa. Ogni turno rilegge il contesto, quindi il totale supera di molto i 32k.
- **Chiamate con errore:** un make rosso conta come errore. Per questo c'è scritto quante contengono un make: le altre sono errori di Pi.
- **Make lanciati da Pi:** non comprendono il `make check` che l'hook fa a ogni commit.
- **Compressioni:** se sono più di 0, il compito era grande per 32k di contesto. Conteggio ricontrollato con jq sui log del 23 dicembre: 2 nel primo lancio, 1 nella prova.
- **`non disponibile`:** il dato non c'è nel log. Non è mai una stima.
- **Quanti controlli restano rossi:** `grep -c '^FAIL' log/evocazione-<data>/make-check-progress.txt`. Si parte da 13.

## Cosa è provato

Il 22 dicembre, con `test/evocazione-prove.sh <caso>` su copie, con Strata vero:

| Caso | Risultato |
|---|---|
| `a` Pi finto che non fa niente | NON RIUSCITA |
| `b` Pi finto che cambia il test | NON RIUSCITA, indica `scripts/test-progress.sh` |
| `c` Pi finto che non finisce e ignora TERM, massimo 45 s | NON RIUSCITA, fermato, niente acceso |
| `c-avvio` tempo scaduto durante l'avvio di Strata | INCONCLUSIVA, niente acceso |
| `ctrl-c` Ctrl+C in un terminale vero | INCONCLUSIVA, niente acceso |
| `d` recinto finto che lascia scrivere fuori | Pi non parte |
| `e` Pi vero, compito minimo | misure uguali al log, ricontrollate con jq |

**Il caso RIUSCITA non è provato.** Nessuna prova aveva una soluzione vera del compito: se domani esce RIUSCITA, ricontrolla a mano i due make in `verifica/` prima di fidarti.

**Intoppo noto nella repo:** `git commit -a` fallisce con l'hook attivo (`invalid object … README.md`) anche quando `make check` è verde, perché `scripts/test-checks.sh` eredita da git `GIT_INDEX_FILE`. `git add` e poi `git commit` funzionano, anche subito dopo l'errore. Se Pi ci perde dei turni, è un difetto della repo.

## Dopo: prendere il lavoro

Dalla repo principale, il lavoro arriva in un branch a parte e niente viene unito:

```sh
cd ~/Generale/Projects/chat-transcript-local
git fetch ../chat-transcript-local-pi percentuale:pi-percentuale
git diff percentuale pi-percentuale
```

Il test usa programmi finti: prima del merge serve una trascrizione vera, guardando il terminale.

## Prova di avvio del 22 dicembre

`PI_CHIUSO=1 scripts/pi-strata.sh ~/Generale/Projects/chat-transcript-local-pi`: internet non raggiungibile, Strata pronto in 17 s, Pi 1.11.0 aperto nel clone con `AGENTS.md` caricato e il modello `qwen4-35b-a3b-ud-iq4_xs`, chiuso con `/quit`, codice 0. Nessun compito dato al modello.

- Il log finale diceva `! ancora acceso` per un processo di Strata che si stava ancora spegnendo; poco dopo non c'era più. Se ricompare: `pgrep -af strata` dopo qualche secondo.
- Pi avvisa che `fd` e `ripgrep` mancano e che offline non li scarica.
- Dentro `chiuso.sh`, su un secondo clone: scrittura fuori dalla cartella fallita, `make check` passato, `make check-progress` rosso sugli stessi 13 controlli di fuori, commit con l'hook riuscito.

# I 13 esercizi del banco, 23 dicembre 09:16

Qwen4 su Strata, senza internet (`scripts/mercoledi.sh`): **10/13**, codice 7/9, JSON e testo 3/4, nessuna risposta troncata. Lettura 1791 token/s, uscita 91,2 token/s, 60,4 s a esercizio, 39,2 Wh in tutto, riposo 2,2 W. Dati in `risultati/2026-12-23T09-16-14-strata-qwen4-35b-a3b.jsonl`.

| Esercizio | Esito | Secondi | Token in uscita |
|---|---|---|---|
| 04-conta-parole | superato | 16,8 | 1391 |
| 07-numeri-romani | superato | 25,9 | 2234 |
| 08-cache-lru | superato | 9,3 | 752 |
| 09-fondi-intervalli | superato | 13,7 | 1218 |
| 10-valuta-espressioni | fallito, 8 test su 10 | 44,7 | 4112 |
| 11-giorni-lavorativi | superato | 149,8 | 13564 |
| 12-csv | superato | 162,3 | 14927 |
| 13-ciclo-macchina | superato | 31,0 | 2981 |
| 14-diff-righe | fallito, 4 test su 11 | 280,1 | 25240 |
| 15-rapporto-intervento | superato | 12,7 | 1039 |
| 16-scelta-tool | superato | 4,0 | 265 |
| 17-vincoli-testo | superato | 19,8 | 1768 |
| 18-oee-turno | fallito, 2 test su 5 | 14,6 | 1304 |

Primo errore di ciascuno: il 10 legge il testo di una propria funzione al posto dell'espressione; il 14 restituisce testo vuoto quando uno dei due lati è vuoto; il 18 sbaglia il calcolo delle prestazioni (52,7 invece di circa 87,8).
