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
