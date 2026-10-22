import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { formatDateTimeLabel, OperativitaDetailDialog } from "@/app/me/operativita-detail-dialog";
import type {
  MeOperazioniActivity,
  MeOperazioniCase,
  MeOperazioniReport,
  MeVehicleUsageSession,
} from "@/types/api";

const activity: MeOperazioniActivity = {
  id: "act-1",
  activity_catalog_id: "cat-1",
  activity_name: null,
  activity_category: null,
  vehicle_id: null,
  vehicle_name: null,
  vehicle_plate_number: null,
  status: "draft",
  started_at: "2026-08-03T08:00:00",
  ended_at: null,
  duration_minutes: null,
  text_note: null,
  review_outcome: null,
  review_note: null,
  submitted_at: null,
  created_at: "2026-08-03T08:00:00",
};

const report: MeOperazioniReport = {
  id: "rep-1",
  report_number: "R-001",
  title: "Perdita canale",
  description: null,
  status: "open",
  category_name: null,
  severity_name: null,
  vehicle_name: null,
  vehicle_plate_number: null,
  created_at: "2026-08-03T08:00:00",
  updated_at: "2026-08-04T08:00:00",
};

const caseItem: MeOperazioniCase = {
  id: "case-1",
  case_number: "P-001",
  title: "Pratica canale",
  status: "closed",
  priority_rank: null,
  category_name: null,
  severity_name: null,
  source_report_number: null,
  created_at: "2026-08-03T08:00:00",
  updated_at: "2026-08-04T08:00:00",
  started_at: null,
  resolved_at: null,
  closed_at: null,
};

const vehicle: MeVehicleUsageSession = {
  id: "veh-1",
  vehicle_id: "v-1",
  vehicle_name: null,
  vehicle_plate_number: null,
  status: "closed",
  started_at: "2026-08-03T08:00:00",
  ended_at: null,
  km: 42,
  notes: null,
  operator_name: null,
  created_at: "2026-08-03T08:00:00",
};

describe("OperativitaDetailDialog", () => {
  test("formatDateTimeLabel falls back to n/d for empty values", () => {
    expect(formatDateTimeLabel(null)).toBe("n/d");
    expect(formatDateTimeLabel("2026-08-03T08:05:00")).toBe(
      new Intl.DateTimeFormat("it-IT", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date("2026-08-03T08:05:00")),
    );
  });

  test("both close controls call onClose", () => {
    const onClose = vi.fn();
    render(<OperativitaDetailDialog detail={{ kind: "report", item: report }} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Chiudi dettaglio operatività" }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test("activity fallbacks", () => {
    render(<OperativitaDetailDialog detail={{ kind: "activity", item: activity }} onClose={() => undefined} />);
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(/^Attività$/);
    expect(screen.getByText("0 min")).toBeInTheDocument();
    expect(screen.getByText("nessuno")).toBeInTheDocument();
    expect(screen.getByText("non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Nessuna nota di revisione.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna nota testuale registrata.")).toBeInTheDocument();
    expect(screen.queryByText("Classificazione")).not.toBeInTheDocument();
  });

  test("report fallbacks", () => {
    render(<OperativitaDetailDialog detail={{ kind: "report", item: report }} onClose={() => undefined} />);
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(/^Perdita canale$/);
    expect(screen.getByText("non associato")).toBeInTheDocument();
    expect(screen.getByText("Nessuna descrizione disponibile.")).toBeInTheDocument();
  });

  test("case closed and open presidio texts", () => {
    const { rerender } = render(
      <OperativitaDetailDialog detail={{ kind: "case", item: caseItem }} onClose={() => undefined} />,
    );
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(/^Pratica canale$/);
    expect(screen.getByText("La pratica risulta chiusa nel periodo selezionato.")).toBeInTheDocument();
    rerender(
      <OperativitaDetailDialog
        detail={{ kind: "case", item: { ...caseItem, status: "open", priority_rank: 2, source_report_number: "R-9" } }}
        onClose={() => undefined}
      />,
    );
    expect(screen.getByText("La pratica richiede ancora presidio operativo o verifica dello stato finale.")).toBeInTheDocument();
    expect(screen.getByText("R-9")).toBeInTheDocument();
  });

  test("vehicle fallbacks", () => {
    render(<OperativitaDetailDialog detail={{ kind: "vehicle", item: vehicle }} onClose={() => undefined} />);
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(/^Sessione mezzo$/);
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.getByText("Nessuna nota registrata sulla sessione mezzo.")).toBeInTheDocument();
  });
});
