import { test } from "node:test";
import assert from "node:assert/strict";
import { editoreAmmesso, statoLocale, versioneNuova } from "../scripts/modelli.ts";

const f = { nome: "a/x.gguf", byte: 10, sha256: "aa" };

test("statoLocale: mancante, rovinato (byte o hash), a posto", () => {
  assert.equal(statoLocale(null, f), "mancante");
  assert.equal(statoLocale({ byte: 9, sha256: null }, f), "rovinato");
  assert.equal(statoLocale({ byte: 10, sha256: "bb" }, f), "rovinato");
  assert.equal(statoLocale({ byte: 10, sha256: "aa" }, f), "a posto");
});

test("versioneNuova: conta solo il contenuto del file, non altri commit (README)", () => {
  assert.equal(versioneNuova(f, { byte: 10, sha256: "aa" }), "uguale");
  assert.equal(versioneNuova(f, { byte: 10, sha256: "cc" }), "nuova");
  assert.equal(versioneNuova(f, null), "sparito");
});

test("editoreAmmesso: guarda il proprietario del repo", () => {
  assert.equal(editoreAmmesso("unsloth/Qwen4-35B-A3B-GGUF", ["ggml-org", "unsloth"]), true);
  assert.equal(editoreAmmesso("qualcuno/unsloth-copia", ["ggml-org", "unsloth"]), false);
});

// scarica: server HTTP finto al posto di Hugging Face, lo script lanciato come processo vero.
import { execFile } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { avanzamento } from "../scripts/modelli.ts";

const dati = randomBytes(3 << 20);
const altri = randomBytes(dati.length);
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
let modo: "normale" | "taglia" | "ignora" | "cambiato" | "lento" = "normale";
const range: (string | undefined)[] = [];

const server = createServer((req, res) => {
  if (req.url !== `/ggml-org/prova/resolve/${COMMIT}/dir/x.gguf`) return res.writeHead(404).end();
  range.push(req.headers.range);
  const corpo = modo === "cambiato" ? altri : dati;
  const da = Number(/^bytes=(\d+)-$/.exec(req.headers.range ?? "")?.[1] ?? 0);
  if (da && modo !== "ignora") {
    res.writeHead(206, { "content-length": corpo.length - da, "content-range": `bytes ${da}-${corpo.length - 1}/${corpo.length}` });
    return res.end(corpo.subarray(da));
  }
  res.writeHead(200, { "content-length": corpo.length });
  if (modo === "taglia") return res.write(corpo.subarray(0, corpo.length / 2), () => setTimeout(() => res.destroy(), 50));
  if (modo !== "lento") return res.end(corpo);
  let i = 0;
  const passo = corpo.length / 10;
  const t = setInterval(() => (i < 9 ? res.write(corpo.subarray(i * passo, ++i * passo)) : (clearInterval(t), res.end(corpo.subarray(9 * passo)))), 100);
});
await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
const endpoint = `http://127.0.0.1:${(server.address() as any).port}`;
test.after(() => server.close());

function cartella() {
  const dir = mkdtempSync(join(tmpdir(), "modelli-"));
  const lock = { editori_ammessi: ["ggml-org"], modelli: { prova: { repo: "ggml-org/prova", commit: COMMIT, cartella: dir, file: [{ nome: "dir/x.gguf", byte: dati.length, sha256: sha(dati) }] } } };
  writeFileSync(join(dir, "lock.json"), JSON.stringify(lock));
  return { dir, file: join(dir, "x.gguf"), part: join(dir, "x.gguf.part") };
}

function scarica(dir: string): Promise<{ codice: number; out: string }> {
  return new Promise((ok) =>
    execFile(process.execPath, ["scripts/modelli.ts", "scarica", "prova", "--lock", join(dir, "lock.json")], { env: { ...process.env, HF_ENDPOINT: endpoint } },
      (e, so, se) => ok({ codice: e ? (e.code as number) : 0, out: so + se })));
}

test("scarica: download completo, SHA256 giusto, niente .part né .lock", async () => {
  modo = "normale";
  const c = cartella();
  const r = await scarica(c.dir);
  assert.equal(r.codice, 0, r.out);
  assert.equal(sha(readFileSync(c.file)), sha(dati));
  assert.ok(!existsSync(c.part) && !existsSync(c.file + ".lock") && !existsSync(c.part + ".json"));
  assert.match(r.out, /100\.0%/);
});

test("scarica: interrotto a metà, poi riprende da lì e la percentuale è sul totale", async () => {
  const c = cartella();
  modo = "taglia";
  const r1 = await scarica(c.dir);
  assert.notEqual(r1.codice, 0);
  assert.match(r1.out, /interrotto/);
  assert.equal(statSync(c.part).size, dati.length / 2);
  modo = "normale";
  range.length = 0;
  const r2 = await scarica(c.dir);
  assert.equal(r2.codice, 0, r2.out);
  assert.deepEqual(range, [`bytes=${dati.length / 2}-`]);
  assert.match(r2.out, /riprendo .* \(50\.0%\)/);
  assert.equal(sha(readFileSync(c.file)), sha(dati));
  assert.match(avanzamento(75, 100, 25, 5), /^75\.0% .* 0\.0 MB\/s  restano 0m05s$/);
});

test("scarica: il server ignora la ripresa (200 invece di 206): si ferma e il .part non cambia", async () => {
  const c = cartella();
  modo = "taglia";
  await scarica(c.dir);
  modo = "ignora";
  const r = await scarica(c.dir);
  assert.notEqual(r.codice, 0);
  assert.match(r.out, /non accetta di ripartire/);
  assert.equal(statSync(c.part).size, dati.length / 2);
  assert.ok(!existsSync(c.file));
});

test("scarica: contenuto cambiato, SHA256 diverso: il file non diventa utilizzabile", async () => {
  modo = "cambiato";
  const c = cartella();
  const r = await scarica(c.dir);
  assert.notEqual(r.codice, 0);
  assert.match(r.out, /SHA256 diverso.*ripartire da zero/s);
  assert.ok(!existsSync(c.file) && existsSync(c.part));
});

test("scarica: due download insieme dello stesso file, il secondo si ferma", async () => {
  modo = "lento";
  const c = cartella();
  const primo = scarica(c.dir);
  while (!existsSync(c.file + ".lock")) await new Promise((ok) => setTimeout(ok, 20));
  const secondo = await scarica(c.dir);
  assert.notEqual(secondo.codice, 0);
  assert.match(secondo.out, /un altro download .* in corso/);
  const r = await primo;
  assert.equal(r.codice, 0, r.out);
  assert.equal(sha(readFileSync(c.file)), sha(dati));
});
