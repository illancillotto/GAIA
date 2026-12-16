import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { RegisteredMailAssociationModal } from "@/components/ruolo/registered-mail-association-modal";
import { RegisteredMailsAccess, RegisteredMailsConsole } from "@/components/ruolo/registered-mails-console";
import type { RuoloTributiAvvisoListItemResponse, RuoloTributiRegisteredMailResponse } from "@/types/ruolo";

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  listTributiAvvisi: vi.fn(),
  listTributiRegisteredMails: vi.fn(),
  getTributiRegisteredMailSummary: vi.fn(),
  getRegisteredMailCampaignPreview: vi.fn(),
  checkRegisteredMailReferences: vi.fn(),
  updateTributiRegisteredMailAssociation: vi.fn(),
  updateRegisteredMailCategory: vi.fn(),
  useSessionBootstrap: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/ruolo-api", () => ({
  listTributiAvvisi: mocks.listTributiAvvisi,
  listTributiRegisteredMails: mocks.listTributiRegisteredMails,
}));

vi.mock("@/lib/registered-mail-api", () => ({
  getTributiRegisteredMailSummary: mocks.getTributiRegisteredMailSummary,
  getRegisteredMailCampaignPreview: mocks.getRegisteredMailCampaignPreview,
  checkRegisteredMailReferences: mocks.checkRegisteredMailReferences,
  updateTributiRegisteredMailAssociation: mocks.updateTributiRegisteredMailAssociation,
  updateRegisteredMailCategory: mocks.updateRegisteredMailCategory,
}));

vi.mock("@/lib/use-session-bootstrap", () => ({
  useSessionBootstrap: mocks.useSessionBootstrap,
}));

function registeredMail(
  overrides: Partial<RuoloTributiRegisteredMailResponse> = {},
): RuoloTributiRegisteredMailResponse {
  return {
    id: "mail-1",
    import_job_id: "job-1",
    avviso_id: "avviso-1",
    subject_id: "subject-1",
    source_system: "poste-online",
    source_shipment_id: "SHP-001",
    recipient_index: 0,
    shipment_name: "Spedizione Rossi",
    service: "Raccomandata",
    status_label: "Consegnata",
    sent_at: "2026-07-20T00:00:00Z",
    recipient_name: "ROSSI MARIO",
    recipient_address: "VIA ROMA 1",
    recipient_city: "URAS",
    recipient_province: "OR",
    recipient_zipcode: "09099",
    tracking_number: "TRK001",
    price_amount: 6.5,
    annualita_json: [2024],
    match_status: "matched",
    match_score: 96,
    match_reason: "codice fiscale e indirizzo",
    anomaly_key: null,
    recovery_status: "recovered",
    recovered_payment_id: "pay-1",
    raw_payload_json: null,
    created_at: "2026-07-20T00:00:00Z",
    updated_at: "2026-07-20T00:00:00Z",
    ...overrides,
  };
}

function avviso(overrides: Partial<RuoloTributiAvvisoListItemResponse> = {}): RuoloTributiAvvisoListItemResponse {
  return {
    id: "avviso-1",
    codice_cnc: "CNC-1",
    anno_tributario: 2022,
    subject_id: "subject-1",
    codice_fiscale_raw: "RSSMRA80A01H501Z",
    nominativo_raw: "ROSSI MARIO",
    codice_utenza: "UT-1",
    importo_totale_euro: 100,
    paid_amount: 0,
    saldo_amount: 100,
    payment_status: "unpaid",
    workflow_status: null,
    last_payment_at: null,
    capacitas_url: null,
    capacitas_avviso_code: null,
    display_name: "ROSSI MARIO",
    is_linked: true,
    notes_count: 0,
    annuality_manager_key: null,
    annuality_manager_label: null,
    calculation_policy: null,
    reminder_enabled: false,
    ...overrides,
  };
}

async function flushDebounce(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 380));
}

describe("RegisteredMailsConsole", () => {
  beforeEach(() => {
    mocks.getStoredAccessToken.mockReset();
    mocks.listTributiAvvisi.mockReset();
    mocks.listTributiRegisteredMails.mockReset();
    mocks.getTributiRegisteredMailSummary.mockReset();
    mocks.getRegisteredMailCampaignPreview.mockReset();
    mocks.getRegisteredMailCampaignPreview.mockResolvedValue({ campaign: "historical_poste_2022_2023", created_before: "", expected_years: [2022, 2023], read_only: true, total: 0, counts: {}, items: [] });
    mocks.getTributiRegisteredMailSummary.mockResolvedValue({ total: 2307, associated: 113, anomalies: 2194 });
    mocks.updateTributiRegisteredMailAssociation.mockReset();
    mocks.useSessionBootstrap.mockReset();
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.useSessionBootstrap.mockReturnValue({
      status: "ready",
      token: "token",
      currentUser: { role: "admin", enabled_modules: ["ruolo"] },
      grantedSectionKeys: ["ruolo.tributi.view", "ruolo.tributi.manage_status"],
    });
  });

  test("loads registered mails, filters anomalies and paginates", async () => {
    mocks.listTributiRegisteredMails
      .mockResolvedValueOnce({
        items: [
          registeredMail(),
          registeredMail({
            id: "mail-2",
            avviso_id: null,
            source_shipment_id: "SHP-002",
            recipient_name: null,
            shipment_name: null,
            recipient_address: null,
            recipient_city: null,
            tracking_number: null,
            sent_at: null,
            price_amount: null,
            match_status: "unmatched",
            match_score: null,
            match_reason: null,
            anomaly_key: "no_candidate",
            recovery_status: "pending",
          }),
          registeredMail({
            id: "mail-3",
            avviso_id: null,
            source_shipment_id: "SHP-003",
            match_status: "ambiguous",
            match_reason: "piu candidati compatibili",
            recovery_status: "not_applicable",
          }),
        ],
        total: 30,
        page: 1,
        page_size: 25,
      })
      .mockResolvedValueOnce({ items: [], total: 30, page: 2, page_size: 25 })
      .mockResolvedValueOnce({ items: [], total: 30, page: 1, page_size: 25 })
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, page_size: 25 })
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, page_size: 25 })
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, page_size: 25 });

    render(<RegisteredMailsConsole className="extra-class" />);
    await flushDebounce();

    await screen.findByText("Pagina 1 · 3 elementi mostrati su 30");
    expect(screen.getByText("Associati totali").nextElementSibling).toHaveTextContent("113");
    expect(screen.getByText("Anomalie totali").nextElementSibling).toHaveTextContent("2194");
    expect(screen.getAllByText("ROSSI MARIO").length).toBeGreaterThan(0);
    expect(screen.getByText("Destinatario non letto")).toBeInTheDocument();
    expect(screen.getAllByText("Tracking TRK001").length).toBeGreaterThan(0);
    expect(screen.getByText("Tracking -")).toBeInTheDocument();
    expect(screen.getByText("Associata")).toBeInTheDocument();
    expect(screen.getByText("Non associata")).toBeInTheDocument();
    expect(screen.getByText("Ambigua")).toBeInTheDocument();
    expect(screen.getByText("Recuperata")).toBeInTheDocument();
    expect(screen.getAllByText("Da recuperare").length).toBeGreaterThan(0);
    expect(screen.getByText("Non applicabile")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apri avviso" }));
    const dialog = screen.getByRole("dialog", { name: "Dettaglio avviso" });
    expect(within(dialog).getByRole("link", { name: "Apri pagina" })).toHaveAttribute("href", "/ruolo/avvisi/avviso-1");
    expect(dialog.querySelector("iframe")).toHaveAttribute("src", "/ruolo/avvisi/avviso-1?embedded=1");
    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Apri avviso" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByText("Non associato").length).toBeGreaterThan(0);
    expect(screen.getByText("Pagina 1 · 3 elementi mostrati su 30")).toBeInTheDocument();

    const footer = screen.getByText(/Pagina 1/).closest("div")?.parentElement;
    expect(footer).not.toBeNull();
    fireEvent.click(within(footer as HTMLElement).getByRole("button", { name: "Raccomandate successiva" }));
    await waitFor(() =>
      expect(mocks.listTributiRegisteredMails).toHaveBeenLastCalledWith("token", expect.objectContaining({ page: 2 })),
    );
    await screen.findByText("Pagina 2 · 0 elementi mostrati su 30");
    expect(screen.getByText("Associati totali").nextElementSibling).toHaveTextContent("113");
    fireEvent.click(screen.getByRole("button", { name: "Raccomandate precedente" }));
    await waitFor(() =>
      expect(mocks.listTributiRegisteredMails).toHaveBeenLastCalledWith("token", expect.objectContaining({ page: 1 })),
    );

    fireEvent.change(screen.getByPlaceholderText("Destinatario, tracking, indirizzo, atto, codice fiscale..."), {
      target: { value: "Ro" },
    });
    await flushDebounce();
    expect(mocks.listTributiRegisteredMails).toHaveBeenLastCalledWith(
      "token",
      expect.objectContaining({ anomalies_only: false, page: 1, page_size: 25, q: undefined }),
    );

    fireEvent.change(screen.getByPlaceholderText("Destinatario, tracking, indirizzo, atto, codice fiscale..."), {
      target: { value: "Rossi" },
    });
    fireEvent.change(screen.getByDisplayValue("Tutti i match"), { target: { value: "ambiguous" } });
    fireEvent.change(screen.getByDisplayValue("Tutti recuperi"), { target: { value: "not_applicable" } });
    fireEvent.click(screen.getByLabelText("Solo anomalie"));
    await flushDebounce();
    expect(mocks.listTributiRegisteredMails).toHaveBeenLastCalledWith(
      "token",
      expect.objectContaining({
        anomalies_only: true,
        match_status: "ambiguous",
        q: "Rossi",
        recovery_status: "not_applicable",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Aggiorna raccomandate" }));
    await waitFor(() => expect(mocks.listTributiRegisteredMails).toHaveBeenCalledTimes(6));
  });

  test("renders empty state and skips API calls without a token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);

    render(<RegisteredMailsConsole />);
    await flushDebounce();

    expect(mocks.listTributiRegisteredMails).not.toHaveBeenCalled();
    expect(screen.getByText("Nessuna raccomandata trovata")).toBeInTheDocument();
  });

  test("shows API errors", async () => {
    mocks.listTributiRegisteredMails.mockRejectedValueOnce(new Error("errore backend"));

    render(<RegisteredMailsConsole />);
    await flushDebounce();

    expect(await screen.findByText("errore backend")).toBeInTheDocument();
  });

  test("shows fallback error text for non-error failures and unknown statuses", async () => {
    mocks.listTributiRegisteredMails
      .mockRejectedValueOnce("bad")
      .mockResolvedValueOnce({
        items: [
          registeredMail({
            id: "mail-unknown",
            avviso_id: null,
            match_status: "custom_match",
            match_reason: null,
            anomaly_key: null,
            recovery_status: "custom_recovery",
          }),
        ],
        total: 1,
        page: 1,
        page_size: 25,
      });

    render(<RegisteredMailsConsole />);
    await flushDebounce();

    expect(await screen.findByText("Errore caricamento raccomandate Poste Online")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Aggiorna raccomandate" }));

    expect(await screen.findByText("custom_match")).toBeInTheDocument();
    expect(screen.getByText("custom_recovery")).toBeInTheDocument();
    expect(screen.getByText("Score 96 · nessuna nota")).toBeInTheDocument();
  });

  test("opens matching modal, associates a candidate and updates the row", async () => {
    const unmatched = registeredMail({
      avviso_id: null,
      match_status: "ambiguous",
      raw_payload_json: { candidate_avviso_ids: ["avviso-1", 42] },
    });
    const updated = registeredMail({ match_reason: "Associazione manuale impostata dall'operatore" });
    mocks.listTributiRegisteredMails
      .mockResolvedValueOnce({
        items: [unmatched, registeredMail({ id: "mail-other", source_shipment_id: "SHP-OTHER" })],
        total: 2,
        page: 1,
        page_size: 25,
      })
      .mockResolvedValue({
        items: [updated, registeredMail({ id: "mail-other", source_shipment_id: "SHP-OTHER" })],
        total: 2,
        page: 1,
        page_size: 25,
      });
    mocks.listTributiAvvisi.mockResolvedValue({
      items: [avviso(), avviso({ id: "avviso-2", display_name: null, nominativo_raw: null, codice_fiscale_raw: null, codice_utenza: null, importo_totale_euro: null })],
      total: 2,
      page: 1,
      page_size: 20,
    });
    mocks.updateTributiRegisteredMailAssociation.mockResolvedValue(updated);

    render(<RegisteredMailsConsole canEdit token="token" />);
    await flushDebounce();
    fireEvent.click(await screen.findByRole("button", { name: "Associa manualmente" }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await waitFor(() => expect(mocks.listTributiAvvisi).toHaveBeenCalledWith("token", expect.objectContaining({ q: "ROSSI MARIO" })));
    expect(screen.getByText("Candidato automatico")).toBeInTheDocument();
    expect(screen.getAllByText("Non pagato")).toHaveLength(2);
    expect(screen.getByText("Nominativo assente")).toBeInTheDocument();
    expect(screen.getByText(/CF assente/)).toBeInTheDocument();
    expect(screen.getAllByText("-").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("checkbox", { name: /ROSSI MARIO/ }));
    fireEvent.click(screen.getByRole("button", { name: "Conferma 1 avvisi" }));
    await waitFor(() =>
      expect(mocks.updateTributiRegisteredMailAssociation).toHaveBeenCalledWith("token", "mail-1", { avviso_ids: ["avviso-1"] }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(mocks.getTributiRegisteredMailSummary).toHaveBeenCalledTimes(2));
    expect(screen.getAllByRole("button", { name: "Cambia associazione" })).toHaveLength(2);
    expect(screen.getByText(/Associazione manuale impostata/)).toBeInTheDocument();
  });

  test("shows payment and rateization statuses separately in manual matching", async () => {
    mocks.listTributiAvvisi.mockResolvedValue({
      items: [
        avviso({ id: "paid", payment_status: "paid", calculation_policy_name: "inCASS rateizzazione" }),
        avviso({ id: "partial", payment_status: "partial", workflow_status: "rateizzato" }),
        avviso({ id: "overpaid", payment_status: "overpaid", workflow_status: "contestato" }),
        avviso({ id: "review", payment_status: "to_review" }),
      ],
      total: 4,
      page: 1,
      page_size: 20,
    });

    render(<RegisteredMailAssociationModal mail={registeredMail()} token="token" onClose={vi.fn()} onSaved={vi.fn()} />);

    const [paid, partial, overpaid, review] = await screen.findAllByRole("checkbox");
    expect(within(paid).getByText("Pagato")).toBeInTheDocument();
    expect(within(paid).getByText("Rateizzato")).toHaveAttribute("title", "Rateizzazione inCASS");
    expect(within(partial).getByText("Pagato in parte")).toBeInTheDocument();
    expect(within(partial).getByText("Rateizzato")).toBeInTheDocument();
    expect(within(overpaid).getByText("Eccedenza")).toBeInTheDocument();
    expect(within(overpaid).getByText("Contestato")).toBeInTheDocument();
    expect(within(review).getByText("Da verificare")).toBeInTheDocument();
    expect(within(review).queryByText("Rateizzato")).not.toBeInTheDocument();
  });

  test("can deselect an existing annual notice without saving", async () => {
    mocks.listTributiAvvisi.mockResolvedValue({ items: [avviso()], total: 1, page: 1, page_size: 20 });
    render(<RegisteredMailAssociationModal mail={registeredMail({ avviso_id: null, avviso_ids: ["avviso-1"] })} token="token" onClose={vi.fn()} onSaved={vi.fn()} />);

    const result = await screen.findByRole("checkbox", { name: /ROSSI MARIO/ });
    expect(result).toHaveAttribute("aria-checked", "true");
    fireEvent.click(result);
    expect(result).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: "Conferma 0 avvisi" })).toBeDisabled();
  });

  test("removes an existing association", async () => {
    const matched = registeredMail();
    const unlinked = registeredMail({ avviso_id: null, match_status: "unmatched", anomaly_key: "manual_unlinked" });
    mocks.listTributiRegisteredMails
      .mockResolvedValueOnce({ items: [matched], total: 1, page: 1, page_size: 25 })
      .mockResolvedValue({ items: [unlinked], total: 1, page: 1, page_size: 25 });
    mocks.listTributiAvvisi.mockResolvedValue({ items: [avviso()], total: 1, page: 1, page_size: 20 });
    mocks.updateTributiRegisteredMailAssociation.mockResolvedValue(unlinked);

    render(<RegisteredMailsConsole canEdit token="token" />);
    await flushDebounce();
    fireEvent.click(await screen.findByRole("button", { name: "Cambia associazione" }));
    fireEvent.click(screen.getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cambia associazione" }));
    fireEvent.click(screen.getByRole("button", { name: "Rimuovi associazione" }));
    await waitFor(() =>
      expect(mocks.updateTributiRegisteredMailAssociation).toHaveBeenCalledWith("token", "mail-1", { avviso_ids: [] }),
    );
    expect(await screen.findByRole("button", { name: "Associa manualmente" })).toBeInTheDocument();
  });

  test("handles modal search, save errors and keyboard close", async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    mocks.listTributiAvvisi
      .mockRejectedValueOnce("bad search")
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, page_size: 20 })
      .mockResolvedValueOnce({ items: [avviso()], total: 1, page: 1, page_size: 20 });
    mocks.updateTributiRegisteredMailAssociation
      .mockRejectedValueOnce("bad save")
      .mockRejectedValueOnce(new Error("salvataggio fallito"));

    const { rerender } = render(
      <RegisteredMailAssociationModal mail={registeredMail({ avviso_id: null, recipient_name: null })} token="token" onClose={onClose} onSaved={onSaved} />,
    );
    expect(document.body.style.overflow).toBe("hidden");
    expect(await screen.findByText("Errore ricerca avvisi")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Nominativo, codice fiscale, CNC o utenza"), { target: { value: "" } });
    expect(await screen.findByText("Nessun avviso trovato.")).toBeInTheDocument();
    mocks.listTributiAvvisi.mockReset();
    mocks.listTributiAvvisi.mockResolvedValue({ items: [avviso()], total: 1, page: 1, page_size: 20 });
    fireEvent.change(screen.getByPlaceholderText("Nominativo, codice fiscale, CNC o utenza"), { target: { value: "Rossi" } });
    await screen.findByRole("checkbox");
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Conferma 1 avvisi" }));
    expect(await screen.findByText("Errore aggiornamento associazione")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Conferma 1 avvisi" }));
    expect(await screen.findByText("salvataggio fallito")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Enter" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<div />);
    expect(document.body.style.overflow).toBe("");
    expect(onSaved).not.toHaveBeenCalled();
  });

  test("ignores completed searches after cancellation", async () => {
    let resolveSearch: (value: { items: RuoloTributiAvvisoListItemResponse[]; total: number; page: number; page_size: number }) => void = () => {};
    const pendingSearch = new Promise<{ items: RuoloTributiAvvisoListItemResponse[]; total: number; page: number; page_size: number }>((resolve) => {
      resolveSearch = resolve;
    });
    mocks.listTributiAvvisi
      .mockReturnValueOnce(pendingSearch)
      .mockRejectedValueOnce(new Error("ricerca fallita"));

    render(
      <RegisteredMailAssociationModal
        mail={registeredMail({ recipient_name: null, shipment_name: null, raw_payload_json: { candidate_avviso_ids: "invalid" } })}
        token="token"
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    await waitFor(() => expect(mocks.listTributiAvvisi).toHaveBeenCalledWith("token", expect.objectContaining({ q: undefined })));
    fireEvent.change(screen.getByPlaceholderText("Nominativo, codice fiscale, CNC o utenza"), { target: { value: "Nuova ricerca" } });
    resolveSearch({ items: [avviso()], total: 1, page: 1, page_size: 20 });
    expect(await screen.findByText("ricerca fallita")).toBeInTheDocument();
    expect(screen.getByText(/Destinatario non letto/)).toBeInTheDocument();
  });

  test("ignores rejected searches after unmount", async () => {
    let rejectSearch: (error: Error) => void = () => {};
    const pendingSearch = new Promise<never>((_resolve, reject) => {
      rejectSearch = reject;
    });
    mocks.listTributiAvvisi.mockReturnValueOnce(pendingSearch);
    const view = render(
      <RegisteredMailAssociationModal mail={registeredMail()} token="token" onClose={vi.fn()} onSaved={vi.fn()} />,
    );
    await waitFor(() => expect(mocks.listTributiAvvisi).toHaveBeenCalledTimes(1));
    view.unmount();
    rejectSearch(new Error("late failure"));
    await Promise.resolve();
    expect(screen.queryByText("late failure")).not.toBeInTheDocument();
  });

  test("enforces access state before rendering the editable console", async () => {
    mocks.useSessionBootstrap.mockReturnValueOnce({ status: "checking", token: null, currentUser: null, grantedSectionKeys: [] });
    const { rerender } = render(<RegisteredMailsAccess />);
    expect(screen.getByRole("status")).toHaveTextContent("Verifica accesso");

    mocks.useSessionBootstrap.mockReturnValueOnce({
      status: "ready",
      token: "token",
      currentUser: { role: "viewer", enabled_modules: [] },
      grantedSectionKeys: ["ruolo.tributi.view"],
    });
    rerender(<RegisteredMailsAccess />);
    expect(screen.getByRole("alert")).toHaveTextContent("non autorizzato");

    mocks.listTributiRegisteredMails.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 });
    mocks.useSessionBootstrap.mockReturnValueOnce({
      status: "ready",
      token: "token",
      currentUser: { role: "super_admin", enabled_modules: [] },
      grantedSectionKeys: ["ruolo.tributi.view", "ruolo.tributi.manage_status"],
    });
    rerender(<RegisteredMailsAccess />);
    await flushDebounce();
    expect(await screen.findByText("Nessuna raccomandata trovata")).toBeInTheDocument();
  });

  test("classifies Riordino mails, filters by category and shows the Riordino total", async () => {
    mocks.getTributiRegisteredMailSummary.mockResolvedValue({ total: 10, associated: 4, anomalies: 3, riordino: 3 });
    mocks.updateRegisteredMailCategory.mockReset().mockResolvedValue({ updated: 1, category: "riordino_fondiario" });
    mocks.listTributiRegisteredMails.mockResolvedValue({
      items: [
        registeredMail({ id: "mail-r", avviso_id: null, match_status: "unmatched", category: "riordino_fondiario" }),
        registeredMail({ id: "mail-t", avviso_id: null, match_status: "unmatched", source_shipment_id: "SHP-T" }),
      ],
      total: 2,
      page: 1,
      page_size: 25,
    });

    render(<RegisteredMailsConsole canEdit token="token" />);
    await flushDebounce();
    await screen.findByText("Riordino fondiario", { selector: "span" });
    expect(screen.getByText("Riordino fondiario", { selector: "p" }).nextElementSibling).toHaveTextContent("3");
    expect(screen.getAllByRole("button", { name: "Associa manualmente" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Segna come Riordino" }));
    await waitFor(() =>
      expect(mocks.updateRegisteredMailCategory).toHaveBeenCalledWith("token", {
        mail_ids: ["mail-t"],
        category: "riordino_fondiario",
        reason: "Raccomandata del Riordino fondiario",
      }),
    );
    await waitFor(() => expect(mocks.listTributiRegisteredMails.mock.calls.length).toBeGreaterThan(1));

    fireEvent.change(screen.getByLabelText("Categoria"), { target: { value: "riordino_fondiario" } });
    await flushDebounce();
    await waitFor(() =>
      expect(mocks.listTributiRegisteredMails).toHaveBeenLastCalledWith(
        "token",
        expect.objectContaining({ category: "riordino_fondiario" }),
      ),
    );
  });
  test("shows archive rows with origin, procedure and act, read-only and outside the anomalies", async () => {
    mocks.getTributiRegisteredMailSummary.mockResolvedValue({
      total: 20, associated: 4, anomalies: 0, riordino: 5, atti_2023: 7, archivio_cartoline: 4,
    });
    const archived = { avviso_id: null, subject_id: null, match_status: "unmatched", recovery_status: "not_recoverable" } as const;
    mocks.listTributiRegisteredMails.mockResolvedValue({
      items: [
        registeredMail({
          ...archived,
          id: "mail-atto",
          category: "atti_2023",
          source_system: "registro_atti_2023",
          raw_payload_json: {
            archive: {
              origin: "registro_atti_2023",
              procedure: "Atti 2023 · solleciti ruoli 2018-2019-2020 (ottobre 2023)",
              act_number: "2023_0001",
              tax_code: "RSSMRA80A01H501U",
              notification_state: "perfezionata",
              notified_on: "2023-11-20",
              cards: ["201774450773 ROSSI.pdf"],
            },
          },
        }),
        registeredMail({
          ...archived,
          id: "mail-cartolina",
          category: "archivio_cartoline",
          sent_at: null,
          source_system: "nas_cartoline",
          raw_payload_json: {
            archive: {
              origin: "nas_cartoline",
              procedure: "Solleciti ruoli 2022-2023 · Posta Online (nov 2024 - apr 2025)",
              card_file: "61959521623-8_BUSIA.pdf",
              scan_date: "2025-07-21",
            },
          },
        }),
        registeredMail({
          ...archived,
          id: "mail-altro",
          category: null,
          source_system: "fonte_nuova",
          raw_payload_json: {
            archive: { origin: "fonte_nuova", procedure: "Procedura nuova", receipt_file: "ricevuta.pdf", notification_state: "inviata" },
          },
        }),
        registeredMail({ id: "mail-poste", raw_payload_json: { archive: "non è un archivio" } }),
      ],
      total: 4,
      page: 1,
      page_size: 25,
    });

    render(<RegisteredMailsConsole canEdit token="token" />);
    await flushDebounce();

    expect(await screen.findByText("Atto 2023_0001")).toBeInTheDocument();
    expect(screen.getByText("Atti 2023", { selector: "p" }).nextElementSibling).toHaveTextContent("7");
    expect(screen.getByText("Solo cartolina", { selector: "p" }).nextElementSibling).toHaveTextContent("4");
    expect(screen.getByText("Atti 2023", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("Solo cartolina", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("CF RSSMRA80A01H501U")).toBeInTheDocument();
    expect(screen.getByText(/^Notifica perfezionata il 20\/11\/23$/)).toBeInTheDocument();
    expect(screen.getByText("File: 201774450773 ROSSI.pdf")).toBeInTheDocument();
    expect(screen.getByText("Origine: Registro Atti 2023")).toBeInTheDocument();
    expect(screen.getByText("Origine: Cartolina scansionata (NAS)")).toBeInTheDocument();
    expect(screen.getByText(/^Cartolina scansionata il 21\/07\/25$/)).toBeInTheDocument();
    expect(screen.getByText("Data invio non nota")).toBeInTheDocument();
    expect(screen.getByText("File: 61959521623-8_BUSIA.pdf")).toBeInTheDocument();
    expect(screen.getByText("Origine: fonte_nuova")).toBeInTheDocument();
    expect(screen.getByText("inviata")).toBeInTheDocument();
    expect(screen.getByText("File: ricevuta.pdf")).toBeInTheDocument();
    expect(screen.getAllByText("Non recuperabile")).toHaveLength(3);
    expect(screen.getByText("Invio SHP-001")).toBeInTheDocument();
    // Archive rows are read-only: only the Posta Online row can be associated.
    expect(screen.getAllByRole("button", { name: "Cambia associazione" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Togli categoria Riordino" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Apri avviso")).toHaveLength(1);

    fireEvent.change(screen.getByLabelText("Categoria"), { target: { value: "atti_2023" } });
    await flushDebounce();
    await waitFor(() =>
      expect(mocks.listTributiRegisteredMails).toHaveBeenLastCalledWith(
        "token",
        expect.objectContaining({ anomalies_only: false, category: "atti_2023" }),
      ),
    );
  });
});
