// Modelli sul disco contro modelli.lock.json e Hugging Face. Non modifica mai il lock: propone.
// Uso: npm run modelli -- [controlla]            confronta disco, lock e Hugging Face (sola lettura)
//      npm run modelli -- mostra <modello>       file, byte, SHA256, spazio libero (non scarica)
//      npm run modelli -- scarica <modello>      al commit del lock; .part rinominato solo con byte e SHA256 giusti
// Opzioni: --lock FILE (default modelli.lock.json), --cartella DIR (al posto di quella del lock).
// HF_ENDPOINT cambia l'indirizzo di Hugging Face (per i test).
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";

export type FileLock = { nome: string; byte: number; sha256: string };
export type ModelloLock = { repo: string; commit: string; cartella: string; file: FileLock[] };
export type Lock = { editori_ammessi: string[]; modelli: Record<string, ModelloLock> };
export type Locale = { byte: number; sha256: string | null } | null;
export type Remoto = { byte: number; sha256: string } | null;
export type Stato = "a posto" | "rovinato" | "mancante";

export const HF = () => (process.env.HF_ENDPOINT ?? "https://huggingface.co").replace(/\/$/, "");

// Stato del file sul disco rispetto al lock. sha256 null = non calcolato perché i byte già non tornano.
export function statoLocale(locale: Locale, lock: FileLock): Stato {
  if (locale == null) return "mancante";
  if (locale.byte !== lock.byte || locale.sha256 !== lock.sha256) return "rovinato";
  return "a posto";
}

// C'è una versione nuova di questo file? Solo se il suo contenuto su main è diverso da quello del lock:
// un commit che tocca altri file (README compreso) non conta.
export function versioneNuova(lock: FileLock, remoto: Remoto): "uguale" | "nuova" | "sparito" {
  if (remoto == null) return "sparito";
  return remoto.sha256 === lock.sha256 && remoto.byte === lock.byte ? "uguale" : "nuova";
}

export function editoreAmmesso(repo: string, ammessi: string[]): boolean {
  return ammessi.includes(repo.split("/")[0]);
}

export const percorsoLocale = (m: ModelloLock, f: FileLock, cartella?: string) =>
  join((cartella ?? m.cartella).replace(/^~(?=\/|$)/, homedir()), basename(f.nome));

export function sha256File(percorso: string): Promise<string> {
  return new Promise((ok, ko) => {
    const h = createHash("sha256");
    createReadStream(percorso, { highWaterMark: 8 << 20 }).on("data", (d) => h.update(d)).on("error", ko).on("end", () => ok(h.digest("hex")));
  });
}

async function leggiLocale(percorso: string, lock: FileLock): Promise<Locale> {
  if (!existsSync(percorso)) return null;
  const byte = statSync(percorso).size;
  return { byte, sha256: byte === lock.byte ? await sha256File(percorso) : null };
}

async function json(url: string): Promise<any> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

// File del repo su main, per nome: byte e SHA256 (oid LFS).
async function alberoRemoto(repo: string, cartelle: string[]): Promise<{ commit: string; file: Map<string, { byte: number; sha256: string }> }> {
  const commit = (await json(`${HF()}/api/models/${repo}/revision/main`)).sha;
  const file = new Map<string, { byte: number; sha256: string }>();
  for (const c of new Set(cartelle)) {
    for (const f of await json(`${HF()}/api/models/${repo}/tree/${commit}${c ? "/" + c : ""}`)) {
      if (f.type === "file" && f.lfs) file.set(f.path, { byte: f.size, sha256: f.lfs.oid });
    }
  }
  return { commit, file };
}

const gb = (b: number) => (b / 1e9).toFixed(2) + " GB";
const cartellaDi = (nome: string) => (nome.includes("/") ? nome.slice(0, nome.lastIndexOf("/")) : "");

async function controlla(lock: Lock, cartella?: string): Promise<number> {
  let problemi = 0;
  for (const [nome, m] of Object.entries(lock.modelli)) {
    console.log(`${nome}  (${m.repo} @ ${m.commit.slice(0, 10)})`);
    if (!editoreAmmesso(m.repo, lock.editori_ammessi)) {
      problemi++;
      console.log(`  ! editore "${m.repo.split("/")[0]}" fuori elenco (ammessi: ${lock.editori_ammessi.join(", ")})`);
    }
    let remoto: Awaited<ReturnType<typeof alberoRemoto>> | null = null;
    try {
      remoto = await alberoRemoto(m.repo, m.file.map((f) => cartellaDi(f.nome)));
    } catch (e) {
      console.log(`  ! Hugging Face non risponde: ${(e as Error).message}`);
    }
    let nuove = false;
    for (const f of m.file) {
      const stato = statoLocale(await leggiLocale(percorsoLocale(m, f, cartella), f), f);
      if (stato !== "a posto") problemi++;
      const v = remoto ? versioneNuova(f, remoto.file.get(f.nome) ?? null) : null;
      if (v === "nuova" || v === "sparito") nuove = true;
      const extra = v === "nuova" ? " | c'è una versione nuova su Hugging Face" : v === "sparito" ? " | su main il file non c'è più" : "";
      console.log(`  ${stato.padEnd(9)} ${basename(f.nome)} (${gb(f.byte)})${extra}`);
    }
    if (nuove && remoto) {
      const commit: any[] = await json(`${HF()}/api/models/${m.repo}/commits/main`).catch(() => []);
      const i = commit.findIndex((c) => c.id === m.commit);
      const dopo = i >= 0 ? commit.slice(0, i) : commit.slice(0, 5);
      console.log(`  proposta: aggiornare il lock a ${remoto.commit} (lo cambi tu, con un commit). ` +
        (i >= 0 ? "Commit dopo quello del lock:" : "Il commit del lock non è nella storia di main; gli ultimi 5:"));
      for (const c of dopo) console.log(`    ${c.date.slice(0, 10)} ${c.id.slice(0, 10)} ${c.title}`);
    }
  }
  return problemi;
}

function liberoIn(percorso: string): { dir: string; libero: number } {
  let dir = resolve(percorso);
  while (!existsSync(dir)) dir = resolve(dir, "..");
  const s = statfsSync(dir);
  return { dir, libero: s.bavail * s.bsize };
}

// Riga di avanzamento: percentuale sul totale del file (anche dopo una ripresa), velocità e tempo
// rimanente calcolati solo sui byte di questa sessione.
export function avanzamento(fatti: number, totale: number, sessione: number, secondi: number): string {
  const v = secondi > 0 ? sessione / secondi : 0;
  const resta = v > 0 ? Math.round((totale - fatti) / v) : -1;
  const tempo = resta < 0 ? "?" : `${Math.floor(resta / 60)}m${String(resta % 60).padStart(2, "0")}s`;
  return `${((fatti / totale) * 100).toFixed(1)}%  ${gb(fatti)} di ${gb(totale)}  ${(v / 1e6).toFixed(1)} MB/s  restano ${tempo}`;
}

let bloccoAperto: string | null = null;

function vivo(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

// Un file .lock con il pid impedisce due download dello stesso file. Se il pid non c'è più
// (processo ucciso senza pulire), il blocco si riprende.
function prendiBlocco(blocco: string) {
  for (let i = 0; i < 2; i++) {
    try {
      writeFileSync(blocco, String(process.pid), { flag: "wx" });
      bloccoAperto = blocco;
      return;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    const pid = Number(readFileSync(blocco, "utf8"));
    if (vivo(pid)) throw new Error(`un altro download dello stesso file è in corso (pid ${pid}, blocco ${blocco})`);
    console.log(`  blocco lasciato dal pid ${pid}, che non c'è più: lo riprendo`);
    rmSync(blocco, { force: true });
  }
  throw new Error(`non riesco a prendere il blocco ${blocco}`);
}

function lasciaBlocco() {
  if (bloccoAperto) rmSync(bloccoAperto, { force: true });
  bloccoAperto = null;
}

async function scaricaFile(m: ModelloLock, f: FileLock, dest: string) {
  const part = dest + ".part", meta = part + ".json";
  const daZero = `per ripartire da zero cancella ${part} e ${meta}, poi rilancia`;
  if (existsSync(dest)) {
    if (statoLocale(await leggiLocale(dest, f), f) === "a posto") return console.log(`  a posto   ${basename(dest)}`);
    throw new Error(`${dest} c'è ma non coincide con il lock: spostalo o cancellalo tu, poi rilancia`);
  }
  mkdirSync(dirname(dest), { recursive: true });
  prendiBlocco(dest + ".lock");
  try {
    let inizio = 0;
    if (existsSync(part)) {
      const d = existsSync(meta) ? JSON.parse(readFileSync(meta, "utf8")) : null;
      if (!d || d.commit !== m.commit || d.sha256 !== f.sha256)
        throw new Error(`${part} non è del commit del lock (${d?.commit ?? "manca " + basename(meta)}): ${daZero}`);
      inizio = statSync(part).size;
      if (inizio > f.byte) throw new Error(`${part} ha più byte (${inizio}) di quelli del lock (${f.byte}): ${daZero}`);
    } else {
      writeFileSync(meta, JSON.stringify({ repo: m.repo, commit: m.commit, nome: f.nome, byte: f.byte, sha256: f.sha256 }) + "\n");
    }
    if (inizio < f.byte) {
      const { dir, libero } = liberoIn(dirname(dest));
      if (libero < f.byte - inizio) throw new Error(`in ${dir} restano ${gb(libero)}, ne servono ${gb(f.byte - inizio)}`);
      const url = `${HF()}/${m.repo}/resolve/${m.commit}/${f.nome.split("/").map(encodeURIComponent).join("/")}`;
      const ferma = new AbortController();
      const r = await fetch(url, { headers: inizio ? { Range: `bytes=${inizio}-` } : {}, signal: ferma.signal });
      if (inizio) {
        const cr = r.headers.get("content-range") ?? "";
        if (r.status !== 206 || cr !== `bytes ${inizio}-${f.byte - 1}/${f.byte}`) {
          await r.body?.cancel();
          throw new Error(`il server non accetta di ripartire da ${inizio} byte (HTTP ${r.status}, content-range "${cr}"): il .part resta com'è; ${daZero}`);
        }
        console.log(`  riprendo ${basename(dest)} da ${gb(inizio)} (${((inizio / f.byte) * 100).toFixed(1)}%)`);
      } else {
        const len = Number(r.headers.get("content-length"));
        if (r.status !== 200) throw new Error(`${url}: HTTP ${r.status}`);
        if (len !== f.byte) {
          await r.body?.cancel();
          throw new Error(`il server manda ${len} byte, il lock ne dice ${f.byte}: il file non è quello del lock`);
        }
        console.log(`  scarico ${basename(dest)} (${gb(f.byte)}) da ${m.repo} @ ${m.commit.slice(0, 10)}`);
      }
      let fatti = inizio, sessione = 0, ultimo = 0, fermo: NodeJS.Timeout | undefined;
      const t0 = Date.now();
      const tty = process.stdout.isTTY;
      const sveglia = () => { clearTimeout(fermo); fermo = setTimeout(() => ferma.abort(new Error("nessun dato da 60 s")), 60_000); };
      const riga = () => avanzamento(fatti, f.byte, sessione, (Date.now() - t0) / 1000);
      const conta = new Transform({
        transform(pezzo: Buffer, _e, cb) {
          fatti += pezzo.length;
          sessione += pezzo.length;
          sveglia();
          if (fatti > f.byte) return cb(new Error(`il server manda più byte (${fatti}) di quelli del lock`));
          if (Date.now() - ultimo > (tty ? 1000 : 2000)) {
            ultimo = Date.now();
            tty ? process.stdout.write(`\r  ${riga()}   `) : console.log(`  ${riga()}`);
          }
          cb(null, pezzo);
        },
      });
      sveglia();
      try {
        await pipeline(Readable.fromWeb(r.body as any), conta, createWriteStream(part, { flags: "a" }));
      } catch (e) {
        throw new Error(`interrotto a ${gb(fatti)} (${((fatti / f.byte) * 100).toFixed(1)}%): ${(e as Error).message}. Rilancia per riprendere`);
      } finally {
        clearTimeout(fermo);
        if (tty) process.stdout.write("\n");
      }
      console.log(`  ${riga()}`);
    }
    const byte = statSync(part).size;
    if (byte !== f.byte) throw new Error(`${part} ha ${byte} byte su ${f.byte}: rilancia per riprendere`);
    console.log(`  controllo SHA256 di ${basename(part)}...`);
    const sha = await sha256File(part);
    if (sha !== f.sha256) throw new Error(`SHA256 diverso: ${sha}, il lock dice ${f.sha256}. Il file NON è stato rinominato, non usarlo; ${daZero}`);
    renameSync(part, dest);
    rmSync(meta, { force: true });
    console.log(`  a posto   ${basename(dest)}  sha256 ${sha}`);
  } finally {
    lasciaBlocco();
  }
}

async function scarica(lock: Lock, nome: string, cartella?: string) {
  const m = lock.modelli[nome];
  if (!m) throw new Error(`"${nome}" non è nel lock. Ci sono: ${Object.keys(lock.modelli).join(", ")}`);
  if (!editoreAmmesso(m.repo, lock.editori_ammessi)) throw new Error(`editore "${m.repo.split("/")[0]}" fuori elenco`);
  if (!/^[0-9a-f]{40}$/.test(m.commit)) throw new Error(`commit del lock non valido: "${m.commit}" (serve l'hash completo, mai "main")`);
  for (const f of m.file) await scaricaFile(m, f, percorsoLocale(m, f, cartella));
}

function mostra(lock: Lock, nome: string, cartella?: string) {
  const m = lock.modelli[nome];
  if (!m) throw new Error(`"${nome}" non è nel lock. Ci sono: ${Object.keys(lock.modelli).join(", ")}`);
  console.log(`${nome}: ${m.repo} @ ${m.commit}`);
  let totale = 0;
  for (const f of m.file) {
    totale += f.byte;
    console.log(`  ${f.nome}\n    ${f.byte} byte (${gb(f.byte)})  sha256 ${f.sha256}\n    → ${percorsoLocale(m, f, cartella)}`);
  }
  const { dir, libero } = liberoIn((cartella ?? m.cartella).replace(/^~(?=\/|$)/, homedir()));
  console.log(`  totale ${gb(totale)}; libero in ${dir}: ${gb(libero)}${libero < totale ? "  ! NON BASTA" : ""}`);
}

if (import.meta.main) {
  const { values: o, positionals: p } = parseArgs({ allowPositionals: true, options: { lock: { type: "string" }, cartella: { type: "string" } } });
  const lock: Lock = JSON.parse(readFileSync(o.lock ?? join(import.meta.dirname, "..", "modelli.lock.json"), "utf8"));
  const comando = p[0] ?? "controlla";
  try {
    if (comando === "controlla") process.exitCode = (await controlla(lock, o.cartella)) ? 1 : 0;
    else if (comando === "mostra" && p[1]) mostra(lock, p[1], o.cartella);
    else if (comando === "scarica" && p[1]) {
      for (const sig of ["SIGINT", "SIGTERM"] as const)
        process.on(sig, () => {
          lasciaBlocco();
          console.error(`\n! fermato (${sig}): il .part resta, rilancia per riprendere`);
          process.exit(130);
        });
      await scarica(lock, p[1], o.cartella);
    } else throw new Error("uso: npm run modelli -- [controlla] | mostra <modello> | scarica <modello>");
  } catch (e) {
    console.error(`! ${(e as Error).message}`);
    process.exitCode = 2;
  }
}
