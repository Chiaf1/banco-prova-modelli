export function fondiIntervalli(intervalli: [number, number][]): [number, number][] {
  if (!Array.isArray(intervalli)) {
    throw new RangeError("intervalli deve essere un array di coppie");
  }

  // Copia difensiva: l'input non viene mai toccato.
  const copie: [number, number][] = [];

  for (const voce of intervalli) {
    if (!Array.isArray(voce) || voce.length !== 2) {
      throw new RangeError("ogni intervallo deve essere una coppia [inizio, fine]");
    }

    const inizio = voce[0];
    const fine = voce[1];

    if (
      typeof inizio !== "number" ||
      typeof fine !== "number" ||
      !Number.isFinite(inizio) ||
      !Number.isFinite(fine)
    ) {
      throw new RangeError("gli estremi dell'intervallo devono essere numeri finiti");
    }

    if (inizio > fine) {
      throw new RangeError("inizio dell'intervallo maggiore della fine");
    }

    copie.push([inizio, fine]);
  }

  // Ordinamento stabile per inizio crescente (e per fine in caso di pareggio),
  // senza sottrazioni per evitare problemi di precisione con numeri molto grandi.
  copie.sort((a, b) => {
    if (a[0] !== b[0]) return a[0] < b[0] ? -1 : 1;
    if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1;
    return 0;
  });

  const risultato: [number, number][] = [];

  for (const [inizio, fine] of copie) {
    const ultimo = risultato[risultato.length - 1];
    if (ultimo !== undefined && inizio <= ultimo[1]) {
      // si sovrappongono o si toccano: estendo l'ultimo intervallo fuso
      if (fine > ultimo[1]) ultimo[1] = fine;
    } else {
      risultato.push([inizio, fine]);
    }
  }

  return risultato;
}
