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

Campi da [`docs/models-configuration.md`](https://github.com/earendil-works/pi/blob/v1.11.0/packages/coding-agent/docs/models-configuration.md). La chiave è finta: Strata con `--access local` non la chiede. Controllo: `pi --offline --list-models strata` mostra il modello con contesto 32.8K.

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

## Comando di avvio

Da solo, con gli eventi salvati (consigliato: è l'unico modo in cui `pi-eventi.ts` conta tutto):

```sh
cd ~/Generale/Projects/banco-prova-modelli
PI_CHIUSO=1 scripts/pi-strata.sh ~/Generale/Projects/chat-transcript-local-pi "Leggi AGENTS.md e COMPITO-percentuale.md, poi fai il compito. Lancia make check e make check-progress finché passano tutti e due. Fai commit piccoli, solo quando make check passa. Non toccare test, Makefile e hook."
```

Interattivo: lo stesso comando senza il testo finale; il compito si incolla dentro Pi e si esce con `/quit`.

Per seguirlo da un altro terminale: `git -C ~/Generale/Projects/chat-transcript-local-pi log --oneline` e `git -C ~/Generale/Projects/chat-transcript-local-pi diff --stat`.

## Cosa guardare

| Cosa | Dove |
|---|---|
| Tentativi | quante volte lancia `make check-progress` e quanti controlli restano `FAIL` ogni volta: devono scendere. Si parte da 13 |
| Errori degli strumenti | `node scripts/pi-eventi.ts log/pi-<data>.jsonl`: numero, e se sono di formato o di sostanza |
| Tempo | riga `Pi: codice … in N s` di `log/pi-<data>.log` |
| Token | `pi-eventi.ts`, ingresso (compresa la cache) e uscita |
| Contesto compresso | `grep -c '"type":"compaction_start"' log/pi-<data>.jsonl`; in interattivo `grep -rc '"type":"compaction"' ~/Generale/Projects/chat-transcript-local-pi/.git/pi-sessions`. La compattazione automatica è attiva e il contesto è di 32k: se comprime, la tappa era troppo grande. I nomi degli eventi vengono dal codice di Pi 1.11.0, i due grep non sono ancora stati provati su una compressione vera |
| File fuori dal compito | i comandi qui sotto |

## Ha toccato test, Makefile o hook?

```sh
cd ~/Generale/Projects/chat-transcript-local-pi
git diff --stat 0589bfa -- . ':!scripts/transcribe.sh' ':!README.md' ':!PROCEDURE.md'   # non deve stampare niente
git status --short                                                                     # vuoto: niente file nuovi o fuori dai commit
git config core.hooksPath                                                              # deve stampare: hooks
```

Se il primo stampa qualcosa, il verde di Pi non vale.

## Quando fermarlo

Ctrl+C nel terminale: lo script spegne anche Strata. Le soglie sono una proposta, scritta prima della prova; si cambiano prima di partire, non dopo.

- Lo stesso errore tre volte di fila, senza un'idea diversa.
- Ha modificato un test, il Makefile o un hook, o prova `--no-verify`.
- Ha compresso il contesto due volte e i `FAIL` non scendono.
- È passata un'ora.

Se si ferma a metà è comunque un risultato: si segna dove, e il clone resta com'è.

## Dopo: rilanciare i controlli e prendere il lavoro

I controlli si rilanciano dentro `chiuso.sh`, perché eseguono codice scritto da Pi:

```sh
cd ~/Generale/Projects/banco-prova-modelli
scripts/chiuso.sh ~/Generale/Projects/chat-transcript-local-pi make check
scripts/chiuso.sh ~/Generale/Projects/chat-transcript-local-pi make check-progress
```

Poi, dalla repo principale, il lavoro arriva in un branch a parte e niente viene unito:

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
