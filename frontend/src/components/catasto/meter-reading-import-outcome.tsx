"use client";

import { AlertBanner } from "@/components/ui/alert-banner";
import { MeterReadingImportReport, type MeterReadingImportReportItem } from "./meter-reading-import-report";

type MeterReadingImportOutcomeProps = {
  error: string | null;
  messages: string[];
  previews: MeterReadingImportReportItem[];
};

export function MeterReadingImportOutcome({ error, messages, previews }: MeterReadingImportOutcomeProps) {
  return (
    <>
      {error ? (
        <AlertBanner variant="danger" title="Errore">
          {error}
        </AlertBanner>
      ) : null}

      {messages.length > 0 ? (
        <AlertBanner variant="info" title="Esito import">
          <div className="space-y-1">
            {messages.map((message) => (
              <p key={message}>{message}</p>
            ))}
          </div>
        </AlertBanner>
      ) : null}

      <MeterReadingImportReport previews={previews} />
    </>
  );
}
