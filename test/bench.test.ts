import { test } from "node:test";
import assert from "node:assert/strict";
import {
  altriServerLocali,
  chiaveConfronto,
  classificaApi,
  classificaLocali,
  componiRiepilogo,
  confrontaHardware,
  costoEsecuzione,
  descriviConfronto,
  costoPerSuperato,
  dataEsecuzione,
  estraiRisposta,
  categoria,
  formato,
  impronta,
  leggiDataNvidia,
  leggiEsecuzione,
  leggiTap,
  media,
  nomeFile,
  potenzaMedia,
  potenzaStabile,
  riassumi,
  rigaApi,
  rigaLocale,
  tabellaEsiti,
  tabellaProvider,
  tabellaRipetizioni,
  providerNeiGiri,
  statistiche,
  formatoIntervallo,
  superatiNeiGiri,
  ultimaSeriePerModello,
  tokenAlSecondo,
  ultimaPerModello,
  tokenPromptAlSecondo,
  whIntegrati,
  type Confronto,
  type Esecuzione,
  type RigaEsercizio,
} from "../bench/calcoli.ts";
import { leggiSse } from "../bench/api.ts";
import { promptEsercizio } from "../bench/prompt.ts";

const vicino = (a: number | null, b: number, eps = 1e-9) =>
  assert.ok(a != null && Math.abs(a - b) < eps, `${a} non è circa ${b}`);

// ---- estrazione della risposta ----

test("estraiRisposta codice: blocco ts", () => {
  assert.equal(estraiRisposta("Ecco:\n```ts\nexport const a = 1;\n```\nfine", "codice"), "export const a = 1;\n");
});

test("estraiRisposta codice: blocco typescript e maiuscole", () => {
  assert.equal(estraiRisposta("```TypeScript\nlet x = 2;\n```", "codice"), "let x = 2;\n");
});

test("estraiRisposta codice: prende il primo blocco ts e salta gli altri linguaggi", () => {
  const t = "```js\nnope()\n```\n```ts\nprimo\n```\n```ts\nsecondo\n```";
  assert.equal(estraiRisposta(t, "codice"), "primo\n");
});

test("estraiRisposta codice: non confonde tsx", () => {
  assert.equal(estraiRisposta("```tsx\n<a/>\n```", "codice"), null);
});

test("estraiRisposta codice: blocco non chiuso o assente", () => {
  assert.equal(estraiRisposta("```ts\nexport function f() {", "codice"), null);
  assert.equal(estraiRisposta("niente codice", "codice"), null);
});

test("estraiRisposta codice: attributi dopo il linguaggio e CRLF", () => {
  assert.equal(estraiRisposta('```ts title="a.ts"\r\nconst a = 1;\r\n```', "codice"), "const a = 1;\r\n");
});

test("estraiRisposta json: solo il blocco json, non jsonc né ts", () => {
  const t = 'Ecco:\n```ts\nconst a = 1;\n```\n```jsonc\n{}\n```\n```JSON\n{"a": 1}\n```\n```json\n{"b": 2}\n```';
  assert.equal(estraiRisposta(t, "json"), '{"a": 1}\n');
  assert.equal(estraiRisposta(t, "codice"), "const a = 1;\n");
});

test("estraiRisposta json: il blocco è obbligatorio, anche se tutta la risposta è JSON", () => {
  assert.equal(estraiRisposta('{"a": 1}', "json"), null);
  assert.equal(estraiRisposta('```\n{"a": 1}\n```', "json"), null);
  assert.equal(estraiRisposta('```json\n{"a": 1}', "json"), null);
});

test("estraiRisposta testo: blocco text o txt, non textile", () => {
  assert.equal(estraiRisposta("```text\n1. Uno.\n2. Due.\n```", "testo"), "1. Uno.\n2. Due.\n");
  assert.equal(estraiRisposta("```txt\nciao\n```", "testo"), "ciao\n");
  assert.equal(estraiRisposta("```textile\nciao\n```", "testo"), null);
  assert.equal(estraiRisposta("```md\nciao\n```", "testo"), null);
});

test("categoria: codice o non codice, senza formato è codice", () => {
  assert.equal(categoria("codice"), "codice");
  assert.equal(categoria(undefined), "codice");
  assert.equal(categoria("json"), "non codice");
  assert.equal(categoria("testo"), "non codice");
});

// ---- medie e token/s ----

test("media: ignora null e NaN", () => {
  assert.equal(media([1, 2, 3, null, undefined, NaN]), 2);
  assert.equal(media([]), null);
  assert.equal(media([null]), null);
});

test("tokenAlSecondo: token / (totale − primo token)", () => {
  vicino(tokenAlSecondo(500, 12_000, 2_000), 50);
  assert.equal(tokenAlSecondo(10, 1000, 1000), null);
  assert.equal(tokenAlSecondo(null, 1000, 100), null);
});

test("tokenPromptAlSecondo: token in ingresso / primo token", () => {
  vicino(tokenPromptAlSecondo(4000, 2_500), 1600);
  assert.equal(tokenPromptAlSecondo(4000, 0), null);
});

// ---- energia ----

test("whIntegrati: potenza costante", () => {
  const c = [0, 500, 1000, 1500, 2000].map((t) => ({ t, w: 100 }));
  vicino(whIntegrati(c, 0, 2000), (100 * 2) / 3600); // 100 W per 2 s
});

test("whIntegrati: rampa lineare e estremi interpolati", () => {
  const c = [
    { t: 0, w: 0 },
    { t: 1000, w: 100 },
  ];
  // da 250 ms (25 W) a 750 ms (75 W): media 50 W per 0,5 s
  vicino(whIntegrati(c, 250, 750), (50 * 0.5) / 3600);
});

test("whIntegrati: fuori dai campioni oltre il margine dà null", () => {
  const c = [
    { t: 1000, w: 50 },
    { t: 1500, w: 50 },
  ];
  assert.equal(whIntegrati(c, -100, 1500), null); // 1100 ms prima del primo campione
  vicino(whIntegrati(c, 500, 1500), (50 * 1) / 3600); // 500 ms di margine: valore del primo campione
  assert.equal(whIntegrati([], 0, 10), null);
  assert.equal(whIntegrati(c, 10, 10), null);
});

test("whIntegrati: campioni disordinati", () => {
  const c = [
    { t: 1000, w: 20 },
    { t: 0, w: 20 },
    { t: 500, w: 20 },
  ];
  vicino(whIntegrati(c, 0, 1000), 20 / 3600);
});

test("potenzaMedia", () => {
  const c = [
    { t: 0, w: 10 },
    { t: 1000, w: 30 },
  ];
  vicino(potenzaMedia(c, 0, 1000), 20);
});

test("potenzaStabile: smette di scendere", () => {
  assert.equal(potenzaStabile([]), false);
  assert.equal(potenzaStabile([40]), false);
  assert.equal(potenzaStabile([40, 20]), false); // sta ancora scendendo
  assert.equal(potenzaStabile([40, 20, 19.5]), true);
  assert.equal(potenzaStabile([7, 8]), true);
  assert.equal(potenzaStabile([7, null]), false);
});

test("leggiDataNvidia: ora locale con millisecondi", () => {
  assert.equal(leggiDataNvidia("2026/11/22 20:30:11.696"), new Date(2026, 10, 22, 20, 30, 11, 696).getTime());
  assert.ok(Number.isNaN(leggiDataNvidia("boh")));
});

// ---- varie ----

test("leggiTap", () => {
  assert.deepEqual(leggiTap("ok 1\n# tests 3\n# pass 2\n# fail 1\n"), { pass: 2, fail: 1 });
  assert.deepEqual(leggiTap(""), { pass: null, fail: null });
});

test("impronta: non dipende dall'ordine delle chiavi", () => {
  assert.equal(impronta({ a: 1, b: { c: 2, d: [1, 2] } }), impronta({ b: { d: [1, 2], c: 2 }, a: 1 }));
  assert.notEqual(impronta({ a: 1 }), impronta({ a: 2 }));
});

test("confrontaHardware", () => {
  const note = "AMD Ryzen 7 7800X3D | NVIDIA GeForce RTX 2080, 8192 MiB | 620.70.06 | 7.3.4 | 0.40.16 | build 12607";
  const hw = {
    cpu: "AMD Ryzen 7 7800X3D 8-Core Processor",
    gpu: "NVIDIA GeForce RTX 2080",
    vram_mib: 8192,
    driver: "620.70.06",
    kernel: "7.3.4",
    ollama: "0.40.17",
    llama_build: null,
  };
  assert.deepEqual(confrontaHardware(hw, note), [
    'ollama: "0.40.17" non è in note/hardware.md',
    "llama.cpp build: non rilevato",
  ]);
});

test("dataEsecuzione e nomeFile", () => {
  assert.equal(dataEsecuzione(new Date(2026, 10, 2, 9, 5, 7)), "2026-11-02T09-05-07");
  assert.equal(nomeFile("qwen3.5:4b"), "qwen3.5_4b");
});

test("formato: virgola decimale e trattino", () => {
  assert.equal(formato(1.25, 1), "1,3");
  assert.equal(formato(null, 1), "–");
});

// ---- streaming ----

test("leggiSse: righe data spezzate tra pezzi", () => {
  const eventi: string[] = [];
  let resto = leggiSse('data: {"a":1}\n\ndata: {"b"', (d) => eventi.push(d));
  resto = leggiSse(resto + ':2}\n\n: commento\ndata: [DONE]\n\n', (d) => eventi.push(d));
  assert.deepEqual(eventi, ['{"a":1}', '{"b":2}', "[DONE]"]);
  assert.equal(resto, "");
});

// ---- riepilogo ----

const riga = (o: Partial<RigaEsercizio>): RigaEsercizio => ({
  superato: true,
  token_al_secondo: 10,
  primo_token_ms: 1000,
  totale_ms: 5000,
  token_uscita: 40,
  wh: 0.01,
  finish_reason: "stop",
  ragionamento_visto: true,
  errore_api: null,
  ...o,
});

const extra = {
  modello: "m",
  data: "2026-11-22T10-00-00",
  riposo_w: 12.34,
  prompt_token_al_secondo: 1500,
  prompt_token: 4012,
  completo: true,
  note: "",
};

test("riassumi: medie, somme e conteggi", () => {
  const r = riassumi(
    [
      riga({}),
      riga({ superato: false, token_al_secondo: 30, primo_token_ms: 3000, totale_ms: 7000, token_uscita: 80, wh: 0.03, finish_reason: "length", ragionamento_visto: false }),
      riga({ superato: false, token_al_secondo: null, primo_token_ms: null, totale_ms: null, token_uscita: null, wh: null, errore_api: "HTTP 500" }),
    ],
    extra,
  );
  assert.equal(r.esercizi, 3);
  assert.equal(r.superati, 1);
  vicino(r.media_token_al_secondo, 20);
  vicino(r.media_primo_token_s, 2);
  vicino(r.media_totale_s, 6);
  vicino(r.media_token_uscita, 60);
  assert.equal(r.media_token_ragionamento, null);
  vicino(r.wh_totali, 0.04);
  vicino(r.media_wh, 0.02);
  assert.equal(r.troncati, 1);
  assert.equal(r.errori_api, 1);
  assert.equal(r.ragiona, "in parte");
  assert.equal(r.superati_codice, 1);
  assert.equal(r.superati_non_codice, 0);
});

test("riassumi: superati per categoria, senza formato è codice", () => {
  const r = riassumi(
    [riga({ formato: "codice" }), riga({}), riga({ formato: "json" }), riga({ formato: "testo", superato: false }), riga({ formato: "testo" })],
    extra,
  );
  assert.equal(r.superati, 4);
  assert.equal(r.superati_codice, 2);
  assert.equal(r.superati_non_codice, 2);
});

test("riassumi: token di ragionamento medi ignorano i null", () => {
  const r = riassumi([riga({ token_ragionamento: 100 }), riga({ token_ragionamento: null }), riga({ token_ragionamento: 300 })], extra);
  vicino(r.media_token_ragionamento, 200);
});

// ---- costo ----

test("costoEsecuzione: somma usage.cost", () => {
  vicino(costoEsecuzione([{ cost: 0.0005794 }, { cost: 0.00007405 }, { cost: 0.00006508 }]), 0.00071853);
});

test("costoEsecuzione: chiamate senza usage non entrano, costo a zero sì", () => {
  vicino(costoEsecuzione([null, { cost: 0.001 }, undefined, { cost: 0 }]), 0.001);
});

test("costoEsecuzione: senza cost in un usage (es. Gemini) è null, mai stimato", () => {
  assert.equal(costoEsecuzione([{ prompt_tokens: 250, completion_tokens: 870 }]), null);
  assert.equal(costoEsecuzione([{ cost: 0.001 }, { prompt_tokens: 250 }]), null);
  assert.equal(costoEsecuzione([{ cost: "0.001" }]), null);
  assert.equal(costoEsecuzione([]), null);
  assert.equal(costoEsecuzione([null, null]), null);
});

test("costoPerSuperato", () => {
  vicino(costoPerSuperato(0.009, 9), 0.001);
  assert.equal(costoPerSuperato(0.009, 0), null);
  assert.equal(costoPerSuperato(null, 9), null);
});

// ---- riepilogo ----

const confronto = (o: Partial<Confronto> = {}): Confronto => ({
  parametri: { temperature: 0, max_tokens: 8192, reasoning_effort: "medium" },
  esercizi: ["01-a", "02-b"],
  versione_prompt: 1,
  impronta_esercizi: "abc",
  ...o,
});

test("chiaveConfronto: cambia con max_tokens o esercizi, non con l'ordine delle chiavi", () => {
  const k = chiaveConfronto(confronto());
  assert.equal(chiaveConfronto({ impronta_esercizi: "abc", versione_prompt: 1, esercizi: ["01-a", "02-b"], parametri: { reasoning_effort: "medium", max_tokens: 8192, temperature: 0 } }), k);
  assert.notEqual(chiaveConfronto(confronto({ parametri: { temperature: 0, max_tokens: 16384, reasoning_effort: "medium" } })), k);
  assert.notEqual(chiaveConfronto(confronto({ esercizi: ["01-a"] })), k);
  assert.notEqual(chiaveConfronto(confronto({ versione_prompt: 2 })), k);
});

test("descriviConfronto: uno o più esercizi", () => {
  assert.equal(descriviConfronto(confronto()), "temperature 0, max_tokens 8192, reasoning_effort medium; 2 esercizi (01-a … 02-b); prompt v1");
  assert.equal(descriviConfronto(confronto({ esercizi: ["01-a"] })), "temperature 0, max_tokens 8192, reasoning_effort medium; 1 esercizio (01-a); prompt v1");
});

// Righe .jsonl minime, come le scrive il banco.
const jsonl = (o: { modello?: string; data?: string; tipo?: string; costi?: (number | null | undefined)[]; confronto?: Confronto; superati?: boolean[] } = {}) => {
  const comune = { modello: o.modello ?? "m", data: o.data ?? "2026-11-24T20-00-00", avvio: { tipo: o.tipo ?? "api" }, parametri_chiamata: confronto().parametri, ...(o.confronto ? { confronto: o.confronto } : {}) };
  const usage = (c: number | null | undefined) => (c === undefined ? { prompt_tokens: 1 } : c === null ? null : { cost: c });
  const costi = o.costi ?? [0.5, 0.25, 0.25];
  const sup = o.superati ?? [true, false];
  return [
    { tipo: "prompt_lungo", usage: usage(costi[0]), ...comune },
    ...sup.map((s, i) => ({ tipo: "esercizio", esercizio: ["01-a", "02-b"][i], ...riga({ superato: s, token_ragionamento: 10 * (i + 1) }), usage: usage(costi[i + 1]), ...comune })),
    { tipo: "fine", riassunto: { riposo_w: null, prompt_token_al_secondo: 4000, prompt_token: 4800, completo: true, note: "nota" }, ...comune },
  ];
};
// undefined: usage senza cost (come Gemini); null: chiamata senza usage.
const SENZA_COST = [undefined, undefined, undefined];
const predefinito = () => ({ versione_prompt: 1, impronta_esercizi: "abc" });

test("leggiEsecuzione: ricalcola dai .jsonl, costo dal prompt lungo e dagli esercizi", () => {
  const e = leggiEsecuzione(jsonl(), predefinito)!;
  assert.equal(e.modello, "m");
  assert.equal(e.locale, false);
  assert.equal(e.riassunto.superati, 1);
  assert.equal(e.riassunto.esercizi, 2);
  vicino(e.riassunto.media_token_ragionamento, 15);
  vicino(e.costo_usd, 1);
  assert.equal(e.riassunto.note, "nota");
  assert.deepEqual(e.confronto, confronto()); // file vecchio: ricavato da parametri, righe e predefinito
  assert.equal(e.chiave, chiaveConfronto(confronto()));
});

test("leggiEsecuzione: usa il campo confronto se c'è; senza fine o esercizi è null", () => {
  const c = confronto({ esercizi: ["01-a", "02-b", "03-c"] });
  assert.deepEqual(leggiEsecuzione(jsonl({ confronto: c }), predefinito)!.confronto, c);
  assert.equal(leggiEsecuzione(jsonl().filter((r) => r.tipo !== "fine"), predefinito), null);
  assert.equal(leggiEsecuzione(jsonl().filter((r) => r.tipo !== "esercizio"), predefinito), null);
  assert.equal(leggiEsecuzione(jsonl({ tipo: "ollama", costi: [null, null, null] }), predefinito)!.locale, true);
});

test("leggiEsecuzione: senza usage.cost il costo è null", () => {
  assert.equal(leggiEsecuzione(jsonl({ costi: SENZA_COST }), predefinito)!.costo_usd, null);
});

const esec = (o: Parameters<typeof jsonl>[0]) => leggiEsecuzione(jsonl(o), predefinito)!;

test("ultimaPerModello: vale la data più recente", () => {
  const u = ultimaPerModello([esec({ modello: "a", data: "2026-11-24T10-00-00" }), esec({ modello: "a", data: "2026-11-24T11-00-00" }), esec({ modello: "b" })]);
  assert.deepEqual(u.map((e) => `${e.modello} ${e.data}`).sort(), ["a 2026-11-24T11-00-00", "b 2026-11-24T20-00-00"]);
});

test("classificaApi: superati, poi costo per superato, '–' in fondo", () => {
  const es = [
    esec({ modello: "caro", costi: [1, 1, 1] }),
    esec({ modello: "senza", costi: SENZA_COST }),
    esec({ modello: "economico", costi: [0.1, 0.1, 0.1] }),
    esec({ modello: "bravo", costi: [9, 9, 9], superati: [true, true] }),
  ];
  assert.deepEqual(classificaApi(es).map((e) => e.modello), ["bravo", "economico", "caro", "senza"]);
});

test("classificaLocali: superati, poi tempo medio", () => {
  const lento = jsonl({ modello: "lento", tipo: "ollama" }).map((r) => (r.tipo === "esercizio" ? { ...r, totale_ms: 9000 } : r));
  const es = [leggiEsecuzione(lento, predefinito)!, esec({ modello: "veloce", tipo: "ollama" }), esec({ modello: "bravo", tipo: "ollama", superati: [true, true] })];
  assert.deepEqual(classificaLocali(es).map((e) => e.modello), ["bravo", "veloce", "lento"]);
});

test("rigaLocale e rigaApi: celle e formati", () => {
  const l = esec({ tipo: "llamacpp", superati: [true, true] });
  assert.equal(rigaLocale(l), "| m | 2026-11-24T20-00-00 | 2/2 | 2/2 | – | 10,0 | 1,00 | 5,0 | 40 | 0,020 | 0,0100 | – | 4000 (4800) | sì | 0 | nota |");
  const a = esec({ costi: [0.0005794, 0.00007405, 0.00006508] });
  assert.equal(rigaApi(a), "| m | 2026-11-24T20-00-00 | 1/2 | 1/2 | – | 0 | 40 | 15 | 5,0 | 0,0007 | 0,00072 | nota |");
  const inc = jsonl().map((r) => (r.tipo === "fine" ? { ...r, riassunto: { ...r.riassunto, completo: false } } : r));
  assert.match(rigaApi(leggiEsecuzione(inc, predefinito)!), /\| 1\/2 \(incompleto\) \| 1\/2 \| – \|/);
});

test("componiRiepilogo: due tabelle per l'impronta corrente, le altre separate e non sovrascritte", () => {
  const altra = confronto({ esercizi: ["01-a"] });
  const testo = componiRiepilogo(
    [
      esec({ modello: "loc", tipo: "ollama" }),
      esec({ modello: "api1" }),
      esec({ modello: "api1", data: "2026-11-25T08-00-00", confronto: altra }), // più recente ma con un'altra impronta
    ],
    confronto(),
  );
  const [corrente, altre] = testo.split("## Altre impronte");
  assert.match(corrente, /### Modelli locali\n\n\| Modello \| Data \| Superati \| Codice \| Non codice \| tok\/s medi/);
  assert.match(corrente, /### Modelli via API\n\n\| Modello \| Data \| Superati \| Codice \| Non codice \| Troncati \| Token uscita medi \| Token ragionamento medi/);
  assert.match(corrente, /^\| loc \|/m);
  assert.match(corrente, /^\| api1 \| 2026-11-24T20-00-00 \|/m);
  assert.doesNotMatch(corrente, /2026-11-25/);
  assert.match(altre, /### .*1 esercizio .*\n\n#### Modelli via API\n\n.*\n.*\n\| api1 \| 2026-11-25T08-00-00 \|/);
  assert.doesNotMatch(altre, /Modelli locali/); // in un'altra impronta le tabelle vuote non compaiono
});

test("componiRiepilogo: senza esecuzioni né altre impronte", () => {
  const testo = componiRiepilogo([], confronto());
  assert.equal(testo.split("Nessuna esecuzione.").length, 3);
  assert.doesNotMatch(testo, /Altre impronte/);
});

// ---- prompt ----

test("promptEsercizio: codice con la firma, json e testo con il blocco da usare", () => {
  const c = promptEsercizio("Consegna A", "codice", "export function f() {}");
  assert.match(c, /in TypeScript\.\n\nConsegna A\n[\s\S]*```ts\nexport function f\(\) \{\}\n```/);
  const j = promptEsercizio("Consegna B", "json", null);
  assert.match(j, /Consegna B/);
  assert.match(j, /un solo blocco ```json\./);
  assert.doesNotMatch(j, /TypeScript|firma/);
  assert.match(promptEsercizio("Consegna C", "testo", null), /un solo blocco ```text\./);
});

// ---- categorie ed esiti per esercizio ----

const misto = confronto({
  esercizi: ["01-a", "02-b", "15-c", "17-d"],
  formati: { "01-a": "codice", "02-b": "codice", "15-c": "json", "17-d": "testo" },
});
// Esecuzione su `misto` con gli esiti dati (nome → superato); gli esercizi assenti non sono eseguiti.
const esecMista = (modello: string, esiti: Record<string, boolean>, tipo = "api") => {
  const comune = { modello, data: "2026-11-24T20-00-00", avvio: { tipo }, confronto: misto };
  return leggiEsecuzione(
    [
      ...Object.entries(esiti).map(([n, sup]) => ({ tipo: "esercizio", esercizio: n, ...riga({ superato: sup, formato: misto.formati![n] }), ...comune })),
      { tipo: "fine", riassunto: { completo: Object.keys(esiti).length === 4 }, ...comune },
    ],
    predefinito,
  )!;
};

test("rigaApi: superati per categoria sugli esercizi previsti", () => {
  const e = esecMista("m", { "01-a": true, "02-b": false, "15-c": true, "17-d": true });
  assert.match(rigaApi(e), /^\| m \| 2026-11-24T20-00-00 \| 3\/4 \| 1\/2 \| 2\/2 \|/);
  const inc = esecMista("m", { "01-a": true, "02-b": true, "15-c": false });
  assert.match(rigaApi(inc), /\| 2\/4 \(incompleto\) \| 2\/2 \| 0\/2 \|/);
});

test("leggiEsecuzione: righe vecchie senza formato contano come codice", () => {
  const e = esec({ superati: [true, true] });
  assert.equal(e.riassunto.superati_codice, 2);
  assert.equal(e.riassunto.superati_non_codice, 0);
  assert.deepEqual(e.esiti, { "01-a": true, "02-b": true });
});

test("tabellaEsiti: esercizi raggruppati per categoria, ✓ ✗ e – per i non eseguiti", () => {
  const t = tabellaEsiti(
    [[esecMista("bravo", { "01-a": true, "02-b": true, "15-c": true, "17-d": false })], [esecMista("fermato", { "01-a": false })]],
    misto,
  );
  const righe = t.split("\n");
  assert.equal(righe[0], "✓ superato, ✗ fallito, – non eseguito. Codice: 01 a, 02 b. Non codice: 15 c (json), 17 d (testo).");
  assert.equal(righe[2], "| Modello | Codice | 01 | 02 | Non codice | 15 | 17 |");
  assert.equal(righe[4], "| bravo | 2/2 | ✓ | ✓ | 1/2 | ✓ | ✗ |");
  assert.equal(righe[5], "| fermato | 0/2 | ✗ | – | 0/2 | – | – |");
});

test("tabellaEsiti: senza esercizi non di codice non c'è il gruppo", () => {
  const t = tabellaEsiti([[esec({})]], confronto());
  assert.match(t, /\n\| Modello \| Codice \| 01 \| 02 \|\n/);
  assert.doesNotMatch(t, /Non codice/);
});

test("componiRiepilogo: esiti per esercizio solo per l'impronta corrente, locali prima delle API", () => {
  const testo = componiRiepilogo([esecMista("api1", { "01-a": true }), esecMista("loc", { "01-a": true }, "ollama")], misto);
  const esiti = testo.split("### Esiti per esercizio")[1];
  assert.ok(esiti.indexOf("| loc |") < esiti.indexOf("| api1 |"));
  assert.doesNotMatch(componiRiepilogo([], misto), /### Esiti per esercizio/);
});

// ---- ragionamento, provider e ripetizioni ----

test("statistiche e formatoIntervallo: media, minimo e massimo ignorando i null", () => {
  assert.deepEqual(statistiche([3, null, 1, 5, NaN]), { media: 3, min: 1, max: 5, n: 3 });
  assert.equal(statistiche([null, undefined]), null);
  assert.equal(formatoIntervallo([1000, null, 2500], 0), "1750 (1000–2500)");
  assert.equal(formatoIntervallo([12.25, 3.5], 1), "7,9 (3,5–12,3)");
  assert.equal(formatoIntervallo([], 1), "–");
});

// Un giro di una serie: esiti, token, tempo, finish_reason e provider per esercizio.
type Giro = Record<string, { s: boolean; tok?: number | null; ms?: number | null; fr?: string; p?: string }>;
const giro = (modello: string, data: string, serie: { id: string; giro: number; giri: number } | undefined, es: Giro, completo = true) => {
  const comune = { modello, data, avvio: { tipo: "api" }, confronto: misto };
  return leggiEsecuzione(
    [
      ...Object.entries(es).map(([n, x]) => ({
        tipo: "esercizio",
        esercizio: n,
        ...riga({ superato: x.s, formato: misto.formati![n], token_uscita: x.tok ?? 40, totale_ms: x.ms ?? 5000, finish_reason: x.fr ?? "stop" }),
        ...(x.p ? { provider: x.p } : {}),
        ...comune,
      })),
      { tipo: "fine", riassunto: { completo }, ...comune, ...(serie ? { serie } : {}) },
    ],
    predefinito,
  )!;
};

test("leggiEsecuzione: serie e provider letti; nei file vecchi null", () => {
  const g = giro("m", "2026-11-25T10-00-00", { id: "s1", giro: 2, giri: 3 }, { "01-a": { s: true, p: "Novita" } });
  assert.deepEqual(g.serie, { id: "s1", giro: 2, giri: 3 });
  assert.equal(g.dettagli["01-a"].provider, "Novita");
  const vecchio = esec({});
  assert.equal(vecchio.serie, null);
  assert.equal(vecchio.dettagli["01-a"].provider, null);
  assert.equal(vecchio.dettagli["01-a"].token_uscita, 40);
});

test("ultimaSeriePerModello: tutti i giri dell'ultima serie, in ordine; senza serie l'ultima esecuzione", () => {
  const s = (id: string, g: number, data: string) => giro("a", data, { id, giro: g, giri: 2 }, { "01-a": { s: true } });
  const gruppi = ultimaSeriePerModello([
    s("vecchia", 1, "2026-11-24T10-00-00"),
    s("nuova", 2, "2026-11-25T10-05-00"),
    s("nuova", 1, "2026-11-25T10-00-00"),
    giro("b", "2026-11-24T10-00-00", undefined, { "01-a": { s: true } }),
    giro("b", "2026-11-25T10-00-00", undefined, { "01-a": { s: false } }),
  ]);
  const a = gruppi.find((x) => x[0].modello === "a")!;
  assert.deepEqual(a.map((e) => e.data), ["2026-11-25T10-00-00", "2026-11-25T10-05-00"]);
  const b = gruppi.find((x) => x[0].modello === "b")!;
  assert.deepEqual(b.map((e) => e.data), ["2026-11-25T10-00-00"]);
});

const serie2 = () => [
  giro("glm", "2026-11-25T10-00-00", { id: "s", giro: 1, giri: 2 }, {
    "01-a": { s: true, tok: 1000, ms: 10000, p: "Novita" },
    "02-b": { s: false, tok: 32768, ms: 90000, fr: "length", p: "Novita" },
    "15-c": { s: true, tok: 500, ms: 4000, p: "Chutes" },
    "17-d": { s: true, tok: 200, ms: 2000, p: "Novita" },
  }),
  giro("glm", "2026-11-25T10-05-00", { id: "s", giro: 2, giri: 2 }, {
    "01-a": { s: true, tok: 3000, ms: 30000, p: "Chutes" },
    "02-b": { s: true, tok: 8000, ms: 50000, p: "Novita" },
    "15-c": { s: false, tok: 700, ms: 6000, p: "Chutes" },
  }, false),
];

test("superatiNeiGiri e providerNeiGiri: conteggi sui giri che hanno eseguito l'esercizio", () => {
  const s = serie2();
  assert.equal(superatiNeiGiri(s, "01-a"), "2/2");
  assert.equal(superatiNeiGiri(s, "02-b"), "1/2");
  assert.equal(superatiNeiGiri(s, "17-d"), "1/1");
  assert.equal(superatiNeiGiri([s[1]], "17-d"), "–");
  assert.equal(providerNeiGiri(s, "02-b"), "Novita ×2");
  assert.equal(providerNeiGiri(s, "01-a"), "Chutes ×1, Novita ×1");
  assert.equal(providerNeiGiri([s[0]], "01-a"), "Novita");
  assert.equal(providerNeiGiri([esec({})], "01-a"), "–");
});

test("tabellaEsiti: una serie mostra k/N per esercizio e per categoria su previsti × giri", () => {
  const t = tabellaEsiti([serie2(), [esecMista("solo", { "01-a": true })]], misto);
  const righe = t.split("\n");
  assert.match(righe[0], /Con più giri, k\/N: superato k volte su N\./);
  assert.equal(righe[4], "| glm (2 giri) | 3/4 | 2/2 | 1/2 | 2/4 | 1/2 | 1/1 |");
  assert.equal(righe[5], "| solo | 1/2 | ✓ | – | 0/2 | – | – |");
});

test("tabellaProvider: solo i modelli con provider", () => {
  const t = tabellaProvider([serie2(), [esecMista("senza", { "01-a": true })]], misto);
  assert.equal(t, "| Modello | 01 | 02 | 15 | 17 |\n|---|---|---|---|---|\n| glm (2 giri) | Chutes ×1, Novita ×1 | Novita ×2 | Chutes ×2 | Novita ×1 |\n");
  assert.equal(tabellaProvider([[esecMista("senza", { "01-a": true })]], misto), "");
});

test("tabellaRipetizioni: superati, troncati, token e tempo come media (min–max)", () => {
  const righe = tabellaRipetizioni(serie2(), misto).split("\n");
  assert.equal(righe[0], "#### glm: 2 giri (2026-11-25T10-00-00 … 2026-11-25T10-05-00)");
  assert.equal(righe[2], "Superati per giro: 3/4, 2/4 (incompleto).");
  assert.equal(righe[6], "| 01-a | 2/2 | 0 | 2000 (1000–3000) | 20,0 (10,0–30,0) |");
  assert.equal(righe[7], "| 02-b | 1/2 | 1 | 20384 (8000–32768) | 70,0 (50,0–90,0) |");
  assert.equal(righe[9], "| 17-d | 1/1 | 0 | 200 (200–200) | 2,0 (2,0–2,0) |");
});

test("componiRiepilogo: con una serie la classifica mostra l'ultimo giro, poi provider e ripetizioni", () => {
  const testo = componiRiepilogo([...serie2(), esecMista("altro", { "01-a": true })], misto);
  assert.match(testo, /^\| glm \| 2026-11-25T10-05-00 \| 2\/4 \(incompleto\) .*giro 2 di 2: tutti i giri in "Ripetizioni"/m);
  assert.doesNotMatch(testo, /^\| glm \| 2026-11-25T10-00-00 \|/m);
  assert.match(testo, /^\| glm \(2 giri\) \| 3\/4 \|/m);
  assert.match(testo, /#### Provider per esercizio\n\n\| Modello \| 01 \| 02 \| 15 \| 17 \|/);
  assert.match(testo, /### Ripetizioni\n\n#### glm: 2 giri/);
  assert.doesNotMatch(testo, /#### altro:/);
  const altre = componiRiepilogo(serie2(), confronto()).split("## Altre impronte")[1];
  assert.match(altre, /#### Provider per esercizio\n[\s\S]*#### Ripetizioni\n\n##### glm: 2 giri/);
    const senza = componiRiepilogo([esecMista("altro", { "01-a": true })], misto);
  assert.doesNotMatch(senza, /Provider per esercizio|### Ripetizioni/);
});

test("altriServerLocali: i server llama.cpp/Strata su un altro url, mai quello del modello", () => {
  const modelli = {
    a: { tipo: "llamacpp", url: "http://localhost:8080/v1" },
    b: { tipo: "llamacpp", url: "http://localhost:8081/v1" },
    c: { tipo: "llamacpp", url: "http://localhost:8081/v1" },
    o: { tipo: "ollama", url: "http://localhost:11434/v1" },
    g: { tipo: "api", url: "https://example.org/v1" },
  };
  assert.deepEqual(altriServerLocali(modelli, "a"), [["b", "http://localhost:8081/v1"]]);
  assert.deepEqual(altriServerLocali(modelli, "b"), [["a", "http://localhost:8080/v1"]]);
  assert.deepEqual(altriServerLocali(modelli, "o"), [["a", "http://localhost:8080/v1"], ["b", "http://localhost:8081/v1"]]);
});
