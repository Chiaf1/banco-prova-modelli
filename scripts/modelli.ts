// Modelli sul disco contro modelli.lock.json e Hugging Face. Non modifica mai il lock: propone.
// Uso: npm run modelli -- [controlla]            confronta disco, lock e Hugging Face (sola lettura)
//      npm run modelli -- mostra <modello>       file, byte, SHA256, spazio libero (non scarica)
// Opzioni: --lock FILE (default modelli.lock.json), --cartella DIR (al posto di quella del lock).
// HF_ENDPOINT cambia l'indirizzo di Hugging Face (per i test).
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, statSync, statfsSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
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

function mostra(lock: Lock, nome: string, cartella?: string) {
  const m = lock.modelli[nome];
  if (!m) throw new Error(`"${nome}" non è nel lock. Ci sono: ${Object.keys(lock.modelli).join(", ")}`);
  console.log(`${nome}: ${m.repo} @ ${m.commit}`);
  let totale = 0;
  for (const f of m.file) {
    totale += f.byte;
    console.log(`  ${f.nome}\n    ${f.byte} byte (${gb(f.byte)})  sha256 ${f.sha256}\n    → ${percorsoLocale(m, f, cartella)}`);
  }
  let dir = resolve((cartella ?? m.cartella).replace(/^~(?=\/|$)/, homedir()));
  while (!existsSync(dir)) dir = resolve(dir, "..");
  const s = statfsSync(dir);
  const libero = s.bavail * s.bsize;
  console.log(`  totale ${gb(totale)}; libero in ${dir}: ${gb(libero)}${libero < totale ? "  ! NON BASTA" : ""}`);
}

if (import.meta.main) {
  const { values: o, positionals: p } = parseArgs({ allowPositionals: true, options: { lock: { type: "string" }, cartella: { type: "string" } } });
  const lock: Lock = JSON.parse(readFileSync(o.lock ?? join(import.meta.dirname, "..", "modelli.lock.json"), "utf8"));
  const comando = p[0] ?? "controlla";
  try {
    if (comando === "controlla") process.exitCode = (await controlla(lock, o.cartella)) ? 1 : 0;
    else if (comando === "mostra" && p[1]) mostra(lock, p[1], o.cartella);
    else throw new Error("uso: npm run modelli -- [controlla] | mostra <modello>");
  } catch (e) {
    console.error(`! ${(e as Error).message}`);
    process.exitCode = 2;
  }
}
