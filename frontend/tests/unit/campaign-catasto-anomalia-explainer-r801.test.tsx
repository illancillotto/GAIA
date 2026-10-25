import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { CatastoAnomaliaExplainer } from "@/components/catasto/catasto-anomalia-explainer";
import type { CatastoAnomaliaExplanation } from "@/lib/catasto-anomalie";

const mocks = vi.hoisted(() => ({
  explain: vi.fn(),
  describe: vi.fn(),
}));

vi.mock("@/lib/catasto-anomalie", () => ({
  explainCatastoAnomalia: mocks.explain,
  describeCatastoAnomalia: mocks.describe,
}));

const SECTION_CLASS = "rounded-2xl border border-[#d9dfd6] bg-white p-5";
const SECTION_TITLE_CLASS = "text-[11px] font-semibold uppercase tracking-[0.18em] text-[#5f7d68]";

function explanation(overrides: Partial<CatastoAnomaliaExplanation> = {}): CatastoAnomaliaExplanation {
  return {
    title: "Titolo spiegazione",
    summary: "Sintesi semplice",
    whyItHappened: "Motivo del controllo",
    calculations: [
      { label: "Scostamento", value: "12 mq" },
      { label: "Percentuale", value: "5%" },
    ],
    checks: ["Verifica A", "Verifica B"],
    resolutionTips: ["Suggerimento A"],
    ...overrides,
  };
}

function sectionTitles(): string[] {
  return Array.from(document.querySelectorAll("section")).map((section) => {
    expect(section.className).toBe(SECTION_CLASS);
    const title = section.firstElementChild as HTMLElement;
    expect(title.tagName).toBe("P");
    expect(title.className).toBe(SECTION_TITLE_CLASS);
    return title.textContent ?? "";
  });
}

beforeEach(() => {
  mocks.explain.mockReturnValue(explanation());
  mocks.describe.mockReturnValue("Dettaglio strutturato");
  document.body.style.overflow = "auto";
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("CatastoAnomaliaExplainer", () => {
  test("renders the default trigger and opens the full explanation", () => {
    const anomalia = { tipo: "VAL-01-sup_eccede", descrizione: "Descrizione anomalia", dati_json: { delta_mq: 12 } };
    render(<CatastoAnomaliaExplainer anomalia={anomalia} />);

    const trigger = screen.getByRole("button", { name: "Approfondisci" });
    expect(trigger.className).toBe("text-xs font-medium text-[#1D4E35] underline underline-offset-2");
    expect(trigger.getAttribute("type")).toBe("button");
    expect(document.querySelector("section")).toBeNull();
    expect(mocks.explain).toHaveBeenCalledWith(anomalia);

    fireEvent.click(trigger);

    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByText("Approfondimento anomalia").className).toBe(
      "text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]",
    );
    expect(screen.getByRole("heading", { level: 2, name: "Titolo spiegazione" })).toBeTruthy();
    expect(screen.getByText("Descrizione anomalia").className).toBe("mt-2 text-sm text-gray-500");
    expect(mocks.describe).toHaveBeenCalledWith(anomalia);

    expect(sectionTitles()).toEqual([
      "Spiegazione semplice",
      "Dettaglio rilevato",
      "Numeri del controllo",
      "Cosa verificare",
      "Come si risolve di solito",
    ]);
    const container = document.querySelector("section")?.parentElement as HTMLElement;
    expect(container.className).toBe("space-y-5 overflow-y-auto bg-[#f6f8f6] px-6 py-6");

    expect(screen.getByText("Sintesi semplice").className).toBe("mt-2 text-base font-semibold text-slate-950");
    expect(screen.getByText("Motivo del controllo").className).toBe("mt-3 text-sm leading-6 text-slate-600");
    expect(screen.getByText("Dettaglio strutturato").className).toBe("mt-2 text-sm leading-6 text-slate-700");

    const calcLabel = screen.getByText("Scostamento");
    expect(calcLabel.className).toBe("text-xs uppercase tracking-[0.16em] text-slate-400");
    expect(screen.getByText("12 mq").className).toBe("mt-2 text-xl font-semibold text-slate-600");
    expect(calcLabel.parentElement?.className).toBe("rounded-2xl bg-slate-50 p-4");
    expect(calcLabel.parentElement?.parentElement?.className).toBe("mt-4 grid gap-3 sm:grid-cols-2");
    expect(screen.getByText("5%")).toBeTruthy();

    for (const check of ["Verifica A", "Verifica B"]) {
      const item = screen.getByText(check);
      expect(item.tagName).toBe("DIV");
      expect(item.className).toBe("rounded-2xl bg-emerald-50/70 px-4 py-3 text-sm text-slate-700");
      expect(item.parentElement?.className).toBe("mt-4 space-y-3");
    }
    const tip = screen.getByText("Suggerimento A");
    expect(tip.tagName).toBe("DIV");
    expect(tip.className).toBe("rounded-2xl bg-amber-50/70 px-4 py-3 text-sm text-slate-700");
    expect(tip.parentElement?.className).toBe("mt-4 space-y-3");
  });

  test("omits the optional sections and falls back to the anomaly type", () => {
    mocks.explain.mockReturnValue(explanation({ calculations: [], checks: [], resolutionTips: [] }));
    render(<CatastoAnomaliaExplainer anomalia={{ tipo: "TIPO-X", descrizione: null }} open />);

    expect(sectionTitles()).toEqual(["Spiegazione semplice", "Dettaglio rilevato", "Cosa verificare"]);
    const checksTitle = screen.getByText("Cosa verificare");
    expect((checksTitle.nextElementSibling as HTMLElement).className).toBe("mt-4 space-y-3");
    expect(checksTitle.nextElementSibling?.childElementCount).toBe(0);
    expect(screen.getByText("TIPO-X").className).toBe("mt-2 text-sm text-gray-500");
  });

  test("closes an uncontrolled dialog from overlay, close button and Escape", () => {
    const onOpenChange = vi.fn();
    render(
      <CatastoAnomaliaExplainer
        anomalia={{ tipo: "VAL-03-cf_mancante" }}
        buttonClassName="custom-class"
        buttonLabel="Dettagli"
        onOpenChange={onOpenChange}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Dettagli" });
    expect(trigger.className).toBe("custom-class");

    fireEvent.click(trigger);
    const overlay = screen.getByRole("button", { name: "Chiudi approfondimento anomalia" });
    expect(overlay.className).toBe("absolute inset-0 cursor-default");
    fireEvent.click(overlay);
    expect(document.querySelector("section")).toBeNull();
    expect(document.body.style.overflow).toBe("auto");

    fireEvent.click(trigger);
    const close = screen.getByRole("button", { name: "Chiudi" });
    expect(close.className).toBe("btn-secondary");
    fireEvent.click(close);
    expect(document.querySelector("section")).toBeNull();

    fireEvent.click(trigger);
    fireEvent.keyDown(window, { key: "Enter" });
    expect(document.querySelector("section")).not.toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.querySelector("section")).toBeNull();
    expect(document.body.style.overflow).toBe("auto");

    expect(onOpenChange.mock.calls).toEqual([[true], [false], [true], [false], [true], [false]]);
  });

  test("delegates state when controlled and hides the trigger", () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <CatastoAnomaliaExplainer anomalia={{ tipo: "VAL-03-cf_mancante" }} hideButton open onOpenChange={onOpenChange} />,
    );
    expect(screen.queryByRole("button", { name: "Approfondisci" })).toBeNull();
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(document.querySelector("section")).not.toBeNull();

    rerender(
      <CatastoAnomaliaExplainer anomalia={{ tipo: "VAL-03-cf_mancante" }} hideButton open={false} onOpenChange={onOpenChange} />,
    );
    expect(document.querySelector("section")).toBeNull();
    expect(document.body.style.overflow).toBe("auto");
  });

  test("works without an onOpenChange callback", () => {
    render(<CatastoAnomaliaExplainer anomalia={{ tipo: "VAL-03-cf_mancante" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Approfondisci" }));
    expect(document.querySelector("section")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(document.querySelector("section")).toBeNull();
  });
});
