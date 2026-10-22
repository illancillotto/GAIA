import type { Dui2026DomandaDetailResponse, GisOverlayFeatureClick } from "@/types/gis";

export function getDui2026PopupHeader(
  feature: GisOverlayFeatureClick | null,
  detail: Dui2026DomandaDetailResponse | null,
): { domanda: string | null; color: string; label: string; hasRuolo: boolean } {
  const domanda = detail?.domanda_irrigua
    ?? (typeof feature?.properties.domanda_irrigua === "string" ? feature.properties.domanda_irrigua : null);
  const color = typeof feature?.properties.__overlayColor === "string"
    ? feature.properties.__overlayColor
    : "#0F766E";
  const label = detail?.intestatario
    ?? (typeof feature?.properties.intestatario === "string" ? feature.properties.intestatario : null)
    ?? "Domanda irrigua";
  const hasRuolo = detail?.in_ruolo_2025 ?? (feature?.properties.in_ruolo_2025 === true);
  return { domanda, color, label, hasRuolo };
}

type Dui2026PopupFieldKey = "coltura" | "contatore" | "telerilev" | "codice_fiscale" | "tipo_domanda" | "data_domanda";

/** DUI popup text field: the loaded detail wins unless nullish, then the stringified feature property, then "-". */
export function getDui2026PopupField(
  feature: GisOverlayFeatureClick,
  detail: Dui2026DomandaDetailResponse | null,
  key: Dui2026PopupFieldKey,
): string {
  return detail?.[key] ?? String(feature.properties[key] ?? "-");
}

function overlayPropertyText(properties: Record<string, unknown> | null | undefined, key: string): string | null {
  const value = properties?.[key];
  if (value == null) return null;
  const text = String(value).trim();
  return text ? text : null;
}

export function getWhiteCompanyPopupFields(properties: Record<string, unknown> | null): {
  reportId: string | null;
  title: string;
  number: string | null;
  tipologia: string;
  operatore: string;
  status: string;
  createdAt: string | null;
  description: string | null;
  assigned: string | null;
  area: string | null;
} {
  return {
    reportId: overlayPropertyText(properties, "id"),
    title: overlayPropertyText(properties, "title") ?? "Segnalazione WhiteCompany",
    number: overlayPropertyText(properties, "report_number") ?? overlayPropertyText(properties, "external_code"),
    tipologia: overlayPropertyText(properties, "tipologia") ?? "Tipologia ND",
    operatore: overlayPropertyText(properties, "operatore") ?? "Operatore ND",
    status: overlayPropertyText(properties, "status") ?? "open",
    createdAt: overlayPropertyText(properties, "created_at"),
    description: overlayPropertyText(properties, "description"),
    assigned: overlayPropertyText(properties, "assigned_responsibles"),
    area: overlayPropertyText(properties, "area_code"),
  };
}
