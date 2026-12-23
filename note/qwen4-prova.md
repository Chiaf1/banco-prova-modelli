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
  -ngl 99 --n-cpu-moe 41 -c 32768 -fa on -ub 1024 -np 1 --jinja --port 8080
# controllo del template (sotto), poi:
npm run bench -- --model qwen4-35b-a3b --esercizi 1 --ripetizioni 3
kill <pid>; pgrep -af llama; ss -ltn | grep 808     # niente deve restare acceso
```

`-c 32768` (serve agli agenti; non provato su Qwen4) e `-ub 1024` con l'op offload acceso. Su Inkling `-ub 2048` con `-c 32768` porta la lettura a circa 470 token/s con 1,1 GB di VRAM liberi: su Qwen4 si prova dopo, se la VRAM avanza. su Inkling la lettura del prompt lungo passa da 64 (`-ub 256 --no-op-offload`) a 116 (senza `--no-op-offload`), 225 (`-ub 512`) e 344 token/s (`-ub 1024`), l'uscita resta a 22 token/s e la VRAM cresce di circa 250 MiB in tutto ([hardware.md](hardware.md), diagnosi del 21 dicembre). **Misurato su Inkling, non provato su Qwen4.** Se all'avvio manca memoria per il compute buffer, `-ub 512`. Gli altri, da misurare: `-ngl 99 --n-cpu-moe 41` mette in RAM gli esperti di tutti i blocchi (40 più il blocco MTP `blk.40`, [Strata QWEN4_35B.md](https://github.com/Niko1221/Strata/blob/main/docs/QWEN4_35B.md), riga 36); poi si abbassa `--n-cpu-moe` di qualche blocco alla volta finché la VRAM regge, guardando nel log quale buffer non entra ([inkling-llamacpp.md](inkling-llamacpp.md), "Cosa riempie la VRAM"). Niente `--no-op-offload`: serviva a far stare Inkling in VRAM con la build b12607, e con b13578 non serve più (Inkling parte senza, con 5,3 GB di VRAM).

**Strata** (porta 8081, solo dopo aver spento llama.cpp: il banco si ferma se l'altro risponde).

```sh
strata launch --model-path ~/models/qwen4-35b-a3b --family qwen4-35b-a3b --model UD-IQ4_XS \
  --context 32k --vision off --access local --port 8081 --plan       # quanto scarica: motore e livello MTP
strata launch ... (gli stessi flag) --yes --no-tui
curl -s localhost:8081/v1/models                                    # id vero; Strata accetta qualunque nome
npm run bench -- --model strata-qwen4-35b-a3b --esercizi 1 --ripetizioni 3
strata launch --stop; pgrep -af -i strata; ss -ltn | grep 808
```

Su Inkling il motore di Strata parte con `--vram-experts-gb 0.42` e `--chunk 512` (riga `engine started` in `~/.local/state/strata/launch/*.engine.log`): `--set chunk=2048` ha portato la lettura da 89,5 a 102,7 token/s, `--set vram-experts-gb=2.0` l'uscita da 24,3 a 30,2. **Misurato su Inkling, non provato su Qwen4**, che usa un altro motore: prima si legge la riga `engine started` e quanti esperti stanno in VRAM, poi si prova un parametro alla volta.

Fonti: flag in [TERMINAL_LAUNCH.md](https://github.com/Niko1221/Strata/blob/main/docs/TERMINAL_LAUNCH.md); `--family` insieme a `--model-path` in QWEN4_35B.md, riga 242. Il `--plan` senza file, il 21 dicembre, dice: 32,0 GB di modello più **1,7 GB di livello MTP** scaricato a parte. Da dove arriva (QWEN4_35B.md, riga 242, letta il 21 dicembre): sono i 31 tensori `mtp.*` in BF16 (1 717 249 536 byte) presi con richieste HTTP a intervalli dal repo ufficiale `Qwen/Qwen4-35B-A3B` (`terminal/tools/mtp_fetch.py`). Come Strata lo controlla: la stessa riga dice che Strata fissa le revisioni (Unsloth `252c8a4e`, e accetta `85a51187`); un controllo SHA256 dei 1,7 GB non è scritto lì, quindi **non verificato**: dopo il download si guarda nel log se Strata lo dichiara. Gli shard del nostro lock (commit `3260a77d`) hanno gli stessi SHA256 di quelli di `252c8a4e` (API di Hugging Face, 21 dicembre): Strata non dovrebbe riscaricarli (deduzione). MTP è acceso per scelta; il file del modello resta lo stesso dei due motori, l'MTP è in più solo su Strata. Se il download del motore o dell'MTP supera 2 GB, ci si ferma. Con `--mtp off` niente download in più e confronto più pulito, ma uno Strata che non si userebbe così.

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

Il riposo della GPU cambia la misura: llama.cpp su Inkling ha letto a 56,8 token/s con la GPU a 6 W e a 64,3 subito dopo Strata, con la GPU a 34 W (ipotesi: frequenze rimaste alte). Guarda `riposo` nei `.jsonl` dei due motori; se è diverso, rifai il primo dei due. Il 34 W c'era con un motore caricato: senza processi la GPU torna sotto 10 W in circa 20 s ([hardware.md](hardware.md)), quindi tra un motore e l'altro basta aspettare che `nvidia-smi` dica P8.

## La notte prima: `scripts/notte.sh`

In ordine: gemma4:e4b su Ollama (13 esercizi), Inkling su llama-server (avviato e spento dallo script, 13 esercizi), poi `modelli controlla` e `scarica qwen4-35b-a3b`. Log in `log/`. Prova con `--prova` il 21 dicembre: arrivata in fondo, nessun processo rimasto acceso.

Confronto non del tutto alla pari: gemma resta a contesto 16384 (`OLLAMA_CONTEXT_LENGTH` del servizio, cambiarlo vuole sudo), Inkling ora gira a 32768. Il contesto più grande occupa VRAM per la KV cache; sulla velocità con un prompt di 4600 token l'effetto dovrebbe essere piccolo (deduzione: Inkling a 16384 e 32768 con `-ub 1024` ha letto a 344 e 348 token/s).

Appena caricato, llama-server tiene la GPU in P2 a circa 34 W per una ventina di secondi, poi P8 a 6 W (misurato il 21 dicembre, campioni ogni 10 s). Se il banco parte prima, il riposo misurato è 34 W e i Wh escono sbagliati (successo nella prima `--prova`: `riposo: 34.8 W`): lo script aspetta P8 prima del banco.

## Se qualcosa si incastra

- Strata rifiuta il file o non parte: si scrive l'errore esatto e si resta su llama.cpp. Riserva, non provata: PolyStrata.
- Due sere di noia o installazione incastrata: si passa al lavoro 2 ([piano evocazioni](https://github.com/Chiaf1/playbook-agenti/blob/main/piani/evocazioni.md)).

## Risultati del 22 dicembre 2026

Misura fuori dal banco, stesso metodo di [hardware.md](hardware.md) (prompt lungo del banco con `max_tokens` 1 per la lettura, poi il prompt dell'esercizio 04 con `max_tokens` 400 per l'uscita, `temperature` 0, sessione nuova, GPU in P8 prima di ogni misura), senza `reasoning_effort` (vedi sotto). Il prompt lungo per Qwen4 è di circa 3983 token: il tokenizer è diverso da quello di Inkling.

**llama-server b13578**, partenza: `--load-mode mmap --lazy-mode on -ot per_layer_token_embd=CPU -ngl 99 --n-cpu-moe 38 -c 32768 -fa on -ub 1024 -np 1 --jinja`. Una modifica per prova.

| Prova | Cambio | Lettura, token/s | Uscita, token/s | VRAM totale | Libera |
|---|---|---|---|---|---|
| L0 | partenza | 616,8 | 45,3 | 4713 MiB | 3479 MiB |
| P1 | `-ub 2048` | 921,6 | 45,7 | 4861 MiB | 3331 MiB |
| P2 | `--n-cpu-moe 33` (circa 416 MiB a blocco) | 994,1 | 48,3 | 6941 MiB | 1251 MiB |
| P3 | `--n-cpu-moe 32`; un blocco in più lascerebbe meno di 500 MiB | 1001,1 | 48,6 | 7357 MiB | 835 MiB |
| P3 × 3 | ripetuta | 1004 / 1076 / 1073 | 49,1 / 49,1 / 49,1 | 7357 MiB | 835 MiB |

**Strata 0.2.36**, motore `q4_lite` 0.1.89, contesto 32k, MTP acceso, impostazioni automatiche (`--expert-cache auto` mette in VRAM 2009 esperti su 10240, `--prefill 4096` legge il prompt in un pezzo solo). Nessuna prova di parametri: nel log non c'era una leva con un motivo. `--plan`: niente da scaricare per il modello, motore scaricato all'avvio (331 MB). Il livello MTP da 1,7 GB non è stato scaricato: la bozza (`--spec 2`) funziona lo stesso (`drafts accepted 49 of 88`). Al primo avvio Strata ha scritto 19 GB in `~/models/qwen4-35b-a3b/prepared/` (`trunk40-UD-IQ4_XS.gguf`) e 782 MB in `~/packs/`.

| Prova | Lettura, token/s | Uscita, token/s | VRAM totale | RAM del sistema usata |
|---|---|---|---|---|
| S0 | 1730,7 | 79,8 | 7193 MiB | 24,1 GB |
| S0 × 3 | 1733 / 1737 / 1739 | 80,1 / 80,6 / 81,7 | 7193 MiB | 24,3 GB |

**Per motore** (media delle 3 ripetizioni):

| Motore | Lettura del prompt lungo, token/s | Uscita, token/s | VRAM usata | RAM del sistema usata |
|---|---|---|---|---|
| llama-server | 1050,9 | 49,1 | 7357 MiB | circa 5-6 GB (esperti via mmap, nella cache dei file) |
| Strata | 1736,4 | 80,8 | 7193 MiB | circa 24 GB (17,4 GB di esperti bloccati in RAM) |

Soglie: tutti e due sopra 500 in lettura, quindi Qwen4 entra nel lavoro 2 accanto a gemma. Proposta: Strata, 1,65 volte più veloce in lettura e in uscita; il prezzo è la RAM (restano circa 6 GB) e i 19 GB di file preparati. Il banco con un esercizio (`scripts/mercoledi.sh --prova`, senza rete) torna con la misura: lettura 1708,8, uscita 82,1.

**`reasoning_effort`.** Il template di Qwen4 accetta solo `low`, `high`, `xhigh`, `off`; senza valore usa `high`. llama-server con il `medium` del banco risponde 400 (`reasoning_effort "medium" is not supported by the chat template`): così il banco non gira su llama-server. Strata accetta `medium` e lo trasforma in `high` (`serve/qwen4_dialect.py`, tabella `EFFORT`, terminale 0.1.87): Qwen4 ragiona a `high`. Corretto il 23 dicembre: prima qui c'era scritto che Strata ignora il livello.

**`low` funziona.** Il template scrive in testa al prompt `Reasoning effort is set to <livello>.`, quindi `low` cambia il testo mandato al modello (riga 120 di `chat_template.jinja` nel pack). Misura del 23 dicembre, stesso compito minimo (una funzione bash per la mediana), 32k, `temperature` 0,6, due semi a testa:

| Livello | Token in uscita | Di cui ragionamento |
|---|---|---|
| nessuno | 1761 / 1517 | 1258 / 1048 |
| `high` | 1762 / 1060 | 1357 / 678 |
| `medium` (= `high`) | 1628 / 2055 | 1216 / 1559 |
| `low` | 1262 / 377 | 726 / 45 |

In media 820 token con `low` contro 1631 con `high` (le sei misure delle prime tre righe): circa la metà. Sono due campioni e il codice prodotto non è stato controllato, quindi dà solo l'ordine di grandezza. Non adottato: il terzo lancio di Pi resta a `high`.

**Chat template.** Ufficiale: `tokenizer-compat/chat_template.jinja` al commit `c93e56b8` (il `tokenizer_config.json` principale non ha più la chiave `chat_template`). llama-server e Strata caricano lo stesso template, quello di Unsloth. Unica differenza con l'ufficiale, a parte i fine riga (CRLF nell'ufficiale): nei turni passati dell'assistente `<think>` sta dentro il blocco `{% generation %}` invece che fuori. Il testo prodotto è lo stesso; cambia solo la maschera dei token per l'addestramento, che un server non usa (deduzione).
