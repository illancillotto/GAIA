import { formatRiordinoDate, formatRiordinoLabel } from "@/components/riordino/shared/format";

import { ConfigTypeFormFields, ConfigTypeRow } from "./config-type-parts";
import type { RiordinoConfigActions, RiordinoConfigData } from "./use-riordino-config-data";

const ISSUE_CATEGORIES = ["administrative", "technical", "cadastral", "documentary", "gis"];
const ISSUE_SEVERITIES = ["low", "medium", "high", "blocking"];

export function DocumentTypesCard({ config, actions }: { config: RiordinoConfigData; actions: RiordinoConfigActions }) {
  return (
    <article className="panel-card">
      <p className="section-title">Tipologie documento</p>
      <ConfigTypeFormFields
        form={config.documentForm}
        setForm={config.setDocumentForm}
        busy={config.busy}
        createLabel="Crea tipologia documento"
        onCreate={() => void actions.handleCreateDocumentType()}
      />
      <div className="mt-4 space-y-3">
        {config.documentTypes.map((item) => (
          <ConfigTypeRow
            key={item.id}
            item={item}
            busy={config.busy}
            onToggle={() => void actions.handleToggleDocumentType(item)}
            onDelete={() => void actions.handleDeleteDocumentType(item.id)}
          >
            <p className="mt-1 text-sm text-gray-500">{item.description || "Nessuna descrizione"} • ordine {item.sort_order}</p>
            <p className="mt-1 text-xs text-gray-400">Aggiornata il {formatRiordinoDate(item.updated_at, true)}</p>
          </ConfigTypeRow>
        ))}
      </div>
    </article>
  );
}

export function IssueTypesCard({ config, actions }: { config: RiordinoConfigData; actions: RiordinoConfigActions }) {
  return (
    <article className="panel-card">
      <p className="section-title">Tipologie issue</p>
      <ConfigTypeFormFields
        form={config.issueForm}
        setForm={config.setIssueForm}
        busy={config.busy}
        createLabel="Crea tipologia issue"
        onCreate={() => void actions.handleCreateIssueType()}
      >
        <select className="form-control" value={config.issueForm.category} onChange={(event) => config.setIssueForm((current) => ({ ...current, category: event.target.value }))}>
          {ISSUE_CATEGORIES.map((item) => (
            <option key={item} value={item}>{formatRiordinoLabel(item)}</option>
          ))}
        </select>
        <select
          className="form-control"
          value={config.issueForm.default_severity}
          onChange={(event) => config.setIssueForm((current) => ({ ...current, default_severity: event.target.value }))}
        >
          {ISSUE_SEVERITIES.map((item) => (
            <option key={item} value={item}>{formatRiordinoLabel(item)}</option>
          ))}
        </select>
      </ConfigTypeFormFields>
      <div className="mt-4 space-y-3">
        {config.issueTypes.map((item) => (
          <ConfigTypeRow
            key={item.id}
            item={item}
            busy={config.busy}
            onToggle={() => void actions.handleToggleIssueType(item)}
            onDelete={() => void actions.handleDeleteIssueType(item.id)}
          >
            <p className="mt-1 text-sm text-gray-500">
              {formatRiordinoLabel(item.category)} • severita default {formatRiordinoLabel(item.default_severity)} • ordine {item.sort_order}
            </p>
            <p className="mt-1 text-sm text-gray-500">{item.description || "Nessuna descrizione"}</p>
          </ConfigTypeRow>
        ))}
      </div>
    </article>
  );
}
