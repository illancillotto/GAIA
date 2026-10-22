import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import PraticaDetailPage from "@/app/operazioni/pratiche/[id]/page";

const mocks = vi.hoisted(() => ({
  acknowledgeCase: vi.fn(),
  assignCase: vi.fn(),
  closeCase: vi.fn(),
  downloadAttachment: vi.fn(),
  getAttachmentPreviewData: vi.fn(),
  getCase: vi.fn(),
  getCaseAttachments: vi.fn(),
  getCaseEvents: vi.fn(),
  reopenCase: vi.fn(),
  resolveCase: vi.fn(),
  startCase: vi.fn(),
}));

const navigation = vi.hoisted(() => ({ context: null as string | null }));

vi.mock("@/features/operazioni/api/client", () => mocks);

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "case-1" }),
  useSearchParams: () => ({ get: (key: string) => (key === "context" ? navigation.context : null) }),
}));

vi.mock("@/components/operazioni/operazioni-module-page", () => ({
  OperazioniModulePage: ({
    title,
    description,
    breadcrumb,
    children,
  }: {
    title: string;
    description: string;
    breadcrumb?: string;
    children: (context: { currentUser: { id: number } }) => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p>{breadcrumb}</p>
      {children({ currentUser: { id: 42 } })}
    </section>
  ),
}));

const fullCase: Record<string, unknown> = {
  id: "case-1",
  case_number: "PR-001",
  title: "Perdita condotta",
  description: "Perdita sulla condotta principale",
  status: "in_progress",
  source_report: { id: 55, report_number: "SEG-55" },
  category: { name: "Idraulica" },
  severity: { name: "Alta" },
  assigned_to_user_id: 12,
  assigned_team_id: 3,
  priority_rank: 0,
  created_at: "2026-01-02T10:00:00Z",
  acknowledged_at: "2026-01-03T10:00:00Z",
  started_at: "2026-01-04T10:00:00Z",
  resolved_at: "2026-01-05T10:00:00Z",
  closed_at: "2026-01-06T10:00:00Z",
  resolution_note: "Riparata sul posto",
};

function fmt(value: string) {
  return new Date(value).toLocaleString("it-IT");
}

function panel(title: string) {
  return screen.getByRole("heading", { name: title }).closest("article") as HTMLElement;
}

function panelCount(title: string) {
  return within(panel(title)).getByText(/^\d+$/, { selector: "span" }).textContent;
}

function infoValue(label: string) {
  return screen.getByText(label, { selector: "p" }).nextElementSibling?.textContent;
}

async function renderPage() {
  render(<PraticaDetailPage />);
  await act(async () => {
    await Promise.resolve();
  });
}

function actionButtons() {
  return within(panel("Azioni pratica"))
    .queryAllByRole("button")
    .map((button) => ({ label: button.textContent, className: button.className }));
}

beforeEach(() => {
  navigation.context = null;
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.getCase.mockResolvedValue(fullCase);
  mocks.getCaseEvents.mockResolvedValue([]);
  mocks.getCaseAttachments.mockResolvedValue([]);
  for (const name of ["assignCase", "acknowledgeCase", "startCase", "resolveCase", "closeCase", "reopenCase"] as const) {
    mocks[name].mockResolvedValue({});
  }
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

describe("PraticaDetailPage loading and errors", () => {
  test("shows the loading message before the case resolves", async () => {
    mocks.getCase.mockReturnValue(new Promise(() => undefined));
    render(<PraticaDetailPage />);
    expect(screen.getByText("Caricamento pratica in corso...")).toBeInTheDocument();
    expect(screen.getByText("ID case-1")).toBeInTheDocument();
    expect(mocks.getCase).toHaveBeenCalledWith("case-1");
    expect(mocks.getCaseEvents).toHaveBeenCalledWith("case-1");
    expect(mocks.getCaseAttachments).toHaveBeenCalledWith("case-1");
  });

  test("shows the error message when the case fails with an Error", async () => {
    mocks.getCase.mockRejectedValue(new Error("Boom"));
    await renderPage();
    expect(screen.getByText("Boom")).toBeInTheDocument();
  });

  test("shows the fallback error when the case fails with a non-Error", async () => {
    mocks.getCase.mockRejectedValue("nope");
    await renderPage();
    expect(screen.getByText("Errore caricamento pratica")).toBeInTheDocument();
  });

  test("shows not found when the case payload is empty", async () => {
    mocks.getCase.mockResolvedValue(null);
    await renderPage();
    expect(screen.getByText("Pratica non trovata")).toBeInTheDocument();
  });
});

describe("PraticaDetailPage full case rendering", () => {
  test("renders every populated field", async () => {
    mocks.getCaseEvents.mockResolvedValue([
      { event_type: "created", event_at: "2026-01-02T10:00:00Z", note: "Aperta" },
      { event_type: "commented" },
    ]);
    await renderPage();

    expect(screen.getByRole("link", { name: "Pratiche" }).getAttribute("href")).toBe("/operazioni/pratiche");
    expect(screen.getByText("PR-001", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Perdita condotta" })).toBeInTheDocument();
    expect(screen.getByText("Perdita sulla condotta principale")).toBeInTheDocument();
    expect(screen.getByText("In lavorazione").className).toContain("bg-amber-50 text-amber-700");
    expect(screen.getAllByText("SEG-55")).toHaveLength(2);

    expect(panelCount("Classificazione pratica")).toBe("8");
    expect(infoValue("Numero pratica")).toBe("PR-001");
    expect(infoValue("Categoria")).toBe("Idraulica");
    expect(infoValue("Gravita")).toBe("Alta");
    expect(infoValue("Segnalazione")).toBe("SEG-55");
    expect(infoValue("Assegnata a")).toBe("ID 12");
    expect(infoValue("Team assegnato")).toBe("ID 3");
    expect(infoValue("Priorità")).toBe("0");
    expect(infoValue("Creazione")).toBe(fmt("2026-01-02T10:00:00Z"));

    expect(panelCount("Percorso operatore")).toBe("2");
    expect(screen.getByRole("link", { name: "Apri segnalazione sorgente" }).getAttribute("href")).toBe(
      "/operazioni/segnalazioni/55",
    );
    expect(screen.queryByRole("link", { name: "Torna a liste personali" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri mini-app" }).getAttribute("href")).toBe("/operazioni/miniapp");

    expect(panelCount("Cronologia eventi")).toBe("2");
    expect(screen.getByText("created")).toBeInTheDocument();
    expect(screen.getByText(`${fmt("2026-01-02T10:00:00Z")} — Aperta`)).toBeInTheDocument();
    expect(screen.getByText("commented").nextElementSibling?.textContent).toBe("");

    expect(panelCount("Tappe workflow")).toBe("4");
    expect(infoValue("Presa in carico")).toBe(fmt("2026-01-03T10:00:00Z"));
    expect(infoValue("Avvio lavorazione")).toBe(fmt("2026-01-04T10:00:00Z"));
    expect(infoValue("Risoluzione")).toBe(fmt("2026-01-05T10:00:00Z"));
    expect(infoValue("Chiusura")).toBe(fmt("2026-01-06T10:00:00Z"));
    expect(screen.getByText("Nota di risoluzione")).toBeInTheDocument();
    expect(screen.getByText("Riparata sul posto")).toBeInTheDocument();
    expect(screen.queryByText("Allegati pratica")).not.toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Torna alla lista pratiche" }).getAttribute("href")).toBe("/operazioni/pratiche");
    expect(screen.queryByRole("link", { name: "Liste personali" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("renders the miniapp shortcuts when the context is miniapp", async () => {
    navigation.context = "miniapp";
    await renderPage();
    expect(panelCount("Percorso operatore")).toBe("3");
    expect(screen.getByRole("link", { name: "Apri segnalazione sorgente" }).getAttribute("href")).toBe(
      "/operazioni/segnalazioni/55?context=miniapp",
    );
    expect(screen.getByRole("link", { name: "Torna a liste personali" }).getAttribute("href")).toBe("/operazioni/miniapp/liste");
    expect(screen.getByRole("link", { name: "Liste personali" }).getAttribute("href")).toBe("/operazioni/miniapp/liste");
  });

  test("renders fallbacks for a minimal case and tolerates failing side loads", async () => {
    mocks.getCase.mockResolvedValue({ status: "mystery", source_report: { report_number: "SEG-9" } });
    mocks.getCaseEvents.mockRejectedValue(new Error("events down"));
    mocks.getCaseAttachments.mockRejectedValue(new Error("attachments down"));
    await renderPage();

    expect(screen.getByText("Dettaglio", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Pratica" })).toBeInTheDocument();
    expect(
      screen.getByText("Scheda pratica con stato corrente, classificazione e cronologia eventi operativi."),
    ).toBeInTheDocument();
    expect(screen.getByText("mystery").className).toContain("bg-gray-100 text-gray-600");
    expect(infoValue("Numero pratica")).toBe("—");
    expect(infoValue("Categoria")).toBe("—");
    expect(infoValue("Gravita")).toBe("—");
    expect(infoValue("Segnalazione")).toBe("SEG-9");
    expect(infoValue("Assegnata a")).toBe("Non assegnata");
    expect(infoValue("Team assegnato")).toBe("—");
    expect(infoValue("Priorità")).toBe("—");
    expect(infoValue("Creazione")).toBe("—");
    expect(panelCount("Percorso operatore")).toBe("1");
    expect(screen.queryByRole("link", { name: "Apri segnalazione sorgente" })).not.toBeInTheDocument();
    expect(panelCount("Cronologia eventi")).toBe("0");
    expect(screen.getByText("Nessun evento registrato.")).toBeInTheDocument();
    expect(infoValue("Presa in carico")).toBe("—");
    expect(infoValue("Avvio lavorazione")).toBe("—");
    expect(infoValue("Risoluzione")).toBe("—");
    expect(infoValue("Chiusura")).toBe("—");
    expect(screen.queryByText("Nota di risoluzione")).not.toBeInTheDocument();
    expect(panelCount("Azioni pratica")).toBe("4");
    expect(actionButtons()).toEqual([]);
  });

  test("renders the no-source-report fallback and ignores non-array side loads", async () => {
    mocks.getCase.mockResolvedValue({ status: "open" });
    mocks.getCaseEvents.mockResolvedValue({ items: [] });
    mocks.getCaseAttachments.mockResolvedValue("bad");
    await renderPage();
    expect(screen.getByText("Nessuna segnalazione collegata.")).toBeInTheDocument();
    expect(screen.getByText("Aperta")).toBeInTheDocument();
    expect(panelCount("Cronologia eventi")).toBe("0");
    expect(panelCount("Tappe workflow")).toBe("4");
  });
});

describe("PraticaDetailPage case actions", () => {
  const expectations: Array<{ status: string; count: string; buttons: Array<{ label: string; className: string }> }> = [
    { status: "open", count: "4", buttons: [{ label: "Assegna a me", className: "btn-secondary" }] },
    {
      status: "assigned",
      count: "4",
      buttons: [
        { label: "Prendi in carico", className: "btn-secondary" },
        { label: "Avvia lavorazione", className: "btn-secondary" },
      ],
    },
    { status: "acknowledged", count: "4", buttons: [{ label: "Avvia lavorazione", className: "btn-secondary" }] },
    {
      status: "reopened",
      count: "4",
      buttons: [
        { label: "Avvia lavorazione", className: "btn-secondary" },
        { label: "Risolvi", className: "btn-secondary" },
      ],
    },
    {
      status: "in_progress",
      count: "4",
      buttons: [
        { label: "Risolvi", className: "btn-secondary" },
        { label: "Chiudi pratica", className: "btn-primary" },
      ],
    },
    {
      status: "resolved",
      count: "2",
      buttons: [
        { label: "Chiudi pratica", className: "btn-primary" },
        { label: "Riapri", className: "btn-secondary" },
      ],
    },
    { status: "closed", count: "2", buttons: [{ label: "Riapri", className: "btn-secondary" }] },
    { status: "cancelled", count: "4", buttons: [] },
  ];

  test.each(expectations)("shows the transitions available for status $status", async ({ status, count, buttons }) => {
    mocks.getCase.mockResolvedValue({ ...fullCase, status });
    await renderPage();
    expect(panelCount("Azioni pratica")).toBe(count);
    expect(actionButtons()).toEqual(buttons);
  });

  const calls: Array<{ status: string; label: string; api: keyof typeof mocks; payload: Record<string, unknown> }> = [
    { status: "open", label: "Assegna a me", api: "assignCase", payload: { assigned_to_user_id: 42, note: "nota" } },
    { status: "assigned", label: "Prendi in carico", api: "acknowledgeCase", payload: { note: "nota" } },
    { status: "acknowledged", label: "Avvia lavorazione", api: "startCase", payload: { note: "nota" } },
    { status: "in_progress", label: "Risolvi", api: "resolveCase", payload: { resolution_note: "nota", note: "nota" } },
    { status: "resolved", label: "Chiudi pratica", api: "closeCase", payload: { resolution_note: "nota", note: "nota" } },
    { status: "closed", label: "Riapri", api: "reopenCase", payload: { note: "nota" } },
  ];

  test.each(calls)("$label calls $api with the note and reloads", async ({ status, label, api, payload }) => {
    mocks.getCase.mockResolvedValue({ ...fullCase, status });
    await renderPage();
    const textarea = screen.getByPlaceholderText("Aggiungi una nota per assegnazione, presa in carico o chiusura");
    fireEvent.change(textarea, { target: { value: "nota" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: label }));
      await Promise.resolve();
    });
    expect(mocks[api]).toHaveBeenCalledWith("case-1", payload);
    expect(mocks.getCase).toHaveBeenCalledTimes(2);
    expect(screen.getByPlaceholderText("Aggiungi una nota per assegnazione, presa in carico o chiusura")).toHaveValue("");
  });

  test("disables every action and shows the submitting label while pending", async () => {
    mocks.getCase.mockResolvedValue({ ...fullCase, status: "in_progress" });
    mocks.resolveCase.mockReturnValue(new Promise(() => undefined));
    await renderPage();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Risolvi" }));
      await Promise.resolve();
    });
    const buttons = within(panel("Azioni pratica")).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(["Invio...", "Invio..."]);
    expect(buttons.every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
  });

  test("shows the action error from an Error", async () => {
    mocks.getCase.mockResolvedValue({ ...fullCase, status: "open" });
    mocks.assignCase.mockRejectedValue(new Error("Assegnazione negata"));
    await renderPage();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assegna a me" }));
      await Promise.resolve();
    });
    expect(screen.getByText("Assegnazione negata")).toBeInTheDocument();
  });

  test("shows the action fallback error from a non-Error", async () => {
    mocks.getCase.mockResolvedValue({ ...fullCase, status: "open" });
    mocks.assignCase.mockRejectedValue("nope");
    await renderPage();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Assegna a me" }));
      await Promise.resolve();
    });
    expect(screen.getByText("Errore aggiornamento pratica")).toBeInTheDocument();
  });
});

describe("PraticaDetailPage attachments", () => {
  const attachments = [
    {
      id: "a1",
      original_filename: "foto.png",
      mime_type: "image/png",
      file_size_bytes: 2048,
      attachment_type: "photo",
    },
    { id: "a2" },
  ];

  function attachmentCard(name: string) {
    return screen.getByText(name, { selector: "p.truncate" }).closest("div.rounded-\\[24px\\]") as HTMLElement;
  }

  test("renders attachment metadata with fallbacks", async () => {
    mocks.getCaseAttachments.mockResolvedValue(attachments);
    await renderPage();
    expect(panelCount("Tappe workflow")).toBe("6");
    expect(screen.getByText("Allegati pratica")).toBeInTheDocument();
    const first = attachmentCard("foto.png");
    expect(within(first).getByText("image/png · 2048 bytes")).toBeInTheDocument();
    expect(within(first).getByText("photo")).toBeInTheDocument();
    const second = attachmentCard("Allegato");
    expect(within(second).getByText("tipo sconosciuto")).toBeInTheDocument();
    expect(within(second).getByText("file")).toBeInTheDocument();
  });

  test("downloads attachments with the original or fallback filename", async () => {
    mocks.getCaseAttachments.mockResolvedValue(attachments);
    mocks.downloadAttachment.mockResolvedValue(undefined);
    await renderPage();
    await act(async () => {
      fireEvent.click(within(attachmentCard("foto.png")).getByRole("button", { name: "Scarica" }));
      fireEvent.click(within(attachmentCard("Allegato")).getByRole("button", { name: "Scarica" }));
      await Promise.resolve();
    });
    expect(mocks.downloadAttachment).toHaveBeenNthCalledWith(1, "a1", "foto.png");
    expect(mocks.downloadAttachment).toHaveBeenNthCalledWith(2, "a2", "attachment");
  });

  test("shows download errors from an Error and a non-Error", async () => {
    mocks.getCaseAttachments.mockResolvedValue(attachments);
    mocks.downloadAttachment.mockRejectedValueOnce(new Error("Download fallito"));
    await renderPage();
    await act(async () => {
      fireEvent.click(within(attachmentCard("foto.png")).getByRole("button", { name: "Scarica" }));
      await Promise.resolve();
    });
    expect(screen.getByText("Download fallito")).toBeInTheDocument();
  });

  test("shows the download fallback error from a non-Error", async () => {
    mocks.getCaseAttachments.mockResolvedValue(attachments);
    mocks.downloadAttachment.mockRejectedValueOnce("nope");
    await renderPage();
    await act(async () => {
      fireEvent.click(within(attachmentCard("foto.png")).getByRole("button", { name: "Scarica" }));
      await Promise.resolve();
    });
    expect(screen.getByText("Errore download allegato")).toBeInTheDocument();
  });

  test("opens a text preview, then a blob preview, revoking the previous url", async () => {
    mocks.getCaseAttachments.mockResolvedValue(attachments);
    mocks.getAttachmentPreviewData
      .mockResolvedValueOnce({ blob: new Blob(["x"]), filename: "server.txt", mimeType: "text/plain", textContent: "ciao" })
      .mockResolvedValueOnce({ blob: new Blob(["y"]), mimeType: "application/zip" })
      .mockResolvedValueOnce({ blob: new Blob(["z"]), filename: "server.bin", mimeType: "application/zip" });
    await renderPage();

    await act(async () => {
      fireEvent.click(within(attachmentCard("Allegato")).getByRole("button", { name: "Anteprima" }));
      await Promise.resolve();
    });
    expect(mocks.getAttachmentPreviewData).toHaveBeenCalledWith("a2");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    const textDialog = screen.getByRole("dialog");
    expect(within(textDialog).getByText("server.txt")).toBeInTheDocument();
    expect(within(textDialog).getByText("ciao")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(attachmentCard("foto.png")).getByRole("button", { name: "Anteprima" }));
      await Promise.resolve();
    });
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(within(screen.getByRole("dialog")).getByText("foto.png")).toBeInTheDocument();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(within(attachmentCard("Allegato")).getByRole("button", { name: "Anteprima" }));
      await Promise.resolve();
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
    expect(within(screen.getByRole("dialog")).getByText("server.bin")).toBeInTheDocument();

    vi.mocked(URL.revokeObjectURL).mockClear();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });

  test("falls back to the generic attachment title and closes a text preview without revoking", async () => {
    mocks.getCaseAttachments.mockResolvedValue([{ id: "a3" }]);
    mocks.getAttachmentPreviewData.mockResolvedValue({ blob: new Blob(["x"]), mimeType: "text/plain", textContent: "testo" });
    await renderPage();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anteprima" }));
      await Promise.resolve();
    });
    expect(within(screen.getByRole("dialog")).getByText("Allegato")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Chiudi" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  test("shows preview errors from an Error and a non-Error", async () => {
    mocks.getCaseAttachments.mockResolvedValue(attachments);
    mocks.getAttachmentPreviewData.mockRejectedValueOnce(new Error("Anteprima fallita"));
    await renderPage();
    await act(async () => {
      fireEvent.click(within(attachmentCard("foto.png")).getByRole("button", { name: "Anteprima" }));
      await Promise.resolve();
    });
    expect(screen.getByText("Anteprima fallita")).toBeInTheDocument();
  });

  test("shows the preview fallback error from a non-Error", async () => {
    mocks.getCaseAttachments.mockResolvedValue(attachments);
    mocks.getAttachmentPreviewData.mockRejectedValueOnce("nope");
    await renderPage();
    await act(async () => {
      fireEvent.click(within(attachmentCard("foto.png")).getByRole("button", { name: "Anteprima" }));
      await Promise.resolve();
    });
    expect(screen.getByText("Errore anteprima allegato")).toBeInTheDocument();
  });
});
