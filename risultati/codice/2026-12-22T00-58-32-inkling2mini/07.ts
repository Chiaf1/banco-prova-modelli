export function aRomano(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 3999) {
    throw new RangeError("n deve essere un intero tra 1 e 3999");
  }

  const tabella: Array<[number, string]> = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];

  let resto = n;
  let risultato = "";
  for (const [valore, simbolo] of tabella) {
    while (resto >= valore) {
      risultato += simbolo;
      resto -= valore;
    }
  }
  return risultato;
}

export function daRomano(s: string): number {
  const valori: Record<string, number> = {
    I: 1,
    V: 5,
    X: 10,
    L: 50,
    C: 100,
    D: 500,
    M: 1000,
  };

  if (typeof s !== "string" || s.length === 0) {
    throw new RangeError("numero romano non valido");
  }

  for (const ch of s) {
    if (!(ch in valori)) {
      throw new RangeError("numero romano non valido");
    }
  }

  let totale = 0;
  for (let i = 0; i < s.length; i++) {
    const v = valori[s[i]];
    const successivo = i + 1 < s.length ? valori[s[i + 1]] : 0;
    if (v < successivo) {
      totale -= v;
    } else {
      totale += v;
    }
  }

  if (totale < 1 || totale > 3999) {
    throw new RangeError("numero romano non valido");
  }

  if (aRomano(totale) !== s) {
    throw new RangeError("numero romano non valido");
  }

  return totale;
}
