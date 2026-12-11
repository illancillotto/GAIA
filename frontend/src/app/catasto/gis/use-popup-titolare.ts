import { useEffect, useMemo, useState } from "react";

import { catastoGisGetPopupTitolare } from "@/lib/api/catasto-gis-popup";
import { isParcelPreview } from "./parcel-popup-presentation";
import type { ParticellaPopupData, ParticellaPopupTitolare } from "@/types/gis";

export type PopupTitolareStatus = "idle" | "loading" | "failed";

type TitolareLookup = {
  particella: ParticellaPopupData;
  titolare: ParticellaPopupTitolare | null;
  failed: boolean;
};

/** Completa il popup con il titolare, che può arrivare da Capacitas dopo gli altri dati. */
export function usePopupTitolare(token: string | null, particella: ParticellaPopupData | null) {
  const [lookup, setLookup] = useState<TitolareLookup | null>(null);
  const needsLookup = Boolean(token && particella && !particella.titolare && !isParcelPreview(particella));

  useEffect(() => {
    if (!needsLookup) return;
    let active = true;
    const current = particella!;
    catastoGisGetPopupTitolare(token!, current.id)
      .then((titolare) => ({ particella: current, titolare, failed: false }))
      .catch(() => ({ particella: current, titolare: null, failed: true }))
      .then((outcome) => {
        if (active) setLookup(outcome);
      });
    return () => {
      active = false;
    };
  }, [needsLookup, particella, token]);

  return useMemo(() => {
    const outcome = needsLookup && lookup?.particella === particella ? lookup : null;
    let status: PopupTitolareStatus = "idle";
    if (needsLookup && !outcome) status = "loading";
    if (outcome?.failed) status = "failed";
    if (!particella || !outcome?.titolare) return { particella, status };
    return {
      particella: {
        ...particella,
        titolare: outcome.titolare,
        missing_fields: particella.missing_fields.filter((field) => field !== "titolare"),
      },
      status,
    };
  }, [lookup, needsLookup, particella]);
}
