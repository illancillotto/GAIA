import { act, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import MiniAppPage from "@/app/operazioni/miniapp/page";

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({
    title,
    description,
    breadcrumb,
    children,
  }: {
    title: string;
    description: string;
    breadcrumb: string;
    children: () => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p data-testid="module-breadcrumb">{breadcrumb}</p>
      {children()}
    </section>
  ),
}));

let online = true;

function setOnline(value: boolean) {
  online = value;
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
}

beforeEach(() => {
  online = true;
  vi.spyOn(window.navigator, "onLine", "get").mockImplementation(() => online);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("MiniAppPage", () => {
  test("renders module shell, quick actions and quick access links", () => {
    render(<MiniAppPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Mini-app" })).toBeInTheDocument();
    expect(screen.getByText("Interfaccia mobile-first per operatori sul campo.")).toBeInTheDocument();
    expect(screen.getByTestId("module-breadcrumb")).toHaveTextContent("Operatori");
    expect(screen.getByText("Mobile operations")).toBeInTheDocument();
    expect(screen.getByText("Operazioni rapide")).toBeInTheDocument();
    expect(screen.getByText("Accesso rapido")).toBeInTheDocument();
    expect(screen.getByText("Azioni rapide")).toBeInTheDocument();
    expect(screen.getAllByText("Bozze locali")).toHaveLength(2);
    expect(screen.getByText("IDB")).toBeInTheDocument();

    const links = screen.getAllByRole("link");
    expect(links.map((link) => [link.getAttribute("href"), link.textContent])).toEqual([
      ["/operazioni/miniapp/attivita/nuova", "Avvia attivitàSeleziona e avvia una nuova attività operativaFlusso rapido→"],
      ["/operazioni/miniapp/attivita/chiusura", "Chiudi attivitàRegistra la chiusura dell'attività in corsoChecklist finale→"],
      ["/operazioni/miniapp/segnalazioni/nuova", "Nuova segnalazioneCrea una segnalazione direttamente dal campoReport immediato→"],
      ["/operazioni/miniapp/liste", "Liste personaliAttività aperte, segnalazioni inviate e pratiche assegnateWorkset→"],
      ["/operazioni/miniapp/bozze", "Bozze localiGestione salvataggi offline e sincronizzazione differitaOffline queue→"],
      ["/operazioni", "Dashboard operazioniTorna alla console principale del moduloDesktop→"],
    ]);
    expect(links.map((link) => link.querySelectorAll("svg").length)).toEqual([1, 1, 1, 1, 0, 0]);
    expect(within(links[2]).getByText("Report immediato")).toHaveClass("bg-rose-50", "text-rose-700");
  });

  test("tracks online and offline events and removes listeners on unmount", () => {
    online = false;
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<MiniAppPage />);

    expect(screen.getByText("Modalita offline")).toBeInTheDocument();
    expect(
      screen.getByText("Le nuove operazioni devono essere salvate in locale e sincronizzate piu tardi."),
    ).toBeInTheDocument();
    expect(screen.getByText("Offline")).toBeInTheDocument();

    setOnline(true);
    expect(screen.getByText("Connessione disponibile")).toBeInTheDocument();
    expect(screen.getByText("Le nuove operazioni possono essere inviate subito al backend.")).toBeInTheDocument();
    expect(screen.getByText("Online")).toBeInTheDocument();
    expect(screen.queryByText("Modalita offline")).not.toBeInTheDocument();

    setOnline(false);
    expect(screen.getByText("Modalita offline")).toBeInTheDocument();
    expect(screen.queryByText("Online")).not.toBeInTheDocument();

    unmount();
    const removed = removeSpy.mock.calls.map(([type]) => type);
    expect(removed).toEqual(expect.arrayContaining(["online", "offline"]));
  });
});
