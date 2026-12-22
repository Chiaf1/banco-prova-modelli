export function contaParole(testo: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const match of testo.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) {
    const parola = match[0];
    counts[parola] = (counts[parola] ?? 0) + 1;
  }
  return counts;
}
