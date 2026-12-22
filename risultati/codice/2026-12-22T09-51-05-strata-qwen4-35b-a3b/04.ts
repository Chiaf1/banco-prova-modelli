export function contaParole(testo: string): Record<string, number> {
  const risultato: Record<string, number> = {};
  if (typeof testo !== "string" || testo.length === 0) return risultato;

  // Una parola = sequenza di lettere (qualsiasi alfabeto, anche accentate),
  // segni combinanti (per forme decomposte, es. "e" + U+0301) o cifre.
  const PAROLA = /[\p{L}\p{M}\p{N}]+/gu;

  const corrispondenze = testo.match(PAROLA);
  if (!corrispondenze) return risultato;

  // Map interna: evita problemi con chiavi che collidono con proprietà
  // ereditate da Object.prototype (es. "constructor", "toString").
  const conteggi = new Map<string, number>();

  for (const token of corrispondenze) {
    const chiave = token.toLowerCase();
    conteggi.set(chiave, (conteggi.get(chiave) ?? 0) + 1);
  }

  for (const [parola, numero] of conteggi) {
    risultato[parola] = numero;
  }

  return risultato;
}
