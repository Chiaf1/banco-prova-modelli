export type Stato = "fermo" | "avvio" | "lavoro" | "pausa" | "allarme";

export type Esito = {
  stato: Stato;
  pezzi: number;
  gravita: number;
  confermato: boolean;
  rifiutati: { indice: number; evento: string; motivo: string }[];
};

export function simula(eventi: string[]): Esito {
  const noti = new Set([
    "start", "pronto", "pezzo", "pausa", "riprendi",
    "stop", "allarme", "conferma", "reset",
  ]);

  let stato: Stato = "fermo";
  let pezzi = 0;
  let gravita = 0;
  let confermato = false;
  let statoPreAllarme: Stato = "fermo";
  const rifiutati: { indice: number; evento: string; motivo: string }[] = [];
  let fila = 0; // rifiuti consecutivi fuori dall'allarme

  for (let i = 0; i < eventi.length; i++) {
    const evento = eventi[i];

    if (stato === "allarme") {
      if (!noti.has(evento)) {
        rifiutati.push({ indice: i, evento, motivo: "sconosciuto" });
      } else if (evento === "allarme") {
        gravita = Math.min(3, gravita + 1);
        confermato = false;
        fila = 0;
      } else if (evento === "conferma") {
        if (!confermato) {
          confermato = true;
          fila = 0;
        } else {
          rifiutati.push({ indice: i, evento, motivo: "già confermato" });
        }
      } else if (evento === "riprendi") {
        if (!confermato) {
          rifiutati.push({ indice: i, evento, motivo: "allarme da confermare" });
        } else if (gravita > 1) {
          rifiutati.push({ indice: i, evento, motivo: "gravità troppo alta" });
        } else {
          stato = statoPreAllarme;
          gravita = 0;
          confermato = false;
          fila = 0;
        }
      } else if (evento === "reset") {
        if (!confermato) {
          rifiutati.push({ indice: i, evento, motivo: "allarme da confermare" });
        } else {
          stato = "fermo";
          gravita = 0;
          confermato = false;
          fila = 0;
        }
      } else {
        rifiutati.push({ indice: i, evento, motivo: "non ammesso in allarme" });
      }
      continue;
    }

    // Fuori dall'allarme
    if (!noti.has(evento)) {
      rifiutati.push({ indice: i, evento, motivo: "sconosciuto" });
      fila++;
    } else {
      let ok = false;
      switch (evento) {
        case "start": ok = stato === "fermo"; break;
        case "pronto": ok = stato === "avvio"; break;
        case "pezzo": ok = stato === "lavoro"; break;
        case "pausa": ok = stato === "lavoro"; break;
        case "riprendi": ok = stato === "pausa"; break;
        case "stop": ok = stato === "avvio" || stato === "lavoro" || stato === "pausa"; break;
        case "allarme": ok = true; break;
        default: ok = false; // conferma, reset: non ammessi fuori dall'allarme
      }

      if (ok) {
        switch (evento) {
          case "start": stato = "avvio"; break;
          case "pronto": stato = "lavoro"; break;
          case "pezzo": pezzi++; break;
          case "pausa": stato = "pausa"; break;
          case "riprendi": stato = "lavoro"; break;
          case "stop": stato = "fermo"; break;
          case "allarme":
            statoPreAllarme = stato;
            stato = "allarme";
            gravita = 1;
            confermato = false;
            break;
        }
        fila = 0;
      } else {
        rifiutati.push({ indice: i, evento, motivo: `non ammesso in ${stato}` });
        fila++;
      }
    }

    // Allarme automatico dopo 3 rifiuti di fila
    if (stato !== "allarme" && fila >= 3) {
      statoPreAllarme = stato;
      stato = "allarme";
      gravita = 1;
      confermato = false;
      fila = 0;
    }
  }

  return {
    stato,
    pezzi,
    gravita: stato === "allarme" ? gravita : 0,
    confermato: stato === "allarme" ? confermato : false,
    rifiutati,
  };
}
