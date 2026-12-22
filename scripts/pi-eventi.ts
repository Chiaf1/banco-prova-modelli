// Riassunto di un log di eventi di Pi (`pi --mode json`, scritto da scripts/pi-strata.sh):
// turni, chiamate agli strumenti con esito, token, risposta finale.
// Uso: node scripts/pi-eventi.ts log/pi-<data>.jsonl
import { readFileSync } from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("uso: node scripts/pi-eventi.ts log/pi-<data>.jsonl");
  process.exit(2);
}
const eventi = readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((r) => JSON.parse(r));

const turni = eventi.filter((e) => e.type === "turn_start").length;
const finiti = eventi.filter((e) => e.type === "tool_execution_end");
const errori = finiti.filter((e) => e.isError);
console.log(`turni: ${turni}, chiamate agli strumenti: ${finiti.length}, con errore: ${errori.length}`);
for (const e of finiti) {
  const testo = JSON.stringify(e.result?.content ?? e.result ?? "").slice(0, 100);
  console.log(`  ${e.isError ? "ERRORE" : "ok    "} ${e.toolName}  ${testo}`);
}

const risposte = eventi
  .filter((e) => e.type === "message_end" && e.message?.role === "assistant")
  .map((e) => e.message);
const token = risposte.reduce(
  (s, m) => ({ ingresso: s.ingresso + (m.usage?.input ?? 0) + (m.usage?.cacheRead ?? 0), uscita: s.uscita + (m.usage?.output ?? 0) }),
  { ingresso: 0, uscita: 0 },
);
console.log(`token: ingresso ${token.ingresso} (compresa la cache), uscita ${token.uscita}`);
const ultima = risposte.at(-1);
if (ultima) {
  const testo = (ultima.content ?? []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("\n");
  console.log(`fine: ${ultima.stopReason}\nrisposta: ${testo.slice(0, 500)}`);
}
