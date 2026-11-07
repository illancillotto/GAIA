// Filter and tab definitions shared by MeterReadingsTable, its state hooks and its sections.
export const QUICK_FILTERS = [
  { id: "all", label: "Tutte", description: "Registro completo" },
  { id: "warnings", label: "Con warning", description: "Da verificare" },
  { id: "interventi", label: "Interventi aperti", description: "Azioni operative" },
  { id: "excel", label: "Solo Excel", description: "Origine import" },
  { id: "mobile", label: "Solo mobile", description: "Arrivate da GaTe Mobile" },
] as const;

export type QuickFilterId = (typeof QUICK_FILTERS)[number]["id"];

export const OPERATIONAL_FILTERS = [
  { id: "all", label: "Tutte" },
  { id: "unlinked", label: "Non collegati" },
  { id: "activities", label: "Attività operatore" },
  { id: "dismissed", label: "Punti dismessi" },
  { id: "lowBattery", label: "Batterie basse" },
] as const;

export type OperationalFilterId = (typeof OPERATIONAL_FILTERS)[number]["id"];

export const VALIDATION_FILTERS = [
  { id: "all", label: "Tutte" },
  { id: "valid", label: "Valide" },
  { id: "warning", label: "Warning" },
  { id: "error", label: "Errori" },
] as const;

export type ValidationFilterId = (typeof VALIDATION_FILTERS)[number]["id"];

export const RECORD_TABS = [
  { id: "meter", label: "Letture contatore", description: "Solo letture reali di contatore" },
  { id: "other", label: "Attivita e censimenti", description: "Attivita operatore, punti dismessi e altro censimento" },
] as const;

export type RecordTabId = (typeof RECORD_TABS)[number]["id"];
