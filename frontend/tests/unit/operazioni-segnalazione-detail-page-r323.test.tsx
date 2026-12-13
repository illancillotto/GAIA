import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import SegnalazioneDetailPage from "@/app/operazioni/segnalazioni/[id]/page";

const mocks = vi.hoisted(() => ({
  downloadAttachment: vi.fn(),
  getAttachmentPreviewData: vi.fn(),
  getReport: vi.fn(),
  getReportAttachments: vi.fn(),
}));

const navigation = vi.hoisted(() => ({ context: null as string | null }));

vi.mock("@/features/operazioni/api/client", () => mocks);

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "report-42" }),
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
    children: () => ReactNode;
  }) => (
    <section>
      <h1>{title}</h1>
      <p>{description}</p>
      <p>{breadcrumb}</p>
      {children()}
    </section>
  ),
}));

vi.mock("@/components/operazioni/attachment-preview-dialog", () => ({
  OperazioniAttachmentPreviewDialog: (props: {
    open: boolean;
    title: string;
    url: string | null;
    mimeType: string | null;
    textContent: string | null;
    onClose: () => void;
  }) => (
    <div data-testid="preview-dialog">
      <span data-testid="preview-props">
        {JSON.stringify({
          open: props.open,
          title: props.title,
          url: props.url,
          mimeType: props.mimeType,
          textContent: props.textContent,
        })}
      </span>
      <button type="button" onClick={props.onClose}>
        Chiudi anteprima
      </button>
    </div>
  ),
}));

const fullReport: Record<string, unknown> = {
  id: "report-42",
  report_number: "SEG-2026-001",
  title: "Perdita canale",
  status: "in_review",
  internal_case_id: "case-9",
  created_at: "2026-06-29T08:00:00Z",
  reporter_user_id: 7,
  team_id: 3,
  vehicle_id: 9,
  description: "Perdita sul canale principale",
  operator_activity_id: "activity-5",
  latitude: 39.9,
  longitude: 8.6,
  gps_accuracy_meters: 4,
  server_received_at: "2026-06-29T10:00:00Z",
};

const emptyReport: Record<string, unknown> = {
  id: "report-0",
  report_number: null,
  title: null,
  status: null,
  internal_case_id: null,
  created_at: null,
  reporter_user_id: null,
  team_id: null,
  vehicle_id: null,
  description: null,
  operator_activity_id: null,
  latitude: null,
  longitude: null,
  gps_accuracy_meters: null,
  server_received_at: null,
};

const fullAttachment: Record<string, unknown> = {
  id: "att-1",
  original_filename: "foto.jpg",
  mime_type: "image/jpeg",
  file_size_bytes: 2048,
  attachment_type: "photo",
};

const bareAttachment: Record<string, unknown> = {
  id: "att-2",
  original_filename: null,
  mime_type: null,
  file_size_bytes: null,
  attachment_type: null,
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
  return screen.getByText(label, { selector: "p" }).nextElementSibling;
}

function previewProps() {
  return JSON.parse(screen.getByTestId("preview-props").textContent ?? "{}");
}

function attachmentCard(name: string) {
  return screen.getByText(name, { selector: "p.truncate.text-sm" }).closest("div.rounded-\\[24px\\]") as HTMLElement;
}

async function renderPage() {
  const view = render(<SegnalazioneDetailPage />);
  await waitFor(() => expect(screen.queryByText("Caricamento segnalazione in corso...")).not.toBeInTheDocument());
  return view;
}

async function renderLoadedPage() {
  const view = await renderPage();
  await screen.findByRole("heading", { name: "Percorso operatore" });
  expect(mocks.getReportAttachments).toHaveBeenCalledWith("report-42");
  return view;
}

beforeEach(() => {
  navigation.context = null;
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.getReport.mockResolvedValue(fullReport);
  mocks.getReportAttachments.mockResolvedValue([]);
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

describe("SegnalazioneDetailPage loading and errors", () => {
  test("shows the loading message and page shell before the report resolves", () => {
    mocks.getReport.mockReturnValue(new Promise(() => undefined));
    render(<SegnalazioneDetailPage />);
    expect(screen.getByText("Caricamento segnalazione in corso...")).toBeInTheDocument();
    expect(screen.getByText("Dettaglio segnalazione")).toBeInTheDocument();
    expect(screen.getByText("Contenuto, allegati e collegamento alla pratica.")).toBeInTheDocument();
    expect(screen.getByText("ID report-42")).toBeInTheDocument();
    expect(mocks.getReport).toHaveBeenCalledWith("report-42");
    expect(mocks.getReportAttachments).not.toHaveBeenCalled();
  });

  test("shows the error message when the report fails with an Error", async () => {
    mocks.getReport.mockRejectedValue(new Error("Boom"));
    await renderPage();
    expect(await screen.findByText("Boom")).toBeInTheDocument();
    expect(mocks.getReportAttachments).not.toHaveBeenCalled();
  });

  test("shows the fallback error when the report fails with a non-Error", async () => {
    mocks.getReport.mockRejectedValue("nope");
    await renderPage();
    expect(await screen.findByText("Errore caricamento segnalazione")).toBeInTheDocument();
  });

  test("shows not found when the report payload is empty", async () => {
    mocks.getReport.mockResolvedValue(null);
    await renderPage();
    const message = await screen.findByText("Segnalazione non trovata");
    expect(message.className).toContain("text-red-700");
    expect(mocks.getReportAttachments).toHaveBeenCalledWith("report-42");
  });

  test("tolerates failing attachments requests", async () => {
    mocks.getReportAttachments.mockRejectedValue(new Error("att"));
    await renderLoadedPage();
    expect(panelCount("Contesto operativo")).toBe("5");
    expect(screen.queryByText("Allegati")).not.toBeInTheDocument();
  });

  test("ignores non-array attachments", async () => {
    mocks.getReportAttachments.mockResolvedValue({ items: [fullAttachment] });
    await renderLoadedPage();
    expect(panelCount("Contesto operativo")).toBe("5");
    expect(screen.queryByText("Allegati")).not.toBeInTheDocument();
  });
});

describe("SegnalazioneDetailPage full report", () => {
  test("renders breadcrumb, hero, status and linked case notice", async () => {
    await renderLoadedPage();
    expect(screen.getByRole("link", { name: "Operazioni" })).toHaveAttribute("href", "/operazioni");
    expect(screen.getByRole("link", { name: "Segnalazioni" })).toHaveAttribute("href", "/operazioni/segnalazioni");
    expect(screen.getAllByText("SEG-2026-001").length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "Perdita canale" })).toBeInTheDocument();
    expect(screen.getByText("Field report")).toBeInTheDocument();
    expect(
      screen.getByText("Scheda di lettura rapida per numero segnalazione, stato corrente e collegamento alla pratica interna."),
    ).toBeInTheDocument();
    expect(screen.getByText("in_review").className).toContain("bg-amber-50 text-amber-700");
    expect(screen.getByText("Pratica collegata")).toBeInTheDocument();
    expect(screen.getByText("La segnalazione e gia agganciata alla pratica case-9.")).toBeInTheDocument();
    expect(screen.queryByText("Da collegare")).not.toBeInTheDocument();
  });

  test("renders metadata values, links and description outside the mini-app", async () => {
    await renderLoadedPage();
    expect(panelCount("Metadati segnalazione")).toBe("6");
    expect(infoValue("Numero")?.textContent).toBe("SEG-2026-001");
    expect(infoValue("Data creazione")?.textContent).toBe(fmt("2026-06-29T08:00:00Z"));
    const caseLink = within(infoValue("Pratica") as HTMLElement).getByRole("link");
    expect([caseLink.textContent, caseLink.getAttribute("href"), caseLink.className]).toEqual([
      "Apri pratica collegata",
      "/operazioni/pratiche/case-9",
      "text-[#1D4E35] hover:underline",
    ]);
    expect(infoValue("Operatore")?.textContent).toBe("ID 7");
    expect(infoValue("Team")?.textContent).toBe("ID 3");
    expect(infoValue("Mezzo")?.textContent).toBe("ID 9");
    expect(screen.getByText("Descrizione")).toBeInTheDocument();
    expect(screen.getByText("Perdita sul canale principale")).toBeInTheDocument();
  });

  test("renders operational context values outside the mini-app", async () => {
    await renderLoadedPage();
    expect(panelCount("Contesto operativo")).toBe("5");
    const activityLink = within(infoValue("Attività collegata") as HTMLElement).getByRole("link");
    expect([activityLink.textContent, activityLink.getAttribute("href"), activityLink.className]).toEqual([
      "Apri attività collegata",
      "/operazioni/attivita/activity-5",
      "text-[#1D4E35] hover:underline",
    ]);
    expect(infoValue("Latitudine")?.textContent).toBe("39.9");
    expect(infoValue("Longitudine")?.textContent).toBe("8.6");
    expect(infoValue("Accuratezza GPS")?.textContent).toBe("4 m");
    expect(infoValue("Ricezione server")?.textContent).toBe(fmt("2026-06-29T10:00:00Z"));
  });

  test("renders operator path and footer links outside the mini-app", async () => {
    await renderLoadedPage();
    expect(panelCount("Percorso operatore")).toBe("2");
    const links = within(panel("Percorso operatore")).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href"), link.className])).toEqual([
      ["Apri pratica collegata", "/operazioni/pratiche/case-9", "btn-primary"],
      ["Apri mini-app", "/operazioni/miniapp", "btn-secondary"],
    ]);
    expect(screen.getByRole("link", { name: "Torna alla lista segnalazioni" })).toHaveAttribute("href", "/operazioni/segnalazioni");
    expect(screen.queryByRole("link", { name: "Liste personali" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Torna a liste personali" })).not.toBeInTheDocument();
  });

  test("propagates the mini-app context to every linked record", async () => {
    navigation.context = "miniapp";
    await renderLoadedPage();
    expect(within(infoValue("Pratica") as HTMLElement).getByRole("link")).toHaveAttribute(
      "href",
      "/operazioni/pratiche/case-9?context=miniapp",
    );
    expect(within(infoValue("Attività collegata") as HTMLElement).getByRole("link")).toHaveAttribute(
      "href",
      "/operazioni/attivita/activity-5?context=miniapp",
    );
    expect(panelCount("Percorso operatore")).toBe("3");
    const links = within(panel("Percorso operatore")).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href"), link.className])).toEqual([
      ["Apri pratica collegata", "/operazioni/pratiche/case-9?context=miniapp", "btn-primary"],
      ["Torna a liste personali", "/operazioni/miniapp/liste", "btn-secondary"],
      ["Apri mini-app", "/operazioni/miniapp", "btn-secondary"],
    ]);
    expect(screen.getByRole("link", { name: "Liste personali" })).toHaveAttribute("href", "/operazioni/miniapp/liste");
  });

  test("ignores contexts other than the mini-app", async () => {
    navigation.context = "desk";
    await renderLoadedPage();
    expect(within(infoValue("Pratica") as HTMLElement).getByRole("link")).toHaveAttribute("href", "/operazioni/pratiche/case-9");
    expect(within(infoValue("Attività collegata") as HTMLElement).getByRole("link")).toHaveAttribute(
      "href",
      "/operazioni/attivita/activity-5",
    );
    expect(panelCount("Percorso operatore")).toBe("2");
  });
});

describe("SegnalazioneDetailPage empty report", () => {
  beforeEach(() => {
    mocks.getReport.mockResolvedValue(emptyReport);
  });

  test("renders fallbacks for every empty field outside the mini-app", async () => {
    await renderLoadedPage();
    expect(screen.getByText("Dettaglio", { selector: "span, p, li, a" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Segnalazione" })).toBeInTheDocument();
    expect(screen.getByText("submitted")).toBeInTheDocument();
    expect(screen.getByText("Da collegare")).toBeInTheDocument();
    expect(screen.getByText("Questa segnalazione non risulta ancora agganciata a una pratica interna.")).toBeInTheDocument();
    expect(screen.queryByText("Pratica collegata")).not.toBeInTheDocument();
    for (const label of ["Numero", "Data creazione", "Operatore", "Team", "Mezzo", "Latitudine", "Longitudine", "Accuratezza GPS", "Ricezione server"]) {
      expect(infoValue(label)?.textContent).toBe("—");
    }
    expect(infoValue("Pratica")?.textContent).toBe("Non collegata");
    expect(infoValue("Attività collegata")?.textContent).toBe("Non collegata");
    expect(screen.queryByText("Descrizione")).not.toBeInTheDocument();
    expect(panelCount("Percorso operatore")).toBe("1");
    const links = within(panel("Percorso operatore")).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Apri mini-app"]);
    expect(screen.queryByRole("link", { name: "Apri pratica collegata" })).not.toBeInTheDocument();
  });

  test("renders mini-app navigation for an unlinked report", async () => {
    navigation.context = "miniapp";
    await renderLoadedPage();
    expect(panelCount("Percorso operatore")).toBe("2");
    const links = within(panel("Percorso operatore")).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Torna a liste personali", "Apri mini-app"]);
    expect(screen.getByRole("link", { name: "Liste personali" })).toHaveAttribute("href", "/operazioni/miniapp/liste");
  });

  test("treats zero coordinates as present and empty strings as missing", async () => {
    mocks.getReport.mockResolvedValue({
      ...emptyReport,
      latitude: 0,
      longitude: 0,
      gps_accuracy_meters: 0,
      created_at: "",
      server_received_at: "",
      reporter_user_id: 0,
      operator_activity_id: "",
      description: "",
    });
    await renderLoadedPage();
    expect(infoValue("Latitudine")?.textContent).toBe("0");
    expect(infoValue("Longitudine")?.textContent).toBe("0");
    expect(infoValue("Accuratezza GPS")?.textContent).toBe("0 m");
    expect(infoValue("Data creazione")?.textContent).toBe("—");
    expect(infoValue("Ricezione server")?.textContent).toBe("—");
    expect(infoValue("Operatore")?.textContent).toBe("—");
    expect(infoValue("Attività collegata")?.textContent).toBe("Non collegata");
    expect(screen.queryByText("Descrizione")).not.toBeInTheDocument();
  });
});

describe("SegnalazioneDetailPage attachments", () => {
  beforeEach(() => {
    mocks.getReportAttachments.mockResolvedValue([fullAttachment, bareAttachment]);
  });

  test("renders attachment cards with metadata and fallbacks", async () => {
    await renderLoadedPage();
    expect(panelCount("Contesto operativo")).toBe("7");
    expect(screen.getByText("Allegati")).toBeInTheDocument();
    const full = attachmentCard("foto.jpg");
    expect(within(full).getByText("image/jpeg · 2048 bytes")).toBeInTheDocument();
    expect(within(full).getByText("photo")).toBeInTheDocument();
    const bare = attachmentCard("Allegato");
    expect(within(bare).getByText("tipo sconosciuto")).toBeInTheDocument();
    expect(within(bare).getByText("file")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Anteprima" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Scarica" })).toHaveLength(2);
    expect(previewProps()).toEqual({
      open: false,
      title: "Anteprima allegato",
      url: null,
      mimeType: null,
      textContent: null,
    });
  });

  test("opens a text preview without creating an object URL", async () => {
    mocks.getAttachmentPreviewData.mockResolvedValue({
      blob: new Blob(["ciao"]),
      filename: "server.txt",
      mimeType: "text/plain",
      textContent: "ciao",
    });
    await renderLoadedPage();
    fireEvent.click(within(attachmentCard("foto.jpg")).getByRole("button", { name: "Anteprima" }));
    await waitFor(() => expect(previewProps().open).toBe(true));
    expect(mocks.getAttachmentPreviewData).toHaveBeenCalledWith("att-1");
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(previewProps()).toEqual({
      open: true,
      title: "foto.jpg",
      url: null,
      mimeType: "text/plain",
      textContent: "ciao",
    });
    fireEvent.click(screen.getByRole("button", { name: "Chiudi anteprima" }));
    expect(previewProps().open).toBe(false);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  });

  test("opens blob previews, revokes previous URLs and cleans up on close and unmount", async () => {
    const blob = new Blob(["bin"]);
    mocks.getAttachmentPreviewData
      .mockResolvedValueOnce({ blob, filename: "server.bin", mimeType: "application/pdf" })
      .mockResolvedValueOnce({ blob, filename: null, mimeType: "image/png", textContent: null })
      .mockResolvedValueOnce({ blob, filename: "again.png", mimeType: "image/png", textContent: null });
    vi.mocked(URL.createObjectURL)
      .mockReturnValueOnce("blob:first")
      .mockReturnValueOnce("blob:second")
      .mockReturnValueOnce("blob:third");
    const view = await renderLoadedPage();
    const bareCard = attachmentCard("Allegato");

    fireEvent.click(within(bareCard).getByRole("button", { name: "Anteprima" }));
    await waitFor(() => expect(previewProps().url).toBe("blob:first"));
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob);
    expect(previewProps()).toEqual({
      open: true,
      title: "server.bin",
      url: "blob:first",
      mimeType: "application/pdf",
      textContent: null,
    });

    fireEvent.click(within(bareCard).getByRole("button", { name: "Anteprima" }));
    await waitFor(() => expect(previewProps().url).toBe("blob:second"));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:first");
    expect(previewProps().title).toBe("Allegato");

    fireEvent.click(screen.getByRole("button", { name: "Chiudi anteprima" }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:second");
    expect(previewProps().open).toBe(false);

    fireEvent.click(within(attachmentCard("foto.jpg")).getByRole("button", { name: "Anteprima" }));
    await waitFor(() => expect(previewProps().url).toBe("blob:third"));
    vi.mocked(URL.revokeObjectURL).mockClear();
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:third");
  });

  test("shows preview errors for Error and non-Error failures", async () => {
    mocks.getAttachmentPreviewData.mockRejectedValueOnce(new Error("Preview down"));
    const first = await renderLoadedPage();
    fireEvent.click(within(attachmentCard("foto.jpg")).getByRole("button", { name: "Anteprima" }));
    expect(await screen.findByText("Preview down")).toBeInTheDocument();
    first.unmount();

    mocks.getAttachmentPreviewData.mockRejectedValueOnce("bad");
    await renderLoadedPage();
    fireEvent.click(within(attachmentCard("foto.jpg")).getByRole("button", { name: "Anteprima" }));
    expect(await screen.findByText("Errore anteprima allegato")).toBeInTheDocument();
  });

  test("downloads attachments with filename fallbacks", async () => {
    mocks.downloadAttachment.mockResolvedValue(undefined);
    await renderLoadedPage();
    fireEvent.click(within(attachmentCard("foto.jpg")).getByRole("button", { name: "Scarica" }));
    fireEvent.click(within(attachmentCard("Allegato")).getByRole("button", { name: "Scarica" }));
    await waitFor(() => expect(mocks.downloadAttachment).toHaveBeenCalledTimes(2));
    expect(mocks.downloadAttachment.mock.calls).toEqual([
      ["att-1", "foto.jpg"],
      ["att-2", "attachment"],
    ]);
    expect(screen.getByRole("heading", { name: "Perdita canale" })).toBeInTheDocument();
  });

  test("shows download errors for Error and non-Error failures", async () => {
    mocks.downloadAttachment.mockRejectedValueOnce(new Error("Download down"));
    const first = await renderLoadedPage();
    fireEvent.click(within(attachmentCard("foto.jpg")).getByRole("button", { name: "Scarica" }));
    expect(await screen.findByText("Download down")).toBeInTheDocument();
    first.unmount();

    mocks.downloadAttachment.mockRejectedValueOnce("bad");
    await renderLoadedPage();
    fireEvent.click(within(attachmentCard("foto.jpg")).getByRole("button", { name: "Scarica" }));
    expect(await screen.findByText("Errore download allegato")).toBeInTheDocument();
  });
});
