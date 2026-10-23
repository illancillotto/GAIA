import { describe, expect, test } from "vitest";

import { getDui2026PopupField, getDui2026PopupHeader, getWhiteCompanyPopupFields, selectDeliveryPointMeterBadge, selectDui2026RuoloBadge, selectOverlayLayerFillToggle, selectOverlayLayerPersistenceBadge } from "@/app/catasto/gis/overlay-popup-presentation";
import type { Dui2026DomandaDetailResponse } from "@/types/gis";

describe("overlay popup presentation", () => {
  test("derives the DUI 2026 header from detail, feature properties or defaults", () => {
    expect(getDui2026PopupHeader(null, null)).toEqual({ domanda: null, color: "#0F766E", label: "Domanda irrigua", ruoloBadge: { className: "bg-amber-100 text-amber-700", label: "Non in ruolo 2025" } });
    expect(getDui2026PopupHeader(
      { layer_key: "dui-2026-live", properties: { domanda_irrigua: "DUI-9", __overlayColor: "#123456", intestatario: "Fonte GIS", in_ruolo_2025: true } },
      null,
    )).toEqual({ domanda: "DUI-9", color: "#123456", label: "Fonte GIS", ruoloBadge: { className: "bg-emerald-100 text-emerald-700", label: "In ruolo 2025" } });
    expect(getDui2026PopupHeader(
      { layer_key: "dui-2026-live", properties: { domanda_irrigua: 42, intestatario: 7, in_ruolo_2025: true } },
      { domanda_irrigua: "DUI-1", intestatario: "Azienda", in_ruolo_2025: false } as Dui2026DomandaDetailResponse,
    )).toEqual({ domanda: "DUI-1", color: "#0F766E", label: "Azienda", ruoloBadge: { className: "bg-amber-100 text-amber-700", label: "Non in ruolo 2025" } });
    expect(getDui2026PopupHeader(
      { layer_key: "dui-2026-live", properties: { domanda_irrigua: "DUI-5", intestatario: "Fonte GIS", in_ruolo_2025: true } },
      { domanda_irrigua: null, intestatario: null, in_ruolo_2025: null } as unknown as Dui2026DomandaDetailResponse,
    )).toEqual({ domanda: "DUI-5", color: "#0F766E", label: "Fonte GIS", ruoloBadge: { className: "bg-emerald-100 text-emerald-700", label: "In ruolo 2025" } });
  });

  test("selects the DUI ruolo badge colors and label from the resolved in_ruolo_2025 state", () => {
    expect(selectDui2026RuoloBadge(true)).toEqual({ className: "bg-emerald-100 text-emerald-700", label: "In ruolo 2025" });
    expect(selectDui2026RuoloBadge(false)).toEqual({ className: "bg-amber-100 text-amber-700", label: "Non in ruolo 2025" });
    expect(getDui2026PopupHeader(null, null).ruoloBadge).toBe(selectDui2026RuoloBadge(false));
  });

  test("selects the delivery point meter badge colors and label from has_meter", () => {
    expect(selectDeliveryPointMeterBadge(true)).toEqual({ className: "bg-emerald-100 text-emerald-700", label: "Con contatore" });
    expect(selectDeliveryPointMeterBadge(false)).toEqual({ className: "bg-amber-100 text-amber-700", label: "Senza contatore" });
    expect(selectDeliveryPointMeterBadge(true)).toBe(selectDeliveryPointMeterBadge(true));
  });

  test("selects the workspace overlay layer persistence badge", () => {
    expect(selectOverlayLayerPersistenceBadge(true)).toEqual({ className: "bg-emerald-50 text-emerald-700", label: "Salvato" });
    expect(selectOverlayLayerPersistenceBadge(false)).toEqual({ className: "bg-amber-50 text-amber-700", label: "Bozza" });
    expect(selectOverlayLayerPersistenceBadge(false)).toBe(selectOverlayLayerPersistenceBadge(false));
  });

  test("renders an unset workspace layer fill as on and only an explicit false as off", () => {
    const on = { buttonClassName: "border-emerald-200 bg-emerald-50 text-emerald-700", dotClassName: "bg-emerald-400" };
    expect(selectOverlayLayerFillToggle(undefined)).toEqual(on);
    expect(selectOverlayLayerFillToggle(true)).toBe(selectOverlayLayerFillToggle(undefined));
    expect(selectOverlayLayerFillToggle(false)).toEqual({
      buttonClassName: "border-gray-200 bg-white text-gray-500 hover:border-emerald-100 hover:text-emerald-700",
      dotClassName: "bg-gray-300",
    });
  });

  test("resolves DUI popup fields from detail, stringified feature properties or a dash", () => {
    const feature = { layer_key: "dui-2026-live", properties: { coltura: "Fc", contatore: 0, telerilev: false, codice_fiscale: null, data_domanda: "Fd" } };
    const detail = { coltura: "", contatore: null, telerilev: undefined, tipo_domanda: "Td" } as unknown as Dui2026DomandaDetailResponse;
    expect(getDui2026PopupField(feature, detail, "coltura")).toBe("");
    expect(getDui2026PopupField(feature, detail, "contatore")).toBe("0");
    expect(getDui2026PopupField(feature, detail, "telerilev")).toBe("false");
    expect(getDui2026PopupField(feature, detail, "codice_fiscale")).toBe("-");
    expect(getDui2026PopupField(feature, detail, "tipo_domanda")).toBe("Td");
    expect(getDui2026PopupField(feature, null, "data_domanda")).toBe("Fd");
    expect(getDui2026PopupField(feature, null, "tipo_domanda")).toBe("-");
  });

  test("derives trimmed WhiteCompany fields with fallbacks", () => {
    expect(getWhiteCompanyPopupFields(null)).toEqual({
      reportId: null, title: "Segnalazione WhiteCompany", number: null, tipologia: "Tipologia ND", operatore: "Operatore ND",
      status: "open", createdAt: null, description: null, assigned: null, area: null,
    });
    expect(getWhiteCompanyPopupFields({ id: " w-1 ", title: "  ", external_code: 42, status: "closed", area_code: "", description: "D" })).toEqual({
      reportId: "w-1", title: "Segnalazione WhiteCompany", number: "42", tipologia: "Tipologia ND", operatore: "Operatore ND",
      status: "closed", createdAt: null, description: "D", assigned: null, area: null,
    });
  });
});
