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
| Strata | 0.2.36 (Control 0.1.87), installato il 21 dicembre 2026 con `install.sh` della release (SHA256 78dcd25f…); motore Inkling `strata-inkling` 0.1.83 cuda13 (467 MB) |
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

La generazione di un solo esercizio (22 token/s su llama.cpp, 24 su Strata) non si confronta con i 19,0 token/s di novembre: quella era la media di 10 esercizi, questa è un esercizio solo.

## Modelli

| Modello | Dove gira | Dimensione | GPU/CPU | Note |
|---|---|---|---|---|
| qwen3.5:4b | Ollama | 3,3 GB | non misurato | |
| gemma4:e4b | Ollama | 6,6 GB | non misurato | |
| qwen3:8b | Ollama | 5,2 GB (5,3 GB caricato) | 100% GPU | contesto 4096 |
| qwen3.5:9b | Ollama | 6,6 GB (6,2 GB caricato) | 17% CPU / 83% GPU | contesto 4096 |
| Inkling 2 Mini IQ4_NL | llama.cpp | 17,6 GB | esperti di 22 layer su 24 in RAM | comando in [inkling-llamacpp.md](inkling-llamacpp.md), circa 19 token/s |

La colonna GPU/CPU per Ollama viene da `ollama ps`, con il contesto predefinito di Ollama (4096). Con un contesto più grande la parte in CPU cresce: nel banco il contesto va fissato e scritto nei risultati.
