"use client";

import { useEffect, useState } from "react";

import { getVerificheElenco, getVerificheOperatori, getVerificheRiepilogo } from "@/lib/api/catasto-verifiche";
import type { VerificaElenco, VerificaFiltri, VerificaOperatore, VerificaRiepilogo } from "@/types/verifiche";

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Dati non disponibili";
}

/** Coda condivisa: contatori, pagina dell'elenco e operatori del Catasto. */
export function useVerificaCoda(token: string | null, open: boolean, filtri: VerificaFiltri, page: number, revision: number) {
  const [riepilogo, setRiepilogo] = useState<VerificaRiepilogo | null>(null);
  const [elenco, setElenco] = useState<VerificaElenco | null>(null);
  const [operatori, setOperatori] = useState<VerificaOperatore[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token || !open) return;
    let active = true;
    setLoading(true);
    Promise.all([getVerificheRiepilogo(token, filtri), getVerificheElenco(token, filtri, page)])
      .then(([nextRiepilogo, nextElenco]) => {
        if (!active) return;
        setRiepilogo(nextRiepilogo);
        setElenco(nextElenco);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (active) setError(message(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filtri, open, page, revision, token]);

  useEffect(() => {
    if (!token || !open) return;
    let active = true;
    getVerificheOperatori(token)
      .then((items) => {
        if (active) setOperatori(items);
      })
      .catch(() => {
        // Elenco facoltativo: serve al filtro e al nome dell'operatore collegato.
      });
    return () => {
      active = false;
    };
  }, [open, token]);

  return { riepilogo, elenco, operatori, loading, error };
}
