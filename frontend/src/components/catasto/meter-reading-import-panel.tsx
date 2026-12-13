"use client";

import { useState } from "react";

import { catastoImportMeterReadings, catastoValidateMeterReadingsImport } from "@/lib/api/catasto";
import { getStoredAccessToken } from "@/lib/auth";
import { errorMessageOr } from "@/lib/presentation";
import { MeterReadingImportForm, type MeterReadingImportMode } from "./meter-reading-import-form";
import { MeterReadingImportOutcome } from "./meter-reading-import-outcome";
import type { MeterReadingImportReportItem } from "./meter-reading-import-report";

export function MeterReadingImportPanel() {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [anno, setAnno] = useState("");
  const [mode, setMode] = useState<MeterReadingImportMode>("upsert");
  const [previews, setPreviews] = useState<MeterReadingImportReportItem[]>([]);
  const [busy, setBusy] = useState<"validate" | "import" | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const annoOverride = anno ? Number(anno) : undefined;

  async function validateSingleFile(token: string, file: File): Promise<MeterReadingImportReportItem> {
    const preview = await catastoValidateMeterReadingsImport(token, file, { anno: annoOverride });
    return { filename: file.name, preview };
  }

  async function runFileBatch(
    kind: "validate" | "import",
    startMessage: string,
    failureMessage: string,
    processFiles: (token: string) => Promise<void>,
  ) {
    const token = getStoredAccessToken();
    if (!token) return;
    try {
      setBusy(kind);
      setError(null);
      setMessages([]);
      setProgressMessage(startMessage);
      await processFiles(token);
    } catch (e) {
      setError(errorMessageOr(e, failureMessage));
    } finally {
      setProgressMessage(null);
      setBusy(null);
    }
  }

  async function handleValidateAll() {
    await runFileBatch("validate", "Validazione file in corso...", "Validazione fallita", async (token) => {
      const results: MeterReadingImportReportItem[] = [];
      for (const file of selectedFiles) {
        setProgressMessage(`Validazione ${file.name}...`);
        results.push(await validateSingleFile(token, file));
      }
      setPreviews(results);
    });
  }

  async function handleImportAll() {
    await runFileBatch("import", "Import file in corso...", "Import fallito", async (token) => {
      const importMessages: string[] = [];
      const nextPreviews: MeterReadingImportReportItem[] = [];
      for (const file of selectedFiles) {
        setProgressMessage(`Import ${file.name}...`);
        const result = await catastoImportMeterReadings(token, file, { anno: annoOverride, mode });
        importMessages.push(
          `${file.name}: ${result.righe_importate} righe salvate, ${result.righe_con_warning} con warning, ${result.righe_scartate} scartate.`,
        );
        nextPreviews.push(await validateSingleFile(token, file));
      }
      setMessages(importMessages);
      setPreviews(nextPreviews);
    });
  }

  return (
    <div className="space-y-5">
      <MeterReadingImportForm
        files={selectedFiles}
        anno={anno}
        mode={mode}
        busy={busy}
        progressMessage={progressMessage}
        onFilesChange={setSelectedFiles}
        onAnnoChange={setAnno}
        onModeChange={setMode}
        onValidate={() => void handleValidateAll()}
        onImport={() => void handleImportAll()}
      />
      <MeterReadingImportOutcome error={error} messages={messages} previews={previews} />
    </div>
  );
}
