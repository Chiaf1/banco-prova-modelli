// Misure di un log di eventi di Pi (`pi --mode json`), come righe di tabella per il resoconto di evocazione.sh.
// Un dato che nel log non c'è diventa "non disponibile": niente stime.
// Campi: docs/json.md di Pi 1.11.0 (message_end, tool_execution_*, compaction_*).
// Uso: node scripts/evocazione-misure.ts <eventi.jsonl>
import { existsSync, readFileSync } from "node:fs";

const ND = "non disponibile";
const file = process.argv[2] ?? "";
const righe = existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : [];
let illeggibili = 0; // l'ultima riga può essere tagliata se Pi è stato fermato
const eventi = righe.flatMap((r) => {
  try {
    return [JSON.parse(r)];
  } catch {
    illeggibili++;
    return [];
  }
});
const di = (tipo: string) => eventi.filter((e) => e.type === tipo);
const vivo = eventi.some((e) => e.type === "agent_start");
const conta = (n: number) => (vivo ? String(n) : ND);

// Token: somma dei conteggi del server per ogni risposta, più quelli dei riassunti di compressione.
const risposte = di("message_end").filter((e) => e.message?.role === "assistant").map((e) => e.message);
const riassunti = di("compaction_end").filter((e) => e.result);
const usi = [...risposte.map((m) => m.usage), ...riassunti.map((e) => e.result.usage)];
const contati = usi.filter((u) => u && (u.input || u.output || u.cacheRead));
const somma = (campo: string) => contati.reduce((s, u) => s + (u[campo] ?? 0), 0);
const mancanti = usi.length - contati.length;
const nota = mancanti ? `; ${mancanti} risposte senza conteggio, escluse` : "";
const token = (testo: string) => (contati.length ? testo + nota : ND);

// Un make conta solo a inizio comando (dopo ; & | ( o a capo), non dentro un messaggio di commit o un echo.
const inizio = /(?:^|[;&|(\n])\s*(?:(?:time|timeout\s+\S+|\w+=\S*)\s+)*make\b([^;&|\n)]*)/g;
const lanci = (comando: string, bersaglio: string) =>
  [...comando.matchAll(inizio)].filter((m) => m[1].trim().split(/\s+/).includes(bersaglio)).length;
const bash = di("tool_execution_start").filter((e) => e.toolName === "bash");
const make = (bersaglio: string) => bash.reduce((s, e) => s + lanci(String(e.args?.command ?? ""), bersaglio), 0);
const conMake = new Set(
  bash.filter((e) => ["check", "check-progress"].some((b) => lanci(String(e.args?.command ?? ""), b))).map((e) => e.toolCallId),
);

const finite = di("tool_execution_end");
const errori = finite.filter((e) => e.isError);
const perNome = Object.entries(Object.groupBy(finite, (e) => e.toolName)).map(([n, l]) => `${n} ${l?.length}`).join(", ");

const tabella = [
  ["Token in entrata", token(`${somma("input") + somma("cacheRead")} (di cui ${somma("cacheRead")} dalla cache)`)],
  ["Token in uscita", token(String(somma("output")))],
  ["Chiamate agli strumenti", conta(finite.length) + (perNome ? ` (${perNome})` : "")],
  ["Chiamate con errore", vivo ? `${errori.length}, di cui ${errori.filter((e) => conMake.has(e.toolCallId)).length} con dentro un make` : ND],
  ["`make check` lanciati da Pi", conta(make("check"))],
  ["`make check-progress` lanciati da Pi", conta(make("check-progress"))],
  ["Compressioni del contesto", vivo ? `${di("compaction_start").length} iniziate, ${riassunti.length} riuscite` : ND],
  ["Ultima risposta di Pi", risposte.at(-1)?.stopReason ?? ND],
];
if (illeggibili) tabella.push(["Righe del log illeggibili", String(illeggibili)]);
for (const [nome, valore] of tabella) console.log(`| ${nome} | ${valore} |`);
