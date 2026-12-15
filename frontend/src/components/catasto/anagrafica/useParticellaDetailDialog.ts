import { useCallback, useEffect, useMemo, useState } from "react";

import type {
  CatAnagraficaMatch,
  CatParticellaConsorzio,
  CatParticellaDetail,
  CatUtenzaIrrigua,
  GeoJSONFeature,
} from "@/types/catasto";
import { getUtenzaSubjectLabel, normalizeIdentifier } from "@/app/catasto/particelle/[id]/particella-detail-helpers";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import { searchAnagraficaSubjects } from "@/lib/api";
import {
  capacitasGetRptCertificatoLink,
  catastoGetParticella,
  catastoGetParticellaConsorzio,
  catastoGetParticellaGeojson,
  catastoGetParticellaUtenze,
  catastoSyncParticellaCapacitas,
} from "@/lib/api/catasto";

function formatRef(m: Pick<CatAnagraficaMatch, "foglio" | "particella" | "subalterno">): string {
  return `Fg.${m.foglio} Part.${m.particella}${m.subalterno ? ` Sub.${m.subalterno}` : ""}`;
}

export function extractLonLat(feature: GeoJSONFeature | null): { lon: number; lat: number } | null {
  if (!feature || !feature.properties) return null;
  const centroid = (feature.properties["centroid"] as unknown) ?? null;
  if (!centroid || typeof centroid !== "object") return null;
  if (!("type" in centroid) || !("coordinates" in centroid)) return null;
  const coords = (centroid as { coordinates?: unknown }).coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const lon = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  return { lon, lat };
}

export function resolveUtenzaCertContext(
  consorzio: CatParticellaConsorzio | null,
  utenza: CatUtenzaIrrigua,
): { com?: string; pvc?: string; fra?: string; ccs?: string } {
  if (!consorzio) return {};

  const candidates = consorzio.units
    .flatMap((unit) => unit.occupancies)
    .filter(
      (occupancy) =>
        occupancy.utenza_id === utenza.id && Boolean(occupancy.com) && Boolean(occupancy.pvc) && Boolean(occupancy.fra),
    )
    .sort((left, right) => {
      if (left.is_current !== right.is_current) return left.is_current ? -1 : 1;
      const leftValid = left.valid_from ?? "";
      const rightValid = right.valid_from ?? "";
      if (leftValid !== rightValid) return rightValid.localeCompare(leftValid);
      return (right.updated_at ?? "").localeCompare(left.updated_at ?? "");
    });

  const best = candidates[0];
  if (!best) return {};
  // Non-null: the filter above keeps only occupancies with truthy com, pvc and fra.
  return {
    com: best.com!,
    pvc: best.pvc!,
    fra: best.fra!,
    ccs: best.ccs ?? undefined,
  };
}

export function useParticellaDetailState(match: CatAnagraficaMatch | null) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [particella, setParticella] = useState<CatParticellaDetail | null>(null);
  const [consorzio, setConsorzio] = useState<CatParticellaConsorzio | null>(null);
  const [utenze, setUtenze] = useState<CatUtenzaIrrigua[]>([]);
  const [geojson, setGeojson] = useState<GeoJSONFeature | null>(null);
  const [capacitasLinkBusy, setCapacitasLinkBusy] = useState(false);
  const [capacitasLinkError, setCapacitasLinkError] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [subjectQuickView, setSubjectQuickView] = useState<{ id: string; label: string | null } | null>(null);
  const [subjectLookupBusyId, setSubjectLookupBusyId] = useState<string | null>(null);
  const [subjectLookupError, setSubjectLookupError] = useState<string | null>(null);
  const [copiedUtenzaId, setCopiedUtenzaId] = useState<string | null>(null);
  const [gisOpen, setGisOpen] = useState(false);

  const reference = useMemo(() => (match ? formatRef(match) : "Particella"), [match]);
  const centroid = useMemo(() => extractLonLat(geojson), [geojson]);

  return {
    busy,
    setBusy,
    error,
    setError,
    particella,
    setParticella,
    consorzio,
    setConsorzio,
    utenze,
    setUtenze,
    geojson,
    setGeojson,
    capacitasLinkBusy,
    setCapacitasLinkBusy,
    capacitasLinkError,
    setCapacitasLinkError,
    syncBusy,
    setSyncBusy,
    syncMessage,
    setSyncMessage,
    subjectQuickView,
    setSubjectQuickView,
    subjectLookupBusyId,
    setSubjectLookupBusyId,
    subjectLookupError,
    setSubjectLookupError,
    copiedUtenzaId,
    setCopiedUtenzaId,
    gisOpen,
    setGisOpen,
    reference,
    centroid,
  };
}

export type ParticellaDetailState = ReturnType<typeof useParticellaDetailState>;

export function useParticellaDetailEffects(
  {
    setBusy,
    setError,
    setParticella,
    setConsorzio,
    setUtenze,
    setGeojson,
    setSubjectQuickView,
    setSubjectLookupBusyId,
    setSubjectLookupError,
    setGisOpen,
  }: ParticellaDetailState,
  open: boolean,
  match: CatAnagraficaMatch | null,
  onClose: () => void,
) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    if (!open) {
      setSubjectQuickView(null);
      setSubjectLookupBusyId(null);
      setSubjectLookupError(null);
      setGisOpen(false);
    }
  }, [open, setSubjectQuickView, setSubjectLookupBusyId, setSubjectLookupError, setGisOpen]);

  useEffect(() => {
    if (!open || !match) return;
    const currentMatch = match;

    async function load(): Promise<void> {
      const token = getStoredAccessToken();
      if (!token) return;

      setBusy(true);
      setError(null);
      try {
        const [p, c, u, g] = await Promise.all([
          catastoGetParticella(token, currentMatch.particella_id),
          catastoGetParticellaConsorzio(token, currentMatch.particella_id),
          catastoGetParticellaUtenze(token, currentMatch.particella_id),
          catastoGetParticellaGeojson(token, currentMatch.particella_id),
        ]);
        setParticella(p);
        setConsorzio(c);
        setUtenze(u);
        setGeojson(g);
      } catch (e) {
        setParticella(null);
        setConsorzio(null);
        setUtenze([]);
        setGeojson(null);
        setError(errorMessageOr(e, "Errore caricamento dettagli particella"));
      } finally {
        setBusy(false);
      }
    }

    void load();
  }, [open, match, setBusy, setError, setParticella, setConsorzio, setUtenze, setGeojson]);
}

export function useCapacitasCertificatoOpener(
  {
    consorzio,
    setCapacitasLinkBusy,
    setCapacitasLinkError,
  }: ParticellaDetailState,
  match: CatAnagraficaMatch | null,
) {
  const openCapacitasCertificato = useCallback(
    async (utenza: CatUtenzaIrrigua): Promise<void> => {
      const token = getStoredAccessToken();
      const cco = utenza.cco?.trim();
      if (!token || !cco || !match) return;

      setCapacitasLinkBusy(true);
      setCapacitasLinkError(null);
      try {
        const context = resolveUtenzaCertContext(consorzio, utenza);
        const { url } = await capacitasGetRptCertificatoLink(token, cco, context);
        window.open(url, "_blank", "noopener,noreferrer");
      } catch (e) {
        setCapacitasLinkError(errorMessageOr(e, "Errore generazione link Capacitas"));
      } finally {
        setCapacitasLinkBusy(false);
      }
    },
    [consorzio, match, setCapacitasLinkBusy, setCapacitasLinkError],
  );

  return openCapacitasCertificato;
}

export function useUtenzaSubjectCallbacks({
  setSubjectQuickView,
  setSubjectLookupBusyId,
  setSubjectLookupError,
  setCopiedUtenzaId,
}: ParticellaDetailState) {
  const openSubjectQuickView = useCallback(async (utenza: CatUtenzaIrrigua): Promise<void> => {
    const label = getUtenzaSubjectLabel(utenza);
    if (utenza.subject_id) {
      setSubjectLookupError(null);
      setSubjectQuickView({ id: utenza.subject_id, label });
      return;
    }

    const token = getStoredAccessToken();
    const identifier = normalizeIdentifier(utenza.codice_fiscale);
    if (!token || !identifier) {
      setSubjectLookupError("Nessun soggetto GAIA collegato a questa utenza.");
      return;
    }

    setSubjectLookupBusyId(utenza.id);
    setSubjectLookupError(null);
    try {
      const result = await searchAnagraficaSubjects(token, identifier, 20);
      const matches = result.items.filter((item) => {
        const itemCf = normalizeIdentifier(item.codice_fiscale);
        const itemPiva = normalizeIdentifier(item.partita_iva);
        return itemCf === identifier || itemPiva === identifier;
      });
      if (matches.length === 1) {
        setSubjectQuickView({ id: matches[0].id, label: matches[0].display_name ?? label });
        return;
      }
      if (matches.length > 1) {
        setSubjectLookupError("Identificatore fiscale associato a più soggetti GAIA. Apri la scheda utenze per disambiguare.");
        return;
      }
      setSubjectLookupError("Nessun soggetto GAIA trovato per questo identificatore fiscale.");
    } catch (e) {
      setSubjectLookupError(errorMessageOr(e, "Errore apertura dettaglio soggetto"));
    } finally {
      setSubjectLookupBusyId(null);
    }
  }, [setSubjectQuickView, setSubjectLookupBusyId, setSubjectLookupError]);

  const copyUtenzaIdentifier = useCallback(async (utenza: CatUtenzaIrrigua): Promise<void> => {
    const identifier = normalizeIdentifier(utenza.codice_fiscale);

    try {
      // Non-null: the copy button renders only when normalizeIdentifier(codice_fiscale) is set.
      await navigator.clipboard.writeText(identifier!);
      setCopiedUtenzaId(utenza.id);
      window.setTimeout(() => {
        setCopiedUtenzaId((current) => (current === utenza.id ? null : current));
      }, 1800);
    } catch {
      setSubjectLookupError("Impossibile copiare il codice fiscale negli appunti.");
    }
  }, [setCopiedUtenzaId, setSubjectLookupError]);

  return {
    openSubjectQuickView,
    copyUtenzaIdentifier,
  };
}

export function createParticellaDetailActions(
  {
    setBusy,
    setError,
    setParticella,
    setConsorzio,
    setUtenze,
    setGeojson,
    setSyncBusy,
    setSyncMessage,
  }: ParticellaDetailState,
  match: CatAnagraficaMatch | null,
) {
  async function reloadCurrentParticella(): Promise<void> {
    // Non-null: only called by handleSyncParticella, whose button renders only when `match` is set.
    const token = getStoredAccessToken();
    if (!token) return;

    setBusy(true);
    setError(null);
    try {
      const [p, c, u, g] = await Promise.all([
        catastoGetParticella(token, match!.particella_id),
        catastoGetParticellaConsorzio(token, match!.particella_id),
        catastoGetParticellaUtenze(token, match!.particella_id),
        catastoGetParticellaGeojson(token, match!.particella_id),
      ]);
      setParticella(p);
      setConsorzio(c);
      setUtenze(u);
      setGeojson(g);
    } catch (e) {
      setError(errorMessageOr(e, "Errore caricamento dettagli particella"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncParticella(): Promise<void> {
    // Non-null: the sync button renders only when `match` is set (early return below).
    const token = getStoredAccessToken();
    if (!token) return;

    setSyncBusy(true);
    setSyncMessage(null);
    setError(null);
    try {
      const response = await catastoSyncParticellaCapacitas(token, match!.particella_id);
      setParticella(response.particella);
      setSyncMessage(response.message);
      await reloadCurrentParticella();
    } catch (e) {
      setError(errorMessageOr(e, "Errore sync particella Capacitas"));
    } finally {
      setSyncBusy(false);
    }
  }

  return {
    handleSyncParticella,
  };
}
