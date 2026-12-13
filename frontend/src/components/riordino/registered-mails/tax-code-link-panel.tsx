"use client";

import { useState } from "react";

import { applyRiordinoTaxCodeLinks, previewRiordinoTaxCodeLinks } from "@/lib/riordino-api";
import type { RiordinoTaxCodeLinkReport } from "@/types/riordino";

function ReportLine({ report }: { report: RiordinoTaxCodeLinkReport }) {
  const verb = report.applied ? "Collegate" : "Da collegare";
  return (
    <p className="text-sm text-gray-700">
      {verb}: <strong>{report.linked}</strong> · più soggetti con lo stesso codice: {report.ambiguous} · non trovate in
      anagrafica: {report.not_found} · senza codice fiscale: {report.without_tax_code}
    </p>
  );
}

export function TaxCodeLinkPanel({ token, onApplied }: { token: string; onApplied: () => void }) {
  const [report, setReport] = useState<RiordinoTaxCodeLinkReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<RiordinoTaxCodeLinkReport>, after?: () => void): Promise<void> {
    setBusy(true);
    try {
      setReport(await action());
      setError(null);
      after?.();
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : "Operazione non riuscita");
    } finally {
      setBusy(false);
    }
  }

  const canApply = report !== null && !report.applied && report.linked > 0;
  return (
    <div className="space-y-2 rounded-2xl border border-[#e2e9df] bg-[#f6f9f5] p-4">
      <p className="text-sm font-semibold text-gray-900">Collegamento automatico per codice fiscale</p>
      <p className="text-xs text-gray-500">
        Collega solo le raccomandate il cui codice fiscale corrisponde a un unico soggetto in anagrafica. Gli altri casi restano da
        scegliere a mano.
      </p>
      {report ? <ReportLine report={report} /> : null}
      {error ? <p className="text-xs text-red-700" role="alert">{error}</p> : null}
      <div className="flex gap-2">
        <button className="btn-secondary" disabled={busy} onClick={() => void run(() => previewRiordinoTaxCodeLinks(token))} type="button">
          Verifica corrispondenze
        </button>
        {canApply ? (
          <button className="btn-primary" disabled={busy} onClick={() => void run(() => applyRiordinoTaxCodeLinks(token), onApplied)} type="button">
            Collega {report.linked} raccomandate
          </button>
        ) : null}
      </div>
    </div>
  );
}
