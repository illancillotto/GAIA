import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import CatastoStatistichePage from "@/app/catasto/statistiche/page";
import { resolveStatisticheTab, STATISTICHE_TABS } from "@/components/catasto/statistiche/statistiche-workspace";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  searchParams: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => mocks.searchParams,
}));

vi.mock("@/components/app/protected-page", () => ({
  ProtectedPage: ({
    children,
    title,
    description,
    breadcrumb,
    requiredModule,
  }: {
    children: React.ReactNode;
    title: string;
    description: string;
    breadcrumb?: string;
    requiredModule?: string;
  }) => (
    <section data-testid={`protected:${title}`} data-module={requiredModule} data-breadcrumb={breadcrumb}>
      <h1>{title}</h1>
      <p>{description}</p>
      {children}
    </section>
  ),
}));

function mockView(label: string) {
  return {
    default: function MockView() {
      return <div>Vista {label}</div>;
    },
  };
}

vi.mock("@/components/catasto/statistiche/panoramica-view", () => mockView("Panoramica"));
vi.mock("@/components/catasto/statistiche/distretti-view", () => mockView("Distretti"));
vi.mock("@/components/catasto/statistiche/colture-view", () => mockView("Colture"));
vi.mock("@/components/catasto/statistiche/indici-view", () => mockView("Indici"));

describe("Catasto Statistiche", () => {
  beforeEach(() => {
    mocks.replace.mockReset();
    mocks.searchParams = new URLSearchParams();
  });

  test("opens Distretti by default inside a single protected shell", () => {
    render(<CatastoStatistichePage />);

    const shell = screen.getByTestId("protected:Statistiche");
    expect(shell).toHaveAttribute("data-module", "catasto");
    expect(shell).toHaveAttribute("data-breadcrumb", "Catasto / Statistiche / Distretti");
    expect(screen.getByText("Vista Distretti")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Distretti" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Distretti" })).toBeInTheDocument();
  });

  test.each(["colture", "indici", "panoramica"])("renders the %s tab from the query string", (key) => {
    mocks.searchParams = new URLSearchParams(`tab=${key}`);
    const tab = resolveStatisticheTab(key);

    render(<CatastoStatistichePage />);

    expect(screen.getByText(`Vista ${tab.label}`)).toBeInTheDocument();
    expect(screen.getByText(tab.description)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: tab.label })).toHaveAttribute("aria-selected", "true");
  });

  test("switches tab through the URL without scrolling", () => {
    render(<CatastoStatistichePage />);

    fireEvent.click(screen.getByRole("tab", { name: "Panoramica" }));

    expect(mocks.replace).toHaveBeenCalledWith("/catasto/statistiche?tab=panoramica", { scroll: false });
  });

  test("falls back to Distretti for unknown or missing tabs", () => {
    expect(resolveStatisticheTab(null).key).toBe("distretti");
    expect(resolveStatisticheTab("non-esiste").key).toBe("distretti");
    expect(STATISTICHE_TABS.map((tab) => tab.key)).toEqual(["distretti", "colture", "indici", "panoramica"]);
  });
});
