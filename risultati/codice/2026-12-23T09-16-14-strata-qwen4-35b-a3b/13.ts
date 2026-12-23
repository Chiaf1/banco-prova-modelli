export type Stato = "fermo" | "avvio" | "lavoro" | "pausa" | "allarme";

export type Esito = {
  stato: Stato;
  pezzi: number;
  gravita: number;
  confermato: boolean;
  rifiutati: { indice: number; evento: string; motivo: string }[];
};

const EVENTI_NOTI: string[] = [
  "start",
  "pronto",
  "pezzo",
  "pausa",
  "riprendi",
  "stop",
  "allarme",
  "conferma",
  "reset",
];

export function simula(eventi: string[]): Esito {
  let stato: Stato = "fermo";
  let pezzi = 0;
  let gravita = 0;
  let confermato = false;
  let statoPreAllarme: Stato = "fermo";
  const rifiutati: { indice: number; evento: string; motivo: string }[] = [];
  let consecutivi = 0;

  for (let i = 0; i < eventi.length; i++) {
    const ev = eventi[i];
    let accettato = false;
    let motivo: string | null = null;

    if (!EVENTI_NOTI.includes(ev)) {
      motivo = "sconosciuto";
    } else if (stato === "allarme") {
      if (ev === "allarme") {
        gravita = Math.min(3, gravita + 1);
        confermato = false;
        accettato = true;
      } else if (ev === "conferma") {
        if (confermato) {
          motivo = "già confermato";
        } else {
          confermato = true;
          accettato = true;
        }
      } else if (ev === "riprendi") {
        if (!confermato) {
          motivo = "allarme da confermare";
        } else if (gravita > 1) {
          motivo = "gravità troppo alta";
        } else {
          stato = statoPreAllarme;
          gravita = 0;
          confermato = false;
          accettato = true;
        }
      } else if (ev === "reset") {
        if (!confermato) {
          motivo = "allarme da confermare";
        } else {
          stato = "fermo";
          gravita = 0;
          confermato = false;
          accettato = true;
        }
      } else {
        motivo = "non ammesso in allarme";
      }
    } else {
      switch (ev) {
        case "start":
          if (stato === "fermo") {
            stato = "avvio";
            accettato = true;
          }
          break;
        case "pronto":
          if (stato === "avvio") {
            stato = "lavoro";
            accettato = true;
          }
          break;
        case "pezzo":
          if (stato === "lavoro") {
            pezzi++;
            accettato = true;
          }
          break;
        case "pausa":
          if (stato === "lavoro") {
            stato = "pausa";
            accettato = true;
          }
          break;
        case "riprendi":
          if (stato === "pausa") {
            stato = "lavoro";
            accettato = true;
          }
          break;
        case "stop":
          if (stato === "avvio" || stato === "lavoro" || stato === "pausa") {
            stato = "fermo";
            accettato = true;
          }
          break;
        case "allarme":
          statoPreAllarme = stato;
          stato = "allarme";
          gravita = 1;
          confermato = false;
          accettato = true;
          break;
        default:
          // conferma / reset: noti ma non ammessi fuori dall'allarme
          break;
      }
      if (!accettato) {
        motivo = `non ammesso in ${stato}`;
      }
    }

    if (accettato) {
      consecutivi = 0;
    } else {
      rifiutati.push({ indice: i, evento: ev, motivo: motivo as string });
      if (stato !== "allarme") {
        consecutivi++;
        if (consecutivi >= 3) {
          consecutivi = 0;
          statoPreAllarme = stato;
          stato = "allarme";
          gravita = 1;
          confermato = false;
        }
      }
    }
  }

  return { stato, pezzi, gravita, confermato, rifiutati };
}
