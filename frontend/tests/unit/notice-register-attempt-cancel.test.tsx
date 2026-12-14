import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RegisterTimeline } from "@/components/ruolo/notice-register/timeline";
import { evidenceFixture, jsonResponse } from "./notice-register-fixtures";

const active = { id: "attempt-1", channel: "raccomandata", tracking_code: "RR123", sent_at: "2024-07-10", source_system: "posta_online", source_key: "k1", registered_mail_id: "mail-1", cancelled_at: null };
const cancelled = {
  ...active, id: "attempt-2", tracking_code: "RR456", cancelled_at: "2026-12-14T10:00:00Z", cancelled_by: 7,
  cancelled_by_name: "Claudia", cancellation_reason: "Invio dell'Ufficio Riordino fondiario",
};

let writes: { url: string; body: { data: Record<string, unknown>; reason: string; expected_version: number } }[];
let writeStatus: number;
let attempts: unknown[];

beforeEach(() => {
  writes = []; writeStatus = 200; attempts = [active, cancelled];
  vi.stubGlobal("fetch", vi.fn(async (input: string, init: RequestInit) => {
    const url = new URL(input, "http://localhost");
    if (init.method) {
      writes.push({ url: url.pathname, body: JSON.parse(String(init.body)) });
      if (writeStatus !== 200) return jsonResponse({ detail: "La notifica perfezionata si basa su questa spedizione: rivedere prima la notifica" }, writeStatus);
      return jsonResponse({ document_id: "doc-1", resource_id: "attempt-1", version: 4 });
    }
    if (url.pathname.endsWith("/invii")) return jsonResponse({ items: attempts, total: attempts.length, page: 1, page_size: 10 });
    return jsonResponse({ items: [{ ...evidenceFixture, attempt_id: "attempt-2", attempt_cancelled: true }], total: 1, page: 1, page_size: 10 });
  }));
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function openAttempts(context?: { token: string; version: number; onSaved: () => void }) {
  render(<RegisterTimeline token="token" documentId="doc-1" context={context} editable={Boolean(context)} />);
  await screen.findByText("Fascicolo 42");
  fireEvent.click(screen.getByRole("button", { name: "invii" }));
  await screen.findByText("raccomandata | RR123");
}

describe("annullo spedizione nel registro", () => {
  it("marks evidence of a cancelled shipment", async () => {
    render(<RegisterTimeline token="token" documentId="doc-1" />);
    expect(await screen.findByText(/Legata a una spedizione annullata/)).toBeVisible();
  });

  it("shows a cancelled shipment struck through with author and reason, without actions for viewers", async () => {
    await openAttempts();
    expect(screen.getByText("Annullata")).toBeVisible();
    expect(screen.getByText("raccomandata | RR456").parentElement).toHaveClass("line-through");
    expect(screen.getByText(/da Claudia: Invio dell'Ufficio Riordino fondiario/)).toBeVisible();
    expect(screen.queryByText("Annulla spedizione registrata per errore")).toBeNull();
  });

  it("falls back to the operator id when the name is unknown", async () => {
    attempts = [{ ...cancelled, cancelled_by_name: null }];
    render(<RegisterTimeline token="token" documentId="doc-1" />);
    fireEvent.click(screen.getByRole("button", { name: "invii" }));
    expect(await screen.findByText(/da operatore #7/)).toBeVisible();
  });

  it("cancels an active shipment with a mandatory reason and the expected version", async () => {
    const onSaved = vi.fn();
    await openAttempts({ token: "token", version: 3, onSaved });
    expect(screen.getAllByText("Annulla spedizione registrata per errore")).toHaveLength(1);
    fireEvent.click(screen.getByText("Annulla spedizione registrata per errore"));
    const form = screen.getByRole("form", { name: "Annulla spedizione" });
    fireEvent.click(within(form).getByLabelText("Confermo che la spedizione non riguarda questo documento"));
    fireEvent.change(within(form).getByLabelText("Motivo della registrazione o correzione"), { target: { value: "Raccomandata del Riordino" } });
    fireEvent.submit(form);
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(writes).toEqual([{
      url: "/api/ruolo/tributi/registro-avvisi/doc-1/invii/attempt-1/annulla",
      body: { expected_version: 3, reason: "Raccomandata del Riordino", data: { confirmed: true } },
    }]);
  });

  it("shows the server refusal", async () => {
    writeStatus = 422;
    await openAttempts({ token: "token", version: 3, onSaved: vi.fn() });
    fireEvent.click(screen.getByText("Annulla spedizione registrata per errore"));
    const form = screen.getByRole("form", { name: "Annulla spedizione" });
    fireEvent.change(within(form).getByLabelText("Motivo della registrazione o correzione"), { target: { value: "Errore" } });
    fireEvent.submit(form);
    expect(await screen.findByRole("alert")).toHaveTextContent("rivedere prima la notifica");
  });
});
