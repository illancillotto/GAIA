"use client";

import { useEffect, useState } from "react";

import { type ImportResult, ImportWhiteModalBody } from "@/components/operazioni/import-white-modal-body";
import { importWhiteReports } from "@/features/operazioni/api/client";

type ImportWhiteModalProps = {
  open: boolean;
  onClose: (didImport: boolean) => void;
};

export function ImportWhiteModal({ open, onClose }: ImportWhiteModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedFile(null);
      setIsDragging(false);
      setIsImporting(false);
      setError(null);
      setResult(null);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  async function handleImport(): Promise<void> {
    if (!selectedFile) {
      setError("Seleziona un file .xlsx da importare.");
      return;
    }

    setIsImporting(true);
    setError(null);
    try {
      const response = await importWhiteReports(selectedFile);
      setResult(response);
    } catch (currentError) {
      setError(currentError instanceof Error ? currentError.message : "Import non riuscito");
    } finally {
      setIsImporting(false);
    }
  }

  function handleFile(file: File | null): void {
    setSelectedFile(file);
    setResult(null);
    setError(null);
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 px-4 py-6 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-[28px] border border-gray-200 bg-white shadow-[0_30px_90px_rgba(15,23,42,0.24)]">
        <div className="border-b border-gray-100 px-6 py-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#1D4E35]">Import White Company</p>
          <h2 className="mt-2 text-2xl font-semibold text-gray-900">Carica file Excel segnalazioni</h2>
          <p className="mt-1 text-sm text-gray-500">
            L&apos;import è idempotente: i codici già presenti vengono saltati senza sovrascrivere i dati esistenti.
          </p>
        </div>

        <ImportWhiteModalBody
          selectedFile={selectedFile}
          isDragging={isDragging}
          setIsDragging={setIsDragging}
          handleFile={handleFile}
          error={error}
          result={result}
        />

        <div className="flex items-center justify-end gap-3 border-t border-gray-100 px-6 py-5">
          <button className="btn-secondary" type="button" onClick={() => onClose(Boolean(result))} disabled={isImporting}>
            Chiudi
          </button>
          <button className="btn-primary" type="button" onClick={() => void handleImport()} disabled={isImporting}>
            {isImporting ? "Import in corso..." : "Importa"}
          </button>
        </div>
      </div>
    </div>
  );
}
