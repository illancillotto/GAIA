/**
 * Stati, colori e testi della verifica territoriale.
 *
 * Lo stato è un'informazione di lavoro dell'ufficio: non dice nulla sulla situazione
 * tributaria della particella. Ogni stato ha colore, simbolo e spessore del bordo
 * diversi, così resta riconoscibile anche senza distinguere i colori.
 */
import type { GisMapOverlayLayer } from "@/types/gis";
import type {
  VerificaCertezza,
  VerificaEsitoAnno,
  VerificaLayerData,
  VerificaMotivazione,
  VerificaStatoKey,
} from "@/types/verifiche";

export interface StatoStyle {
  label: string;
  descrizione: string;
  icon: string;
  color: string;
  outlineWidth: number;
  centroid: boolean;
}

export const STATI: VerificaStatoKey[] = [
  "da_verificare",
  "in_lavorazione",
  "attesa_documenti",
  "verificata",
  "non_verificabile",
];

export const STATO_STYLES: Record<VerificaStatoKey, StatoStyle> = {
  da_verificare: {
    label: "Da verificare",
    descrizione: "Nessun controllo registrato",
    icon: "error",
    color: "#dc2626",
    outlineWidth: 3,
    centroid: true,
  },
  in_lavorazione: {
    label: "In lavorazione",
    descrizione: "Controllo iniziato",
    icon: "pending",
    color: "#f59e0b",
    outlineWidth: 2.5,
    centroid: false,
  },
  attesa_documenti: {
    label: "In attesa di documenti",
    descrizione: "Serve un documento o un approfondimento",
    icon: "description",
    color: "#2563eb",
    outlineWidth: 2,
    centroid: true,
  },
  verificata: {
    label: "Verificata",
    descrizione: "Controllo concluso",
    icon: "check_circle",
    color: "#16a34a",
    outlineWidth: 1.5,
    centroid: false,
  },
  non_verificabile: {
    label: "Non verificabile",
    descrizione: "Dati insufficienti per concludere",
    icon: "help",
    color: "#6b7280",
    outlineWidth: 1,
    centroid: false,
  },
};

export const MOTIVAZIONI: Array<{ value: VerificaMotivazione; label: string }> = [
  { value: "non_rilevata_ruolo", label: "Particella non trovata nel ruolo" },
  { value: "intestatario_da_verificare", label: "Intestatario da verificare" },
  { value: "possibile_errore_catastale", label: "Possibile errore nei dati catastali" },
  { value: "possibile_mancato_assoggettamento", label: "Possibile particella non iscritta a ruolo" },
  { value: "verifica_avviso", label: "Controllo di un avviso" },
  { value: "verifica_pagamento", label: "Controllo di un pagamento" },
  { value: "necessaria_visura", label: "Serve una visura" },
  { value: "altra_anomalia", label: "Altra anomalia" },
];

export const ESITO_ANNO: Record<VerificaEsitoAnno, { label: string; icon: string; tone: string }> = {
  presente: { label: "Presente nel ruolo", icon: "check", tone: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  assente_attestata: {
    label: "Assente (annualità attestata completa)",
    icon: "remove",
    tone: "bg-orange-50 text-orange-800 border-orange-200",
  },
  non_verificabile: {
    label: "Non trovata: assenza non provata",
    icon: "help",
    tone: "bg-slate-50 text-slate-700 border-slate-200",
  },
  non_disponibile: {
    label: "Ruolo non disponibile in GAIA",
    icon: "block",
    tone: "bg-slate-100 text-slate-500 border-slate-200",
  },
  ambiguo: { label: "Abbinamento incerto", icon: "warning", tone: "bg-amber-50 text-amber-800 border-amber-200" },
};

export const CERTEZZA_ACCORPAMENTO: Record<VerificaCertezza, { label: string; icon: string }> = {
  visura: { label: "Confermato da visura", icon: "verified" },
  probabile: { label: "Probabile, visura da richiedere", icon: "help" },
};

export const COLORI_STORAGE_KEY = "gaia.catasto.verifica.colori";
export const VERIFICA_LAYER_PREFIX = "verifica-territoriale-";

export type StatoColors = Record<VerificaStatoKey, string>;

export function defaultColors(): StatoColors {
  return Object.fromEntries(STATI.map((stato) => [stato, STATO_STYLES[stato].color])) as StatoColors;
}

const HEX = /^#[0-9a-f]{6}$/i;

/** Colori personalizzati dell'utente: valori non validi tornano al colore predefinito. */
export function readColors(): StatoColors {
  const colors = defaultColors();
  try {
    const stored = JSON.parse(window.localStorage.getItem(COLORI_STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    for (const stato of STATI) {
      const value = stored[stato];
      if (typeof value === "string" && HEX.test(value)) colors[stato] = value;
    }
  } catch {
    // Archivio del browser non disponibile: restano i colori predefiniti.
  }
  return colors;
}

export function writeColors(colors: StatoColors): void {
  try {
    window.localStorage.setItem(COLORI_STORAGE_KEY, JSON.stringify(colors));
  } catch {
    // Preferenza solo locale: se non si può salvare resta valida per la sessione.
  }
}

/** Un layer per stato, sopra le particelle: il clic apre la stessa scheda della mappa. */
export function buildVerificaOverlayLayers(data: VerificaLayerData | null, colors: StatoColors): GisMapOverlayLayer[] {
  if (!data) return [];
  return STATI.flatMap((stato): GisMapOverlayLayer[] => {
    const style = STATO_STYLES[stato];
    const features = data.features.filter((feature) => feature.properties.stato === stato);
    if (!features.length) return [];
    return [{
      layer_key: `${VERIFICA_LAYER_PREFIX}${stato}`,
      name: `Verifica: ${style.label}`,
      color: colors[stato],
      outlineColor: colors[stato],
      outlineWidth: style.outlineWidth,
      outlineOpacity: 0.95,
      opacity: 0.35,
      showCentroids: style.centroid,
      featureClickMode: "particella",
      visible: true,
      geojson: { type: "FeatureCollection", features },
    }];
  });
}

export function formatRiferimento(ref: {
  comune: string | null;
  sezione: string | null;
  foglio: string;
  particella: string;
  subalterno: string | null;
}): string {
  const sezione = ref.sezione ? ` Sez.${ref.sezione}` : "";
  const sub = ref.subalterno ? ` Sub.${ref.subalterno}` : "";
  return `${ref.comune ?? "Comune n.d."}${sezione} · Fg.${ref.foglio} Part.${ref.particella}${sub}`;
}

export function formatMq(value: number): string {
  return `${Math.round(value).toLocaleString("it-IT")} m²`;
}

export function formatEuro(value: number | null): string {
  return value == null ? "dato mancante" : value.toLocaleString("it-IT", { style: "currency", currency: "EUR" });
}
