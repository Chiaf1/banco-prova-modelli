// Giorni lavorativi (lunedì–venerdì) esclusa le festività nazionali italiane,
// estremi inclusi.
//
// Tutta l'aritmetica è fatta su interi ("giorni dall'epoch" 1970-01-01),
// quindi il risultato non dipende in alcun modo dal fuso orario del sistema.

type Data = { anno: number; mese: number; giorno: number };

const MIN_ANNO = 1990;
const MAX_ANNO = 2199;
const REGEX_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
// giorni intercorrenti tra 0000-03-01 (calendario gregoriano prolettico) e 1970-01-01
const OFFSET_EPOCH = 719468;

/* ------------------------------------------------------------------ */
/* Calendario: date <-> numeri di giorno                              */
/* ------------------------------------------------------------------ */

function eBisestile(anno: number): boolean {
  return (anno % 4 === 0 && anno % 100 !== 0) || anno % 400 === 0;
}

function giorniNelMese(anno: number, mese: number): number {
  if (mese === 2) return eBisestile(anno) ? 29 : 28;
  if (mese === 4 || mese === 6 || mese === 9 || mese === 11) return 30;
  return 31;
}

// Algoritmo di Howard Hinnant: data -> numero di giorni da 1970-01-01
function numeroGiorni(anno: number, mese: number, giorno: number): number {
  const y = mese <= 2 ? anno - 1 : anno;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400; // anno nel "era" [0,399]
  const mp = (mese + 9) % 12; // marzo = 0
  const doy = Math.floor((153 * mp + 2) / 5) + giorno - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - OFFSET_EPOCH;
}

// numero di giorni -> data (inverso della precedente)
function dataDaNumeroGiorni(z: number): Data {
  const x = z + OFFSET_EPOCH;
  const era = Math.floor(x / 146097);
  const doe = x - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365
  );
  const annoCorrente = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const giorno = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const mese = mp < 10 ? mp + 3 : mp - 9;
  return { anno: annoCorrente + (mese <= 2 ? 1 : 0), mese, giorno };
}

// 0 = domenica, 1 = lunedì, ..., 6 = sabato
// (1970-01-01, numero di giorni 0, era un giovedì)
function giornoSettimana(z: number): number {
  return ((((z % 7) + 4) % 7) + 7) % 7;
}

/* ------------------------------------------------------------------ */
/* Pasqua (computus gregoriano) e Pasquetta                           */
/* ------------------------------------------------------------------ */

const cachePasqua = new Map<number, number>();

function numeroPasqua(anno: number): number {
  const memorizzata = cachePasqua.get(anno);
  if (memorizzata !== undefined) return memorizzata;

  const a = anno % 19;
  const b = Math.floor(anno / 100);
  const c = anno % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const totale = h + l - 7 * m + 114;
  const mese = Math.floor(totale / 31); // 3 = marzo, 4 = aprile
  const giorno = (totale % 31) + 1;

  const n = numeroGiorni(anno, mese, giorno);
  cachePasqua.set(anno, n);
  return n;
}

function numeroPasquetta(anno: number): number {
  return numeroPasqua(anno) + 1;
}

/* ------------------------------------------------------------------ */
/* Festività nazionali italiane                                       */
/* ------------------------------------------------------------------ */

function isFestivo(z: number): boolean {
  const { anno, mese, giorno } = dataDaNumeroGiorni(z);

  if (mese === 1 && (giorno === 1 || giorno === 6)) return true; // Capodanno, Epifania
  if (mese === 4 && giorno === 25) return true; // Liberazione
  if (mese === 5 && giorno === 1) return true; // Lavoro
  // Festa della Repubblica: non nel 1990–2000 (spostata alla domenica)
  if (mese === 6 && giorno === 2 && (anno < 1990 || anno > 2000)) return true;
  if (mese === 8 && giorno === 15) return true; // Assunta
  if (mese === 10 && giorno === 4 && anno >= 2026) return true; // dal 2026
  if (mese === 11 && giorno === 1) return true; // Ognissanti
  if (mese === 12 && (giorno === 8 || giorno === 25 || giorno === 26)) return true; // Immacolata, Natale, S. Stefano

  if (z === numeroPasquetta(anno)) return true; // lunedì dell'Angelo

  return false;
}

function isLavorativo(z: number): boolean {
  const dow = giornoSettimana(z);
  if (dow === 0 || dow === 6) return false; // domenica / sabato
  return !isFestivo(z);
}

/* ------------------------------------------------------------------ */
/* Validazione dell'input                                             */
/* ------------------------------------------------------------------ */

function parseData(s: string): Data {
  if (typeof s !== "string") {
    throw new RangeError(`Data non valida: ${String(s)}`);
  }
  const match = REGEX_DATA.exec(s);
  if (match === null) {
    throw new RangeError(`Formato data non valido (atteso AAAA-MM-GG): "${s}"`);
  }
  const anno = Number(match[1]);
  const mese = Number(match[2]);
  const giorno = Number(match[3]);

  if (anno < MIN_ANNO || anno > MAX_ANNO) {
    throw new RangeError(`Anno fuori intervallo ${MIN_ANNO}-${MAX_ANNO}: "${s}"`);
  }
  if (mese < 1 || mese > 12) {
    throw new RangeError(`Mese non valido: "${s}"`);
  }
  if (giorno < 1 || giorno > giorniNelMese(anno, mese)) {
    throw new RangeError(`Giorno inesistente: "${s}"`);
  }
  return { anno, mese, giorno };
}

/* ------------------------------------------------------------------ */
/* Funzione principale                                                */
/* ------------------------------------------------------------------ */

export function giorniLavorativi(da: string, a: string): number {
  const dDa = parseData(da);
  const dA = parseData(a);

  const nDa = numeroGiorni(dDa.anno, dDa.mese, dDa.giorno);
  const nA = numeroGiorni(dA.anno, dA.mese, dA.giorno);

  if (nDa === nA) {
    return isLavorativo(nDa) ? 1 : 0;
  }

  const invertito = nDa > nA;
  const inizio = invertito ? nA : nDa;
  const fine = invertito ? nDa : nA;

  let conta = 0;
  for (let z = inizio; z <= fine; z++) {
    if (isLavorativo(z)) conta++;
  }

  return invertito ? -conta : conta;
}
