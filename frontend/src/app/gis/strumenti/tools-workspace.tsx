"use client";

import { useState } from "react";

import { GisAdministrationWorkspace } from "../amministrazione/administration-workspace";
import { GisActivityCenter } from "./activity-center";
import { GisQgisTools } from "./qgis-tools";
import {
  GisToolsFeedback,
  GisToolsImportConfirmation,
  GisToolsImportSection,
  GisToolsSessionStatus,
  GisToolsUploadSection,
} from "./tools-workspace-panels";
import { ToolSection } from "./tool-section";
import { useGisToolsWorkspace } from "./use-gis-tools-workspace";

export function GisToolsWorkspace({ token }: { token: string | null }) {
  const tools = useGisToolsWorkspace(token);
  if (!token) return <GisToolsSessionStatus />;
  return (
    <div className="max-w-5xl space-y-4">
      <GisToolsFeedback notice={tools.notice} error={tools.error} />
      <GisToolsImportSection tools={tools} />
      <ToolSection title="Carica una mappa nuova" hint="Da un file ZIP con lo shapefile. Prima di pubblicarla puoi controllarla.">
        <GisToolsUploadSection tools={tools} />
      </ToolSection>
      <HistorySection token={token} tools={tools} />
      <AdvancedTools token={token} />
      <GisToolsImportConfirmation tools={tools} />
    </div>
  );
}

function HistorySection({ token, tools }: { token: string; tools: ReturnType<typeof useGisToolsWorkspace> }) {
  return (
    <ToolSection title="Caricamenti ed esportazioni" hint="Cosa è stato caricato o esportato. Da qui riprendi un caricamento lasciato a metà.">
      <GisActivityCenter key={tools.historyVersion} token={token} layers={tools.layers} onResumeImport={tools.loadPreview} />
    </ToolSection>
  );
}

/** Si caricano solo quando servono: interrogano tutto il catalogo e i permessi. */
function AdvancedTools({ token }: { token: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="btn-secondary" type="button" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        {open ? "Nascondi le impostazioni avanzate" : "Mostra le impostazioni avanzate"}
      </button>
      {open ? (
        <>
          <GisQgisTools token={token} />
          <GisAdministrationWorkspace token={token} />
        </>
      ) : null}
    </>
  );
}
