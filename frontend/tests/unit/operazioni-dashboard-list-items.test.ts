import { describe, expect, test } from "vitest";

import {
  activityListItem,
  caseListItem,
  reportListItem,
  vehicleListItem,
} from "@/lib/operazioni-dashboard-list-items";

const DATE_ISO = "2026-03-05T10:00:00Z";
const DATE_IT = new Date(DATE_ISO).toLocaleDateString("it-IT");
const LONG_TEXT = `  Note   lunghe ${"x".repeat(80)} `;
const LONG_TEXT_TRUNCATED = `Note lunghe ${"x".repeat(51)}…`;
// Exactly 64 characters after whitespace normalization: kept as is, no ellipsis.
const EDGE_TEXT = `a  ${"b".repeat(62)}`;
const EDGE_TEXT_NORMALIZED = `a ${"b".repeat(62)}`;
const FALLBACK_TONE = "bg-gray-100 text-gray-600";

describe("vehicleListItem", () => {
  test("full record: code, plate, truncated notes, known status", () => {
    expect(
      vehicleListItem({
        id: "veh-1",
        name: "Iveco Daily",
        code: "MZ-01",
        plate_number: "AB123CD",
        notes: LONG_TEXT,
        current_status: "available",
      }),
    ).toEqual({
      key: "veh-1",
      title: "Iveco Daily",
      meta: `MZ-01 · AB123CD · ${LONG_TEXT_TRUNCATED}`,
      status: "Disponibile",
      statusTone: "bg-emerald-50 text-emerald-700",
      modal: {
        href: "/operazioni/mezzi/veh-1",
        title: "Iveco Daily",
        description: "Scheda veicolo · MZ-01 · AB123CD",
      },
    });
  });

  test("sparse record: non-string notes, unknown status, description falls back to the id", () => {
    expect(vehicleListItem({ id: 2, name: "Fiat Panda", notes: 42, current_status: "retired" })).toEqual({
      key: "2",
      title: "Fiat Panda",
      meta: "",
      status: "retired",
      statusTone: FALLBACK_TONE,
      modal: { href: "/operazioni/mezzi/2", title: "Fiat Panda", description: "Scheda veicolo · 2" },
    });
  });

  test("notes at the length limit are normalized but not truncated; missing fields stringify", () => {
    const item = vehicleListItem({ id: "veh-3", code: "MZ-03", notes: EDGE_TEXT });
    expect(item.meta).toBe(`MZ-03 · ${EDGE_TEXT_NORMALIZED}`);
    expect(item.title).toBe("undefined");
    expect(item.status).toBe("undefined");
    expect(item.statusTone).toBe(FALLBACK_TONE);
    expect(item.modal.description).toBe("Scheda veicolo · MZ-03");
  });
});

describe("activityListItem", () => {
  test("full record: catalog name, operator, date, note, known status", () => {
    expect(
      activityListItem({
        id: "act-1",
        catalog_name: "Sfalcio argini",
        operator_user_id: 7,
        started_at: DATE_ISO,
        text_note: "Nota attività",
        status: "in_progress",
      }),
    ).toEqual({
      key: "act-1",
      title: "Sfalcio argini",
      meta: `Operatore ID 7 · ${DATE_IT} · Nota attività`,
      status: "In corso",
      statusTone: "bg-sky-50 text-sky-700",
      modal: {
        href: "/operazioni/attivita/act-1",
        title: "Sfalcio argini",
        description: "Dettaglio attività operatore in modale.",
      },
    });
  });

  test("sparse record: id-based title, invalid date, no operator, unknown status", () => {
    expect(activityListItem({ id: "abcdef1234567890", started_at: "not-a-date", status: "archived" })).toEqual({
      key: "abcdef1234567890",
      title: "Attività abcdef12…",
      meta: "Operatore ID —",
      status: "archived",
      statusTone: FALLBACK_TONE,
      modal: {
        href: "/operazioni/attivita/abcdef1234567890",
        title: "Attività abcdef12…",
        description: "Dettaglio attività operatore in modale.",
      },
    });
  });

  test("non-string date is ignored", () => {
    const item = activityListItem({ id: "act-3", catalog_name: "Irrigazione", operator_user_id: 9, started_at: 12345, status: "approved" });
    expect(item.meta).toBe("Operatore ID 9");
    expect(item.status).toBe("Approvata");
    expect(item.statusTone).toBe("bg-emerald-50 text-emerald-700");
  });
});

describe("reportListItem", () => {
  test("full record with linked case", () => {
    expect(
      reportListItem({
        id: "rep-1",
        title: "Perdita condotta",
        report_number: "SEG-001",
        created_at: DATE_ISO,
        description: "Perdita in via Roma",
        internal_case_id: "case-1",
      }),
    ).toEqual({
      key: "rep-1",
      title: "Perdita condotta",
      meta: `SEG-001 · ${DATE_IT} · Perdita in via Roma`,
      status: "Con pratica",
      statusTone: "bg-emerald-50 text-emerald-700",
      modal: {
        href: "/operazioni/segnalazioni/rep-1",
        title: "Perdita condotta",
        description: "Segnalazione SEG-001",
      },
    });
  });

  test("bare record: row and modal use different title fallbacks", () => {
    expect(reportListItem({ id: "rep-2" })).toEqual({
      key: "rep-2",
      title: "Senza titolo",
      meta: "",
      status: "Senza pratica",
      statusTone: "bg-amber-50 text-amber-700",
      modal: {
        href: "/operazioni/segnalazioni/rep-2",
        title: "Segnalazione",
        description: "Dettaglio segnalazione in modale.",
      },
    });
  });
});

describe("caseListItem", () => {
  test("full record with known status", () => {
    expect(
      caseListItem({
        id: "case-1",
        title: "Riparazione pompa",
        case_number: "PR-001",
        created_at: DATE_ISO,
        description: "Intervento urgente",
        status: "resolved",
      }),
    ).toEqual({
      key: "case-1",
      title: "Riparazione pompa",
      meta: `PR-001 · ${DATE_IT} · Intervento urgente`,
      status: "Risolto",
      statusTone: "bg-emerald-50 text-emerald-700",
      modal: {
        href: "/operazioni/pratiche/case-1",
        title: "Riparazione pompa",
        description: "Pratica PR-001",
      },
    });
  });

  test("bare record: unknown status and title fallbacks", () => {
    expect(caseListItem({ id: "case-2", status: "weird" })).toEqual({
      key: "case-2",
      title: "Senza titolo",
      meta: "",
      status: "weird",
      statusTone: FALLBACK_TONE,
      modal: {
        href: "/operazioni/pratiche/case-2",
        title: "Pratica",
        description: "Dettaglio pratica in modale.",
      },
    });
  });
});
