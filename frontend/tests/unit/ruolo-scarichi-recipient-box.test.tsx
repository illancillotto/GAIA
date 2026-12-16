import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RecipientBoxCell } from "@/components/ruolo/scarichi/recipient-box";
import type { RecipientBox, ScarichiRecipient } from "@/types/ruolo-scarichi";

const api = vi.hoisted(() => ({ sendScarichi: vi.fn(async () => ({})) }));
vi.mock("@/lib/ruolo-scarichi-api", () => api);

const BOX: RecipientBox = {
  id: "b1", tax_code: "CF1", text: "SOCIETÀ FINTA\nIn persona del liquidatore pro tempore", reason: "ufficio", state: "active",
  actor_id: 1, created_at: "2026-12-15", revoked_by: null, revoked_at: null, revoke_reason: null,
};
const row = (box: RecipientBox | null) => ({ tax_code: "CF1", name: "Finta", extra_pecs: [], recipient_box: box }) as unknown as ScarichiRecipient;
const command = { busy: false, run: vi.fn(async (action: () => Promise<unknown>) => { await action(); }) };

function show(box: RecipientBox | null, canApprove = true) {
  render(<table><tbody><tr><RecipientBoxCell row={row(box)} token="t" canApprove={canApprove} command={command as never} /></tr></tbody></table>);
}

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("riquadro destinatario", () => {
  it("reads the card when no box is written and hides the buttons without approval", () => {
    show(null, false);
    expect(screen.getByText("Dalla scheda")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("writes a box with its reason", async () => {
    show(null);
    fireEvent.click(screen.getByRole("button", { name: "Scrivi riquadro" }));
    const form = screen.getByRole("form", { name: "Riquadro destinatario di Finta" });
    fireEvent.change(within(form).getByLabelText("Righe del riquadro"), { target: { value: "FINTA\nCF1" } });
    fireEvent.change(within(form).getByLabelText("Motivo"), { target: { value: " decisione " } });
    fireEvent.submit(form);
    await vi.waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "PUT", "/recipients/CF1/box", { text: "FINTA\nCF1", reason: "decisione" }));
    await vi.waitFor(() => expect(screen.queryByRole("form")).toBeNull());
  });

  it("shows, edits and revokes the active box", async () => {
    show(BOX);
    expect(screen.getByText(/In persona del liquidatore/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Modifica riquadro" }));
    expect((screen.getByLabelText("Righe del riquadro") as HTMLTextAreaElement).value).toBe(BOX.text);
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    fireEvent.click(screen.getByRole("button", { name: "Ritira riquadro" }));
    fireEvent.change(screen.getByLabelText("Motivazione: Ritira riquadro"), { target: { value: "errore" } });
    fireEvent.click(screen.getByRole("button", { name: "Conferma ritira riquadro" }));
    await vi.waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "DELETE", "/recipient-boxes/b1", { reason: "errore" }));
  });
});
