import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { RuoloAvvisiSection } from "@/components/ruolo/ruolo-avvisi-section";
import type { RuoloAvvisoListItemResponse, RuoloTributiPaymentStatus } from "@/types/ruolo";

const getAvvisiBySubject = vi.fn();
const listTributiAvvisi = vi.fn();

vi.mock("@/lib/ruolo-api", () => ({
  getAvvisiBySubject: (...args: unknown[]) => getAvvisiBySubject(...args),
  listTributiAvvisi: (...args: unknown[]) => listTributiAvvisi(...args),
}));

type Payment = {
  id: string;
  payment_status: RuoloTributiPaymentStatus;
  paid_amount: number;
  saldo_amount: number | null;
  last_payment_at: string | null;
};

function payments(items: Payment[]) {
  return { items, total: items.length, page: 1, page_size: 200 };
}

function buildAvviso(overrides: Partial<RuoloAvvisoListItemResponse> = {}): RuoloAvvisoListItemResponse {
  return {
    id: "avviso-1",
    codice_cnc: "CNC-001",
    anno_tributario: 2025,
    subject_id: "subject-1",
    codice_fiscale_raw: "RSSMRA80A01H501Z",
    nominativo_raw: "ROSSI MARIO",
    codice_utenza: "UT-1",
    importo_totale_0648: 100,
    importo_totale_0985: 50,
    importo_totale_0668: 0,
    importo_totale_euro: 150,
    display_name: "ROSSI MARIO",
    is_linked: true,
    digital_delivery: null,
    registered_mail: null,
    created_at: "2026-06-16T09:00:00Z",
    updated_at: "2026-06-16T09:00:00Z",
    ...overrides,
  };
}

describe("RuoloAvvisiSection", () => {
  beforeEach(() => {
    getAvvisiBySubject.mockReset();
    listTributiAvvisi.mockReset();
    listTributiAvvisi.mockRejectedValue(new Error("403 Forbidden"));
  });

  test("renders notification evidence on the corresponding ruolo", async () => {
    getAvvisiBySubject.mockResolvedValue([
      buildAvviso({
        digital_delivery: {
          source_notice_id: "INCASS-1",
          pec_recipient: "rossi@example.pec.it",
          delivery_status: "Consegnata",
          delivered_at: "2025-12-17T10:00:00Z",
          accepted_at: null,
          receipt_documents_count: 1,
        },
        registered_mail: {
          source_shipment_id: "POSTA-1",
          service: "Raccomandata A/R",
          status_label: "Consegnata",
          sent_at: "2025-12-18T09:30:00Z",
          tracking_number: "619608197350",
        },
      }),
      buildAvviso({
        id: "avviso-2",
        codice_cnc: "CNC-002",
        anno_tributario: 2024,
        subject_id: null,
        codice_utenza: null,
        display_name: null,
        nominativo_raw: "BIANCHI LUCA",
        importo_totale_euro: null,
      }),
      buildAvviso({
        id: "avviso-3",
        codice_cnc: "CNC-003",
        anno_tributario: 2023,
        codice_utenza: null,
        display_name: null,
        nominativo_raw: null,
        importo_totale_euro: 0,
      }),
    ]);

    render(<RuoloAvvisiSection subjectId="subject-1" token="token" />);

    expect(await screen.findByText("Avvisi di pagamento del soggetto")).toBeInTheDocument();
    expect(getAvvisiBySubject).toHaveBeenCalledWith("token", "subject-1");
    expect(screen.getByText(/Digitale\/PEC.*Consegnata.*rossi@example\.pec\.it/)).toBeInTheDocument();
    expect(screen.getByLabelText("Notifiche ruolo CNC-001")).toHaveTextContent(/Associata al ruolo\..*tracking 619608197350/);
    expect(screen.getAllByText("Nessuna PEC o raccomandata associata al ruolo.")).toHaveLength(2);
    expect(screen.getByText("BIANCHI LUCA")).toBeInTheDocument();
    expect(screen.getByText("Nominativo non disponibile")).toBeInTheDocument();
    expect(screen.getByText("Orfano")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Apri dettaglio" })[0]).toHaveAttribute("href", "/ruolo/avvisi/avviso-1");
    expect(screen.getByText("Stato pagamenti non disponibile")).toBeInTheDocument();
    expect(screen.getAllByText("Pagamento non disponibile")).toHaveLength(3);
    expect(screen.queryByRole("group", { name: "Filtra avvisi per pagamento" })).not.toBeInTheDocument();
  });

  test("shows payment status, amounts and filters by payment", async () => {
    getAvvisiBySubject.mockResolvedValue([
      buildAvviso({ id: "a-2025", codice_cnc: "CNC-2025", anno_tributario: 2025, importo_totale_euro: 184.81 }),
      buildAvviso({ id: "a-2024", codice_cnc: "CNC-2024", anno_tributario: 2024, importo_totale_euro: 100 }),
      buildAvviso({ id: "a-2023", codice_cnc: "CNC-2023", anno_tributario: 2023, importo_totale_euro: 50 }),
      buildAvviso({ id: "a-2022", codice_cnc: "CNC-2022", anno_tributario: 2022, importo_totale_euro: 40 }),
      buildAvviso({ id: "a-2021", codice_cnc: "CNC-2021", anno_tributario: 2021, importo_totale_euro: 30 }),
      buildAvviso({ id: "a-2020", codice_cnc: "CNC-2020", anno_tributario: 2020, importo_totale_euro: 20 }),
    ]);
    listTributiAvvisi.mockResolvedValue(
      payments([
        { id: "a-2025", payment_status: "unpaid", paid_amount: 0, saldo_amount: 184.81, last_payment_at: null },
        { id: "a-2024", payment_status: "partial", paid_amount: 60, saldo_amount: null, last_payment_at: "2025-03-10T00:00:00Z" },
        { id: "a-2023", payment_status: "paid", paid_amount: 50, saldo_amount: 0, last_payment_at: "not-a-date" },
        { id: "a-2022", payment_status: "overpaid", paid_amount: 45, saldo_amount: -5, last_payment_at: null },
        { id: "a-2021", payment_status: "to_review", paid_amount: 0, saldo_amount: 30, last_payment_at: null },
      ]),
    );

    render(<RuoloAvvisiSection subjectId="subject-1" token="token" />);

    expect(await screen.findByText(/Da pagare: 184,81/)).toBeInTheDocument();
    expect(listTributiAvvisi).toHaveBeenCalledWith("token", { subject_id: "subject-1", page_size: 200 });
    expect(screen.getByText("2 avvisi aperti su 6.")).toBeInTheDocument();

    const avviso2025 = screen.getByRole("article", { name: "Avviso 2025 CNC-2025" });
    expect(within(avviso2025).getByText("Non pagato")).toBeInTheDocument();
    expect(within(avviso2025).getByRole("link", { name: "Apri dettaglio" })).toHaveAttribute("href", "/ruolo/tributi/a-2025");
    const avviso2024 = screen.getByRole("article", { name: "Avviso 2024 CNC-2024" });
    expect(within(avviso2024).getByText("Pagato in parte")).toBeInTheDocument();
    expect(within(avviso2024).getByText("Ultimo pagamento 10/03/2025")).toBeInTheDocument();
    const avviso2022 = screen.getByRole("article", { name: "Avviso 2022 CNC-2022" });
    expect(within(avviso2022).getByText("Pagato in eccedenza")).toBeInTheDocument();
    expect(within(avviso2022).getByText(/^0,00/)).toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Avviso 2023 CNC-2023" })).getByText("Pagato", { selector: "span" })).toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Avviso 2021 CNC-2021" })).getByText("Da verificare")).toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Avviso 2020 CNC-2020" })).getByText("Pagamento non disponibile")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Pagati (2)" }));
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Pagati (2)" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Da pagare (2)" }));
    expect(screen.getAllByRole("article").map((node) => node.getAttribute("aria-label"))).toEqual([
      "Avviso 2025 CNC-2025",
      "Avviso 2024 CNC-2024",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Tutti (6)" }));
    expect(screen.getAllByRole("article")).toHaveLength(6);
  });

  test("reports when nothing is left to pay", async () => {
    getAvvisiBySubject.mockResolvedValue([buildAvviso()]);
    listTributiAvvisi.mockResolvedValue(
      payments([{ id: "avviso-1", payment_status: "paid", paid_amount: 150, saldo_amount: 0, last_payment_at: null }]),
    );

    render(<RuoloAvvisiSection subjectId="subject-1" token="token" />);

    expect(await screen.findByText("Nessun avviso da pagare")).toBeInTheDocument();
    expect(screen.getByText("Tutti gli avvisi risultano pagati.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Da pagare (0)" }));
    expect(screen.getByText("Nessun avviso in questo filtro.")).toBeInTheDocument();
  });

  test("flags notices without a clear payment state", async () => {
    getAvvisiBySubject.mockResolvedValue([buildAvviso(), buildAvviso({ id: "avviso-2", codice_cnc: "CNC-002" })]);
    listTributiAvvisi.mockResolvedValue(
      payments([{ id: "avviso-1", payment_status: "to_review", paid_amount: 0, saldo_amount: 150, last_payment_at: null }]),
    );

    render(<RuoloAvvisiSection subjectId="subject-1" token="token" />);

    expect(await screen.findByText("2 avvisi da verificare o senza dati di pagamento.")).toBeInTheDocument();
  });

  test("flags a single notice without a clear payment state", async () => {
    getAvvisiBySubject.mockResolvedValue([buildAvviso()]);
    listTributiAvvisi.mockResolvedValue(payments([]));

    render(<RuoloAvvisiSection subjectId="subject-1" token="token" />);

    expect(await screen.findByText("1 avviso da verificare o senza dati di pagamento.")).toBeInTheDocument();
  });

  test("renders singular summaries", async () => {
    getAvvisiBySubject.mockResolvedValue([buildAvviso()]);
    listTributiAvvisi.mockResolvedValue(
      payments([{ id: "avviso-1", payment_status: "unpaid", paid_amount: 0, saldo_amount: 150, last_payment_at: null }]),
    );
    render(<RuoloAvvisiSection subjectId="subject-2" token="token" />);
    expect(await screen.findByText("1 avviso aperto su 1.")).toBeInTheDocument();
  });

  test.each([
    { result: [], label: "empty response" },
    { result: new Error("Errore API"), label: "api error" },
    { result: new Error("403 Module access"), label: "forbidden module" },
    { result: new Error("Module access"), label: "module access" },
    { result: "Errore stringa", label: "string error" },
  ])("keeps the optional section hidden for $label", async ({ result }) => {
    if (result instanceof Error || typeof result === "string") {
      getAvvisiBySubject.mockRejectedValue(result);
    } else {
      getAvvisiBySubject.mockResolvedValue(result);
    }

    const { container } = render(<RuoloAvvisiSection subjectId="subject-1" token="token" />);

    await waitFor(() => expect(getAvvisiBySubject).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
