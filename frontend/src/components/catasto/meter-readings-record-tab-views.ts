// Copy and operational filters that differ between the two record tabs of MeterReadingsTable.
export const RECORD_TAB_VIEWS = {
  meter: {
    title: "Registro letture contatori",
    description: "Vista dedicata alle letture vere, con consumo, matricola e anomalie del contatore.",
    lastColumnTitle: "Lettura",
    operationalFilterIds: ["all", "unlinked", "lowBattery"],
    totalLabel: "Letture in vista",
    linkLabel: "Soggetti collegati",
    linkSub: "Link anagrafico presente",
    linkVariant: "success",
    volumeLabel: "Letture / Batterie basse",
    volumeSub: "Volume operativo pagina corrente",
  },
  other: {
    title: "Registro attivita e censimenti",
    description:
      "Vista dedicata a predisposizioni, diramatori, punti dismessi e altre righe non assimilabili a una lettura contatore.",
    lastColumnTitle: "Contesto operativo",
    operationalFilterIds: ["all", "unlinked", "activities", "dismissed"],
    totalLabel: "Righe operative",
    linkLabel: "Non collegati",
    linkSub: "Da classificare o agganciare",
    linkVariant: "warning",
    volumeLabel: "Attivita / Dismessi",
    volumeSub: "Ripartizione pagina corrente",
  },
} as const;
