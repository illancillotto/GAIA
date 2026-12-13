import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import AttivitaDetailPage from "@/app/operazioni/attivita/[id]/page";

const mocks = vi.hoisted(() => ({
  downloadAttachment: vi.fn(),
  getActivity: vi.fn(),
  getActivityAttachments: vi.fn(),
  getActivityGpsSummary: vi.fn(),
  getActivityGpsViewer: vi.fn(),
  getAttachmentPreviewData: vi.fn(),
}));

const navigation = vi.hoisted(() => ({ context: null as string | null }));

vi.mock("@/features/operazioni/api/client", () => mocks);

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "activity-12345678" }),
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

vi.mock("@/components/operazioni/gps-track-viewer-dialog", () => ({
  OperazioniGpsTrackViewerDialog: (props: {
    open: boolean;
    title: string;
    points: unknown[];
    bounds: unknown;
    summary: unknown;
    viewerMode: string | null;
    usesRawPayload: boolean;
    onClose: () => void;
  }) => (
    <div data-testid="gps-dialog">
      <span data-testid="gps-props">
        {JSON.stringify({
          open: props.open,
          title: props.title,
          points: props.points,
          bounds: props.bounds,
          summary: props.summary,
          viewerMode: props.viewerMode,
          usesRawPayload: props.usesRawPayload,
        })}
      </span>
      <button type="button" onClick={props.onClose}>
        Chiudi viewer
      </button>
    </div>
  ),
}));

const fullActivity: Record<string, unknown> = {
  id: "activity-12345678",
  status: "in_progress",
  operator_user_id: 7,
  team_id: 3,
  vehicle_id: 9,
  started_at: "2026-06-29T08:00:00Z",
  ended_at: "2026-06-29T09:30:00Z",
  duration_minutes_calculated: 90,
  duration_minutes_declared: 80,
  text_note: "Nota operativa",
  gps_track_summary_id: 44,
  audio_note_attachment_id: 55,
  server_received_at: "2026-06-29T10:00:00Z",
  submitted_at: "2026-06-29T11:00:00Z",
  review_outcome: "approved",
  reviewed_by_user_id: 2,
  reviewed_at: "2026-06-30T12:00:00Z",
  review_note: "Tutto regolare",
};

const emptyActivity: Record<string, unknown> = {
  id: "activity-00000000",
  status: "mystery",
  operator_user_id: null,
  team_id: null,
  vehicle_id: null,
  started_at: null,
  ended_at: null,
  duration_minutes_calculated: null,
  duration_minutes_declared: null,
  text_note: null,
  gps_track_summary_id: null,
  audio_note_attachment_id: null,
  server_received_at: null,
  submitted_at: null,
  review_outcome: null,
  reviewed_by_user_id: null,
  reviewed_at: null,
  review_note: null,
};

const fullGpsSummary: Record<string, unknown> = {
  total_distance_km: 12.5,
  total_duration_seconds: 3600,
  provider_name: "Traccar",
  start_latitude: 39.9,
  start_longitude: 8.6,
  end_latitude: 40.1,
  end_longitude: 8.7,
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

function previewProps() {
  return JSON.parse(screen.getByTestId("preview-props").textContent ?? "{}");
}

function gpsProps() {
  return JSON.parse(screen.getByTestId("gps-props").textContent ?? "{}");
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function renderPage() {
  const view = render(<AttivitaDetailPage />);
  await flush();
  return view;
}

beforeEach(() => {
  navigation.context = null;
  for (const mock of Object.values(mocks)) {
    mock.mockReset();
  }
  mocks.getActivity.mockResolvedValue(fullActivity);
  mocks.getActivityAttachments.mockResolvedValue([]);
  mocks.getActivityGpsSummary.mockResolvedValue(null);
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

describe("AttivitaDetailPage loading and errors", () => {
  test("shows the loading message before the activity resolves", () => {
    mocks.getActivity.mockReturnValue(new Promise(() => undefined));
    render(<AttivitaDetailPage />);
    expect(screen.getByText("Caricamento attività in corso...")).toBeInTheDocument();
    expect(screen.getByText("Dettaglio attività")).toBeInTheDocument();
    expect(screen.getByText("ID activity-12345678")).toBeInTheDocument();
    expect(mocks.getActivity).toHaveBeenCalledWith("activity-12345678");
  });

  test("shows the error message when the activity fails with an Error", async () => {
    mocks.getActivity.mockRejectedValue(new Error("Boom"));
    await renderPage();
    expect(screen.getByText("Boom")).toBeInTheDocument();
    expect(mocks.getActivityAttachments).not.toHaveBeenCalled();
  });

  test("shows the fallback error when the activity fails with a non-Error", async () => {
    mocks.getActivity.mockRejectedValue("nope");
    await renderPage();
    expect(screen.getByText("Errore caricamento attività")).toBeInTheDocument();
  });

  test("shows not found when the activity payload is empty", async () => {
    mocks.getActivity.mockResolvedValue(null);
    await renderPage();
    expect(screen.getByText("Attività non trovata")).toBeInTheDocument();
  });

  test("tolerates failing attachments and gps summary requests", async () => {
    mocks.getActivityAttachments.mockRejectedValue(new Error("att"));
    mocks.getActivityGpsSummary.mockRejectedValue(new Error("gps"));
    await renderPage();
    expect(mocks.getActivityAttachments).toHaveBeenCalledWith("activity-12345678");
    expect(mocks.getActivityGpsSummary).toHaveBeenCalledWith("activity-12345678");
    expect(panelCount("Esito revisione e allegati")).toBe("3");
    expect(panelCount("Tracking e note")).toBe("6");
  });

  test("ignores non-array attachments and non-object gps summary", async () => {
    mocks.getActivityAttachments.mockResolvedValue({ items: [] });
    mocks.getActivityGpsSummary.mockResolvedValue("summary");
    await renderPage();
    expect(panelCount("Esito revisione e allegati")).toBe("3");
    expect(panelCount("Tracking e note")).toBe("6");
    expect(screen.queryByRole("button", { name: "Apri viewer GPS" })).not.toBeInTheDocument();
  });
});

describe("AttivitaDetailPage full activity", () => {
  test("renders breadcrumb, hero, status and operator notice", async () => {
    await renderPage();
    expect(screen.getByRole("link", { name: "Operazioni" })).toHaveAttribute("href", "/operazioni");
    expect(screen.getByRole("link", { name: "Attivita" })).toHaveAttribute("href", "/operazioni/attivita");
    expect(screen.getByText("ID activity")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Attivita activity…" })).toBeInTheDocument();
    expect(screen.getByText("Workflow operatori")).toBeInTheDocument();
    const status = screen.getByText("In corso");
    expect(status.className).toContain("bg-sky-50 text-sky-700");
    expect(screen.getByText("Lettura rapida")).toBeInTheDocument();
    expect(screen.getByText("Assegnata all'operatore 7.")).toBeInTheDocument();
  });

  test("renders metadata with formatted dates and calculated duration", async () => {
    await renderPage();
    expect(panelCount("Metadati attivita")).toBe("6");
    expect(infoValue("Inizio")).toBe(fmt("2026-06-29T08:00:00Z"));
    expect(infoValue("Fine")).toBe(fmt("2026-06-29T09:30:00Z"));
    expect(infoValue("Operatore")).toBe("ID 7");
    expect(infoValue("Team")).toBe("ID 3");
    expect(infoValue("Mezzo")).toBe("ID 9");
    expect(infoValue("Durata")).toBe("90 min");
    expect(screen.getByText("Note")).toBeInTheDocument();
    expect(screen.getByText("Nota operativa")).toBeInTheDocument();
  });

  test("renders tracking and review sections with formatted dates", async () => {
    await renderPage();
    expect(infoValue("GPS summary")).toBe("ID 44");
    expect(infoValue("Nota audio")).toBe("Attachment 55");
    expect(infoValue("Ricezione server")).toBe(fmt("2026-06-29T10:00:00Z"));
    expect(infoValue("Invio revisione")).toBe(fmt("2026-06-29T11:00:00Z"));
    expect(infoValue("Esito")).toBe("approved");
    expect(infoValue("Revisionata da")).toBe("ID 2");
    expect(infoValue("Data revisione")).toBe(fmt("2026-06-30T12:00:00Z"));
    expect(screen.getByText("Nota revisione")).toBeInTheDocument();
    expect(screen.getByText("Tutto regolare")).toBeInTheDocument();
  });

  test("renders operator path links for in-progress activity outside the mini-app", async () => {
    await renderPage();
    expect(panelCount("Percorso operatore")).toBe("2");
    const links = within(panel("Percorso operatore")).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href"), link.className])).toEqual([
      ["Vai a chiusura attività", "/operazioni/miniapp/attivita/chiusura", "btn-primary"],
      ["Apri mini-app", "/operazioni/miniapp", "btn-secondary"],
    ]);
    expect(screen.getByRole("link", { name: "Torna alla lista attività" })).toHaveAttribute("href", "/operazioni/attivita");
    expect(screen.queryByRole("link", { name: "Liste personali" })).not.toBeInTheDocument();
  });

  test("renders mini-app links when opened from the mini-app context", async () => {
    navigation.context = "miniapp";
    await renderPage();
    expect(panelCount("Percorso operatore")).toBe("3");
    const links = within(panel("Percorso operatore")).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Vai a chiusura attività",
      "Torna a liste personali",
      "Apri mini-app",
    ]);
    expect(screen.getByRole("link", { name: "Torna a liste personali" })).toHaveAttribute("href", "/operazioni/miniapp/liste");
    expect(screen.getByRole("link", { name: "Liste personali" })).toHaveAttribute("href", "/operazioni/miniapp/liste");
  });

  test("renders gps summary values and opens the gps viewer", async () => {
    mocks.getActivityGpsSummary.mockResolvedValue(fullGpsSummary);
    mocks.getActivityGpsViewer.mockResolvedValue({
      points: [{ latitude: 1, longitude: 2 }],
      bounds: { min_latitude: 1, max_latitude: 2, min_longitude: 3, max_longitude: 4 },
      summary: { provider_name: "Traccar" },
      viewer_mode: "raw",
      uses_raw_payload: 1,
    });
    await renderPage();
    expect(panelCount("Tracking e note")).toBe("9");
    expect(infoValue("Distanza")).toBe("12.5 km");
    expect(infoValue("Durata track")).toBe("3600 sec");
    expect(infoValue("Provider")).toBe("Traccar");
    expect(infoValue("Start")).toBe("39.9, 8.6");
    expect(infoValue("End")).toBe("40.1, 8.7");
    expect(gpsProps()).toEqual({
      open: false,
      title: "Traccia attività activity…",
      points: [],
      bounds: null,
      summary: null,
      viewerMode: null,
      usesRawPayload: false,
    });

    fireEvent.click(screen.getByRole("button", { name: "Apri viewer GPS" }));
    await flush();
    expect(mocks.getActivityGpsViewer).toHaveBeenCalledWith("activity-12345678");
    expect(gpsProps()).toEqual({
      open: true,
      title: "Traccia attività activity…",
      points: [{ latitude: 1, longitude: 2 }],
      bounds: { min_latitude: 1, max_latitude: 2, min_longitude: 3, max_longitude: 4 },
      summary: { provider_name: "Traccar" },
      viewerMode: "raw",
      usesRawPayload: true,
    });

    fireEvent.click(screen.getByRole("button", { name: "Chiudi viewer" }));
    expect(gpsProps().open).toBe(false);
  });

  test("ignores malformed gps viewer fields", async () => {
    mocks.getActivityGpsSummary.mockResolvedValue(fullGpsSummary);
    mocks.getActivityGpsViewer.mockResolvedValue({ points: "x", bounds: "y", summary: 3, viewer_mode: 4 });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apri viewer GPS" }));
    await flush();
    expect(gpsProps()).toMatchObject({
      open: true,
      points: [],
      bounds: null,
      summary: null,
      viewerMode: null,
      usesRawPayload: false,
    });
  });

  test("shows gps viewer unavailability and errors", async () => {
    mocks.getActivityGpsSummary.mockResolvedValue(fullGpsSummary);
    mocks.getActivityGpsViewer.mockResolvedValueOnce(null);
    const first = await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apri viewer GPS" }));
    await flush();
    expect(screen.getByText("Viewer GPS non disponibile per questa attività")).toBeInTheDocument();
    first.unmount();

    mocks.getActivityGpsViewer.mockRejectedValueOnce(new Error("GPS down"));
    const second = await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apri viewer GPS" }));
    await flush();
    expect(screen.getByText("GPS down")).toBeInTheDocument();
    second.unmount();

    mocks.getActivityGpsViewer.mockRejectedValueOnce("bad");
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Apri viewer GPS" }));
    await flush();
    expect(screen.getByText("Errore caricamento viewer GPS")).toBeInTheDocument();
  });
});

describe("AttivitaDetailPage empty values", () => {
  test("renders fallbacks for an activity without values", async () => {
    mocks.getActivity.mockResolvedValue(emptyActivity);
    await renderPage();
    const status = screen.getByText("mystery");
    expect(status.className).toContain("bg-gray-100 text-gray-600");
    expect(screen.getByText("Operatore non valorizzato.")).toBeInTheDocument();
    expect(infoValue("Inizio")).toBe("—");
    expect(infoValue("Fine")).toBe("—");
    expect(infoValue("Operatore")).toBe("—");
    expect(infoValue("Team")).toBe("—");
    expect(infoValue("Mezzo")).toBe("—");
    expect(infoValue("Durata")).toBe("—");
    expect(infoValue("GPS summary")).toBe("Non collegato");
    expect(infoValue("Nota audio")).toBe("Assente");
    expect(infoValue("Ricezione server")).toBe("—");
    expect(infoValue("Invio revisione")).toBe("Non inviato");
    expect(infoValue("Distanza")).toBe("—");
    expect(infoValue("Durata track")).toBe("—");
    expect(infoValue("Provider")).toBe("—");
    expect(infoValue("Start")).toBe("—");
    expect(infoValue("End")).toBe("—");
    expect(infoValue("Esito")).toBe("Non revisionata");
    expect(infoValue("Revisionata da")).toBe("—");
    expect(infoValue("Data revisione")).toBe("—");
    expect(screen.queryByText("Note")).not.toBeInTheDocument();
    expect(screen.queryByText("Nota revisione")).not.toBeInTheDocument();
    expect(screen.queryByText("Contatore mobile collegato")).not.toBeInTheDocument();
    expect(screen.queryByText("Allegati")).not.toBeInTheDocument();
    expect(within(panel("Percorso operatore")).getAllByRole("link").map((link) => link.textContent)).toEqual(["Apri mini-app"]);
  });

  test("treats empty date strings as missing values", async () => {
    mocks.getActivity.mockResolvedValue({
      ...emptyActivity,
      started_at: "",
      ended_at: "",
      server_received_at: "",
      submitted_at: "",
      reviewed_at: "",
    });
    await renderPage();
    expect(infoValue("Inizio")).toBe("—");
    expect(infoValue("Fine")).toBe("—");
    expect(infoValue("Ricezione server")).toBe("—");
    expect(infoValue("Invio revisione")).toBe("Non inviato");
    expect(infoValue("Data revisione")).toBe("—");
  });

  test("uses declared duration and known status labels", async () => {
    mocks.getActivity.mockResolvedValue({ ...emptyActivity, status: "approved", duration_minutes_declared: 0 });
    await renderPage();
    expect(screen.getByText("Approvata").className).toContain("bg-emerald-50 text-emerald-700");
    expect(infoValue("Durata")).toBe("0 min dichiarati");
  });

  test("shows dashes when gps coordinates are partial", async () => {
    mocks.getActivity.mockResolvedValue(emptyActivity);
    mocks.getActivityGpsSummary.mockResolvedValue({
      total_distance_km: 0,
      total_duration_seconds: 0,
      provider_name: "",
      start_latitude: 1,
      start_longitude: null,
      end_latitude: null,
      end_longitude: 2,
    });
    await renderPage();
    expect(infoValue("Distanza")).toBe("0 km");
    expect(infoValue("Durata track")).toBe("0 sec");
    expect(infoValue("Provider")).toBe("—");
    expect(infoValue("Start")).toBe("—");
    expect(infoValue("End")).toBe("—");
  });
});

describe("AttivitaDetailPage linked meter reading", () => {
  const reading = {
    id: "reading-1",
    punto_consegna: "CNT-001",
    matricola: "MAT-001",
    lettura_finale: "258.000",
    data_lettura: "2026-06-29",
    photo_url: null,
    source: "mobile",
    record_kind: "meter_reading",
  };

  test("renders full linked meter reading card", async () => {
    mocks.getActivity.mockResolvedValue({ ...fullActivity, linked_meter_reading: reading });
    await renderPage();
    expect(screen.getByText("Attività mobile collegata al contatore CNT-001 con lettura 258.000.")).toBeInTheDocument();
    expect(screen.getByText("Contatore mobile collegato")).toBeInTheDocument();
    expect(screen.getByText("CNT-001")).toBeInTheDocument();
    expect(
      screen.getByText(`Matr. MAT-001 · Lettura 258.000 · ${new Date("2026-06-29").toLocaleDateString("it-IT")}`),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Apri registro Catasto" })).toHaveAttribute("href", "/catasto/letture-contatori");
  });

  test("renders minimal linked meter reading card", async () => {
    mocks.getActivity.mockResolvedValue({
      ...fullActivity,
      linked_meter_reading: { ...reading, matricola: null, lettura_finale: null, data_lettura: null },
    });
    await renderPage();
    expect(screen.getByText("Attività mobile collegata al contatore CNT-001.")).toBeInTheDocument();
    expect(screen.getByText("Matricola assente")).toBeInTheDocument();
  });

  test.each([
    ["not an object", "reading"],
    ["missing id", { punto_consegna: "CNT-001" }],
    ["missing punto consegna", { id: "reading-1" }],
  ])("ignores a linked meter reading that is %s", async (_label, value) => {
    mocks.getActivity.mockResolvedValue({ ...fullActivity, linked_meter_reading: value });
    await renderPage();
    expect(screen.queryByText("Contatore mobile collegato")).not.toBeInTheDocument();
    expect(screen.getByText("Assegnata all'operatore 7.")).toBeInTheDocument();
  });
});

describe("AttivitaDetailPage attachments", () => {
  const attachments = [
    {
      id: "att-1",
      original_filename: "foto.png",
      mime_type: "image/png",
      file_size_bytes: 1024,
      attachment_type: "photo",
    },
    { id: "att-2" },
  ];

  test("renders attachment cards with fallbacks", async () => {
    mocks.getActivityAttachments.mockResolvedValue(attachments);
    await renderPage();
    expect(panelCount("Esito revisione e allegati")).toBe("5");
    expect(screen.getByText("Allegati")).toBeInTheDocument();
    expect(screen.getByText("foto.png")).toBeInTheDocument();
    expect(screen.getByText("image/png · 1024 bytes")).toBeInTheDocument();
    expect(screen.getByText("photo")).toBeInTheDocument();
    expect(screen.getByText("Allegato")).toBeInTheDocument();
    expect(screen.getByText("tipo sconosciuto")).toBeInTheDocument();
    expect(screen.getByText("file")).toBeInTheDocument();
  });

  test("downloads attachments with the original or fallback filename", async () => {
    mocks.getActivityAttachments.mockResolvedValue(attachments);
    mocks.downloadAttachment.mockResolvedValue(undefined);
    await renderPage();
    const buttons = screen.getAllByRole("button", { name: "Scarica" });
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    await flush();
    expect(mocks.downloadAttachment).toHaveBeenNthCalledWith(1, "att-1", "foto.png");
    expect(mocks.downloadAttachment).toHaveBeenNthCalledWith(2, "att-2", "attachment");
  });

  test("shows download errors from an Error and a non-Error", async () => {
    mocks.getActivityAttachments.mockResolvedValue(attachments);
    mocks.downloadAttachment.mockRejectedValueOnce(new Error("Download KO"));
    const first = await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Scarica" })[0]);
    await flush();
    expect(screen.getByText("Download KO")).toBeInTheDocument();
    first.unmount();

    mocks.downloadAttachment.mockRejectedValueOnce("bad");
    await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Scarica" })[0]);
    await flush();
    expect(screen.getByText("Errore download allegato")).toBeInTheDocument();
  });

  test("opens blob and text previews, revoking previous urls", async () => {
    mocks.getActivityAttachments.mockResolvedValue(attachments);
    mocks.getAttachmentPreviewData
      .mockResolvedValueOnce({ blob: new Blob(["x"]), filename: "server.png", mimeType: "image/png" })
      .mockResolvedValueOnce({ blob: new Blob(["y"]), filename: "server.txt", mimeType: "text/plain", textContent: "ciao" })
      .mockResolvedValueOnce({ blob: new Blob(["z"]), mimeType: "application/pdf" });
    const view = await renderPage();
    expect(previewProps()).toEqual({
      open: false,
      title: "Anteprima allegato",
      url: null,
      mimeType: null,
      textContent: null,
    });

    const previews = screen.getAllByRole("button", { name: "Anteprima" });
    fireEvent.click(previews[0]);
    await flush();
    expect(mocks.getAttachmentPreviewData).toHaveBeenNthCalledWith(1, "att-1");
    expect(previewProps()).toEqual({
      open: true,
      title: "foto.png",
      url: "blob:preview",
      mimeType: "image/png",
      textContent: null,
    });

    fireEvent.click(previews[1]);
    await flush();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
    expect(previewProps()).toEqual({
      open: true,
      title: "server.txt",
      url: null,
      mimeType: "text/plain",
      textContent: "ciao",
    });

    const revokeCalls = vi.mocked(URL.revokeObjectURL).mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Chiudi anteprima" }));
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(revokeCalls);
    expect(previewProps().open).toBe(false);

    mocks.getActivityAttachments.mockResolvedValue([{ id: "att-3" }]);
    view.unmount();
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Anteprima" }));
    await flush();
    expect(previewProps()).toMatchObject({ open: true, title: "Allegato", url: "blob:preview", mimeType: "application/pdf" });
  });

  test("closing a blob preview revokes the url and unmount cleans up", async () => {
    mocks.getActivityAttachments.mockResolvedValue(attachments);
    mocks.getAttachmentPreviewData.mockResolvedValue({ blob: new Blob(["x"]), mimeType: "image/png" });
    const view = await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Anteprima" })[0]);
    await flush();
    vi.mocked(URL.revokeObjectURL).mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Chiudi anteprima" }));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");

    fireEvent.click(screen.getAllByRole("button", { name: "Anteprima" })[0]);
    await flush();
    vi.mocked(URL.revokeObjectURL).mockClear();
    view.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });

  test("shows preview errors from an Error and a non-Error", async () => {
    mocks.getActivityAttachments.mockResolvedValue(attachments);
    mocks.getAttachmentPreviewData.mockRejectedValueOnce(new Error("Preview KO"));
    const first = await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Anteprima" })[0]);
    await flush();
    expect(screen.getByText("Preview KO")).toBeInTheDocument();
    first.unmount();

    mocks.getAttachmentPreviewData.mockRejectedValueOnce("bad");
    await renderPage();
    fireEvent.click(screen.getAllByRole("button", { name: "Anteprima" })[0]);
    await flush();
    expect(screen.getByText("Errore anteprima allegato")).toBeInTheDocument();
  });
});
