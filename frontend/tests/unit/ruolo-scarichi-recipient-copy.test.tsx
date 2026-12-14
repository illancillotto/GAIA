import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CopyBadge, NoticeNumberCell, RecipientCopyAction } from "@/components/ruolo/scarichi/notice-copy-row";
import { sendable } from "@/components/ruolo/scarichi/notice-dispatch";
import { loadCopyPreview, NoticeRecipientCopy } from "@/components/ruolo/scarichi/notice-recipient-copy";
import type { ScarichiCopySource, ScarichiNotice } from "@/types/ruolo-scarichi";

const api = vi.hoisted(() => ({ readScarichi: vi.fn(), sendScarichi: vi.fn(), fetch: vi.fn() }));
vi.mock("@/lib/ruolo-scarichi-api", () => ({ readScarichi: api.readScarichi, sendScarichi: api.sendScarichi }));
vi.mock("@/lib/api", () => ({ getApiBaseUrl: () => "/api" }));
vi.mock("@/components/ruolo/notice-recipient/notice-recipient-picker", () => ({
  NoticeRecipientPicker: ({ onSelect }: { onSelect: (value: unknown) => void }) => <div>
    <button type="button" onClick={() => onSelect({ id: "s1", display_name: "Verdi Luigi", codice_fiscale: "VRDLGU70A01G113X", partita_iva: null })}>Scegli Verdi</button>
    <button type="button" onClick={() => onSelect({ id: "s2", display_name: "Ditta Erede", codice_fiscale: null, partita_iva: "01234567890" })}>Scegli Ditta</button>
  </div>,
}));

const DIGEST = "a".repeat(64);
const PATH = "/notices/n1/modifica";
const source = (fields: Partial<ScarichiCopySource> = {}): ScarichiCopySource => ({
  notice_id: "n1", number: "2026-0001", name: "Rossi Mario", tax_code: "RSSMRA80A01H501U", category: "privato", replaced_at: null, copies: [], ...fields,
});
const notice = (fields: Partial<ScarichiNotice> = {}): ScarichiNotice => ({
  id: "n1", notice_number: "2026-0001", register_document_id: null, tax_code: "RSSMRA80A01H501U", name: "Rossi Mario", total: "10.00",
  status: "final", sha256: DIGEST, protocol_reference: "1/2026", cancel_reason: null, positions: [], ...fields,
});
const ACCESS = { token: "t", canManage: true, canApprove: true, canUseUtenze: true };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", api.fetch);
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:copia"), revokeObjectURL: vi.fn() }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const pdf = (headers: Record<string, string> = { "X-Notice-SHA256": DIGEST }) => new Response(new Blob(["%PDF-1.4"]), { headers });

function open(value = source(), onSaved = vi.fn(), onClose = vi.fn()) {
  api.readScarichi.mockResolvedValue(value);
  render(<NoticeRecipientCopy token="t" noticeId="n1" onSaved={onSaved} onClose={onClose} />);
  return { onSaved, onClose };
}

describe("copia per destinatario degli avvisi definitivi", () => {
  it("previews the copy, saves it and retires the original, then adds another recipient", async () => {
    api.fetch.mockImplementation(async () => pdf());
    api.sendScarichi.mockResolvedValue({ notice_id: "c1", original_poste_pending: false });
    const { onSaved, onClose } = open();
    expect(screen.getByRole("status")).toHaveTextContent("Caricamento avviso");
    const panel = await screen.findByRole("region", { name: "Modifica destinatario dell'avviso 2026-0001" });
    expect(within(panel).getByText(/Intestatario: Rossi Mario/)).toBeVisible();
    expect(within(panel).getByRole("button", { name: "Genera anteprima" })).toBeDisabled();
    fireEvent.click(within(panel).getByRole("button", { name: "Scegli Ditta" }));
    expect(within(panel).getByText("01234567890")).toBeVisible();
    fireEvent.click(within(panel).getByRole("button", { name: "Cambia destinatario" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Scegli Verdi" }));
    fireEvent.change(within(panel).getByLabelText("Qualifica"), { target: { value: "coobligor" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Genera anteprima" }));
    expect(await screen.findByTitle("Anteprima PDF della copia")).toHaveAttribute("src", "blob:copia");
    expect(api.fetch).toHaveBeenCalledWith(`/api/ruolo/scarichi${PATH}/anteprima`, expect.objectContaining({
      method: "POST", body: JSON.stringify({ subject_id: "s1", role: "coobligor", confirm_category: false }),
    }));
    expect(screen.getByText(/ritira l'avviso originale/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Salva copia e ritira originale" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Registra il protocollo della copia"));
    expect(api.sendScarichi).toHaveBeenCalledWith("t", "POST", PATH, { subject_id: "s1", role: "coobligor", confirm_category: false, sha256: DIGEST });
    expect(onSaved).toHaveBeenCalled();

    api.readScarichi.mockResolvedValue(source({ replaced_at: "2026-12-14", copies: [
      { id: "c1", recipient_name: "Verdi Luigi", recipient_tax_code: "VRDLGU70A01G113X", recipient_role: "coobligor", status: "final" },
      { id: "c0", recipient_name: "Bianchi Anna", recipient_tax_code: "BNCNNA70A41G113Y", recipient_role: "heir", status: "cancelled" },
    ] }));
    fireEvent.click(screen.getByRole("button", { name: "Aggiungi un destinatario" }));
    const copies = await screen.findByRole("list", { name: "Copie già emesse" });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:copia");
    expect(within(copies).getAllByRole("listitem").map((row) => row.textContent)).toEqual(["Coobbligato: Verdi Luigi (VRDLGU70A01G113X)"]);
    fireEvent.click(screen.getByRole("button", { name: "Scegli Verdi" }));
    fireEvent.click(screen.getByRole("button", { name: "Genera anteprima" }));
    expect(await screen.findByText(/si aggiunge un destinatario/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("tells when the Poste letter of the original is still being removed", async () => {
    api.fetch.mockImplementation(async () => pdf());
    api.sendScarichi.mockResolvedValue({ notice_id: "c1", original_poste_pending: true });
    const { onClose } = open(source({ category: null }));
    fireEvent.click(await screen.findByRole("button", { name: "Scegli Verdi" }));
    fireEvent.click(screen.getByRole("button", { name: "Genera anteprima" }));
    fireEvent.click(await screen.findByRole("button", { name: "Salva copia e ritira originale" }));
    expect(await screen.findByText(/si sta eliminando su Posta Online/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("asks a Comune to be confirmed and shows the errors", async () => {
    api.fetch.mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Destinatario senza PEC" }), { status: 409 }));
    open(source({ category: "comune" }));
    fireEvent.click(await screen.findByRole("button", { name: "Scegli Verdi" }));
    const preview = screen.getByRole("button", { name: "Genera anteprima" });
    expect(preview).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/il contribuente è un Comune/));
    fireEvent.click(preview);
    expect(await screen.findByRole("alert")).toHaveTextContent("Destinatario senza PEC");
    expect(api.fetch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      body: JSON.stringify({ subject_id: "s1", role: "heir", confirm_category: true }),
    }));
  });

  it("refuses an unsigned or failing preview and reports a missing notice", async () => {
    api.fetch.mockResolvedValueOnce(pdf({})).mockResolvedValueOnce(new Response("no", { status: 500 }));
    const body = { subject_id: "s1", role: "heir" as const, confirm_category: false };
    await expect(loadCopyPreview("t", PATH, body)).rejects.toThrow("Impossibile verificare il PDF generato.");
    await expect(loadCopyPreview("t", PATH, body)).rejects.toThrow("Anteprima PDF non disponibile.");
    api.readScarichi.mockRejectedValue(new Error("Avviso non trovato"));
    render(<NoticeRecipientCopy token="t" noticeId="n1" onSaved={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Avviso non trovato");
  });

  it("ignores the answer of a closed panel", async () => {
    let resolve: (value: ScarichiCopySource) => void = () => undefined;
    api.readScarichi.mockReturnValue(new Promise((done) => { resolve = done; }));
    const { unmount } = render(<NoticeRecipientCopy token="t" noticeId="n1" onSaved={vi.fn()} onClose={vi.fn()} />);
    unmount();
    resolve(source());
    let reject: (error: Error) => void = () => undefined;
    api.readScarichi.mockReturnValue(new Promise((_, fail) => { reject = fail; }));
    render(<NoticeRecipientCopy token="t" noticeId="n1" onSaved={vi.fn()} onClose={vi.fn()} />).unmount();
    reject(new Error("tardi"));
    await Promise.resolve();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("copie nell'elenco degli avvisi", () => {
  const command = () => ({ busy: false, error: null, run: vi.fn(async (action: () => Promise<unknown>) => { await action(); }) });

  it("labels copies and replaced originals, and keeps replaced originals out of the dispatch", () => {
    const { rerender } = render(<CopyBadge notice={notice({ copy_of_id: "n0" })} />);
    expect(screen.getByText("Copia per destinatario")).toBeVisible();
    rerender(<CopyBadge notice={notice({ replaced_at: "2026-12-14" })} />);
    expect(screen.getByText("Sostituito dalle copie")).toBeVisible();
    rerender(<CopyBadge notice={notice()} />);
    expect(screen.queryByText(/Copia|Sostituito/)).toBeNull();
    rerender(<table><tbody><tr><NoticeNumberCell notice={notice({ copy_of_id: "n0" })} /></tr></tbody></table>);
    expect(screen.getByRole("cell")).toHaveClass("pl-6");
    rerender(<table><tbody><tr><NoticeNumberCell notice={notice({ notice_number: null })} /></tr></tbody></table>);
    expect(screen.getByRole("cell")).toHaveTextContent("—");
    expect(screen.getByRole("cell")).not.toHaveClass("pl-6");
    expect(sendable(notice())).toBe(true);
    expect(sendable(notice({ replaced_at: "2026-12-14" }))).toBe(false);
  });

  it("opens the copy editor on a final original and refreshes the list on save", async () => {
    api.readScarichi.mockResolvedValue(source());
    api.fetch.mockImplementation(async () => pdf());
    api.sendScarichi.mockResolvedValue({ notice_id: "c1", original_poste_pending: false });
    const run = command();
    render(<RecipientCopyAction notice={notice()} access={ACCESS} command={run} />);
    const toggle = screen.getByRole("button", { name: "Modifica destinatario" });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(await screen.findByRole("button", { name: "Scegli Verdi" }));
    fireEvent.click(screen.getByRole("button", { name: "Genera anteprima" }));
    fireEvent.click(await screen.findByRole("button", { name: "Salva copia e ritira originale" }));
    await waitFor(() => expect(run.run).toHaveBeenCalled());
    fireEvent.click(screen.getAllByRole("button", { name: "Chiudi" })[0]);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("shows the action only to approvers with Utenze, on final originals", () => {
    const run = command();
    const { rerender, container } = render(<RecipientCopyAction notice={notice({ replaced_at: "2026-12-14" })} access={ACCESS} command={run} />);
    expect(screen.getByRole("button", { name: "Aggiungi un destinatario" })).toBeVisible();
    rerender(<RecipientCopyAction notice={notice()} access={{ ...ACCESS, canUseUtenze: false }} command={run} />);
    expect(screen.getByText(/Serve l'accesso a Utenze/)).toBeVisible();
    for (const value of [notice({ status: "draft" }), notice({ copy_of_id: "n0" })]) {
      rerender(<RecipientCopyAction notice={value} access={ACCESS} command={run} />);
      expect(container).toBeEmptyDOMElement();
    }
    rerender(<RecipientCopyAction notice={notice()} access={{ ...ACCESS, canApprove: false }} command={run} />);
    expect(container).toBeEmptyDOMElement();
  });
});
