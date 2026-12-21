# Qwen4-35B-A3B UD-IQ4_XS: la sera della prova

Preparato il 21 dicembre 2026. Domanda: quanto veloce legge un prompt di circa 4600 token, su llama.cpp e su Strata, con lo stesso file. Metro: Inkling oggi, nelle stesse condizioni, fa 64 token/s su llama.cpp e 90 su Strata ([hardware.md](hardware.md)).

**Soglie** (lettura del prompt lungo del banco, il motore migliore dei due): sopra 500 token/s entra nel lavoro 2 accanto a gemma; sotto 200 si lascia stare; in mezzo una prova sola con Pi, poi si decide.

## File

`unsloth/Qwen4-35B-A3B-GGUF`, cartella `UD-IQ4_XS`: `-00001-of-00002.gguf` (20 516 282 464 byte) e `-00002-of-00002.gguf` (11 520 258 240 byte, la tabella PLE/engram), 32,04 GB in tutto (API di Hugging Face, 21 dicembre). Servono tutti e due; mmproj, imatrix e MTP no. Cartella: `~/models/qwen4-35b-a3b/`. Lo SHA256 prova che il file è integro, cioè uguale a quello pubblicato, non che è sicuro.

## Comandi, in ordine

`npm run modelli` è `scripts/modelli.ts` con `modelli.lock.json`. `scarica` provato il 21 dicembre su `imatrix.gguf` di Inkling (90 MB): interrotto al 44%, ripreso, SHA256 giusto; circa 4 MB/s, cioè circa 2 ore e un quarto per i 32 GB di Qwen4 (stima).

```sh
npm run modelli -- controlla                    # Inkling a posto, Qwen4 mancante; editori solo ggml-org e unsloth
npm run modelli -- mostra qwen4-35b-a3b         # file, byte, SHA256, spazio libero
npm run modelli -- scarica qwen4-35b-a3b        # al commit del lock; riprende da solo, il file diventa utilizzabile solo con SHA256 giusto
npm run modelli -- controlla                    # ora Qwen4 a posto
```

**llama.cpp** (porta 8080). `llama-server`, non `llama serve`: dalla b13578 `llama serve` fa da router, lascia acceso in background `llama service run --detached` e risponde a `/props` con `n_ctx` 0, che ferma il banco.

```sh
llama-server -m ~/models/qwen4-35b-a3b/Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf --alias qwen4-35b-a3b \
  -ngl 99 --n-cpu-moe 41 -c 16384 -fa on -np 1 --jinja --port 8080
# controllo del template (sotto), poi:
npm run bench -- --model qwen4-35b-a3b --esercizi 1 --ripetizioni 3
kill <pid>; pgrep -af llama; ss -ltn | grep 808     # niente deve restare acceso
```

Parametri di partenza, da misurare: `-ngl 99 --n-cpu-moe 41` mette in RAM gli esperti di tutti i blocchi (40 più il blocco MTP `blk.40`, [Strata QWEN4_35B.md](https://github.com/Niko1221/Strata/blob/main/docs/QWEN4_35B.md), riga 36); poi si abbassa `--n-cpu-moe` di qualche blocco alla volta finché la VRAM regge, guardando nel log quale buffer non entra ([inkling-llamacpp.md](inkling-llamacpp.md), "Cosa riempie la VRAM"). Niente `-ub 256` né `--no-op-offload`: servivano a far stare Inkling in VRAM e rallentano la lettura del prompt ([piano evocazioni](https://github.com/Chiaf1/playbook-agenti/blob/main/piani/evocazioni.md), lavoro 1). Se all'avvio manca memoria per il compute buffer, prima `-ub 512`, poi le altre.

**Strata** (porta 8081, solo dopo aver spento llama.cpp: il banco si ferma se l'altro risponde).

```sh
strata launch --model-path ~/models/qwen4-35b-a3b --family qwen4-35b-a3b --model UD-IQ4_XS \
  --context 16k --vision off --access local --port 8081 --plan       # quanto scarica: motore e livello MTP
strata launch ... (gli stessi flag) --yes --no-tui
curl -s localhost:8081/v1/models                                    # id vero; Strata accetta qualunque nome
npm run bench -- --model strata-qwen4-35b-a3b --esercizi 1 --ripetizioni 3
strata launch --stop; pgrep -af -i strata; ss -ltn | grep 808
```

Fonti: flag in [TERMINAL_LAUNCH.md](https://github.com/Niko1221/Strata/blob/main/docs/TERMINAL_LAUNCH.md); `--family` insieme a `--model-path` in QWEN4_35B.md, riga 242. Il `--plan` senza file, il 21 dicembre, dice: 32,0 GB di modello più **1,7 GB di livello MTP** scaricato a parte. MTP è acceso per scelta; il file del modello resta lo stesso dei due motori, l'MTP è in più solo su Strata. Se il download del motore o dell'MTP supera 2 GB, ci si ferma. Con `--mtp off` niente download in più e confronto più pulito, ma uno Strata che non si userebbe così.

## Prima di collegare un agente: il chat template

Il template caricato dal server si confronta con quello ufficiale di Qwen (`Qwen/Qwen4-35B-A3B`, `tokenizer_config.json`, chiave `chat_template`, commit `c93e56b88723044caa5fb44d752795e41f7a0cc8`). Unsloth può averlo cambiato per buoni motivi: una differenza si legge, da sola non blocca.

```sh
curl -s https://huggingface.co/Qwen/Qwen4-35B-A3B/raw/c93e56b88723044caa5fb44d752795e41f7a0cc8/tokenizer_config.json \
  | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0)).chat_template)' > /tmp/template-qwen.jinja
curl -s localhost:8080/props | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0)).chat_template)' > /tmp/template-server.jinja
diff -u /tmp/template-qwen.jinja /tmp/template-server.jinja     # su Strata: porta 8081 (anche lì /props ha chat_template)
```

Non provato su Qwen4 (il modello non c'è). Visto su Strata con Inkling: `/props` ha `chat_template`; su llama-server b13578 non controllato.

## Confronto alla pari

Il riposo della GPU cambia la misura: llama.cpp su Inkling ha letto a 56,8 token/s con la GPU a 6 W e a 64,3 subito dopo Strata, con la GPU a 34 W (ipotesi: frequenze rimaste alte). Guarda `riposo` nei `.jsonl` dei due motori; se è diverso, rifai il primo dei due.

## Se qualcosa si incastra

- Strata rifiuta il file o non parte: si scrive l'errore esatto e si resta su llama.cpp. Riserva, non provata: PolyStrata.
- Due sere di noia o installazione incastrata: si passa al lavoro 2 ([piano evocazioni](https://github.com/Chiaf1/playbook-agenti/blob/main/piani/evocazioni.md)).
