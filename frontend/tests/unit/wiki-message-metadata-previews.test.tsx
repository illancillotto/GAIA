import { render } from "@testing-library/react";

import { EvidenceBadge, EvidencePayloadPreview, ModeBadge, ToolCallBadge } from "@/features/wiki/message-metadata";
import type { WikiEvidence } from "@/features/wiki/types";

const PREVIEW_CLASS = "mt-2 space-y-2 rounded-lg bg-white/60 p-2 text-[11px]";
const PILL_CLASS = "rounded-full border border-black/10 px-2 py-0.5 font-medium";

function renderPreview(payloadKind: string, payload: WikiEvidence["payload"]) {
  const { container } = render(
    <EvidencePayloadPreview
      evidence={{ type: "live_data", label: "Preview", source_key: "preview.key", payload_kind: payloadKind, payload }}
    />,
  );
  return container;
}

function previewRoot(container: HTMLElement): HTMLElement {
  expect(container.children).toHaveLength(1);
  const root = container.firstElementChild as HTMLElement;
  expect(root.tagName).toBe("DIV");
  expect(root.className).toBe(PREVIEW_CLASS);
  return root;
}

function pillRow(root: HTMLElement): HTMLElement {
  const row = root.children[0] as HTMLElement;
  expect(row.tagName).toBe("DIV");
  expect(row.className).toBe("flex flex-wrap gap-1");
  return row;
}

function pillNodes(row: HTMLElement): string[][] {
  return Array.from(row.children).map((pill) => {
    expect(pill.tagName).toBe("SPAN");
    expect(pill.className).toBe(PILL_CLASS);
    return Array.from(pill.childNodes).map((node) => {
      expect(node.nodeType).toBe(Node.TEXT_NODE);
      return node.textContent ?? "";
    });
  });
}

function lineTexts(section: Element): string[] {
  expect(section.tagName).toBe("DIV");
  expect(section.className).toBe("space-y-1");
  return Array.from(section.children).map((line) => {
    expect(line.tagName).toBe("P");
    expect(line.className).toBe("truncate");
    return line.textContent ?? "";
  });
}

describe("Wiki operational payload preview", () => {
  test.each([
    "operazioni_storage_status",
    "operazioni_mobile_sync_status",
    "operazioni_autodoc_sync_status",
    "operazioni_dashboard_summary",
    "operazioni_pending_approvals",
  ])("renders every pill, alert and workset line in order for %s", (payloadKind) => {
    const container = renderPreview(payloadKind, {
      metric: { percentage_used: 12.345 },
      percentage_used: 99,
      active_alert_count: 0,
      highest_level: "critical",
      operators_count: 5,
      catalogs_count: 6,
      worksets_count: 1234,
      status: "running",
      records_synced: 8,
      records_errors: 0,
      count: 7,
      vehicles: { total: 12345 },
      activities: { in_progress: 4.5 },
      cases: { open: 3 },
      alerts: [
        { level: "warning", threshold: 80 },
        { threshold: 90.125 },
        { level: "critical" },
        { level: "ignored", threshold: 99 },
      ],
      workset_type_counts: { irrigazione: 15000, manutenzione: "molti", pulizia: 2, extra: 9 },
    });

    const root = previewRoot(container);
    expect(root.children).toHaveLength(3);
    expect(pillNodes(pillRow(root))).toEqual([
      ["Quota: ", "12,35", "%"],
      ["Alert: ", "0"],
      ["Livello: ", "critical"],
      ["Operatori: ", "5"],
      ["Cataloghi: ", "6"],
      ["Workset: ", "1234"],
      ["Job: ", "running"],
      ["Synced: ", "8"],
      ["Errori: ", "0"],
      ["Pending: ", "7"],
      ["Mezzi: ", "12.345"],
      ["Attività in corso: ", "4,5"],
      ["Case aperti: ", "3"],
    ]);
    expect(lineTexts(root.children[1])).toEqual(["warning: soglia 80%", "alert: soglia 90,13%", "critical: soglia 0%"]);
    expect(lineTexts(root.children[2])).toEqual(["irrigazione: 15.000", "manutenzione: molti", "pulizia: 2"]);
  });

  test("uses top-level percentage when metric is missing, null or not an object", () => {
    for (const metric of [undefined, null, 0, "85", true]) {
      const container = renderPreview("operazioni_storage_status", { metric, percentage_used: 40 });
      const root = previewRoot(container);
      expect(root.children).toHaveLength(1);
      expect(pillNodes(pillRow(root))).toEqual([["Quota: ", "40", "%"]]);
      container.remove();
    }
  });

  test("ignores top-level percentage when metric object has no numeric percentage", () => {
    const container = renderPreview("operazioni_storage_status", {
      metric: { percentage_used: "85" },
      percentage_used: 40,
    });

    expect(container.childElementCount).toBe(0);
  });

  test("renders an empty pill row for empty strings and records without numeric fields", () => {
    const container = renderPreview("operazioni_dashboard_summary", {
      highest_level: "",
      status: "",
      vehicles: { total: "12" },
      activities: {},
      cases: { open: null },
    });

    const root = previewRoot(container);
    expect(root.children).toHaveLength(1);
    expect(pillRow(root).childNodes).toHaveLength(0);
  });

  test.each([
    ["highest_level", { highest_level: "" }],
    ["status", { status: "" }],
    ["vehicles", { vehicles: {} }],
    ["activities", { activities: [] }],
    ["cases", { cases: { open: "3" } }],
    ["count", { count: 0 }],
  ])("keeps the preview when only %s is present", (_field, payload) => {
    const root = previewRoot(renderPreview("operazioni_pending_approvals", payload));
    expect(root.children).toHaveLength(1);
  });

  test("returns null when no summary field is usable, even with alerts and workset counts", () => {
    const container = renderPreview("operazioni_mobile_sync_status", {
      active_alert_count: "1",
      highest_level: 3,
      percentage_used: "50",
      operators_count: null,
      catalogs_count: "2",
      worksets_count: undefined,
      records_synced: "3",
      records_errors: false,
      status: 1,
      vehicles: 5,
      activities: "busy",
      cases: null,
      count: "4",
      alerts: [{ level: "warning", threshold: 80 }],
      workset_type_counts: { irrigazione: 2 },
    });

    expect(container.childElementCount).toBe(0);
  });

  test("omits alert and workset sections when they are empty or not usable", () => {
    for (const workset_type_counts of [null, 7, {}]) {
      const container = renderPreview("operazioni_mobile_sync_status", {
        operators_count: 2,
        alerts: ["bad", null, 3],
        workset_type_counts,
      });
      const root = previewRoot(container);
      expect(root.children).toHaveLength(1);
      expect(pillNodes(pillRow(root))).toEqual([["Operatori: ", "2"]]);
      container.remove();
    }
  });

  test("renders workset section without alert section", () => {
    const root = previewRoot(
      renderPreview("operazioni_mobile_sync_status", {
        worksets_count: 2,
        workset_type_counts: { irrigazione: 2 },
      }),
    );

    expect(root.children).toHaveLength(2);
    expect(lineTexts(root.children[1])).toEqual(["irrigazione: 2"]);
  });
});

describe("Wiki analytics, workflow and business payload previews", () => {
  test("renders analytics metrics and top lists with fallbacks", () => {
    const root = previewRoot(
      renderPreview("operazioni_analytics_summary", {
        total_km: 12345.678,
        total_liters: "10",
        total_work_hours: 8,
        active_sessions: 2,
        anomaly_count: 0,
        top_vehicles: [{ label: "Fiat", total_liters: 50 }, {}, { label: "Iveco" }, { label: "Oltre" }],
        top_operators: [{ total_km: 12 }, { label: "Mario" }],
        by_team: [{ team_name: "Squadra A", total_hours: 3.5 }, { total_hours: 1 }, { team_name: "B" }],
      }),
    );

    expect(root.children).toHaveLength(4);
    expect(pillNodes(pillRow(root))).toEqual([
      ["Km", ": ", "12.345,68"],
      ["Ore", ": ", "8"],
      ["Sessioni", ": ", "2"],
      ["Anomalie", ": ", "0"],
    ]);
    expect(lineTexts(root.children[1])).toEqual(["Fiat: 50 L", "Mezzo: 0 L", "Iveco: 0 L"]);
    expect(lineTexts(root.children[2])).toEqual(["Operatore: 12 km", "Mario: 0 km"]);
    expect(lineTexts(root.children[3])).toEqual(["Squadra A: 3,5 h", "Team: 1 h", "B: 0 h"]);
  });

  test.each([
    ["operazioni_analytics_top_fuel_vehicles", { top_vehicles: [{ label: "Fiat", total_liters: 5 }] }, "Fiat: 5 L"],
    ["operazioni_analytics_work_hours_by_team", { by_team: [{ team_name: "A", total_hours: 2 }] }, "A: 2 h"],
  ])("renders a single analytics list for %s", (payloadKind, payload, expected) => {
    const root = previewRoot(renderPreview(payloadKind, payload));
    expect(root.children).toHaveLength(1);
    expect(lineTexts(root.children[0])).toEqual([expected]);
  });

  test("returns null for empty analytics payload", () => {
    expect(renderPreview("operazioni_analytics_summary", { top_vehicles: "x" }).childElementCount).toBe(0);
  });

  test.each([
    "operazioni_case_detail",
    "operazioni_assignment_detail",
    "operazioni_maintenance_detail",
    "operazioni_usage_session_detail",
    "operazioni_activity_detail",
    "operazioni_activity_approval_detail",
    "operazioni_fuel_log_detail",
    "operazioni_unresolved_transaction_detail",
  ])("renders workflow preview for %s", (payloadKind) => {
    const root = previewRoot(
      renderPreview(payloadKind, {
        status: "open",
        vehicle_code: "M1",
        activity_catalog_code: "C1",
        decision: "approved",
        classification: "A",
        reason_type: "fuel",
        operator_username: "operator",
        reviewer_username: "reviewer",
        vehicle_name: "Fiat",
        team_name: "Team A",
        station_name: "Stazione 1",
        card_code: "CARD",
      }),
    );

    expect(pillNodes(pillRow(root)).map((nodes) => nodes.join(""))).toEqual([
      "Stato: open",
      "Mezzo: M1",
      "Catalogo: C1",
      "Decisione: approved",
      "Classe: A",
      "Motivo: fuel",
      "Driver: operator",
      "Reviewer: reviewer",
    ]);
    expect(lineTexts(root.children[1])).toEqual(["Mezzo: Fiat", "Team: Team A", "Stazione: Stazione 1"]);
  });

  test("renders workflow lines without pills and later fallbacks", () => {
    const root = previewRoot(
      renderPreview("operazioni_case_detail", {
        start_at: "s",
        end_at: "e",
        started_at: "a",
        ended_at: "c",
        note: "n",
        reason_detail: "d",
      }),
    );
    expect(root.children).toHaveLength(1);
    expect(lineTexts(root.children[0])).toEqual(["Inizio: s", "Fine: e", "Avvio: a"]);

    const second = previewRoot(renderPreview("operazioni_case_detail", { ended_at: "c", note: "n", reason_detail: "d" }));
    expect(lineTexts(second.children[0])).toEqual(["Chiusura: c", "Nota: n", "Dettaglio: d"]);
  });

  test("renders workflow pills without lines", () => {
    const root = previewRoot(renderPreview("operazioni_case_detail", { status: "open" }));
    expect(root.children).toHaveLength(1);
    expect(pillNodes(pillRow(root)).map((nodes) => nodes.join(""))).toEqual(["Stato: open"]);
  });

  test("returns null for empty workflow and business payloads", () => {
    expect(renderPreview("operazioni_case_detail", { status: "" }).childElementCount).toBe(0);
    expect(renderPreview("utenze_stats", { foglio: null }).childElementCount).toBe(0);
  });

  test.each([
    "accessi_dashboard_summary",
    "accessi_nas_user_detail",
    "accessi_share_detail",
    "catasto_dashboard_summary",
    "catasto_particella_detail",
    "ruolo_dashboard_summary",
    "ruolo_subject_detail",
    "utenze_stats",
    "utenze_subject_detail",
    "riordino_practice_detail",
  ])("renders business preview for %s", (payloadKind) => {
    const root = previewRoot(
      renderPreview(payloadKind, {
        codice_catastale: "G113",
        requires_review: true,
        avvisi_count: 12000,
        nas_users: 3,
        shares: 4,
        read_count: 5,
        write_count: 6,
        pending_reviews: 7,
        full_name: "Mario Rossi",
        path: "/share",
        email_domain: "example.org",
      }),
    );

    expect(pillNodes(pillRow(root)).map((nodes) => nodes.join(""))).toEqual([
      "Comune: G113",
      "Review: sì",
      "Avvisi: 12.000",
      "Utenti NAS: 3",
      "Share: 4",
      "Read: 5",
      "Write: 6",
      "Review: 7",
    ]);
    expect(lineTexts(root.children[1])).toEqual(["Nome completo: Mario Rossi", "Path: /share", "Dominio email: example.org"]);
  });

  test("renders business totals without pills", () => {
    const root = previewRoot(renderPreview("ruolo_dashboard_summary", { total_importo: 12345.5, total_subjects: 10 }));
    expect(root.children).toHaveLength(1);
    expect(lineTexts(root.children[0])).toEqual(["Totale: 12.345,5 euro", "Soggetti: 10"]);
  });

  test("returns null for missing, non-object or unknown payloads", () => {
    expect(renderPreview("operazioni_storage_status", null).childElementCount).toBe(0);
    expect(
      renderPreview("operazioni_storage_status", "text" as unknown as WikiEvidence["payload"]).childElementCount,
    ).toBe(0);
    expect(renderPreview("unknown_kind", { status: "open" }).childElementCount).toBe(0);
  });
});

describe("Wiki preview DOM structure characterization", () => {
  function nodeTexts(element: Element): string[] {
    return Array.from(element.childNodes).map((node) => {
      expect(node.nodeType).toBe(Node.TEXT_NODE);
      return node.textContent ?? "";
    });
  }

  test("keeps analytics list text nodes, section order and skips empty lists", () => {
    const root = previewRoot(
      renderPreview("operazioni_analytics_top_km_operators", {
        total_liters: 3.333,
        top_vehicles: [],
        top_operators: [{ label: "Ugo", total_km: 1500 }, null, "x", { label: 7 }],
        by_team: [{ team_name: "Nord", total_hours: 0.25 }],
      }),
    );

    expect(root.children).toHaveLength(3);
    expect(pillNodes(pillRow(root))).toEqual([["Litri", ": ", "3,33"]]);
    expect(Array.from(root.children[1].children).map(nodeTexts)).toEqual([
      ["Ugo", ": ", "1500", " km"],
      ["7", ": ", "0", " km"],
    ]);
    expect(lineTexts(root.children[1])).toEqual(["Ugo: 1500 km", "7: 0 km"]);
    expect(Array.from(root.children[2].children).map(nodeTexts)).toEqual([["Nord", ": ", "0,25", " h"]]);
    const vehicles = previewRoot(renderPreview("operazioni_analytics_top_fuel_vehicles", { top_vehicles: [{ label: "Fiat" }] }));
    expect(Array.from(vehicles.children[0].children).map(nodeTexts)).toEqual([["Fiat", ": ", "0", " L"]]);
  });

  test("returns null when analytics lists are all empty or invalid", () => {
    expect(
      renderPreview("operazioni_analytics_work_hours_by_team", {
        total_km: "1",
        top_vehicles: [],
        top_operators: [null],
        by_team: {},
      }).childElementCount,
    ).toBe(0);
  });

  test("skips falsy workflow lines and prefers the actual driver", () => {
    const root = previewRoot(
      renderPreview("operazioni_usage_session_detail", {
        actual_driver_username: "driver",
        operator_username: "operator",
        reviewer_username: "",
        vehicle_name: 0,
        team_name: "",
        station_name: false,
        card_code: null,
        note: 42,
      }),
    );

    expect(root.children).toHaveLength(2);
    expect(pillNodes(pillRow(root)).map((nodes) => nodes.join(""))).toEqual(["Driver: driver"]);
    expect(lineTexts(root.children[1])).toEqual(["Nota: 42"]);
    expect(Array.from(root.children[1].children).map(nodeTexts)).toEqual([["Nota: 42"]]);
  });

  test("falls back to the operator when the actual driver is null", () => {
    const root = previewRoot(
      renderPreview("operazioni_usage_session_detail", { actual_driver_username: null, operator_username: "operator" }),
    );
    expect(root.children).toHaveLength(1);
    expect(pillNodes(pillRow(root)).map((nodes) => nodes.join(""))).toEqual(["Driver: operator"]);
  });

  test("orders business text lines before totals and caps them at three", () => {
    const root = previewRoot(
      renderPreview("utenze_subject_detail", {
        display_name: "Mario",
        email_domain: "example.org",
        path: "",
        total_importo: 0,
        total_subjects: 5,
      }),
    );

    expect(root.children).toHaveLength(1);
    expect(lineTexts(root.children[0])).toEqual(["Nome: Mario", "Dominio email: example.org", "Totale: 0 euro"]);
  });
});

describe("Wiki metadata badges", () => {
  test.each([
    [undefined, "Docs", "rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"],
    ["docs_only", "Docs", "rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"],
    ["logic", "Logic", "rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700"],
  ] as const)("renders mode badge for %s", (mode, text, className) => {
    const { container } = render(<ModeBadge mode={mode} />);
    expect(container.textContent).toBe(text);
    expect(container.firstElementChild?.className).toBe(className);
  });

  test("renders inference evidence without excerpt", () => {
    const { container } = render(<EvidenceBadge evidence={{ type: "inference", label: "Ipotesi", source_key: "k" }} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toBe("rounded-xl border px-2.5 py-2 text-xs border-violet-200 bg-violet-50 text-violet-700");
    expect(root.children).toHaveLength(2);
  });

  test("renders successful tool call badge", () => {
    const { container } = render(<ToolCallBadge toolCall={{ tool_name: "lookup", success: true, redacted: false }} />);
    expect(container.firstElementChild?.className).toBe(
      "rounded-full border px-2 py-0.5 text-[11px] font-medium border-sky-200 bg-sky-50 text-sky-700",
    );
  });
});

describe("Wiki preview payload kind dispatch", () => {
  test.each([
    ["null kind", null],
    ["undefined kind", undefined],
    ["empty kind", ""],
    ["prototype key toString", "toString"],
    ["prototype key constructor", "constructor"],
    ["prototype key __proto__", "__proto__"],
    ["case mismatch", "OPERAZIONI_STORAGE_STATUS"],
    ["prefix of a known kind", "operazioni_analytics"],
  ])("renders nothing for %s", (_label, payloadKind) => {
    const { container } = render(
      <EvidencePayloadPreview
        evidence={{
          type: "live_data",
          label: "Preview",
          source_key: "preview.key",
          payload_kind: payloadKind,
          payload: { status: "open", total_km: 3, operators_count: 2, foglio: 1 },
        }}
      />,
    );
    expect(container.childElementCount).toBe(0);
    expect(container.innerHTML).toBe("");
  });

  test.each([
    ["operazioni_analytics_summary", ["Km: 3"]],
    ["operazioni_storage_status", ["Operatori: 2", "Job: open"]],
    ["catasto_particella_detail", ["Foglio: 1", "Stato: open"]],
    ["operazioni_case_detail", ["Stato: open"]],
  ])("routes %s to its own preview family", (payloadKind, expectedPills) => {
    const root = previewRoot(
      renderPreview(payloadKind, { status: "open", total_km: 3, operators_count: 2, foglio: 1 }),
    );
    expect(Array.from(pillRow(root).children).map((pill) => pill.textContent)).toEqual(expectedPills);
  });

  test.each([
    ["empty object", {}],
    ["array payload", [] as unknown as WikiEvidence["payload"]],
    ["numeric payload", 5 as unknown as WikiEvidence["payload"]],
    ["empty string payload", "" as unknown as WikiEvidence["payload"]],
  ])("renders nothing for %s in every family", (_label, payload) => {
    for (const payloadKind of [
      "operazioni_analytics_summary",
      "operazioni_storage_status",
      "catasto_particella_detail",
      "operazioni_case_detail",
    ]) {
      expect(renderPreview(payloadKind, payload).childElementCount).toBe(0);
    }
  });
});
