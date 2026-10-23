import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import type { PoolRunStatus } from "@/components/elaborazioni/sister-credential-pool-controller";
import {
  SisterCredentialPoolView,
  type SisterCredentialPoolViewProps,
} from "@/components/elaborazioni/sister-credential-pool-view";
import type { SisterCredentialTestPhase, SisterCredentialTestProgress } from "@/lib/sister-credential-tests";
import type { ElaborazioneCredential } from "@/types/api";

function credential(id: string): ElaborazioneCredential {
  return {
    id,
    user_id: 1,
    label: `Profilo ${id}`,
    sister_username: `user-${id}`,
    convenzione: "CONVENZIONE",
    codice_richiesta: `CODE-${id}`,
    ufficio_provinciale: "ORISTANO Territorio",
    active: true,
    is_default: false,
    verified_at: null,
    created_at: "2026-08-20T08:00:00Z",
    updated_at: "2026-08-20T08:00:00Z",
  };
}

function progress(entries: Array<[string, SisterCredentialTestPhase]>): Record<string, SisterCredentialTestProgress> {
  return Object.fromEntries(
    entries.map(([credentialId, phase]) => [credentialId, { credentialId, phase, message: `Stato ${phase}`, result: null }]),
  );
}

function renderView(overrides: Partial<SisterCredentialPoolViewProps> = {}) {
  const props: SisterCredentialPoolViewProps = {
    credentials: [],
    selectedCredentialId: null,
    currentTestResult: null,
    embedded: false,
    controlsDisabled: false,
    bulkRunning: false,
    runStatus: "idle",
    progressById: {},
    singleTestingId: null,
    releaseBusy: false,
    resumeReleasedBusy: false,
    releasedBatchesCount: 0,
    onSelectCredential: vi.fn(),
    onMakeDefault: vi.fn(async () => undefined),
    onDeleteCredential: vi.fn(),
    onTestCredential: vi.fn(async () => undefined),
    onTestAll: vi.fn(async () => undefined),
    onCancel: vi.fn(),
    onReleaseSessions: vi.fn(async () => undefined),
    onReleaseCredential: vi.fn(async () => undefined),
    onResumeReleasedBatch: vi.fn(async () => undefined),
    ...overrides,
  };
  render(<SisterCredentialPoolView {...props} />);
  return props;
}

function bar(): HTMLElement {
  return screen.getByRole("progressbar", { name: "Avanzamento test credenziali SISTER" });
}

describe("SisterCredentialPoolView PoolProgress", () => {
  test("renders nothing while idle", () => {
    renderView({ credentials: [credential("a")], progressById: progress([["a", "success"]]) });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText(/completati$/)).not.toBeInTheDocument();
  });

  test.each<[PoolRunStatus, string, string | null, boolean]>([
    ["running", "Verifica sequenziale in corso", "Interrompi", false],
    ["stopping", "Interruzione in corso", "Interruzione...", true],
    ["completed", "Verifica del pool completata", null, false],
    ["cancelled", "Verifica del pool interrotta", null, false],
  ])("status %s shows title %s and cancel button %s", (runStatus, title, buttonName, disabled) => {
    const props = renderView({ runStatus, credentials: [credential("a")] });
    expect(screen.getByText(title)).toHaveClass("text-sm", "font-semibold", "text-[#173d2a]");
    expect(screen.queryByRole("button", { name: "Interrompi" })).toEqual(buttonName === "Interrompi" ? expect.anything() : null);
    expect(screen.queryByRole("button", { name: "Interruzione..." })).toEqual(buttonName === "Interruzione..." ? expect.anything() : null);
    if (buttonName) {
      const button = screen.getByRole("button", { name: buttonName });
      expect(button.disabled).toBe(disabled);
      expect(button).toHaveAttribute("type", "button");
      fireEvent.click(button);
      expect(props.onCancel).toHaveBeenCalledTimes(disabled ? 0 : 1);
    }
  });

  test("counts only terminal phases of any key", () => {
    const credentials = ["a", "b", "c", "d", "e", "f"].map(credential);
    renderView({
      runStatus: "completed",
      credentials,
      progressById: progress([["a", "success"], ["b", "queued"], ["c", "stopped"], ["d", "error"], ["x", "warning"]]),
    });
    expect(screen.getByText("3 credenziali testate su 6.")).toBeInTheDocument();
    expect(bar()).toHaveAttribute("aria-valuenow", "3");
    expect(bar()).toHaveAttribute("aria-valuemin", "0");
    expect(bar()).toHaveAttribute("aria-valuemax", "6");
    expect(bar().firstElementChild).toHaveStyle({ width: "50%" });
    expect(screen.getByText("3/6 completati")).toHaveClass("bg-white/90", "text-gray-600");
    expect(screen.getByText("1 autenticati")).toHaveClass("bg-emerald-100", "text-emerald-800");
    expect(screen.getByText("1 da controllare")).toHaveClass("bg-amber-100", "text-amber-900");
    expect(screen.getByText("1 falliti")).toHaveClass("bg-red-100", "text-red-800");
  });

  test.each<[number, number, string]>([
    [1, 3, "33%"],
    [2, 3, "67%"],
    [1, 8, "13%"],
  ])("rounds %i of %i to %s", (tested, total, width) => {
    const credentials = Array.from({ length: total }, (_, index) => credential(`c${index}`));
    const entries = credentials.slice(0, tested).map((item): [string, SisterCredentialTestPhase] => [item.id, "warning"]);
    renderView({ runStatus: "cancelled", credentials, progressById: progress(entries) });
    expect(bar().firstElementChild).toHaveStyle({ width });
    expect(screen.getByText(`${tested} da controllare`)).toBeInTheDocument();
    expect(screen.getByText("0 autenticati")).toBeInTheDocument();
  });

  test("uses zero percent with an empty pool", () => {
    renderView({ runStatus: "completed", credentials: [], progressById: progress([["ghost", "success"]]) });
    expect(bar().firstElementChild).toHaveStyle({ width: "0%" });
    expect(bar()).toHaveAttribute("aria-valuenow", "1");
    expect(screen.getByText("1/0 completati")).toBeInTheDocument();
  });

  test("names the first running credential in pool order", () => {
    renderView({
      runStatus: "running",
      credentials: ["a", "b", "c"].map(credential),
      progressById: progress([["c", "running"], ["b", "running"], ["a", "success"]]),
    });
    expect(screen.getByText("Account corrente: Profilo b. I test non vengono mai eseguiti in parallelo.")).toBeInTheDocument();
    expect(screen.queryByText(/credenziali testate su/)).not.toBeInTheDocument();
  });
});
