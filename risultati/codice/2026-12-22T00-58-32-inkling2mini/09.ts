export function fondiIntervalli(intervalli: [number, number][]): [number, number][] {
  for (const intervallo of intervalli) {
    const [inizio, fine] = intervallo;
    if (!Number.isFinite(inizio) || !Number.isFinite(fine)) {
      throw new RangeError("Gli intervalli devono contenere valori finiti");
    }
    if (inizio > fine) {
      throw new RangeError("L'inizio dell'intervallo non può essere maggiore della fine");
    }
  }

  const ordinati = intervalli
    .map(([inizio, fine]) => [inizio, fine] as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  const risultato: [number, number][] = [];
  for (const [inizio, fine] of ordinati) {
    const ultimo = risultato[risultato.length - 1];
    if (ultimo === undefined || inizio > ultimo[1]) {
      risultato.push([inizio, fine]);
    } else if (fine > ultimo[1]) {
      ultimo[1] = fine;
    }
  }
  return risultato;
}
