export function contaParole(testo: string): Record<string, number> {
  const conta: Record<string, number> = {};
  for (const match of testo.matchAll(/[\p{L}\p{N}]+/gu)) {
    const parola = match[0].toLowerCase();
    conta[parola] = (conta[parola] ?? 0) + 1;
  }
  return conta;
}
