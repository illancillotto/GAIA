import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, test, vi } from "vitest";

import { WikiRequestArtifactsPanel } from "@/features/wiki/WikiRequestArtifactsPanel";
import type { WikiRequestArtifact } from "@/types/api";

type PanelProps = ComponentProps<typeof WikiRequestArtifactsPanel>;

function makeArtifact(
  overrides: Partial<WikiRequestArtifact> & Pick<WikiRequestArtifact, "id" | "artifact_type">,
): WikiRequestArtifact {
  return {
    request_id: "req-1",
    filename: null,
    mime_type: null,
    payload: null,
    created_by: null,
    created_at: "2026-06-12T08:00:00Z",
    ...overrides,
  };
}

function buildProps(overrides: Partial<PanelProps> = {}): PanelProps {
  return {
    artifacts: [],
    artifactsLoading: false,
    screenshotPreviewUrl: null,
    downloadingArtifactId: null,
    onDownloadArtifact: vi.fn(),
    ...overrides,
  };
}

function preText(label: string): string {
  const block = screen.getByText(label).parentElement as HTMLElement;
  return (block.querySelector("pre") as HTMLElement).textContent ?? "";
}

describe("WikiRequestArtifactsPanel", () => {
  test("shows the loading state, the artifact counter and empty technical payloads", () => {
    render(<WikiRequestArtifactsPanel {...buildProps({ artifactsLoading: true, screenshotPreviewUrl: "blob:x" })} />);

    expect(screen.getByText("Snapshot del caso")).toBeInTheDocument();
    expect(screen.getByText("0 artifact")).toBeInTheDocument();
    expect(screen.getByText("Caricamento screenshot e snapshot...")).toBeInTheDocument();
    expect(screen.queryByText("Schermata catturata")).not.toBeInTheDocument();
    expect(screen.queryByText("Contesto modulo")).not.toBeInTheDocument();
    expect(screen.getByText("Dettagli tecnici snapshot").tagName).toBe("SUMMARY");
    expect(preText("Metadata screenshot").trim()).toBe("{}");
    expect(preText("Snapshot UI completo").trim()).toBe("{}");
  });

  test("shows the empty screenshot message without a preview url", () => {
    render(<WikiRequestArtifactsPanel {...buildProps()} />);

    expect(screen.getByText("Nessuno screenshot salvato per questa richiesta.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  test("renders the preview links without a screenshot artifact download button", () => {
    render(<WikiRequestArtifactsPanel {...buildProps({ screenshotPreviewUrl: "blob:preview" })} />);

    expect(screen.getByText("Schermata catturata")).toBeInTheDocument();
    const open = screen.getByRole("link", { name: "Apri immagine" });
    expect(open).toHaveAttribute("href", "blob:preview");
    expect(open).toHaveAttribute("target", "_blank");
    expect(open).toHaveAttribute("rel", "noreferrer");
    const image = screen.getByRole("img", { name: "Screenshot del caso al momento della richiesta" });
    expect(image).toHaveAttribute("src", "blob:preview");
    expect(image.closest("a")).toHaveAttribute("href", "blob:preview");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  test("downloads the screenshot artifact and reflects the downloading state", () => {
    const onDownloadArtifact = vi.fn();
    const screenshot = makeArtifact({ id: "shot", artifact_type: "screenshot" });
    const meta = makeArtifact({ id: "meta", artifact_type: "screenshot_meta", payload: { width: 1280 } });
    const props = buildProps({ artifacts: [screenshot, meta], screenshotPreviewUrl: "blob:preview", onDownloadArtifact });
    const { rerender } = render(<WikiRequestArtifactsPanel {...props} />);

    expect(screen.getByText("2 artifact")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Scarica screenshot" });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute("type", "button");
    fireEvent.click(button);
    expect(onDownloadArtifact).toHaveBeenCalledTimes(1);
    expect(onDownloadArtifact).toHaveBeenCalledWith(screenshot);
    expect(JSON.parse(preText("Metadata screenshot"))).toEqual({ width: 1280 });

    rerender(<WikiRequestArtifactsPanel {...props} downloadingArtifactId="shot" />);
    expect(screen.getByRole("button", { name: "Download..." })).toBeDisabled();
  });

  test.each([
    ["without a ui snapshot artifact", []],
    ["with a null payload", [makeArtifact({ id: "ui", artifact_type: "ui_snapshot" })]],
    [
      "with a non-object payload",
      [makeArtifact({ id: "ui", artifact_type: "ui_snapshot", payload: "raw" as unknown as Record<string, unknown> })],
    ],
    ["without module_snapshot", [makeArtifact({ id: "ui", artifact_type: "ui_snapshot", payload: { other: 1 } })]],
    ["with a null module_snapshot", [makeArtifact({ id: "ui", artifact_type: "ui_snapshot", payload: { module_snapshot: null } })]],
    ["with a scalar module_snapshot", [makeArtifact({ id: "ui", artifact_type: "ui_snapshot", payload: { module_snapshot: "x" } })]],
  ])("hides the module context %s", (_label, artifacts) => {
    render(<WikiRequestArtifactsPanel {...buildProps({ artifacts })} />);

    expect(screen.queryByText("Contesto modulo")).not.toBeInTheDocument();
    expect(screen.queryByText("Stato operativo catturato")).not.toBeInTheDocument();
    expect(screen.queryByText("Filtri e parametri attivi")).not.toBeInTheDocument();
  });

  test("renders a minimal module snapshot with n/d values and no optional sections", () => {
    const ui = makeArtifact({
      id: "ui",
      artifact_type: "ui_snapshot",
      payload: { module_snapshot: { entity: "flat", filters: {}, active_tabs: [] } },
    });
    render(<WikiRequestArtifactsPanel {...buildProps({ artifacts: [ui] })} />);

    const context = screen.getByText("Contesto modulo").parentElement as HTMLElement;
    for (const label of ["Modulo", "Route", "Entity ID", "Route Key"]) {
      expect(within(context).getByText(label).nextElementSibling).toHaveTextContent("n/d");
    }
    expect(screen.queryByText("Tab attivi")).not.toBeInTheDocument();
    expect(screen.queryByText("Stato operativo catturato")).not.toBeInTheDocument();
    expect(screen.queryByText("Filtri e parametri attivi")).not.toBeInTheDocument();
    expect(JSON.parse(preText("Snapshot UI completo"))).toEqual(ui.payload);
  });

  test("ignores non-array active tabs and non-object filters", () => {
    const ui = makeArtifact({
      id: "ui",
      artifact_type: "ui_snapshot",
      payload: { module_snapshot: { module: "catasto", active_tabs: "tab", filters: "x", entity: null } },
    });
    render(<WikiRequestArtifactsPanel {...buildProps({ artifacts: [ui] })} />);

    expect(screen.getByText("catasto")).toBeInTheDocument();
    expect(screen.queryByText("Tab attivi")).not.toBeInTheDocument();
    expect(screen.queryByText("Filtri e parametri attivi")).not.toBeInTheDocument();
  });

  test("renders module context, tabs, captured state and filters with download", () => {
    const onDownloadArtifact = vi.fn();
    // Fails only on the first serialization (the cell), so the full-payload <pre> still renders.
    let serializations = 0;
    const flaky = {
      toJSON() {
        serializations += 1;
        if (serializations === 1) throw new Error("boom");
        return "ok";
      },
    };
    const ui = makeArtifact({
      id: "ui",
      artifact_type: "ui_snapshot",
      payload: {
        module_snapshot: {
          module: "catasto",
          route_type: "detail",
          entity_id: 42,
          route_key: true,
          active_tabs: ["anagrafica", 3],
          entity: {
            owner_name: "Rossi",
            amounts: [1, null, "x"],
            nested: { a: 1 },
            flaky,
          },
          filters: { status_code: "open", year: 2026 },
        },
      },
    });
    const props = buildProps({ artifacts: [ui], onDownloadArtifact });
    const { rerender } = render(<WikiRequestArtifactsPanel {...props} />);

    const context = screen.getByText("Contesto modulo").parentElement as HTMLElement;
    expect(within(context).getByText("Modulo").nextElementSibling).toHaveTextContent("catasto");
    expect(within(context).getByText("Route").nextElementSibling).toHaveTextContent("detail");
    expect(within(context).getByText("Entity ID").nextElementSibling).toHaveTextContent("42");
    expect(within(context).getByText("Route Key").nextElementSibling).toHaveTextContent("true");
    const tabs = within(context).getByText("Tab attivi").nextElementSibling as HTMLElement;
    expect(Array.from(tabs.children).map((node) => node.textContent)).toEqual(["anagrafica", "3"]);

    const state = screen.getByText("Stato operativo catturato").parentElement as HTMLElement;
    expect(within(state).getByText("Owner Name").nextElementSibling).toHaveTextContent("Rossi");
    expect(within(state).getByText("Amounts").nextElementSibling).toHaveTextContent("1, n/d, x");
    expect(within(state).getByText("Nested").nextElementSibling).toHaveTextContent('{"a":1}');
    expect(within(state).getByText("Flaky").nextElementSibling).toHaveTextContent("[object Object]");

    const filters = screen.getByText("Filtri e parametri attivi").closest("div.rounded-2xl") as HTMLElement;
    expect(within(filters).getByText("Status Code: open")).toBeInTheDocument();
    expect(within(filters).getByText("Year: 2026")).toBeInTheDocument();
    const button = within(filters).getByRole("button", { name: "Scarica snapshot JSON" });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onDownloadArtifact).toHaveBeenCalledTimes(1);
    expect(onDownloadArtifact).toHaveBeenCalledWith(ui);

    rerender(<WikiRequestArtifactsPanel {...props} downloadingArtifactId="ui" />);
    expect(within(filters).getByRole("button", { name: "Download..." })).toBeDisabled();
  });
});
