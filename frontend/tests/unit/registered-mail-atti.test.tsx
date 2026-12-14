import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { RegisteredMailAtti } from "@/components/ruolo/registered-mail-atti";
import { RegisteredMailsConsole } from "@/components/ruolo/registered-mails-console";
import { getAttiRegisteredMailSummary, listAttiRegisteredMails } from "@/lib/registered-mail-api";
import type { AttiMail } from "@/types/registered-mail-atti";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  listAttiRegisteredMails: vi.fn(),
  getAttiRegisteredMailSummary: vi.fn(),
  listTributiRegisteredMails: vi.fn(),
  getTributiRegisteredMailSummary: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ request: mocks.request }));
vi.mock("@/lib/ruolo-api", () => ({ listTributiRegisteredMails: mocks.listTributiRegisteredMails }));
vi.mock("@/lib/registered-mail-api", async (original) => ({
  ...await original<typeof import("@/lib/registered-mail-api")>(),
  listAttiRegisteredMails: mocks.listAttiRegisteredMails,
  getAttiRegisteredMailSummary: mocks.getAttiRegisteredMailSummary,
  getTributiRegisteredMailSummary: mocks.getTributiRegisteredMailSummary,
}));

function letter(overrides: Partial<AttiMail> = {}): AttiMail {
  return {
    origin: "atti_2023",
    attempt_id: "attempt-1",
    document_id: "doc-1",
    act_number: "2023_0001",
    tax_code: "RSSMRA80A01H501U",
    recipient_name: "ROSSI MARIO",
    channel: "raccomandata",
    tracking_code: "201774450773",
    sent_at: "2023-11-06T12:00:00Z",
    distinta: "Distinta 06112023",
    registered_mail_id: null,
    notification_state: "perfezionata",
    notified_on: "2023-11-20",
    act_files: [{ evidence_id: "ev-act", document_id: "doc-1", name: "1.pdf" }],
    card_files: [{ evidence_id: "ev-card", document_id: "doc-1", name: "201774450773 ROSSI.pdf" }],
    ...overrides,
  };
}

const bare = letter({
  attempt_id: "attempt-2", document_id: "doc-2", act_number: "2023_0002", tax_code: null, recipient_name: null,
  tracking_code: null, sent_at: null, distinta: null, notification_state: "stato_ignoto", notified_on: null,
  act_files: [], card_files: [],
});

async function flushDebounce(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 380));
}

beforeEach(() => {
  mocks.request.mockReset().mockResolvedValue({});
  mocks.listAttiRegisteredMails.mockReset().mockResolvedValue({ items: [letter(), bare], total: 30, page: 1, page_size: 25 });
  mocks.getAttiRegisteredMailSummary.mockReset().mockResolvedValue({ total: 2661, with_card: 1200, notified: 900 });
  mocks.listTributiRegisteredMails.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 });
  mocks.getTributiRegisteredMailSummary.mockReset().mockResolvedValue({ total: 2822, associated: 1633, anomalies: 1189, riordino: 0 });
});

describe("RegisteredMailAtti", () => {
  test("shows the act letters read-only with files, notification and pagination", async () => {
    render(<RegisteredMailAtti query="" token="token" />);
    await flushDebounce();

    await screen.findByText("ROSSI MARIO");
    expect(screen.getByText("Raccomandate atti").nextElementSibling).toHaveTextContent("2661");
    expect(screen.getByText("Con cartolina").nextElementSibling).toHaveTextContent("1200");
    expect(screen.getByText("Notifiche perfezionate").nextElementSibling).toHaveTextContent("900");
    expect(screen.getAllByText("Atti 2023")).toHaveLength(2);
    expect(screen.getByText("Tracking 201774450773")).toBeInTheDocument();
    expect(screen.getByText("Distinta 06112023")).toBeInTheDocument();
    expect(screen.getByText("PDF atto 1.pdf")).toBeInTheDocument();
    expect(screen.getByText("Cartolina 201774450773 ROSSI.pdf")).toBeInTheDocument();
    expect(screen.getByText("Perfezionata")).toBeInTheDocument();
    expect(screen.getByText(/Notificata il/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Apri PDF" })).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "Apri nel registro" })[0]).toHaveAttribute("href", "/ruolo/tributi/registro-avvisi?documento=doc-1");
    expect(screen.getByText("Destinatario non indicato")).toBeInTheDocument();
    expect(screen.getByText("Codice fiscale assente")).toBeInTheDocument();
    expect(screen.getByText("Tracking -")).toBeInTheDocument();
    expect(screen.getByText("Distinta non indicata")).toBeInTheDocument();
    expect(screen.getByText("PDF dell'atto non collegato")).toBeInTheDocument();
    expect(screen.getByText("Cartolina non collegata")).toBeInTheDocument();
    expect(screen.getByText("stato_ignoto")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Associa|Cambia/ })).toBeNull();
    expect(mocks.listAttiRegisteredMails).toHaveBeenLastCalledWith("token", { q: undefined, page: 1, page_size: 25 });

    const previous = screen.getByRole("button", { name: "Atti precedenti" });
    expect(previous).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Atti successivi" }));
    await flushDebounce();
    await waitFor(() => expect(mocks.listAttiRegisteredMails).toHaveBeenLastCalledWith("token", { q: undefined, page: 2, page_size: 25 }));
    await screen.findByText(/Atti 2023: pagina 2/);
    fireEvent.click(screen.getByRole("button", { name: "Atti precedenti" }));
    await flushDebounce();
    await waitFor(() => expect(mocks.listAttiRegisteredMails).toHaveBeenLastCalledWith("token", { q: undefined, page: 1, page_size: 25 }));
  });

  test("searches from the third character and restarts from the first page", async () => {
    mocks.listAttiRegisteredMails.mockResolvedValue({ items: [], total: 0, page: 1, page_size: 25 });
    const { rerender } = render(<RegisteredMailAtti query="Ro" token="token" />);
    await flushDebounce();
    await screen.findByText("Nessuna raccomandata degli Atti 2023 trovata.");
    expect(mocks.listAttiRegisteredMails).toHaveBeenLastCalledWith("token", { q: undefined, page: 1, page_size: 25 });

    rerender(<RegisteredMailAtti query=" Rossi " token="token" />);
    await flushDebounce();
    await waitFor(() => expect(mocks.listAttiRegisteredMails).toHaveBeenLastCalledWith("token", { q: "Rossi", page: 1, page_size: 25 }));
    expect(screen.getByRole("button", { name: "Atti successivi" })).toBeDisabled();
  });

  test("reports loading errors", async () => {
    mocks.listAttiRegisteredMails.mockRejectedValueOnce(new Error("Registro non raggiungibile")).mockRejectedValueOnce("boom");
    const { rerender } = render(<RegisteredMailAtti query="" token="token" />);
    await flushDebounce();
    expect(await screen.findByRole("alert")).toHaveTextContent("Registro non raggiungibile");

    rerender(<RegisteredMailAtti query="abc" token="token" />);
    await flushDebounce();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Errore caricamento raccomandate Atti 2023"));
  });

  test("ignores responses after unmount", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    let reject: (value: unknown) => void = () => undefined;
    mocks.listAttiRegisteredMails
      .mockReturnValueOnce(new Promise((done) => { resolve = done; }))
      .mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
    const first = render(<RegisteredMailAtti query="" token="token" />);
    await flushDebounce();
    first.unmount();
    resolve({ items: [], total: 0, page: 1, page_size: 25 });
    const second = render(<RegisteredMailAtti query="" token="token" />);
    await flushDebounce();
    second.unmount();
    reject(new Error("tardi"));
    await Promise.resolve();
    expect(mocks.listAttiRegisteredMails).toHaveBeenCalledTimes(2);
  });
});

describe("origin filter on the registered mails page", () => {
  test("shows both origins by default and each one on its own", async () => {
    render(<RegisteredMailsConsole token="token" />);
    await flushDebounce();
    await screen.findByText("ROSSI MARIO");
    expect(screen.getByText("Anomalie totali").nextElementSibling).toHaveTextContent("1189");
    expect(screen.getByText("Nessuna raccomandata trovata")).toBeInTheDocument();

    const origin = screen.getByLabelText("Origine");
    fireEvent.change(origin, { target: { value: "posta_online" } });
    await flushDebounce();
    expect(screen.queryByRole("region", { name: "Raccomandate Atti 2023" })).toBeNull();
    expect(screen.getByText("Nessuna raccomandata trovata")).toBeInTheDocument();
    expect(mocks.listTributiRegisteredMails).toHaveBeenLastCalledWith("token", expect.not.objectContaining({ origin: expect.anything() }));

    fireEvent.change(origin, { target: { value: "atti_2023" } });
    await flushDebounce();
    const atti = await screen.findByRole("region", { name: "Raccomandate Atti 2023" });
    expect(within(atti).getByText("ROSSI MARIO")).toBeInTheDocument();
    expect(screen.queryByText("Nessuna raccomandata trovata")).toBeNull();
    expect(screen.getByText("Anomalie totali").nextElementSibling).toHaveTextContent("1189");
  });

  test("shows the Posta Online origin on each archive row", async () => {
    mocks.listTributiRegisteredMails.mockResolvedValue({
      items: [{ id: "mail-1", source_shipment_id: "S1", match_status: "unmatched", recovery_status: "pending", avviso_id: null, raw_payload_json: null }],
      total: 1, page: 1, page_size: 25,
    });
    render(<RegisteredMailsConsole token="token" />);
    await flushDebounce();
    expect(await screen.findByText("Posta Online", { selector: "span" })).toBeInTheDocument();
  });
});

describe("act letters API", () => {
  test("builds the read-only list and summary requests", async () => {
    const api = await vi.importActual<typeof import("@/lib/registered-mail-api")>("@/lib/registered-mail-api");
    await api.listAttiRegisteredMails("token", { page: 2, page_size: 25 });
    expect(mocks.request).toHaveBeenLastCalledWith("/ruolo/tributi/raccomandate/atti-2023?page=2&page_size=25", { headers: { Authorization: "Bearer token" } });
    await api.listAttiRegisteredMails("token", { q: "rossi", page: 1, page_size: 25 });
    expect(mocks.request).toHaveBeenLastCalledWith("/ruolo/tributi/raccomandate/atti-2023?page=1&page_size=25&q=rossi", { headers: { Authorization: "Bearer token" } });
    await api.getAttiRegisteredMailSummary("token");
    expect(mocks.request).toHaveBeenLastCalledWith("/ruolo/tributi/raccomandate/atti-2023/summary", { headers: { Authorization: "Bearer token" } });
    expect(listAttiRegisteredMails).toBe(mocks.listAttiRegisteredMails);
    expect(getAttiRegisteredMailSummary).toBe(mocks.getAttiRegisteredMailSummary);
  });
});
