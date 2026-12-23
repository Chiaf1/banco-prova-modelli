// Numeri romani: conversione intero <-> notazione romana standard.

/** Valore di ogni simbolo romano valido. */
const VALORI: { readonly [simbolo: string]: number } = {
  I: 1,
  V: 5,
  X: 10,
  L: 50,
  C: 100,
  D: 500,
  M: 1000,
};

/**
 * Cifre (valore, simbolo) in ordine decrescente: le sottrazioni sono
 * semplicemente alcune delle coppie ammesse (CM, CD, XC, XL, IX, IV).
 */
const CIFRE: readonly (readonly [number, string])[] = [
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

/**
 * Forma standard: fino a 3 M, poi una delle forme per le centinaia
 * (CM, CD, D, DCC, ..., DCCC, C, ..., CCC), idem per le decine e per le unità.
 * La stringa vuota viene esclusa a parte (il gruppo è tutto opzionale).
 */
const ROMANO_RE =
  /^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;

export function aRomano(n: number): string {
  if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 3999) {
    throw new RangeError(
      `aRomano: atteso un intero tra 1 e 3999, ricevuto ${String(n)}`,
    );
  }

  let resto = n;
  let risultato = "";
  for (const [valore, simbolo] of CIFRE) {
    while (resto >= valore) {
      risultato += simbolo;
      resto -= valore;
    }
  }
  return risultato;
}

export function daRomano(s: string): number {
  if (typeof s !== "string" || s.length === 0 || !ROMANO_RE.test(s)) {
    throw new RangeError(
      `daRomano: "${String(s)}" non è un numero romano in forma standard`,
    );
  }

  let totale = 0;
  for (let i = 0; i < s.length; i++) {
    const corrente = VALORI[s.charAt(i)];
    const successivo = i + 1 < s.length ? VALORI[s.charAt(i + 1)] : 0;
    // Un simbolo di valore minore posto davanti a uno maggiore si sottrae;
    // sulla forma standard validata dalla regex questo basta.
    if (corrente < successivo) {
      totale -= corrente;
    } else {
      totale += corrente;
    }
  }
  return totale;
}
