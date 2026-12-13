import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import CatastoDistrettoDetailPage from "@/app/catasto/distretti/[id]/page";

type MockColumn = {
  header: string;
  cell: (context: { row: { original: Record<string, unknown> } }) => ReactNode;
};

const mocks = vi.hoisted(() => ({
  getStoredAccessToken: vi.fn(),
  catastoDownloadDistrettoParticelleExport: vi.fn(),
  catastoGetDistretto: vi.fn(),
  catastoGetDistrettoKpi: vi.fn(),
  catastoGetImportHistory: vi.fn(),
  catastoListAnomalie: vi.fn(),
  catastoListParticelle: vi.fn(),
  routerPush: vi.fn(),
  embedded: null as string | null,
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "distretto-8" }),
  useRouter: () => ({ push: mocks.routerPush }),
  useSearchParams: () => ({ get: (key: string) => (key === "embedded" ? mocks.embedded : null) }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, className }: { children: ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/auth", () => ({
  getStoredAccessToken: mocks.getStoredAccessToken,
}));

vi.mock("@/lib/api/catasto-distretti-export", () => ({
  catastoDownloadDistrettoParticelleExport: mocks.catastoDownloadDistrettoParticelleExport,
}));

vi.mock("@/lib/api/catasto", () => ({
  catastoGetDistretto: mocks.catastoGetDistretto,
  catastoGetDistrettoKpi: mocks.catastoGetDistrettoKpi,
  catastoGetImportHistory: mocks.catastoGetImportHistory,
  catastoListAnomalie: mocks.catastoListAnomalie,
  catastoListParticelle: mocks.catastoListParticelle,
}));

vi.mock("@/components/catasto/catasto-page", () => ({
  CatastoPage: ({ children, title }: { children: ReactNode; title: string }) => (
    <main>
      <h1 data-testid="page-title">{title}</h1>
      {children}
    </main>
  ),
}));

vi.mock("@/components/table/data-table", () => ({
  DataTable: ({
    data,
    columns,
    onRowClick,
    emptyTitle,
    emptyDescription,
  }: {
    data: Array<Record<string, unknown> & { id: string }>;
    columns: MockColumn[];
    onRowClick?: (row: Record<string, unknown> & { id: string }) => void;
    emptyTitle: string;
    emptyDescription: string;
  }) => (
    <div data-testid="data-table">
      <p>{emptyTitle}</p>
      <p>{emptyDescription}</p>
      {data.map((row) => (
        <div key={row.id} data-testid={`row-${row.id}`}>
          {columns.map((column) => (
            <div key={column.header} data-testid={`cell-${row.id}-${column.header}`}>
              {column.cell({ row: { original: row } })}
            </div>
          ))}
          {onRowClick ? (
            <button type="button" onClick={() => onRowClick(row)}>
              Apri {row.id}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  ),
}));

vi.mock("@/components/ui/metric-card", () => ({
  MetricCard: ({ label, value }: { label: string; value: ReactNode }) => (
    <div data-testid={`metric-${label}`}>{value}</div>
  ),
}));

vi.mock("@/components/catasto/AnomaliaStatusBadge", () => ({
  AnomaliaStatusBadge: ({ severita }: { severita: string }) => <span>badge:{severita}</span>,
}));

vi.mock("@/components/catasto/AnomaliaStatusPill", () => ({
  AnomaliaStatusPill: ({ status }: { status: string }) => <span>pill:{status}</span>,
}));

const DISTRETTO = {
  id: "distretto-8",
  num_distretto: "8",
  nome_distretto: "Terralba",
  decreto_istitutivo: null,
  data_decreto: null,
  attivo: true,
  note: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

const KPI = {
  distretto_id: "distretto-8",
  anno: 2026,
  num_distretto: "8",
  totale_particelle: 12,
  totale_utenze: 4,
  totale_anomalie: 1,
  anomalie_error: 0,
  importo_totale_0648: "100",
  importo_totale_0985: "50",
  superficie_irrigabile_mq: "125000",
};

const PARTICELLE = [
  {
    id: "part-1",
    nome_comune: "ARBOREA",
    cod_comune_capacitas: 95,
    foglio: "5",
    particella: "120",
    subalterno: "3",
    superficie_mq: "12345",
    superficie_grafica_mq: "990",
    num_distretto: "8",
  },
  {
    id: "part-2",
    nome_comune: null,
    cod_comune_capacitas: 77,
    foglio: "6",
    particella: "121",
    subalterno: null,
    superficie_mq: null,
    superficie_grafica_mq: null,
    num_distretto: "8",
  },
];

const ANOMALIE = [
  {
    id: "anom-1",
    tipo: "SUP_ECCEDENTE",
    severita: "error",
    status: "aperta",
    descrizione: "Superficie \"eccedente\"",
  },
  {
    id: "anom-2",
    tipo: null,
    severita: null,
    status: null,
    descrizione: null,
  },
];

const createdBlobs: Blob[] = [];
const downloadedNames: string[] = [];

function importHistory(anni: Array<number | null>, status = "completed") {
  return anni.map((anno, index) => ({ id: index + 1, filename: `f${index}.xlsx`, status, anno_campagna: anno }));
}

async function renderLoaded(): Promise<void> {
  render(<CatastoDistrettoDetailPage />);
  await waitFor(() => expect(mocks.catastoListParticelle).toHaveBeenCalledTimes(1));
  await screen.findByText("2 righe");
  await screen.findByTestId("row-part-2");
}

async function openAnomalieTab(): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: "Anomalie" }));
  await waitFor(() => expect(mocks.catastoListAnomalie).toHaveBeenCalledTimes(1));
  await screen.findByTestId("row-anom-2");
  await screen.findByText("Non risultano anomalie aperte per questo distretto/anno.");
}

function mockPopup() {
  const popup = {
    document: { write: vi.fn(), close: vi.fn() },
    focus: vi.fn(),
    print: vi.fn(),
  };
  const openSpy = vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  return { popup, openSpy };
}

describe("CatastoDistrettoDetailPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-15T10:00:00Z"));
    createdBlobs.length = 0;
    downloadedNames.length = 0;
    mocks.embedded = null;
    mocks.getStoredAccessToken.mockReturnValue("token");
    mocks.catastoGetImportHistory.mockResolvedValue(importHistory([2026]));
    mocks.catastoGetDistretto.mockResolvedValue(DISTRETTO);
    mocks.catastoGetDistrettoKpi.mockResolvedValue(KPI);
    mocks.catastoListParticelle.mockResolvedValue(PARTICELLE);
    mocks.catastoListAnomalie.mockResolvedValue({ items: ANOMALIE });
    mocks.catastoDownloadDistrettoParticelleExport.mockResolvedValue(new Blob(["export"], { type: "text/plain" }));
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob: Blob | MediaSource) => {
      createdBlobs.push(blob as Blob);
      return "blob:export";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloadedNames.push(this.download);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test("does not load anything without an access token", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    render(<CatastoDistrettoDetailPage />);

    expect(screen.getByTestId("page-title")).toHaveTextContent("Distretto");
    expect(screen.getByTestId("metric-Particelle")).toHaveTextContent("—");
    expect(screen.getByText("Caricamento…", { selector: "p.text-sm.text-gray-500" })).toBeInTheDocument();
    expect(screen.getByText("Sto caricando le particelle.")).toBeInTheDocument();
    expect(mocks.catastoGetImportHistory).not.toHaveBeenCalled();
  });

  test("loads district, KPI and parcels keeping the non-padded num_distretto", async () => {
    await renderLoaded();

    expect(mocks.catastoGetDistretto).toHaveBeenCalledWith("token", "distretto-8");
    expect(mocks.catastoGetDistrettoKpi).toHaveBeenCalledWith("token", "distretto-8", 2026);
    expect(mocks.catastoListParticelle).toHaveBeenCalledWith("token", { distretto: "8", limit: 200 });
    expect(mocks.catastoListAnomalie).not.toHaveBeenCalled();
    expect(screen.getByTestId("page-title")).toHaveTextContent("Distretto 8");
    expect(screen.getByText("Terralba")).toBeInTheDocument();
    expect(screen.getByText("8", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByTestId("metric-Particelle")).toHaveTextContent("12");
    expect(screen.getByTestId("metric-Utenze")).toHaveTextContent("4");
    expect(screen.getByTestId("metric-Importo 0648")).toHaveTextContent(/100,00\s€/);
    expect(screen.getByTestId("metric-Importo 0985")).toHaveTextContent(/50,00\s€/);
    expect(screen.getByText("Nessuna particella")).toBeInTheDocument();
    expect(screen.queryByText(/non risulta ancora caricato/)).not.toBeInTheDocument();
    expect(screen.queryByText("Errore caricamento")).not.toBeInTheDocument();

    expect(screen.getByTestId("cell-part-1-Comune")).toHaveTextContent("ARBOREACodice Capacitas 95");
    expect(screen.getByTestId("cell-part-2-Comune")).toHaveTextContent("77Codice Capacitas 77");
    expect(screen.getByTestId("cell-part-1-Riferimento")).toHaveTextContent("Fg.5 Part.120 Sub.3");
    expect(screen.getByTestId("cell-part-2-Riferimento").textContent).toBe("Fg.6 Part.121");
    expect(screen.getByTestId("cell-part-1-Sup. catastale (ha)")).toHaveTextContent("1,23 ha");
    expect(screen.getByTestId("cell-part-2-Sup. catastale (ha)")).toHaveTextContent("—");
    expect(screen.getByTestId("cell-part-1-Sup. grafica (ha)")).toHaveTextContent("0,10 ha");
    expect(screen.getByTestId("cell-part-2-Sup. grafica (ha)")).toHaveTextContent("—");
    expect(screen.getByText("Particelle", { selector: "span" })).toBeInTheDocument();
  });

  test("formats numeric values and falls back to zero for invalid amounts and surfaces", async () => {
    mocks.catastoGetDistrettoKpi.mockResolvedValue({ ...KPI, importo_totale_0648: 250.5, importo_totale_0985: "n/d" });
    mocks.catastoListParticelle.mockResolvedValue([
      { ...PARTICELLE[0], superficie_mq: 20000, superficie_grafica_mq: "n/d" },
      PARTICELLE[1],
    ]);
    await renderLoaded();

    expect(screen.getByTestId("metric-Importo 0648")).toHaveTextContent(/250,50\s€/);
    expect(screen.getByTestId("metric-Importo 0985")).toHaveTextContent(/0,00\s€/);
    expect(screen.getByTestId("cell-part-1-Sup. catastale (ha)")).toHaveTextContent("2,00 ha");
    expect(screen.getByTestId("cell-part-1-Sup. grafica (ha)")).toHaveTextContent("0,00 ha");
  });

  test("navigates to the parcel detail, embedded or not", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Apri part-1" }));
    expect(mocks.routerPush).toHaveBeenLastCalledWith("/catasto/particelle/part-1");
  });

  test("keeps the embedded flag when navigating to the parcel detail", async () => {
    mocks.embedded = "1";
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Apri part-2" }));
    expect(mocks.routerPush).toHaveBeenLastCalledWith("/catasto/particelle/part-2?embedded=1");
  });

  test("switches to the latest imported year when the current year is missing", async () => {
    mocks.catastoGetImportHistory.mockResolvedValue([
      ...importHistory([2024, 2025]),
      ...importHistory([2026], "failed"),
      ...importHistory([null]),
    ]);
    render(<CatastoDistrettoDetailPage />);

    await waitFor(() => expect(mocks.catastoGetDistrettoKpi).toHaveBeenCalledWith("token", "distretto-8", 2025));
    await screen.findByText("2 righe");
    expect(mocks.catastoGetImportHistory).toHaveBeenCalledTimes(2);
    expect(mocks.catastoGetDistrettoKpi).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText("L'anno corrente (2026) non risulta ancora caricato. Mostro i dati dell'anno 2025."),
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveValue("2025");
  });

  test("switches to a future imported year without any notice", async () => {
    mocks.catastoGetImportHistory.mockResolvedValue(importHistory([2027]));
    render(<CatastoDistrettoDetailPage />);

    await waitFor(() => expect(mocks.catastoGetDistrettoKpi).toHaveBeenCalledWith("token", "distretto-8", 2027));
    await screen.findByText("2 righe");
    expect(screen.queryByText(/non risulta ancora caricato/)).not.toBeInTheDocument();
    expect(screen.getByRole("combobox")).toHaveValue("2027");
  });

  test("keeps the selected year when nothing has been imported yet", async () => {
    mocks.catastoGetImportHistory.mockResolvedValue([]);
    await renderLoaded();

    expect(mocks.catastoGetDistrettoKpi).toHaveBeenCalledWith("token", "distretto-8", 2026);
    expect(screen.getByRole("option", { name: "2027" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "2024" })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "2024" } });
    await waitFor(() => expect(mocks.catastoGetDistrettoKpi).toHaveBeenLastCalledWith("token", "distretto-8", 2024));
    await waitFor(() => expect(mocks.catastoListParticelle).toHaveBeenCalledTimes(2));
  });

  test("loads open anomalies for the anomalie tab and renders their columns", async () => {
    await renderLoaded();
    await openAnomalieTab();

    expect(mocks.catastoListAnomalie).toHaveBeenCalledWith("token", {
      distretto: "8",
      anno: 2026,
      status: "aperta",
      page: 1,
      pageSize: 200,
    });
    expect(screen.getByText("Anomalie", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vista completa" })).toHaveAttribute("href", "/catasto/anomalie");
    expect(screen.getByText("Nessuna anomalia")).toBeInTheDocument();
    expect(screen.getByTestId("cell-anom-1-Sev")).toHaveTextContent("badge:error");
    expect(screen.getByTestId("cell-anom-1-Tipo")).toHaveTextContent("SUP_ECCEDENTE");
    expect(screen.getByTestId("cell-anom-1-Stato")).toHaveTextContent("pill:aperta");
    expect(screen.getByTestId("cell-anom-1-Descrizione")).toHaveTextContent("Superficie \"eccedente\"");
    expect(screen.getByTestId("cell-anom-2-Descrizione")).toHaveTextContent("—");
    expect(screen.queryByRole("button", { name: "Apri anom-1" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Particelle" }));
    await waitFor(() => expect(mocks.catastoListParticelle).toHaveBeenCalledTimes(2));
  });

  test("shows the load error message, with a fallback for non-Error failures", async () => {
    mocks.catastoGetDistretto.mockRejectedValueOnce(new Error("Distretto non trovato"));
    const { unmount } = render(<CatastoDistrettoDetailPage />);
    await screen.findByText("Distretto non trovato");
    expect(screen.getByText("Errore caricamento")).toBeInTheDocument();
    expect(screen.getByTestId("metric-Particelle")).toHaveTextContent("—");
    expect(screen.getByTestId("metric-Importo 0648")).toHaveTextContent("—");
    expect(screen.getByTestId("page-title").textContent).toBe("Distretto");
    unmount();

    mocks.catastoGetImportHistory.mockRejectedValueOnce("boom");
    render(<CatastoDistrettoDetailPage />);
    await screen.findByText("Errore caricamento distretto");
  });

  test("ignores exports before the district is loaded", async () => {
    mocks.getStoredAccessToken.mockReturnValue(null);
    const openSpy = vi.spyOn(window, "open");
    render(<CatastoDistrettoDetailPage />);

    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));
    fireEvent.click(screen.getByRole("button", { name: "Esporta XLSX" }));
    fireEvent.click(screen.getByRole("button", { name: "Esporta PDF" }));

    expect(mocks.catastoDownloadDistrettoParticelleExport).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();
  });

  test("downloads parcel exports from the backend with the num_distretto filename", async () => {
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));
    await waitFor(() => expect(downloadedNames).toEqual(["distretto-8-particelle-qgis.csv"]));
    expect(mocks.catastoDownloadDistrettoParticelleExport).toHaveBeenCalledWith("token", "distretto-8", "csv");
    expect(createdBlobs[0].type).toBe("text/csv;charset=utf-8");

    fireEvent.click(screen.getByRole("button", { name: "Esporta XLSX" }));
    await waitFor(() => expect(downloadedNames).toHaveLength(2));
    expect(downloadedNames[1]).toBe("distretto-8-particelle-qgis.xlsx");
    expect(mocks.catastoDownloadDistrettoParticelleExport).toHaveBeenLastCalledWith("token", "distretto-8", "xlsx");
    expect(createdBlobs[1].type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:export");
    expect(document.querySelector("a[download]")).toBeNull();
  });

  test("reports parcel export failures and missing tokens", async () => {
    await renderLoaded();

    mocks.catastoDownloadDistrettoParticelleExport.mockRejectedValueOnce(new Error("Export fallito"));
    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));
    await screen.findByText("Export fallito");
    expect(screen.getByText("Errore export")).toBeInTheDocument();

    mocks.catastoDownloadDistrettoParticelleExport.mockRejectedValueOnce("boom");
    fireEvent.click(screen.getByRole("button", { name: "Esporta XLSX" }));
    await screen.findByText("Errore download export distretto");

    mocks.getStoredAccessToken.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));
    await screen.findByText("Token di accesso non disponibile");
    expect(mocks.catastoDownloadDistrettoParticelleExport).toHaveBeenCalledTimes(2);
  });

  test("exports the anomalie view as CSV and XLS built client-side", async () => {
    await renderLoaded();
    await openAnomalieTab();

    fireEvent.click(screen.getByRole("button", { name: "Esporta CSV" }));
    fireEvent.click(screen.getByRole("button", { name: "Esporta XLSX" }));

    expect(mocks.catastoDownloadDistrettoParticelleExport).not.toHaveBeenCalled();
    expect(downloadedNames).toEqual(["distretto-8-anomalie-2026.csv", "distretto-8-anomalie-2026.xls"]);
    expect(createdBlobs[0].type).toBe("text/csv;charset=utf-8");
    expect(await createdBlobs[0].text()).toBe(
      [
        "\"Severita\";\"Tipo\";\"Stato\";\"Descrizione\"",
        "\"error\";\"SUP_ECCEDENTE\";\"aperta\";\"Superficie \"\"eccedente\"\"\"",
        "\"\";\"\";\"\";\"\"",
      ].join("\n"),
    );
    expect(createdBlobs[1].type).toBe("application/vnd.ms-excel;charset=utf-8");
    const xls = await createdBlobs[1].text();
    const xlsBytes = new Uint8Array(await createdBlobs[1].arrayBuffer());
    expect(Array.from(xlsBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(xls).toContain(
      "<thead><tr><th>Severita</th><th>Tipo</th><th>Stato</th><th>Descrizione</th></tr></thead>",
    );
    expect(xls).toContain(
      "<tbody><tr><td>error</td><td>SUP_ECCEDENTE</td><td>aperta</td><td>Superficie \"eccedente\"</td></tr>"
        + "<tr><td></td><td></td><td></td><td></td></tr></tbody>",
    );
  });

  test("prints the parcel view as PDF", async () => {
    await renderLoaded();
    const { popup, openSpy } = mockPopup();

    fireEvent.click(screen.getByRole("button", { name: "Esporta PDF" }));

    expect(openSpy).toHaveBeenCalledWith("", "_blank", "width=1200,height=800");
    const html = popup.document.write.mock.calls[0][0] as string;
    expect(html).toContain("<title>Distretto 8</title>");
    expect(html).toContain("<h1>Distretto 8</h1>");
    expect(html).toContain("<p>Terralba · particelle · anno 2026</p>");
    expect(html).toContain(
      "<thead><tr><th>Comune</th><th>Riferimento</th><th>Sup. catastale (ha)</th><th>Sup. grafica (ha)</th></tr></thead>",
    );
    expect(html).toContain(
      "<tbody><tr><td>ARBOREA</td><td>Fg.5 Part.120 Sub.3</td><td>1,23 ha</td><td>0,10 ha</td></tr>"
        + "<tr><td>—</td><td>Fg.6 Part.121</td><td>—</td><td>—</td></tr></tbody>",
    );
    expect(popup.document.close).toHaveBeenCalled();
    expect(popup.focus).toHaveBeenCalled();
    expect(popup.print).toHaveBeenCalled();
  });

  test("prints the anomalie view as PDF and tolerates a blocked popup", async () => {
    mocks.catastoGetDistretto.mockResolvedValue({ ...DISTRETTO, num_distretto: "291", nome_distretto: null });
    render(<CatastoDistrettoDetailPage />);
    await waitFor(() => expect(mocks.catastoListParticelle).toHaveBeenCalledWith("token", { distretto: "291", limit: 200 }));
    await screen.findByText("2 righe");
    await openAnomalieTab();
    expect(mocks.catastoListAnomalie).toHaveBeenCalledWith("token", expect.objectContaining({ distretto: "291" }));
    expect(screen.getByText("—", { selector: "p.text-lg" })).toBeInTheDocument();

    const { popup } = mockPopup();
    fireEvent.click(screen.getByRole("button", { name: "Esporta PDF" }));
    const html = popup.document.write.mock.calls[0][0] as string;
    expect(html).toContain("<title>Distretto 291</title>");
    expect(html).toContain("<p> · anomalie · anno 2026</p>");
    expect(html).toContain("<thead><tr><th>Sev</th><th>Tipo</th><th>Stato</th><th>Descrizione</th></tr></thead>");
    expect(html).toContain(
      "<tbody><tr><td>error</td><td>SUP_ECCEDENTE</td><td>aperta</td><td>Superficie \"eccedente\"</td></tr>"
        + "<tr><td>—</td><td>—</td><td>—</td><td>—</td></tr></tbody>",
    );

    vi.spyOn(window, "open").mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Esporta PDF" }));
    expect(popup.print).toHaveBeenCalledTimes(1);
  });
});
