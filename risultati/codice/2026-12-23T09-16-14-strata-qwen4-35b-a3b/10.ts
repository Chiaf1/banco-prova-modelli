export function valuta(espressione: string): number {
  const s = typeof espressione === "string" ? espressione : String(espressione);
  let pos = 0;

  // ---- utilità di base -------------------------------------------------

  function char(): string {
    return pos < s.length ? s.charAt(pos) : "";
  }

  function isCifra(c: string): boolean {
    return c >= "0" && c <= "9";
  }

  function isSpazio(c: string): boolean {
    return c !== "" && /\s/.test(c);
  }

  function errore(messaggio: string): never {
    throw new SyntaxError(`${messaggio} (posizione ${pos} di "${s}")`);
  }

  function skipSpazi(): void {
    while (isSpazio(char())) pos++;
  }

  // ---- lexer -----------------------------------------------------------

  function leggiNumero(): number {
    const inizio = pos;
    let cifre = 0;

    while (isCifra(char())) {
      pos++;
      cifre++;
    }
    if (char() === ".") {
      pos++;
      while (isCifra(char())) {
        pos++;
        cifre++;
      }
    }
    if (cifre === 0) errore("numero malformato");

    const testo = s.slice(inizio, pos);
    const valore = Number(testo);
    if (!Number.isFinite(valore)) errore(`numero non valido "${testo}"`);
    return valore;
  }

  // ---- parser (discesa ricorsiva) --------------------------------------
  //
  // espressione := termine (("+" | "-") termine)*
  // termine     := unario (("*" | "/") unario)*
  // unario      := ("+" | "-") unario | primario
  // primario    := numero | "(" espressione ")"

  function primario(): number {
    skipSpazi();
    const c = char();
    if (c === "") errore("espressione incompleta");

    if (c === "(") {
      pos++;
      const valore = espressione();
      skipSpazi();
      if (char() !== ")") errore("parentesi non chiusa");
      pos++;
      return valore;
    }

    if (isCifra(c) || c === ".") return leggiNumero();

    errore(`carattere sconosciuto "${c}"`);
  }

  function unario(): number {
    skipSpazi();
    const c = char();
    if (c === "+" || c === "-") {
      pos++;
      const valore = unario();
      return c === "-" ? -valore : valore;
    }
    return primario();
  }

  function termine(): number {
    let valore = unario();
    for (;;) {
      skipSpazi();
      const c = char();
      if (c === "*" || c === "/") {
        pos++;
        const destro = unario();
        valore = c === "*" ? valore * destro : valore / destro;
      } else {
        return valore;
      }
    }
  }

  function espressione(): number {
    let valore = termine();
    for (;;) {
      skipSpazi();
      const c = char();
      if (c === "+" || c === "-") {
        pos++;
        const destro = termine();
        valore = c === "+" ? valore + destro : valore - destro;
      } else {
        return valore;
      }
    }
  }

  // ---- entry point -----------------------------------------------------

  skipSpazi();
  if (pos >= s.length) errore("espressione vuota");

  const risultato = espressione();

  skipSpazi();
  if (pos < s.length) errore(`caratteri inattesi dopo l'espressione ("${char()}")`);

  return risultato;
}
