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
