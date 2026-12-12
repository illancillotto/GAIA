"use client";

import { useCallback, useEffect, useState } from "react";

import { conflictingVerifica, getVerificaDettaglio, saveVerifica } from "@/lib/api/catasto-verifiche";
import { controlCommand, parcelControlRequest } from "@/lib/parcel-control-api";
import type {
  VerificaAzione,
  VerificaBozza,
  VerificaDettaglio,
  VerificaSalvataggio,
  VerificaStato,
  VerificaStatoKey,
} from "@/types/verifiche";

const BOZZA_PREFIX = "gaia.catasto.verifica.bozza.";

const STATO_DA_AZIONE: Record<Exclude<VerificaAzione, "salva">, VerificaStatoKey> = {
  in_lavorazione: "in_lavorazione",
  approfondimento: "attesa_documenti",
  completa: "verificata",
  non_verificabile: "non_verificabile",
};

export function bozzaDa(verifica: VerificaStato | null): VerificaBozza {
  return {
    motivazione: verifica?.motivazione ?? "",
    note: verifica?.note ?? "",
    assegnataria_id: verifica?.assegnataria_id == null ? "" : String(verifica.assegnataria_id),
    data_verifica: verifica?.data_verifica ?? "",
    prossima_attivita: verifica?.prossima_attivita ?? "",
    prossima_attivita_entro: verifica?.prossima_attivita_entro ?? "",
    documento_ids: verifica?.documento_ids ?? [],
    pratica_id: verifica?.pratica_id ?? "",
  };
}

/** Bozza non ancora salvata: sopravvive a un ricaricamento della pagina. */
export function readBozza(particellaId: string): VerificaBozza | null {
  try {
    const raw = window.sessionStorage.getItem(BOZZA_PREFIX + particellaId);
    return raw ? (JSON.parse(raw) as VerificaBozza) : null;
  } catch {
    return null;
  }
}

function storeBozza(particellaId: string, bozza: VerificaBozza | null): void {
  try {
    if (bozza) window.sessionStorage.setItem(BOZZA_PREFIX + particellaId, JSON.stringify(bozza));
    else window.sessionStorage.removeItem(BOZZA_PREFIX + particellaId);
  } catch {
    // Archivio del browser non disponibile: la bozza resta in memoria.
  }
}

export function buildSalvataggio(
  bozza: VerificaBozza,
  azione: VerificaAzione,
  anno: number,
  current: VerificaStato | null,
): VerificaSalvataggio {
  const blank = (value: string) => (value.trim() ? value.trim() : null);
  return {
    expected_version: current?.version ?? 0,
    azione,
    stato: azione === "salva" ? (current?.stato ?? "in_lavorazione") : STATO_DA_AZIONE[azione],
    motivazione: bozza.motivazione || null,
    note: blank(bozza.note),
    anno_riferimento: anno,
    assegnataria_id: bozza.assegnataria_id ? Number(bozza.assegnataria_id) : null,
    data_verifica: blank(bozza.data_verifica),
    prossima_attivita: blank(bozza.prossima_attivita),
    prossima_attivita_entro: blank(bozza.prossima_attivita_entro),
    documento_ids: bozza.documento_ids,
    pratica_id: bozza.pratica_id || null,
  };
}

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Operazione non riuscita";
}

function useDettaglio(token: string, particellaId: string, anno: number) {
  const [dettaglio, setDettaglio] = useState<VerificaDettaglio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    getVerificaDettaglio(token, particellaId, anno)
      .then((value) => {
        if (active) setDettaglio(value);
      })
      .catch((cause: unknown) => {
        if (active) setError(errorText(cause));
      });
    return () => {
      active = false;
    };
  }, [anno, particellaId, reload, token]);

  const doReload = useCallback(() => setReload((value) => value + 1), []);
  return { dettaglio, error, reload: doReload };
}

/** Modifiche non salvate, partendo dall'ultima verifica nota e conservate nel browser. */
function useBozza(particellaId: string, base: VerificaStato | null, onEdit: () => void) {
  const [bozza, setBozzaState] = useState<VerificaBozza | null>(() => readBozza(particellaId));

  const setBozza = useCallback(
    (patch: Partial<VerificaBozza>) => {
      setBozzaState((current) => {
        const next = { ...(current ?? bozzaDa(base)), ...patch };
        storeBozza(particellaId, next);
        return next;
      });
      onEdit();
    },
    [base, onEdit, particellaId],
  );

  const clear = useCallback(() => {
    storeBozza(particellaId, null);
    setBozzaState(null);
  }, [particellaId]);

  return { bozza: bozza ?? bozzaDa(base), setBozza, clear };
}

/** Scheda di una particella: dettaglio, bozza protetta, salvataggio con controllo dei conflitti. */
export function useVerificaWizard(token: string, particellaId: string, anno: number, onSaved: () => void) {
  const { dettaglio, error: loadError, reload } = useDettaglio(token, particellaId, anno);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<VerificaStato | null>(null);
  const [saved, setSaved] = useState<VerificaStato | null>(null);
  const corrente = conflict ?? saved ?? dettaglio?.verifica ?? null;
  const clearSaved = useCallback(() => setSaved(null), []);
  const { bozza: effectiveBozza, setBozza, clear } = useBozza(particellaId, saved ?? dettaglio?.verifica ?? null, clearSaved);

  const save = useCallback(
    async (azione: VerificaAzione) => {
      setBusy(true);
      setError(null);
      try {
        const result = await saveVerifica(token, particellaId, buildSalvataggio(effectiveBozza, azione, anno, corrente));
        clear();
        setConflict(null);
        setSaved(result);
        // Ricarica la scheda per la cronologia; lo stato salvato è già quello corrente.
        reload();
        onSaved();
      } catch (cause: unknown) {
        const other = conflictingVerifica(cause);
        if (other) {
          setConflict(other);
        } else {
          // Conflitto senza stato allegato: si ricarica la scheda, la bozza resta.
          if (other === null) reload();
          setError(errorText(cause));
        }
      } finally {
        setBusy(false);
      }
    },
    [anno, clear, corrente, effectiveBozza, onSaved, particellaId, reload, token],
  );

  const apriPratica = useCallback(
    async (indiceId: string) => {
      setBusy(true);
      setError(null);
      try {
        const pratica = await parcelControlRequest<{ id: string }>(
          token,
          `/${indiceId}/pratica`,
          controlCommand("Apertura istruttoria dalla verifica territoriale", {}),
        );
        setBozza({ pratica_id: pratica.id });
        reload();
      } catch (cause: unknown) {
        setError(errorText(cause));
      } finally {
        setBusy(false);
      }
    },
    [reload, setBozza, token],
  );

  return {
    dettaglio,
    loadError,
    bozza: effectiveBozza,
    setBozza,
    busy,
    error,
    conflict,
    saved,
    corrente,
    save,
    apriPratica,
  };
}

export type VerificaWizardState = ReturnType<typeof useVerificaWizard>;
