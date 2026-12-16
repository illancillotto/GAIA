import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HolderCell, NoticeHolder } from "@/components/ruolo/scarichi/holder";
import type { ScarichiHolder, ScarichiRecipient } from "@/types/ruolo-scarichi";

const api = vi.hoisted(() => ({ sendScarichi: vi.fn(async () => ({})), readScarichi: vi.fn() }));
vi.mock("@/lib/ruolo-scarichi-api", () => api);
vi.mock("@/components/ruolo/notice-recipient/notice-recipient-picker", () => ({
  NoticeRecipientPicker: ({ onSelect }: { onSelect: (value: unknown) => void }) => <div>
    <button type="button" onClick={() => onSelect({ id: "s1", display_name: "Verdi Luigi", codice_fiscale: "VRDLGU70A01G113X", partita_iva: null })}>Scegli Verdi</button>
    <button type="button" onClick={() => onSelect({ id: "s2", display_name: "Ditta Erede", codice_fiscale: null, partita_iva: "01234567890" })}>Scegli Ditta</button>
  </div>,
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const row = (fields: Partial<ScarichiRecipient> = {}): ScarichiRecipient => ({
  tax_code: "RSSMRA80A01H501U", name: "Rossi Mario", subject_id: null, pec: null, utenze_pec: null, utenze_email: null, pec_status: "unlinked",
  address: null, city: null, cap: null, province: null, postal_ready: false, suggested_province: null,
  attachments: { detail: 0, map: 0, other: 0 }, hold_reason: null, extra_pecs: [], category: "privato", holder: null, ...fields,
});
const holder: ScarichiHolder = {
  id: "h1", tax_code: "RSSMRA80A01H501U", subject_id: "s1", role: "heir", reason: "Successione", state: "active", actor_id: 1,
  created_at: "2026-12-14", revoked_by: null, revoked_at: null, revoke_reason: null, name: "Verdi Luigi", recipient_tax_code: "VRDLGU70A01G113X",
  pec: "erede@example.test", email: null, address: "VIA EREDE 5, 09170 ORISTANO OR", postal_problems: [], reachable: true,
};
const ACCESS = { token: "t", canManage: true, canApprove: true, canUseUtenze: true };

function command() {
  return { busy: false, error: null, run: vi.fn(async (action: () => Promise<unknown>) => { await action(); }) };
}

function show(value: ScarichiRecipient, access = ACCESS, run = command()) {
  render(<table><tbody><tr><HolderCell row={value} access={access} command={run} /></tr></tbody></table>);
  return run;
}

describe("intestazione degli avvisi", () => {
  it("assigns an heir chosen in Utenze with qualification and reason", async () => {
    show(row());
    expect(screen.getByText("Intestatario")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Intesta a un destinatario" }));
    const form = screen.getByRole("form", { name: "Intestazione degli avvisi di Rossi Mario" });
    expect(within(form).getByRole("button", { name: "Salva l'intestazione" })).toBeDisabled();
    expect(within(form).queryByRole("checkbox")).toBeNull();
    fireEvent.click(within(form).getByRole("button", { name: "Scegli Ditta" }));
    expect(within(form).getByText("01234567890")).toBeInTheDocument();
    fireEvent.click(within(form).getByRole("button", { name: "Cambia" }));
    fireEvent.click(within(form).getByRole("button", { name: "Scegli Verdi" }));
    fireEvent.change(within(form).getByLabelText("Qualifica"), { target: { value: "coobligor" } });
    fireEvent.change(within(form).getByLabelText("Motivo"), { target: { value: " Coobbligo " } });
    fireEvent.click(within(form).getByRole("button", { name: "Salva l'intestazione" }));
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/recipients/RSSMRA80A01H501U/holder", {
      subject_id: "s1", role: "coobligor", reason: "Coobbligo", confirm_category: false,
    }));
    await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
  });

  it("asks a Comune or another body to be confirmed and can be closed", () => {
    show(row({ category: "ente" }));
    fireEvent.click(screen.getByRole("button", { name: "Intesta a un destinatario" }));
    expect(screen.getByLabelText("Confermo: il contribuente è un altro ente, non un privato")).toBeRequired();
    fireEvent.click(screen.getByRole("button", { name: "Annulla" }));
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("sends the confirmation of a Comune", async () => {
    show(row({ category: "comune" }));
    fireEvent.click(screen.getByRole("button", { name: "Intesta a un destinatario" }));
    fireEvent.click(screen.getByRole("button", { name: "Scegli Verdi" }));
    fireEvent.change(screen.getByLabelText("Motivo"), { target: { value: "Nuovo ente" } });
    fireEvent.click(screen.getByLabelText("Confermo: il contribuente è un Comune, non un privato"));
    fireEvent.click(screen.getByRole("button", { name: "Salva l'intestazione" }));
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", "/recipients/RSSMRA80A01H501U/holder", {
      subject_id: "s1", role: "heir", reason: "Nuovo ente", confirm_category: true,
    }));
  });

  it("shows and revokes the active holder", async () => {
    show(row({ holder }));
    expect(screen.getByText("Erede")).toBeInTheDocument();
    expect(screen.getByText("PEC: erede@example.test")).toBeInTheDocument();
    expect(screen.getByText("Motivo: Successione")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Intesta a un destinatario" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ritira intestazione" }));
    fireEvent.change(screen.getByLabelText("Motivazione: Ritira intestazione"), { target: { value: "errore" } });
    fireEvent.click(screen.getByRole("button", { name: "Conferma ritira intestazione" }));
    await waitFor(() => expect(api.sendScarichi).toHaveBeenCalledWith("t", "DELETE", "/holders/h1", { reason: "errore" }));
  });

  it("warns about an unreachable holder and hides the commands without permission", () => {
    const unreachable = { ...holder, pec: null, address: "", postal_problems: ["cap: servono 5 cifre"], reachable: false };
    show(row({ holder: unreachable, category: null }), { ...ACCESS, canApprove: false });
    expect(screen.getByText("PEC: nessuna in Utenze")).toBeInTheDocument();
    expect(screen.getByText("Indirizzo mancante")).toBeInTheDocument();
    expect(screen.getByText("Senza PEC e con indirizzo incompleto: cap: servono 5 cifre")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("needs no confirmation for an unclassified taxpayer", () => {
    show(row({ category: undefined }));
    fireEvent.click(screen.getByRole("button", { name: "Intesta a un destinatario" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("needs Utenze to choose the holder", () => {
    show(row({ holder: undefined }), { ...ACCESS, canUseUtenze: false });
    expect(screen.getByText("Serve l'accesso a Utenze per scegliere il destinatario.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names the holder printed on a notice", () => {
    const { container } = render(<NoticeHolder name={null} />);
    expect(container).toBeEmptyDOMElement();
    render(<NoticeHolder name="Verdi Luigi" qualification="in qualità di erede di Rossi Mario" />);
    expect(screen.getByText("Intestato a Verdi Luigi, in qualità di erede di Rossi Mario")).toBeInTheDocument();
  });
});
