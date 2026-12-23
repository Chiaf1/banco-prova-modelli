export function contaParole(testo: string): Record<string, number> {
  const risultato: Record<string, number> = {};

  if (typeof testo !== "string" || testo.length === 0) {
    return risultato;
  }

  // Una parola = sequenza di lettere (qualsiasi alfabeto, anche accentate),
  // combinanti diacritiche o cifre. Tutto il resto separa le parole.
  const parole = testo.match(/[\p{L}\p{M}\p{N}]+/gu);

  if (parole === null) {
    return risultato;
  }

  // Uso una Map per evitare collisioni con proprietà ereditate
  // (es. una parola "constructor") e per conservare l'ordine di prima apparizione.
  const conteggi = new Map<string, number>();

  for (const parola of parole) {
    const chiave = parola.toLowerCase();
    conteggi.set(chiave, (conteggi.get(chiave) ?? 0) + 1);
  }

  for (const [chiave, valore] of conteggi) {
    risultato[chiave] = valore;
  }

  return risultato;
}
