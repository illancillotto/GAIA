import { catastoDownloadDistrettoParticelleExport } from "@/lib/api/catasto-distretti-export";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import type { CatAnomalia, CatParticella } from "@/types/catasto";
import type { DistrettoDetailState } from "./use-distretto-detail";

export function formatHaFromMq(value: string | number): string {
  const mq = Number(value);
  const ha = (Number.isFinite(mq) ? mq : 0) / 10_000;
  return new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ha);
}

function particellaExportRow(item: CatParticella): string[] {
  return [
    item.nome_comune ?? "—",
    `Fg.${item.foglio} Part.${item.particella}${item.subalterno ? ` Sub.${item.subalterno}` : ""}`,
    item.superficie_mq ? `${formatHaFromMq(item.superficie_mq)} ha` : "—",
    item.superficie_grafica_mq ? `${formatHaFromMq(item.superficie_grafica_mq)} ha` : "—",
  ];
}

function anomaliaExportRow(item: CatAnomalia, empty: string): string[] {
  return [
    item.severita ?? empty,
    item.tipo ?? empty,
    item.status ?? empty,
    item.descrizione ?? empty,
  ];
}

function triggerDownload(content: BlobPart, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function createDistrettoFileExportActions(
  {
    distretto,
    tab,
    anno,
    anomalie,
    setExportError,
  }: DistrettoDetailState,
) {
  async function downloadParticelleExport(format: "csv" | "xlsx"): Promise<void> {
    // Invocata solo da exportCurrentCsv/exportCurrentXls dopo la guardia `if (!distretto)` sulla stessa closure.
    const token = getStoredAccessToken();
    if (!token) {
      setExportError("Token di accesso non disponibile");
      return;
    }
    try {
      setExportError(null);
      const blob = await catastoDownloadDistrettoParticelleExport(token, distretto!.id, format);
      triggerDownload(
        blob,
        format === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "text/csv;charset=utf-8",
        `distretto-${distretto!.num_distretto}-particelle-qgis.${format}`,
      );
    } catch (error) {
      setExportError(errorMessageOr(error, "Errore download export distretto"));
    }
  }

  function exportCurrentCsv(): void {
    if (!distretto) return;
    if (tab === "particelle") {
      void downloadParticelleExport("csv");
      return;
    }
    const filename = `distretto-${distretto.num_distretto}-${tab}-${anno}.csv`;
    const rows = [
      ["Severita", "Tipo", "Stato", "Descrizione"],
      ...anomalie.map((item) => anomaliaExportRow(item, "")),
    ];
    const content = rows
      .map((row) => row.map((value) => `"${String(value).replaceAll("\"", "\"\"")}"`).join(";"))
      .join("\n");
    triggerDownload(content, "text/csv;charset=utf-8", filename);
  }

  function exportCurrentXls(): void {
    if (!distretto) return;
    if (tab === "particelle") {
      void downloadParticelleExport("xlsx");
      return;
    }
    const filename = `distretto-${distretto.num_distretto}-${tab}-${anno}.xls`;
    const headers = ["Severita", "Tipo", "Stato", "Descrizione"];
    const rows = anomalie.map((item) => anomaliaExportRow(item, ""));
    const table = `
      <table>
        <thead><tr>${headers.map((header) => `<th>${header}</th>`).join("")}</tr></thead>
        <tbody>${rows.map((row) => `<tr>${row.map((value) => `<td>${String(value)}</td>`).join("")}</tr>`).join("")}</tbody>
      </table>
    `;
    triggerDownload(`\ufeff${table}`, "application/vnd.ms-excel;charset=utf-8", filename);
  }

  return {
    exportCurrentCsv,
    exportCurrentXls,
  };
}

export function createDistrettoPrintActions(
  {
    distretto,
    tab,
    anno,
    particelle,
    anomalie,
  }: DistrettoDetailState,
) {
  function exportCurrentPdf(): void {
    if (!distretto) return;
    const [headers, rows]: [string[], string[][]] = tab === "particelle"
      ? [["Comune", "Riferimento", "Sup. catastale (ha)", "Sup. grafica (ha)"], particelle.map(particellaExportRow)]
      : [["Sev", "Tipo", "Stato", "Descrizione"], anomalie.map((item) => anomaliaExportRow(item, "—"))];
    const popup = window.open("", "_blank", "width=1200,height=800");
    if (!popup) return;
    popup.document.write(`
      <html>
        <head>
          <title>Distretto ${distretto.num_distretto}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #111827; }
            h1 { font-size: 20px; margin-bottom: 4px; }
            p { color: #6b7280; margin-bottom: 16px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #d1d5db; padding: 8px; text-align: left; font-size: 12px; vertical-align: top; }
            th { background: #f3f4f6; }
          </style>
        </head>
        <body>
          <h1>Distretto ${distretto.num_distretto}</h1>
          <p>${distretto.nome_distretto ?? ""} · ${tab} · anno ${anno}</p>
          <table>
            <thead><tr>${headers.map((header) => `<th>${header}</th>`).join("")}</tr></thead>
            <tbody>${rows.map((row) => `<tr>${row.map((value) => `<td>${String(value)}</td>`).join("")}</tr>`).join("")}</tbody>
          </table>
        </body>
      </html>
    `);
    popup.document.close();
    popup.focus();
    popup.print();
  }

  return {
    exportCurrentPdf,
  };
}
