# Hardware e software del PC di prova

Rilevato il 22 novembre 2026, software aggiornato il 21 dicembre 2026. Ogni misura del banco va letta insieme a questa scheda: se cambia qualcosa qui, le misure vecchie e nuove non sono più confrontabili alla pari.

## Hardware

| Parte | Valore | Comando |
|---|---|---|
| CPU | AMD Ryzen 7 7800X3D, 8 core / 16 thread, max 5053 MHz | `lscpu` |
| RAM | 32 GB DDR5 (2 × 16 GiB, 2 slot liberi), 4800 MT/s | `sudo dmidecode -t memory` |
| GPU | NVIDIA GeForce RTX 2080, 8192 MiB | `nvidia-smi` |

Banda teorica della RAM in dual channel: 4800 MT/s × 8 byte × 2 canali = 76,8 GB/s (calcolato con Python). Per Inkling è il limite che conta, perché gli esperti stanno in RAM e la CPU li rilegge a ogni token.

## Software

| Programma | Versione |
|---|---|
| Sistema | Fedora 45, kernel 7.3.9-300.fc45.x86_64 (rilevato il 21 dicembre 2026; fino a novembre 7.3.4-300.fc45.x86_64) |
| Driver NVIDIA | 620.85.02 (rilevato il 21 dicembre 2026); prima 620.73.04 dal 24 novembre, e 620.70.06 per le misure locali fino al 23 novembre |
| llama.cpp | 1.2.0-dev, build 13578, commit 58b4833a3, release ufficiale ggml-org `llama-b13578-bin-ubuntu-cuda-13.5-x64` + `cudart-…` (SHA256 controllati), installata il 21 dicembre 2026 in `~/.local/opt/llama-b13578/`. La build precedente (1.0.0-dev, build 12607, commit 1fdda89a4, Clang 19.1.7) resta in `~/.local/bin/llama-b12607` |
| Strata | 0.2.36 (Control 0.1.87), installato il 21 dicembre 2026 con `install.sh` della release (SHA256 78dcd25f…); motore Inkling `strata-inkling` 0.1.83 cuda13 (467 MB); motore Qwen4 `q4_lite` 0.1.89 cuda13 (331 MB, scaricato il 22 dicembre 2026) |
| Ollama | 0.40.16 |

Dalla build 13578 `llama serve` fa da router: lancia in background `llama service run --detached`, che resta acceso dopo aver chiuso il comando, dà al modello il nome del file e risponde a `/props` con `n_ctx` 0. Il banco usa quindi `llama-server` (un solo modello, un solo processo) con `--alias`.

### Misure del 21 dicembre 2026 (Inkling IQ4_NL, 1 esercizio, `npm run bench -- --esercizi 1`)

| Motore | Lettura del prompt lungo (circa 4586 token), token/s | Riposo GPU |
|---|---|---|
| llama.cpp b12607, `llama serve`, 23 novembre (run da 10 esercizi, `risultati/riepilogo.md`) | 59 (4587 token) | 6,1 W |
| llama.cpp b13578, un giro alle 17:20 | 56,8 | 6,4 W |
| Strata 0.2.36, tre giri | 90,9 / 90,3 / 90,4 | 6,5 W, poi 34 W |
| llama.cpp b13578, tre giri subito dopo Strata | 64,3 / 64,4 / 64,3 | 34-35 W |

La lettura del prompt di llama.cpp cambia tra 56,8 e 64,3 con la GPU a riposo a 6 o a 34 W: probabilmente la scheda è rimasta a frequenze alte dopo Strata (ipotesi, non verificata). Per confrontare i motori conta la misura fatta nelle stesse condizioni.

### Diagnosi della lettura del prompt, sera del 21 dicembre 2026 (Inkling IQ4_NL)

Misura fuori dal banco (non entra nei `.jsonl`): lo stesso prompt lungo del banco (`testoLungo`, seme 42, 2800 parole, sessione nuova a ogni prova) con `max_tokens` 1 per la lettura, poi il prompt della mediana con `max_tokens` 400 per l'uscita, `temperature` 0. Sulla configurazione di partenza torna con il banco: Strata 89,5 token/s in lettura e 24,3 in uscita, contro 90,4 e 24,2 dei `.jsonl`. Un parametro per prova; GPU a riposo prima di ogni prova tra 6 e 10 W.

| Prova | Motore e cambio (uno solo) | Riga del log su cui si basa | Lettura, token/s | Uscita, token/s | VRAM (processo / totale dopo) |
|---|---|---|---|---|---|
| S0 | Strata, come nel banco | `experts=93 GPU0 … / 2979 host`; motore lanciato con `--vram-experts-gb 0.42 --ram-experts-gb 12.57` | 89,5 | 24,3 | 4980 / 5579 MiB |
| S1 | `STRATA_INK_EXACT=1` | `cold experts: … CPU lane 44.0 ms/token, copy into the card 203.8 ms/token -> computed on the CPU` | 90,0 | 5,9 | 4970 / 5569 MiB |
| S2 | `--set chunk=2048` | `prefill chunk 512 (auto … --chunk N sets it)` | 102,7 | 24,2 | 6262 / 6861 MiB |
| S3 | `--set vram-experts-gb=2.0` | `memory: … 2227 MiB free now` | 94,3 | 30,2 (373 token) | 6602 / 7201 MiB |
| L0 | llama.cpp, `-ub 256 --no-op-offload` (banco, `.jsonl` 17:36-17:40) | | 64,3 | 21,9 | |
| L1 | senza `--no-op-offload` | (b13578 a verbosità 3 non stampa i buffer CUDA: VRAM da `nvidia-smi`) | 116,0 | 21,9 | 5088 / 5727 MiB |
| L2 | `-ub 512` | `prompt processing … 226.90 tokens per second` | 224,8 | 21,9 | 5170 / 5813 MiB |
| L3 | `-ub 1024` | | 344,1 | 22,0 | 5338 / 5995 MiB |

Lettura dei numeri (deduzioni, non misure):
- Strata 0.2.36 con `strata-inkling` 0.1.83 tiene in VRAM solo 93 esperti su 3072 (0,42 GB), anche con 2,2 GB liberi, e mette gli altri 15,8 GB in RAM non bloccata (`not pinned (larger than 45% of the available RAM)`). Il motore di PolyStrata ne tiene circa 1000 su una scheda da 8 GB (`docs/models/inkling.md`: "998 of 3,072" sulla Quadro RTX 4000) e arriva a 419-447 in lettura solo con `--prompt-int8` (329-338 senza) su una RTX 2070 Super: è un altro motore, il confronto non è alla pari.
- La scelta CPU/GPU per gli esperti freddi pesa sull'uscita, non sulla lettura (S1).
- Su llama.cpp la lettura quasi raddoppia a ogni raddoppio di `-ub` (116 → 225 → 344): con l'op offload gli esperti in RAM si copiano in GPU una volta per micro-batch, e più token per copia vuol dire meno copie. L'uscita non cambia.

#### Ultimi parametri su llama-server (stessa misura, partenza da L3)

| Prova | Cambio (uno solo) | Lettura, token/s | Uscita, token/s | VRAM processo / totale dopo | Riposo prima |
|---|---|---|---|---|---|
| P1 | `-c 32768` | 348,1 | 22,2 | 5946 / 6578 MiB | 2,6 W |
| P2 | `-ub 2048` | 471,4 | 21,9 | 6388 / 7033 MiB | 28,6 W (GPU non ancora a riposo dopo P1) |
| P3 | `--moe-cache-mib 512` | 455,8 (−3,3%) | 15,4 | 6896 / 7543 MiB | 6,6 W |
| P4 | P2 ripetuta 3 volte | 468,1 / 473,2 / 471,6 | 21,9 / 22,3 / 22,3 | 6388 / 7024-7054 MiB | 3,9-8,1 W |

P3 scartata: l'uscita cala (su 400 token; con risposte più lunghe non provato). Configurazione finale in `bench/modelli.json` (`inkling2mini`): `-ngl 99 --n-cpu-moe 22 -c 32768 -fa on -ub 2048 -np 1`, circa 1,1 GB di VRAM liberi con il desktop acceso.

Il 34 W a riposo non resta senza processi: spento Strata, `nvidia-smi` dà 18,4 W (P5) dopo 2 s, 8,0 W (P8) dopo 22 s, 5,1 W dopo 82 s, con nessun processo di calcolo. Nelle misure delle 17:33-17:40 c'era sempre un motore caricato.

La generazione di un solo esercizio (22 token/s su llama.cpp, 24 su Strata) non si confronta con i 19,0 token/s di novembre: quella era la media di 10 esercizi, questa è un esercizio solo.

## Modelli

| Modello | Dove gira | Dimensione | GPU/CPU | Note |
|---|---|---|---|---|
| qwen3.5:4b | Ollama | 3,3 GB | non misurato | |
| gemma4:e4b | Ollama | 6,6 GB | non misurato | |
| qwen3:8b | Ollama | 5,2 GB (5,3 GB caricato) | 100% GPU | contesto 4096 |
| qwen3.5:9b | Ollama | 6,6 GB (6,2 GB caricato) | 17% CPU / 83% GPU | contesto 4096 |
| Inkling 2 Mini IQ4_NL | llama.cpp | 17,6 GB | esperti di 22 layer su 24 in RAM | comando in `bench/modelli.json`; dal 21 dicembre lettura circa 470 token/s, uscita circa 22 |
| Qwen4-35B-A3B UD-IQ4_XS | llama.cpp o Strata | 32,0 GB (+19 GB preparati da Strata) | esperti di 32 blocchi su 40 in RAM (llama.cpp) | 22 dicembre: lettura circa 1050 (llama.cpp) e 1736 token/s (Strata), uscita 49 e 81 ([qwen4-prova.md](qwen4-prova.md)) |

La colonna GPU/CPU per Ollama viene da `ollama ps`, con il contesto predefinito di Ollama (4096). Con un contesto più grande la parte in CPU cresce: nel banco il contesto va fissato e scritto nei risultati.
