export class CacheLRU<K, V> {
  private _capacita: number;
  private _dati: Map<K, V>;

  constructor(capacita: number) {
    if (typeof capacita !== "number" || !Number.isInteger(capacita) || capacita < 1) {
      throw new RangeError("La capacita deve essere un intero >= 1");
    }
    this._capacita = capacita;
    this._dati = new Map<K, V>();
  }

  get(capacita?: never): never;
  get(chiave: K): V | undefined {
    if (!this._dati.has(chiave)) {
      return undefined;
    }
    const valore = this._dati.get(chiave) as V;
    // Rimoventi e reinserisci: la chiave diventa la più recente
    this._dati.delete(chiave);
    this._dati.set(chiave, valore);
    return valore;
  }

  set(chiave: K, valore: V): void {
    if (this._dati.has(chiave)) {
      this._dati.delete(chiave);
      this._dati.set(chiave, valore);
      return;
    }
    if (this._dati.size >= this._capacita) {
      // La prima chiave nell'ordine di inserimento è la meno recente
      const menoRecente = this._dati.keys().next();
      if (!menoRecente.done) {
        this._dati.delete(menoRecente.value);
      }
    }
    this._dati.set(chiave, valore);
  }

  has(chiave: K): boolean {
    return this._dati.has(chiave);
  }

  get size(): number {
    return this._dati.size;
  }

  chiavi(): K[] {
    // L'ordine di iterazione della Map è quello di inserimento:
    // dal meno recente (primo) al più recente (ultimo)
    const risultato: K[] = [];
    for (const k of this._dati.keys()) {
      risultato.push(k);
    }
    return risultato;
  }
}
