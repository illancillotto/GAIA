import { describe, expect, test } from "vitest";

import { getDui2026PopupHeader, getWhiteCompanyPopupFields } from "@/app/catasto/gis/overlay-popup-presentation";
import type { Dui2026DomandaDetailResponse } from "@/types/gis";

describe("overlay popup presentation", () => {
  test("derives the DUI 2026 header from detail, feature properties or defaults", () => {
    expect(getDui2026PopupHeader(null, null)).toEqual({ domanda: null, color: "#0F766E", label: "Domanda irrigua", hasRuolo: false });
    expect(getDui2026PopupHeader(
      { layer_key: "dui-2026-live", properties: { domanda_irrigua: "DUI-9", __overlayColor: "#123456", intestatario: "Fonte GIS", in_ruolo_2025: true } },
      null,
    )).toEqual({ domanda: "DUI-9", color: "#123456", label: "Fonte GIS", hasRuolo: true });
    expect(getDui2026PopupHeader(
      { layer_key: "dui-2026-live", properties: { domanda_irrigua: 42, intestatario: 7, in_ruolo_2025: true } },
      { domanda_irrigua: "DUI-1", intestatario: "Azienda", in_ruolo_2025: false } as Dui2026DomandaDetailResponse,
    )).toEqual({ domanda: "DUI-1", color: "#0F766E", label: "Azienda", hasRuolo: false });
    expect(getDui2026PopupHeader(
      { layer_key: "dui-2026-live", properties: { domanda_irrigua: "DUI-5", intestatario: "Fonte GIS", in_ruolo_2025: true } },
      { domanda_irrigua: null, intestatario: null, in_ruolo_2025: null } as unknown as Dui2026DomandaDetailResponse,
    )).toEqual({ domanda: "DUI-5", color: "#0F766E", label: "Fonte GIS", hasRuolo: true });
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
