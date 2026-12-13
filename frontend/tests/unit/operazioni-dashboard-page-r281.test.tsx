import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentType, ReactNode, SVGProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

import OperazioniDashboardPage from "@/app/operazioni/page";
import { AlertTriangleIcon, DocumentIcon, RefreshIcon, SearchIcon, TruckIcon } from "@/components/ui/icons";

const mocks = vi.hoisted(() => ({
  getVehicles: vi.fn(),
  getActivities: vi.fn(),
  getReports: vi.fn(),
  getCases: vi.fn(),
  getVehicleAutodocSyncStatus: vi.fn(),
  queueVehicleAutodocSync: vi.fn(),
}));

vi.mock("@/features/operazioni/api/client", () => ({
  getVehicles: mocks.getVehicles,
  getActivities: mocks.getActivities,
  getReports: mocks.getReports,
  getCases: mocks.getCases,
  getVehicleAutodocSyncStatus: mocks.getVehicleAutodocSyncStatus,
  queueVehicleAutodocSync: mocks.queueVehicleAutodocSync,
}));

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({ children }: { children: () => ReactNode }) => <section>{children()}</section>,
}));

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const PANELS: { panel: string; placeholder: string; emptyTitle: string; emptyIcon: Icon; notFoundTitle: string }[] = [
  {
    panel: "Mezzi recenti",
    placeholder: "Cerca per nome, codice, targa o note",
    emptyTitle: "Nessun mezzo registrato",
    emptyIcon: TruckIcon,
    notFoundTitle: "Nessun mezzo trovato",
  },
  {
    panel: "Attività recenti",
    placeholder: "Cerca per catalogo, note o contenuto attività",
    emptyTitle: "Nessuna attività registrata",
    emptyIcon: RefreshIcon,
    notFoundTitle: "Nessuna attività trovata",
  },
  {
    panel: "Segnalazioni recenti",
    placeholder: "Cerca per numero, titolo, descrizione o contenuto",
    emptyTitle: "Nessuna segnalazione",
    emptyIcon: AlertTriangleIcon,
    notFoundTitle: "Nessuna segnalazione trovata",
  },
  {
    panel: "Pratiche recenti",
    placeholder: "Cerca per numero, titolo, descrizione o note",
    emptyTitle: "Nessuna pratica",
    emptyIcon: DocumentIcon,
    notFoundTitle: "Nessuna pratica trovata",
  },
];

function iconMarkup(IconComponent: Icon): string {
  return renderToStaticMarkup(<IconComponent className="h-5 w-5" />);
}

function emptyStateIconMarkup(panel: HTMLElement, title: string): string {
  const heading = within(panel).getByRole("heading", { level: 3, name: title });
  const svg = heading.parentElement?.querySelector("svg");
  return svg?.outerHTML ?? "";
}

function getPanel(title: string): HTMLElement {
  return screen.getByRole("heading", { level: 4, name: title }).closest("article") as HTMLElement;
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe("Operazioni dashboard page (R281 empty-state icons)", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) {
      mock.mockReset();
      mock.mockResolvedValue({ items: [] });
    }
    mocks.getVehicleAutodocSyncStatus.mockResolvedValue(null);
  });

  test.each(PANELS)("$panel uses its own icon when empty and the search icon for hint and not-found", async (entry) => {
    render(<OperazioniDashboardPage />);
    await flush();
    const input = within(getPanel(entry.panel)).getByPlaceholderText(entry.placeholder);

    expect(emptyStateIconMarkup(getPanel(entry.panel), entry.emptyTitle)).toBe(iconMarkup(entry.emptyIcon));

    fireEvent.change(input, { target: { value: "ab" } });
    await flush();
    expect(emptyStateIconMarkup(getPanel(entry.panel), "Inserisci almeno 3 caratteri")).toBe(iconMarkup(SearchIcon));

    fireEvent.change(input, { target: { value: "abc" } });
    await flush();
    await flush();
    expect(emptyStateIconMarkup(getPanel(entry.panel), entry.notFoundTitle)).toBe(iconMarkup(SearchIcon));
  });
});
