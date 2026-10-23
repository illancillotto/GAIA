import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, test, vi } from "vitest";

import { WikiRequestsFilters } from "@/features/wiki/WikiRequestsFilters";

type FiltersProps = ComponentProps<typeof WikiRequestsFilters>;

const options = (prefix: string) => [
  { value: "all", label: `Tutti ${prefix}` },
  { value: `${prefix}-a`, label: `${prefix} A` },
  { value: `${prefix}-b`, label: `${prefix} B` },
];

function buildProps(overrides: Partial<FiltersProps> = {}): FiltersProps {
  return {
    supportOnly: false,
    query: "",
    statusFilter: "all",
    categoryFilter: "all",
    priorityFilter: "all",
    requestTypeFilter: "all",
    severityFilter: "all",
    deliveryFilter: "all",
    ticketFilter: "all",
    statusOptions: options("status"),
    categoryOptions: options("category"),
    priorityOptions: options("priority"),
    requestTypeOptions: options("type"),
    severityOptions: options("severity"),
    deliveryOptions: options("delivery"),
    ticketOptions: options("ticket"),
    onQueryChange: vi.fn(),
    onStatusChange: vi.fn(),
    onCategoryChange: vi.fn(),
    onPriorityChange: vi.fn(),
    onRequestTypeChange: vi.fn(),
    onSeverityChange: vi.fn(),
    onDeliveryChange: vi.fn(),
    onTicketChange: vi.fn(),
    ...overrides,
  };
}

function activeFilterCount(): string | null {
  const label = screen.getByText("Filtri attivi");
  return label.nextElementSibling?.textContent ?? null;
}

function chipTexts(container: HTMLElement): string[] {
  const chipRow = container.querySelector("div.flex.flex-wrap.gap-2");
  return chipRow ? Array.from(chipRow.querySelectorAll("span")).map((chip) => chip.textContent ?? "") : [];
}

describe("WikiRequestsFilters (R477 characterization)", () => {
  test("renders the full backlog copy and no chips when every filter is 'all' and the query is blank", () => {
    const { container } = render(<WikiRequestsFilters {...buildProps({ query: "   " })} />);

    expect(screen.getByText("Governance richieste")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Richieste registrate dal Wiki" })).toBeInTheDocument();
    expect(screen.getByText("Le richieste vengono generate dai fallback `found=false` del widget e della pagina Wiki.")).toBeInTheDocument();
    expect(screen.getByText("Backlog completo")).toBeInTheDocument();
    expect(screen.getByText("Governance e deduplica")).toBeInTheDocument();
    expect(activeFilterCount()).toBe("0");
    expect(chipTexts(container)).toEqual([]);
    expect(container.querySelector("div.flex.flex-wrap.gap-2")).toBeNull();
  });

  test("renders the support inbox copy when supportOnly is true", () => {
    render(<WikiRequestsFilters {...buildProps({ supportOnly: true })} />);

    expect(screen.getByRole("heading", { level: 2, name: "Inbox supporto Wiki" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Coda operativa su supporto, anomalie, accesso e problemi dati generati dal Wiki. Usa questa vista per leggere il backlog come una console di triage.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Supporto operativo")).toBeInTheDocument();
    expect(screen.getByText("Triage e carico")).toBeInTheDocument();
  });

  test("lists active filter chips in fixed order, resolving option labels and trimming the query", () => {
    const { container } = render(
      <WikiRequestsFilters
        {...buildProps({
          query: "  stampa  ",
          statusFilter: "status-a",
          categoryFilter: "category-b",
          priorityFilter: "priority-a",
          requestTypeFilter: "type-b",
          severityFilter: "severity-a",
          deliveryFilter: "delivery-b",
          ticketFilter: "ticket-a",
        })}
      />,
    );

    expect(chipTexts(container)).toEqual([
      "Stato: status A",
      "Categoria: category B",
      "Tipo: type B",
      "Priorita: priority A",
      "Severita: severity A",
      "Delivery: delivery B",
      "Ticket: ticket A",
      "Ricerca: stampa",
    ]);
    expect(activeFilterCount()).toBe("8");
  });

  test("falls back to the raw filter value when no option matches", () => {
    const { container } = render(
      <WikiRequestsFilters
        {...buildProps({
          statusFilter: "unknown-status",
          categoryFilter: "unknown-category",
          priorityFilter: "unknown-priority",
          requestTypeFilter: "unknown-type",
          severityFilter: "unknown-severity",
          deliveryFilter: "missing",
          ticketFilter: "unlinked",
        })}
      />,
    );

    expect(chipTexts(container)).toEqual([
      "Stato: unknown-status",
      "Categoria: unknown-category",
      "Tipo: unknown-type",
      "Priorita: unknown-priority",
      "Severita: unknown-severity",
      "Delivery: missing",
      "Ticket: unlinked",
    ]);
    expect(activeFilterCount()).toBe("7");
  });

  test("shows a single chip for a single active filter", () => {
    const { container } = render(<WikiRequestsFilters {...buildProps({ deliveryFilter: "delivery-a" })} />);

    expect(chipTexts(container)).toEqual(["Delivery: delivery A"]);
    expect(activeFilterCount()).toBe("1");
  });

  test("labels the search input and each select, keeps select order and options, and emits change values", () => {
    const props = buildProps({ query: "abc", statusFilter: "status-b" });
    render(<WikiRequestsFilters {...props} />);

    const search = screen.getByRole("textbox", { name: "Ricerca" });
    expect(search).toHaveValue("abc");
    expect(search).toHaveAttribute("placeholder", "Cerca per testo, autore, modulo, ticket o note");
    fireEvent.change(search, { target: { value: "nuovo" } });
    expect(props.onQueryChange).toHaveBeenCalledWith("nuovo");

    const selects = screen.getAllByRole("combobox");
    expect(selects.map((select) => select.closest("label")?.querySelector("span")?.textContent)).toEqual([
      "Stato",
      "Categoria",
      "Priorita",
      "Tipo",
      "Severita",
      "Delivery",
      "Ticket",
    ]);
    expect(screen.getByRole("combobox", { name: "Stato" })).toHaveValue("status-b");

    const cases: Array<[string, string, keyof FiltersProps]> = [
      ["Stato", "status-a", "onStatusChange"],
      ["Categoria", "category-a", "onCategoryChange"],
      ["Priorita", "priority-b", "onPriorityChange"],
      ["Tipo", "type-a", "onRequestTypeChange"],
      ["Severita", "severity-b", "onSeverityChange"],
      ["Delivery", "delivery-a", "onDeliveryChange"],
      ["Ticket", "ticket-b", "onTicketChange"],
    ];
    for (const [name, value, handler] of cases) {
      const select = screen.getByRole("combobox", { name });
      expect(within(select).getAllByRole("option").map((option) => option.textContent)).toHaveLength(3);
      fireEvent.change(select, { target: { value } });
      expect(props[handler]).toHaveBeenCalledTimes(1);
      expect(props[handler]).toHaveBeenCalledWith(value);
    }
    expect(within(screen.getByRole("combobox", { name: "Tipo" })).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Tutti type",
      "type A",
      "type B",
    ]);
  });
});
