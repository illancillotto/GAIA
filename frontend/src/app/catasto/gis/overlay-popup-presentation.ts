import type { Dui2026DomandaDetailResponse, GisOverlayFeatureClick } from "@/types/gis";

interface OverlayPopupBadge {
  readonly className: string;
  readonly label: string;
}

const DUI2026_IN_RUOLO_BADGE: OverlayPopupBadge = { className: "bg-emerald-100 text-emerald-700", label: "In ruolo 2025" };
const DUI2026_NOT_IN_RUOLO_BADGE: OverlayPopupBadge = { className: "bg-amber-100 text-amber-700", label: "Non in ruolo 2025" };

/** DUI popup header badge for the resolved `in_ruolo_2025` state (same pattern as `selectParcelRoleBadge`). */
export function selectDui2026RuoloBadge(hasRuolo: boolean): OverlayPopupBadge {
  return hasRuolo ? DUI2026_IN_RUOLO_BADGE : DUI2026_NOT_IN_RUOLO_BADGE;
}

const DELIVERY_POINT_WITH_METER_BADGE: OverlayPopupBadge = { className: "bg-emerald-100 text-emerald-700", label: "Con contatore" };
const DELIVERY_POINT_WITHOUT_METER_BADGE: OverlayPopupBadge = { className: "bg-amber-100 text-amber-700", label: "Senza contatore" };

/** Delivery point popup header badge for the `has_meter` flag (same pattern as `selectDui2026RuoloBadge`). */
export function selectDeliveryPointMeterBadge(hasMeter: boolean): OverlayPopupBadge {
  return hasMeter ? DELIVERY_POINT_WITH_METER_BADGE : DELIVERY_POINT_WITHOUT_METER_BADGE;
}

const OVERLAY_LAYER_SAVED_BADGE: OverlayPopupBadge = { className: "bg-emerald-50 text-emerald-700", label: "Salvato" };
const OVERLAY_LAYER_DRAFT_BADGE: OverlayPopupBadge = { className: "bg-amber-50 text-amber-700", label: "Bozza" };

/** Workspace overlay layer card badge for the `isPersisted` flag (same pattern as `selectDeliveryPointMeterBadge`). */
export function selectOverlayLayerPersistenceBadge(isPersisted: boolean): OverlayPopupBadge {
  return isPersisted ? OVERLAY_LAYER_SAVED_BADGE : OVERLAY_LAYER_DRAFT_BADGE;
}

interface OverlayLayerFillToggleClasses {
  readonly buttonClassName: string;
  readonly dotClassName: string;
}

const OVERLAY_LAYER_FILL_ON: OverlayLayerFillToggleClasses = { buttonClassName: "border-emerald-200 bg-emerald-50 text-emerald-700", dotClassName: "bg-emerald-400" };
const OVERLAY_LAYER_FILL_OFF: OverlayLayerFillToggleClasses = {
  buttonClassName: "border-gray-200 bg-white text-gray-500 hover:border-emerald-100 hover:text-emerald-700",
  dotClassName: "bg-gray-300",
};

/** Workspace overlay layer card fill toggle; an unset `showFill` (imported layers) renders as filled. */
export function selectOverlayLayerFillToggle(showFill: boolean | undefined): OverlayLayerFillToggleClasses {
  return (showFill ?? true) ? OVERLAY_LAYER_FILL_ON : OVERLAY_LAYER_FILL_OFF;
}

export function getDui2026PopupHeader(
  feature: GisOverlayFeatureClick | null,
  detail: Dui2026DomandaDetailResponse | null,
): { domanda: string | null; color: string; label: string; ruoloBadge: OverlayPopupBadge } {
  const domanda = detail?.domanda_irrigua
    ?? (typeof feature?.properties.domanda_irrigua === "string" ? feature.properties.domanda_irrigua : null);
  const color = typeof feature?.properties.__overlayColor === "string"
    ? feature.properties.__overlayColor
    : "#0F766E";
  const label = detail?.intestatario
    ?? (typeof feature?.properties.intestatario === "string" ? feature.properties.intestatario : null)
    ?? "Domanda irrigua";
  const hasRuolo = detail?.in_ruolo_2025 ?? (feature?.properties.in_ruolo_2025 === true);
  return { domanda, color, label, ruoloBadge: selectDui2026RuoloBadge(hasRuolo) };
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
