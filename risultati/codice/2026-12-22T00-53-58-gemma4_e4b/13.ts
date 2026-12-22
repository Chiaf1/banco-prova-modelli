export type Stato = "fermo" | "avvio" | "lavoro" | "pausa" | "allarme";

export type Rifiutato = {
  indice: number;
  evento: string;
  motivo: string;
};

export type Esito = {
  stato: Stato;
  pezzi: number;
  gravita: number;
  confermato: boolean;
  rifiutati: Rifiutato[];
};

interface InternalState {
  stato: Stato;
  pezzi: number;
  gravita: number;
  confermato: boolean;
  rifiutati: Rifiutato[];
  statoPreAllarme: Stato | null;
  rifiutiConsecutivi: number;
}

/**
 * Simula il funzionamento di una macchina per una sequenza di eventi.
 * @param eventi L'array di eventi da processare.
 * @returns L'esito finale della simulazione.
 */
export function simula(eventi: string[]): Esito {
  const initialState: InternalState = {
    stato: "fermo",
    pezzi: 0,
    gravita: 0,
    confermato: false,
    rifiutati: [],
    statoPreAllarme: null,
    rifiutiConsecutivi: 0,
  };

  let state: InternalState = { ...initialState };

  for (let i = 0; i < eventi.length; i++) {
    const evento = eventi[i];
    let accepted = false;
    let rejectionReason: string | null = null;
    let nextState: Partial<InternalState> = {};

    // --- Logica di Accettazione/Rifiuto ---

    if (state.stato !== "allarme") {
      // FUORI DALL'ALLARME
      switch (evento) {
        case "start":
          if (state.stato === "fermo") {
            accepted = true;
            nextState.stato = "avvio";
          } else {
            rejectionReason = `non ammesso in ${state.stato}`;
          }
          break;
        case "pronto":
          if (state.stato === "avvio") {
            accepted = true;
            nextState.stato = "lavoro";
          } else {
            rejectionReason = `non ammesso in ${state.stato}`;
          }
          break;
        case "pezzo":
          if (state.stato === "lavoro") {
            accepted = true;
            nextState.pezzi = state.pezzi + 1;
          } else {
            rejectionReason = `non ammesso in ${state.stato}`;
          }
          break;
        case "pausa":
          if (state.stato === "lavoro") {
            accepted = true;
            nextState.stato = "pausa";
          } else {
            rejectionReason = `non ammesso in ${state.stato}`;
          }
          break;
        case "riprendi":
          if (state.stato === "pausa") {
            accepted = true;
            nextState.stato = "lavoro";
          } else {
            rejectionReason = `non ammesso in ${state.stato}`;
          }
          break;
        case "stop":
          if (state.stato === "avvio" || state.stato === "lavoro" || state.stato === "pausa") {
            accepted = true;
            nextState.stato = "fermo";
          } else {
            rejectionReason = `non ammesso in ${state.stato}`;
          }
          break;
        case "allarme":
          accepted = true;
          nextState.stato = "allarme";
          nextState.gravita = 1;
          nextState.confermato = false;
          nextState.statoPreAllarme = state.stato;
          break;
        default:
          rejectionReason = "sconosciuto";
      }
    } else {
      // IN ALLARME
      switch (evento) {
        case "allarme":
          accepted = true;
          nextState.gravita = Math.min(3, state.gravita + 1);
          nextState.confermato = false;
          break;
        case "conferma":
          if (!state.confermato) {
            accepted = true;
            nextState.confermato = true;
          } else {
            rejectionReason = "già confermato";
          }
          break;
        case "riprendi":
          if (!state.confermato) {
            rejectionReason = "allarme da confermare";
          } else if (state.gravita > 1) {
            rejectionReason = "gravità troppo alta";
          } else {
            accepted = true;
            nextState.stato = state.statoPreAllarme!;
          }
          break;
        case "reset":
          if (!state.confermato) {
            rejectionReason = "allarme da confermare";
          } else {
            accepted = true;
            nextState.stato = "fermo";
          }
          break;
        default:
          rejectionReason = "non ammesso in allarme";
      }
    }

    // --- Gestione Accettazione/Rifiuto ---

    if (accepted) {
      // Evento accettato: aggiorna lo stato e azzera il contatore di rifiuti
      state = {
        ...state,
        ...nextState,
        rifiutiConsecutivi: 0,
      };
    } else {
      // Evento rifiutato: registra il rifiuto e incrementa il contatore
      const rejectedEvent: Rifiutato = {
        indice: i,
        evento: evento,
        motivo: rejectionReason!,
      };
      state.rifiutati.push(rejectedEvent);
      state.rifiutiConsecutivi += 1;

      // Controllo Allarme Automatico (solo se non siamo già in allarme)
      if (state.stato !== "allarme" && state.rifiutiConsecutivi === 3) {
        // L'evento rifiutato (il terzo) viene registrato, ora forziamo l'allarme
        state.stato = "allarme";
        state.gravita = 1;
        state.confermato = false;
        state.statoPreAllarme = state.stato; // Nota: qui lo stato è ancora quello precedente all'allarme automatico
        state.rifiutiConsecutivi = 0; // Reset del contatore dopo l'attivazione
      }
    }
  }

  // --- Restituzione del Risultato ---
  return {
    stato: state.stato,
    pezzi: state.pezzi,
    gravita: state.gravita,
    confermato: state.confermato,
    rifiutati: state.rifiutati,
  };
}
