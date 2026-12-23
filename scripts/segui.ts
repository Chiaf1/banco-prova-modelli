// Schermata di un'evocazione, lanciata da segui.sh. Legge log/evocazione-<data>/ (avvio.txt, pi.log, pi.jsonl,
// resoconto.md) e lo stato git del clone, che interroga nel recinto (chiuso.sh) e senza prendere lock.
// Un dato che nei log non c'è diventa "non disponibile". Il segno ~ vuol dire stima, in attesa del conteggio di Strata.
import { execFile, execFileSync } from "node:child_process";
import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, readSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

const ND = "non disponibile";
const BANCO = resolve(dirname(process.argv[1]), "..");
const LOG = join(BANCO, "log");
const args = process.argv.slice(2);
const unaVolta = args.includes("--una-volta");
const nome = args.find((a) => !a.startsWith("--"));

function trova(): string {
  if (nome) {
    const c = [resolve(nome), join(LOG, nome), join(LOG, `evocazione-${nome}`)].find((p) => /evocazione-/.test(basename(p)) && existsSync(p));
    if (c) return c;
    console.error(`non trovo l'evocazione "${nome}" in ${LOG}`);
    process.exit(2);
  }
  const ultima = existsSync(LOG) ? readdirSync(LOG).filter((f) => f.startsWith("evocazione-")).sort().at(-1) : undefined;
  if (ultima) return join(LOG, ultima);
  console.error(`nessuna evocazione in ${LOG}`);
  process.exit(2);
}
const DIR = trova();
const leggi = (f: string) => (existsSync(join(DIR, f)) ? readFileSync(join(DIR, f), "utf8") : "");

// --- eventi di Pi, letti a pezzi: il log arriva a decine di MB
type Mossa = { id: string; testo: string; esito: string };
const s = {
  mosse: [] as Mossa[], numMosse: 0, compressioni: 0, comprime: false, contesto: 0, contestoStima: false,
  scritti: 0, inCorso: 0, pensiero: "", fase: "", ultimoMs: 0, make: { check: "", "check-progress": "" } as Record<string, string>,
};
const comandi = new Map<string, string>();
let cartellaPi = "";
// Via le sequenze di controllo: il testo del modello non deve comandare il terminale.
const pulito = (t: string) => t.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/g, " ");
const accorcia = (t: string) => pulito(cartellaPi ? t.replaceAll(cartellaPi + "/", "").replaceAll(cartellaPi, ".") : t);

function descrivi(tool: string, a: any): string {
  const f = accorcia(String(a?.path ?? ""));
  if (tool === "read") return `legge ${f}`;
  if (tool === "edit") return `modifica ${f}`;
  if (tool === "write") return `scrive ${f}`;
  if (tool === "bash") return `lancia ${accorcia(String(a?.command ?? "")).replace(/^\s*cd\s+\S+\s*(&&|;)\s*/, "").replace(/\s+/g, " ")}`;
  return `${tool} ${accorcia(JSON.stringify(a ?? {}))}`;
}

// Come in evocazione-misure.ts: un make conta a inizio comando, non dentro un messaggio di commit.
const INIZIO = /(?:^|[;&|(\n])\s*(?:(?:time|timeout\s+\S+|\w+=\S*)\s+)*make\b([^;&|\n)]*)/g;
const bersagli = (c: string) => [...c.matchAll(INIZIO)].flatMap((m) => m[1].trim().split(/\s+/));

/** Esito di un make letto dal suo output. Se l'output non lo dice (tagliato, mandato su file) non si indovina. */
function esitoMake(bersaglio: string, testo: string, errore: boolean, comando: string): string {
  const fatto = { check: /test-checks: all cases as expected/, "check-progress": /test-progress: all checks passed/ }[bersaglio];
  if (fatto?.test(testo)) return "passa";
  const detti = bersaglio === "check-progress" ? testo.match(/test-progress: (\d+) check\(s\) failed/)?.[1] : testo.match(/test-checks: (\d+) case\(s\) wrong/)?.[1];
  if (detti) return `NON PASSA, ${detti} controlli rossi`;
  if (new RegExp(`^make: \\*\\*\\* \\[[^\\]]*\\b${bersaglio}\\]`, "m").test(testo)) return "NON PASSA";
  const rc = testo.match(/\b(?:rc|exit|codice)\s*[=:]\s*(\d+)/)?.[1];
  if (rc && rc !== "0") return `NON PASSA (codice ${rc})`;
  if (rc === "0") return "passa";
  if (errore) return "NON PASSA";
  return /[|;>]|&&/.test(comando.replace(/^\s*cd\s+\S+\s*&&/, "").replace("2>&1", "")) ? "lanciato, esito non leggibile nel log" : "passa";
}

function evento(e: any) {
  const ms = e.message?.timestamp ?? (e.type === "session" ? Date.parse(e.timestamp) : 0);
  if (ms) s.ultimoMs = Math.max(s.ultimoMs, ms);
  if (e.type === "session") cartellaPi = e.cwd ?? "";
  else if (e.type === "message_update") {
    const d = e.assistantMessageEvent ?? {};
    if (String(d.type).endsWith("_delta")) s.inCorso++;
    if (d.type === "thinking_start") { s.pensiero = ""; s.fase = "pensa"; }
    if (d.type === "thinking_delta") s.pensiero = (s.pensiero + d.delta).slice(-6000);
    if (d.type === "text_start") s.fase = "scrive la risposta";
    if (d.type === "toolcall_start") s.fase = "prepara la prossima mossa";
  } else if (e.type === "message_end" && e.message?.role === "assistant") {
    const u = e.message.usage;
    s.scritti += u?.output || s.inCorso;
    s.inCorso = 0;
    if (u?.totalTokens) { s.contesto = u.totalTokens; s.contestoStima = false; }
    if (e.message.stopReason === "length") aggiungi("", "risposta tagliata: spazio finito", "errore");
    if (e.message.stopReason === "error") aggiungi("", `errore del modello: ${pulito(String(e.message.errorMessage ?? ""))}`, "errore");
    s.fase = "aspetta il modello";
  } else if (e.type === "tool_execution_start") {
    comandi.set(e.toolCallId, String(e.args?.command ?? ""));
    aggiungi(e.toolCallId, descrivi(e.toolName, e.args), "in corso");
    s.numMosse++;
    s.fase = "esegue le mosse";
  } else if (e.type === "tool_execution_end") {
    const m = s.mosse.find((x) => x.id === e.toolCallId);
    if (m) m.esito = e.isError ? "errore" : "ok";
    const testo = (e.result?.content ?? []).map((c: any) => c.text ?? "").join("\n");
    const comando = comandi.get(e.toolCallId) ?? "";
    comandi.delete(e.toolCallId);
    if (e.toolName === "bash") for (const b of new Set(bersagli(comando))) if (b in s.make) s.make[b] = esitoMake(b, testo, e.isError, comando);
    s.fase = "aspetta il modello";
  } else if (e.type === "compaction_start") {
    s.comprime = true;
    aggiungi("compressione", "comprime il contesto", "in corso");
  } else if (e.type === "compaction_end") {
    s.comprime = false;
    const m = s.mosse.findLast((x) => x.id === "compressione");
    if (e.result) {
      s.compressioni++;
      s.scritti += e.result.usage?.output ?? 0;
      s.contesto = e.result.estimatedTokensAfter ?? s.contesto;
      s.contestoStima = true;
      if (m) m.testo = `comprime il contesto: ${n(e.result.tokensBefore)} → ~${n(e.result.estimatedTokensAfter)} token`;
    }
    if (m) m.esito = e.result ? "ok" : "errore";
  }
}
function aggiungi(id: string, testo: string, esito: string) {
  s.mosse.push({ id, testo, esito });
  // Le mosse in corso restano anche se vecchie: serve ritrovarle quando finiscono.
  if (s.mosse.length > 40) s.mosse.shift();
}

let letti = 0;
let resto = Buffer.alloc(0);
let illeggibili = 0;
function leggiEventi() {
  const f = join(DIR, "pi.jsonl");
  if (!existsSync(f)) return;
  const fd = openSync(f, "r");
  try {
    const fine = fstatSync(fd).size;
    const pezzo = Buffer.alloc(4 << 20);
    while (letti < fine) {
      const k = readSync(fd, pezzo, 0, Math.min(pezzo.length, fine - letti), letti);
      if (!k) break;
      letti += k;
      const tutto = Buffer.concat([resto, pezzo.subarray(0, k)]);
      const ultimo = tutto.lastIndexOf(10);
      resto = Buffer.from(tutto.subarray(ultimo + 1)); // riga ancora a metà: si completa al prossimo giro
      for (const riga of tutto.subarray(0, ultimo + 1).toString("utf8").split("\n")) {
        if (!riga) continue;
        let e: any;
        try { e = JSON.parse(riga); } catch { illeggibili++; continue; }
        evento(e);
      }
    }
  } finally { closeSync(fd); }
}

// --- stato e tempi
const n = (x: number | undefined) => (x === undefined ? "?" : String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, "."));
const durata = (sec: number) => (sec >= 3600 ? `${Math.floor(sec / 3600)} h ${Math.floor((sec % 3600) / 60)} min` : sec >= 60 ? `${Math.floor(sec / 60)} min ${Math.floor(sec % 60)} s` : `${Math.floor(sec)} s`);
const campo = (testo: string, k: string) => testo.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1];
function stato() {
  const avvio = leggi("avvio.txt"), log = leggi("pi.log"), res = leggi("resoconto.md");
  const pid = campo(avvio, "pid");
  let vivo = false;
  try { vivo = !!pid && readFileSync(`/proc/${pid}/cmdline`, "utf8").includes("evocazione.sh"); } catch { /* processo finito */ }
  const max = campo(avvio, "max") ?? res.match(/\(massimo (\S+)\)/)?.[1];
  const maxSec = max ? Number(max.slice(0, -1)) * { s: 1, m: 60, h: 3600 }[max.at(-1) as "s" | "m" | "h"] : 0;
  const m = basename(DIR).match(/(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)/);
  const inizio = m ? new Date(`${m[1]}T${m[2]}:${m[3]}:${m[4]}`).getTime() : 0;
  const esito = res.match(/^# Evocazione del \S+: (.+)$/m)?.[1];
  const piFinito = /Pi: codice \d+|Pi fermato dopo/.test(log);
  const pronto = /Strata pronto/.test(log);
  let testo: string;
  if (esito) testo = `FINITA: ${esito}`;
  else if (!vivo) testo = log ? "INTERROTTA: nessun resoconto e nessun processo acceso (o log incompleto)" : "Pi NON è partito";
  else if (!pronto) testo = "AVVIO: Strata si sta caricando";
  else if (piFinito) testo = "VERIFICA: Pi ha finito, girano i controlli finali";
  else testo = s.comprime ? "COMPRIME: riassume il contesto per fare spazio" : `LAVORA: ${s.fase || "aspetta il modello"}`;
  const totale = Number(res.match(/Tempo totale, con Strata \| (\d+) s/)?.[1]);
  const sec = totale || (vivo ? (Date.now() - inizio) / 1000 : s.ultimoMs ? (s.ultimoMs - inizio) / 1000 : 0);
  const finestra = log.match(/--context (\d+)k/)?.[1];
  const verifica = ["check", "check-progress"].map((b) => res.match(new RegExp(`^\\| make ${b}, verifica \\| (.+) \\|$`, "m"))?.[1]);
  return { testo, vivo, finita: !!esito || !vivo, max, maxSec, sec, finestra: finestra ? Number(finestra) * 1024 : 0, verifica,
    clone: campo(avvio, "clone") ?? log.match(/pi-strata\.sh in (.+?), log in/)?.[1] ?? "" };
}

// --- git nel clone: nel recinto, perché la sua .git/config può lanciare programmi
const BASE = campo(leggi("avvio.txt"), "base") ?? readFileSync(join(BANCO, "scripts/evocazione.sh"), "utf8").match(/^BASE=(\S+)/m)?.[1] ?? "";
let git = { file: [ND], commit: [ND] };
const COMANDO_GIT = `git --no-optional-locks diff --no-ext-diff --no-textconv --stat=100 ${BASE} | sed '$d'; git --no-optional-locks ls-files --others --exclude-standard | sed 's/^/ /; s/$/ | nuovo/'; echo @@; git --no-optional-locks log --oneline ${BASE}..HEAD`;
function usaGit(out: string) {
  const [f, c] = pulito(out).split("@@").map((x) => x.split("\n").map((r) => r.trim()).filter(Boolean));
  git = { file: f.length ? f : ["nessuno"], commit: c?.length ? c : ["nessuno"] };
}
const argGit = (clone: string) => [clone, "sh", "-c", COMANDO_GIT];
let gitInCorso = false;
function aggiornaGit(clone: string) {
  if (gitInCorso || !existsSync(join(clone, ".git"))) return;
  gitInCorso = true;
  execFile(join(BANCO, "scripts/chiuso.sh"), argGit(clone), { timeout: 10000 }, (err, out) => { gitInCorso = false; if (!err) usaGit(out); });
}

// --- schermata
function schermata(): string {
  const st = stato();
  const L = Math.max(40, process.stdout.columns || 110), H = process.stdout.rows || 45;
  const taglia = (t: string) => (t.length > L ? t.slice(0, L - 1) + "…" : t);
  const colore = process.stdout.isTTY && !process.env.NO_COLOR;
  const c = (k: number, t: string) => (colore ? `\x1b[${k}m${t}\x1b[0m` : t);
  const titolo = (t: string) => c(1, taglia(t));
  const barra = (p: number) => "█".repeat(Math.round(Math.min(1, p) * 20)).padEnd(20, "░");
  const usati = s.contesto + s.inCorso, stima = s.contestoStima || s.inCorso > 0 ? "~" : "";
  const perc = st.finestra ? usati / st.finestra : 0;
  const testa = [
    titolo(basename(DIR)),
    taglia(st.testo),
    taglia(`Tempo      ${durata(st.sec)}${st.max ? ` su ${st.max} al massimo (${Math.round((st.sec / st.maxSec) * 100)}%)` : ""}`),
    taglia(`Contesto   ${barra(perc)} ${stima}${n(usati)} token${st.finestra ? ` su ${n(st.finestra)} (${Math.round(perc * 100)}%)` : ""}`),
    taglia(`Compressioni ${s.compressioni}   Token scritti ${s.inCorso ? "~" : ""}${n(s.scritti + s.inCorso)}   Mosse ${s.numMosse}${illeggibili ? `   Righe illeggibili ${illeggibili}` : ""}`),
    "",
  ];
  const segno = (e: string) => (e === "ok" ? c(32, "ok      ") : e === "errore" ? c(31, "ERRORE  ") : c(33, "in corso"));
  const mosse = [titolo("Ultime mosse"), ...(s.mosse.length ? s.mosse.slice(-10).map((m) => `  ${segno(m.esito)} ${taglia(m.testo).slice(0, L - 12)}`) : ["  ancora nessuna"]), ""];
  const elenco = (r: string[], max: number) => [...r.slice(0, max).map((x) => taglia(`  ${x}`)), ...(r.length > max ? [`  … e altri ${r.length - max}`] : [])];
  const coda = [
    titolo("File modificati nel clone rispetto alla partenza"), ...elenco(git.file, 5),
    titolo("Commit di Pi"), ...elenco(git.commit, 4),
    titolo("Ultimi test lanciati da Pi"),
    ...["check", "check-progress"].map((b, i) => taglia(`  ${`make ${b}`.padEnd(20)} ${s.make[b] || "mai lanciato"}${st.verifica[i] ? `   (verifica finale: ${st.verifica[i]})` : ""}`)),
    ...(st.vivo && !unaVolta && process.stdout.isTTY ? ["", taglia("Ctrl+C chiude solo questa schermata: Pi continua.")] : []),
  ];
  // Il ragionamento prende le righe che restano, almeno 3 e al massimo 8.
  const spazio = Math.max(3, Math.min(8, H - testa.length - mosse.length - coda.length - 3));
  const righe = pulito(s.pensiero).split("\n").filter((r) => r.trim()).flatMap((r) => r.match(new RegExp(`.{1,${L - 3}}(?=\\s|$)|.{1,${L - 3}}`, "gu")) ?? []);
  const pensa = [titolo(st.finita || st.testo.startsWith("VERIFICA") ? "Ultimo ragionamento" : "Cosa sta pensando"), ...(righe.length ? righe.slice(-spazio).map((r) => `  ${r.trim()}`) : ["  niente ancora"]), ""];
  return [...testa, ...mosse, ...pensa, ...coda].join("\n");
}

leggiEventi();
const primo = stato();
if (primo.clone && existsSync(join(primo.clone, ".git"))) {
  try { usaGit(execFileSync(join(BANCO, "scripts/chiuso.sh"), argGit(primo.clone), { encoding: "utf8", timeout: 10000, stdio: ["ignore", "pipe", "ignore"] })); } catch { /* resta "non disponibile" */ }
}
if (unaVolta || primo.finita || !process.stdout.isTTY) {
  console.log(schermata());
} else {
  process.stdout.write("\x1b[?1049h\x1b[?25l"); // schermo a parte e cursore nascosto: alla fine il terminale torna com'era
  const esci = () => { process.stdout.write("\x1b[?25h\x1b[?1049l"); console.log(schermata()); process.exit(0); };
  process.on("SIGINT", esci);
  process.on("SIGTERM", esci);
  let giro = 0;
  const disegna = () => {
    leggiEventi();
    const st = stato();
    if (giro++ % 5 === 0) aggiornaGit(st.clone);
    if (st.finita) esci();
    const righe = schermata().split("\n").slice(0, (process.stdout.rows || 45) - 1);
    process.stdout.write("\x1b[H" + righe.map((r) => r + "\x1b[K").join("\n") + "\x1b[J");
  };
  disegna();
  setInterval(disegna, 1000);
}
