function righeDi(testo: string): string[] {
  if (testo === "") return [];
  const parti = testo.split("\n");
  if (parti[parti.length - 1] === "") parti.pop();
  return parti;
}

export function diffRighe(vecchio: string, nuovo: string, contesto?: number): string {
  let c: number;
  if (contesto === undefined) {
    c = 1;
  } else {
    c = contesto;
    if (!Number.isInteger(c) || c < 0) {
      throw new RangeError("contesto deve essere un intero >= 0");
    }
  }

  const a = righeDi(vecchio);
  const b = righeDi(nuovo);
  const n = a.length;
  const m = b.length;

  // prefisso comune: la regola 1 lo accoppia comunque, si scrive subito
  let p = 0;
  while (p < n && p < m && a[p] === b[p]) p++;

  const tipo: number[] = []; // 0 uguale, 1 cancella, 2 inserisci
  const ia: number[] = [];   // indice della riga nel vecchio
  const ib: number[] = [];   // indice della riga nel nuovo
  for (let t = 0; t < p; t++) {
    tipo.push(0);
    ia.push(t);
    ib.push(t);
  }

  const na = n - p;
  const nb = m - p;

  if (na > 0 && nb > 0) {
    // dp[i * W + j] = LCS fra a[p+i..] e b[p+j..]
    const W = nb + 1;
    const dp = new Int32Array((na + 1) * W);
    for (let i = na - 1; i >= 0; i--) {
      const ra = a[p + i];
      const cur = i * W;
      const suc = cur + W;
      for (let j = nb - 1; j >= 0; j--) {
        dp[cur + j] =
          ra === b[p + j]
            ? dp[suc + j + 1] + 1
            : Math.max(dp[suc + j], dp[cur + j + 1]);
      }
    }

    let i = 0;
    let j = 0;
    while (i < na && j < nb) {
      if (a[p + i] === b[p + j]) {
        tipo.push(0); ia.push(p + i); ib.push(p + j);
        i++; j++;
      } else if (dp[i * W + j] === dp[(i + 1) * W + j]) {
        // cancellando si mantiene ancora un numero minimo di operazioni
        tipo.push(1); ia.push(p + i); ib.push(p + j);
        i++;
      } else {
        tipo.push(2); ia.push(p + i); ib.push(p + j);
        j++;
      }
    }
    while (i < na) {
      tipo.push(1); ia.push(p + i); ib.push(p + j);
      i++;
    }
    while (j < nb) {
      tipo.push(2); ia.push(p + i); ib.push(p + j);
      j++;
    }
  }

  const L = tipo.length;

  // gruppi di operazioni non-uguali consecutive
  const gruppi: number[][] = [];
  let k = 0;
  while (k < L) {
    if (tipo[k] === 0) {
      k++;
      continue;
    }
    const s = k;
    while (k < L && tipo[k] !== 0) k++;
    gruppi.push([s, k - 1]);
  }

  // gruppi distanti al massimo 2*contesto righe uguali stanno nello stesso blocco
  const blocchi: number[][] = [];
  for (let g = 0; g < gruppi.length; g++) {
    const ultimo = blocchi[blocchi.length - 1];
    if (ultimo !== undefined && gruppi[g][0] - ultimo[1] - 1 <= 2 * c) {
      ultimo[1] = gruppi[g][1];
    } else {
      blocchi.push([gruppi[g][0], gruppi[g][1]]);
    }
  }

  const out: string[] = [];
  for (let x = 0; x < blocchi.length; x++) {
    const s = Math.max(0, blocchi[x][0] - c);
    const e = Math.min(L - 1, blocchi[x][1] + c);
    let N = 0;
    let M = 0;
    for (let q = s; q <= e; q++) {
      if (tipo[q] !== 2) N++;
      if (tipo[q] !== 1) M++;
    }
    out.push("@@ -" + (ia[s] + 1) + "," + N + " +" + (ib[s] + 1) + "," + M + " @@");
    for (let q = s; q <= e; q++) {
      if (tipo[q] === 0) out.push(" " + a[ia[q]]);
      else if (tipo[q] === 1) out.push("-" + a[ia[q]]);
      else out.push("+" + b[ib[q]]);
    }
  }

  return out.length === 0 ? "" : out.join("\n") + "\n";
}
