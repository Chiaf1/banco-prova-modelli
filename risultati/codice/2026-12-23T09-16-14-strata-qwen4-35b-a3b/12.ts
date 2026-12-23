export function leggiCsv(testo: string, separatore?: string): string[][] {
  const sep: string = separatore === undefined ? "," : separatore;
  if (sep.length !== 1 || sep === '"' || sep === "\r" || sep === "\n") {
    throw new RangeError(
      "separatore non valido: atteso un singolo carattere diverso da virgolette, CR e LF"
    );
  }

  const n = testo.length;
  const risultato: string[][] = [];
  let i = 0;
  let riga = 1;
  let col = 1;

  function errore(r: number, c: number, motivo: string): SyntaxError {
    return new SyntaxError("riga " + r + ", colonna " + c + ": " + motivo);
  }

  while (i < n) {
    // riga vuota: nessun carattere tra due a capo -> si salta
    if (testo[i] === "\n") {
      i++;
      riga++;
      col = 1;
      continue;
    }
    if (testo[i] === "\r") {
      if (testo[i + 1] !== "\n") throw errore(riga, col, "a capo non valido");
      i += 2;
      riga++;
      col = 1;
      continue;
    }

    const rigaInizio = riga;
    const campi: string[] = [];

    for (;;) {
      let campo = "";
      let traVirgolette = false;

      if (testo[i] === '"') {
        traVirgolette = true;
        const rApertura = riga;
        const cApertura = col;
        i++;
        col++;
        let chiuso = false;
        while (!chiuso) {
          if (i >= n) throw errore(rApertura, cApertura, "virgolette non chiuse");
          const c = testo[i];
          if (c === '"') {
            if (testo[i + 1] === '"') {
              campo += '"';
              i += 2;
              col += 2;
            } else {
              i++;
              col++;
              chiuso = true;
            }
          } else {
            campo += c;
            if (c === "\n") {
              riga++;
              col = 1;
            } else {
              col++;
            }
            i++;
          }
        }
      } else {
        while (i < n) {
          const c = testo[i];
          if (c === sep || c === "\n") break;
          if (c === "\r") {
            if (testo[i + 1] !== "\n") throw errore(riga, col, "a capo non valido");
            break;
          }
          if (c === '"') throw errore(riga, col, "virgolette in un campo senza virgolette");
          campo += c;
          i++;
          col++;
        }
      }

      campi.push(campo);

      // dopo il campo: separatore, a capo o fine del testo
      if (i >= n) break;
      const c = testo[i];
      if (c === sep) {
        i++;
        col++;
        continue;
      }
      if (c === "\n") {
        i++;
        riga++;
        col = 1;
        break;
      }
      if (c === "\r") {
        if (testo[i + 1] !== "\n") throw errore(riga, col, "a capo non valido");
        i += 2;
        riga++;
        col = 1;
        break;
      }
      // qui si può arrivare solo se il campo era tra virgolette
      throw errore(riga, col, "carattere dopo le virgolette di chiusura");
    }

    if (risultato.length === 0) {
      risultato.push(campi);
    } else if (campi.length === risultato[0].length) {
      risultato.push(campi);
    } else {
      throw errore(
        rigaInizio,
        1,
        "attesi " + risultato[0].length + " campi, trovati " + campi.length
      );
    }
  }

  return risultato;
}
