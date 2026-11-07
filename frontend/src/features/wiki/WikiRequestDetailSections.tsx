"use client";

import type { ReactNode } from "react";

import type { WikiRequest, WikiRequestDuplicateCandidate } from "@/types/api";

import type { WikiRequestDetailPanelProps } from "./WikiRequestDetailPanel";

const FIELD_LABEL_CLASS = "text-xs font-semibold uppercase tracking-[0.18em] text-gray-400";
const SELECT_CLASS =
  "w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10";
const TEXTAREA_CLASS =
  "w-full rounded-2xl border border-gray-200 px-3 py-3 text-sm text-gray-700 outline-none transition focus:border-[#1D4E35] focus:ring-2 focus:ring-[#1D4E35]/10";

type WikiRequestDetailFieldProps = {
  label: string;
  value: string | null;
  valueClassName: string;
};

export function WikiRequestDetailField({ label, value, valueClassName }: WikiRequestDetailFieldProps) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-3 text-sm text-gray-700">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gray-400">{label}</p>
      <p className={valueClassName}>{value || "n/d"}</p>
    </div>
  );
}

type WikiRequestSummaryCardProps = {
  label: string;
  value: string;
  hint: string;
};

function WikiRequestSummaryCard({ label, value, hint }: WikiRequestSummaryCardProps) {
  return (
    <div className="rounded-[24px] border border-[#e5ebe5] bg-[#fafbf9] px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#87948c]">{label}</p>
      <p className="mt-2 text-sm font-semibold text-[#223d30]">{value}</p>
      <p className="mt-1 text-xs text-[#66766e]">{hint}</p>
    </div>
  );
}

type WikiRequestTextBlockProps = {
  label: string;
  toneClassName: string;
  children: ReactNode;
};

function WikiRequestTextBlock({ label, toneClassName, children }: WikiRequestTextBlockProps) {
  return (
    <div className="space-y-2">
      <p className={FIELD_LABEL_CLASS}>{label}</p>
      <div className={`rounded-2xl border border-gray-200 bg-[#fafaf7] px-4 py-3 text-sm leading-relaxed ${toneClassName}`}>
        {children}
      </div>
    </div>
  );
}

type WikiRequestDetailHeaderProps = Pick<
  WikiRequestDetailPanelProps,
  | "formatDateTime"
  | "statusBadgeClasses"
  | "statusLabel"
  | "requestTypeLabel"
  | "priorityBadgeClasses"
  | "priorityLabel"
  | "severityBadgeClasses"
  | "severityLabel"
> & { selectedRequest: WikiRequest };

export function WikiRequestDetailHeader({
  selectedRequest,
  formatDateTime,
  statusBadgeClasses,
  statusLabel,
  requestTypeLabel,
  priorityBadgeClasses,
  priorityLabel,
  severityBadgeClasses,
  severityLabel,
}: WikiRequestDetailHeaderProps) {
  return (
    <>
      <div className="space-y-4 border-b border-gray-100 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${statusBadgeClasses(selectedRequest.status)}`}>
                {statusLabel(selectedRequest.status)}
              </span>
              <span className="rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-600">
                {requestTypeLabel(selectedRequest.request_type)}
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${priorityBadgeClasses(selectedRequest.priority)}`}>
                Priorita {priorityLabel(selectedRequest.priority)}
              </span>
              <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${severityBadgeClasses(selectedRequest.severity)}`}>
                Severita {severityLabel(selectedRequest.severity)}
              </span>
            </div>
            <div>
              <h3 className="text-xl font-semibold text-gray-900">Dettaglio richiesta</h3>
              <p className="mt-1 text-sm leading-6 text-gray-600">
                Vista completa del caso, del contesto allegato e delle decisioni operative da prendere.
              </p>
            </div>
          </div>
          <a href={`/wiki/requests/${selectedRequest.id}`} className="text-xs font-medium text-[#1D4E35] underline underline-offset-2">
            Apri pagina richiesta
          </a>
        </div>
        <p className="text-xs text-gray-500">
          Creata da {selectedRequest.created_by ?? "n/d"} il {formatDateTime(selectedRequest.created_at)}.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <WikiRequestSummaryCard label="Owner" value={selectedRequest.assigned_to_name || "Non assegnata"} hint={selectedRequest.assigned_to || "Serve presa in carico"} />
        <WikiRequestSummaryCard label="Delivery" value={selectedRequest.delivery_status || "Da collegare"} hint={selectedRequest.external_ticket_key || "Nessun ticket esterno"} />
        <WikiRequestSummaryCard label="Ultimo update" value={formatDateTime(selectedRequest.updated_at)} hint={selectedRequest.page_path || "Percorso non indicato"} />
      </div>

      <WikiRequestTextBlock label="Domanda utente" toneClassName="text-gray-800">
        {selectedRequest.user_question}
      </WikiRequestTextBlock>

      <WikiRequestTextBlock label="Risposta agente" toneClassName="text-gray-700">
        {selectedRequest.agent_response || "Nessuna risposta registrata."}
      </WikiRequestTextBlock>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <WikiRequestDetailField label="Modulo" value={selectedRequest.module_key} valueClassName="mt-2" />
        <WikiRequestDetailField label="Canale" value={selectedRequest.source_channel} valueClassName="mt-2" />
        <WikiRequestDetailField label="Impatto" value={selectedRequest.impact_scope} valueClassName="mt-2" />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <WikiRequestDetailField label="Pagina" value={selectedRequest.page_path} valueClassName="mt-2 break-all" />
        <WikiRequestDetailField label="Conversation ID" value={selectedRequest.conversation_id} valueClassName="mt-2 break-all" />
      </div>
    </>
  );
}

type WikiRequestAsyncListProps<T> = {
  loading: boolean;
  loadingText: string;
  items: T[];
  emptyText: string;
  renderItem: (item: T) => ReactNode;
};

export function WikiRequestAsyncList<T>({ loading, loadingText, items, emptyText, renderItem }: WikiRequestAsyncListProps<T>) {
  return loading ? (
    <p className="text-sm text-gray-500">{loadingText}</p>
  ) : items.length === 0 ? (
    <p className="text-sm text-gray-500">{emptyText}</p>
  ) : (
    <div className="space-y-3">{items.map((item) => renderItem(item))}</div>
  );
}

type CandidateTextProps = {
  candidate: WikiRequestDuplicateCandidate;
};

export function CandidateOwnerText({ candidate }: CandidateTextProps) {
  return (
    <>
      {candidate.created_by || "n/d"}
      {candidate.assigned_to_name ? ` · assegnata a ${candidate.assigned_to_name}` : ""}
    </>
  );
}

export function CandidateLocationText({ candidate }: CandidateTextProps) {
  return (
    <>
      {candidate.module_key ? ` · modulo ${candidate.module_key}` : ""}
      {candidate.page_path ? ` · ${candidate.page_path}` : ""}
    </>
  );
}

type DuplicateCandidateCardProps = Pick<WikiRequestDetailPanelProps, "statusBadgeClasses" | "statusLabel" | "requestTypeLabel"> & {
  candidate: WikiRequestDuplicateCandidate;
  badgeExtra?: ReactNode;
  details: ReactNode;
  children: ReactNode;
};

export function DuplicateCandidateCard({
  candidate,
  badgeExtra,
  details,
  children,
  statusBadgeClasses,
  statusLabel,
  requestTypeLabel,
}: DuplicateCandidateCardProps) {
  return (
    <div className="rounded-xl border border-gray-100 bg-white px-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2 py-0.5 text-xs font-medium ${statusBadgeClasses(
                candidate.status as WikiRequest["status"],
              )}`}
            >
              {statusLabel(candidate.status as WikiRequest["status"])}
            </span>
            <span className="rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-600">
              {requestTypeLabel(candidate.request_type as WikiRequest["request_type"])}
            </span>
            {badgeExtra}
          </div>
          <p className="text-sm font-medium text-gray-900">{candidate.user_question}</p>
          {details}
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={`/wiki/requests/${candidate.id}`} className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700">
            Apri caso
          </a>
          {children}
        </div>
      </div>
    </div>
  );
}

type CandidateActionButtonProps = {
  onClick: () => void;
  busy: boolean;
  busyLabel: string;
  idleLabel: string;
  className: string;
};

export function CandidateActionButton({ onClick, busy, busyLabel, idleLabel, className }: CandidateActionButtonProps) {
  return (
    <button type="button" onClick={onClick} disabled={busy} className={className}>
      {busy ? busyLabel : idleLabel}
    </button>
  );
}

type WikiRequestFamilySummaryProps = Pick<WikiRequestDetailPanelProps, "family" | "formatDateTime">;

export function WikiRequestFamilySummary({ family, formatDateTime }: WikiRequestFamilySummaryProps) {
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-gray-900">Famiglia caso canonico</p>
          <p className="text-xs text-gray-500">
            Vista del gruppo casi gia accorpati sullo stesso filone con impatto e promotore attuale.
          </p>
        </div>
        {family ? (
          <div className="flex flex-wrap gap-2 text-[11px] text-gray-600">
            <span className="rounded-full border border-gray-200 bg-white px-2 py-1">{family.family_size} casi</span>
            <span className="rounded-full border border-gray-200 bg-white px-2 py-1">{family.affected_users} utenti</span>
          </div>
        ) : null}
      </div>
      {family ? (
        <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-950">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">Caso canonico attuale</p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">{family.canonical_request.user_question}</p>
              <p className="mt-1 text-xs text-emerald-800">
                {family.canonical_request.created_by || "n/d"}
                {family.canonical_request.module_key ? ` · modulo ${family.canonical_request.module_key}` : ""}
                {family.latest_created_at ? ` · ultimo caso ${formatDateTime(family.latest_created_at)}` : ""}
              </p>
            </div>
            <a
              href={`/wiki/requests/${family.canonical_request.id}`}
              className="rounded-full border border-emerald-200 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800"
            >
              Apri canonico
            </a>
          </div>
        </div>
      ) : null}
    </>
  );
}

type WikiRequestOutcomeSectionProps = Pick<WikiRequestDetailPanelProps, "formatDateTime"> & { selectedRequest: WikiRequest };

export function WikiRequestOutcomeSection({ selectedRequest, formatDateTime }: WikiRequestOutcomeSectionProps) {
  return (
    <>
      {selectedRequest.desired_outcome || selectedRequest.observed_behavior || selectedRequest.expected_behavior ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <WikiRequestDetailField label="Comportamento osservato" value={selectedRequest.observed_behavior} valueClassName="mt-2 whitespace-pre-wrap" />
          <WikiRequestDetailField label="Comportamento atteso" value={selectedRequest.expected_behavior} valueClassName="mt-2 whitespace-pre-wrap" />
          <WikiRequestDetailField label="Esito desiderato" value={selectedRequest.desired_outcome} valueClassName="mt-2 whitespace-pre-wrap" />
        </div>
      ) : null}

      {selectedRequest.user_feedback_submitted_at || selectedRequest.user_feedback_notes ? (
        <div className="rounded-2xl border border-violet-200 bg-violet-50 px-4 py-4 text-sm text-violet-950">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-700">Feedback utente</p>
          <p className="mt-2 font-medium">
            {selectedRequest.user_feedback_rating === "helpful" ? "Utile / risolto" : "Non risolto / incompleto"}
          </p>
          {selectedRequest.user_feedback_notes ? <p className="mt-2 whitespace-pre-wrap">{selectedRequest.user_feedback_notes}</p> : null}
          <p className="mt-2 text-xs text-violet-700">Inviato {formatDateTime(selectedRequest.user_feedback_submitted_at ?? selectedRequest.updated_at)}</p>
        </div>
      ) : null}
    </>
  );
}

type WikiRequestOptionSelectProps<T extends string> = {
  label: string;
  value: T;
  options: Array<{ value: string; label: string }>;
  onChange: (value: T) => void;
};

export function WikiRequestOptionSelect<T extends string>({ label, value, options, onChange }: WikiRequestOptionSelectProps<T>) {
  return (
    <label className="space-y-2">
      <span className={FIELD_LABEL_CLASS}>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as T)} className={SELECT_CLASS}>
        {options.filter((option) => option.value !== "all").map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

type WikiRequestTextareaProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  rows: number;
  placeholder: string;
};

export function WikiRequestTextarea({ label, value, onChange, rows, placeholder }: WikiRequestTextareaProps) {
  return (
    <label className="block space-y-2">
      <span className={FIELD_LABEL_CLASS}>{label}</span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={rows}
        placeholder={placeholder}
        className={TEXTAREA_CLASS}
      />
    </label>
  );
}

type WikiRequestTimelineProps = Pick<WikiRequestDetailPanelProps, "timelineLoading" | "timeline" | "formatDateTime">;

export function WikiRequestTimeline({ timelineLoading, timeline, formatDateTime }: WikiRequestTimelineProps) {
  return (
    <div className="space-y-2">
      <span className={FIELD_LABEL_CLASS}>Timeline caso</span>
      <div className="rounded-2xl border border-gray-200 bg-[#fafaf7] p-3">
        <WikiRequestAsyncList
          loading={timelineLoading}
          loadingText="Caricamento timeline..."
          items={timeline}
          emptyText="Nessun evento registrato."
          renderItem={(event) => (
            <div key={event.id} className="rounded-xl border border-gray-100 bg-white px-3 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-gray-900">{event.event_type.replaceAll("_", " ")}</p>
                <span className="text-xs text-gray-400">{formatDateTime(event.created_at)}</span>
              </div>
              <p className="mt-1 text-xs text-gray-500">
                {event.actor_username || "sistema"}
                {event.from_status || event.to_status ? ` · ${event.from_status || "n/d"} → ${event.to_status || "n/d"}` : ""}
              </p>
              {event.payload ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {Object.entries(event.payload).map(([key, value]) => (
                    <span key={key} className="rounded-full border border-gray-200 bg-gray-50 px-2 py-1 text-[11px] text-gray-600">
                      {key}: {String(value)}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        />
      </div>
    </div>
  );
}
