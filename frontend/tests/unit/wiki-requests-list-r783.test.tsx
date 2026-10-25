import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { WikiRequestsList } from "@/features/wiki/WikiRequestsList";
import type { WikiRequest } from "@/types/api";

import { makeWikiRequest } from "./wiki-request-filter-fixtures";

function renderList(overrides: Partial<Parameters<typeof WikiRequestsList>[0]> = {}) {
  const onSelect = vi.fn();
  const props = {
    filteredItems: [] as WikiRequest[],
    loading: false,
    selectedId: null,
    onSelect,
    formatDateTime: (value: string) => `DT:${value}`,
    statusBadgeClasses: (status: WikiRequest["status"]) => `status-${status}`,
    statusLabel: (status: WikiRequest["status"]) => `Stato ${status}`,
    requestTypeLabel: (requestType: WikiRequest["request_type"]) => `Tipo ${requestType}`,
    priorityBadgeClasses: (priority: WikiRequest["priority"]) => `priority-${priority}`,
    priorityLabel: (priority: WikiRequest["priority"]) => `Priorita ${priority}`,
    severityBadgeClasses: (severity: WikiRequest["severity"]) => `severity-${severity}`,
    severityLabel: (severity: WikiRequest["severity"]) => `Severita ${severity}`,
    ...overrides,
  };
  const view = render(<WikiRequestsList {...props} />);
  return { ...view, onSelect };
}

const fullItem = makeWikiRequest({
  id: "r1",
  user_question: "Domanda completa",
  status: "triaged",
  request_type: "bug_report",
  priority: "high",
  severity: "critical",
  created_by: "Utente.Uno",
  assigned_to_name: "Operatore Due",
  module_key: "catasto",
  page_path: "/catasto/particelle",
  external_ticket_key: "GAIA-42",
  has_unread_update: true,
  created_at: "2026-06-11T09:00:00Z",
});

const bareItem = makeWikiRequest({ id: "r2", user_question: "Domanda minima" });

describe("WikiRequestsList (R783 characterization)", () => {
  test("renders header and loading text without items", () => {
    renderList({ loading: true, filteredItems: [fullItem] });
    expect(screen.getByText("Coda richieste")).toBeInTheDocument();
    expect(screen.getByText("1 elementi nel filtro corrente.")).toBeInTheDocument();
    expect(screen.getByText("Scansione rapida")).toBeInTheDocument();
    expect(screen.getByText("Caricamento richieste...")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  test("renders the empty state when no items match", () => {
    renderList();
    expect(screen.getByText("0 elementi nel filtro corrente.")).toBeInTheDocument();
    expect(screen.getByText("Nessuna richiesta trovata")).toBeInTheDocument();
    expect(screen.getByText("Prova a modificare i filtri o la ricerca.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  test("renders a fully populated selected item and forwards clicks", () => {
    const { onSelect } = renderList({ filteredItems: [fullItem, bareItem], selectedId: "r1" });
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(2);
    const [first, second] = buttons;
    expect(first).toHaveAttribute("type", "button");
    expect(first.className).toContain("border-[#1D4E35] bg-[#eef6ef]");
    expect(second.className).toContain("border-gray-200 bg-white");

    const scope = within(first);
    expect(scope.getByText("Stato triaged").className).toBe(
      "rounded-full border px-2 py-0.5 text-xs font-medium status-triaged",
    );
    expect(scope.getByText("Tipo bug_report").className).toBe(
      "rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-600",
    );
    expect(scope.getByText("Priorita high").className).toBe(
      "rounded-full border px-2 py-0.5 text-xs font-medium priority-high",
    );
    expect(scope.getByText("Severita critical").className).toBe(
      "rounded-full border px-2 py-0.5 text-xs font-medium severity-critical",
    );
    expect(scope.getByText("GAIA-42")).toBeInTheDocument();
    expect(scope.getByText("Aggiornamento")).toBeInTheDocument();
    expect(scope.getByText("DT:2026-06-11T09:00:00Z")).toBeInTheDocument();
    expect(scope.getByText("Domanda completa")).toBeInTheDocument();
    expect(scope.getByText("Utente.Uno")).toBeInTheDocument();
    expect(scope.getByText("Operatore Due")).toBeInTheDocument();
    expect(first.textContent).toContain("Creata da Utente.Uno · Assegnata a Operatore Due");
    expect(first.textContent).toContain("Modulo catasto · /catasto/particelle");

    fireEvent.click(second);
    expect(onSelect).toHaveBeenCalledWith("r2");
    fireEvent.click(first);
    expect(onSelect).toHaveBeenLastCalledWith("r1");
  });

  test("renders fallbacks for a minimal unselected item", () => {
    renderList({ filteredItems: [bareItem] });
    const button = screen.getByRole("button");
    const scope = within(button);
    expect(button.className).toContain("hover:border-[#bfd0c3]");
    expect(scope.queryByText("Aggiornamento")).not.toBeInTheDocument();
    expect(scope.getByText("n/d")).toBeInTheDocument();
    expect(button.textContent).toContain("Creata da n/d · Non assegnata");
    expect(button.textContent).toContain("Modulo n/d");
    expect(button.textContent).not.toContain("Modulo n/d ·");
    const badges = button.querySelectorAll("span.rounded-full");
    expect(badges).toHaveLength(4);
  });
});
