import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import RiordinoRaccomandatePage from "@/app/riordino/raccomandate/page";
import {
  RegisteredMailSearch,
  RegisteredMailSearchAccess,
} from "@/components/riordino/registered-mails/registered-mail-search";
import { RegisteredMailSubjectCell } from "@/components/riordino/registered-mails/registered-mail-subject-cell";
import { TaxCodeLinkPanel } from "@/components/riordino/registered-mails/tax-code-link-panel";
import type { RiordinoRegisteredMail } from "@/types/riordino";

const api = vi.hoisted(() => ({
  listRiordinoRegisteredMails: vi.fn(),
  getRiordinoRegisteredMailSummary: vi.fn(),
  searchRiordinoRegistrySubjects: vi.fn(),
  linkRiordinoRegisteredMail: vi.fn(),
  unlinkRiordinoRegisteredMail: vi.fn(),
  previewRiordinoTaxCodeLinks: vi.fn(),
  applyRiordinoTaxCodeLinks: vi.fn(),
  useSessionBootstrap: vi.fn(),
}));

vi.mock("@/lib/riordino-api", () => api);
vi.mock("@/lib/use-session-bootstrap", () => ({ useSessionBootstrap: api.useSessionBootstrap }));
vi.mock("@/components/riordino/module-page", () => ({
  RiordinoModulePage: ({ title, requiredSection, children }: { title: string; requiredSection?: string; children: React.ReactNode }) => (
    <main data-required-section={requiredSection}>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

const ROSSI = { subject_id: "s-1", display_name: "ROSSI MARIO", subject_type: "person", tax_code: "RSSMRA80A01H501U" };
const BARE = { subject_id: "s-2", display_name: "SOGGETTO", subject_type: "person", tax_code: null };

function mail(overrides: Partial<RiordinoRegisteredMail> = {}): RiordinoRegisteredMail {
  return {
    id: "m-1",
    sent_at: "2024-07-26T10:00:00Z",
    shipment_id: "10802280",
    shipment_name: null,
    tracking_number: "619591",
    status_label: "Consegnata",
    recipient_name: "ROSSI MARIO RIORDINO FONDIARIO",
    recipient_address: "VIA ROMA 1",
    recipient_city: "URAS",
    recipient_tax_code: "RSSMRA80A01H501U",
    price_amount: 10.08,
    link: null,
    candidates: [ROSSI],
    ...overrides,
  };
}

const REPORT = { applied: false, linked: 2, ambiguous: 1, not_found: 3, without_tax_code: 4 };

async function waitDebounce(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 320));
}

describe("Riordino registered mails", () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.getRiordinoRegisteredMailSummary.mockResolvedValue({ total: 10, linked: 3, unlinked: 7 });
    api.listRiordinoRegisteredMails.mockResolvedValue({ items: [mail()], total: 120, page: 1, page_size: 50 });
  });

  test("page requires the Riordino section and checks access", () => {
    api.useSessionBootstrap.mockReturnValue({ status: "loading", token: null, grantedSectionKeys: [] });
    const { rerender } = render(<RiordinoRaccomandatePage />);
    expect(screen.getByRole("main")).toHaveAttribute("data-required-section", "riordino.raccomandate");
    expect(screen.getByRole("status")).toHaveTextContent("Verifica accesso");
    api.useSessionBootstrap.mockReturnValue({ status: "ready", token: "t", grantedSectionKeys: [] });
    rerender(<RegisteredMailSearchAccess />);
    expect(screen.getByRole("alert")).toHaveTextContent("non autorizzato");
  });

  test("searches, filters and paginates for read-only users", async () => {
    api.useSessionBootstrap.mockReturnValue({ status: "ready", token: "t", grantedSectionKeys: ["riordino.raccomandate"] });
    render(<RegisteredMailSearchAccess />);
    await waitDebounce();
    expect(await screen.findByText("ROSSI MARIO RIORDINO FONDIARIO")).toBeInTheDocument();
    expect(screen.getByText("Da collegare", { selector: "p" }).nextElementSibling).toHaveTextContent("7");
    expect(screen.getByText("Candidato: ROSSI MARIO · RSSMRA80A01H501U")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Collega" })).not.toBeInTheDocument();
    expect(screen.queryByText("Collegamento automatico per codice fiscale")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Cerca raccomandate"), { target: { value: "uras" } });
    fireEvent.change(screen.getByLabelText("Data invio"), { target: { value: "2024-07-26" } });
    fireEvent.change(screen.getByLabelText("Collegamento"), { target: { value: "unlinked" } });
    await waitDebounce();
    await waitFor(() =>
      expect(api.listRiordinoRegisteredMails).toHaveBeenLastCalledWith("t", {
        q: "uras", sent_on: "2024-07-26", link_status: "unlinked", page: 1, page_size: 50,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Successiva" }));
    await waitDebounce();
    await waitFor(() => expect(api.listRiordinoRegisteredMails).toHaveBeenLastCalledWith("t", expect.objectContaining({ page: 2 })));
    fireEvent.click(screen.getByRole("button", { name: "Precedente" }));
    await waitDebounce();
    await waitFor(() => expect(api.listRiordinoRegisteredMails).toHaveBeenLastCalledWith("t", expect.objectContaining({ page: 1 })));
  });

  test("renders empty, sparse and failing lists", async () => {
    api.listRiordinoRegisteredMails
      .mockResolvedValueOnce({ items: [], total: 0, page: 1, page_size: 50 })
      .mockRejectedValueOnce(new Error("Errore server"))
      .mockRejectedValueOnce("boom");
    const { rerender } = render(<RegisteredMailSearch canManage={false} token="t" />);
    expect(screen.getByText("Caricamento raccomandate...")).toBeInTheDocument();
    await waitDebounce();
    expect(await screen.findByText("Nessuna raccomandata trovata.")).toBeInTheDocument();
    rerender(<RegisteredMailSearch canManage={false} token="t2" />);
    await waitDebounce();
    expect(await screen.findByRole("alert")).toHaveTextContent("Errore server");
    rerender(<RegisteredMailSearch canManage={false} token="t3" />);
    await waitDebounce();
    expect(await screen.findByText("Errore caricamento raccomandate")).toBeInTheDocument();
  });

  test("shows sparse mail data and updates a row after linking", async () => {
    const sparse = mail({
      sent_at: null, tracking_number: null, status_label: null, recipient_name: null,
      recipient_address: null, recipient_city: null, recipient_tax_code: null, candidates: [],
    });
    const other = mail({ id: "m-2", link: { ...ROSSI, link_source: "tax_code", created_at: null }, candidates: [] });
    api.listRiordinoRegisteredMails.mockResolvedValue({ items: [sparse, other], total: 2, page: 1, page_size: 50 });
    api.linkRiordinoRegisteredMail.mockResolvedValue({ ...sparse, link: { ...BARE, link_source: "operator", created_at: null } });
    api.searchRiordinoRegistrySubjects.mockResolvedValue([BARE]);
    api.getRiordinoRegisteredMailSummary.mockResolvedValueOnce({ total: 1, linked: 0, unlinked: 1 }).mockRejectedValueOnce("x");
    render(<RegisteredMailSearch canManage token="t" />);
    await waitDebounce();
    expect(await screen.findByText("Destinatario non letto")).toBeInTheDocument();
    expect(screen.getByText("CF non indicato")).toBeInTheDocument();
    expect(screen.getByText("Nessun soggetto con questo codice fiscale")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerca in anagrafica" }));
    fireEvent.change(screen.getByLabelText("Cerca soggetto"), { target: { value: "sog" } });
    fireEvent.click(screen.getByRole("button", { name: "Cerca" }));
    fireEvent.click(await screen.findByRole("button", { name: "Collega a SOGGETTO" }));
    expect(await screen.findByText("Collegato scelto dall'operatore")).toBeInTheDocument();
    expect(api.linkRiordinoRegisteredMail).toHaveBeenCalledWith("t", "m-1", "s-2");
    expect(screen.getByText("Collegato per codice fiscale")).toBeInTheDocument();
  });

  test("tax code panel previews then applies", async () => {
    api.previewRiordinoTaxCodeLinks.mockResolvedValue(REPORT);
    api.applyRiordinoTaxCodeLinks.mockResolvedValue({ ...REPORT, applied: true });
    const onApplied = vi.fn();
    render(<TaxCodeLinkPanel onApplied={onApplied} token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Verifica corrispondenze" }));
    expect(await screen.findByText(/Da collegare:/)).toHaveTextContent("non trovate in anagrafica: 3 · senza codice fiscale: 4");
    fireEvent.click(screen.getByRole("button", { name: "Collega 2 raccomandate" }));
    expect(await screen.findByText(/Collegate:/)).toBeInTheDocument();
    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /Collega \d/ })).not.toBeInTheDocument();
  });

  test("tax code panel reports failures", async () => {
    api.previewRiordinoTaxCodeLinks.mockRejectedValueOnce(new Error("Accesso negato")).mockRejectedValueOnce("x");
    render(<TaxCodeLinkPanel onApplied={vi.fn()} token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Verifica corrispondenze" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Accesso negato");
    fireEvent.click(screen.getByRole("button", { name: "Verifica corrispondenze" }));
    expect(await screen.findByText("Operazione non riuscita")).toBeInTheDocument();
  });

  test("manager links from the search page and the panel reloads the list", async () => {
    api.previewRiordinoTaxCodeLinks.mockResolvedValue(REPORT);
    api.applyRiordinoTaxCodeLinks.mockResolvedValue({ ...REPORT, applied: true });
    render(<RegisteredMailSearch canManage token="t" />);
    await waitDebounce();
    await screen.findByText("ROSSI MARIO RIORDINO FONDIARIO");
    fireEvent.click(screen.getByRole("button", { name: "Verifica corrispondenze" }));
    fireEvent.click(await screen.findByRole("button", { name: "Collega 2 raccomandate" }));
    await waitFor(() => expect(api.listRiordinoRegisteredMails.mock.calls.length).toBeGreaterThan(1));
  });
});

describe("RegisteredMailSubjectCell", () => {
  beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()));

  test("links a candidate and unlinks it", async () => {
    const onUpdated = vi.fn();
    const linked = mail({ link: { ...ROSSI, link_source: "tax_code", created_at: null }, candidates: [] });
    api.linkRiordinoRegisteredMail.mockResolvedValue(linked);
    api.unlinkRiordinoRegisteredMail.mockResolvedValue(mail());
    const { rerender } = render(<RegisteredMailSubjectCell canManage mail={mail()} onUpdated={onUpdated} token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Collega" }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(linked));

    rerender(<RegisteredMailSubjectCell canManage mail={linked} onUpdated={onUpdated} token="t" />);
    expect(screen.getByText("Collegato per codice fiscale")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Scollega" }));
    await waitFor(() => expect(api.unlinkRiordinoRegisteredMail).toHaveBeenCalledWith("t", "m-1"));

    const custom = mail({ link: { ...BARE, link_source: "import", created_at: null } });
    rerender(<RegisteredMailSubjectCell canManage={false} mail={custom} onUpdated={onUpdated} token="t" />);
    expect(screen.getByText("Collegato import")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Scollega" })).not.toBeInTheDocument();
  });

  test("reports link failures and empty or failing searches", async () => {
    api.unlinkRiordinoRegisteredMail.mockRejectedValueOnce(new Error("Non trovata"));
    api.linkRiordinoRegisteredMail.mockRejectedValueOnce("x");
    api.searchRiordinoRegistrySubjects.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("Ricerca KO")).mockRejectedValueOnce("x");
    const linked = mail({ link: { ...ROSSI, link_source: "operator", created_at: null } });
    const { rerender } = render(<RegisteredMailSubjectCell canManage mail={linked} onUpdated={vi.fn()} token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Scollega" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Non trovata");

    rerender(<RegisteredMailSubjectCell canManage mail={mail()} onUpdated={vi.fn()} token="t" />);
    fireEvent.click(screen.getByRole("button", { name: "Collega" }));
    expect(await screen.findByText("Operazione non riuscita")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cerca in anagrafica" }));
    const search = screen.getByLabelText("Cerca soggetto").closest("div")?.parentElement as HTMLElement;
    expect(within(search).getByRole("button", { name: "Cerca" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Cerca soggetto"), { target: { value: "zzz" } });
    fireEvent.click(within(search).getByRole("button", { name: "Cerca" }));
    expect(await screen.findByText("Nessun soggetto trovato")).toBeInTheDocument();
    fireEvent.click(within(search).getByRole("button", { name: "Cerca" }));
    expect(await within(search).findByText("Ricerca KO")).toBeInTheDocument();
    fireEvent.click(within(search).getByRole("button", { name: "Cerca" }));
    expect(await within(search).findByText("Ricerca non riuscita")).toBeInTheDocument();
  });
});
